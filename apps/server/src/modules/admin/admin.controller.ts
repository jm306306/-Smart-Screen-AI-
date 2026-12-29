import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AdminNoticeService } from './admin-notice.service';

/** 管理端统一契约：响应直接给数据体（前端 fetch 后取 json） */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly notice: AdminNoticeService,
  ) {}

  /* ---------------- 站内通知 ---------------- */

  /** 我的消息：顶栏红点就靠这个 unread */
  /** 当前登录账号：新 token 直接带 account，老 token 用 sub 回查 */
  private me(req: any): string {
    return req.user?.account || this.notice.accountById(req.user?.sub ?? '');
  }

  @Get('notices')
  notices(@Query() q: Record<string, string>, @Req() req: any) {
    const account = this.me(req);
    return {
      rows: this.notice.list(account, q.unread === '1', Number(q.limit ?? 20)),
      summary: this.notice.summary(account),
    };
  }

  @Post('notices/:id/read')
  @HttpCode(200)
  readNotice(@Param('id') id: string, @Req() req: any) {
    return this.notice.markRead(this.me(req), id);
  }

  @Post('notices/read-all')
  @HttpCode(200)
  readAllNotices(@Req() req: any) {
    return this.notice.markAllRead(this.me(req));
  }

  @Get('bootstrap')
  bootstrap(@Query('role') role?: string, @Query('product') product?: string, @Req() req?: any) {
    // 菜单与权限必须以会话角色为准：HR 专员登录时不能按 admin 全量下发，否则侧边栏会出现他点不动的页面
    const roleCode = req?.user?.role ?? role ?? 'admin';
    // product=lims：LIMS 产品的独立后台壳只拿 LIMS 菜单；不传则按平台中台出菜单，二者互不混排
    return this.admin.bootstrap(roleCode, req?.user, product === 'lims' ? 'lims' : 'ssai');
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
  users(@Query('q') q?: string) { return this.admin.users(q); }

  @Post('users')
  createUser(@Body() body: { account: string; name: string; org?: string; phone?: string; roleIds: string[]; status?: string; password: string; actor?: string }) {
    return this.admin.createUser(body);
  }

  @Patch('users/:id')
  updateUser(@Param('id') id: string, @Body() body: { name?: string; org?: string; phone?: string; roleIds?: string[]; status?: string; actor?: string }) {
    return this.admin.updateUser(id, body);
  }

  @Delete('users/:id')
  deleteUser(@Param('id') id: string, @Query('actor') actor?: string) {
    return this.admin.deleteUser(id, actor);
  }

  @Post('users/:id/reset-password')
  @HttpCode(200)
  resetPassword(@Param('id') id: string, @Body() body: { password: string; actor?: string }) {
    return this.admin.resetPassword(id, body.password, body.actor);
  }

  @Get('permissions')
  permissions() { return this.admin.permissions(); }

  @Get('roles')
  roles() { return this.admin.roles(); }

  @Post('roles')
  createRole(@Body() body: { code: string; name: string; perms: string[]; status?: string; actor?: string }) {
    return this.admin.createRole(body);
  }

  @Patch('roles/:id')
  updateRole(@Param('id') id: string, @Body() body: { name?: string; perms?: string[]; status?: string; actor?: string }) {
    return this.admin.updateRole(id, body);
  }

  @Delete('roles/:id')
  deleteRole(@Param('id') id: string, @Query('actor') actor?: string) {
    return this.admin.deleteRole(id, actor);
  }

  @Get('dicts')
  dicts(@Query('q') q?: string) { return this.admin.dicts(q); }

  @Post('dicts')
  createDict(@Body() body: { dictType: string; label: string; value: string; color?: string; sortNo?: number; actor?: string }) {
    return this.admin.createDict(body);
  }

  @Patch('dicts/:id')
  updateDict(@Param('id') id: string, @Body() body: { label?: string; value?: string; color?: string; sortNo?: number; actor?: string }) {
    return this.admin.updateDict(id, body);
  }

  @Delete('dicts/:id')
  deleteDict(@Param('id') id: string, @Query('actor') actor?: string) {
    return this.admin.deleteDict(id, actor);
  }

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
