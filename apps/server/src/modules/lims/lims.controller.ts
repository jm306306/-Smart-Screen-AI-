import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { LimsInboxService } from './lims-inbox.service';
import { LimsService } from './lims.service';

/**
 * 检测实验室后台（/api/admin/lims）
 *
 * 所有写操作的主体都取自会话（AuthGuard 注入 req.user），前端传什么名字都不作数——
 * 签名是要担责的，不能让调用方自己填"谁签的"。
 */
/** 收原始请求体：超过上限立刻停，别把内存吃满 */
async function readStream(req: any, max: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) throw new BadRequestException('单个附件不能超过 8MB');
    chunks.push(Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

@Controller('admin/lims')
export class LimsController {
  constructor(private readonly lims: LimsService, private readonly inbox: LimsInboxService) {}

  @Get('inbox')
  listInbox(@Req() req: any) {
    return this.inbox.list(this.who(req));
  }

  @Post('inbox/read')
  readInbox(@Req() req: any, @Body() body: {ids?: unknown}) {
    return this.inbox.mark(this.who(req), body?.ids);
  }

  /** 会话 → 业务主体：签名与审计只认这里的 id/account，前端传什么名字都不作数 */
  private who(req: any) {
    const u = req?.user ?? {};
    // perms 一起带下来：派工这类"同一接口、两种数据边界"的查询要靠它区分
    // 是调度（看全所）还是现场（只看自己的单），不能靠前端传什么就看什么
    return { id: u.sub, account: u.account, name: u.name, role: u.role, perms: Array.isArray(u.perms) ? u.perms : [] };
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

  // 样品流转单据：领用出库 / 归还 / 销毁申请与审批（必须放在 samples/:id 之前，否则 docs 会被当成样品 id）
  @Get('samples/docs/board')
  sampleDocBoard(@Req() req: any) {
    return this.lims.sampleDocBoard();
  }
  @Get('samples/docs')
  sampleDocs(@Query() q: Record<string, string | undefined>) {
    return this.lims.listSampleDocs(q);
  }
  @Post('samples/docs/:kind')
  createSampleDoc(@Param('kind') kind: string, @Body() body: any, @Req() req: any) {
    if (kind !== 'outbound' && kind !== 'return' && kind !== 'dispose') throw new BadRequestException('单据类型必须是 outbound / return / dispose');
    return this.lims.createSampleDoc(kind, body, this.who(req));
  }
  @Get('samples/docs/:id')
  sampleDoc(@Param('id') id: string) {
    return this.lims.sampleDocDetail(id);
  }
  @Post('samples/docs/:id/decide')
  decideSampleDoc(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.decideSampleDoc(id, body, this.who(req));
  }
  @Post('samples/docs/:id/withdraw')
  withdrawSampleDoc(@Param('id') id: string, @Req() req: any) {
    return this.lims.withdrawSampleDoc(id, this.who(req));
  }
  @Post('samples/docs/:id/void')
  voidSampleDoc(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.voidSampleDoc(id, body, this.who(req));
  }
  @Get('samples/:id')
  sampleDetail(@Param('id') id: string) {
    return this.lims.sampleDetail(id);
  }

  @Get('sampling/meta')
  samplingMeta() {
    return this.lims.samplingMeta();
  }

  @Get('sampling/plans')
  samplingPlans(@Query() q: Record<string, string | undefined>) {
    return this.lims.listSamplingPlans({ status: q.status, keyword: q.keyword, limit: q.limit });
  }

  @Get('sampling/plans/:id')
  samplingPlanDetail(@Param('id') id: string) {
    return this.lims.samplingPlanDetail(id);
  }

  @Get('sampling/entrusts/:id/samples')
  samplingEntrustSamples(@Param('id') id: string) {
    return this.lims.samplingEntrustSamples(id);
  }

  @Post('sampling/plans')
  createSamplingPlan(@Body() body: any, @Req() req: any) {
    return this.lims.createSamplingPlan(body, this.who(req));
  }

  @Patch('sampling/plans/:id')
  updateSamplingPlanInfo(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateSamplingPlanInfo(id, body, this.who(req));
  }

  @Post('sampling/plans/:id/status')
  updateSamplingPlan(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateSamplingPlan(id, body, this.who(req));
  }

  @Post('samples/:id/retention/:action')
  retain(@Param('id') id:string,@Param('action') action:string,@Body() body:any,@Req() req:any) {
    return this.lims.retainSample(id,{...body,action},this.who(req));
  }

  @Post('samples/:id/status')
  sampleStatus(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateSampleStatus(id, body, this.who(req));
  }

  @Patch('samples/:id')
  updateSample(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateSampleInfo(id, body, this.who(req));
  }

  // ── 移动端（现场采样 / 接样）───────────────────────────────
  // 这几个口只服务手机：聚合首页、扫码解析、采样留痕、接样确认、样品码。
  // 现场网络差，接口做得越少越好：一次拿全，断了本地兜。

  @Get('mobile/home')
  mobileHome(@Req() req: any) {
    return this.lims.mobileHome(req?.user?.perms ?? []);
  }

  /** 移动端待办列表：分页 + 搜索 + 每行可输入单位（录入页用，避免"只给 20 条"的错觉） */
  @Get('mobile/tasks')
  mobileTasks(@Query() q: Record<string, string | undefined>, @Req() req: any) {
    return this.lims.mobileTasks(
      { status: q.status, keyword: q.keyword, limit: q.limit, offset: q.offset },
      req?.user?.perms ?? [],
    );
  }

  @Post('scan')
  scan(@Body() body: any) {
    return this.lims.scan(body?.code);
  }

  @Post('samples/:id/collect')
  collectSample(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.collectSample(id, body, this.who(req));
  }

  @Post('samples/:id/receive')
  receiveSample(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.receiveSample(id, body, this.who(req));
  }

  /** 样品二维码：返回 SVG 字符串，前端直接内联渲染或打印标签 */
  @Get('samples/:id/qr')
  sampleQr(@Param('id') id: string) {
    return this.lims.sampleQrSvg(id);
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

  /** 报价明细：项目 × 单价 × 数量，总额回写委托金额 */
  @Get('entrusts/:id/quote')
  quoteOf(@Param('id') id: string) {
    return this.lims.quoteOf(id);
  }

  @Put('entrusts/:id/quote')
  saveQuote(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.saveQuote(id, body, this.who(req));
  }

  /** 委托商务信息/约定条款更新；检测状态不走这里 */
  @Patch('entrusts/:id')
  updateEntrust(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateEntrust(id, body, this.who(req));
  }

  /** 评审与变更时间线 */
  @Get('entrusts/:id/review')
  entrustReview(@Param('id') id: string) {
    return this.lims.entrustReviewTimeline(id);
  }

  /** 提交评审：待评审 → 评审中 */
  @Post('entrusts/:id/review/submit')
  submitEntrustReview(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.submitEntrustReview(id, body ?? {}, this.who(req));
  }

  /** 评审结论：通过 / 驳回（需密码签名，四眼） */
  @Post('entrusts/:id/review/decide')
  decideEntrustReview(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.decideEntrustReview(id, body ?? {}, this.who(req));
  }

  /** 发起变更申请（评审通过后修改关键字段） */
  @Post('entrusts/:id/changes')
  submitEntrustChange(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.submitEntrustChange(id, body ?? {}, this.who(req));
  }

  /** 变更审批：批准生效 / 驳回 */
  @Post('entrusts/:id/changes/:cid/decide')
  decideEntrustChange(@Param('id') id: string, @Param('cid') cid: string, @Body() body: any, @Req() req: any) {
    return this.lims.decideEntrustChange(id, cid, body ?? {}, this.who(req));
  }

  /** 撤回待审批的变更申请（申请人本人） */
  @Post('entrusts/:id/changes/:cid/withdraw')
  withdrawEntrustChange(@Param('id') id: string, @Param('cid') cid: string, @Req() req: any) {
    return this.lims.withdrawEntrustChange(id, cid, this.who(req));
  }

  /** 签署状态与证据链（含双方签名图、快照摘要、是否被改过） */
  @Get('entrusts/:id/sign')
  entrustSign(@Param('id') id: string) {
    return this.lims.entrustSignState(id);
  }

  /** 发起客户签署：生成签署链接与合同号，等客户在手机上签 */
  @Post('entrusts/:id/sign/send')
  sendEntrustSign(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.sendEntrustSign(id, body ?? {}, this.who(req));
  }

  /** 受理方签署：签名档案 + 登录密码二次校验（与任务签名同一口径） */
  @Post('entrusts/:id/sign/lab')
  labSignEntrust(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.labSignEntrust(id, body ?? {}, this.who(req));
  }

  /** 作废签署：改条款/签错对象时退回，旧链接同时失效 */
  @Post('entrusts/:id/sign/void')
  voidEntrustSign(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.voidEntrustSign(id, body ?? {}, this.who(req));
  }

  @Get('tasks')
  tasks(@Query() q: Record<string, string | undefined>, @Req() req: any) {
    return this.lims.listTasks(
      { taskId:q.taskId, status: q.status, entrustId: q.entrustId, mine: q.mine, keyword: q.keyword, limit: q.limit, offset: q.offset },
      { id: req?.user?.sub },
    );
  }

  /** 试算：只算不存，给录入界面做"判定预览"用 */
  @Post('tasks/:id/calc')
  calc(@Param('id') id: string, @Body() body: any) {
    return this.lims.calcResult(id, body);
  }

  @Get('task-instruments')
  taskInstruments() { return this.lims.taskInstruments(); }

  @Post('tasks/:id/instrument')
  bindInstrument(@Param('id') id:string,@Body() body:any,@Req() req:any) {
    return this.lims.bindInstrument(id,body,this.who(req));
  }

  @Patch('tasks/:id/result')
  enterResult(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.enterResult(id, body, this.who(req));
  }

  /** 检测派工、提交校核/审核/批准并指定下一责任人；批量 ids 或单条 id 均可 */
  /** 根据项目能力、人员权限与资质范围生成检测员候选名单。 */
  @Get('tasks/suggest-assignees')
  suggestTaskAssignees(@Query('itemId') itemId: string) {
    return this.lims.suggestTaskAssignees(itemId);
  }

  @Post('tasks/assign')
  assignTasks(@Body() body: any, @Req() req: any) {
    return this.lims.assignTasks(body, this.who(req));
  }

  @Post('tasks/:id/assign')
  assignTask(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.assignTasks({ ...body, id }, this.who(req));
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

  @Post('reports/:id/delivery')
  deliver(@Param('id') id:string,@Body() body:any,@Req() req:any) {
    return this.lims.issueDelivery(id,body,this.who(req).account);
  }

  @Post('reports/:id/revoke')
  revoke(@Param('id') id:string,@Body() body:any,@Req() req:any) {
    return this.lims.revokeDelivery(id,body,this.who(req).account);
  }

  @Post('reports/:id/print')
  printReport(@Param('id') id:string,@Req() req:any) {
    return this.lims.recordPrint(id,this.who(req).account);
  }

  @Get('reports/:id/pdf')
  async pdf(@Param('id') id:string,@Req() req:any,@Res() res:any) {
    const {file,no}=await this.lims.officialPdf(id,this.who(req).account);
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Disposition','attachment; filename="'+no+'.pdf"');
    res.type('application/pdf').send(file);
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

  @Post('qc/:id/review')
  reviewQc(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.reviewQc(id, body, this.who(req));
  }

  @Post('tasks/:id/retest/:action')
  retest(@Param('id') id:string,@Param('action') action:string,@Body() body:any,@Req() req:any) {
    return this.lims.retest(id,action,body,this.who(req));
  }

  @Post('qc')
  createQc(@Body() body: any, @Req() req: any) {
    return this.lims.createQc(body, this.who(req));
  }

  // ── QC 实物样：与母样关联的质控实物档案，质控记录引用它，报告快照带编号 ──
  @Get('qc/samples')
  qcSamples(@Query() q: Record<string, string | undefined>) {
    return this.lims.listQcSamples({ entrustId: q.entrustId, status: q.status, keyword: q.keyword, limit: Number(q.limit) || undefined });
  }

  @Post('qc/samples')
  createQcSample(@Body() body: any, @Req() req: any) {
    return this.lims.createQcSample(body, this.who(req));
  }

  @Post('qc/samples/:id/void')
  voidQcSample(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.voidQcSample(id, body, this.who(req));
  }

  // ── 标准曲线 ────────────────────────────────────────────────
  // 一条曲线 = 浓度点 + 拟合方式 + 方程 + 有效期；启用后同项目旧曲线自动停用，
  // 质控"标准曲线"可以引用它，反算浓度也走同一把尺子。

  @Get('curves/meta')
  curveMeta(@Req() req: any) {
    return { ...this.lims.curveMeta(this.who(req).perms), account: this.who(req).account };
  }

  @Get('curves')
  curves(@Query() q: Record<string, string | undefined>) {
    return this.lims.listCurves({ itemId: q.itemId, status: q.status, keyword: q.keyword, limit: q.limit });
  }

  @Get('curves/:id')
  curveDetail(@Param('id') id: string) {
    return this.lims.curveDetail(id);
  }

  @Post('curves')
  createCurve(@Body() body: any, @Req() req: any) {
    return this.lims.createCurve(body, this.who(req));
  }

  @Patch('curves/:id')
  updateCurve(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateCurve(id, body, this.who(req));
  }

  @Post('curves/:id/submit')
  submitCurve(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.reviewCurve(id, 'submit', body, this.who(req));
  }

  @Post('curves/:id/reject')
  rejectCurve(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.reviewCurve(id, 'reject', body, this.who(req));
  }

  @Post('curves/:id/activate')
  activateCurve(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.reviewCurve(id, 'activate', body, this.who(req));
  }

  @Post('curves/:id/retire')
  retireCurve(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.retireCurve(id, body, this.who(req));
  }

  @Post('curves/:id/apply')
  applyCurve(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.applyCurve(id, body, this.who(req));
  }

  // ── 原始记录 / 附件 ───────────────────────────────────────────
  // 附件上传后立刻算 sha256 入库，复核时重算对比 —— 这就是"防篡改"最硬的物证

  @Get('attachments')
  attachments(@Query() q: Record<string, string | undefined>) {
    return this.lims.listAttach({ entity: q.entity, entityId: q.entityId });
  }

  // ── 检测环境监控 ────────────────────────────────────────────

  @Get('operations/:kind/:id')
  history(@Param('kind') kind: string, @Param('id') id: string) {
    return this.lims.operationHistory(kind, id);
  }

  @Post('operations/:kind/:id')
  operate(@Param('kind') kind: string, @Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    return this.lims.recordOperation(kind, id, body, this.who(req));
  }

  @Get('env')
  env(@Query('hours') hours?: string) {
    return this.lims.envOverview(Math.min(168, Math.max(1, Number(hours) || 24)));
  }

  @Post('env/readings')
  recordEnv(@Body() body: any, @Req() req: any) {
    return this.lims.recordEnv(body, this.who(req));
  }

  @Patch('env/points/:id')
  updateEnvPoint(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.updateEnvPoint(id, body, this.who(req));
  }

  // ── 现场派工 ────────────────────────────────────────────────

  @Get('field-jobs')
  fieldJobs(@Query() q: Record<string, string | undefined>, @Req() req: any) {
    return this.lims.fieldJobs({ status: q.status, assignee: q.assignee, date: q.date }, this.who(req));
  }

  @Post('field-jobs')
  dispatchFieldJob(@Body() body: any, @Req() req: any) {
    return this.lims.dispatchFieldJob(body, this.who(req));
  }

  @Post('field-jobs/schedule-conflicts')
  scheduleConflicts(@Body() body: any) {
    return this.lims.scheduleConflicts(body);
  }

  @Post('field-jobs/:id/accept')
  acceptFieldJob(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.acceptFieldJob(id, body, this.who(req));
  }

  @Post('field-jobs/:id/reject')
  rejectFieldJob(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.rejectFieldJob(id, body, this.who(req));
  }

  @Post('field-jobs/:id/done')
  finishFieldJob(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.finishFieldJob(id, body, this.who(req));
  }

  @Post('field-jobs/:id/cancel')
  cancelFieldJob(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.cancelFieldJob(id, body, this.who(req));
  }

  // ── 仪器数据导入 ────────────────────────────────────────────
  // 上传走原始流（和附件一致），不经过 base64：仪器文件动辄几 MB，base64 会白涨 33%
  @Post('import/instrument')
  async importInstrument(@Query() q: Record<string, string | undefined>, @Req() req: any) {
    const buf = await readStream(req, 8 * 1024 * 1024);
    return this.lims.previewImport({
      filename: q.filename ? decodeURIComponent(q.filename) : '',
      mime: String(req.headers['content-type'] ?? ''),
      source: q.source ? decodeURIComponent(q.source) : '',
      buf,
    }, this.who(req));
  }

  @Get('imports')
  imports(@Query() q: Record<string, string | undefined>) {
    return this.lims.listImports(q.limit, q.scope);
  }

  // ── 基础资料导入（客户 / 人员资质 / 仪器 / 车辆）────────────
  @Get('import/master/meta')
  masterImportMeta() {
    return this.lims.masterImportMeta();
  }

  @Post('import/master')
  async importMaster(@Query() q: Record<string, string | undefined>, @Req() req: any) {
    const buf = await readStream(req, 8 * 1024 * 1024);
    return this.lims.previewMasterImport({
      kind: q.kind,
      filename: q.filename ? decodeURIComponent(q.filename) : '',
      mime: String(req.headers['content-type'] ?? ''),
      buf,
    }, this.who(req));
  }

  // ── 编号规则（委托单号 / 样品编号 / 报告编号）───────────────
  @Get('numbering')
  codeRules() {
    return this.lims.codeRules();
  }

  @Get('numbering/issued')
  issuedNumbers(@Query('kind') kind: string, @Query('limit') limit?: string) {
    return this.lims.issuedNumbers(kind || 'entrust', Number(limit) || 12);
  }

  @Post('numbering/preview')
  previewCodeRule(@Query('kind') kind: string, @Body() body: any) {
    return this.lims.previewCodeRule(kind, body);
  }

  @Patch('numbering/:kind')
  saveCodeRule(@Param('kind') kind: string, @Body() body: any, @Req() req: any) {
    return this.lims.saveCodeRule(kind, body, this.who(req));
  }

  @Get('imports/:id')
  importDetail(@Param('id') id: string) {
    return this.lims.importDetail(id);
  }

  @Post('imports/:id/apply')
  applyImport(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.applyImport(id, body, this.who(req));
  }

  @Post('imports/:id/discard')
  discardImport(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.discardImport(id, body, this.who(req));
  }

  // ── 标准库版本 ──────────────────────────────────────────────

  @Get('standards')
  standards(@Query() q: Record<string, string | undefined>) {
    return this.lims.listStandards({ keyword: q.keyword, status: q.status });
  }

  @Patch('standards/:id')
  patchStandard(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.patchStandard(id, body, this.who(req));
  }

  @Post('standards/:id/toggle')
  toggleStandard(@Param('id') id: string, @Req() req: any) {
    return this.lims.toggleStandard(id, this.who(req));
  }

  // ── 试剂 / 标准物质 / 耗材：主档、批次、出入库 ──────────────
  // 只认会话主体；入库/领用/隔离都写审计，库存由批次汇总而不是主档上改数字。
  @Get('reagents')
  listReagents(@Query() q: Record<string, string | undefined>) {
    return this.lims.listReagents({ keyword: q.keyword, kind: q.kind, alert: q.alert });
  }

  /** 曲线配标要选真实批次：这里只列还能用（在库、未过期、有量）的批次，按效期升序（先用快到期的）
   *  注意路由不能写成 reagents/batches：Express 里会和 reagents/:id 抢匹配（实测 404 物料不存在），故独立成 reagent-batches。 */
  @Get('reagent-batches')
  usableBatches() {
    return this.lims.usableReagentBatches();
  }

  @Post('reagents/batches/:id/consume')
  consumeReagent(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.consumeReagentBatch(id, body, this.who(req));
  }

  @Patch('reagents/batches/:id')
  patchReagentBatch(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.patchReagentBatch(id, body, this.who(req));
  }

  @Get('reagents/:id')
  reagentDetail(@Param('id') id: string) {
    return this.lims.reagentDetail(id);
  }

  @Post('reagents')
  createReagent(@Body() body: any, @Req() req: any) {
    return this.lims.upsertReagent(null, body, this.who(req));
  }

  @Patch('reagents/:id')
  updateReagent(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.upsertReagent(id, body, this.who(req));
  }

  @Post('reagents/:id/batches')
  addReagentBatch(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.addReagentBatch(id, body, this.who(req));
  }

  @Get('organization')
  organization(@Req() req:any) { return this.lims.organization(this.who(req)); }

  @Post('organization/departments')
  saveDepartment(@Body() body:any,@Req() req:any) { return this.lims.upsertDepartment(null,body,this.who(req)); }

  @Patch('organization/departments/:id')
  updateDepartment(@Param('id') id:string,@Body() body:any,@Req() req:any) { return this.lims.upsertDepartment(id,body,this.who(req)); }

  @Post('organization/positions')
  savePosition(@Body() body:any,@Req() req:any) { return this.lims.upsertPosition(null,body,this.who(req)); }

  @Patch('organization/positions/:id')
  updatePosition(@Param('id') id:string,@Body() body:any,@Req() req:any) { return this.lims.upsertPosition(id,body,this.who(req)); }

  // ── 资源台账：仪器 / 人员资质 / 客户 ────────────────────────
  // 写操作同样只认会话主体，service 内按字段白名单落库并写审计。
  @Get('resources/:kind')
  listResources(@Param('kind') kind: string, @Query('keyword') keyword?: string) {
    return this.lims.listResources(kind, keyword);
  }

  @Post('resources/:kind')
  createResource(@Param('kind') kind: string, @Body() body: any, @Req() req: any) {
    return this.lims.upsertResource(kind, null, body, this.who(req));
  }

  @Patch('resources/:kind/:id')
  updateResource(@Param('kind') kind: string, @Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.lims.upsertResource(kind, id, body, this.who(req));
  }

  /** 原始字节上传：Content-Type 用 application/octet-stream，文件名/挂在谁身上走 query */
  @Post('attachments')
  async uploadAttach(@Query() q: Record<string, string | undefined>, @Req() req: any) {
    const buf = await readStream(req, 8 * 1024 * 1024);
    // 两个上传口（附件 / 仪器文件）历史上一个用 name 一个用 filename，
    // 客户端很容易写错；这里两个都认，少一个"文件名变成 attachment.bin"的坑。
    const raw = String(q.name ?? q.filename ?? '').trim();
    return this.lims.createAttach({
      entity: q.entity, entityId: q.entityId,
      name: raw ? decodeURIComponent(raw) : 'attachment.bin',
      mime: req.headers['content-type'], note: q.note, buf,
    }, this.who(req));
  }

  @Post('attachments/:id/verify')
  verifyAttach(@Param('id') id: string, @Req() req: any) {
    return this.lims.verifyAttach(id, this.who(req));
  }

  /** 直接吐二进制：前端用 `<img src>` / `<a href>` 就能看，不用转 base64 */
  @Get('attachments/:id/raw')
  rawAttach(@Param('id') id: string, @Res() res: any) {
    const f = this.lims.readAttach(id);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(f.buf);
  }
}
