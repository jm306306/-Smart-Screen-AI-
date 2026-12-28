import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { HrAdminService } from './hr-admin.service';
import { HrPlanService } from './hr-plan.service';
import { HrSnapshotService } from './hr-snapshot.service';
import { HrEmpImportService } from './hr-emp-import.service';
import { HrImportDraftService } from './hr-import-draft.service';

/**
 * 智慧 HR 后台台账接口（/api/admin/hr/*）
 *
 * 与 /api/hr/page/* 的区别：那边是只读聚合（大屏用），这边是增删改查（后台用）。
 * 所有写操作的主体取自会话（AuthGuard 注入 req.user），审计里不信请求体。
 */
@Controller('admin/hr')
export class HrAdminController {
  constructor(
    private readonly hr: HrAdminService,
    private readonly snap: HrSnapshotService,
    private readonly plan: HrPlanService,
    private readonly empImport: HrEmpImportService,
    private readonly drafts: HrImportDraftService,
  ) {}

  @Get('meta')
  meta(@Req() req?: any) {
    return this.hr.meta(req?.user);
  }

  /** 历史快照：区间行 + 期初期末对比 + 部门环比（只读，没有写入口——快照是结果，不是台账） */
  @Get('snapshots')
  snapshots(@Query('days') days?: string, @Query('deptId') deptId?: string, @Req() req?: any) {
    const n = Number(days ?? 30);
    const scoped = req?.user?.dataScope === 'dept' ? String(req.user.deptId ?? '__none__') : '';
    return this.snap.overview(Number.isFinite(n) ? n : 30, scoped || deptId || '');
  }

  /**
   * 运维入口：从某天起重算历史快照。
   * 正常流程由导入/回退/补录自动触发，这个入口只给"数据被线下改过、要对齐"的场景用。
   */
  @Post('snapshots/rebuild')
  rebuildSnapshots(@Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.rebuildSnapshots(body, req);
  }

  /* ---------- 员工 ---------- */

  @Get('employees')
  employees(@Query() q: Record<string, string>, @Req() req?: any) {
    return this.hr.listEmployees(q, req?.user);
  }

  @Get('employees/:id')
  employee(@Param('id') id: string, @Query('revealSalary') revealSalary?: string, @Req() req?: any) {
    return this.hr.employeeDetail(id, revealSalary === '1', req?.user);
  }

  @Post('employees')
  createEmployee(@Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.createEmployee(body, req);
  }

  @Patch('employees/:id')
  updateEmployee(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.updateEmployee(id, body, req);
  }

  @Delete('employees/:id')
  removeEmployee(@Param('id') id: string, @Req() req?: any) {
    return this.hr.removeEmployee(id, req);
  }

  /* ---------- 员工批量导入（试算 → 确认 → 批次 → 回退） ---------- */

  /** 试算：只读，不写库，返回每行动作、差异和错误行 */
  @Post('employees/import/preview')
  @HttpCode(200)
  employeeImportPreview(@Body() body: Record<string, unknown>, @Req() req?: any) {
    const rows = Array.isArray(body.rows) ? (body.rows as Array<Record<string, unknown>>) : [];
    if (!rows.length) throw new BadRequestException('没有可导入的行');
    if (rows.length > 2000) throw new BadRequestException('单次最多 2000 行，请拆分文件后分批导入');
    const mode = body.mode === 'update-only' ? 'update-only' : 'upsert';
    const fields = Array.isArray(body.fields) ? (body.fields as unknown[]).map(String) : null;
    const preview = this.empImport.preview(rows, mode, fields);
    // 试算留痕：客户问"上周试算过什么"要答得上（只记结论，不存行数据）
    const draftId = this.drafts.record({
      kind: 'employee',
      actor: String(req?.user?.name ?? 'system'),
      fileName: String(body.fileName ?? ''),
      mode,
      fields,
      rows,
      summary: preview.summary,
    });
    // draftId 回给前端：导入时带回来，批次就知道"照哪次试算导的"，也用来核验内容没被换过
    return { ...preview, draftId };
  }

  /** 试算留痕：员工 / 编制两个导入入口共用，按最近的时间倒序 */
  @Get('import-drafts')
  importDrafts(@Query('kind') kind?: string, @Query('limit') limit?: string) {
    const n = Number(limit ?? 30);
    return this.drafts.list(kind === 'plan' || kind === 'employee' ? kind : undefined, Number.isFinite(n) ? n : 30);
  }

  @Post('employees/import')
  employeeImport(@Body() body: Record<string, unknown>, @Req() req?: any) {
    const rows = Array.isArray(body.rows) ? (body.rows as Array<Record<string, unknown>>) : [];
    if (!rows.length) throw new BadRequestException('没有可导入的行');
    if (rows.length > 2000) throw new BadRequestException('单次最多 2000 行，请拆分文件后分批导入');
    const actor = String(req?.user?.name ?? 'system');
    const ip = String(req?.ip ?? '');
    return this.empImport.apply(rows, String(body.fileName ?? ''), actor, ip,
      body.mode === 'update-only' ? 'update-only' : 'upsert',
      {
        fields: Array.isArray(body.fields) ? (body.fields as unknown[]).map(String) : null,
        seen: body.seen && typeof body.seen === 'object' ? (body.seen as Record<string, string>) : null,
        force: body.force === true,
        draftId: body.draftId ? String(body.draftId) : undefined,
      });
  }

  @Get('employee-imports')
  employeeImports(@Query('limit') limit?: string) {
    const n = Number(limit ?? 20);
    return { rows: this.empImport.listBatches(Number.isFinite(n) ? n : 20) };
  }

  @Post('employee-imports/:id/revert')
  @HttpCode(200)
  revertEmployeeImport(@Param('id') id: string, @Req() req?: any) {
    return this.empImport.revert(id, String(req?.user?.name ?? 'system'), String(req?.ip ?? ''));
  }

  /** 展开薪资档位：写审计后再给数据，谁看过谁可查 */
  @Post('employees/reveal-salary')
  @HttpCode(200)
  revealSalary(@Req() req?: any) {
    return this.hr.revealSalary(req);
  }

  /* ---------- 组织编制 ---------- */

  @Get('departments')
  departments(@Req() req?: any) {
    return this.hr.listDepartments(req?.user);
  }

  @Post('departments')
  createDepartment(@Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.createDepartment(body, req);
  }

  @Patch('departments/:id')
  updateDepartment(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.updateDepartment(id, body, req);
  }

  @Delete('departments/:id')
  removeDepartment(@Param('id') id: string, @Req() req?: any) {
    return this.hr.removeDepartment(id, req);
  }

  /* ---------- 编制版本（编制变更史） ---------- */

  /** 改动历史：新的在前；可按部门过滤 */
  @Get('plan-versions')
  planVersions(@Query('deptId') deptId?: string) {
    return { rows: this.plan.list(deptId || undefined) };
  }

  /** 补录/调整一条编制版本；生效日 ≤ 今天，落库后同步部门当前编制并重算当日快照 */
  @Post('plan-versions')
  createPlanVersion(@Body() body: Record<string, unknown>, @Req() req?: any) {
    // 历史遗留的直写口：§26 起编制只能"提申请 → 审批 → 生效"，或走批量导入（本身带批次与回退）
    throw new BadRequestException(
      '编制版本不再支持直接写入：请提交编制变更申请（/api/admin/hr/plan-requests），历史数据请走批量导入',
    );
  }

  /**
   * 批量导入历史编制（CSV / Excel 解析在前端做，这里收的是结构化行）。
   * dryRun=true 只试算不写库：客户表里几乎总有几行脏数据，先给他看错误清单再导。
   */
  @Post('plan-versions/import')
  importPlanVersions(@Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.importPlanVersions(body, req);
  }

  /* ---------- 导入批次（回退） ---------- */

  /** 最近的导入批次，带状态与明细，用于"导错了 → 一键退回" */
  @Get('plan-imports')
  planImports(@Query() q: Record<string, string>) {
    return this.hr.listPlanImportBatches(q);
  }

  /**
   * 回退导入：不传 items = 整批退；传 items=[{deptId,effectiveDay}] = 只退勾选的行。
   * 已被后续修改覆盖的行会跳过并在 skipped 里说明原因。
   */
  @Post('plan-imports/:id/revert')
  revertPlanImport(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.revertPlanImportBatch(id, body ?? {}, req);
  }

  /* ---------- 招聘岗位 ---------- */

  @Get('jobs')
  jobs(@Query() q: Record<string, string>, @Req() req?: any) {
    // 部门主管只该看到自己部门的在招岗位
    const scoped = req?.user?.dataScope === 'dept' ? String(req.user.deptId ?? '__none__') : '';
    return this.hr.listJobs(scoped ? { ...q, deptId: scoped } : q);
  }

  @Post('jobs')
  createJob(@Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.createJob(body, req);
  }

  @Patch('jobs/:id')
  updateJob(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.updateJob(id, body, req);
  }

  @Delete('jobs/:id')
  removeJob(@Param('id') id: string, @Req() req?: any) {
    return this.hr.removeJob(id, req);
  }

  /* ---------- 培训项目 ---------- */

  @Get('trainings')
  trainings() {
    return this.hr.listTrainings();
  }

  @Post('trainings')
  createTraining(@Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.createTraining(body, req);
  }

  @Patch('trainings/:id')
  updateTraining(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req?: any) {
    return this.hr.updateTraining(id, body, req);
  }

  @Delete('trainings/:id')
  removeTraining(@Param('id') id: string, @Req() req?: any) {
    return this.hr.removeTraining(id, req);
  }
}
