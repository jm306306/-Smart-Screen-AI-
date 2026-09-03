import { Injectable, Logger } from '@nestjs/common';
import type { Skill } from './skill.interface';
import { pageAssemblerSkill } from './skills/page-assembler.skill';
import { securityScanSkill } from './skills/security-scan.skill';
import { viteBuilderSkill } from './skills/vite-builder.skill';

/** 技能加载器：管理技能包，按触发词检索 */
@Injectable()
export class SkillLoader {
  private readonly logger = new Logger(SkillLoader.name);
  private readonly skills = new Map<string, Skill>();

  constructor() {
    this.register(pageAssemblerSkill);
    this.register(securityScanSkill);
    this.register(viteBuilderSkill);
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

  /** 组装 system 提示词：注入命中的技能手册 */
  buildSystemPrompt(input: string): string {
    const matched = this.match(input);
    if (!matched.length) return '';
    return (
      `\n\n[已加载技能]\n` +
      matched
        .map((s) => `### 技能：${s.name}\n${s.instructions}`)
        .join('\n\n')
    );
  }
}
