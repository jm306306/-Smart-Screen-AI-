import type { Skill } from '../skill.interface';

/** 工程配置技能：为每个客户项目生成 vite.config（服务器/代理/构建/环境变量） */
export const viteBuilderSkill: Skill = {
  name: 'vite-builder',
  description: '生成客户项目工程配置（vite 服务器/代理/构建/环境变量），可落盘 vite.config.js',
  triggers: ['vite', '服务器', '代理', '端口', '构建', '环境', '前端工程', 'proxy', '部署配置'],
  instructions: `## 工程配置技能（vite-builder）
1. 收集项目工程参数：服务器（host/port/allowedHosts）、代理规则（/yapi、/yapi/websocket、/model、/tianditu 等及各自多环境 target）、base、构建配置、环境变量（VITE_APP_PORT/VITE_API_BASE/VITE_MQTT_URL/VITE_CESIUM_BASE_URL）。
2. 组装 BuildConfig（含每套代理的多环境 targets 与 active 环境标签）。
3. 调用 vite_config_generate 渲染 vite.config.js 与 .env。
4. 说明切环境方式：改配置中 active 即可，无需手改 vite.config。
5. 输出供人工确认后落盘到客户项目目录。`,
  requiredTools: ['vite_config_generate'],
};
