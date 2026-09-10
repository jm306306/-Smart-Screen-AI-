import type { Skill } from '../skill.interface';

/**
 * 自由设计技能：AI 不依赖任何已有业务组件，从零设计整套大屏（风格/主题/模块全自创）。
 * 与 page-assembler（组装现有资产）互补：本技能 = 全新视觉与信息架构设计。
 */
export const freeScreenDesignerSkill: Skill = {
  name: 'free-screen-designer',
  description: 'AI 自由设计全新大屏（不依赖已有组件，自主创作风格/主题/模块与数据），适合全新视觉或演示场景',
  triggers: [
    '自由设计', '自主设计', '全新设计', '整体设计', '重新设计', '从零设计',
    '不要用已有组件', '不用组件', '不用业务组件', '自定义风格', '自由发挥',
    '智能管控', '管控大屏', '全新风格', '新颖', '自己设计', '自己开发', '全新开发',
    '改', '修改', '调整', '换成', '替换', '重做', '改一下', '调整一下', '重新生成', '变更',
  ],
  instructions: `## 自由设计技能（不依赖已有组件，全新创作）
本技能用于 AI **完全自主设计**一套大屏：风格、配色、模块、数据全部由你创作，不检索、不使用任何已有业务组件（禁止调用 asset_search）。

### 1. 页面与模块
- 按用户要求的页面数逐页设计；每页先想清楚**信息架构**（该页解决什么问题、需要哪些指标与图表），再落模块。
- 每个模块使用**自由设计通用组件**（component 字段）：
  - \`FreeMap\`：**中间主视图首选**——2D 工业地图（Leaflet 暗色科技风）。options.center=[纬度,经度]、zoom、pipelines=[{name,points:[[lat,lng],...],color?,width?,dashed?}] 画管线、stations=[{name,type?,position:[lat,lng],status?('normal'|'warning'|'fault'),color?}] 画场站/站点；默认自动 fitBounds 到要素范围。地图场景（管道、管网、厂区、站场、态势总览）一律用它；
  - \`FreeChart\`：任意图表。options.option 直接给**完整 ECharts option**（type 任选 bar/line/pie/ring/gauge/radar/scatter 等，含 title/legend/tooltip/series/color），option 里的数据即页面数据，无需 binding；
  - \`FreeStatCard\`：指标卡组。options.cards=[{label,value,unit?,icon?,trend?,color?}]，options.columns=每行列数；
  - \`FreeTable\`：数据表格。options.columns=[{prop,label,width?,align?,type?('text'|'tag'|'progress'),tagMap?}]，options.data=[{...}]；
  - \`FreeText\`：标题/说明/富文本。options.text 或 options.html（简单标签），options.fontSize/color/align/glow；
  - \`FreeImage\`：图片。options.url（公开图 URL）。
- 图表数据请给出**真实感强的演示数据**（合理量级、合理单位、中文业务字段），不要全 0、不要空数组。
- 模块可配 interactions 实现"点击查看详情弹窗"（{id,event:"click"|"row-click",action:"open-dialog",dialog:{title,width,fields}}）。

### 1.1 行业信息架构参考（用户提到行业时，按行业组织模块与指标）
- **智慧交通/交管**：实时路况地图（FreeMap 路网线 + 卡口/信号灯站点）、拥堵指数、车流量统计、违章/事故告警、信号灯配时、重点车辆（公交/两客一危）跟踪、停车场饱和度。
- **智慧水务/水利**：供水管网图（FreeMap 管线 + 泵站/水厂站点）、供水量/用水量趋势、水压/流量监测、水质指标（浊度/余氯/PH）、泵组运行状态、漏水告警、水库水位。
- **智慧城市/城市治理**：城市态势总览地图（FreeMap 网格/重点区域）、人口/事件统计、网格工单处理、应急资源分布、政务热线分析、城市部件（井盖/路灯）状态。
- **智慧农业**：种植区/大棚地图（FreeMap 地块 + 传感器站点）、温湿度/土壤墒情/光照曲线、气象预报、灌溉/施肥计划、病虫害告警、产量预测。
- **智慧物联/IoT**：设备接入总览（在线率/激活量）、设备类型分布、消息吞吐/数据量趋势、告警事件流、网关状态、能耗统计。
- **电力能源**：电网拓扑/发电场站图（FreeMap 线路 + 变电站/风机/光伏站）、负荷曲线、发电量/用电量、电压电流监测、设备温度、故障告警、双碳指标。
- **智慧工厂/产线**：产线工艺图/厂区地图（FreeMap 或 FreeChart 拓扑）、设备 OEE/稼动率、产量/良率趋势、能耗、工单执行、故障类型分布、库存/AGV 状态。
- **工业管道/管网（对外称工业类型项目）**：管线地图（FreeMap pipelines + 场站 stations）、运行参数（压力/流量/温度）、设备诊断、告警统计、运行监视。

### 2. 布局（采用平台布局方式，page.layout 必填）
- layout="screen-main"（默认，**地图铺底浮层**）：中间主视图铺满整屏，左右/底部模块以半透明浮层叠加。left/right 各占 27.6% 全高，bottom 与中间对齐宽 44.8% 最多 2 个并排。左右面板 2~4 个均可，zone 一律用容器 zone（left/right/bottom/center），同 zone 自动堆叠。
- layout="screen-bottom"（整页内容）：顶部头部 + 下方一整块主体。
- layout="screen-drawer"（抽屉菜单）：顶部 + 左侧 200px 抽屉菜单（zone=drawer，component=DrawerMenu，options.menus=[{label,key}] 或 binding 拉取）+ 右侧主内容（zone=main）。
- layout="screen-drawer-main"（抽屉+经典大屏）：左侧 200px 抽屉 + 右侧地图铺底大屏。
- layout="screen-map-overlay"（地图铺底）：与 screen-main 等价。
- 中间主视图：**有地图/管网/厂区/态势场景 → zone=center 放 \`FreeMap\`**（options 里画管线 pipelines 与场站 stations）；不需要地图时 center 放 FreeChart 大图表或 FreeImage。
- layoutSpec.canvas.scaleMode 只允许 \`fixed\` / \`scale-fit\` / \`scale-stretch\`（大屏默认 scale-fit，不要写其他值）。
- 模块背景：每个模块面板默认使用平台统一材质底图（le5le 风格，cover 等比不拉伸）。主题 tokens 可自定义 \`panelBackgroundImage\`（背景图 URL，如 '/le5le-panel.png' 或 http(s) 链接）与 \`panelBackgroundSize\`（cover/stretch/repeat）；不传就用平台默认材质。

### 2.1 排版与密度（对标 le5le 大屏的精致感，强制遵守）
- **模块数量克制**：左右各 2~3 个模块为佳（最多 4 个），底部 1~2 个。宁可少而精，不要塞满。
- **模块内留白**：图表用 ECharts grid 留足边距（left/right/top/bottom ≥ 40/20/30/30），文字/数字不贴边；列表行高充足（表格 rowHeight ≥ 34），不要密密麻麻。
- **标题栏简洁**：模块标题 4~10 字，如"设备总览""供水量趋势""告警统计"；可加英文副标题（如"设备总览 EQUIPMENT OVERVIEW"）提升质感。
- **指标卡成组**：统计数字用 FreeStatCard 成组（columns 2~4），数字大而清晰（不要混在小表格里）。
- **地图要素少而精**：FreeMap 只画关键管线（≤6 条）与核心站点（≤10 个），不要堆砌无关地名；站点 label 短（如"1#泵站"）。
- **同 zone 模块视觉平衡**：左右两侧模块数量/高度尽量对称，避免一侧 2 个、另一侧 4 个造成失衡；底部模块高度 < 整屏 1/4。

### 2.2 输出体量（防止生成超长被截断/断流，强制遵守）
- 一次对话只生成 **1 个页面**（不要同时输出多个页面/多套方案）。
- 每个页面模块总数 ≤ 8 个（左右各 ≤3、底部 ≤2、中间 1 个地图或大图表）。
- 图表 data 数组 ≤ 12 项、表格 rows ≤ 8 行；数值用整数/一位小数，不用超长字符串。
- theme 只给必要 token（primary/accent/background/panelBg/textColor/textSecondary/borderColor/chartPalette 等 8~14 个），不要粘贴完整模板。
- 标题/说明文字精炼（模块标题 ≤ 10 字、无长描述段落），不要输出讲解文本，直接输出页面配置 JSON。

### 3. 主题（重点：page.theme 直接给**完整主题对象**，不要只给 key）
\`\`\`json
"theme": {
  "id": "my-style-01",
  "name": "风格名称",
  "tokens": {
    "primary": "#主色",
    "accent": "#强调色",
    "background": "背景色（支持渐变 linear-gradient(...)）",
    "backgroundImage": "可选：radial-gradient(...) 辉光叠加",
    "panelBg": "rgba(面板背景，可半透明)",
    "textColor": "#主文本",
    "textSecondary": "#次文本",
    "borderColor": "rgba(边框)",
    "borderRadius": 10,
    "titleColor": "#大屏主标题色",
    "headerGradient": "linear-gradient(90deg, 面板标题栏渐变)",
    "panelOpacity": 0.82,
    "panelShadow": "0 12px 36px rgba(0,0,0,0.55)",
    "glowColor": "#辉光色（标题/数字发光）",
    "chartPalette": ["#系列1", "#系列2", "#系列3", "..."]
  }
}
\`\`\`
- 默认科技蓝风格（primary #1B7BE6 / accent #39D6F6 / 深蓝底），也可自创（翡翠绿 emerald、极光紫、暗金、星云等），但必须**整套自洽**：主色-强调色-背景-面板-文本对比度合理，避免高饱和刺眼色块铺满。
- 每个页面可给不同 theme 对象（同项目建议统一风格基调）。
- **按行业选主题基调**（可直接给 theme 对象，也可给 key 由平台映射，推荐给完整对象以精细控制）：
  - 智慧城市/城市治理：城市蓝（city-blue，主色 #2F7BFF / 强调 #4FD8FF）；
  - 智慧交通/交管/路网：蓝绿科技（traffic-blue，主色 #00B4D8 / 强调 #48F0C8）；
  - 智慧水务/水利/供水排水：深青水感（water-cyan，主色 #17A8C9 / 强调 #5BE8F5）；
  - 智慧农业/大棚/畜牧/灌溉：生态绿（agri-green，主色 #22B573 / 强调 #7CF0A8）；
  - 智慧物联/IoT 平台：极光青（iot-cyan，主色 #00C2C7 / 强调 #7DF9FF）；
  - 电力能源/光伏/风电/电网：蓝橙能源（power-amber，主色 #F59E0B / 强调 #FFC94D）；
  - 智慧工厂/产线/设备：钢青工业（factory-steel，主色 #38B6FF / 强调 #8FD8FF）；
  - 工业管道/管网/油气（对外不直接提行业）：科技蓝（pipeline-blue / tech-blue）。
- **视觉质感要求（le5le 级）**：面板用半透明深蓝玻璃 + 发光边框（borderColor 半透明青蓝 + panelShadow 外发光 + 内发光）；标题栏渐变胶囊 + 辉光文字；背景深色渐变 + 网格/辉光纹理；数字卡片大字发光（textShadow 用 glowColor）；避免大面积高饱和色块，保持"深底 + 发光 + 渐变"的精致科技感。

### 4. 数据与绑定
- 自由模块数据一律内联在 options（data/option/cards 里），**不要配 binding**（不连真实接口、不 mock topic）。
- 登录/用户信息不需要在页面配置里体现（平台统一处理）。

### 4.1 产品级硬约束（每次生成必须满足）
- **必有登录**：生成的大屏系统运行时必然先经过登录页（平台统一 mock 登录 admin/admin123，守卫自动拦截），登录成功后才进入大屏。
- **必有头部**：登录后大屏顶部自动渲染发光头部（ScreenHeader：左侧大屏标题、中间菜单、右侧用户名+退出），页面配置无需包含头部，但 layout 必须为顶部带头部布局（screen-main / screen-drawer / screen-bottom 等）。
- **必有菜单**：生成一个页面时，在 page.menuKey 给出业务菜单 key；生成多个页面时，每个页面给 menuKey（如 home 首页 / monitor 运行监视 / video 视频监视 / diagnosis 设备诊断 / security 综合安防），头部菜单点击可切换项目内对应页面。

### 4.2 修改模式（多轮改稿：用户对已有页面做修改时）
- 系统会在提示词中注入【修改模式】与现有页面配置。此时**只改动用户提到的模块/字段**：换组件、调位置、改标题、改图表类型、增减模块等；未提及的模块保持原样。
- 输出**修改后的完整新页面配置**（不是只输出差异），page.id 与要修改的页面一致（同 id 覆盖保存），直接调用 config_generate。
- 修改后同样调用 ui_audit 自检、config_validate 校验。

### 5. 校验
1. 调用 config_generate 生成页面配置：参数 projectId 传会话项目 ID，**page 参数传完整页面配置的 JSON 字符串**。若函数参数传递困难，直接在回复中用 \`\`\`json 代码块输出完整页面配置（系统会自动提取补参），不要空参调用。
2. 调用 ui_audit 做 UI 质量审校（config 参数同样传 JSON 字符串或代码块；主题自洽/布局/数据/颜色/反模式），不通过（pass=false）按 issues 修正后重审。
3. 调用 config_validate 校验（config 传 JSON 字符串或代码块），不通过则修正。
4. 输出草案供人工确认，不得直接发布。`,
  requiredTools: ['config_generate', 'ui_audit', 'config_validate'],
};
