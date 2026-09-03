import { validateBinding } from '@ssai/core-schema';
import type { Tool } from './tool.interface';

export interface ContractRepo {
  findByModule(module: string): Promise<unknown[]>;
}

/** 接口绑定工具：模块 ↔ 接口契约绑定，带契约校验 */
export function createApiBindTool(contractRepo: ContractRepo): Tool {
  return {
    name: 'api_bind',
    description: '将页面模块绑定到接口契约（REST/MQTT），并校验契约存在性与字段映射',
    schema: {
      type: 'object',
      properties: {
        moduleId: { type: 'string', description: '模块 ID' },
        module: { type: 'string', description: '业务模块，如 device-diagnosis' },
        binding: { type: 'object', description: '数据绑定：{type:rest|mqtt,...}' },
      },
      required: ['moduleId', 'module', 'binding'],
    },
    permission: 'write',
    async execute(ctx, args) {
      const binding = validateBinding(args.binding);
      const contracts = await contractRepo.findByModule(String(args.module));
      if (binding.type === 'rest' && !contracts.some((c: any) => c.path === binding.url)) {
        return { ok: false, warning: `接口 ${binding.url} 未在契约库命中，请先补契约或确认路径` };
      }
      return { ok: true, moduleId: args.moduleId, binding, message: '接口绑定完成' };
    },
  };
}
