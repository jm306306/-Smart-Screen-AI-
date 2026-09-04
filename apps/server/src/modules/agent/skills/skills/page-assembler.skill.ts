import type { Skill } from '../skill.interface';

/** 页面组装技能：核心业务技能 */
export const pageAssemblerSkill: Skill = {
  name: 'page-assembler',
  description: '根据自然语言需求组装大屏页面配置（含布局规格与设计系统）',
  triggers: ['设备诊断', '页面', '模块', '列表', '排名', '统计', '监控', '报警', '大屏'],
  instructions: `## 页面组装技能
1. **先调用 design_system 取设计系统**（默认 tech-blue 科技蓝，可按客户指定风格），得到主题 Token / chartPalette / GIS 配色 / 组件基线 / 反模式 / 交付清单。页面配置的 theme 字段必须使用该设计系统 id。
2. 解析用户提及的页面与模块清单（如：设备诊断页 = 故障列表 + 故障排名 + 故障统计 + 故障分类分级）。
3. 调用 asset_search 检索资产：
   - 先按模块查 category=module（如 module=device-diagnosis），拿到该模块推荐的组件与落位（zone）；
   - 再按组件查 category=component（keyword=组件名或功能词），确认可用组件 registry；
   - 再按接口查 category=contract（module=模块名），拿到 REST 路径与 MQTT topic；
   - 中间 GIS 主视图：查 category=component keyword=管网/GIS/地图（组件 PipelineMap，zone=center）。
   - **可复用真实业务组件**：若用户提及"综合报警/站场报警/线路报警"等，查 category=module keyword=综合报警 或 module=bjgd-alarm（tenantId=local-bjgd），可直接复用真实业务组件（StationAlarmStats/AlarmCategoryStats/AlarmRankingStats/AlarmHistoryTableStats/LineAlarmStats/LineAlarmCategoryStats/LineAlarmRankingStats/LineAlarmHistoryTableStats），这些组件已注册且自带 mock 数据，region 的 component 直接用组件名（registry 同名），无需开发。
4. **确定布局模板（page.layout 字段）**——用户需求与界面结构决定，常用四种：
   - layout="screen-main"（经典大屏，默认）：顶部头部 + 左右两侧定宽全高 + 中间 GIS 只占上方一行 + 底部模块占下方一行且与中间对齐宽。
     **面板数量约束（重要）**：左右两侧面板数量不固定（2~4 个均可），底部最多 2 个。实现方式：region 的 zone 用容器 zone——左侧一律用 zone="left"、右侧一律用 zone="right"、底部用 zone="bottom"、中间用 zone="center"；同一 zone 可放多个 region（如左侧 3 个模块都写 zone="left"），渲染引擎会自动在同一容器内纵向堆叠（底部横向并排最多 2 个）。不要再用 left-top/left-bottom 等旧 zone 名（兼容但容器化更灵活）。
   - layout="screen-bottom"（整页内容）：顶部头部 + 下方一整块主体（全宽大列表或大图表，如报警管理表格）；zone 只用 main。
   - layout="screen-drawer"（抽屉菜单）：顶部头部 + 左侧约 200px 抽屉菜单（zone=drawer，component=DrawerMenu）+ 右侧主内容区（zone=main）。DrawerMenu 应配 binding（type=rest，url 形如 /api/menu/list）动态拉取菜单；若无接口可给 options.menus 静态数组 [{label,key,children?}]。
   - layout="screen-drawer-main"（抽屉+经典大屏）：左侧约 200px 抽屉菜单（zone=drawer，component=DrawerMenu，同样配 binding 拉取菜单）+ 右侧内嵌完整经典大屏：main 区组件用 ScreenMainInner，其 options 里放 { layout:"screen-main", layoutSpec:{grid,zones}, regions:[内层经典大屏模块] }（内层 zone 用 left/center/right/bottom 容器 zone，含中间 GIS PipelineMap 与底部模块）。
5. 调用 config_generate 生成页面配置草案（regions 按所选布局的 zone 分配；每个 region 必含 id/title/zone/component/binding）。
   - **GIS 地图中心点**：若用户提到城市/区域（如呼和浩特、北京），给 PipelineMap 的 region.options 加 center:[纬度,经度] 与 zoom（例：呼和浩特 [40.84,111.75] zoom=10；北京 [39.90,116.40] zoom=10；广州 [23.13,113.26] zoom=10；上海 [31.23,121.47] zoom=10；深圳 [22.54,114.06] zoom=10；乌鲁木齐 [43.83,87.62] zoom=10），否则缺省北京。
   - **模块交互（弹窗）**：若模块需"查看详情/点击弹窗"，在 region.interactions 里声明，如
     [{ "id":"int-detail","event":"row-click","action":"open-dialog","dialog":{ "title":"设备故障详情","width":"60%","fields":["deviceName","faultType","level","time","desc"] } }]
     （列表组件会渲染"查看详情"列 + 行点击，弹窗展示详情）。
6. **生成 layoutSpec 布局规格**（左右下区域的宽度/大小/样式统一在此定义）：
   - canvas：设计基准画布（默认 1920×1080，scaleMode=scale-fit）；
   - grid.columns 表达左右宽度：如 ["360px","1fr","360px"]（screen-drawer 用 ["200px","1fr"]；screen-bottom 用 ["1fr"]）；grid.rows 表达上下高度：如 ["1fr","260px"]；
   - zones：用容器 zone——left（{ col:1, row:1, rowSpan:2, stack:"column" }）、center（{ col:2, row:1 }）、right（{ col:3, row:1, rowSpan:2, stack:"column" }）、bottom（{ col:2, row:2, stack:"row" }）；左右侧容器 stack=column 自动纵向堆叠任意数量面板，底部 stack=row 横向最多 2 个；
   - 若某侧无模块，则不要在该侧分配模块；中间 GIS 只占上方一行（center: { col:2, row:1 }），底部占下方一行（bottom: { col:2, row:2 }，与中间同列对齐宽），严禁 center 加 rowSpan 贯穿（会与 bottom 重叠、地图盖住底部）。
7. **遵守设计系统约束**：面板/表格/大数字/图表/按钮按 componentBaseline 取样式；图表取色只允许 chartPalette；GIS 用 gis 配色；逐条规避 antiPatterns 反模式。
8. 调用 ui_audit 做 UI 质量审校（主题/布局/绑定/颜色/圆角/间距/反模式），不通过（pass=false）则按 issues 修正后重审。
9. 调用 config_validate 校验，不通过则修正。
10. 输出草案供人工确认，不得直接发布。`,
  requiredTools: ['design_system', 'asset_search', 'config_generate', 'ui_audit', 'config_validate'],
};
