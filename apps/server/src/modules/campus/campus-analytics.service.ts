import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { CampusSecurityService } from './campus-security.service';

/**
 * 智慧校园 · 校情聚合数据（大屏取数的真实来源）
 *
 * 为什么要有这一层：campus 模板此前是 25 个行业里唯一「场景串味 + 数据全占位」的模板——
 * 中心主视觉和园区共用一张厂区平面，指标是「A-101 教室 86%」「监控点 01」这种通用壳，
 * 全部内联样例、没有一条真实接口。要做到能对外交付，先把**一天的校情**落成可追问的聚合。
 *
 * 口径（写死在 T 里，任何维度都必须收敛回它，改总数时派生指标自动跟着变）：
 *   在校学生 12,860 = 本科 9,120 + 硕士 2,986 + 博士 754
 *   今日入校 8,198 = 西门 4,286 + 南门 2,486 + 东门 862 + 北门 486 + 小西门 78
 *   今日出校 7,912 = 西门 3,912 + 南门 2,214 + 东门 1,486 + 北门 300
 *   今日排课 512 节 = 教一 152 + 教二 134 + 教三 96 + 教四 38 + 未来学习 92
 *   教室 186 间 = 教一 32 + 教二 28 + 教三 62 + 教四 46 + 未来学习 18
 *   今日用电 42,860 kWh = 教学楼 15,860 + 宿舍 18,240 + 食堂 4,860 + 公共服务 3,900
 *                      = 空调 19,286 + 照明 9,860 + 插座设备 8,214 + 动力 5,500
 *   今日报修 186 单 = 已完工 162 + 处理中 18 + 超时 6（完工率 87.1%）
 *   食堂就餐 8,620 人次 = 综合食堂 3,286 + 老食堂 2,840 + 学苑风味 2,494
 *   一卡通消费 28.6 万 = 食堂 18.2 + 超市 5.4 + 其他 5.0
 *   快递到件 6,842 = 已取 5,960 + 滞留 882
 *
 * 分时 / 分楼栋一律走最大余数法 allocate()，不用 round 拼差值——否则各切片加起来差 1~3，
 * 落到大屏上就是"环图和明细对不上"，这类问题在医疗批次里已经踩过一次。
 */
@Injectable()
export class CampusAnalyticsService implements OnModuleInit {
  private readonly logger = new Logger('CampusAnalytics');

  static readonly BIZ_DATE = '2026-12-24';
  static readonly DAYS = ['12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24'];
  /** 近 7 日安防事件（起），末位与 T.events 对齐 */
  static readonly EVENT_7D = [8, 13, 11, 14, 9, 12, 12];

  /** 全局总量：所有页面的分项都必须收敛到这里 */
  static readonly T = {
    students: 12860,
    undergrad: 9120,
    master: 2986,
    phd: 754,
    staff: 986,
    onCampus: 11326,
    attendance: 98.2,
    attendanceStudents: 8642,
    gatesIn: 8198,
    gatesOut: 7912,
    courses: 512,
    classrooms: 186,
    classroomBusy: 153,
    cameras: 486,
    cameraOnline: 481,
    events: 12,
    eventHandled: 11,
    power: 42860,
    water: 1286,
    area: 280000,
    powerYoy: -3.8,
    powerPeak: 2860,
    tickets: 186,
    ticketDone: 162,
    ticketDoing: 18,
    ticketOverdue: 6,
    avgHours: 2.4,
    meals: 8620,
    cardSpend: 28.6,
    express: 6842,
    expressTaken: 5960,
  };

  static readonly GATE_IN: Array<[string, number]> = [
    ['西门', 4286],
    ['南门', 2486],
    ['东门', 862],
    ['北门', 486],
    ['小西门', 78],
  ];
  static readonly GATE_OUT: Array<[string, number]> = [
    ['西门', 3912],
    ['南门', 2214],
    ['东门', 1486],
    ['北门', 300],
  ];
  /** 用电分区域（合计 = power） */
  static readonly POWER_AREA: Array<[string, number]> = [
    ['教学楼', 15860],
    ['学生宿舍', 18240],
    ['食堂', 4860],
    ['公共服务', 3900],
  ];
  /** 用电分项（合计 = power） */
  static readonly POWER_ITEM: Array<[string, number]> = [
    ['空调', 19286],
    ['照明', 9860],
    ['插座设备', 8214],
    ['动力（电梯/水泵）', 5500],
  ];
  /** 楼栋用电（合计 = power） */
  static readonly BUILDING_POWER: Array<[string, number, number]> = [
    // [楼栋, 今日 kWh, 同比 %]
    ['学5楼', 4860, -2.4],
    ['综合食堂', 4860, -5.2],
    ['学6公寓', 4420, 1.6],
    ['教一楼', 3860, -6.8],
    ['北邮体育馆', 3860, -1.2],
    ['其他 25 栋', 21000, -3.5],
  ];
  /** 今日排课（合计 = courses） */
  static readonly COURSE_BY_BLD: Array<[string, number, number, number]> = [
    // [楼栋, 课时, 教室数, 到课率 %]
    ['教一楼', 152, 32, 96.4],
    ['教二楼', 134, 28, 95.8],
    ['教三楼', 96, 62, 94.6],
    ['教四楼', 38, 46, 97.2],
    ['未来学习大楼', 92, 18, 97.6],
  ];
  /** 事件类型（合计 = events） */
  static readonly EVENT_TYPE: Array<[string, number]> = [
    ['门禁异常', 5],
    ['周界触发', 2],
    ['滞留/行为', 3],
    ['消防告警', 2],
  ];
  /** 报修类型（合计 = tickets） */
  static readonly TICKET_TYPE: Array<[string, number]> = [
    ['水电', 68],
    ['网络', 42],
    ['家具门窗', 36],
    ['空调暖通', 24],
    ['其他', 16],
  ];

  /** 两小时一格的作息权重（教学为主） */
  static readonly BUCKETS = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
  static readonly BUCKET_W = [0.19, 0.18, 0.1, 0.18, 0.17, 0.11, 0.07];
  /** 校门出入按整点（早入 / 晚出两个峰） */
  static readonly HOURS = ['07:00', '08:00', '09:00', '11:00', '12:00', '17:00', '18:00'];
  static readonly IN_W = [0.16, 0.26, 0.14, 0.09, 0.12, 0.13, 0.1];
  static readonly OUT_W = [0.05, 0.06, 0.09, 0.14, 0.19, 0.27, 0.2];
  /** 24h 用电权重（夜间基荷 + 白天双峰） */
  static readonly CLOCK = ['02:00', '06:00', '08:00', '10:00', '14:00', '18:00', '20:00', '22:00'];
  static readonly CLOCK_W = [0.045, 0.05, 0.12, 0.17, 0.18, 0.16, 0.17, 0.115];

  static readonly POWER_7D = [43860, 44120, 42680, 43250, 44860, 43120, 42860];
  static readonly TICKET_7D = [168, 186, 174, 192, 186, 172, 186];
  static readonly IN_7D = [7862, 8124, 7986, 8210, 8012, 8086, 8198];
  static readonly OUT_7D = [7586, 7840, 7706, 7922, 7732, 7803, 7912];

  private ready = false;

  constructor(private readonly security: CampusSecurityService) {
    // 数据是纯内存种子（无外部依赖），启动时可直接算，不必等 DB
    this.logger.log(`校情快照就绪 · 业务日 ${CampusAnalyticsService.BIZ_DATE}`);
    this.ready = true;
  }

  onModuleInit(): void {
    this.ready = true;
  }

  /** 最大余数法：把 total 按权重切成整数，和恒等于 total */
  static allocate(total: number, weights: number[]): number[] {
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    const raw = weights.map((w) => (total * w) / sum);
    const base = raw.map((x) => Math.floor(x));
    let rest = total - base.reduce((a, b) => a + b, 0);
    const order = raw
      .map((x, i) => ({ i, frac: x - Math.floor(x) }))
      .sort((a, b) => b.frac - a.frac);
    for (const o of order) {
      if (rest <= 0) break;
      base[o.i] += 1;
      rest -= 1;
    }
    return base;
  }

  /** 按量加权平均（派生指标不写死） */
  static wavg(vals: number[], weights: number[]): number {
    const w = weights.reduce((a, b) => a + b, 0) || 1;
    return vals.reduce((a, v, i) => a + v * weights[i], 0) / w;
  }

  private get T() {
    return CampusAnalyticsService.T;
  }

  private pct(a: number, b: number, digits = 1): string {
    return `${((a / (b || 1)) * 100).toFixed(digits)}%`;
  }

  private num(n: number): string {
    return n.toLocaleString('zh-CN');
  }

  private build() {
    const T = this.T;
    const B = CampusAnalyticsService.BUCKETS;
    const hours = CampusAnalyticsService.HOURS;
    const clock = CampusAnalyticsService.CLOCK;

    const inHourly = CampusAnalyticsService.allocate(T.gatesIn, CampusAnalyticsService.IN_W);
    const outHourly = CampusAnalyticsService.allocate(T.gatesOut, CampusAnalyticsService.OUT_W);
    const clsBusy = CampusAnalyticsService.allocate(T.classrooms, CampusAnalyticsService.BUCKET_W);
    const powerHour = CampusAnalyticsService.allocate(T.power, CampusAnalyticsService.CLOCK_W);
    const ticketHour = CampusAnalyticsService.allocate(
      T.tickets,
      CampusAnalyticsService.BUCKET_W,
    );
    const eventHour = CampusAnalyticsService.allocate(
      T.events,
      [0.12, 0.16, 0.1, 0.14, 0.16, 0.18, 0.14],
    );

    return {
      date: CampusAnalyticsService.BIZ_DATE,
      totals: {
        ...T,
        ticketRate: Number(((T.ticketDone / T.tickets) * 100).toFixed(1)),
        eventRate: Number(((T.eventHandled / T.events) * 100).toFixed(1)),
        cameraRate: Number(((T.cameraOnline / T.cameras) * 100).toFixed(1)),
        unitPower: Number((T.power / T.area).toFixed(3)),
        expressLeft: T.express - T.expressTaken,
        spend: T.cardSpend,
      },
      gates: {
        in: CampusAnalyticsService.GATE_IN,
        out: CampusAnalyticsService.GATE_OUT,
      },
      powerArea: CampusAnalyticsService.POWER_AREA,
      powerItem: CampusAnalyticsService.POWER_ITEM,
      buildings: CampusAnalyticsService.BUILDING_POWER,
      courses: CampusAnalyticsService.COURSE_BY_BLD,
      eventType: CampusAnalyticsService.EVENT_TYPE,
      ticketType: CampusAnalyticsService.TICKET_TYPE,
      inHourly: hours.map((h, i) => [h, inHourly[i]] as [string, number]),
      outHourly: hours.map((h, i) => [h, outHourly[i]] as [string, number]),
      clsHourly: B.map((h, i) => [h, clsBusy[i]] as [string, number]),
      powerHour: clock.map((h, i) => [h, powerHour[i]] as [string, number]),
      ticketHour: B.map((h, i) => [h, ticketHour[i]] as [string, number]),
      eventHour: B.map((h, i) => [h, eventHour[i]] as [string, number]),
      // 今日实时事件（安防页与首页共用一份，按时间倒序）
      events: [
        { at: '09:46', where: '西门 3 号闸机', what: '尾随进入', level: '预警', status: '已处置' },
        { at: '09:12', where: '西侧周界 4 区', what: '围栏触发', level: '提示', status: '已复核' },
        { at: '08:52', where: '教二楼 207', what: '多媒体离线', level: '提示', status: '处理中' },
        { at: '08:31', where: '小西门', what: '非授权进入', level: '预警', status: '已核验' },
        { at: '08:06', where: '综合食堂 2 层', what: '烟感告警', level: '严重', status: '误报' },
        { at: '07:48', where: '南门车行道闸', what: '临停超时', level: '提示', status: '已劝离' },
      ],
      // 今日报修工单（后勤页表格）
      tickets: [
        { no: 'HQ-0186', where: '学 5 楼 417', type: '水电', desc: '卫生间下水堵塞', at: '09:42', status: '处理中' },
        { no: 'HQ-0172', where: '教二楼 207', type: '网络', desc: '投影网络不通', at: '09:05', status: '已完工' },
        { no: 'HQ-0151', where: '综合食堂 3 层', type: '空调暖通', desc: '排风口异响', at: '08:26', status: '已完工' },
        { no: 'HQ-0118', where: '学 6 公寓 206', type: '家具门窗', desc: '柜门合页脱落', at: '07:58', status: '已完工' },
        { no: 'HQ-0092', where: '教三楼 305', type: '水电', desc: '插座无电', at: '07:21', status: '超时' },
      ],
      // 超限与节能（能耗页表格）
      overLimit: [
        { bld: '科研楼', item: '空调用电', now: '86.4 kWh/h', limit: '80 kWh/h', since: '14:20', status: '待复核' },
        { bld: '学 5 楼', item: '夜间基荷', now: '18.6 kWh/h', limit: '15 kWh/h', since: '02:40', status: '已关灯' },
        { bld: '教三楼', item: '照明时长', now: '22:30 未关', limit: '22:00', since: '22:31', status: '已提醒' },
      ],
      // 教室明细（教学页表格）
      rooms: [
        { room: '教一-101', bld: '教一楼', cap: 120, use: 118, status: '使用中' },
        { room: '教一-204', bld: '教一楼', cap: 90, use: 86, status: '使用中' },
        { room: '教二-305', bld: '教二楼', cap: 90, use: 74, status: '使用中' },
        { room: '教三-102', bld: '教三楼', cap: 180, use: 0, status: '空闲' },
        { room: '未来-A203', bld: '未来学习大楼', cap: 48, use: 46, status: '研讨中' },
      ],
      mealsSplit: [
        ['综合食堂', 3286],
        ['老食堂', 2840],
        ['学苑风味餐厅', 2494],
      ] as Array<[string, number]>,
      spendSplit: [
        ['食堂', 18.2],
        ['超市', 5.4],
        ['其他', 5.0],
      ] as Array<[string, number]>,
    };
  }

  private cache: ReturnType<CampusAnalyticsService['build']> | null = null;

  private snap() {
    if (!this.cache) this.cache = this.build();
    return this.cache;
  }

  snapshot() {
    const a = this.snap();
    return { bizDate: a.date, totals: a.totals, ready: this.ready };
  }

  /**
   * 大屏取数：/api/campus/analytics/<页面>/<区域>
   * 返回已按组件形态组织好的数据（StatCard→items、Chart→series、Table→list）
   */
  region(page: string, region: string): { code: number; data: unknown } | null {
    const a = this.snap();
    const T = a.totals;

    if (page === 'home') {
      switch (region) {
        case 'm1':
          return {
            code: 200,
            data: {
              items: [
                { label: '在校学生', value: this.num(T.students), unit: '人' },
                { label: '今日在校', value: this.num(T.onCampus), unit: '人' },
                { label: '今日出勤率', value: `${T.attendance}%` },
              ],
            },
          };
        case 'm2':
          return {
            code: 200,
            data: {
              categories: CampusAnalyticsService.DAYS,
              series: [
                { name: '入校', data: CampusAnalyticsService.IN_7D },
                { name: '出校', data: CampusAnalyticsService.OUT_7D },
              ],
            },
          };
        case 'm3':
          return {
            code: 200,
            data: {
              list: a.courses.map(([bld, courses, rooms, rate]) => ({
                bld,
                rooms: `${rooms} 间`,
                courses: `${courses} 节`,
                rate: `${rate}%`,
              })),
            },
          };
        case 'm5':
          return {
            code: 200,
            data: {
              series: [
                {
                  name: 'kWh',
                  data: a.powerArea.map(([name, value]) => ({ name, value })),
                },
              ],
            },
          };
        case 'm6':
          return {
            code: 200,
            data: {
              items: [
                { label: '今日消费', value: `${T.spend}`, unit: '万元' },
                { label: '食堂就餐', value: this.num(T.meals), unit: '人次' },
                { label: '快递到件', value: this.num(T.express), unit: '件' },
              ],
            },
          };
        case 'm7':
          return { code: 200, data: { list: a.events } };
        case 'm8':
          return {
            code: 200,
            data: {
              categories: a.buildings.map(([b]) => b),
              series: [{ name: 'kWh', data: a.buildings.map(([, v]) => v) }],
            },
          };
        default:
          return null;
      }
    }

    if (page === 'nav1') {
      switch (region) {
        case 's1':
          return {
            code: 200,
            data: {
              items: [
                { label: '今日排课', value: `${T.courses}`, unit: '节' },
                { label: '教室在用', value: `${T.classroomBusy}/${T.classrooms}`, unit: '间' },
                { label: '到课率', value: `${this.pct(T.attendanceStudents, 8986)}` },
              ],
            },
          };
        case 's2':
          return {
            code: 200,
            data: {
              categories: a.clsHourly.map(([h]) => h),
              series: [
                { name: '普通教室', data: a.clsHourly.map(([, v]) => Math.round(v * 0.72)) },
                { name: '智慧教室', data: a.clsHourly.map(([, v]) => v - Math.round(v * 0.72)) },
              ],
            },
          };
        case 's3':
          return { code: 200, data: { list: a.rooms } };
        case 's5':
          return {
            code: 200,
            data: {
              series: [
                {
                  name: '间',
                  data: [
                    { name: '多媒体教室', value: 118 },
                    { name: '普通教室', value: 32 },
                    { name: '智慧教室', value: 22 },
                    { name: '研讨型教室', value: 14 },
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
                { label: '多媒体在线', value: '182/186', unit: '间' },
                { label: '课表冲突', value: '0', unit: '起' },
                { label: '自习室开放', value: '36', unit: '间' },
              ],
            },
          };
        case 's7':
          return {
            code: 200,
            data: {
              list: [
                { room: '教三-102', bld: '教三楼', cap: 180, use: 0, status: '空闲' },
                { room: '教四-201', bld: '教四楼', cap: 90, use: 0, status: '空闲' },
                { room: '教二-207', bld: '教二楼', cap: 90, use: 0, status: '设备离线' },
                { room: '未来-A203', bld: '未来学习', cap: 48, use: 46, status: '研讨中' },
              ],
            },
          };
        case 's8':
          return {
            code: 200,
            data: {
              categories: a.clsHourly.map(([h]) => h),
              series: [{ name: '进出人次', data: a.clsHourly.map(([, v]) => v * 12) }],
            },
          };
        default:
          return null;
      }
    }

    if (page === 'nav2') {
      const sum = this.security.summary();
      switch (region) {
        case 's1':
          return {
            code: 200,
            data: {
              // 事件数与处置率从安防事件表算：后台处置一次，大屏下一次轮询就变
              items: [
                { label: '视频在线', value: `${T.cameraOnline}/${T.cameras}`, unit: '路' },
                { label: '今日事件', value: `${sum.total}`, unit: '起' },
                { label: '处置率', value: `${sum.rate}%` },
              ],
            },
          };
        case 's2':
          return {
            code: 200,
            data: {
              categories: a.inHourly.map(([h]) => h),
              series: [
                { name: '入校', data: a.inHourly.map(([, v]) => v) },
                { name: '出校', data: a.outHourly.map(([, v]) => v) },
              ],
            },
          };
        case 's3':
          return { code: 200, data: { list: a.events } };
        case 's5':
          return {
            code: 200,
            data: {
              series: [
                { name: '起', data: sum.byType },
              ],
            },
          };
        case 's6':
          return {
            code: 200,
            data: {
              items: [
                { label: '人脸闸机', value: '28', unit: '台' },
                { label: '在线', value: '27', unit: '台' },
                { label: '车行道闸', value: '8/8', unit: '台' },
              ],
            },
          };
        case 's7':
          return {
            code: 200,
            data: {
              list: a.gates.in.map(([gate, inflow], i) => ({
                gate,
                people: this.num(inflow),
                car: this.num([1246, 862, 148, 96, 0][i] ?? 0),
                status: i === 4 ? '限时开放' : '正常',
              })),
            },
          };
        case 's8':
          return {
            code: 200,
            data: {
              categories: CampusAnalyticsService.DAYS,
              series: [{ name: '起', data: CampusAnalyticsService.EVENT_7D }],
            },
          };
        default:
          return null;
      }
    }

    if (page === 'nav3') {
      switch (region) {
        case 's1':
          return {
            code: 200,
            data: {
              items: [
                { label: '今日用电', value: this.num(T.power), unit: 'kWh' },
                { label: '今日用水', value: this.num(T.water), unit: '吨' },
                { label: '单位面积', value: `${T.unitPower}`, unit: 'kWh/㎡' },
              ],
            },
          };
        case 's2':
          return {
            code: 200,
            data: {
              categories: a.powerHour.map(([h]) => h),
              series: [{ name: 'kW', data: a.powerHour.map(([, v]) => v) }],
            },
          };
        case 's3':
          return {
            code: 200,
            data: {
              list: a.buildings.map(([bld, kwh, yoy]) => ({
                bld,
                kwh: this.num(kwh),
                share: `${((kwh / T.power) * 100).toFixed(1)}%`,
                yoy: `${yoy > 0 ? '+' : ''}${yoy}%`,
              })),
            },
          };
        case 's5':
          return {
            code: 200,
            data: {
              series: [
                { name: 'kWh', data: a.powerItem.map(([name, value]) => ({ name, value })) },
              ],
            },
          };
        case 's6':
          return {
            code: 200,
            data: {
              items: [
                { label: '同比', value: `${T.powerYoy}%` },
                { label: '峰值负荷', value: this.num(T.powerPeak), unit: 'kW' },
                { label: '超限', value: '2', unit: '项' },
              ],
            },
          };
        case 's7':
          return { code: 200, data: { list: a.overLimit } };
        case 's8':
          return {
            code: 200,
            data: {
              categories: CampusAnalyticsService.DAYS,
              series: [{ name: 'kWh', data: CampusAnalyticsService.POWER_7D }],
            },
          };
        default:
          return null;
      }
    }

    if (page === 'nav4') {
      switch (region) {
        case 's1':
          return {
            code: 200,
            data: {
              items: [
                { label: '今日报修', value: `${T.tickets}`, unit: '单' },
                { label: '完工率', value: `${T.ticketRate}%` },
                { label: '平均完工', value: `${T.avgHours}`, unit: '小时' },
              ],
            },
          };
        case 's2':
          return {
            code: 200,
            data: {
              categories: CampusAnalyticsService.DAYS,
              series: [{ name: '工单', data: CampusAnalyticsService.TICKET_7D }],
            },
          };
        case 's3':
          return { code: 200, data: { list: a.tickets } };
        case 's5':
          return {
            code: 200,
            data: {
              series: [
                { name: '单', data: a.ticketType.map(([name, value]) => ({ name, value })) },
              ],
            },
          };
        case 's6':
          return {
            code: 200,
            data: {
              items: [
                { label: '食堂就餐', value: this.num(T.meals), unit: '人次' },
                { label: '快递到件', value: this.num(T.express), unit: '件' },
                { label: '滞留件', value: this.num(T.expressLeft), unit: '件' },
              ],
            },
          };
        case 's7':
          return {
            code: 200,
            data: {
              list: [
                { item: '食堂留样', qty: '48 份', state: '合格', note: '每日 3 餐留样 48h' },
                { item: '冷链库存', qty: '1.2 吨', state: '正常', note: '2 台冷库 -18 ℃' },
                { item: '保洁耗材', qty: '286 件', state: '偏低', note: '预计 6 天用完' },
                { item: '维修备件', qty: '142 件', state: '正常', note: '水暖件占 62%' },
              ],
            },
          };
        case 's8':
          return {
            code: 200,
            data: {
              categories: a.ticketHour.map(([h]) => h),
              series: [{ name: '单', data: a.ticketHour.map(([, v]) => v) }],
            },
          };
        default:
          return null;
      }
    }

    return null;
  }
}
