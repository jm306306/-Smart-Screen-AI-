import { ForbiddenException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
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

  // 授权管理者不能通过改角色、重置密码或停用账号管理超出自身授权范围的对象。
  private checkGrant(user: { role: string; perms: string[] }, id: string | undefined, body: { roleIds?: string[]; perms?: string[] }) {
    if (user.role === 'admin') return;
    const roles = this.admin.roles();
    const target = id && this.admin.users().find(u => u.id === id);
    const ids = new Set([id, ...(target ? target.roleIds : []), ...(Array.isArray(body.roleIds) ? body.roleIds : [])]);
    const allowed = new Set(user.perms);
    const denied = roles.some(r => ids.has(r.id) && (r.code === 'admin' || r.perms.some(p => !allowed.has(p))));
    if (denied || (body.perms !== undefined && (!Array.isArray(body.perms) || body.perms.some(p => !allowed.has(p)))) ||
        (body.roleIds !== undefined && (!Array.isArray(body.roleIds) || body.roleIds.some(id => typeof id !== 'string')))) {
      throw new ForbiddenException('不能管理超出本人权限范围的用户或角色');
    }
  }

  @Post('users')
  createUser(@Req() req: any, @Body() body: { account: string; name: string; org?: string; phone?: string; roleIds: string[]; status?: string; password: string; actor?: string }) {
    body.actor = req.user.account;
    this.checkGrant(req.user, undefined, body);
    return this.admin.createUser(body);
  }

  @Patch('users/:id')
  updateUser(@Req() req: any, @Param('id') id: string, @Body() body: { name?: string; org?: string; phone?: string; roleIds?: string[]; status?: string; actor?: string }) {
    body.actor = req.user.account;
    this.checkGrant(req.user, id, body);
    return this.admin.updateUser(id, body);
  }

  @Delete('users/:id')
  deleteUser(@Req() req: any, @Param('id') id: string, @Query('actor') actor?: string) {
    this.checkGrant(req.user, id, {});
    return this.admin.deleteUser(id, req.user.account);
  }

  @Post('users/:id/reset-password')
  @HttpCode(200)
  resetPassword(@Req() req: any, @Param('id') id: string, @Body() body: { password: string; actor?: string }) {
    this.checkGrant(req.user, id, {});
    return this.admin.resetPassword(id, body.password, req.user.account);
  }

  @Get('permissions')
  permissions() { return this.admin.permissions(); }

  @Get('roles')
  roles() { return this.admin.roles(); }

  @Post('roles')
  createRole(@Req() req: any, @Body() body: { code: string; name: string; perms: string[]; status?: string; actor?: string }) {
    body.actor = req.user.account;
    this.checkGrant(req.user, undefined, body);
    return this.admin.createRole(body);
  }

  @Patch('roles/:id')
  updateRole(@Req() req: any, @Param('id') id: string, @Body() body: { name?: string; perms?: string[]; status?: string; actor?: string }) {
    body.actor = req.user.account;
    this.checkGrant(req.user, id, body);
    return this.admin.updateRole(id, body);
  }

  @Delete('roles/:id')
  deleteRole(@Req() req: any, @Param('id') id: string, @Query('actor') actor?: string) {
    this.checkGrant(req.user, id, {});
    return this.admin.deleteRole(id, req.user.account);
  }

  @Get('dicts')
  dicts(@Query('q') q?: string) { return this.admin.dicts(q); }

  @Post('dicts')
  createDict(@Req() req: any, @Body() body: { dictType: string; label: string; value: string; color?: string; sortNo?: number; actor?: string }) {
    body.actor = req.user.account;
    return this.admin.createDict(body);
  }

  @Patch('dicts/:id')
  updateDict(@Req() req: any, @Param('id') id: string, @Body() body: { label?: string; value?: string; color?: string; sortNo?: number; actor?: string }) {
    body.actor = req.user.account;
    return this.admin.updateDict(id, body);
  }

  @Delete('dicts/:id')
  deleteDict(@Req() req: any, @Param('id') id: string, @Query('actor') actor?: string) {
    return this.admin.deleteDict(id, req.user.account);
  }

  @Get('configs')
  configs() { return this.admin.configs(); }

  @Patch('configs/:key')
  saveConfig(@Req() req: any, @Param('key') key: string, @Body() body: { value: string; actor?: string }) {
    return this.admin.saveConfig(key, body.value, req.user.account);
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
