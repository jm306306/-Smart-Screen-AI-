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

### 2. 布局（采用平台布局方式，page.layout 必填）
- layout="screen-main"（默认，**地图铺底浮层**）：中间主视图铺满整屏，左右/底部模块以半透明浮层叠加。left/right 各占 27.6% 全高，bottom 与中间对齐宽 44.8% 最多 2 个并排。左右面板 2~4 个均可，zone 一律用容器 zone（left/right/bottom/center），同 zone 自动堆叠。
- layout="screen-bottom"（整页内容）：顶部头部 + 下方一整块主体。
- layout="screen-drawer"（抽屉菜单）：顶部 + 左侧 200px 抽屉菜单（zone=drawer，component=DrawerMenu，options.menus=[{label,key}] 或 binding 拉取）+ 右侧主内容（zone=main）。
- layout="screen-drawer-main"（抽屉+经典大屏）：左侧 200px 抽屉 + 右侧地图铺底大屏。
- layout="screen-map-overlay"（地图铺底）：与 screen-main 等价。
- 中间主视图：**有地图/管网/厂区/态势场景 → zone=center 放 \`FreeMap\`**（options 里画管线 pipelines 与场站 stations）；不需要地图时 center 放 FreeChart 大图表或 FreeImage。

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

### 4. 数据与绑定
- 自由模块数据一律内联在 options（data/option/cards 里），**不要配 binding**（不连真实接口、不 mock topic）。
- 登录/用户信息不需要在页面配置里体现（平台统一处理）。

### 5. 校验
1. 调用 config_generate 生成页面配置：参数 projectId 传会话项目 ID，**page 参数传完整页面配置的 JSON 字符串**。若函数参数传递困难，直接在回复中用 \`\`\`json 代码块输出完整页面配置（系统会自动提取补参），不要空参调用。
2. 调用 ui_audit 做 UI 质量审校（config 参数同样传 JSON 字符串或代码块；主题自洽/布局/数据/颜色/反模式），不通过（pass=false）按 issues 修正后重审。
3. 调用 config_validate 校验（config 传 JSON 字符串或代码块），不通过则修正。
4. 输出草案供人工确认，不得直接发布。`,
  requiredTools: ['config_generate', 'ui_audit', 'config_validate'],
};
