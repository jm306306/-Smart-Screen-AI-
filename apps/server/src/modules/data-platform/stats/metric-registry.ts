/** 指标注册表：所有数字回答的唯一口径来源 */
export interface MetricDef {
  key: string;
  label: string;
  unit: string;
  definition: string;
  /** 数据来源表，用于口径卡 */
  sources: string[];
  /** 支持哪些维度做 series / breakdown */
  dims: Array<'site' | 'asset' | 'level' | 'type' | 'status'>;
}

export const METRICS: Record<string, MetricDef> = {
  alarm_total: {
    key: 'alarm_total',
    label: '未关闭报警',
    unit: '条',
    definition: '一级至四级报警中，状态不为 closed / false_positive 的数量',
    sources: ['event'],
    dims: ['site', 'asset', 'level', 'type', 'status'],
  },
  alarm_l1: {
    key: 'alarm_l1',
    label: '一级报警',
    unit: '条',
    definition: '等级 L1 且状态不为 closed / false_positive 的报警数量',
    sources: ['event'],
    dims: ['site', 'asset', 'type', 'status'],
  },
  alarm_active: {
    key: 'alarm_active',
    label: '待确认报警',
    unit: '条',
    definition: '状态为 active（尚未确认）的报警数量',
    sources: ['event'],
    dims: ['site', 'asset', 'level', 'type'],
  },
  alarm_count: {
    key: 'alarm_count',
    label: '报警发生总量',
    unit: '条',
    definition: '时间范围内产生的报警条数，不区分状态（用于趋势）',
    sources: ['event'],
    dims: ['site', 'asset', 'level', 'type', 'status'],
  },
  device_total: {
    key: 'device_total',
    label: '设备总数',
    unit: '台',
    definition: '纳入台账的设备数量',
    sources: ['asset'],
    dims: [],
  },
  device_online_rate: {
    key: 'device_online_rate',
    label: '设备在线率',
    unit: '%',
    definition: '状态为 online 的设备占设备总数的比例',
    sources: ['asset'],
    dims: [],
  },
  site_total: {
    key: 'site_total',
    label: '站点数',
    unit: '座',
    definition: '纳管站点数量',
    sources: ['site'],
    dims: [],
  },
  ack_avg_minutes: {
    key: 'ack_avg_minutes',
    label: '平均确认时长',
    unit: '分钟',
    definition: '已确认报警从发生到确认的平均耗时',
    sources: ['event'],
    dims: [],
  },
};

export const EVENT_METRICS = new Set(['alarm_total', 'alarm_l1', 'alarm_active', 'alarm_count']);
