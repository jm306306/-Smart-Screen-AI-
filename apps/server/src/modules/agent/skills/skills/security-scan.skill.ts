import type { Skill } from '../skill.interface';

/** 安全扫描技能：AppSec 发布前自动化安全测试（strix） */
export const securityScanSkill: Skill = {
  name: 'security-scan',
  description: '发布前 AppSec 安全扫描技能，集成 AI 驱动渗透测试（strix）',
  triggers: ['安全', '渗透', '扫描', 'strix', '漏洞', '发布', '部署', 'AppSec', '高危'],
  instructions: `## AppSec 安全扫描技能
1. 确认扫描目标（生产/预发布 URL 或本地源码目录）与策略（appsec/api/auth/full）。
2. 调用 security_scan 发起 AI 驱动渗透测试（strix 动态运行目标、PoC 验证，不只静态分析）。
3. 解析结果：按严重级别分级（critical/high/medium/low/info），读取每条漏洞的修复路径。
4. 对 critical/high 漏洞输出修复建议，修复后复扫确认清零。
5. 发布前调用安全门禁：critical/high 未清零则阻断部署，先修复再发布。`,
  requiredTools: ['security_scan'],
};
