/** 技能（Skill）定义：一个技能手册，指导 LLM 高质量完成任务 */
export interface Skill {
  name: string;
  description: string;
  /** 触发关键词，Agent 据此判断是否加载该技能 */
  triggers: string[];
  /** 技能手册正文（Markdown，定义步骤/工具序列/校验规则） */
  instructions: string;
  /** 需要挂载的工具白名单 */
  requiredTools: string[];
}
