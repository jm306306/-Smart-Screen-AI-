import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ProjectStudioService } from './project-studio.service';

@Controller('studio')
export class ProjectStudioController {
  constructor(private readonly studio: ProjectStudioService) {}

  @Get('templates')
  templates() {
    return { items: this.studio.templates() };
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

  @Patch('projects/:id/pages/:pageId/modules/:moduleId/binding')
  updateBinding(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('moduleId') moduleId: string,
    @Body() body: { binding?: unknown; tenantId?: string },
  ) {
    return this.studio.updateBinding(id, pageId, moduleId, body.binding, body.tenantId || 'local-bjgd');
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

  /** 项目数据接口：给前台页面绑定，也供后台"数据预览"用 */
  @Get('projects/:id/data/:pageId/:dataset')
  data(
    @Param('id') id: string,
    @Param('pageId') pageId: string,
    @Param('dataset') dataset: string,
    @Res() res: { setHeader(name: string, value: string): void; json(value: unknown): void },
  ) {
    res.setHeader('Cache-Control', 'no-store');
    res.json(this.studio.data(id, pageId, dataset));
  }
}
