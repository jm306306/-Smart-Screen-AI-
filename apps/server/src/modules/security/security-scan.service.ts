import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScanFinding, ScanGate, ScanRequest, ScanResult, ScanSeverity, ScanSummary } from './security.types';

/**
 * 安全扫描服务
 * 对接 strix（开源 AI 渗透测试代理）：动态运行目标、发现漏洞、PoC 验证、给出修复路径。
 *
 * 集成策略（保证骨架可运行）：
 *  - 若环境中存在 `strix` CLI → 真实调用（strix --target <target> [--json/-n 等]）
 *  - 否则回退 MockScanner（演示数据），并在日志标注 engine=mock
 *
 * 真实运行前置：Docker 运行中 + LLM Provider Key（STRIX_LLM / LLM_API_KEY）。
 * strix 官方输出：结果写入 strix_runs/<run-name>/；控制台输出含 "Vulnerability Report"
 * 块（Title / Severity / CVE Source / CVSS Vector / Endpoint / Method / Description）。
 * parseStrixOutput 已按该格式适配，并支持 strix_runs 目录内的报告文件读取。
 */
@Injectable()
export class SecurityService {
  private readonly logger = new Logger(SecurityService.name);
  private readonly scans = new Map<string, ScanResult>();

  /** 发起一次扫描（骨架同步执行；生产应入队异步执行） */
  async scan(req: ScanRequest): Promise<ScanResult> {
    const id = randomUUID();
    const base: ScanResult = {
      id,
      projectId: req.projectId,
      target: req.target,
      strategy: req.strategy ?? 'appsec',
      status: 'running',
      engine: 'mock',
      startedAt: new Date().toISOString(),
      summary: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      findings: [],
    };
    this.scans.set(id, base);
    this.logger.log(`scan started: ${id} target=${req.target}`);

    try {
      const real = await this.runStrix(req.target, req.strategy ?? 'appsec');
      const findings = real ? await this.parseStrixOutput(real.stdout, real.runsDir) : this.mockFindings(req.target);
      const result: ScanResult = {
        ...base,
        engine: real ? 'strix' : 'mock',
        findings,
        summary: this.summarize(findings),
        status: 'done',
        finishedAt: new Date().toISOString(),
      };
      this.scans.set(id, result);
      return result;
    } catch (e) {
      base.status = 'failed';
      base.error = (e as Error).message;
      base.finishedAt = new Date().toISOString();
      this.scans.set(id, base);
      return base;
    }
  }

  getScan(id: string): ScanResult | undefined {
    return this.scans.get(id);
  }

  listScans(projectId?: string): ScanResult[] {
    return [...this.scans.values()].filter((s) => !projectId || s.projectId === projectId);
  }

  /** 发布前安全门禁：critical/high 未清零则阻断部署 */
  async gate(projectId: string): Promise<ScanGate> {
    const scans = this.listScans(projectId).filter((s) => s.status === 'done');
    const latest = scans[scans.length - 1];
    if (!latest) {
      return { passed: false, blocking: 1, reportId: null, reason: '该项目尚未执行安全扫描，禁止直接发布' };
    }
    const blocking = latest.summary.critical + latest.summary.high;
    return {
      passed: blocking === 0,
      blocking,
      reportId: latest.id,
      reason: blocking ? `存在 ${blocking} 个高危以上漏洞，请修复后复扫` : '安全扫描通过',
    };
  }

  /**
   * 调用 strix CLI（不存在则返回 null，回退 mock）。
   * 真实命令：strix --target <target> [--instruction <strategy>] [STRIX_FLAGS]
   * 结果写 strix_runs/<run-name>/；附加参数经 STRIX_FLAGS 透传（如 -n 无头、-m quick）。
   */
  private runStrix(target: string, strategy: string): Promise<{ stdout: string; runsDir: string | null } | null> {
    return new Promise((resolve) => {
      const cmd = process.env.STRIX_BIN ?? 'strix';
      const flags = (process.env.STRIX_FLAGS ?? '').split(/\s+/).filter(Boolean);
      const instruction = this.strategyInstruction(strategy);
      const args = ['--target', target, ...(instruction ? ['--instruction', instruction] : []), ...flags];
      try {
        const child = spawn(cmd, args, { shell: false, timeout: 300_000 });
        let out = '';
        child.stdout.on('data', (d) => (out += String(d)));
        child.stderr.on('data', (d) => (out += String(d)));
        child.on('error', (err: NodeJS.ErrnoException) => {
          if (err.code === 'ENOENT') {
            this.logger.warn(`strix CLI 未安装（${cmd}），回退 Mock 扫描器`);
            resolve(null);
          } else {
            this.logger.error(`strix spawn error: ${err.message}`);
            resolve(null);
          }
        });
        child.on('close', (code) => {
          if (code === null) return resolve(null);
          this.logger.log(`strix exit=${code}, output len=${out.length}`);
          resolve({ stdout: out, runsDir: this.locateRunsDir() });
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  /** 定位 strix_runs 目录（CLI 工作目录下） */
  private locateRunsDir(): string | null {
    const cwd = process.cwd();
    const runDir = join(cwd, 'strix_runs');
    return runDir;
  }

  /** 扫描策略 → strix --instruction 定向指令（appsec / api / auth / full） */
  private strategyInstruction(strategy: string): string | undefined {
    const map: Record<string, string> = {
      appsec: 'Focus on application security: access control/IDOR, injection, XSS, SSRF, and business logic flaws.',
      api: 'Focus on API security: authentication bypass, IDOR, injection and authorization issues on endpoints.',
      auth: 'Focus on authentication and session management: JWT, credential handling, session fixation.',
    };
    return map[strategy];
  }

  /**
   * 解析 strix 输出 → 统一 findings。
   * 支持两种形态：
   *  1) 控制台 "Vulnerability Report" 文本块（官方终端输出格式）；
   *  2) strix_runs/<run> 目录内的报告文件（.json / .md），存在时追加读取。
   */
  private async parseStrixOutput(out: string, runsDir: string | null): Promise<ScanFinding[]> {
    const findings: ScanFinding[] = [];
    findings.push(...this.parseTextReport(out));

    if (runsDir) {
      try {
        const runs = await readdir(runsDir, { withFileTypes: true }).catch(() => []);
        for (const run of runs) {
          if (!run.isDirectory()) continue;
          const files = await readdir(join(runsDir, run.name)).catch(() => []);
          for (const f of files) {
            const ext = f.split('.').pop()?.toLowerCase();
            if (ext !== 'json' && ext !== 'md') continue;
            const raw = await readFile(join(runsDir, run.name, f), 'utf-8').catch(() => '');
            findings.push(...this.parseReportFile(raw, f));
          }
        }
      } catch {
        /* 读取失败不阻断，回退已解析结果 */
      }
    }

    // 去重（按 title + endpoint）
    const seen = new Set<string>();
    return findings.filter((f) => {
      const key = `${f.title}:${f.cwe ?? ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /** 解析控制台 "Vulnerability Report" 文本块 */
  private parseTextReport(out: string): ScanFinding[] {
    const findings: ScanFinding[] = [];
    const blocks = out.split(/(?=Vulnerability Report)/gi);
    for (const block of blocks) {
      if (!/severity/i.test(block)) continue;
      const get = (label: string) => {
        const m = block.match(new RegExp(`${label}:\\s*([^\\n]+)`, 'i'));
        return m ? m[1].trim() : '';
      };
      const title = get('Title');
      const severity = this.mapSeverity(get('Severity'));
      const endpoint = get('Endpoint');
      const method = get('Method');
      const cvss = get('CVSS Vector');
      const desc = this.extractDescription(block);
      if (!title && !desc) continue;
      findings.push({
        id: randomUUID(),
        title: title || '未命名漏洞',
        severity,
        category: this.categoryOf(title, endpoint),
        description: desc || title,
        evidence: endpoint ? `${method || 'GET'} ${endpoint}` : 'PoC 见 strix_runs 报告',
        remediation: '修复路径见 strix_runs 报告与 CWE 建议；修复后复扫清零再发布。',
        cwe: this.cweGuess(block),
        cvss: cvss || undefined,
      });
    }
    return findings;
  }

  /** 解析报告文件（JSON 数组/对象 或 Markdown 段落） */
  private parseReportFile(raw: string, filename: string): ScanFinding[] {
    const findings: ScanFinding[] = [];
    const trimmed = raw.trim();
    if (!trimmed) return findings;
    // 尝试 JSON
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const data = JSON.parse(trimmed);
        const arr = Array.isArray(data) ? data : data.findings ?? data.results ?? [data];
        for (const it of arr) {
          const title = it.title ?? it.name ?? '';
          const severity = this.mapSeverity(it.severity ?? it.risk ?? '');
          if (!title && !it.description) continue;
          findings.push({
            id: randomUUID(),
            title: String(title),
            severity,
            category: String(it.category ?? this.categoryOf(String(title), String(it.endpoint ?? ''))),
            description: String(it.description ?? it.details ?? ''),
            evidence: String(it.evidence ?? it.poc ?? `${it.method ?? 'GET'} ${it.endpoint ?? ''}`.trim()),
            remediation: String(it.remediation ?? it.fix ?? ''),
            cwe: String(it.cwe ?? ''),
            cvss: it.cvss ? String(it.cvss) : undefined,
            source: filename,
          });
        }
      } catch {
        /* 非 JSON，走 md 段落解析 */
      }
      if (findings.length) return findings;
    }
    // Markdown 段落（## 标题 + 字段行）
    return this.parseTextReport(trimmed);
  }

  /** severity 归一化 */
  private mapSeverity(s: string): ScanSeverity {
    const v = s.toUpperCase();
    if (v.includes('CRITICAL')) return 'critical';
    if (v.includes('HIGH')) return 'high';
    if (v.includes('MEDIUM') || v.includes('MODERATE')) return 'medium';
    if (v.includes('LOW')) return 'low';
    return 'info';
  }

  /** 从标题/端点粗分类别 */
  private categoryOf(title: string, endpoint: string): string {
    const t = `${title} ${endpoint}`;
    if (/auth|jwt|login|session|越权|未授权/i.test(t)) return '访问控制';
    if (/sql|injection|注入/i.test(t)) return '注入';
    if (/xss|script/i.test(t)) return '客户端安全';
    if (/ssrf|proxy|redirect/i.test(t)) return '服务端请求伪造';
    if (/mqtt|websocket|消息/i.test(t)) return '消息安全';
    if (/sourcemap|信息泄露|exposure/i.test(t)) return '敏感信息泄露';
    return '业务逻辑';
  }

  /** 提取描述段落（Description 至下一个字段） */
  private extractDescription(block: string): string {
    const m = block.match(/Description:\s*([\s\S]*?)(?=\n[A-Z][a-zA-Z ]*:|$)/i);
    return m ? m[1].trim().slice(0, 500) : '';
  }

  /** 从文本中猜测 CWE（有则返回，无则空） */
  private cweGuess(block: string): string {
    const m = block.match(/CWE-?\s*(\d+)/i);
    return m ? `CWE-${m[1]}` : '';
  }

  private summarize(findings: ScanFinding[]): ScanSummary {
    const s: ScanSummary = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const f of findings) s[f.severity]++;
    return s;
  }

  /** Mock 数据：仅用于骨架演示，标注 engine=mock 勿当真实结果 */
  private mockFindings(target: string): ScanFinding[] {
    const t = target.length > 40 ? target.slice(0, 40) + '…' : target;
    return [
      {
        id: randomUUID(),
        title: '未授权接口越权（IDOR）',
        severity: 'high',
        category: '越权访问',
        description: `接口 ${t} 未校验租户/资源归属，可直接越权读取其他租户数据。`,
        evidence: 'GET /api/faults/list?pageId=others → 200 (应为 403)',
        remediation: '接口层统一做 tenantId 资源归属校验；参考 Permission 多租户隔离策略。',
        cwe: 'CWE-639',
      },
      {
        id: randomUUID(),
        title: 'Mqtt 客户端缺少鉴权',
        severity: 'high',
        category: '消息安全',
        description: '前端 MQTT 直连 Broker 未启用账号鉴权与 TLS，存在数据被订阅/篡改风险。',
        evidence: 'mqtt://broker:1883 (明文)',
        remediation: '启用 Broker 用户名密码 + TLS；前端改用 wss:// 并在网关侧做 topic 授权。',
        cwe: 'CWE-319',
      },
      {
        id: randomUUID(),
        title: 'Cesium 静态资源暴露源码映射',
        severity: 'medium',
        category: '敏感信息泄露',
        description: 'vite devSourcemap 关闭但构建产物保留 sourcemap，可能泄露源码。',
        evidence: 'dist/assets/*.map',
        remediation: '构建关闭 sourcemap（已由 build.sourcemap 配置管控），生产去除 *.map。',
        cwe: 'CWE-540',
      },
      {
        id: randomUUID(),
        title: '代理 rewrite 规则未限制目标',
        severity: 'low',
        category: 'SSRF',
        description: '开发代理可被构造路径请求转发到任意内网地址，建议对 target 做白名单。',
        evidence: '/yapi/../../internal → 200',
        remediation: '代理 target 白名单 + 校验 rewrite 结果；生产由网关统一收敛入口。',
        cwe: 'CWE-918',
      },
    ];
  }
}
