/**
 * 领域能力清单（Domain Manifest）——管理端自动生成的事实源
 *
 * 一个业务域把"有哪些数据、怎么筛、怎么处置、谁能操作、推给谁、怎么教用户"写全，
 * 菜单、权限点、字典、列表字段、状态机、审计、帮助文档都由它派生。
 * 新增一个行业/域，只加一个 manifest，不再复制页面与接口。
 */
export type FieldType = 'text' | 'enum' | 'badge' | 'datetime' | 'number' | 'duration' | 'progress';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  width?: number;
  /** 可作为筛选项 */
  filter?: boolean;
  /** 列表主列（可点开详情） */
  primary?: boolean;
  /** 长文本 / 需要省略 */
  ellipsis?: boolean;
}

export type ActionKey = 'ack' | 'dispatch' | 'close' | 'suppress' | 'export' | 'preview' | 'playback' | 'reagent-manage';

export interface ActionDef {
  key: ActionKey;
  label: string;
  /** 权限码，自动进角色权限树 */
  perm: string;
  /** 二次确认文案 */
  confirm?: string;
  /** 是否必须填写原因/结果 */
  requireNote?: boolean;
  /** 仅在哪些状态下可见 */
  visibleIn?: string[];
  variant?: 'primary' | 'warning' | 'danger' | 'default';
}

export interface DictDef {
  key: string;
  name: string;
  items: Array<{ value: string; label: string; color?: 'ok' | 'warn' | 'alarm' | 'offline' | 'idle' }>;
}

export interface MenuDef {
  key: string;
  title: string;
  path: string;
  icon?: string;
  perm: string;
  group: string;
}

export interface HelpSection {
  title: string;
  steps: string[];
}

export interface NotifyRule {
  channels: Array<'inApp' | 'sms' | 'voice' | 'webhook'>;
  /** 首推延迟（秒） */
  delaySec: number;
  /** 未确认升级链 */
  escalate: Array<{ afterSec: number; to: string }>;
  template: string;
}

export interface DomainDef {
  key: string;
  name: string;
  /** ready = 已有数据与接口；planned = 契约已定，待接厂商/资产 */
  status: 'ready' | 'planned';
  summary: string;
  menus: MenuDef[];
  fields: FieldDef[];
  statusField?: string;
  dictionaries: DictDef[];
  actions: ActionDef[];
  workflow: Array<{ from: string; to: string; on: ActionKey; note: string }>;
  notify?: NotifyRule;
  help: HelpSection[];
  /** 数据来源与接入说明，给实施/交付用 */
  sources: Array<{ name: string; protocol: string; note: string }>;
  /** 列表接口，缺省按内置报警域实现 */
  api?: { list: string; detail?: string; action?: string };
}

const STATUS: DictDef = {
  key: 'alarm_status',
  name: '报警状态',
  items: [
    { value: 'active', label: '未确认', color: 'alarm' },
    { value: 'acked', label: '已确认', color: 'warn' },
    { value: 'dispatched', label: '已派工', color: 'idle' },
    { value: 'closed', label: '已关闭', color: 'ok' },
    { value: 'suppressed', label: '已屏蔽', color: 'offline' },
  ],
};

const LEVEL: DictDef = {
  key: 'alarm_level',
  name: '报警等级',
  items: [
    { value: 'L1', label: 'L1 紧急', color: 'alarm' },
    { value: 'L2', label: 'L2 重要', color: 'warn' },
    { value: 'L3', label: 'L3 一般', color: 'idle' },
    { value: 'L4', label: 'L4 提示', color: 'offline' },
  ],
};

const TYPE: DictDef = {
  key: 'alarm_type',
  name: '报警类型',
  items: [
    { value: 'process', label: '工艺报警' },
    { value: 'equipment', label: '设备报警' },
    { value: 'safety', label: '安全报警' },
    { value: 'perimeter', label: '周界报警' },
    { value: 'video', label: '视频AI报警' },
    { value: 'environment', label: '环境报警' },
  ],
};

const SOURCE: DictDef = {
  key: 'alarm_source',
  name: '数据来源',
  items: [
    { value: 'DCS', label: 'DCS' },
    { value: 'SCADA', label: 'SCADA' },
    { value: 'MQTT', label: 'MQTT 网关' },
    { value: 'VIDEO_AI', label: '视频AI' },
    { value: 'MANUAL', label: '人工上报' },
  ],
};

export const ALARM_DOMAIN: DomainDef = {
  key: 'alarm',
  name: '报警管理',
  status: 'ready',
  summary: '化工园区报警：工艺/设备/安全/周界/视频AI 统一接入，分级确认、派工、屏蔽、关闭全流程留痕。',
  menus: [
    { key: 'alarm-list', title: '实时报警', path: '/admin/alarm/list', icon: 'alarm', perm: 'alarm:list', group: '报警中心' },
    { key: 'alarm-records', title: '报警记录', path: '/admin/alarm/records', icon: 'history', perm: 'alarm:record', group: '报警中心' },
    { key: 'alarm-suppress', title: '报警屏蔽', path: '/admin/alarm/suppress', icon: 'mute', perm: 'alarm:suppress', group: '报警中心' },
    { key: 'alarm-rules', title: '报警规则', path: '/admin/alarm/rules', icon: 'rule', perm: 'alarm:rule', group: '报警中心' },
  ],
  fields: [
    { key: 'id', label: '报警编号', type: 'text', width: 128, primary: true },
    { key: 'occurTime', label: '发生时间', type: 'datetime', width: 150, filter: true },
    { key: 'level', label: '等级', type: 'badge', width: 92, filter: true },
    { key: 'typeName', label: '报警类型', type: 'enum', width: 110, filter: true },
    { key: 'siteName', label: '区域/装置', type: 'text', width: 130, filter: true },
    { key: 'assetName', label: '设备', type: 'text', width: 130 },
    { key: 'pointName', label: '测点', type: 'text', width: 120 },
    { key: 'title', label: '报警描述', type: 'text', ellipsis: true },
    { key: 'triggerValue', label: '触发值', type: 'number', width: 90 },
    { key: 'threshold', label: '阈值', type: 'text', width: 100 },
    { key: 'status', label: '状态', type: 'badge', width: 96, filter: true },
    { key: 'sourceSystem', label: '来源', type: 'enum', width: 96, filter: true },
    { key: 'ackBy', label: '确认人', type: 'text', width: 96 },
    { key: 'ackTime', label: '确认时间', type: 'datetime', width: 150 },
  ],
  statusField: 'status',
  dictionaries: [LEVEL, TYPE, STATUS, SOURCE],
  actions: [
    { key: 'ack', label: '确认', perm: 'alarm:ack', requireNote: false, visibleIn: ['active'], variant: 'primary', confirm: '确认后进入处置流程，确认该报警？' },
    { key: 'dispatch', label: '派工', perm: 'alarm:dispatch', requireNote: true, visibleIn: ['acked', 'dispatched'], variant: 'warning' },
    { key: 'close', label: '关闭', perm: 'alarm:close', requireNote: true, visibleIn: ['acked', 'dispatched'], variant: 'default' },
    { key: 'suppress', label: '屏蔽', perm: 'alarm:suppress', requireNote: true, visibleIn: ['active', 'acked'], variant: 'danger' },
    { key: 'export', label: '导出', perm: 'alarm:export' },
  ],
  workflow: [
    { from: 'active', to: 'acked', on: 'ack', note: '值班员确认，记录确认人与时间' },
    { from: 'acked', to: 'dispatched', on: 'dispatch', note: '生成工单并指派班组' },
    { from: 'acked', to: 'closed', on: 'close', note: '误报或现场已自行处置，填写结论后直接关闭' },
    { from: 'dispatched', to: 'closed', on: 'close', note: '填写处置结果，闭环归档' },
    { from: 'active', to: 'suppressed', on: 'suppress', note: '必须填写原因，到期自动恢复' },
  ],
  notify: {
    channels: ['inApp', 'sms', 'webhook'],
    delaySec: 30,
    escalate: [
      { afterSec: 300, to: '值班长' },
      { afterSec: 900, to: '装置主管' },
    ],
    template: '【{level}】{siteName} {assetName} {title}，触发值 {triggerValue}，请于 5 分钟内确认。',
  },
  help: [
    {
      title: '如何查看并确认一条报警',
      steps: [
        '左侧进入「报警中心 → 实时报警」，默认按等级与时间倒序。',
        '用上方筛选条按等级、类型、区域、状态组合过滤；关键词支持报警编号/设备/测点。',
        '点击报警编号打开右侧详情，核对触发值、阈值、测点趋势与历史同类报警。',
        '点击「确认」，系统记录确认人；L1/L2 报警 5 分钟内未确认会向上级升级推送。',
      ],
    },
    {
      title: '如何派工与关闭',
      steps: [
        '确认后点「派工」，填写处置班组与要求，系统生成工单并推送班组。',
        '处置完成点「关闭」，必须填写处置结果，关闭后进入报警记录。',
      ],
    },
    {
      title: '如何屏蔽误报',
      steps: [
        '在详情或列表点「屏蔽」，选择时长并填写原因（如检修期间）。',
        '屏蔽到期自动恢复；屏蔽期间的同类报警不再推送，但仍在记录中可查。',
      ],
    },
  ],
  sources: [
    { name: 'DCS/SCADA', protocol: 'OPC UA / Modbus TCP', note: '由采集网关转 MQTT 入平台' },
    { name: '视频AI', protocol: 'HTTP 回调 / MQTT', note: '周界、安全帽、烟火识别结果' },
    { name: '人工上报', protocol: '移动端/后台', note: '巡检与值班人员补录' },
  ],
  api: { list: '/api/admin/alarms', detail: '/api/admin/alarms/:id', action: '/api/admin/alarms/:id/action' },
};

export const VIDEO_DOMAIN: DomainDef = {
  key: 'video',
  name: '视频监控',
  status: 'ready',
  summary: '园区摄像头统一编目与播放：每路可配 WebRTC / HLS / FLV / MP4 地址，按优先顺序自动降级；支持 WHEP 与 ZLMediaKit 两种 WebRTC 信令。',
  menus: [
    { key: 'video-cameras', title: '视频点位', path: '/admin/video/cameras', icon: 'video', perm: 'video:list', group: '视频中心' },
    { key: 'video-events', title: '视频事件', path: '/admin/video/events', icon: 'event', perm: 'video:event', group: '视频中心' },
  ],
  fields: [
    { key: 'id', label: '点位编号', type: 'text', width: 120, primary: true },
    { key: 'name', label: '点位名称', type: 'text', width: 180 },
    { key: 'siteName', label: '区域', type: 'text', width: 130, filter: true },
    { key: 'status', label: '在线状态', type: 'badge', width: 96, filter: true },
    { key: 'stream', label: '码流', type: 'text', width: 110 },
    { key: 'protocols', label: '可用协议', type: 'text', width: 150 },
    { key: 'latency', label: '延时', type: 'number', width: 90 },
    { key: 'record', label: '录像', type: 'text', width: 110 },
    { key: 'aiCap', label: 'AI 能力', type: 'text', ellipsis: true },
  ],
  statusField: 'status',
  dictionaries: [
    { key: 'camera_status', name: '摄像头状态', items: [
      { value: 'online', label: '在线', color: 'ok' },
      { value: 'offline', label: '离线', color: 'offline' },
      { value: 'fault', label: '故障', color: 'alarm' },
    ] },
    { key: 'stream_protocol', name: '流协议', items: [
      { value: 'webrtc', label: 'WebRTC', color: 'ok' },
      { value: 'hls', label: 'HLS', color: 'warn' },
      { value: 'flv', label: 'HTTP-FLV', color: 'idle' },
      { value: 'mp4', label: 'MP4 文件', color: 'offline' },
    ] },
  ],
  actions: [
    { key: 'preview', label: '实时预览', perm: 'video:preview', visibleIn: ['online'] },
    { key: 'playback', label: '录像回放', perm: 'video:playback', visibleIn: ['online'] },
  ],
  workflow: [],
  help: [
    { title: '如何预览一路视频', steps: [
      '进入「视频中心 → 视频点位」，按区域与在线状态筛选。',
      '点「实时预览」打开播放器；默认按 WebRTC → HLS → FLV → MP4 顺序尝试，失败自动降级并提示当前协议。',
      '画面左上角显示当前实际协议与耗时；卡顿时优先切 HLS（延时 3~10s）或 FLV（延时 1~3s）。',
    ] },
    { title: '如何配置流地址', steps: [
      '在预览弹窗点「流地址配置」，分别填 WebRTC / HLS / FLV / MP4 地址，可只填一种。',
      'WebRTC 支持两种：标准 WHEP 端点（POST SDP），以及 ZLMediaKit 的 webrtc://host/app/stream（自动转 /index/api/webrtc 信令）。',
      'HLS 填 .m3u8 地址；FLV 填 http(s)://....flv 或 ws(s):// 地址；MP4 填可直接访问的文件地址。',
      '保存后立即生效，变更写入操作日志；地址只存平台，不落视频流、不做转码。',
    ] },
    { title: '播放失败怎么排查', steps: [
      '提示「RTSP 不支持」：浏览器不能直连 RTSP，需流媒体网关转成 WebRTC/HLS/FLV 后填入。',
      'HLS 一直转圈：检查 m3u8 与 ts 分片是否可访问、是否跨域（需网关放行 CORS）。',
      'WebRTC 无画面：确认信令地址可达、返回 SDP answer；内网部署需放行 UDP/TCP 8000 或配置 TURN。',
      'FLV 黑屏：确认编码为 H.264/AAC，H.265 需网关转码或改用 WebRTC。',
    ] },
  ],
  sources: [
    { name: 'GB/T 28181 设备', protocol: 'SIP / RTP', note: '由流媒体网关（ZLMediaKit/SRS）接入并转 WebRTC/HLS/FLV' },
    { name: '厂商 SDK / OpenAPI', protocol: 'HTTP', note: '海康 iSC、大华 ICC 提供取流地址与录像回放' },
    { name: '视频 AI 事件', protocol: 'HTTP 回调 / MQTT', note: '周界、安全帽、烟火识别结果进入报警域' },
  ],
  api: { list: '/api/admin/video/cameras', action: '/api/admin/video/cameras/:id/streams' },
};

export const SYSTEM_DOMAIN: DomainDef = {
  key: 'system',
  name: '系统管理',
  status: 'ready',
  summary: '用户、角色、菜单权限、字典、操作日志、系统配置，全部由角色权限码驱动。',
  menus: [
    { key: 'sys-user', title: '用户管理', path: '/admin/system/users', icon: 'user', perm: 'system:user', group: '系统管理' },
    { key: 'sys-role', title: '角色权限', path: '/admin/system/roles', icon: 'role', perm: 'system:role', group: '系统管理' },
    { key: 'sys-dict', title: '数据字典', path: '/admin/system/dicts', icon: 'dict', perm: 'system:dict', group: '系统管理' },
    { key: 'sys-audit', title: '操作日志', path: '/admin/system/audit', icon: 'log', perm: 'system:audit', group: '系统管理' },
    { key: 'sys-config', title: '系统配置', path: '/admin/system/configs', icon: 'config', perm: 'system:config', group: '系统管理' },
  ],
  fields: [],
  dictionaries: [],
  actions: [],
  workflow: [],
  help: [
    { title: '如何新增用户并授权', steps: [
      '「系统管理 → 用户管理」新增用户，填写账号、姓名、所属组织。',
      '「角色权限」给角色勾选权限码；用户绑定角色后即继承权限。',
      '权限码来自各域 manifest，新增功能会出现在权限树中。',
    ] },
    { title: '如何查操作日志', steps: [
      '「系统管理 → 操作日志」按操作人、动作、对象、时间段筛选。',
      '报警确认/派工/关闭/屏蔽、配置修改都会写日志，含操作参数与结果。',
    ] },
  ],
  sources: [],
};


/**
 * 设备接入域：台账 + 点位映射。
 *
 * 平台不做协议驱动（Modbus/OPC UA/S7 在边缘网关落地），这里维护的是
 * 「现场有什么设备、每个测点对应现场哪个地址、最近一次值是什么」，
 * 网关按 pointId 回填读数，页面按 pointId 绑定。
 */
export const DEVICE_DOMAIN: DomainDef = {
  key: 'device',
  name: '设备接入',
  status: 'ready',
  summary: '设备台账、测点映射、协议地址与最近值。协议转换在边缘网关，平台只存台账与映射，网关按 pointId 回填读数。',
  menus: [
    { key: 'dev-assets', title: '设备台账', path: '/admin/device/assets', icon: 'device', perm: 'device:asset', group: '设备接入' },
    { key: 'dev-points', title: '点位映射', path: '/admin/device/points', icon: 'point', perm: 'device:point', group: '设备接入' },
    { key: 'dev-keys', title: '网关凭证', path: '/admin/device/keys', icon: 'key', perm: 'device:key', group: '设备接入' },
  ],
  fields: [
    { key: 'name', label: '设备名称', type: 'text' },
    { key: 'code', label: '设备编码', type: 'text', filter: true },
    { key: 'assetType', label: '设备类型', type: 'text', filter: true },
    { key: 'protocol', label: '接入协议', type: 'enum', filter: true },
    { key: 'gatewayId', label: '所属网关', type: 'text', filter: true },
    { key: 'ip', label: 'IP / 端口', type: 'text' },
    { key: 'online', label: '在线', type: 'badge', filter: true },
    { key: 'heartbeatAt', label: '最后心跳', type: 'datetime' },
  ],
  statusField: 'online',
  dictionaries: [
    {
      key: 'point_protocol',
      name: '接入协议',
      items: [
        { value: 'modbus-rtu', label: 'Modbus RTU' },
        { value: 'modbus-tcp', label: 'Modbus TCP' },
        { value: 'opcua', label: 'OPC UA' },
        { value: 's7', label: '西门子 S7' },
        { value: 'iec104', label: 'IEC 60870-5-104' },
        { value: 'dlt645', label: 'DL/T 645 电表' },
        { value: 'mqtt', label: 'MQTT' },
        { value: 'http', label: 'HTTP' },
        { value: 'manual', label: '手工录入' },
      ],
    },
    {
      key: 'asset_online',
      name: '设备状态',
      items: [
        { value: 'online', label: '在线', color: 'ok' },
        { value: 'offline', label: '离线', color: 'offline' },
        { value: 'maintenance', label: '检修', color: 'warn' },
        { value: 'retired', label: '退役', color: 'idle' },
      ],
    },
  ],
  actions: [],
  workflow: [],
  help: [
    { title: '现场设备从零接入大屏', steps: [
      '边缘网关部署在工业内网，负责 Modbus / OPC UA / S7 等协议转换。',
      '「设备台账」按站点新增设备，填接入协议、所属网关与 IP。',
      '「点位映射」为每个测点填协议地址（寄存器 / NodeId / topic）与量程上下限。',
      '网关读到值后 POST /api/v1/points/{pointId}/reading，大屏按 pointId 绑定即可实时。',
    ] },
    { title: '网关怎么接进来', steps: [
      '「网关凭证」选一台已在台账登记设备的网关，生成凭证（只能看到一次）。',
      '网关侧配 X-Device-Key，推数走 POST /api/v1/ingest/{pointId}，body {"value":0.62}。',
      '凭证只认自己网关下的点位，推别人的点位返回 403；停用凭证立即失效。',
    ] },
    { title: '怎么判断点位真的通了', steps: [
      '看「点位映射」的状态列：待数据 = 网关没推过；不新鲜 = 超过 5 分钟没有新值。',
      '点「回填」可以手工造一个值，验证越限判定与页面显示。',
      '设备在线以心跳为准：5 分钟内有数即在线，台账里的状态只是没有心跳时的兜底。',
    ] },
  ],
  sources: [
    { name: '边缘网关', protocol: 'Modbus RTU/TCP · OPC UA · S7 · IEC104 · DL/T645', note: '网关读点位后按 pointId 回填，平台不做驱动' },
    { name: 'MQTT', protocol: 'MQTT 3.1.1 / 5.0', note: '网关或物联平台直接推 topic，前端可直连订阅' },
    { name: '第三方系统', protocol: 'HTTP / REST', note: '有 SCADA/MES 的客户可由对端按 pointId 推送' },
  ],
};

/** 项目管理域：一键创建项目后，后台按项目/页面管理数据源与发布状态 */
export const PROJECT_DOMAIN: DomainDef = {
  key: 'project',
  name: '项目管理',
  status: 'ready',
  summary: '一个项目 = 一个前台（多页面）+ 一个项目后台。页面清单、页面模块、数据来源与发布状态在同一份项目清单里维护。',
  menus: [
    { key: 'project-list', title: '项目管理', path: '/admin/project', icon: 'project', perm: 'project:list', group: '项目管理' },
  ],
  fields: [],
  dictionaries: [],
  actions: [],
  workflow: [],
  help: [
    { title: '如何一键创建项目', steps: [
      '「项目管理 → 项目管理」点击“一键创建项目”。',
      '选择行业模板并填写项目名称，系统生成前台页面与项目级数据源，不用逐页建表。',
      '创建完成后直接进入“页面与数据源”，每个页面模块都能改接口地址或 MQTT Topic。',
    ] },
    { title: '前后台如何互相跳转', steps: [
      '前台右上角“管理后台”会带上 tenantId / projectId / 当前 pageId。',
      '后台上方“前台预览”按当前页面打开大屏，保留项目上下文。',
      '数据源修改保存后，前台刷新即按新地址取数。',
    ] },
  ],
  sources: [],
};

/**
 * 人力资源域：编制 / 员工 / 招聘 / 培训的台账维护。
 *
 * 边界写在这里，免得实施时被客户问成 ERP：
 *  - 这里维护的是"给大屏看的那份台账"，不是薪酬、个税、合同、排班的账本
 *  - 员工只存 `salary_band`（1~8 档），库里没有工资金额，所以不存在"把工资单搬到可视化平台"的合规风险
 *  - 薪资档位在列表默认脱敏，展开要单独请求并留痕（谁在什么时候看过谁，能查）
 */
export const HR_DOMAIN: DomainDef = {
  key: 'hr',
  name: '人力资源',
  status: 'ready',
  summary: '组织编制、员工台账、招聘岗位、培训项目四张表的维护入口 + 每日人力快照；改完即刻反映到大屏六页（大屏是实时聚合，不做二次同步）。',
  menus: [
    { key: 'hr-employee', title: '员工台账', path: '/admin/hr/employees', icon: 'user', perm: 'hr:employee', group: '人力资源' },
    { key: 'hr-department', title: '组织编制', path: '/admin/hr/departments', icon: 'org', perm: 'hr:department', group: '人力资源' },
    { key: 'hr-job', title: '招聘岗位', path: '/admin/hr/jobs', icon: 'recruit', perm: 'hr:job', group: '人力资源' },
    { key: 'hr-training', title: '培训项目', path: '/admin/hr/trainings', icon: 'training', perm: 'hr:training', group: '人力资源' },
    { key: 'hr-snapshot', title: '历史快照', path: '/admin/hr/snapshots', icon: 'chart', perm: 'hr:snapshot', group: '人力资源' },
  ],
  fields: [
    { key: 'empNo', label: '工号', type: 'text', width: 110, primary: true },
    { key: 'name', label: '姓名', type: 'text', width: 90 },
    { key: 'deptName', label: '部门', type: 'text', width: 120, filter: true },
    { key: 'position', label: '岗位', type: 'text', width: 130 },
    { key: 'level', label: '职级', type: 'enum', width: 70, filter: true },
    { key: 'status', label: '在职状态', type: 'badge', width: 90, filter: true },
    { key: 'hireDate', label: '入职日期', type: 'datetime', width: 110 },
    { key: 'salaryBand', label: '薪资档位', type: 'enum', width: 90 },
    { key: 'perf', label: '绩效', type: 'badge', width: 70 },
    { key: 'risk', label: '离职风险', type: 'number', width: 90 },
  ],
  statusField: 'status',
  dictionaries: [
    {
      key: 'hr_emp_status',
      name: '在职状态',
      items: [
        { value: 'active', label: '在册', color: 'ok' },
        { value: 'probation', label: '试用期', color: 'idle' },
        { value: 'resigned', label: '已离职', color: 'offline' },
      ],
    },
    {
      key: 'hr_level',
      name: '职级',
      items: [
        { value: 'P4', label: 'P4 初级' }, { value: 'P5', label: 'P5' }, { value: 'P6', label: 'P6 高级' },
        { value: 'P7', label: 'P7 专家' }, { value: 'P8', label: 'P8 资深专家' },
        { value: 'M1', label: 'M1 主管' }, { value: 'M2', label: 'M2 经理' },
      ],
    },
    {
      key: 'hr_perf',
      name: '绩效等级',
      items: [
        { value: 'A', label: 'A 优秀', color: 'ok' },
        { value: 'B+', label: 'B+ 良好', color: 'idle' },
        { value: 'B', label: 'B 合格' },
        { value: 'C', label: 'C 待改进', color: 'warn' },
      ],
    },
    {
      key: 'hr_dept_kind',
      name: '部门类型',
      items: [{ value: 'fn', label: '职能' }, { value: 'biz', label: '业务' }],
    },
    {
      key: 'hr_training_kind',
      name: '培训类型',
      items: [
        { value: 'onboarding', label: '入职培训' },
        { value: 'leadership', label: '领导力' },
        { value: 'compliance', label: '合规必修' },
        { value: 'skill', label: '专业技能' },
      ],
    },
    {
      key: 'hr_training_status',
      name: '培训状态',
      items: [
        { value: 'planning', label: '待开始', color: 'idle' },
        { value: 'running', label: '进行中', color: 'warn' },
        { value: 'done', label: '已完成', color: 'ok' },
      ],
    },
  ],
  actions: [],
  workflow: [],
  help: [
    { title: '改一条数据，大屏什么时候能看到', steps: [
      '大屏六页取的是实时聚合接口（/api/hr/page/*），不是缓存快照。',
      '后台保存后，等大屏下一次轮询（15 秒）就会变；不用重新发布、不用重启服务。',
      '如果数字没动，先确认改的是同一租户（默认 local-bjgd），再看部门/状态筛选是否把这条过滤掉了。',
    ] },
    { title: '为什么薪资只有档位、没有金额', steps: [
      '工资金额属于客户原 HR 系统的账本，搬进可视化平台就是一次合规风险。',
      '这里只存 1~8 档，用来做"低档位 + 低绩效 → 离职风险"的分析，够用且不泄密。',
      '列表默认脱敏；点「显示档位」才会取到值，并且这次操作会进操作日志。',
    ] },
    { title: '员工离职怎么处理', steps: [
      '正常离职：把员工状态改成「已离职」并填离职日期，人从在册里减掉、进流失率统计。',
      '录错了才用「删除」，删除会连带清掉这个人的考勤记录，且不可恢复。',
      '部门下还有人时不允许删除部门，先调整人员归属。',
    ] },
  ],
  sources: [
    { name: '客户原 HR 系统', protocol: 'HTTP / 定时导出', note: '组织、员工、考勤由原系统给数据，这里只做聚合呈现与台账兜底' },
    { name: '招聘系统', protocol: 'HTTP / 手工录入', note: '在招岗位与漏斗阶段可对接 ATS，也可手工维护' },
  ],
};

/** 系统管理细粒度权限：菜单权限负责“能进页面”，动作权限负责“能改数据” */
export const SYSTEM_PERMS: Array<[string, string]> = [
  ['system:user', '用户管理（查看）'],
  ['system:user:create', '新增用户'],
  ['system:user:update', '编辑用户 / 分配角色'],
  ['system:user:delete', '删除用户'],
  ['system:user:reset', '重置密码'],
  ['system:role', '角色权限（查看）'],
  ['system:role:create', '新增角色'],
  ['system:role:update', '编辑角色 / 分配权限'],
  ['system:role:delete', '删除角色'],
  ['system:dict', '数据字典（查看）'],
  ['system:dict:create', '新增字典项'],
  ['system:dict:update', '编辑字典项'],
  ['system:dict:delete', '删除字典项'],
  ['system:audit', '操作日志（查看）'],
  ['system:config', '系统配置（查看）'],
  ['system:config:update', '修改系统配置'],
  ['admin:console', '进入管理后台（bootstrap / 菜单 / 帮助）'],
  ['alarm:handle', '报警处置（确认 / 派单 / 关闭）'],
  ['video:stream:update', '修改视频流地址'],
  ['hr:employee', '员工台账（查看）'],
  ['hr:employee:create', '新增员工'],
  ['hr:employee:update', '编辑员工'],
  ['hr:employee:delete', '删除员工'],
  ['hr:snapshot', '查看历史快照'],
  ['hr:snapshot:rebuild', '重算历史快照（运维）'],
  ['hr:plan:import', '批量导入 / 回退编制历史'],
  ['hr:plan:history', '查看编制变更史 / 导入记录'],
  ['hr:employee:salary', '查看薪资档位'],
  ['hr:department', '组织编制（查看）'],
  ['hr:department:create', '新增部门'],
  ['hr:department:update', '编辑部门（编制走审批）'],
  ['hr:plan:submit', '提交编制变更申请'],
  ['hr:plan:approve', '审批编制变更（一级：HR 负责人）'],
  ['hr:plan:approve:final', '审批编制变更（二级：大额变更，总经理）'],
  ['hr:department:delete', '删除部门'],
  ['hr:job', '招聘岗位（查看）'],
  ['hr:job:create', '新增岗位'],
  ['hr:job:update', '编辑岗位 / 漏斗'],
  ['hr:job:delete', '删除岗位'],
  ['hr:training', '培训项目（查看）'],
  ['hr:training:create', '新增培训项目'],
  ['hr:training:update', '编辑培训项目'],
  ['hr:training:delete', '删除培训项目'],
  ['lims:entrust', '委托任务单（查看）'],
  ['lims:entrust:create', '新建委托任务单'],
  ['lims:entrust:update', '编辑委托商务信息'],
  ['lims:sample:move', '样品入库、领用与归还'],
  ['lims:sampling', '采样计划（查看）'],
  ['lims:sampling:create', '新建采样计划'],
  ['lims:sampling:submit', '提交采样计划和现场确认'],
  ['lims:sampling:check', '采样审核通过'],
  ['lims:task', '检测任务（查看）'],
  ['lims:task:enter', '录入检测结果'],
  ['lims:task:cross', '校核签名'],
  ['lims:task:review', '审核签名'],
  ['lims:task:approve', '批准签名'],
  ['lims:task:assign', '检测派工与签核责任人指派'],
  ['lims:report', '报告管理（查看 / 打印）'],
  ['lims:report:create', '生成检测报告'],
  ['lims:report:check', '报告校核签名'],
  ['lims:report:review', '报告审核签名'],
  ['lims:report:approve', '报告批准签发'],
  ['lims:report:void', '报告作废（需写原因并重输密码）'],
  ['lims:audit', '审计链与签名记录（查看 / 校验）'],
  ['lims:env', '检测环境监控（查看 / 录读数）'],
  ['lims:env:config', '环境监测点阈值与启停'],
  ['lims:standard', '标准库（查看 / 版本维护）'],
  ['lims:job', '现场派工（派单 / 撤回）'],
  ['lims:job:accept', '现场接单（接单 / 拒单 / 报完成）'],
  ['lims:import', '仪器数据导入（上传解析 / 确认写入 / 放弃）'],
  ['lims:resource', '资源台账（仪器设备 / 人员资质 / 客户档案）'],
  ['lims:resource:import', '基础资料导入（客户 / 人员资质 / 仪器 / 车辆）'],
  ['lims:numbering', '编号规则查看'],
  ['lims:numbering:update', '编号规则修改'],
  ['lims:curve', '标准曲线查看 / 反算浓度'],
  ['lims:curve:manage', '标准曲线新建 / 改点 / 启停'],
  ['project:create', '一键创建项目'],
  ['project:binding:update', '修改页面数据源'],
  ['project:publish', '发布项目'],
];

/**
 * 检测实验室域（LIMS 竖切版）
 *
 * 边界：先交付工作台、委托、样品、检测、报告和审计基础闭环，采样排单、资源和库存逐步接入。
 * 采样排单、报告模板、仪器协议、试剂库存属于后续批次，不在本轮。
 */
export const LIMS_DOMAIN: DomainDef = {
  key: 'lims',
  name: '检测实验室',
  status: 'ready',
  summary: '委托任务单、样品与检测项台账；结果录入后必须由另一个人校核、再审核、再批准；报告在数据全部批准后生成并冻结快照，再走校核/审核/签发。每一步签名都要重输密码并绑定内容哈希，所有写操作进哈希链审计。',
  menus: [
    { key: 'lims-dashboard', title: 'LIMS 工作台', path: '/admin/lims/dashboard', icon: 'dashboard', perm: 'lims:entrust', group: '检测实验室' },
    { key: 'lims-entrust', title: '委托任务单', path: '/admin/lims/entrusts', icon: 'project', perm: 'lims:entrust', group: '检测实验室' },
    { key: 'lims-samples', title: '样品库', path: '/admin/lims/samples', icon: 'database', perm: 'lims:entrust', group: '检测实验室' },
    { key: 'lims-sampling', title: '采样管理', path: '/admin/lims/sampling', icon: 'location', perm: 'lims:sampling', group: '检测实验室' },
    { key: 'lims-task', title: '检测任务', path: '/admin/lims/tasks', icon: 'chart', perm: 'lims:task', group: '检测实验室' },
    { key: 'lims-report', title: '报告管理', path: '/admin/lims/reports', icon: 'file', perm: 'lims:report', group: '检测实验室' },
    { key: 'lims-jobs', title: '现场派工', path: '/admin/lims/jobs', icon: 'project', perm: 'lims:job', group: '检测实验室' },
    { key: 'lims-import', title: '数据导入', path: '/admin/lims/import', icon: 'file', perm: 'lims:import', group: '检测实验室' },
    { key: 'lims-quality', title: '质量与环境', path: '/admin/lims/quality', icon: 'shield', perm: 'lims:env', group: '检测实验室' },
    { key: 'lims-curves', title: '标准曲线', path: '/admin/lims/curves', icon: 'chart', perm: 'lims:curve', group: '检测实验室' },
    { key: 'lims-audit', title: '审计与签名', path: '/admin/lims/audit', icon: 'shield', perm: 'lims:audit', group: '检测实验室' },
    { key: 'lims-resources', title: '资源台账', path: '/admin/lims/resources', icon: 'database', perm: 'lims:resource', group: '资源管理' },
    { key: 'lims-reagents', title: '试剂耗材', path: '/admin/lims/reagents', icon: 'flask', perm: 'lims:resource', group: '资源管理' },
    { key: 'lims-master-import', title: '基础资料导入', path: '/admin/lims/master-import', icon: 'file', perm: 'lims:resource:import', group: '资源管理' },
    { key: 'lims-numbering', title: '编号规则', path: '/admin/lims/numbering', icon: 'config', perm: 'lims:numbering', group: '资源管理' },
  ],
  fields: [],
  dictionaries: [
    {
      key: 'lims_task_status',
      name: '检测项状态',
      items: [
        { value: 'pending', label: '待录入', color: 'idle' },
        { value: 'entered', label: '待校核', color: 'warn' },
        { value: 'crossed', label: '待审核', color: 'warn' },
        { value: 'reviewed', label: '待批准', color: 'warn' },
        { value: 'approved', label: '已批准', color: 'ok' },
      ],
    },
  ],
  actions: [
    { key: 'reagent-manage', label: '试剂耗材入库/领用', perm: 'lims:resource:update' },
  ],
  workflow: [],
  help: [
    { title: '一条检测数据要走几步', steps: [
      '建任务单：填客户、合同号、样品类别、样品数量、检测项目，系统按编号规则生成任务单号与样品编号。',
      '录入：分析员填结果，系统按限值自动判定合格/超标；这时还没有签名。',
      '校核 → 审核 → 批准：每一步必须是不同的人，且要重新输自己的登录密码。',
    ] },
    { title: '为什么签完就改不了数', steps: [
      '签名绑定了"签名时点的结果内容哈希"，签完再改数，签名就对不上。',
      '要改只能在批准前由本人撤回，或走变更申请——这一版只做了锁定，变更单在下一批。',
    ] },
  ],
  sources: [],
};

export const DOMAINS: DomainDef[] = [PROJECT_DOMAIN, DEVICE_DOMAIN, ALARM_DOMAIN, VIDEO_DOMAIN, HR_DOMAIN, LIMS_DOMAIN, SYSTEM_DOMAIN];

export function allMenus() {
  return DOMAINS.flatMap((d) => d.menus);
}

export function allPerms() {
  const perms = new Set<string>();
  for (const d of DOMAINS) {
    d.menus.forEach((m) => perms.add(m.perm));
    d.actions.forEach((a) => perms.add(a.perm));
  }
  SYSTEM_PERMS.forEach(([value]) => perms.add(value));
  return [...perms];
}
