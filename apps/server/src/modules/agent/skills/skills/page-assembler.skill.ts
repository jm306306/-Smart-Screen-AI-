import type { Skill } from '../skill.interface';

/** 页面组装技能：核心业务技能 */
export const pageAssemblerSkill: Skill = {
  name: 'page-assembler',
  description: '根据自然语言需求组装大屏页面配置（含布局规格）',
  triggers: ['设备诊断', '页面', '模块', '列表', '排名', '统计', '监控', '报警'],
  instructions: `## 页面组装技能
1. 解析用户提及的页面与模块清单（如：设备诊断页 = 故障列表 + 故障排名 + 故障统计 + 故障分类分级）。
2. 调用 asset_search 检索每个模块对应的组件资产与接口契约。
3. 调用 config_generate 生成页面配置草案（regions 按 left-top / left-bottom / center / right-top / right-bottom / bottom 布局区分配）。
4. **生成 layoutSpec 布局规格**（左右下区域的宽度/大小/样式统一在此定义）：
   - canvas：设计基准画布（默认 1920×1080，scaleMode=scale-fit）；
   - grid.columns 表达左右宽度：如 ["360px","1fr","360px"]；grid.rows 表达上下高度：如 ["1fr","260px"]；
   - zones：为每个用到的 zone 给 col/row/rowSpan 与 style（背景/边框/标题栏 titlebar）；
   - 若某侧无模块，则不要在该侧分配模块；中间 GIS 通常 rowSpan 贯穿整高（center: { rowSpan: 2 }）。
5. 调用 config_validate 校验，不通过则修正。
6. 输出草案供人工确认，不得直接发布。`,
  requiredTools: ['asset_search', 'config_generate', 'config_validate'],
};
