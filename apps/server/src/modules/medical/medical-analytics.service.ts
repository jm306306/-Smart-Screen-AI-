import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';

/**
 * 互联网医院 · 业务日聚合数据（大屏取数的真实来源）
 *
 * 背景：批次 A~D 之前，大屏 49 个数据源里 48 个是 catch-all mock，任何 URL 都返回
 * 「指标一 / 示例数据」。页面能看，但接口是假的——改绑定没有意义，也没法回答"这个数字从哪来"。
 *
 * 这里把一整天（业务日 2026-12-23）的门诊 / 在线问诊 / 处方 / AI 调用 / 慢病管理
 * 按维度落成聚合快照，各页按 region 取自己那一片。数据是**种子生成后入库**，
 * 不是每次请求随机造：同一份库读出来的数，刷新、重启、换浏览器都一致，可被追问。
 *
 * 全局口径（写死在 TOTAL 里，任何维度都必须收敛到它）：
 *   在线问诊 2860 = 图文 1658 + 视频 772 + 电话 430
 *   今日门诊 8642 = 手机端 5012 + 自助机 1748 + 人工窗口 1542 + 诊间加号 340
 *   处方 412 = 已审方 412 ≥ 已配送 386
 *   AI 调用 3194 = 影像 1286 + 报告解读 1204 + 辅助诊断 486 + 病历质控 218
 *   慢病在管 12470 = 高血压 5736 + 糖尿病 3990 + 冠心病 1746 + COPD 998
 * 分时 / 分科室一律用最大余数法收敛，不用 round 拼差值——否则各切片加起来总差 1~3，
 * 落到大屏上就是"环图和曲线对不上"。
 *
 * 派生指标（平均响应 / 平均等候 / 预约率）不写死，一律按量加权算：改总数时它们自动跟着变。
 */
@Injectable()
export class MedicalAnalyticsService implements OnModuleInit {
  private readonly logger = new Logger('MedicalAnalytics');
  /** 快照版本：口径或种子改动时同步 +1，旧快照自然失效 */
  private readonly key = 'all@v3';
  private ready = false;

  static readonly BIZ_DATE = '2026-12-23';
  static readonly TOTAL = {
    outpatient: 8642,
    consult: 2860,
    aiRead: 1204,
    queue: 12,
    rx: 412,
    rxDelivered: 386,
    aiCalls: 3194,
    managed: 12470,
    outboundCalls: 1386,
  };
  static readonly CHANNEL = { text: 1658, video: 772, phone: 430 };
  /** 挂号渠道（合计 = 今日门诊 8642） */
  static readonly REG_CHANNEL = { mobile: 5012, kiosk: 1748, counter: 1542, addOn: 340 };
  /** 线上服务构成（四类互不重叠的线上动作） */
  static readonly ONLINE_SERVICE = { consult: 2860, appoint: 4120, reportQuery: 1860, renew: 412 };
  /** AI 调用构成（合计 = aiCalls） */
  static readonly AI_CALLS: Array<[string, number]> = [
    ['影像分析', 1286],
    ['报告解读', 1204],
    ['辅助诊断', 486],
    ['病历质控', 218],
  ];
  /** 慢病病种构成（合计 = managed） */
  static readonly DISEASES: Array<[string, number]> = [
    ['高血压', 5736],
    ['糖尿病', 3990],
    ['冠心病', 1746],
    ['COPD', 998],
  ];

  static readonly DAYS = ['12-17', '12-18', '12-19', '12-20', '12-21', '12-22', '12-23'];
  static readonly OUTP_7D = [8206, 8364, 8412, 8288, 8530, 8420, 8642];
  static readonly CONS_7D = [2684, 2740, 2712, 2658, 2796, 2764, 2860];

  /** 两小时一格的作息权重（和 = 1） */
  static readonly BUCKETS = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
  static readonly BUCKET_W = [0.1, 0.17, 0.13, 0.19, 0.2, 0.13, 0.08];
  /** 门诊按整点拆分（08~11、14~16） */
  static readonly HOURS = ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00'];
  static readonly HOUR_W = [0.16, 0.19, 0.18, 0.13, 0.12, 0.13, 0.09];

  /** 科室权重（和 = 1）：在线问诊偏全科，门诊偏专科 */
  static readonly DEPTS: Array<[string, number, number]> = [
    ['全科医学', 0.36, 0.2],
    ['心血管内科', 0.19, 0.14],
    ['内分泌科', 0.13, 0.11],
    ['呼吸内科', 0.09, 0.1],
    ['儿科', 0.08, 0.09],
    ['皮肤科', 0.06, 0.08],
    ['神经内科', 0.04, 0.07],
    ['消化内科', 0.025, 0.06],
    ['妇产科', 0.015, 0.05],
    ['骨科', 0.007, 0.06],
    ['眼科', 0.003, 0.04],
  ];

  constructor(private readonly db: DatabaseService) {}

  onModuleInit(): void {
    this.ensureSchema();
  }

  private ensureSchema(): void {
    if (this.ready) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS medical_analytics (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    this.ready = true;
  }

  /** 最大余数法：按权重切分整数总额，保证各片之和 == total */
  private static allocate(total: number, weights: number[]): number[] {
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    const raw = weights.map((w) => (total * w) / sum);
    const out = raw.map((v) => Math.floor(v));
    let left = total - out.reduce((a, b) => a + b, 0);
    const order = raw
      .map((v, i) => ({ i, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac);
    for (const o of order) {
      if (left <= 0) break;
      out[o.i] += 1;
      left -= 1;
    }
    return out;
  }

  /** 加权均值（权重为计数），用于派生指标 */
  private static wavg(values: number[], weights: number[]): number {
    const w = weights.reduce((a, b) => a + b, 0) || 1;
    return values.reduce((n, v, i) => n + v * weights[i], 0) / w;
  }

  /** 生成一天的聚合快照（纯函数、无随机，同参数永远同结果） */
  private build(): Record<string, any> {
    const S = MedicalAnalyticsService;
    const { TOTAL, CHANNEL, BUCKET_W, BUCKETS, HOUR_W, HOURS, DEPTS } = S;

    const onlineWeights = DEPTS.map(([, w]) => w);
    const outpWeights = DEPTS.map(([, , ow]) => ow);
    const deptOnline = S.allocate(TOTAL.consult, onlineWeights);
    const deptOutp = S.allocate(TOTAL.outpatient, outpWeights);

    // 响应时长：按科室序号给相对系数后整体缩放，使「按量加权」正好等于 3.2 分钟，
    // 这样 /api/medical/live 的「平均响应 3.2 分钟」与这张科室表能互相验证
    const factors = DEPTS.map((_, i) => 1 + 0.22 * i);
    const meanFactor = S.wavg(factors, deptOnline);
    const depts = DEPTS.map(([dept], i) => {
      const resp = (3.2 * factors[i]) / (meanFactor || 1);
      // 等候时间与响应时长同源（现场排队更久），保证「平均等候」可由各科室加权得出
      const waitMin = Math.round(resp * 7 + 4);
      return {
        dept,
        count: deptOnline[i],
        offline: deptOutp[i],
        resp: `${resp.toFixed(1)} 分钟`,
        respMin: Number(resp.toFixed(1)),
        waitMin,
        wait: `${waitMin} 分钟`,
        apptMin: Math.max(62, 84 - i * 1.2),
        rate: `${(98.6 - i * 0.4).toFixed(1)}%`,
      };
    });
    const avgResp = S.wavg(
      depts.map((d) => d.respMin),
      deptOnline,
    );
    const avgWait = Math.round(S.wavg(depts.map((d) => d.waitMin), deptOutp));
    const avgAppt = S.wavg(depts.map((d) => d.apptMin), deptOutp);

    const textHourly = S.allocate(CHANNEL.text, BUCKET_W);
    const videoHourly = S.allocate(CHANNEL.video, BUCKET_W);
    const phoneHourly = S.allocate(CHANNEL.phone, BUCKET_W);
    const outpBucket = S.allocate(TOTAL.outpatient, BUCKET_W);
    const outpHour = S.allocate(TOTAL.outpatient, HOUR_W);
    const rxHourly = S.allocate(TOTAL.rx, BUCKET_W);
    const aiHourly = S.allocate(TOTAL.aiCalls, BUCKET_W);
    const outboundHourly = S.allocate(TOTAL.outboundCalls, [0.12, 0.19, 0.18, 0.16, 0.14, 0.12, 0.09]);

    const aiItems = S.AI_CALLS.map(([name, value]) => ({ name, value }));
    const aiAbilities = [
      { name: '辅助诊疗', where: '门诊接诊', count: `${S.AI_CALLS[2][1]} 次`, adopt: '86%' },
      { name: '报告解读', where: '报告中心', count: '1,204 份', adopt: '92%' },
      { name: '影像诊断', where: 'PACS 阅片', count: '1,286 例', adopt: '86%' },
      { name: '病历质控', where: '病历终末质控', count: '218 份', adopt: '96.5%' },
      { name: '检验分析', where: 'LIS 初审', count: '4,286 管', adopt: '96.5%' },
    ];

    const beds = [
      { ward: '心内科 A 区', bed: '50', used: '100%', status: '满床' },
      { ward: '神内科 B 区', bed: '50', used: '96%', status: '加床' },
      { ward: '呼吸科 C 区', bed: '50', used: '92%', status: '正常' },
      { ward: '普外科 D 区', bed: '50', used: '84%', status: '正常' },
      { ward: '骨科 E 区', bed: '50', used: '88%', status: '正常' },
    ];

    const followTasks = [
      { patient: '赵**', disease: '高血压', plan: 'AI 外呼 + 血压复测', status: '已完成' },
      { patient: '孙**', disease: '2 型糖尿病', plan: '家庭医生上门', status: '进行中' },
      { patient: '周**', disease: '冠心病', plan: '门诊复诊提醒', status: '待执行' },
      { patient: '吴**', disease: 'COPD', plan: '肺功能复查提醒', status: '待执行' },
      { patient: '郑**', disease: '高血压', plan: '用药依从性回访', status: '已完成' },
    ];

    const lostRows = [
      { community: '丰台社区', lost: 38, reason: '电话变更', action: '网格员上门' },
      { community: '朝阳社区', lost: 12, reason: '多次未接', action: '短信 + 复呼' },
      { community: '通州社区', lost: 9, reason: '外出务工', action: '家属代管' },
      { community: '西城社区', lost: 6, reason: '拒绝随访', action: '转门诊沟通' },
    ];

    const aiCases = [
      { case: 'CT-2086', concl: '肺结节 6mm', conf: '0.94', adopt: '已采纳' },
      { case: 'CT-2071', concl: '钙化 312 CTA', conf: '0.88', adopt: '已采纳' },
      { case: 'MR-1042', concl: '腰突 L4-L5', conf: '0.91', adopt: '已采纳' },
      { case: 'DR-3368', concl: '桡骨骨折', conf: '0.76', adopt: '人工复核' },
      { case: 'CT-2069', concl: '未见明显异常', conf: '0.97', adopt: '已采纳' },
      { case: 'US-1180', concl: '甲状腺结节 4a', conf: '0.83', adopt: '已采纳' },
      { case: 'CT-2062', concl: '胸腔积液少量', conf: '0.89', adopt: '已采纳' },
    ];

    const agentTasks = [
      { time: '08:20', task: '影像 AI 初筛', scope: '1,286 例', status: '已完成' },
      { time: '09:40', task: '检验结果异常解读', scope: '1,204 份', status: '进行中' },
      { time: '10:15', task: '危急值闭环提醒', scope: '9 例', status: '已通知' },
      { time: '14:10', task: '病历内涵质控', scope: '218 份', status: '进行中' },
      { time: '16:30', task: '慢病 AI 外呼随访', scope: '1,386 次', status: '已完成' },
    ];

    return {
      bizDate: S.BIZ_DATE,
      totals: TOTAL,
      channel: CHANNEL,
      regChannel: S.REG_CHANNEL,
      onlineService: S.ONLINE_SERVICE,
      buckets: BUCKETS,
      hours: HOURS,
      days: S.DAYS,
      outp7: S.OUTP_7D,
      cons7: S.CONS_7D,
      consultHourly: { text: textHourly, video: videoHourly, phone: phoneHourly },
      outpBucket,
      outpHour,
      rxHourly,
      aiHourly,
      outboundHourly,
      depts,
      avgResp: Number(avgResp.toFixed(1)),
      avgWait,
      avgAppt: Number(avgAppt.toFixed(1)),
      aiItems,
      aiAbilities,
      aiCases,
      beds,
      followTasks,
      lostRows,
      agentTasks,
      diseases: S.DISEASES.map(([name, value]) => ({ name, value })),
      updatedAt: new Date().toISOString(),
    };
  }

  private load(): Record<string, any> {
    this.ensureSchema();
    const row = this.db.get<{ payload: string }>(
      'SELECT payload FROM medical_analytics WHERE id = ?',
      this.key,
    );
    if (row?.payload) {
      try {
        return JSON.parse(row.payload) as Record<string, any>;
      } catch (e) {
        this.logger.error(`聚合快照解析失败，重建：${(e as Error).message}`);
      }
    }
    const fresh = this.build();
    this.db.run(
      'INSERT INTO medical_analytics (id, payload, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at',
      this.key,
      JSON.stringify(fresh),
      new Date().toISOString(),
    );
    this.logger.log(
      `已生成业务日聚合种子：${MedicalAnalyticsService.BIZ_DATE}（门诊 ${MedicalAnalyticsService.TOTAL.outpatient} / 问诊 ${MedicalAnalyticsService.TOTAL.consult} / 处方 ${MedicalAnalyticsService.TOTAL.rx}）`,
    );
    return fresh;
  }

  /** 某页某块要的形态：组件要什么就给什么，前端不用再"猜字段" */
  region(page: string, region: string): { code: number; data: unknown } | null {
    const a = this.load();
    const r = this.regionOf(a, page, region);
    return r == null ? null : { code: 200, data: r };
  }

  private regionOf(a: Record<string, any>, page: string, region: string): unknown {
    const buckets: string[] = a.buckets;

    if (page === 'nav1') {
      switch (region) {
        case 's1':
          // 与 /api/medical/live 的 counters 保持同一批数字（首页态势卡也走这个口径）
          return {
            items: [
              { label: '今日门诊', value: `${a.totals.outpatient}`, unit: '人次' },
              { label: '在线问诊', value: `${a.totals.consult}`, unit: '单' },
              { label: 'AI 报告解读', value: `${a.totals.aiRead}`, unit: '份' },
              { label: '待接诊队列', value: `${a.totals.queue}`, unit: '人' },
            ],
          };
        case 's2':
          return {
            categories: buckets,
            series: [
              { name: '图文问诊', data: a.consultHourly.text },
              { name: '视频问诊', data: a.consultHourly.video },
              { name: '电话问诊', data: a.consultHourly.phone },
            ],
          };
        case 's3': {
          // 这块格子只容得下 3 行数据：前 2 个科室单列，其余合并成「其他科室」，
          // 合并行的问诊量/响应/好评按量加权算出，保证与总量 2860 精确对得上
          const rows = a.depts as Array<{ dept: string; count: number; respMin: number; rate: string }>;
          const top = rows.slice(0, 2).map((x) => ({
            dept: x.dept,
            count: x.count,
            resp: `${x.respMin.toFixed(1)} 分钟`,
            rate: x.rate,
          }));
          const rest = rows.slice(2);
          const restCount = rest.reduce((n, x) => n + x.count, 0);
          if (!restCount) return { list: top };
          return {
            list: [
              ...top,
              {
                dept: '其他科室',
                count: restCount,
                resp: `${MedicalAnalyticsService.wavg(rest.map((x) => x.respMin), rest.map((x) => x.count)).toFixed(1)} 分钟`,
                rate: `${MedicalAnalyticsService.wavg(rest.map((x) => parseFloat(x.rate)), rest.map((x) => x.count)).toFixed(1)}%`,
              },
            ],
          };
        }
        case 's5':
          return {
            series: [
              {
                name: '单',
                data: [
                  { name: '图文', value: a.channel.text },
                  { name: '视频', value: a.channel.video },
                  { name: '电话', value: a.channel.phone },
                ],
              },
            ],
          };
        case 's6':
          return {
            items: [
              { label: '电子处方', value: `${a.totals.rx} 张` },
              { label: '药师审方', value: `${a.totals.rx} 张` },
              { label: '配送发药', value: `${a.totals.rxDelivered} 单` },
            ],
          };
        case 's8':
          return { categories: buckets, series: [{ name: '处方', data: a.rxHourly }] };
        default:
          return null;
      }
    }

    if (page === 'home') {
      switch (region) {
        case 'm2':
          // 双轴柱线：门诊量（线，左轴）+ 在线问诊（柱，右轴）。量级差 3 倍放一根轴上，
          // 问诊那条会被压成贴底的平线，看不出趋势，所以首页这块走 dual
          return {
            categories: a.days,
            series: [
              { name: '门诊量', data: a.outp7 },
              { name: '在线问诊', data: a.cons7 },
            ],
          };
        case 'm3': {
          const rows = a.depts as Array<{
            dept: string;
            count: number;
            offline: number;
            wait: string;
            waitMin: number;
          }>;
          const top = rows.slice(0, 5);
          const rest = rows.slice(5);
          const restOnline = rest.reduce((n, x) => n + x.count, 0);
          const restOffline = rest.reduce((n, x) => n + x.offline, 0);
          const wait = restOffline
            ? Math.round(rest.reduce((n, x) => n + x.offline * x.waitMin, 0) / restOffline)
            : 0;
          return {
            list: [
              ...top.map((x) => ({
                dept: x.dept,
                online: x.count,
                offline: x.offline,
                wait: x.wait,
              })),
              { dept: '其他科室', online: restOnline, offline: restOffline, wait: `${wait} 分钟` },
            ],
          };
        }
        case 'm5':
          return {
            series: [
              {
                name: '单',
                data: [
                  { name: '在线问诊', value: a.onlineService.consult },
                  { name: '预约挂号', value: a.onlineService.appoint },
                  { name: '报告查询', value: a.onlineService.reportQuery },
                  { name: '在线续方', value: a.onlineService.renew },
                ],
              },
            ],
          };
        case 'm7':
          return { list: a.agentTasks };
        case 'm8':
          return {
            categories: buckets,
            series: [
              { name: '门诊', data: a.outpBucket },
              {
                name: '在线问诊',
                data: buckets.map(
                  (_: string, i: number) =>
                    a.consultHourly.text[i] + a.consultHourly.video[i] + a.consultHourly.phone[i],
                ),
              },
            ],
          };
        default:
          return null;
      }
    }

    if (page === 'nav2') {
      switch (region) {
        case 's1':
          return {
            items: [
              { label: '今日门诊', value: `${a.totals.outpatient.toLocaleString('zh-CN')} 人次` },
              { label: '预约就诊率', value: `${a.avgAppt.toFixed(0)}%` },
              { label: '平均等候', value: `${a.avgWait} 分钟` },
            ],
          };
        case 's2':
          return { categories: a.days, series: [{ name: '门诊量', data: a.outp7 }] };
        case 's3': {
          const rows = a.depts as Array<{
            dept: string;
            offline: number;
            apptMin: number;
            waitMin: number;
          }>;
          const top = rows.slice(0, 5);
          const rest = rows.slice(5);
          const restCount = rest.reduce((n, x) => n + x.offline, 0);
          const restAppt = restCount
            ? rest.reduce((n, x) => n + x.offline * x.apptMin, 0) / restCount
            : 0;
          const restWait = restCount
            ? Math.round(rest.reduce((n, x) => n + x.offline * x.waitMin, 0) / restCount)
            : 0;
          return {
            list: [
              ...top.map((x) => ({
                dept: x.dept,
                count: x.offline,
                appt: `${x.apptMin.toFixed(0)}%`,
                wait: `${x.waitMin} 分钟`,
              })),
              {
                dept: '其他科室',
                count: restCount,
                appt: `${restAppt.toFixed(0)}%`,
                wait: `${restWait} 分钟`,
              },
            ],
          };
        }
        case 's5':
          return {
            series: [
              {
                name: '人次',
                data: [
                  { name: '手机端', value: a.regChannel.mobile },
                  { name: '自助机', value: a.regChannel.kiosk },
                  { name: '人工窗口', value: a.regChannel.counter },
                  { name: '诊间加号', value: a.regChannel.addOn },
                ],
              },
            ],
          };
        case 's7':
          return { list: a.beds };
        case 's8':
          return { categories: a.hours, series: [{ name: '人次', data: a.outpHour }] };
        default:
          return null;
      }
    }

    if (page === 'nav3') {
      switch (region) {
        case 's3':
          return { list: a.aiCases };
        case 's5':
          return { series: [{ name: '次', data: a.aiItems }] };
        case 's6':
          return { list: a.aiAbilities };
        case 's8':
          return { categories: buckets, series: [{ name: '次', data: a.aiHourly }] };
        default:
          return null;
      }
    }

    if (page === 'nav4') {
      switch (region) {
        case 's1':
          return {
            items: [
              { label: '在管患者', value: `${a.totals.managed.toLocaleString('zh-CN')} 人` },
              { label: '血压达标率', value: '78.6%' },
              { label: '血糖达标率', value: '64.2%' },
            ],
          };
        case 's3':
          return { list: a.followTasks };
        case 's5':
          return { series: [{ name: '人', data: a.diseases }] };
        case 's7':
          return { list: a.lostRows };
        case 's8':
          return {
            categories: ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'],
            series: [{ name: '次', data: a.outboundHourly }],
          };
        default:
          return null;
      }
    }

    return null;
  }

  /** 供自检/联调查看整份聚合快照 */
  snapshot(): Record<string, any> {
    return this.load();
  }
}
