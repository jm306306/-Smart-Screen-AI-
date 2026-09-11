import type { Tool } from './tool.interface';
import { createAssetSearchTool, AssetRepo } from './asset-search.tool';
import { createConfigGenerateTool, ConfigServicePort } from './config-generate.tool';
import { createApiBindTool, ContractRepo } from './api-bind.tool';
import { createConfigValidateTool } from './config-validate.tool';
import { createSecurityScanTool, SecurityPort } from './security-scan.tool';
import { createViteConfigTool, ViteConfigPort } from './vite-config.tool';
import { createEnvResolveTool, EnvRepoPort } from './env-query.tool';
import { createAuthResolveTool, AuthRepoPort } from './auth-query.tool';
import { createDesignSystemTool } from './design-system.tool';
import { createUiAuditTool } from './ui-audit.tool';
import { createIndustryTemplateTool, TemplateRepo } from './industry-template.tool';

/** 组装全部业务工具 */
export function createToolsBundle(
  assetRepo: AssetRepo,
  configPort: ConfigServicePort,
  contractRepo: ContractRepo,
  securityPort: SecurityPort,
  viteConfigPort: ViteConfigPort,
  envRepo: EnvRepoPort,
  authRepo: AuthRepoPort,
  templateRepo: TemplateRepo,
): Tool[] {
  return [
    createDesignSystemTool(),
    createAssetSearchTool(assetRepo),
    createIndustryTemplateTool(templateRepo),
    createConfigGenerateTool(configPort),
    createApiBindTool(contractRepo),
    createUiAuditTool(),
    createConfigValidateTool(),
    createSecurityScanTool(securityPort),
    createViteConfigTool(viteConfigPort),
    createEnvResolveTool(envRepo),
    createAuthResolveTool(authRepo),
  ];
}
