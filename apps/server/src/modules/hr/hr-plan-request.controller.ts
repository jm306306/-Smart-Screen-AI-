import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req } from '@nestjs/common';
import { HrPlanRequestService, PlanRequestKind } from './hr-plan-request.service';

/**
 * 编制变更审批（/api/admin/hr/plan-requests）
 *
 * 分工很清楚：
 *  - 提交：业务侧（HR 专员、客户经理）提"我要把某部门某天的编制改成多少"，或"把某个导入批次退掉"；
 *  - 审批：管理侧（HR 负责人）看明细、看原因，决定通过还是驳回；
 *  - 生效：只有 approve 会真正写版本表并重算快照。
 *
 * 主体一律取会话（req.user），不接受请求体里的操作人——否则审计里那句"某人改过"就不可信了。
 */
@Controller('admin/hr/plan-requests')
export class HrPlanRequestController {
  constructor(private readonly svc: HrPlanRequestService) {}

  private actorOf(req?: any): string {
    return req?.user?.name ?? req?.user?.sub ?? req?.user?.account ?? 'unknown';
  }

  /** 权限项来自会话：admin 角色天然全量，HR 专员只拿到 hr:plan:submit */
  private can(req: any, perm: string): boolean {
    const perms: string[] = Array.isArray(req?.user?.perms) ? req.user.perms : [];
    return req?.user?.role === 'admin' || perms.includes(perm);
  }

  private need(req: any, perm: string): void {
    if (!this.can(req, perm)) {
      throw new ForbiddenException({ code: 403, message: `没有权限：${perm}` });
    }
  }

  /** 两级审批的入口权限：具体是哪一级由 service 按单据当前环节再判一次 */
  private needAny(req: any, perms: string[]): void {
    if (!perms.some((p) => this.can(req, p))) {
      throw new ForbiddenException({ code: 403, message: `没有权限：${perms.join(' 或 ')}` });
    }
  }

  /** 待审数量角标 + 我提过的单量 */
  @Get('summary')
  summary(@Req() req?: any) {
    return this.svc.summary(this.actorOf(req));
  }

  /** 单据列表：可按状态过滤（pending/approved/rejected/cancelled） */
  @Get()
  list(@Query() q: Record<string, string>, @Req() req?: any) {
    const operator = this.actorOf(req);
    const rows = this.svc.list(q.status, Number(q.limit ?? 30)).map((r) => {
      // 审批权是按"当前这一步"判的：一级要 hr:plan:approve，二级要 hr:plan:approve:final。
      // 三个条件缺一不可：待审、不是自己提的、并且真的有这一级的权限。
      const canStep = r.currentStep ? this.can(req, r.currentStep.perm) : false;
      return {
        ...r,
        canApprove: canStep,
        canReview: r.status === 'pending' && r.submitBy !== operator && canStep,
        isMine: r.submitBy === operator,
      };
    });
    return { rows, summary: this.svc.summary(operator) };
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    const row = this.svc.get(id);
    return row ?? { id, notFound: true };
  }

  /**
   * 提交变更申请。
   *  - kind=adjust：items=[{deptId, effectiveDay, plan, note}]
   *  - kind=revert：batchId + 可选 picks=[{deptId, effectiveDay}]
   */
  @Post()
  submit(@Body() body: Record<string, unknown>, @Req() req?: any) {
    this.need(req, 'hr:plan:submit');
    const kind = String(body.kind ?? '') as PlanRequestKind;
    return this.svc.submit({
      kind,
      reason: String(body.reason ?? ''),
      title: body.title === undefined ? undefined : String(body.title),
      operator: this.actorOf(req),
      items: Array.isArray(body.items) ? (body.items as any[]) : undefined,
      batchId: body.batchId === undefined ? undefined : String(body.batchId),
      picks: Array.isArray(body.picks) ? (body.picks as any[]) : null,
      scope: {
        dataScope: req?.user?.dataScope,
        deptId: req?.user?.deptId,
        deptName: req?.user?.deptName,
      },
    });
  }

  /** 通过并生效：写版本 / 执行回退，然后按最早生效日重算快照 */
  @Post(':id/approve')
  approve(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req?: any) {
    this.needAny(req, ['hr:plan:approve', 'hr:plan:approve:final']);
    return this.svc.approve(
      id, this.actorOf(req),
      body.note === undefined ? '' : String(body.note),
      body.force === true,
      { role: req?.user?.role, perms: req?.user?.perms },
    );
  }

  /** 驳回：必须写原因 */
  @Post(':id/reject')
  reject(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req?: any) {
    this.needAny(req, ['hr:plan:approve', 'hr:plan:approve:final']);
    return this.svc.reject(id, this.actorOf(req), String(body.note ?? ''), {
      role: req?.user?.role, perms: req?.user?.perms,
    });
  }

  /** 撤销：只能撤自己的、且仍在待审的单 */
  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Req() req?: any) {
    return this.svc.cancel(id, this.actorOf(req));
  }
}
