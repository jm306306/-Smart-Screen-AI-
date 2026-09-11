import type { Skill } from '../skill.interface';

/**
 * UI 主题设计技能（ui-theme-designer）：指导 AI 选主题、定风格、控视觉质量。
 * 引用开源设计规范：le5le 面板材质（模块背景平铺）、DataV 风格（描边/发光/装饰角）、
 * ElementPlus 图标体系。与 tools/design-system.tool.ts 配套。
 */
export const uiThemeDesignerSkill: Skill = {
  name: 'ui-theme-designer',
  description: 'UI 主题设计技能：主题选择/配色规范/面板背景（le5le 材质、DataV 风格）/表格弹窗样式/图表间距/图标体系',
  triggers: [
    '主题', '风格', '配色', '好看', '设计感', 'UI', '界面', '视觉',
    '面板背景', '背景图', '材质', 'le5le', 'DataV', '数据可视化大屏风格',
    '表头', '表格样式', '弹窗样式', '图表间距', '贴边',
    '图标', 'icon', '小图标',
  ],
  instructions: `## UI 主题设计技能（ui-theme-designer）
本技能用于保证生成页面"设计完美、显示完美、样式完美"。生成任何页面配置前**先调用 \`design_system\` 工具**选择设计系统（缺省科技蓝 tech-blue）。

### 1. 主题选择
- 行业默认主题：交通 traffic-blue / 水务 water-cyan / 城市 city-blue / 农业 agri-green / 电力能源 power-amber / 智慧工厂 factory-steel / 政企 gov-gold（政务金）/ 航天科技 night-black（深空黑Pro）/ 默认 tech-blue（科技蓝）。
- 用户未指定 → 默认科技蓝；指定"政务/国企"→ gov-gold；"航天/科技发布会"→ night-black。
- 页面配置 theme 字段 = 设计系统 id；颜色只允许取 chartPalette + 语义色（success/warn/danger）。

### 2. 面板与背景（le5le / DataV 风格）
- 每个功能模块使用面板背景材质：\`panelBg\` 半透明深色底 + 主题色描边 + 左右上角装饰角；背景**平铺整块模块**（禁止出现多块拼接/贴片感）。
- 模块背景参考 le5le 面板材质（深色底 + 淡色网格/放射光晕）；DataV 风格点缀：标题栏发光渐变、关键数字霓虹强调、装饰细线。
- 面板样式字段：titlebar（标题栏）、background（主题 panelBg）、radius（主题 panelRadius）、shadow 用主题 panelShadow。

### 3. 组件样式规范
- **表格**：表头背景统一（rgba(主题主色,0.14)）+ 表头文字 #EAF6FF；隔行 hover 主题色 8%；数据行超过容器高度必须有滚动条；单元格 padding 9px 12px。
- **弹窗**：内容区 padding 18px 22px 20px，元素不贴边；字段 label/value 纵向排列，间距 12px。
- **图表（ECharts）**：grid 必须留边距（left≥44 / right≥16 / top≥28 / bottom≥30 / containLabel），折线柱状禁止贴边；tooltip/legend 文字 ≥11px；坐标轴与图例必须有。
- **图标**：统一用 SvgIcon（iconify ep/mdi 或 ElementPlus 图标），禁止 emoji 当图标；菜单项可带 icon 字段（如 ep:video-camera / ep:monitor / ep:warning）。
- **模块标题图标**：每个非 center 模块 region 生成时必须带 \`icon\` 字段（iconify 名，如 mdi:traffic-light），渲染在标题栏左侧（主题色+发光）；统计卡（FreeStatCard）每项可带 \`icon\` 渲染在 label 前。
- **行业图标映射（按模块类型选）**：统计卡 stat / 折线 line / 饼图 pie / 柱状 bar / 表格 table / 地图 map —— 交通=mdi:traffic-light|chart-timeline-variant|chart-donut|chart-bar|table-large|map-marker-radius；水务=mdi:water-pump|chart-timeline-variant|chart-donut|chart-bar|table-large|water；城市=mdi:city|…；农业=mdi:sprout|…；电厂=mdi:factory|…；燃气=mdi:gas-station|…；石油=mdi:oil|…；安全=mdi:shield-check|…；物联=mdi:access-point|…；能源=mdi:lightning-bolt|…；校园=mdi:school|…；园区=mdi:office-building|…；航天=mdi:rocket|…；智能家居=mdi:home-automation|…。图标名以 mdi: 前缀为准（web 已内置 @iconify-json/mdi + @iconify-json/ep）。

### 4. 布局质感
- 左右两侧距屏幕 10-15px；模块间距统一默认 15px；侧列默认 530 且响应式（抽屉打开时整体自适应）。
- 禁止紫粉/荧光绿等 AI 味渐变；禁止无数据时编造数据（No Data 空态）。
- 交付前逐项核对：对比度≥4.5:1、无文本溢出、间距 8 的倍数、主题 Token 完整。`,
  requiredTools: ['design_system', 'config_generate'],
};
