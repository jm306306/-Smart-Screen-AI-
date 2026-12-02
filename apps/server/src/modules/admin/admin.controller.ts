import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AdminService } from './admin.service';

/** 管理端统一契约：响应直接给数据体（前端 fetch 后取 json） */
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('bootstrap')
  bootstrap(@Query('role') role?: string) {
    return this.admin.bootstrap(role || 'admin');
  }

  @Get('alarms')
  alarms(@Query() q: Record<string, string>) {
    return this.admin.alarms(q);
  }

  @Get('alarms/:id')
  alarm(@Param('id') id: string) {
    return this.admin.alarmDetail(id);
  }

  @Post('alarms/:id/action')
  @HttpCode(200)
  action(@Param('id') id: string, @Body() body: { action: string; note?: string; actor?: string; assignee?: string; minutes?: number }) {
    return this.admin.action(id, body);
  }

  @Get('alarm-suppress')
  suppress() { return this.admin.suppressList(); }

  @Get('users')
  users() { return this.admin.users(); }

  @Get('roles')
  roles() { return this.admin.roles(); }

  @Get('dicts')
  dicts() { return this.admin.dicts(); }

  @Get('configs')
  configs() { return this.admin.configs(); }

  @Patch('configs/:key')
  saveConfig(@Param('key') key: string, @Body() body: { value: string; actor?: string }) {
    return this.admin.saveConfig(key, body.value, body.actor);
  }

  @Get('audit')
  audit(@Query() q: Record<string, string>) { return this.admin.auditList(q); }

  @Get('video/cameras')
  cameras() { return this.admin.cameras(); }

  @Patch('video/cameras/:id/streams')
  updateStreams(@Param('id') id: string, @Body() body: { webrtc?: string; hls?: string; flv?: string; mp4?: string; preferred?: string; actor?: string }) {
    return this.admin.updateStreams(id, body);
  }

  @Get('help')
  help() { return this.admin.help(); }

  @Get('domains')
  domains() { return this.admin.bootstrap().domains; }

  @Get('video/domain')
  videoDomain() { return this.admin.videoDomain(); }
}
