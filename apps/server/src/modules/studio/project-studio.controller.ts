import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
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
