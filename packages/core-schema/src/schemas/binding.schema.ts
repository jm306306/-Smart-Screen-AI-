/**
 * 数据绑定 Schema
 * 一个模块如何取数：REST 轮询 或 MQTT 订阅。
 */
import { z } from 'zod';

/** REST 绑定 */
export const restBindingSchema = z.object({
  type: z.literal('rest'),
  url: z.string().min(1).describe('接口路径，如 /api/faults/list'),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE']).default('GET'),
  params: z.record(z.unknown()).optional().describe('查询参数'),
  headers: z.record(z.string()).optional().describe('附加请求头'),
  poll: z.number().int().positive().optional().describe('轮询间隔（ms），不填则仅首次加载'),
  mapper: z.string().optional().describe('数据映射器 key，如 deviceStatusMapper'),
});

/** MQTT 绑定 */
export const mqttBindingSchema = z.object({
  type: z.literal('mqtt'),
  topic: z.string().min(1).describe('订阅 topic，支持 +/# 通配符，如 bjgd/device/status/+'),
  qos: z.number().int().min(0).max(2).default(0),
  mapper: z.string().optional().describe('数据映射器 key'),
});

/** 绑定联合 Schema（按 type 判别） */
export const bindingSchema = z.discriminatedUnion('type', [
  restBindingSchema,
  mqttBindingSchema,
]);

export type RestBinding = z.infer<typeof restBindingSchema>;
export type MqttBinding = z.infer<typeof mqttBindingSchema>;
export type DataBinding = z.infer<typeof bindingSchema>;
