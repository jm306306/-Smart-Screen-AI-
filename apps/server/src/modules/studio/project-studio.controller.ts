import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ProjectStudioService } from './project-studio.service';

@Controller('studio')
export class ProjectStudioController {
  constructor(private readonly studio: ProjectStudioService) {}

  @Get('templates')
  templates() {
    return { items: this.studio.templates() };
  }

  @Get('market-recommendations')
  marketRecommendations(@Query('input') input?: string) {
    return this.studio.marketRecommendations(input || '');
  }

  @Get('projects')
  list(@Query('tenantId') tenantId?: string) {
    return this.studio.list(tenantId || 'local-bjgd');
  }

  @Post('projects')
  create(
    @Body()
    body: {
      name?: string;
      industry?: string;
      template?: string;
      tenantId?: string;
    },
  ) {
    return this.studio.createProject(body);
  }

  @Get('projects/:id')
  get(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.studio.get(id, tenantId || 'local-bjgd');
  }

  /** 新增页面：页数由业务决定（4/6/7/8 页均可），配置中心与项目清单同步 */
  @Post('projects/:id/pages')
  addPage(@Param('id') id: string, @Body() body: { title?: string; copyFromPageId?: string; menuKey?: string; label?: string; tenantId?: string }) {
    return this.studio.addPage(id, body, body.tenantId || 'local-bjgd');
  }

  /** 删除页面：首页与最后一页由服务端拒绝 */
  @Delete('projects/:id/pages/:pageId')
  removePage(@Param('id') id: string, @Param('pageId') pageId: string, @Query('tenantId') tenantId?: string) {
    return this.studio.removePage(id, pageId, tenantId || 'local-bjgd');
  }

  /** 菜单改名 / 排序：一次写回所有页面 */
  @Post('projects/:id/menu')
  saveMenu(@Param('id') id: string, @Body() body: { menu?: Array<{ key: string; label: string }>; tenantId?: string }) {
    return this.studio.saveMenu(id, body.menu ?? [], body.tenantId || 'local-bjgd');
  }

  @Patch('projects/:id/pages/:pageId/modules/:moduleId/binding')
  updateBinding(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('moduleId') moduleId: string,
    @Body()
    body: {
      binding?: unknown;
      tenantId?: string;
      /** 取值策略：接口优先 / 锁死内联 / 跟随模板默认 */
      dataPolicy?: 'auto' | 'source-first' | 'inline-first';
      /** 接口字段非标准时的点号取值路径，如 counters、data.list */
      dataPath?: string;
      /** 展示形态补丁：chartType / axisMin / axisMax / showLegend / labelMin / unit 等（白名单校验） */
      options?: Record<string, unknown>;
    },
  ) {
    return this.studio.updateBinding(
      id,
      pageId,
      moduleId,
      body.binding,
      body.tenantId || 'local-bjgd',
      { dataPolicy: body.dataPolicy, dataPath: body.dataPath, options: body.options },
    );
  }

  /** 项目级帮助中心：页面说明 / 接口接入 / 后台操作 / AI 建项流程 */
  @Get('projects/:id/help')
  help(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.studio.help(id, tenantId || 'local-bjgd');
  }

  /** 项目后台：按页面读取业务数据集合 */
  @Get('projects/:id/collections')
  collections(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.studio.collections(id, tenantId || 'local-bjgd');
  }

  @Post('projects/:id/collections/:pageId/:moduleId/records')
  createRecord(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('moduleId') moduleId: string,
    @Body() body: { record?: unknown; tenantId?: string },
  ) {
    return this.studio.createRecord(id, pageId, moduleId, body?.record, body?.tenantId || 'local-bjgd');
  }

  @Patch('projects/:id/collections/:pageId/:moduleId/records/:recordId')
  updateRecord(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('moduleId') moduleId: string,
    @Param('recordId') recordId: string,
    @Body() body: { record?: unknown; tenantId?: string },
  ) {
    return this.studio.updateRecord(id, pageId, moduleId, recordId, body?.record, body?.tenantId || 'local-bjgd');
  }

  @Delete('projects/:id/collections/:pageId/:moduleId/records/:recordId')
  deleteRecord(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('moduleId') moduleId: string,
    @Param('recordId') recordId: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.studio.deleteRecord(id, pageId, moduleId, recordId, tenantId || 'local-bjgd');
  }

  @Post('projects/:id/publish')
  publish(@Param('id') id: string, @Body() body: { tenantId?: string }) {
    return this.studio.publish(id, body?.tenantId || 'local-bjgd');
  }

  /** 项目数据接口：给前台页面绑定，也供后台"数据预览"用；source=seed 可强制读演示数据 */
  @Get('projects/:id/data/:pageId/:dataset')
  async data(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('dataset') dataset: string,
    @Query('source') source: string | undefined,
    @Res() res: { setHeader(name: string, value: string): void; json(value: unknown): void },
  ) {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await this.studio.data(id, pageId, dataset, { seedOnly: source === 'seed' }));
  }

  /** 现场接入：把项目全部模块批量绑到现场网关（REST 基地址 / MQTT Topic 前缀） */
  @Post('projects/:id/field-bindings')
  applyFieldBindings(
    @Param('id') id: string,
    @Body() body: { baseUrl?: string; type?: 'rest' | 'mqtt'; topicPrefix?: string; token?: string; tenantId?: string },
  ) {
    return this.studio.applyFieldBindings(id, body ?? {});
  }

  /** 现场接入状态：逐模块返回是否连通、最近取数时间、错误原因 */
  @Get('projects/:id/data-sources/status')
  dataSourceStatus(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.studio.dataSourceStatus(id, tenantId || 'local-bjgd');
  }

  /** 单模块联调：立即请求现场接口 */
  @Post('projects/:id/pages/:pageId/modules/:moduleId/test')
  testBinding(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('moduleId') moduleId: string,
    @Body() body: { tenantId?: string },
  ) {
    return this.studio.testBinding(id, pageId, moduleId, body?.tenantId || 'local-bjgd');
  }

  /** MQTT 桥接 / 现场网关推送最近值 */
  @Post('projects/:id/ingest/:pageId/:dataset')
  ingest(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('dataset') dataset: string,
    @Body() body: { data?: unknown; tenantId?: string },
  ) {
    return this.studio.ingest(id, pageId, dataset, body?.data, body?.tenantId || 'local-bjgd');
  }
}
