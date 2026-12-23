import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';

/**
 * 互联网医院 · 业务日聚合数据（大屏取数的真实来源）
 *
 * 为什么要这张表：批次 A~D 之前，大屏 49 个数据源里 48 个是 catch-all mock，
 * 任何 URL 都返回「指标一 / 示例数据」。页面能看，但接口是假的——改绑定没有意义，
 * 也没法回答"这个数字从哪来"。
 *
 * 这里把一整天（默认业务日 2026-12-23）的门诊 / 在线问诊 / 处方按维度落成聚合快照，
 * 各子页按 region 取自己那一片。数据是**种子生成后入库**，不是每次请求随机造：
 * 同一份库里读出来的数，刷新、重启、换浏览器都一致，可被质控和审计追问。
 *
 * 一致性口径（写死在 TOTAL 里，任何维度都必须收敛到它）：
 *   在线问诊 2860 = 图文 1658 + 视频 772 + 电话 430
 *   处方 412 = 已审方 412 ≥ 已配送 386
 * 每小时/每科室的分配用最大余数法收敛到总数，不用 round 拼差值，
 * 否则各切片加起来总差 1~3，落到大屏上就是"环图和曲线对不上"。
 */
@Injectable()
export class MedicalAnalyticsService implements OnModuleInit {
  private readonly logger = new Logger('MedicalAnalytics');
  private readonly key = 'nav1@v2';
  private ready = false;

  /** 业务日与总量：与 /api/medical/live 的 counters 同源口径 */
  static readonly BIZ_DATE = '2026-12-23';
  static readonly TOTAL = {
    outpatient: 8642,
    consult: 2860,
    aiRead: 1204,
    queue: 12,
    rx: 412,
    rxDelivered: 386,
  };
  static readonly CHANNEL = { text: 1658, video: 772, phone: 430 };
  static readonly BUCKETS = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
  /** 按门诊作息的小时权重（和 = 1） */
  static readonly BUCKET_W = [0.1, 0.17, 0.13, 0.19, 0.2, 0.13, 0.08];
  /** 科室占比（和 = 1），名称与真实互联网医院科室对齐 */
  static readonly DEPTS: Array<[string, number]> = [
    ['全科医学', 0.36],
    ['心血管内科', 0.19],
    ['内分泌科', 0.13],
    ['呼吸内科', 0.09],
    ['儿科', 0.08],
    ['皮肤科', 0.06],
    ['神经内科', 0.04],
    ['消化内科', 0.025],
    ['妇产科', 0.015],
    ['骨科', 0.007],
    ['眼科', 0.003],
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

  /** 生成一天的聚合快照（纯函数、无随机，同参数永远同结果） */
  private build(): Record<string, unknown> {
    const { TOTAL, CHANNEL, BUCKETS, BUCKET_W, DEPTS } = MedicalAnalyticsService;
    const textHourly = MedicalAnalyticsService.allocate(CHANNEL.text, BUCKET_W);
    const videoHourly = MedicalAnalyticsService.allocate(CHANNEL.video, BUCKET_W);
    const rxHourly = MedicalAnalyticsService.allocate(TOTAL.rx, BUCKET_W);

    const deptRows = MedicalAnalyticsService.allocate(
      TOTAL.consult,
      DEPTS.map(([, w]) => w),
    ).map((count, i) => {
      const [dept] = DEPTS[i];
      // 响应时长与好评率由科室序号推出，保持稳定可解释：专科越细分，响应越慢、好评略低
      const resp = (2.1 + i * 0.3).toFixed(1);
      const rate = (98.6 - i * 0.4).toFixed(1);
      return { dept, count, resp: `${resp} 分钟`, rate: `${rate}%` };
    });

    return {
      bizDate: MedicalAnalyticsService.BIZ_DATE,
      totals: TOTAL,
      channel: CHANNEL,
      buckets: BUCKETS,
      consultHourly: { text: textHourly, video: videoHourly },
      depts: deptRows,
      rxHourly,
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
      `已生成业务日聚合种子：${MedicalAnalyticsService.BIZ_DATE}（问诊 ${MedicalAnalyticsService.TOTAL.consult} / 处方 ${MedicalAnalyticsService.TOTAL.rx}）`,
    );
    return fresh;
  }

  /** 某个 region 需要的形态：组件要什么就给什么，前端不用再"猜字段" */
  region(page: string, region: string): { code: number; data: unknown } | null {
    if (page !== 'nav1') return null;
    const a = this.load();
    const buckets: string[] = a.buckets;
    switch (region) {
      case 's2':
        return {
          code: 200,
          data: {
            categories: buckets,
            series: [
              { name: '图文问诊', data: a.consultHourly.text },
              { name: '视频问诊', data: a.consultHourly.video },
            ],
          },
        };
      case 's3': {
        // 大屏这块格子只容得下 3 行数据：前 2 个科室单列，其余合并成「其他科室」，
        // 合并行的问诊量/响应/好评按量加权算出，保证与总量 2860 精确对得上（不能用平均值糊）
        const rows = a.depts as Array<{ dept: string; count: number; resp: string; rate: string }>;
        const top = rows.slice(0, 2);
        const rest = rows.slice(2);
        const restCount = rest.reduce((n, r) => n + r.count, 0);
        const wavg = (pick: (r: any) => number) =>
          restCount ? rest.reduce((n, r) => n + r.count * pick(r), 0) / restCount : 0;
        const list = restCount
          ? [
              ...top,
              {
                dept: '其他科室',
                count: restCount,
                resp: `${wavg((r) => parseFloat(r.resp)).toFixed(1)} 分钟`,
                rate: `${wavg((r) => parseFloat(r.rate)).toFixed(1)}%`,
              },
            ]
          : top;
        return { code: 200, data: { list } };
      }
      case 's5':
        return {
          code: 200,
          data: {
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
          },
        };
      case 's6':
        return {
          code: 200,
          data: {
            items: [
              { label: '电子处方', value: `${a.totals.rx} 张` },
              { label: '药师审方', value: `${a.totals.rx} 张` },
              { label: '配送发药', value: `${a.totals.rxDelivered} 单` },
            ],
          },
        };
      case 's8':
        return {
          code: 200,
          data: { categories: buckets, series: [{ name: '处方', data: a.rxHourly }] },
        };
      case 's1':
        // 与 /api/medical/live 的 counters 保持同一批数字
        return {
          code: 200,
          data: {
            items: [
              { label: '今日门诊', value: `${a.totals.outpatient}`, unit: '人次' },
              { label: '在线问诊', value: `${a.totals.consult}`, unit: '单' },
              { label: 'AI 报告解读', value: `${a.totals.aiRead}`, unit: '份' },
              { label: '待接诊队列', value: `${a.totals.queue}`, unit: '人' },
            ],
          },
        };
      default:
        return null;
    }
  }

  /** 供自检/联调查看整份聚合快照 */
  snapshot(): Record<string, any> {
    return this.load();
  }
}
