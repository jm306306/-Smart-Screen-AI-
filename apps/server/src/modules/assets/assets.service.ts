import { Injectable, Logger } from '@nestjs/common';
import {
  validateEnvironment,
  validateAuthContract,
  type Environment,
  type EnvTarget,
  type AuthContract,
  type AuthEnv,
} from '@ssai/core-schema';

export type AssetCategory = 'component' | 'contract' | 'theme' | 'module' | 'case' | 'env' | 'auth' | 'template';

export interface Asset {
  id: string;
  tenantId: string;
  category: AssetCategory;
  name: string;
  module?: string;
  payload: Record<string, unknown>;
  tags: string[];
  /** 行业标签：general（通用工业）/ oil-gas / energy / water / traffic / city…（跨行业可复用检索） */
  industry?: string;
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
    this.seedDemoBEnvs();
    this.seedAuths();
    // 本地业务资产（客户项目真实组件，已 gitignore）：存在则动态注册，开源构建环境缺失时优雅跳过
    void this.loadLocalAssets();
  }

  /**
   * 加载本地业务资产（客户项目真实组件）。
   * bjgd-assets.seed.ts 已 .gitignore 排除（内部业务，不参与开源导出）；
   * 开源仓库/CI 环境缺少该文件时动态 import 失败被捕获，不影响主流程。
   */
  private async loadLocalAssets(): Promise<void> {
    try {
      const modulePath = './bjgd-assets.seed';
      const { registerBjgdAssets } = await import(modulePath);
      const before = this.store.size;
      registerBjgdAssets((id: string, asset: Asset) => this.store.set(id, asset));
      this.logger.log(`local business assets loaded: +${this.store.size - before} (bjgd)`);
    } catch (err) {
      this.logger.warn(`local business assets skipped: ${(err as Error).message}`);
    }
  }

  /**
   * 演示项目环境资产（演示用，target 为演示占位；
   * 真实接入时由"工作台 → 环境配置"登记呼市实际服务器地址即可替换）。
   * 体现新客户项目接入流程：先登记环境资产 → 才能一键生成构建配置并导出。
   */
  private seedDemoBEnvs(): void {
    const projectId = 'proj-demo-b';
    const source = 'demo/proj-demo-b（演示环境，接入时替换 target）';
    const envs = [
      {
        id: 'env-demo-b-1',
        projectId,
        tenantId: 'demo-b',
        name: '演示环境',
        description: '演示环境服务器（演示环境）',
        targets: [
          { prefix: '/yapi', target: 'http://internal-host:8080', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://internal-host:8080/websocket', ws: true, rewrite: '^/yapi/websocket' },
        ],
        source,
      },
      {
        id: 'env-demo-b-online',
        projectId,
        tenantId: 'demo-b',
        name: '在线地址',
        description: '在线地址（演示环境）',
        targets: [
          { prefix: '/yapi', target: 'http://internal-host:8080', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://internal-host:8080/websocket', ws: true, rewrite: '^/yapi/websocket' },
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
        payload: { method: 'GET', path: '/api/faults/list', params: { pageSize: 'number' }, mqttTopic: 'demo/device/fault/#' },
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
        id: 'ast-theme-pipeline',
        tenantId: '*',
        category: 'theme',
        name: 'pipeline-blue',
        tags: ['深蓝', '科技'],
        payload: { primary: '#1B7BE6', accent: '#39D6F6', background: '#0A1A33' },
      },
      // ===== 业务模块资产（module）：指导 AI 理解模块的组成与落位 =====
      {
        id: 'ast-module-device-diagnosis',
        tenantId: '*',
        category: 'module',
        name: 'device-diagnosis',
        module: 'device-diagnosis',
        tags: ['设备诊断', '故障', '诊断'],
        payload: {
          title: '设备诊断',
          description: '设备健康与故障分析，含设备故障列表、故障排名、故障统计、故障分类分级等',
          components: [
            { registry: 'DeviceFaultList', zone: 'left-top', desc: '设备故障列表（滚动列表）' },
            { registry: 'FaultRank', zone: 'left-bottom', desc: '设备故障排名（柱状图）' },
            { registry: 'FaultTrend', zone: 'right-top', desc: '故障趋势（折线图）' },
            { registry: 'FaultPie', zone: 'right-bottom', desc: '故障分类分级（饼图）' },
          ],
        },
      },
      {
        id: 'ast-module-gis',
        tenantId: '*',
        category: 'module',
        name: 'gis',
        module: 'gis',
        tags: ['GIS', '管网', '地图', '中间'],
        payload: {
          title: '管网GIS地图',
          description: '中间主视图：管网管线、设备点位、动态状态标注',
          components: [{ registry: 'PipelineMap', zone: 'center', desc: '管网GIS地图（leaflet/cesium）' }],
        },
      },
      {
        id: 'ast-module-alarm',
        tenantId: '*',
        category: 'module',
        name: 'alarm',
        module: 'alarm',
        tags: ['报警', '报警管理', '实时'],
        payload: {
          title: '报警管理',
          description: '实时报警与报警统计',
          components: [
            { registry: 'AlarmPanel', zone: 'right-top', desc: '报警统计面板' },
            { registry: 'AlarmTable', zone: 'bottom', desc: '实时报警列表（底部）' },
          ],
        },
      },
      {
        id: 'ast-module-device',
        tenantId: '*',
        category: 'module',
        name: 'device',
        module: 'device',
        tags: ['设备', '运行', '监视'],
        payload: {
          title: '设备状态',
          description: '设备运行状态统计',
          components: [{ registry: 'DeviceStatCard', zone: 'left-top', desc: '设备状态卡片' }],
        },
      },
    ];
    demo.forEach((a) => this.store.set(a.id, a));
    this.seedIndustryAssets();
  }

  /**
   * 行业通用资产（P1 · 行业组件沉淀）：
   * 用开源通用渲染器（FreeTable/FreeStatCard/FreeLineChart/FreeMap…）组合的行业模块骨架，
   * 跨客户可复用——新行业项目检索时按 industry 命中，AI 直接组装标准版再微调。
   * 不依赖任何内部业务组件，可安全开源。
   */
  private seedIndustryAssets(): void {
    const ind: Asset[] = [
      // ===== 通用工业（general）：任意工业大屏的基础骨架 =====
      {
        id: 'ast-industry-overview',
        tenantId: '*',
        category: 'module',
        name: 'industrial-overview',
        module: 'overview',
        industry: 'general',
        tags: ['工业', '总览', '首页', '运行监视'],
        payload: {
          title: '工业总览',
          description: '通用工业大屏首页：核心指标卡 + 趋势 + 实时列表 + GIS 地图，任意行业可复用',
          components: [
            { registry: 'FreeStatCard', zone: 'left-top', desc: '核心指标卡（统计卡）' },
            { registry: 'FreeLineChart', zone: 'left-bottom', desc: '趋势图' },
            { registry: 'FreeMap', zone: 'center', desc: 'GIS 地图（铺底）' },
            { registry: 'FreeTable', zone: 'right-top', desc: '实时列表' },
            { registry: 'FreeBarChart', zone: 'right-bottom', desc: '排行图' },
            { registry: 'FreePieChart', zone: 'bottom', desc: '占比图' },
          ],
        },
      },
      {
        id: 'ast-industry-stat',
        tenantId: '*',
        category: 'component',
        name: 'FreeStatCard',
        module: 'overview',
        industry: 'general',
        tags: ['指标卡', '统计卡', '工业'],
        payload: { framework: 'vue3', registry: 'FreeStatCard', generic: true },
      },
      {
        id: 'ast-industry-table',
        tenantId: '*',
        category: 'component',
        name: 'FreeTable',
        module: 'list',
        industry: 'general',
        tags: ['表格', '列表', '工业'],
        payload: { framework: 'vue3', registry: 'FreeTable', generic: true },
      },
      {
        id: 'ast-industry-map',
        tenantId: '*',
        category: 'component',
        name: 'FreeMap',
        module: 'gis',
        industry: 'general',
        tags: ['地图', 'GIS', '2D'],
        payload: { framework: 'vue3', registry: 'FreeMap', engine: 'leaflet', generic: true },
      },
      // ===== 智慧交通（traffic）=====
      {
        id: 'ast-industry-traffic-monitor',
        tenantId: '*',
        category: 'module',
        name: 'traffic-monitor',
        module: 'traffic',
        industry: 'traffic',
        tags: ['交通', '路况', '监测', '信号灯', '车流'],
        payload: {
          title: '智慧交通监测',
          description: '交通运行监测：车流量/路况/拥堵排行/信号灯状态',
          components: [
            { registry: 'FreeStatCard', zone: 'left-top', desc: '车流/拥堵指标卡' },
            { registry: 'FreeBarChart', zone: 'left-bottom', desc: '路段拥堵排行' },
            { registry: 'FreeMap', zone: 'center', desc: '路网地图（铺底）' },
            { registry: 'FreeLineChart', zone: 'right-top', desc: '车流量趋势' },
            { registry: 'FreeTable', zone: 'right-bottom', desc: '实时事件列表' },
          ],
        },
      },
      // ===== 电力能源（energy）=====
      {
        id: 'ast-industry-energy-monitor',
        tenantId: '*',
        category: 'module',
        name: 'energy-monitor',
        module: 'energy',
        industry: 'energy',
        tags: ['电力', '能源', '负荷', '发电', '用电'],
        payload: {
          title: '电力能源监测',
          description: '发用电监测：负荷曲线/发电量/区域用能排行/异常告警',
          components: [
            { registry: 'FreeStatCard', zone: 'left-top', desc: '发电/负荷指标卡' },
            { registry: 'FreeLineChart', zone: 'left-bottom', desc: '负荷趋势曲线' },
            { registry: 'FreeMap', zone: 'center', desc: '电网地理图（铺底）' },
            { registry: 'FreePieChart', zone: 'right-top', desc: '能源结构占比' },
            { registry: 'FreeTable', zone: 'right-bottom', desc: '异常告警列表' },
          ],
        },
      },
      // ===== 智慧水务（water）=====
      {
        id: 'ast-industry-water-monitor',
        tenantId: '*',
        category: 'module',
        name: 'water-monitor',
        module: 'water',
        industry: 'water',
        tags: ['水务', '供水', '水压', '水质', '管网'],
        payload: {
          title: '智慧水务监测',
          description: '供水管网监测：水压/水质/供水量/分区用水排行',
          components: [
            { registry: 'FreeStatCard', zone: 'left-top', desc: '供水量/水质指标卡' },
            { registry: 'FreeBarChart', zone: 'left-bottom', desc: '分区用水排行' },
            { registry: 'FreeMap', zone: 'center', desc: '供水管网地图（铺底）' },
            { registry: 'FreeLineChart', zone: 'right-top', desc: '供水量趋势' },
            { registry: 'FreeTable', zone: 'right-bottom', desc: '水质异常列表' },
          ],
        },
      },
    ];
    ind.forEach((a) => this.store.set(a.id, a));
    this.logger.log(`industry assets seeded: +${ind.length} (general/traffic/energy/water)`);
  }

  /** 预置环境资产：来源 = 真实项目 vite.config.js 的多环境代理 target */
  private seedEnvs(): void {
    const projectId = 'proj-demo-a';
    const source = 'internal-pipeline-project/vite.config.js';
    const envs = [
      {
        id: 'env-demo-a-1',
        projectId,
        tenantId: 'demo-a',
        name: '演示环境',
        description: '演示环境服务器（当前 /yapi 激活环境）',
        targets: [
          { prefix: '/yapi', target: 'http://internal-host:8080', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://internal-host:8080/websocket', ws: true, rewrite: '^/yapi/websocket' },
        ],
        source,
      },
      {
        id: 'env-demo-a-2',
        projectId,
        tenantId: 'demo-a',
        name: '现场测试机',
        description: '现场测试机（当前 /model 激活环境）',
        targets: [
          { prefix: '/yapi', target: 'http://internal-host:8080/yapi', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://internal-host:8080/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'http://internal-host:8080/model/', rewrite: '^/model' },
        ],
        source,
      },
      {
        id: 'env-demo-a-3',
        projectId,
        tenantId: 'demo-a',
        name: '演示管网',
        description: '演示管网',
        targets: [
          { prefix: '/yapi', target: 'http://internal-host:8080', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://internal-host:8080/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'http://internal-host:8080/model/', rewrite: '^/model' },
          { prefix: '/tianditu', target: 'http://internal-host:8080/tianditu/', rewrite: '^/tianditu' },
        ],
        source,
      },
      {
        id: 'env-demo-a-4',
        projectId,
        tenantId: 'demo-a',
        name: '视频专网',
        description: '视频专网',
        targets: [
          { prefix: '/yapi', target: 'https://internal-host:8080/yapi', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'wss://internal-host:8080/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'https://internal-host:8080/model/', rewrite: '^/model' },
          { prefix: '/tianditu', target: 'https://internal-host:8080/tianditu/', rewrite: '^/tianditu' },
        ],
        source,
      },
      {
        id: 'env-demo-a-5',
        projectId,
        tenantId: 'demo-a',
        name: '支撑服务器',
        description: '支撑服务器（当前 /tianditu 激活环境）',
        targets: [
          { prefix: '/yapi/websocket', target: 'wss://internal-host:8080/yapi/websocket', ws: true, rewrite: '^/yapi/websocket' },
          { prefix: '/model', target: 'https://internal-host:8080/model/', rewrite: '^/model' },
          { prefix: '/tianditu', target: 'https://internal-host:8080/tianditu/', rewrite: '^/tianditu' },
        ],
        source,
      },
      {
        id: 'env-demo-a-remote',
        projectId,
        tenantId: 'demo-a',
        name: '远程服务器',
        description: '远程服务器',
        targets: [{ prefix: '/yapi', target: 'http://internal-host:8080', rewrite: '^/yapi' }],
        source,
      },
      {
        id: 'env-demo-a-online',
        projectId,
        tenantId: 'demo-a',
        name: '在线地址',
        description: '在线地址',
        targets: [
          { prefix: '/yapi', target: 'http://internal-host:8080', rewrite: '^/yapi' },
          { prefix: '/yapi/websocket', target: 'ws://internal-host:8080/websocket', ws: true, rewrite: '^/yapi/websocket' },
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
    const projectId = 'proj-demo-a';
    const source = 'internal-pipeline-project/src/utils/auth-sdk.js + src/api/login.js';
    const contract: AuthContract = {
      id: 'auth-demo-unified',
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
        // 演示环境：本地闭环（mock 登录/网关鉴权），不走真实服务
        { name: '演示环境', gatewayOrigin: 'http://localhost:3000', cloudOrigin: '', edgeOrigin: '', controlOrigin: '' },
        { name: '现场测试机', gatewayOrigin: 'http://localhost:3000', cloudOrigin: '', edgeOrigin: '', controlOrigin: '' },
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
    // 网关环境（dev/test/prod）与 proxy 环境（演示环境等）是两套维度：
    // proxy 环境名未命中 gateway 环境时，回退 prod 网关（生产默认），保证闭环可用。
    const authEnv: AuthEnv | undefined =
      contract.envs.find((e) => e.name === envName || e.name.toLowerCase() === envName?.toLowerCase()) ??
      contract.envs.find((e) => e.name === 'prod');
    // 演示环境：登录接口指向本地 mock（同一契约，服务随环境切换）
    const isMock = envName === '演示环境' || envName === '现场测试机';
    const loginBase = isMock ? '/api/mock' : contract.loginBase;
    const mockPath = (p: string) => (isMock ? p.replace(/^\/user\//, '/').replace('GetCaptchaImage', 'captcha') : p);
    return {
      contract,
      loginBase,
      // 登录/信息/验证码走 proxy（loginBase 同源），网关鉴权三接口走 gatewayOrigin
      endpoints: contract.endpoints.map((e) => ({
        name: e.name,
        method: e.method,
        path: mockPath(e.path),
        noToken: e.noToken,
        // 网关类接口按环境拼 gatewayOrigin；登录类走 loginBase（由 vite proxy 转发）
        url: /^\/(api\/auth|auth\/)/.test(e.path) && authEnv ? `${authEnv.gatewayOrigin}${e.path}` : `${loginBase}${mockPath(e.path)}`,
        description: e.description,
      })),
      authEnv: authEnv ? { name: authEnv.name, gatewayOrigin: authEnv.gatewayOrigin, cloudOrigin: authEnv.cloudOrigin, edgeOrigin: authEnv.edgeOrigin, controlOrigin: authEnv.controlOrigin } : undefined,
      token: contract.token,
    };
  }

  /**
   * 模块别名映射：演示模块名 → 本地真实业务模块名。
   * 让 AI 按通用模块名（device-diagnosis / alarm / production / security）检索时，
   * 也能命中本地真实组件资产（bjgd-diagnosis / bjgd-alarm / bjgd-production / bjgd-security）。
   */
  private static readonly MODULE_ALIASES: Record<string, string[]> = {
    'device-diagnosis': ['bjgd-diagnosis'],
    diagnosis: ['bjgd-diagnosis'],
    alarm: ['bjgd-alarm'],
    'alarm-manage': ['bjgd-alarm'],
    production: ['bjgd-production'],
    'run-monitor': ['bjgd-production'],
    security: ['bjgd-security'],
    'video-monitor': ['bjgd-security'],
  };

  /** 行业关键词 → 行业标签（从项目名/页面主题/标题自动推断，沉淀时自动打标） */
  private static readonly INDUSTRY_HINTS: Array<[string, string[]]> = [
    ['traffic', ['traffic', '交通', '道路', '高速', '信号灯']],
    ['energy', ['energy', '电力', '能源', '电网', '光伏', '风能', '变电站']],
    ['water', ['water', '水务', '水利', '供水', '排水', '管网']],
    ['oil-gas', ['oil', 'gas', 'oilgas', '油气', '管道', '天然气', '燃气', '输气', '输油', '场站']],
    ['city', ['city', '智慧城市', '城市', '园区']],
    ['factory', ['factory', '工厂', '制造', '生产']],
  ];

  /** 从项目上下文推断行业标签（沉淀时自动打标；无法识别回退 general 通用工业） */
  static inferIndustry(projectId: string, page?: Record<string, unknown> | null): string {
    const text = [
      projectId,
      page ? String(page.title ?? '') : '',
      page ? String(page.theme ?? '') : '',
      page ? String(page.menuKey ?? '') : '',
    ]
      .join(' ')
      .toLowerCase();
    for (const [tag, hints] of AssetsService.INDUSTRY_HINTS) {
      if (hints.some((h) => text.includes(h.toLowerCase()))) return tag;
    }
    return 'general';
  }

  search(category?: string, keyword?: string, module?: string, tenantId?: string, industry?: string): Asset[] {
    // 模块别名展开：device-diagnosis → [device-diagnosis, bjgd-diagnosis]，两边都能命中
    const modulePool = module ? [...new Set([module, ...(AssetsService.MODULE_ALIASES[module] ?? [])])] : undefined;
    const list = [...this.store.values()].filter((a) => {
      if (category && a.category !== category) return false;
      if (industry && a.industry && a.industry !== industry) return false;
      if (modulePool && !modulePool.includes(a.module ?? '')) return false;
      if (keyword) {
        // 分词匹配：keyword 可按空格/逗号/顿号/斜杠拆成多个 token，任一命中 name/tags/module 即算命中
        const tokens = keyword
          .toLowerCase()
          .split(/[\s,，、/|]+/)
          .filter(Boolean);
        const hay = `${a.name} ${a.tags.join(' ')} ${a.module ?? ''}`.toLowerCase();
        const hit = tokens.some((t) => hay.includes(t));
        if (!hit) return false;
      }
      return true;
    });
    // 排序：租户匹配的本地真实资产优先于全局演示资产（tenantId='*'）
    return list.sort((x, y) => {
      const xLocal = x.tenantId !== '*';
      const yLocal = y.tenantId !== '*';
      if (xLocal !== yLocal) return xLocal ? -1 : 1;
      if (tenantId && x.tenantId === tenantId && y.tenantId !== tenantId) return -1;
      if (tenantId && y.tenantId === tenantId && x.tenantId !== tenantId) return 1;
      return 0;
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

  /**
   * P1 · 行业模板一键沉淀：把一套行业项目骨架（主题/布局/配比/菜单/首页）登记为 template 资产（幂等）。
   * 按 tenantId + category='template' + name（行业模板名）去重合并。
   */
  sinkIndustryTemplate(tpl: Record<string, unknown>, tenantId: string): { asset: Asset; created: boolean } {
    const name = String(tpl.name ?? tpl.key ?? '行业模板');
    const industry = String(tpl.key ?? 'general');
    return this.registerAuto({
      tenantId,
      category: 'template',
      name,
      module: 'industry-template',
      industry,
      tags: [
        `行业:${industry}`,
        String(tpl.theme ?? ''),
        String(tpl.layout ?? ''),
        `配比:${String(tpl.ratio ?? '')}`,
        ...(Array.isArray(tpl.industry) ? (tpl.industry as string[]) : []),
      ].filter(Boolean),
      payload: tpl as Record<string, unknown>,
    });
  }

  /** 列出行业模板资产（可按行业/关键词过滤） */
  listIndustryTemplates(tenantId?: string, industry?: string, keyword?: string): Asset[] {
    return this.search('template', keyword, 'industry-template', tenantId, industry);
  }

  /** P1 · 行业模板完整骨架：返回内置模板全文（含 home.regions），供前端一键创建项目 */
  getIndustryTemplateFull(key?: string): Array<Record<string, unknown>> {
    const { INDUSTRY_TEMPLATES } = require('../agent/templates/industry-templates') as typeof import('../agent/templates/industry-templates');
    if (key) {
      const t = INDUSTRY_TEMPLATES.find((x) => x.key === key);
      return t ? [t as unknown as Record<string, unknown>] : [];
    }
    return INDUSTRY_TEMPLATES as unknown as Array<Record<string, unknown>>;
  }

  /** P1 · 行业模板目录：内置 17 大行业模板 + 已沉淀模板，供工作台/资产检索使用 */
  listIndustryTemplateCatalog(tenantId?: string): Array<Record<string, unknown>> {
    // 内置目录（来自 industry-templates.ts，避免前端复制数据）
    const { INDUSTRY_TEMPLATES } = require('../agent/templates/industry-templates') as typeof import('../agent/templates/industry-templates');
    const builtin = INDUSTRY_TEMPLATES.map((t) => ({
      key: t.key,
      name: t.name,
      industry: t.industry,
      theme: t.theme,
      layout: t.layout,
      ratio: t.ratio,
      description: t.description,
      projectName: t.projectName,
      menu: t.menu,
      builtin: true,
      sinkable: true,
    }));
    // 已沉淀模板（幂等合并：内置 + 用户沉淀的叠加显示，来源标记）
    const sinked = this.listIndustryTemplates(tenantId).map((a) => {
      const p = (a.payload ?? {}) as Record<string, unknown>;
      return {
        key: p.key ?? '',
        name: a.name,
        industry: p.industry ?? [],
        theme: p.theme ?? '',
        layout: p.layout ?? '',
        ratio: p.ratio ?? '',
        description: p.description ?? '',
        projectName: p.projectName ?? '',
        menu: p.menu ?? [],
        builtin: false,
        sinkable: true,
        sinkedAt: p.sinkedAt ?? null,
      };
    });
    const seen = new Set<string>();
    return [...builtin, ...sinked].filter((t) => {
      const k = String(t.key);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  /**
   * P1 · 资产自动沉淀（幂等）：AI 生成新页面后自动回收组件/接口/页面模式。
   * 按 tenantId + category + name 去重：已存在则合并 tags/payload（越用越聪明），否则新增。
   */
  registerAuto(asset: Omit<Asset, 'id'>): { asset: Asset; created: boolean } {
    const key = `${asset.tenantId}|${asset.category}|${asset.name}`;
    for (const existing of this.store.values()) {
      if (existing.tenantId === asset.tenantId && existing.category === asset.category && existing.name === asset.name) {
        const merged = {
          ...existing,
          tags: Array.from(new Set([...(existing.tags ?? []), ...(asset.tags ?? [])])),
          payload: { ...existing.payload, ...asset.payload },
        };
        this.store.set(existing.id, merged);
        return { asset: merged, created: false };
      }
    }
    const id = `ast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const full = { ...asset, id };
    this.store.set(id, full);
    this.logger.log(`asset auto-sinked: ${full.name} (${full.category}) @ ${full.tenantId}`);
    return { asset: full, created: true };
  }

  /** 从生成的页面配置中自动沉淀资产（组件/接口/页面模式），自动打行业标签 */
  sinkPage(page: Record<string, unknown>, tenantId: string, projectId: string): { sinked: number; details: string[] } {
    const details: string[] = [];
    let n = 0;
    const pageId = String(page.id ?? 'page');
    const pageTitle = String(page.title ?? '');
    const menuKey = String(page.menuKey ?? '');
    const module = menuKey || pageTitle || 'general';
    const industry = AssetsService.inferIndustry(projectId, page);
    const regions = Array.isArray(page.regions) ? (page.regions as Array<Record<string, unknown>>) : [];
    const zoneSet = new Set(regions.map((r) => String(r.zone ?? '')).filter(Boolean));
    const zones = zoneSet.size ? Array.from(zoneSet).join(',') : 'screen-main';
    for (const r of regions) {
      const comp = String(r.component ?? '');
      const title = String(r.title ?? '');
      if (!comp) continue;
      // 组件资产（带行业标签）
      this.registerAuto({
        tenantId,
        category: 'component',
        name: comp,
        module,
        industry,
        tags: [pageTitle || module, title, `行业:${industry}`].filter(Boolean),
        payload: { framework: 'vue3', registry: comp, fromProject: projectId },
      });
      n++;
      // 接口资产：rest binding → contract；mqtt binding → contract(topic)
      const binding = r.binding as { type?: string; url?: string; topic?: string; method?: string } | undefined;
      if (binding) {
        if (binding.type === 'rest' && binding.url) {
          const contractName = binding.url.replace(/^\/api\//, '').replace(/[\/{}$]/g, '-').replace(/-+/g, '-').slice(0, 60);
          this.registerAuto({
            tenantId,
            category: 'contract',
            name: contractName || `${comp}-rest`,
            module,
            industry,
            tags: [comp, 'REST', pageTitle, `行业:${industry}`].filter(Boolean),
            payload: { method: String(binding.method ?? 'GET'), path: binding.url, fromProject: projectId },
          });
          n++;
        } else if (binding.type === 'mqtt' && binding.topic) {
          const contractName = `mqtt-${binding.topic.replace(/[\/#+$]/g, '-').replace(/-+/g, '-').slice(0, 60)}`;
          this.registerAuto({
            tenantId,
            category: 'contract',
            name: contractName,
            module,
            industry,
            tags: [comp, 'MQTT', pageTitle, `行业:${industry}`].filter(Boolean),
            payload: { type: 'mqtt', topic: binding.topic, fromProject: projectId },
          });
          n++;
        }
      }
    }
    // 主题资产沉淀：页面 theme（key 或 AI 自由设计内嵌对象）→ theme 资产（带行业标签），越用越聪明
    const theme = page.theme;
    if (theme) {
      if (typeof theme === 'string') {
        this.registerAuto({
          tenantId,
          category: 'theme',
          name: theme,
          module,
          industry,
          tags: ['主题预设', pageTitle || module, `行业:${industry}`].filter(Boolean),
          payload: { kind: 'preset', themeKey: theme, fromProject: projectId },
        });
        n++;
      } else if (typeof theme === 'object' && theme !== null) {
        const t = theme as { id?: string; name?: string; tokens?: Record<string, unknown> };
        const name = t.id || t.name || `${pageTitle || pageId}-theme`;
        const tokenKeys = t.tokens ? Object.keys(t.tokens).slice(0, 12) : [];
        this.registerAuto({
          tenantId,
          category: 'theme',
          name,
          module,
          industry,
          tags: ['自由设计主题', t.name || name, pageTitle || module, `行业:${industry}`].filter(Boolean),
          payload: {
            kind: 'inline',
            themeId: t.id ?? null,
            themeName: t.name ?? null,
            tokenKeys,
            fromProject: projectId,
          },
        });
        n++;
      }
    }
    // 页面模式资产（module/case）：整页结构沉淀，供后续"同类页面"复用（带行业标签）
    this.registerAuto({
      tenantId,
      category: 'case',
      name: `${pageTitle || pageId}（${projectId}）`,
      module,
      industry,
      tags: [pageTitle || pageId, menuKey, `layout:${zones}`, `行业:${industry}`].filter(Boolean),
      payload: { pageId, projectId, menuKey, zones, regionCount: regions.length, fromProject: projectId },
    });
    n++;
    if (n > 0) this.logger.log(`asset sink: ${pageTitle || pageId} +${n} assets (industry=${industry})`);
    return { sinked: n, details };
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
