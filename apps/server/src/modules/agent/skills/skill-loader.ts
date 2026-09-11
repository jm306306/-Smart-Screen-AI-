import { Injectable, Logger } from '@nestjs/common';
import type { Skill } from './skill.interface';
import { pageAssemblerSkill } from './skills/page-assembler.skill';
import { securityScanSkill } from './skills/security-scan.skill';
import { viteBuilderSkill } from './skills/vite-builder.skill';
import { freeScreenDesignerSkill } from './skills/free-screen-designer.skill';
import { mapRendererSkill } from './skills/map-renderer.skill';
import { industryTemplateSkill } from './skills/industry-template.skill';
import { uiThemeDesignerSkill } from './skills/ui-theme-designer.skill';

/** 技能加载器：管理技能包，按触发词检索 */
@Injectable()
export class SkillLoader {
  private readonly logger = new Logger(SkillLoader.name);
  private readonly skills = new Map<string, Skill>();

  constructor() {
    this.register(pageAssemblerSkill);
    this.register(securityScanSkill);
    this.register(viteBuilderSkill);
    this.register(freeScreenDesignerSkill);
    this.register(mapRendererSkill);
    this.register(industryTemplateSkill);
    this.register(uiThemeDesignerSkill);
  }

  register(skill: Skill): void {
    this.skills.set(skill.name, skill);
    this.logger.log(`skill loaded: ${skill.name}`);
  }

  get(name: string): Skill | undefined {
    return this.skills.get(name);
  }

  list(): Skill[] {
    return [...this.skills.values()];
  }

  /** 按用户输入命中触发词，返回候选技能 */
  match(input: string): Skill[] {
    return this.list().filter((s) => s.triggers.some((t) => input.includes(t)));
  }

  /** 组装 system 提示词：注入命中的技能手册
   * 优先级：自由设计（free-screen-designer）意图更具体，命中时独占，
   * 避免与 page-assembler 的手册冲突；其余情况注入全部命中技能。 */
  buildSystemPrompt(input: string): string {
    const matched = this.match(input);
    if (!matched.length) return '';
    const free = matched.find((s) => s.name === 'free-screen-designer');
    const picked = free ? [free] : matched;
    return (
      `\n\n[已加载技能]\n` +
      picked
        .map((s) => `### 技能：${s.name}\n${s.instructions}`)
        .join('\n\n')
    );
  }
}
