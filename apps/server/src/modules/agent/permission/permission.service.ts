import { Injectable, Logger } from '@nestjs/common';
import type { PermissionLevel } from '../tools/tool.interface';

/**
 * Permission —— 4 阶段安全防护
 * 阶段1 Bash预检 → 阶段2 Deny规则 → 阶段3 Allow规则 → 阶段4 Ask(人工)
 */
@Injectable()
export class PermissionService {
  private readonly logger = new Logger(PermissionService.name);

  /** 敏感路径（直接拒绝） */
  private readonly denyPaths = [
    /(^|[\\/])\.env$/,
    /(^|[\\/])\.ssh[\\/]/,
    /(^|[\\/])id_rsa/,
    /(^|[\\/])\.git[\\/]config$/,
    /(^|[\\/])credentials/,
  ];

  /** 危险命令片段（直接拒绝） */
  private readonly denyCommands = [
    /rm\s+-rf\s+\//,
    /mkfs/,
    /dd\s+if=/,
    /:\(\)\s*\{\s*:\|:&/,
  ];

  /** 各工具级别的默认策略：network/db 必须人工确认，exec 视命令而定 */
  private readonly levelPolicy: Record<PermissionLevel, 'allow' | 'ask'> = {
    read: 'allow',
    write: 'allow',
    exec: 'ask',
    network: 'ask',
    db: 'ask',
  };

  /** 校验一次工具调用是否允许，返回 allow / deny / ask */
  evaluate(opts: {
    level: PermissionLevel;
    target?: string; // 文件路径
    command?: string; // shell 命令
  }): { action: 'allow' | 'deny' | 'ask'; reason?: string } {
    // 阶段1：命令预检
    if (opts.command) {
      const cmd = opts.command;
      const hit = this.denyCommands.find((r) => r.test(cmd));
      if (hit) return { action: 'deny', reason: `危险命令被拦截: ${hit}` };
    }
    // 阶段2：路径 Deny
    if (opts.target) {
      const target = opts.target;
      const hit = this.denyPaths.find((r) => r.test(target));
      if (hit) return { action: 'deny', reason: `敏感路径被拦截: ${opts.target}` };
    }
    // 阶段3：低风险直接放行
    if (this.levelPolicy[opts.level] === 'allow') return { action: 'allow' };
    // 阶段4：高风险人工确认
    return { action: 'ask', reason: `操作级别 ${opts.level} 需人工确认` };
  }
}
