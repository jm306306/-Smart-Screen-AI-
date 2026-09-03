import { Injectable, Logger } from '@nestjs/common';
import {
  validateEnvironment,
  validateAuthContract,
  type Environment,
  type EnvTarget,
  type AuthContract,
  type AuthEnv,
} from '@isms/core-schema';

export type AssetCategory = 'component' | 'contract' | 'theme' | 'module' | 'case' | 'env' | 'auth';

export interface Asset {
  id: string;
  tenantId: string;
  category: AssetCategory;
  name: string;
  module?: string;
  payload: Record<string, unknown>;
  tags: string[];
}

/**
 * 资产中心（骨架：内存实现；生产换 PostgreSQL + 向量检索）
 * 新增 env 类别：环境资产库，沉淀"每个客户项目下各环境的代理目标清单"，
 * 数据来源 = 真实项目 vite.config.js 的多环境 target（P0 资产盘点的一部分）。
 */
@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);
  private readonly store = new Map<string, Asset>();
  private readonly envs = new Map<string, Environment>();
  private readonly auths = new Map<string, AuthContract>();

  constructor() {
    this.seed();
    this.seedEnvs();
    this.seedHhhtEnvs();
    this.seedAuths();
  }

  /**
   * 呼和浩特管道项目环境资产（演示用，target 与北京项目一致占位；
   * 真实接入时由"工作台 → 环境配置"登记呼市实际服务器地址即可替换）。
   * 体现新客户项目接入流程：先登记环境资产 → 才能一键生成构建配置并导出。
   */
  private seedHhhtEnvs(): void {
    const projectId = 'proj-hhht';
    const source = 'demo/proj-hhht（演示环境，接入时替换 target）';
    const envs = [
      {
        id: 'env-hhht-118',
        projectId,
        tenantId: 'hhht',
        name: '118现场',
        description: '118 现场服务器（演示环境）',
        targets: [
          { prefix: '/yapi', target: 'http://10.168.239.101:5002', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://10.168.239.101:5002/websocket', ws: true, rewrite: '^/yapi/websocket' },
        ],
        source,
      },
      {
        id: 'env-hhht-online',
        projectId,
        tenantId: 'hhht',
        name: '在线地址',
        description: '在线地址（演示环境）',
        targets: [
          { prefix: '/yapi', target: 'http://39.101.177.49:15092', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://39.101.177.49:15092/websocket', ws: true, rewrite: '^/yapi/websocket' },
        ],
        source,
      },
    ];
    envs.forEach((e) => {
      const parsed = validateEnvironment(e);
      this.envs.set(parsed.id, parsed);
    });
    this.logger.log(`env assets seeded: ${envs.length} demo environments for ${projectId}`);
  }

  /** 预置资产（示例） */
  private seed(): void {
    const demo: Asset[] = [
      {
        id: 'ast-comp-fault-list',
        tenantId: '*',
        category: 'component',
        name: 'DeviceFaultList',
        module: 'device-diagnosis',
        tags: ['设备故障', '列表', '滚动'],
        payload: { framework: 'vue3', registry: 'DeviceFaultList' },
      },
      {
        id: 'ast-comp-fault-rank',
        tenantId: '*',
        category: 'component',
        name: 'FaultRank',
        module: 'device-diagnosis',
        tags: ['故障排名', '柱状图'],
        payload: { framework: 'vue3', registry: 'FaultRank', chart: 'echarts' },
      },
      {
        id: 'ast-comp-pipeline-map',
        tenantId: '*',
        category: 'component',
        name: 'PipelineMap',
        module: 'gis',
        tags: ['管网', 'GIS', '地图'],
        payload: { framework: 'vue3', registry: 'PipelineMap', engine: 'leaflet/cesium' },
      },
      {
        id: 'ast-contract-fault-list',
        tenantId: '*',
        category: 'contract',
        name: 'fault-list',
        module: 'device-diagnosis',
        tags: ['接口', 'REST'],
        payload: { method: 'GET', path: '/api/faults/list', params: { pageSize: 'number' }, mqttTopic: 'bjgd/device/fault/#' },
      },
      {
        id: 'ast-contract-fault-rank',
        tenantId: '*',
        category: 'contract',
        name: 'fault-rank',
        module: 'device-diagnosis',
        tags: ['接口', 'REST'],
        payload: { method: 'GET', path: '/api/faults/rank' },
      },
      {
        id: 'ast-comp-sales-plan',
        tenantId: '*',
        category: 'component',
        name: 'SalesPlanCard',
        module: 'sales',
        tags: ['日销计划', '卡片'],
        payload: { framework: 'vue3', registry: 'SalesPlanCard' },
      },
      {
        id: 'ast-comp-alarm-panel',
        tenantId: '*',
        category: 'component',
        name: 'AlarmPanel',
        module: 'alarm',
        tags: ['报警', '面板', '统计'],
        payload: { framework: 'vue3', registry: 'AlarmPanel' },
      },
      {
        id: 'ast-comp-alarm-table',
        tenantId: '*',
        category: 'component',
        name: 'AlarmTable',
        module: 'alarm',
        tags: ['实时报警', '列表', '滚动'],
        payload: { framework: 'vue3', registry: 'AlarmTable' },
      },
      {
        id: 'ast-comp-device-stat',
        tenantId: '*',
        category: 'component',
        name: 'DeviceStatCard',
        module: 'device',
        tags: ['设备状态', '卡片', '运行'],
        payload: { framework: 'vue3', registry: 'DeviceStatCard' },
      },
      {
        id: 'ast-comp-fault-trend',
        tenantId: '*',
        category: 'component',
        name: 'FaultTrend',
        module: 'device-diagnosis',
        tags: ['故障趋势', '折线图'],
        payload: { framework: 'vue3', registry: 'FaultTrend', chart: 'echarts' },
      },
      {
        id: 'ast-comp-fault-pie',
        tenantId: '*',
        category: 'component',
        name: 'FaultPie',
        module: 'device-diagnosis',
        tags: ['故障分类', '饼图'],
        payload: { framework: 'vue3', registry: 'FaultPie', chart: 'echarts' },
      },
      {
        id: 'ast-theme-bjgd',
        tenantId: '*',
        category: 'theme',
        name: 'bjgd-blue',
        tags: ['深蓝', '科技'],
        payload: { primary: '#1B7BE6', accent: '#39D6F6', background: '#0A1A33' },
      },
    ];
    demo.forEach((a) => this.store.set(a.id, a));
  }

  /** 预置环境资产：来源 = 真实项目 vite.config.js 的多环境代理 target */
  private seedEnvs(): void {
    const projectId = 'proj-bjgd';
    const source = 'ISMS-Visualization-BJGD-BYC/vite.config.js';
    const envs = [
      {
        id: 'env-bjgd-118',
        projectId,
        tenantId: 'bjgd',
        name: '118现场',
        description: '118 现场服务器（当前 /yapi 激活环境）',
        targets: [
          { prefix: '/yapi', target: 'http://10.168.239.101:5002', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://10.168.239.101:5002/websocket', ws: true, rewrite: '^/yapi/websocket' },
        ],
        source,
      },
      {
        id: 'env-bjgd-changping',
        projectId,
        tenantId: 'bjgd',
        name: '昌平测试机',
        description: '昌平测试机（当前 /model 激活环境）',
        targets: [
          { prefix: '/yapi', target: 'http://192.168.10.22:8081/yapi', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://192.168.10.22:8081/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'http://192.168.10.22:8081/model/', rewrite: '^/model' },
        ],
        source,
      },
      {
        id: 'env-bjgd-guizhou',
        projectId,
        tenantId: 'bjgd',
        name: '贵州管网',
        description: '贵州管网',
        targets: [
          { prefix: '/yapi', target: 'http://192.168.0.100:5002', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://192.168.0.100:8082/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'http://192.168.0.100:8082/model/', rewrite: '^/model' },
          { prefix: '/tianditu', target: 'http://192.168.0.100:8082/tianditu/', rewrite: '^/tianditu' },
        ],
        source,
      },
      {
        id: 'env-bjgd-guizhou-video',
        projectId,
        tenantId: 'bjgd',
        name: '贵州管网视频网',
        description: '贵州管网视频网',
        targets: [
          { prefix: '/yapi', target: 'https://11.100.242.203:8081/yapi', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'wss://11.100.242.203:8081/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'https://11.100.242.203:8081/model/', rewrite: '^/model' },
          { prefix: '/tianditu', target: 'https://11.100.242.203:8088/tianditu/', rewrite: '^/tianditu' },
        ],
        source,
      },
      {
        id: 'env-bjgd-guizhou-support',
        projectId,
        tenantId: 'bjgd',
        name: '贵州管网支撑服务器',
        description: '贵州管网支撑服务器（当前 /tianditu 激活环境）',
        targets: [
          { prefix: '/yapi/websocket', target: 'wss://192.168.0.102:8081/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'https://192.168.0.102:8081/model/', rewrite: '^/model' },
          { prefix: '/tianditu', target: 'https://192.168.0.102:8088/tianditu/', rewrite: '^/tianditu' },
        ],
        source,
      },
      {
        id: 'env-bjgd-remote',
        projectId,
        tenantId: 'bjgd',
        name: '远程服务器',
        description: '远程服务器',
        targets: [{ prefix: '/yapi', target: 'http://39.101.177.49:15082', rewrite: '^/yapi' }],
        source,
      },
      {
        id: 'env-bjgd-online',
        projectId,
        tenantId: 'bjgd',
        name: '在线地址',
        description: '在线地址',
        targets: [
          { prefix: '/yapi', target: 'http://39.101.177.49:15092', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://39.101.177.49:15092/websocket', ws: true, rewrite: '^/yapi/websocket' },
        ],
        source,
      },
    ];
    envs.forEach((e) => {
      // validateEnvironment 返回已应用默认值的解析结果（校验失败会抛错）
      const parsed = validateEnvironment(e);
      this.envs.set(parsed.id, parsed);
    });
    this.logger.log(`env assets seeded: ${this.envs.size} environments for ${projectId}`);
  }

  /**
   * 预置统一登录/鉴权契约：来源 = 真实项目 src/api/login.js + src/utils/auth-sdk.js。
   * 关键事实：所有项目用同一登录接口契约（/user/login 等），只是服务（gateway/环境）不同；
   * 三级 Token 链路：cloudToken（云平台 URL 传入）→ 我方后端统一校验下发 innerToken → 管控 iframe 透传。
   */
  private seedAuths(): void {
    const projectId = 'proj-bjgd';
    const source = 'ISMS-Visualization-BJGD-BYC/src/utils/auth-sdk.js + src/api/login.js';
    const contract: AuthContract = {
      id: 'auth-bjgd-unified',
      projectId,
      tenantId: '*', // 统一登录契约全局共享（所有项目同一接口、服务随 proxy 环境切换）
      source,
      loginBase: '/yapi',
      endpoints: [
        { name: 'login', method: 'POST', path: '/user/login', noToken: true, description: '账号密码登录（统一契约）' },
        { name: 'logout', method: 'POST', path: '/user/logout', noToken: true, description: '退出登录' },
        { name: 'getInfo', method: 'POST', path: '/user/getInfo', description: '当前用户信息' },
        { name: 'captcha', method: 'POST', path: '/user/GetCaptchaImage', noToken: true, description: '登录验证码' },
        { name: 'verifyCloudToken', method: 'POST', path: '/api/auth/verifyCloudToken', noToken: true, description: '云平台 cloudToken 统一校验（我方网关）' },
        { name: 'refreshInnerToken', method: 'POST', path: '/api/auth/refreshInnerToken', description: '业务 token 刷新' },
        { name: 'checkInnerToken', method: 'POST', path: '/api/auth/checkInnerToken', noToken: true, description: '管控页面校验 innerToken' },
      ],
      token: {
        header: 'Authorization',
        scheme: 'Bearer',
        storageKey: 'inner_business_token',
        cloudTokenKey: 'cloudToken',
        innerTokenKey: 'innerToken',
      },
      envs: [
        { name: 'dev', gatewayOrigin: 'http://dev-gateway.xxx.com', cloudOrigin: 'http://dev-cloud.xxx.com', edgeOrigin: 'http://dev-edge.xxx.com', controlOrigin: 'http://dev-control.xxx.com' },
        { name: 'test', gatewayOrigin: 'http://test-gateway.xxx.com', cloudOrigin: 'http://test-cloud.xxx.com', edgeOrigin: 'http://test-edge.xxx.com', controlOrigin: 'http://test-control.xxx.com' },
        { name: 'prod', gatewayOrigin: 'https://gateway.xxx.com', cloudOrigin: 'https://cloud.xxx.com', edgeOrigin: 'https://edge.xxx.com', controlOrigin: 'https://control.xxx.com' },
      ],
    };
    const parsed = validateAuthContract(contract);
    this.auths.set(parsed.id, parsed);
    this.store.set(`ast-${parsed.id}`, {
      id: `ast-${parsed.id}`,
      tenantId: parsed.tenantId,
      category: 'auth',
      name: 'unified-login-contract',
      module: 'auth',
      tags: ['登录', '鉴权', 'cloudToken', 'innerToken'],
      payload: { loginBase: parsed.loginBase, endpointCount: parsed.endpoints.length, envCount: parsed.envs.length },
    });
    this.logger.log(`auth assets seeded: unified login contract (${parsed.endpoints.length} endpoints, ${parsed.envs.length} envs)`);
  }

  /** 查询某项目的统一登录契约（所有项目共用一套接口契约，服务随环境切换） */
  findAuthByProject(projectId: string): AuthContract | undefined {
    const exact = [...this.auths.values()].find((a) => a.projectId === projectId);
    if (exact) return exact;
    // 项目未登记专属契约时，回退到全局统一登录契约（同一接口、服务不同）
    return [...this.auths.values()].find((a) => a.tenantId === '*') ?? [...this.auths.values()][0];
  }

  /** 解析某环境下的登录/鉴权服务地址（同一接口契约、服务不同） */
  resolveAuthEndpoints(projectId: string, envName: string) {
    const contract = this.findAuthByProject(projectId);
    if (!contract) return undefined;
    // 网关环境（dev/test/prod）与 proxy 环境（118现场等）是两套维度：
    // proxy 环境名未命中 gateway 环境时，回退 prod 网关（生产默认），保证闭环可用。
    const authEnv: AuthEnv | undefined =
      contract.envs.find((e) => e.name === envName || e.name.toLowerCase() === envName?.toLowerCase()) ??
      contract.envs.find((e) => e.name === 'prod');
    return {
      contract,
      loginBase: contract.loginBase,
      // 登录/信息/验证码走 proxy（loginBase 同源），网关鉴权三接口走 gatewayOrigin
      endpoints: contract.endpoints.map((e) => ({
        name: e.name,
        method: e.method,
        path: e.path,
        noToken: e.noToken,
        // 网关类接口按环境拼 gatewayOrigin；登录类走 loginBase（由 vite proxy 转发）
        url: /^\/(api\/auth|auth\/)/.test(e.path) && authEnv ? `${authEnv.gatewayOrigin}${e.path}` : `${contract.loginBase}${e.path}`,
        description: e.description,
      })),
      authEnv: authEnv ? { name: authEnv.name, gatewayOrigin: authEnv.gatewayOrigin, cloudOrigin: authEnv.cloudOrigin, edgeOrigin: authEnv.edgeOrigin, controlOrigin: authEnv.controlOrigin } : undefined,
      token: contract.token,
    };
  }

  search(category?: string, keyword?: string, module?: string): Asset[] {
    return [...this.store.values()].filter((a) => {
      if (category && a.category !== category) return false;
      if (module && a.module !== module) return false;
      if (keyword) {
        const k = keyword.toLowerCase();
        const hit =
          a.name.toLowerCase().includes(k) ||
          a.tags.some((t) => t.toLowerCase().includes(k)) ||
          a.module?.includes(k);
        if (!hit) return false;
      }
      return true;
    });
  }

  findContractsByModule(module: string): Asset[] {
    return this.search('contract', undefined, module);
  }

  register(asset: Omit<Asset, 'id'>): Asset {
    const id = `ast-${Date.now()}`;
    const full = { ...asset, id };
    this.store.set(id, full);
    this.logger.log(`asset registered: ${full.name} (${full.category})`);
    return full;
  }

  /** 查询某项目下的全部环境资产 */
  findEnvsByProject(projectId: string): Environment[] {
    return [...this.envs.values()].filter((e) => e.projectId === projectId);
  }

  /** 解析某项目某环境的代理目标清单（供生成 BuildConfig 使用） */
  resolveEnvTargets(projectId: string, envName: string): Environment | undefined {
    return this.findEnvsByProject(projectId).find((e) => e.name === envName || e.id === envName);
  }

  /** 将环境目标清单转为 BuildConfig.proxy（prefix → 单环境 targets + active） */
  envToProxyRules(env: Environment): Array<Record<string, unknown>> {
    const byPrefix = new Map<string, EnvTarget[]>();
    for (const t of env.targets) {
      if (!byPrefix.has(t.prefix)) byPrefix.set(t.prefix, []);
      byPrefix.get(t.prefix)!.push(t);
    }
    return [...byPrefix.entries()].map(([prefix, ts]) => {
      const first = ts[0];
      return {
        prefix,
        targets: [{ name: env.name, target: first.target }],
        active: env.name,
        changeOrigin: first.changeOrigin ?? true,
        secure: first.secure ?? false,
        ws: first.ws ?? false,
        rewrite: first.rewrite,
      };
    });
  }
}
