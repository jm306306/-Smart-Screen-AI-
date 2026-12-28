import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { LimsService } from './lims.service';

/**
 * 检测实验室后台（/api/admin/lims）
 *
 * 所有写操作的主体都取自会话（AuthGuard 注入 req.user），前端传什么名字都不作数——
 * 签名是要担责的，不能让调用方自己填"谁签的"。
 */
@Controller('admin/lims')
export class LimsController {
  constructor(private readonly lims: LimsService) {}

  /** 会话 → 业务主体：签名与审计只认这里的 id/account，前端传什么名字都不作数 */
  private who(req: any) {
    const u = req?.user ?? {};
    return { id: u.sub, account: u.account, name: u.name };
  }

  @Get('meta')
  meta() {
    return this.lims.meta();
  }

  @Get('dashboard')
  dashboard() {
    return this.lims.dashboard();
  }

  @Get('deployment')
  deployment() {
    return this.lims.deploymentStatus();
  }

  @Get('board')
  board() { return this.lims.board(); }

  @Get('samples')
  samples(@Query() q: Record<string, string | undefined>) {
    return this.lims.listSamples({ status: q.status, keyword: q.keyword, limit: q.limit });
  }

  @Post('samples/:id/status')
  sampleStatus(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateSampleStatus(id, body, this.who(req));
  }

  @Get('entrusts')
  entrusts(@Query() q: Record<string, string | undefined>) {
    return this.lims.listEntrusts({ status: q.status, keyword: q.keyword, limit: q.limit });
  }

  @Post('entrusts')
  createEntrust(@Body() body: any, @Req() req: any) {
    return this.lims.createEntrust(body, this.who(req));
  }

  @Get('entrusts/:id')
  entrustDetail(@Param('id') id: string) {
    return this.lims.entrustDetail(id);
  }

  @Get('tasks')
  tasks(@Query() q: Record<string, string | undefined>, @Req() req: any) {
    return this.lims.listTasks(
      { status: q.status, entrustId: q.entrustId, mine: q.mine, keyword: q.keyword, limit: q.limit },
      { id: req?.user?.sub },
    );
  }

  @Patch('tasks/:id/result')
  enterResult(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.enterResult(id, body, this.who(req));
  }

  @Post('tasks/:id/sign')
  sign(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const u = req?.user ?? {};
    return this.lims.sign(id, body, {
      id: u.sub, account: u.account, name: u.name,
      // admin 角色在会话里带全部权限，这里用 '*' 标记，服务端不必再查角色表
      perms: u.role === 'admin' ? ['*'] : u.perms,
    });
  }

  @Get('signs')
  signs(@Query('targetId') targetId: string, @Query('targetType') targetType?: string) {
    return this.lims.signs(String(targetId ?? ''), targetType === 'report' ? 'report' : 'task');
  }

  @Get('reports')
  reports(@Query() q: Record<string, string | undefined>) {
    return this.lims.listReports({ status: q.status, keyword: q.keyword, limit: q.limit });
  }

  @Post('reports')
  createReport(@Body() body: any, @Req() req: any) {
    return this.lims.createReport(body, this.who(req));
  }

  @Get('reports/:id')
  reportDetail(@Param('id') id: string) {
    return this.lims.reportDetail(id);
  }

  @Post('reports/:id/sign')
  signReport(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const u = req?.user ?? {};
    return this.lims.signReport(id, body, {
      id: u.sub, account: u.account, name: u.name,
      perms: u.role === 'admin' ? ['*'] : u.perms,
    });
  }

  @Post('reports/:id/void')
  voidReport(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const u = req?.user ?? {};
    return this.lims.voidReport(id, body, {
      id: u.sub, account: u.account, name: u.name,
      perms: u.role === 'admin' ? ['*'] : u.perms,
    });
  }

  @Get('audit')
  audit(@Query() q: Record<string, string | undefined>) {
    return this.lims.listAudit({ entityId: q.entityId, action: q.action, limit: q.limit });
  }

  @Post('audit/verify')
  verifyAudit() {
    return this.lims.verifyAudit();
  }

  // ── 我的签名档案 ──────────────────────────────────────────────
  // 只有本人能读写自己的签名图；管理员也不行（签名是要担责的，不能代画）

  @Get('signature')
  mySignature(@Req() req: any) {
    const u = req?.user ?? {};
    return this.lims.mySignature(String(u.account ?? ''));
  }

  @Put('signature')
  saveSignature(@Body() body: any, @Req() req: any) {
    const u = req?.user ?? {};
    return this.lims.saveSignature(body, { account: u.account, name: u.name });
  }

  @Delete('signature')
  clearSignature(@Req() req: any) {
    const u = req?.user ?? {};
    return this.lims.clearSignature({ account: u.account, name: u.name });
  }

  // ── 质控 ──────────────────────────────────────────────────────

  @Get('qc')
  qc(@Query() q: Record<string, string | undefined>) {
    return this.lims.listQc({ taskId: q.taskId, entrustId: q.entrustId, verdict: q.verdict, limit: q.limit });
  }

  @Get('qc/summary')
  qcSummary(@Query() q: Record<string, string | undefined>) {
    return this.lims.qcSummary(q.entrustId);
  }

  @Post('qc')
  createQc(@Body() body: any, @Req() req: any) {
    return this.lims.createQc(body, this.who(req));
  }
}
