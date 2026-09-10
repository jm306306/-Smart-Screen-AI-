import type { Skill } from '../skill.interface';

/** 页面组装技能：核心业务技能 */
export const pageAssemblerSkill: Skill = {
  name: 'page-assembler',
  description: '根据自然语言需求组装大屏页面配置（含布局规格与设计系统）',
  triggers: ['设备诊断', '页面', '模块', '列表', '排名', '统计', '监控', '报警', '大屏'],
  instructions: `## 页面组装技能
0. **行业模板模式**：若系统在上下文中注入了「[行业模板模式]」模板骨架（用户说"按模板/标准版/一键生成/直接生成 XX 页"），**以注入的模板骨架为底稿**：保持 regions 结构与通用组件（FreeStatCard/FreeChart/FreeTable/FreeMap/FreeImage），只微调 page.id（唯一）、page.title（贴合项目行业语境）、模块标题/图表类型/统计数据，然后 config_generate 保存。不要脱离模板另起炉灶。
1. **先调用 design_system 取设计系统**（默认 tech-blue 科技蓝，可按客户指定风格），得到主题 Token / chartPalette / GIS 配色 / 组件基线 / 反模式 / 交付清单。页面配置的 theme 字段必须使用该设计系统 id。
2. 解析用户提及的页面与模块清单（如：设备诊断页 = 故障列表 + 故障排名 + 故障统计 + 故障分类分级）。
3. 调用 asset_search 检索资产：
   - 先按模块查 category=module（keyword=设备诊断/综合报警/生产运行/综合安防 或 module=device-diagnosis 等），拿到该模块推荐的组件与落位（zone）；**本地真实业务组件资产会优先返回**（tenantId=local-bjgd，可复用真实组件、自带 mock，无需开发）：
     - 设备诊断（module=bjgd-diagnosis）：CompressorUnitDiagnosis（压缩机组诊断）、CompressorUnitDiagnosisBen（自控系统诊断）、MeteringSystemDiagnosis（计量系统诊断）、CommunicationSystemDiagnosis（通信系统诊断）；
     - 综合报警（module=bjgd-alarm）：StationAlarmStats（站场报警统计）、AlarmCategoryStats（站场报警分类）、AlarmRankingStats（报警排名）、AlarmHistoryTableStats（实时历史报警）、LineAlarmStats（线路报警）、LineAlarmCategoryStats（线路报警分类）、LineAlarmRankingStats（线路报警排名）、LineAlarmHistoryTableStats（线路报警考核）；
     - 生产运行（module=bjgd-production）：StationEquipmentTable（运行参数）、EquipmentStatsCard（设备运行情况）、CompressorDetailTable（场站统计）、EquipmentStatsCardKey（关键设备运行情况）、PhysicalPropertyAnalysis（物性分析）、LeakageMonitoringTable（泄漏监测）；
     - 综合安防（module=bjgd-security）：EquipmentOnlineStatus（设备在线情况）、SecurityIntelligentRecognition（综合安防智能识别）。
   - 真实组件 region 的 binding 用 mqtt，topic 填资产 payload.mockTopic（如 BYC/diagnosis/CompressorUnitDiagnosis），组件自带 mock 数据驱动，不要编造 REST 路径；
   - 再按组件查 category=component（keyword=组件名或功能词），确认可用组件 registry；
   - 再按接口查 category=contract（module=模块名），拿到 REST 路径与 MQTT topic；
   - 中间 GIS 主视图：查 category=component keyword=管网/GIS/地图（组件 PipelineMap，zone=center）。
4. **确定布局模板（page.layout 字段）**——共五种，用户需求与界面结构决定：
   - layout="screen-main"（经典大屏，默认，**地图铺底浮层**）：中间 GIS 地图**铺满整屏**（zone=center，作为底图），左右/底部模块以**半透明浮层**叠加在地图之上。左右浮层全高各占 27.6%（left/right，z-index 1），底部浮层与中间对齐宽 44.8%（bottom，z-index 1）。浮层自带科技蓝半透明毛玻璃 + 朝中间方向投影阴影（左面板向右投、右面板向左投、底部向上投，中间地图区干净）。
     **面板数量约束（重要）**：左右两侧面板数量不固定（2~4 个均可），底部最多 2 个。实现方式：region 的 zone 用容器 zone——左侧一律用 zone="left"、右侧一律用 zone="right"、底部用 zone="bottom"、中间地图用 zone="center"；同一 zone 可放多个 region（如左侧 3 个模块都写 zone="left"），渲染引擎会自动在同一容器内纵向堆叠（底部横向并排最多 2 个）。
   - layout="screen-bottom"（整页内容）：顶部头部 + 下方一整块主体（全宽大列表或大图表，如报警管理表格）；zone 只用 main。
   - layout="screen-drawer"（抽屉菜单）：顶部头部 + 左侧约 200px 抽屉菜单（zone=drawer，component=DrawerMenu）+ 右侧主内容区（zone=main）。DrawerMenu 应配 binding（type=rest，url 形如 /api/menu/list）动态拉取菜单；若无接口可给 options.menus 静态数组 [{label,key,children?}]。
   - layout="screen-drawer-main"（抽屉+地图铺底大屏）：左侧 200px 抽屉菜单（zone=drawer，component=DrawerMenu，同样配 binding 拉取菜单）+ **右侧地图铺底大屏**（同 screen-main 浮层结构，但地图从抽屉右侧 200px 处铺满剩余区域；左侧浮层/底部浮层自动右移补偿，无需手工偏移）。region 直接分配 zone=center/left/right/bottom/drawer 即可，不要用 ScreenMainInner 嵌套。
   - layout="screen-map-overlay"（地图铺底）：与 screen-main 等价（保留独立 key）。
5. 调用 config_generate 生成页面配置草案（regions 按所选布局的 zone 分配；每个 region 必含 id/title/zone/component/binding）。
   - **GIS 地图中心点**：若用户提到城市/区域（如呼和浩特、北京），给 PipelineMap 的 region.options 加 center:[纬度,经度] 与 zoom（例：呼和浩特 [40.84,111.75] zoom=10；北京 [39.90,116.40] zoom=10；广州 [23.13,113.26] zoom=10；上海 [31.23,121.47] zoom=10；深圳 [22.54,114.06] zoom=10；乌鲁木齐 [43.83,87.62] zoom=10），否则缺省北京。
   - **模块交互（弹窗）**：若模块需"查看详情/点击弹窗"，在 region.interactions 里声明，如
     [{ "id":"int-detail","event":"row-click","action":"open-dialog","dialog":{ "title":"设备故障详情","width":"60%","fields":["deviceName","faultType","level","time","desc"] } }]
     （列表组件会渲染"查看详情"列 + 行点击，弹窗展示详情）。
6. **layoutSpec 布局规格**（可选覆盖，布局结构已由预设锁定）：
   - 布局模板预设已锁定画布（1920×1080 scale-fit）、网格与浮层定位（center 铺满、left/right 27.6%、bottom 44.8%；抽屉大屏左侧 200px），**不要生成 layoutSpec.grid.columns/rows**（会被预设覆盖）；
   - 仅当需要调整浮层视觉时覆盖 layoutSpec.zones：如 { left:{ style:{ width:"25%", background:"rgba(4,14,34,0.55)", boxShadow:"14px 0 30px rgba(0,0,0,0.65)" } } }——style 支持 background/border/borderRadius/boxShadow/width 等（overlay 定位字段也可覆盖：overlay.width/left）；
   - 若某侧无模块，则不要在该侧分配模块；中间 GIS 必须是 zone=center（铺底），底部 zone=bottom。
7. **遵守设计系统约束**：面板/表格/大数字/图表/按钮按 componentBaseline 取样式；图表取色只允许 chartPalette；GIS 用 gis 配色；逐条规避 antiPatterns 反模式。
8. 调用 ui_audit 做 UI 质量审校（主题/布局/绑定/颜色/圆角/间距/反模式），不通过（pass=false）则按 issues 修正后重审。
9. 调用 config_validate 校验，不通过则修正。
10. 输出草案供人工确认，不得直接发布。`,
  requiredTools: ['design_system', 'asset_search', 'config_generate', 'ui_audit', 'config_validate'],
};
