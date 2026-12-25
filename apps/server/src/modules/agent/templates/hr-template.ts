/**
 * 智慧 HR · 人力数字化行业模板
 *
 * 为什么单独成文件：模板本体 6 页 × 8 区全是"配数据"的活，塞回 industry-templates.ts
 * 会让那个文件从 1000 行涨到 1600 行，后面再改医疗/化工就找不着了。
 *
 * 取数约定（和医疗域一致，扁平返回，不用 envelope）：
 *  - 一页一个接口 `/api/hr/page/<pageKey>`，返回 m1..m8
 *  - 每个区域 options.dataPath 指到自己那块，options.dataPolicy='source-first'
 *  - 首页 center 是场景（hr-hq），没有 binding
 */

type Zone = 'left-top' | 'left-middle' | 'left-bottom' | 'center' | 'right-top' | 'right-middle' | 'right-bottom' | 'bottom';

interface HrRegion {
  id: string;
  zone: Zone;
  component: string;
  icon?: string;
  title: string;
  options: Record<string, unknown>;
  binding?: { type: 'rest'; url: string; method: 'GET'; poll: number };
}

interface HrPage {
  menuKey: string;
  title: string;
  layout: string;
  regions: HrRegion[];
}

export interface HrTemplate {
  key: string;
  name: string;
  industry: string[];
  description: string;
  theme: string;
  layout: string;
  ratio: string;
  menu: Array<{ key: string; label: string }>;
  projectName: string;
  home: { title: string; regions: HrRegion[] };
  subPages: HrPage[];
  notes: string;
}

const bind = (page: string) => ({ type: 'rest' as const, url: `/api/hr/page/${page}`, method: 'GET' as const, poll: 15000 });

/** 一个区域：给数据位、给样例、给绑定。样例不是装饰，接口挂掉时大屏还得有东西看 */
function r(
  page: string,
  zone: Zone,
  component: string,
  title: string,
  icon: string,
  dataPath: string,
  options: Record<string, unknown>,
): HrRegion {
  return {
    id: dataPath,
    zone,
    component,
    icon,
    title,
    options: { dataPolicy: 'source-first', dataPath, ...options },
    binding: bind(page),
  };
}

/** 八个区的骨架：左三 + 中 + 右三 + 底一 */
function page8(page: string, defs: Array<[Zone, string, string, string, Record<string, unknown>]>): HrRegion[] {
  return defs.map(([zone, component, title, icon, options]) => r(page, zone, component, title, icon, options.dataPath as string, options));
}

/* ============================== 1. 运行总览 ============================== */

const HOME: HrRegion[] = [
  r('home', 'left-top', 'FreeStatCard', '人力态势', 'mdi:account-group', 'm1', {
    columns: 2,
    items: [
      { label: '在册人数', value: 221, unit: '人', delta: '编制 268' },
      { label: '编制达成率', value: '82%', delta: '缺口 47 人' },
      { label: '本月入职', value: 8, unit: '人' },
      { label: '本月离职', value: 3, unit: '人', delta: '流失率 1.4%' },
    ],
  }),
  r('home', 'left-middle', 'FreeChart', '近 12 个月在册与流动', 'mdi:chart-timeline-variant', 'm2', {
    chartType: 'dual',
    // 左轴折线=在册（200 量级），右轴柱=离职（2~4 量级）；两个轴不标名，柱子会被读成"在册掉了 100 人"
    unit: '在册(人)',
    unit2: '离职(人)',
    categories: ['01月', '02月', '03月', '04月', '05月', '06月', '07月', '08月', '09月', '10月', '11月', '12月'],
    series: [
      { name: '在册人数', data: [196, 198, 201, 204, 206, 209, 212, 214, 216, 218, 219, 221] },
      { name: '当月离职', data: [2, 3, 2, 4, 3, 2, 3, 2, 3, 3, 2, 3] },
    ],
  }),
  r('home', 'left-bottom', 'FreeTable', '部门编制达成', 'mdi:table-large', 'm3', {
    variant: 'table',
    fontSize: 12,
    pageSize: 6,
    scroll: true,
    columns: [
      { prop: 'dept', label: '部门' },
      { prop: 'plan', label: '编制', align: 'right' },
      { prop: 'actual', label: '在岗', align: 'right' },
      { prop: 'rate', label: '达成率', align: 'right' },
    ],
    data: [
      { dept: '研发中心', plan: 72, actual: 66, rate: '92%' },
      { dept: '销售一部', plan: 26, actual: 21, rate: '81%' },
      { dept: '信息技术部', plan: 26, actual: 24, rate: '92%' },
      { dept: '产品部', plan: 24, actual: 19, rate: '79%' },
      { dept: '客户成功部', plan: 18, actual: 13, rate: '72%' },
      { dept: '交付服务部', plan: 14, actual: 10, rate: '71%' },
    ],
  }),
  {
    id: 'm4',
    zone: 'center',
    component: 'IndustryScene',
    icon: 'mdi:office-building',
    title: '总部园区 · 四大中心人力分布',
    options: { industry: 'hr-hq', title: '总部园区 · 研发 / 产品 / 销售 / 职能 人力分布' },
  },
  r('home', 'right-top', 'FreeChart', '年龄结构', 'mdi:chart-donut', 'm5', {
    chartType: 'pie',
    showLegend: true,
    series: [{ name: '人数', data: [{ name: '25 岁以下', value: 34 }, { name: '25-29 岁', value: 78 }, { name: '30-34 岁', value: 62 }, { name: '35-39 岁', value: 34 }, { name: '40 岁以上', value: 13 }] }],
  }),
  r('home', 'right-middle', 'FreeStatCard', '人力结构', 'mdi:account-details', 'm6', {
    columns: 2,
    items: [
      { label: '平均司龄', value: 3.4, unit: '年' },
      { label: '本科及以上', value: '88%' },
      { label: '女性占比', value: '41%' },
      { label: '离职风险', value: 10, unit: '人', status: 'alarm' },
    ],
  }),
  r('home', 'right-bottom', 'FreeTable', '离职风险预警', 'mdi:account-alert', 'm7', {
    variant: 'table',
    fontSize: 12,
    pageSize: 6,
    scroll: true,
    columns: [
      { prop: 'name', label: '姓名' },
      { prop: 'dept', label: '部门' },
      { prop: 'risk', label: '风险分', align: 'right' },
      { prop: 'reason', label: '主要原因' },
    ],
    data: [
      { name: '示例', dept: '研发中心', risk: 78, reason: '绩效连续偏低' },
      { name: '示例', dept: '销售一部', risk: 74, reason: '薪资档位低于同级' },
    ],
  }),
  r('home', 'bottom', 'FreeChart', '学历结构', 'mdi:chart-bar', 'm8', {
    chartType: 'bar',
    categories: ['博士', '硕士', '本科', '大专'],
    series: [{ name: '人数', data: [9, 64, 122, 26] }],
  }),
];

/* ============================== 2. 组织与编制 ============================== */

const ORG: HrPage = {
  menuKey: 'org',
  title: '组织与编制',
  layout: 'screen-main',
  regions: page8('org', [
    ['left-top', 'FreeStatCard', '编制概况', 'mdi:sitemap', {
      dataPath: 'm1',
      items: [
        { label: '编制总数', value: 268, unit: '人' },
        { label: '在岗总数', value: 221, unit: '人' },
        { label: '组织缺口', value: 47, unit: '人', status: 'alarm' },
        { label: '管理幅度', value: '11.6', unit: '人/主管' },
      ],
    }],
    ['left-middle', 'FreeChart', '各部门编制与在岗', 'mdi:chart-bar', {
      dataPath: 'm2',
      chartType: 'bar',
      categories: ['总办', '人力', '财务', '法务', '信息', '采购', '研发', '产品', '销售一', '销售二', '客成', '交付'],
      series: [
        { name: '编制', data: [8, 16, 20, 10, 26, 14, 72, 24, 26, 20, 18, 14] },
        { name: '在岗', data: [4, 12, 20, 4, 21, 10, 67, 21, 22, 15, 16, 9] },
      ],
    }],
    ['left-bottom', 'FreeTable', '部门编制明细', 'mdi:table-large', {
      dataPath: 'm3',
      variant: 'table',
      fontSize: 12,
      pageSize: 6,
      scroll: true,
      columns: [
        { prop: 'dept', label: '部门' },
        { prop: 'city', label: '驻地' },
        { prop: 'plan', label: '编制', align: 'right' },
        { prop: 'actual', label: '在岗', align: 'right' },
        { prop: 'gap', label: '缺口', align: 'right' },
      ],
      data: [{ dept: '研发中心', city: '北京', plan: 72, actual: 66, gap: 6 }],
    }],
    ['center', 'IndustryScene', '总部园区 · 部门编制热力', 'mdi:office-building', {
      dataPath: 'm4',
      industry: 'hr-hq',
      title: '各部门编制达成：研发 93% · 销售 85% · 交付 64%',
    }],
    ['right-top', 'FreeChart', '职能 / 业务配比', 'mdi:chart-donut', {
      dataPath: 'm5',
      chartType: 'ring',
      series: [{ name: '人数', data: [{ name: '职能', value: 104 }, { name: '业务', value: 117 }] }],
    }],
    ['right-middle', 'FreeStatCard', '组织健康度', 'mdi:account-supervisor', {
      dataPath: 'm6',
      items: [
        { label: '管理岗', value: 19, unit: '人' },
        { label: '试用期', value: 12, unit: '人' },
        { label: '职能占比', value: '47%' },
        { label: '业务占比', value: '53%' },
      ],
    }],
    // 右下的"职级分布表"和底部的"职级人数柱"信息重复，换成近 30 天缺口趋势：
    // 客户问"缺口是在收窄还是在扩大"，一张表答不了，一条线能答
    ['right-bottom', 'FreeChart', '近 30 天组织缺口', 'mdi:chart-areaspline', {
      dataPath: 'm7',
      chartType: 'area',
      showLegend: false,
      // 缺口常年在 45~55 之间波动，0 基线画出来就是一条平线；收窄到 40~60 才看得出"在收窄"。
      // ChartBase.axisRange 会校验：数据一旦跑出这个区间就自动回退到自动量程，不会截断
      axisMin: 40,
      axisMax: 60,
      categories: ['11/26', '12/01', '12/06', '12/11', '12/16', '12/21', '12/25'],
      series: [{ name: '缺口', data: [49, 48, 51, 50, 49, 48, 47] }],
    }],
    ['bottom', 'FreeChart', '职级人数', 'mdi:chart-bar', {
      dataPath: 'm8',
      chartType: 'bar',
      categories: ['P4', 'P5', 'P6', 'P7', 'P8', 'M1', 'M2'],
      series: [{ name: '人数', data: [48, 62, 54, 26, 12, 12, 7] }],
    }],
  ]),
};

/* ============================== 3. 考勤与在岗 ============================== */

const ATTENDANCE: HrPage = {
  menuKey: 'attendance',
  title: '考勤与在岗',
  layout: 'screen-main',
  regions: page8('attendance', [
    ['left-top', 'FreeStatCard', '今日考勤', 'mdi:calendar-check', {
      dataPath: 'm1',
      items: [
        { label: '今日出勤率', value: '97.2%' },
        { label: '迟到', value: 9, unit: '人次', status: 'alarm' },
        { label: '缺勤', value: 2, unit: '人次' },
        { label: '请假', value: 4, unit: '人次' },
      ],
    }],
    ['left-middle', 'FreeChart', '近 7 日出勤率', 'mdi:chart-line', {
      dataPath: 'm2',
      chartType: 'area',
      axisMin: 90,
      categories: ['12/19', '12/20', '12/21', '12/22', '12/23', '12/24', '12/25'],
      series: [{ name: '出勤率', data: [96.4, 97.1, 95.8, 96.9, 94.2, 97.5, 97.2] }],
    }],
    ['left-bottom', 'FreeTable', '部门出勤', 'mdi:table-large', {
      dataPath: 'm3',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'dept', label: '部门' },
        { prop: 'total', label: '应出勤', align: 'right' },
        { prop: 'ok', label: '实出勤', align: 'right' },
        { prop: 'rate', label: '出勤率', align: 'right' },
      ],
      data: [{ dept: '研发中心', total: 924, ok: 902, rate: '97.6%' }],
    }],
    ['center', 'IndustryScene', '总部园区 · 今日在岗', 'mdi:office-building', {
      dataPath: 'm4',
      industry: 'hr-hq',
      title: '今日出勤 97.2% · 迟到 9 人次 · 缺勤 2 人',
    }],
    ['right-top', 'FreeChart', '近 7 日迟到部门分布', 'mdi:chart-pie', {
      dataPath: 'm5',
      chartType: 'pie',
      showLegend: false,
      series: [{ name: '人次', data: [{ name: '研发中心', value: 4 }, { name: '销售一部', value: 2 }, { name: '交付服务部', value: 2 }, { name: '其他', value: 1 }] }],
    }],
    ['right-middle', 'FreeStatCard', '在岗情况', 'mdi:account-check', {
      dataPath: 'm6',
      items: [
        { label: '在册', value: 221, unit: '人' },
        { label: '已打卡', value: 213, unit: '人次' },
        { label: '未登记', value: 8, unit: '人' },
        { label: '平均工时', value: 9, unit: 'h' },
      ],
    }],
    ['right-bottom', 'FreeTable', '考勤异常明细', 'mdi:account-clock', {
      dataPath: 'm7',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'name', label: '姓名' },
        { prop: 'dept', label: '部门' },
        { prop: 'day', label: '日期' },
        { prop: 'status', label: '异常' },
      ],
      data: [{ name: '示例', dept: '研发中心', day: '12-25', status: '迟到' }],
    }],
    ['bottom', 'FreeChart', '近 7 日各部门迟到人次', 'mdi:chart-bar', {
      dataPath: 'm8',
      chartType: 'bar',
      categories: ['研发中心', '销售一部', '交付服务部', '信息技术部', '产品部'],
      series: [{ name: '迟到人次', data: [4, 2, 2, 1, 0] }],
    }],
  ]),
};

/* ============================== 4. 招聘与雇主品牌 ============================== */

const RECRUIT: HrPage = {
  menuKey: 'recruit',
  title: '招聘与雇主品牌',
  layout: 'screen-main',
  regions: page8('recruit', [
    ['left-top', 'FreeStatCard', '招聘概况', 'mdi:briefcase-search', {
      dataPath: 'm1',
      items: [
        { label: '在招岗位', value: 8, unit: '个' },
        { label: '需求人数', value: 32, unit: '人' },
        { label: '已入职', value: 24, unit: '人' },
        { label: '平均招聘周期', value: 33, unit: '天', delta: 'offer 接受 51%' },
      ],
    }],
    ['left-middle', 'FreeChart', '招聘漏斗', 'mdi:filter-variant', {
      dataPath: 'm2',
      chartType: 'hbar',
      categories: ['投递', '初筛', '面试', 'Offer', '入职'],
      series: [{ name: '人数', data: [568, 294, 112, 47, 24] }],
    }],
    ['left-bottom', 'FreeTable', '在招岗位', 'mdi:table-large', {
      dataPath: 'm3',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'title', label: '岗位' },
        { prop: 'dept', label: '部门' },
        { prop: 'hc', label: '需求', align: 'right' },
        { prop: 'onboarded', label: '已入职', align: 'right' },
        { prop: 'days', label: '在招天数', align: 'right' },
      ],
      data: [{ title: '高级前端工程师', dept: '研发中心', hc: 8, onboarded: 5, days: 40 }],
    }],
    ['center', 'IndustryScene', '总部园区 · 招聘岗位分布', 'mdi:office-building', {
      dataPath: 'm4',
      industry: 'hr-hq',
      title: '在招 8 岗 · 需求 32 人 · 累计投递 568 份',
    }],
    ['right-top', 'FreeChart', '漏斗转化率', 'mdi:percent', {
      dataPath: 'm5',
      chartType: 'pie',
      showLegend: false,
      series: [{ name: '%', data: [{ name: '投递→初筛', value: 52 }, { name: '初筛→面试', value: 38 }, { name: '面试→Offer', value: 42 }, { name: 'Offer→入职', value: 51 }] }],
    }],
    ['right-middle', 'FreeStatCard', '转化概况', 'mdi:chart-sankey', {
      dataPath: 'm6',
      items: [
        { label: '累计投递', value: 568, unit: '份' },
        { label: '初筛通过率', value: '52%' },
        { label: '待入职', value: 23, unit: '人' },
        { label: '岗位满足率', value: '75%' },
      ],
    }],
    ['right-bottom', 'FreeTable', '部门招聘需求', 'mdi:table-account', {
      dataPath: 'm7',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'dept', label: '部门' },
        { prop: 'hc', label: '需求', align: 'right' },
        { prop: 'applied', label: '投递', align: 'right' },
        { prop: 'offer', label: 'Offer', align: 'right' },
      ],
      data: [{ dept: '研发中心', hc: 17, applied: 278, offer: 23 }],
    }],
    ['bottom', 'FreeChart', '各岗位在招天数', 'mdi:calendar-range', {
      dataPath: 'm8',
      chartType: 'bar',
      categories: ['高级前端', 'Java 后端', '算法', '产品经理', '解决方案', '大客户销售', '客户成功', '交付实施'],
      series: [{ name: '天数', data: [40, 62, 18, 32, 26, 44, 22, 18] }],
    }],
  ]),
};

/* ============================== 5. 培训与发展 ============================== */

const TRAINING: HrPage = {
  menuKey: 'training',
  title: '培训与发展',
  layout: 'screen-main',
  regions: page8('training', [
    ['left-top', 'FreeStatCard', '培训概况', 'mdi:school', {
      dataPath: 'm1',
      items: [
        { label: '培训计划', value: 6, unit: '项' },
        { label: '覆盖人次', value: 670, unit: '人次' },
        { label: '完成人次', value: 583, unit: '人次' },
        { label: '完成率', value: '87%' },
      ],
    }],
    ['left-middle', 'FreeChart', '计划与完成对比', 'mdi:chart-bar', {
      dataPath: 'm2',
      chartType: 'bar',
      categories: ['新员工', '领导力', '合规', '数据分析', '销售', '信息安全'],
      series: [
        { name: '计划', data: [42, 36, 243, 60, 46, 243] },
        { name: '完成', data: [42, 28, 231, 38, 46, 198] },
      ],
    }],
    ['left-bottom', 'FreeTable', '培训项目', 'mdi:table-large', {
      dataPath: 'm3',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'name', label: '培训项目' },
        { prop: 'kind', label: '类型' },
        { prop: 'rate', label: '完成率', align: 'right' },
        { prop: 'pass', label: '通过率', align: 'right' },
      ],
      data: [{ name: '新员工入职培训', kind: '入职', rate: '100%', pass: '95%' }],
    }],
    ['center', 'IndustryScene', '总部园区 · 人才培养网络', 'mdi:office-building', {
      dataPath: 'm4',
      industry: 'hr-hq',
      title: '6 个培训项目 · 覆盖 670 人次 · 完成率 87%',
    }],
    ['right-top', 'FreeChart', '培训类型分布', 'mdi:chart-donut', {
      dataPath: 'm5',
      chartType: 'pie',
      showLegend: true,
      series: [{ name: '人次', data: [{ name: '入职', value: 42 }, { name: '领导力', value: 28 }, { name: '合规', value: 429 }, { name: '技能', value: 84 }] }],
    }],
    ['right-middle', 'FreeStatCard', '学习指标', 'mdi:certificate', {
      dataPath: 'm6',
      items: [
        { label: '平均通过率', value: '92%' },
        { label: '合规必修', value: 2, unit: '项' },
        { label: '进行中', value: 4, unit: '项' },
        { label: '人均学时', value: 18.6, unit: 'h' },
      ],
    }],
    ['right-bottom', 'FreeTable', '项目覆盖明细', 'mdi:table-check', {
      dataPath: 'm7',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'name', label: '项目' },
        { prop: 'plan', label: '计划', align: 'right' },
        { prop: 'done', label: '完成', align: 'right' },
      ],
      data: [{ name: '新员工入职培训', plan: 42, done: 42 }],
    }],
    ['bottom', 'FreeChart', '各项目通过率', 'mdi:chart-bar', {
      dataPath: 'm8',
      chartType: 'bar',
      categories: ['新员工', '领导力', '合规', '数据分析', '销售', '信息安全'],
      series: [{ name: '完成率 %', data: [100, 78, 95, 63, 100, 81] }],
    }],
  ]),
};

/* ============================== 6. 离职风险与继任 ============================== */

const RISK: HrPage = {
  menuKey: 'risk',
  title: '离职风险与继任',
  layout: 'screen-main',
  regions: page8('risk', [
    ['left-top', 'FreeStatCard', '流失与风险', 'mdi:account-alert', {
      dataPath: 'm1',
      items: [
        { label: '高风险', value: 10, unit: '人', status: 'alarm' },
        { label: '风险占比', value: '4.5%' },
        { label: '近 12 月离职', value: 34, unit: '人' },
        { label: '年化流失率', value: '15.4%' },
      ],
    }],
    ['left-middle', 'FreeChart', '风险等级分布', 'mdi:gauge', {
      dataPath: 'm2',
      chartType: 'bar',
      categories: ['高（70+）', '中（60-69）', '低（40-59）'],
      series: [{ name: '人数', data: [10, 15, 46] }],
    }],
    ['left-bottom', 'FreeTable', '预警名单', 'mdi:account-alert-outline', {
      dataPath: 'm3',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'name', label: '姓名' },
        { prop: 'dept', label: '部门' },
        { prop: 'tenure', label: '司龄', align: 'right' },
        { prop: 'risk', label: '风险', align: 'right' },
      ],
      data: [{ name: '示例', dept: '研发中心', tenure: '1.2 年', risk: 78 }],
    }],
    ['center', 'IndustryScene', '总部园区 · 离职风险分布', 'mdi:office-building', {
      dataPath: 'm4',
      industry: 'hr-hq',
      title: '高风险 10 人 · 中风险 15 人 · 年化流失率 15.4%',
    }],
    ['right-top', 'FreeChart', '风险原因构成', 'mdi:chart-donut', {
      dataPath: 'm5',
      chartType: 'pie',
      showLegend: true,
      series: [{ name: '人数', data: [{ name: '绩效偏低', value: 34 }, { name: '入职未满一年', value: 55 }, { name: '薪资档位偏低', value: 54 }, { name: '司龄 4 年以上未晋升', value: 9 }] }],
    }],
    ['right-middle', 'FreeStatCard', '继任覆盖', 'mdi:account-switch', {
      dataPath: 'm6',
      items: [
        { label: '关键岗位', value: 19, unit: '个' },
        { label: '无继任', value: 4, unit: '个', status: 'alarm' },
        { label: '预警名单', value: 12, unit: '人' },
        { label: '年化流失率', value: '15.4%' },
      ],
    }],
    ['right-bottom', 'FreeTable', '部门管理岗', 'mdi:table-account', {
      dataPath: 'm7',
      variant: 'table',
      fontSize: 12,
      pageSize: 7,
      scroll: true,
      columns: [
        { prop: 'dept', label: '部门' },
        { prop: 'leads', label: '管理岗', align: 'right' },
        { prop: 'plan', label: '编制', align: 'right' },
      ],
      data: [{ dept: '研发中心', leads: 4, plan: 72 }],
    }],
    ['bottom', 'FreeChart', '各部门年化流失率', 'mdi:chart-line', {
      dataPath: 'm8',
      chartType: 'bar',
      categories: ['研发中心', '销售一部', '销售二部', '客户成功部', '交付服务部'],
      series: [{ name: '流失率 %', data: [12.6, 22.4, 18.2, 24.6, 19.8] }],
    }],
  ]),
};

export const HR_TEMPLATE: HrTemplate = {
  key: 'hr',
  name: '智慧 HR',
  industry: ['人力', 'HR', '人力资源', 'hr', '人事', '组织人事'],
  description: '人力数字化驾驶舱：组织编制、在岗与考勤、招聘漏斗、培训完成、离职风险与继任（可视化层，不做薪酬核算）',
  theme: 'pipeline-blue',
  layout: 'screen-main',
  ratio: '332',
  menu: [
    { key: 'home', label: '人力总览' },
    { key: 'org', label: '组织与编制' },
    { key: 'attendance', label: '考勤与在岗' },
    { key: 'recruit', label: '招聘与雇主品牌' },
    { key: 'training', label: '培训与发展' },
    { key: 'risk', label: '离职风险与继任' },
  ],
  projectName: '智慧 HR · 人力数字化驾驶舱',
  home: { title: '人力数字化运行总览', regions: HOME },
  subPages: [ORG, ATTENDANCE, RECRUIT, TRAINING, RISK],
  notes: '不接薪酬金额/个税/社保/电子合同：这些要算钱、要合自证，必须留在客户原有 HR 系统；本模板只做编制、在岗、流动、招聘、培训、风险的可视化与轻闭环',
};
