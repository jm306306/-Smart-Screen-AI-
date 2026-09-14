import type { Skill } from '../skill.interface';

/**
 * 行业模板技能（industry-template）：指导 AI 命中/生成/沉淀行业模板。
 * 与 tools/industry-template.tool.ts 配套：list 检索模板、sink 沉淀新模板。
 * 17 大行业：交通/水务/城市/农业/电力工厂/燃气/石油/天然气/林牧业/安全/物联/电力能源/校园/园区/航天/智能家居。
 */
export const industryTemplateSkill: Skill = {
  name: 'industry-template',
  description: '行业模板技能：按行业标准模板生成整套大屏（主题/菜单/首页骨架），AI 完成后可一键沉淀为行业模板',
  triggers: [
    '行业模板', '模板', '标准版', '按模板',
    '智慧交通', '智慧水务', '智慧城市', '智慧农业', '智慧燃气', '智慧石油', '智慧天然气',
    '智慧林牧', '智慧物联', '电力能源', '智慧电厂', '电力工厂', '智慧校园', '智慧园区',
    '航天', '航空', '智能家居', '安全管控',
  ],
  instructions: `## 行业模板技能（industry-template）
本技能用于按行业标准模板快速生成整套大屏，并将新项目沉淀回模板资产库（越用越聪明）。

### 1. 命中行业
- 用户提到行业（如"做个智慧交通/水务/电力工厂"）时，调用 \`industry_template\` 工具（operation=list）匹配行业模板；后端 \`matchIndustryTemplate\` 已按关键词命中 17 大行业（traffic/water/city/agri/power-factory/gas/oil/natural-gas/forest/safety/iot/power-energy/campus/park/aerospace/smart-home）。
- 命中后按模板规格生成：theme=模板主题、layout=screen-main、ratio=模板配比、menu=模板头部菜单、首页按模板 home.regions 骨架。

### 2. 生成要求
- 项目级生成：先首页（page.menuKey=home）再按菜单逐页；每页 page.id 唯一（建议 page-{industryKey}-{用途}），不覆盖已有页面。
- 首页 8 区骨架：left-top / left-middle / left-bottom / center（GIS）/ right-top / right-middle / right-bottom / bottom，模块标题与数据贴合行业业务。
- 行业通用组件白名单：FreeStatCard / FreeChart / FreeTable / FreeMap / PipelineMap / FreeImage，全部走 /api/mock REST 绑定（不写死内部接口）；**3D 场景组件**：GisFactory3D（industry=traffic 公交路口 / water 水厂 / oilgas 油气场站）、GisCity3D（3D 城市），zone 固定 center，无需经纬度、不显示 panel-title。
- 行业模板 center 已内置 3D：traffic→GisFactory3D(industry=traffic)、water→GisFactory3D(industry=water)、city→GisCity3D、gas/oil/natural-gas/power-factory→GisFactory3D(油气场站/厂区)；AI 生成时保持或按需切换 2D FreeMap/PipelineMap。

### 3. 沉淀（越用越聪明）
- AI 完成一个客户项目后，调用 \`industry_template\`（operation=sink，key=新行业key，name=模板名，industry=[行业标签]，home=首页骨架）把该项目的页面模式、主题、接口绑定沉淀为新模板；下次同类项目直接命中。
- 沉淀结果会出现在工作台"⑦ 行业模板库"与资产库（AssetCategory=template）。

### 4. 子行业细化与模板继承（2026-09 P2 深化）
- 行业命中后可再细化子行业，命中主模板后按子行业微调（颜色、模块标题、点位语义）：
  - 交通：交通枢纽（高铁/机场）/ 高速路网 / 城市路口信号；
  - 水务：供水调度 / 污水处理 / 水厂运维；
  - 能源：光伏电站 / 变电站 / 电网调度；
  - 油气：长输管道 / 场站（首站/中间站/末站）/ 城市燃气。
- 子行业沿用主模板 theme/layout/ratio/menu，只替换 center 点位与左右下模块标题/绑定；生成后如需沉淀，sink 时给新 key（如 traffic-hub）挂在主行业下。
- 模板质量门（生成完成自查）：登录页 ✓ / 头部菜单与页面 menuKey 一一对应 ✓ / 布局配比已应用 ✓ / 组件全在白名单 ✓ / 主题已应用（非默认黑白）✓ / 地图模块有 center ✓ / 无内部客户接口（全 /api/mock）✓ / 模块标题带 icon ✓。

### 5. 校验
- 生成的每页都必须有头部菜单对应 menuKey；不得遗漏登录（系统必带登录页，登录后直达大屏首页）。
- 页面组件必须是平台通用组件（Free* / PipelineMap），禁止输出平台不存在的组件名。`,
  requiredTools: ['industry_template', 'config_generate'],
};
