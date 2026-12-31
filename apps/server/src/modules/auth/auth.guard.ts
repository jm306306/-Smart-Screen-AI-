import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService, Role } from './auth.service';

/** 无需会话即可访问：登录类接口 + mock 数据 + 健康检查 */
const PUBLIC_PREFIXES = [
  '/api/auth/login',
  '/api/auth/inner',
  '/api/auth/doctor',
  '/api/auth/patient',
  '/api/auth/logout',
  '/api/auth/health',
  '/api/mock/',
  '/api/health',
  '/api/public/lims/',
];

/** 只允许管理端：后台的全域写读都在这里（含用户、角色、字典、配置、审计） */
const ADMIN_PREFIXES = ['/api/admin/', '/api/agent/', '/api/v1/device-keys'];

/** 读放开、写要管理端：页面配置、项目管理、数据平台、资源、安防 */
const ADMIN_WRITE_PREFIXES = ['/api/configs/', '/api/studio/', '/api/projects/', '/api/data-platform/', '/api/assets/', '/api/security/', '/api/basemap/', '/api/v1/'];

/** 方法 + 路径 → 所需权限项；admin 角色不查表 */
const PERM_RULES: Array<[string, RegExp, string]> = [
  ['POST', /^\/api\/admin\/hr\/employees$/, 'hr:employee:create'],
  ['PATCH', /^\/api\/admin\/hr\/employees\/[^/]+$/, 'hr:employee:update'],
  ['DELETE', /^\/api\/admin\/hr\/employees\/[^/]+$/, 'hr:employee:delete'],
  ['POST', /^\/api\/admin\/hr\/employees\/reveal-salary$/, 'hr:employee:salary'],
  ['POST', /^\/api\/admin\/hr\/employees\/import$/, 'hr:employee:create'],
  ['POST', /^\/api\/admin\/hr\/employees\/import\/preview$/, 'hr:employee:create'],
  ['GET', /^\/api\/admin\/hr\/employee-imports$/, 'hr:employee'],
  // 试算留痕：员工侧按台账读权限，编制侧按编制历史读权限；两个入口共用一张表
  ['GET', /^\/api\/admin\/hr\/import-drafts$/, 'hr:employee'],
  ['POST', /^\/api\/admin\/hr\/employee-imports\/[^/]+\/revert$/, 'hr:employee:delete'],
  ['POST', /^\/api\/admin\/hr\/departments$/, 'hr:department:create'],
  ['PATCH', /^\/api\/admin\/hr\/departments\/[^/]+$/, 'hr:department:update'],
  ['DELETE', /^\/api\/admin\/hr\/departments\/[^/]+$/, 'hr:department:delete'],
  ['POST', /^\/api\/admin\/hr\/plan-versions\/import$/, 'hr:plan:import'],
  ['POST', /^\/api\/admin\/hr\/plan-imports\/[^/]+\/revert$/, 'hr:plan:import'],
  ['POST', /^\/api\/admin\/hr\/snapshots\/rebuild$/, 'hr:snapshot:rebuild'],
  // 检测实验室：读按域，写按动作；签名的步骤权限在 service 里按 step 再判一次
  ['GET', /^\/api\/admin\/lims\/inbox$/, 'lims:entrust'],
  ['POST', /^\/api\/admin\/lims\/inbox\/read$/, 'lims:entrust'],
  ['GET', /^\/api\/admin\/lims\/(dashboard|deployment|samples|board)$/, 'lims:entrust'],
  // 样品流转单据：读跟样品同一权限；出库/归还/销毁申请是样品管理员动作，销毁审批是主管动作
  ['GET', /^\/api\/admin\/lims\/samples\/docs(\/board|\/[^/]+)?$/, 'lims:entrust'],
  ['POST', /^\/api\/admin\/lims\/samples\/docs\/(outbound|return|dispose|[^/]+\/withdraw|[^/]+\/void)$/, 'lims:sample:move'],
  ['POST', /^\/api\/admin\/lims\/samples\/docs\/[^/]+\/decide$/, 'lims:sample:dispose:decide'],
  ['GET', /^\/api\/admin\/lims\/samples\/[^/]+$/, 'lims:entrust'],
  ['PATCH', /^\/api\/admin\/lims\/samples\/[^/]+$/, 'lims:sample:move'],
  ['POST', /^\/api\/admin\/lims\/samples\/[^/]+\/retention\/(request|extend)$/, 'lims:sample:move'],
  ['POST', /^\/api\/admin\/lims\/samples\/[^/]+\/retention\/(approve|reject)$/, 'lims:sample:dispose:decide'],
  ['POST', /^\/api\/admin\/lims\/samples\/[^/]+\/status$/, 'lims:sample:move'],
  ['GET', /^\/api\/admin\/lims\/sampling\/(meta|plans)$/, 'lims:sampling'],
  ['GET', /^\/api\/admin\/lims\/sampling\/plans\/[^/]+$/, 'lims:sampling'],
  ['GET', /^\/api\/admin\/lims\/sampling\/entrusts\/[^/]+\/samples$/, 'lims:sampling'],
  ['PATCH', /^\/api\/admin\/lims\/sampling\/plans\/[^/]+$/, 'lims:sampling:create'],
  ['POST', /^\/api\/admin\/lims\/sampling\/plans$/, 'lims:sampling:create'],
  ['POST', /^\/api\/admin\/lims\/sampling\/plans\/[^/]+\/status$/, 'lims:sampling:submit|lims:sampling:check'],
  // 移动端：接样/采样是样品流转动作，扫码和聚合首页属于实验室域日常读
  ['GET', /^\/api\/admin\/lims\/mobile\/home$/, 'lims:task'],
  // 移动端待办列表：路由层只要求"实验室域账号"，具体哪一步的列表在 service 里按 status 判 step 权限
  ['GET', /^\/api\/admin\/lims\/mobile\/tasks$/, 'lims:task'],
  ['POST', /^\/api\/admin\/lims\/scan$/, 'lims:task'],
  ['POST', /^\/api\/admin\/lims\/samples\/[^/]+\/(collect|receive)$/, 'lims:sample:move'],
  ['GET', /^\/api\/admin\/lims\/samples\/[^/]+\/qr$/, 'lims:task'],
  ['GET', /^\/api\/admin\/lims\/meta$/, 'lims:task'],
  ['GET', /^\/api\/admin\/lims\/entrusts(\/[^/]+)?$/, 'lims:entrust'],
  ['POST', /^\/api\/admin\/lims\/entrusts$/, 'lims:entrust:create'],
  ['PATCH', /^\/api\/admin\/lims\/entrusts\/[^/]+$/, 'lims:entrust:update'],
  ['GET', /^\/api\/admin\/lims\/entrusts\/[^/]+\/sign$/, 'lims:entrust'],
  // 评审时间线跟委托单同一读权限；能看委托的人要能看到"卡在评审哪一步"
  ['GET', /^\/api\/admin\/lims\/entrusts\/[^/]+\/review$/, 'lims:entrust'],
  // 签署是独立动作：能看委托单 ≠ 能代表实验室签合同。发起/签署/作废都收口到 lims:entrust:sign
  ['POST', /^\/api\/admin\/lims\/entrusts\/[^/]+\/sign\/(send|lab|void)$/, 'lims:entrust:sign'],
  // 评审与变更：提交/申请是业务员动作，结论/审批是主管动作，分开授权
  ['POST', /^\/api\/admin\/lims\/entrusts\/[^/]+\/(review\/submit|changes(\/[^/]+\/withdraw)?)$/, 'lims:entrust:review'],
  ['POST', /^\/api\/admin\/lims\/entrusts\/[^/]+\/(review\/decide|changes\/[^/]+\/decide)$/, 'lims:entrust:review:decide'],
  ['GET', /^\/api\/admin\/lims\/tasks$/, 'lims:task'],
  ['POST', /^\/api\/admin\/lims\/tasks\/[^/]+\/instrument$/, 'lims:task:enter'],
  ['GET', /^\/api\/admin\/lims\/task-instruments$/, 'lims:task:enter'],
  ['PATCH', /^\/api\/admin\/lims\/tasks\/[^/]+\/result$/, 'lims:task:enter'],
  ['POST', /^\/api\/admin\/lims\/tasks\/[^/]+\/calc$/, 'lims:task:enter'],
  ['POST', /^\/api\/admin\/lims\/tasks\/[^/]+\/retest\/(request|approve|reject|measure|confirm)$/, 'lims:task'],
  ['POST', /^\/api\/admin\/lims\/tasks\/assign$/, 'lims:task:assign|lims:task:enter|lims:task:cross|lims:task:review'],
  ['POST', /^\/api\/admin\/lims\/tasks\/[^/]+\/assign$/, 'lims:task:assign|lims:task:enter|lims:task:cross|lims:task:review'],
  ['POST', /^\/api\/admin\/lims\/tasks\/[^/]+\/sign$/, 'lims:task'],
  ['GET', /^\/api\/admin\/lims\/signs$/, 'lims:audit'],
  ['GET', /^\/api\/admin\/lims\/reports(\/[^/]+)?$/, 'lims:report'],
  ['POST', /^\/api\/admin\/lims\/reports$/, 'lims:report:create'],
  ['POST', /^\/api\/admin\/lims\/reports\/[^/]+\/(delivery|revoke)$/, 'lims:report:create'],
  ['GET', /^\/api\/admin\/lims\/reports\/[^/]+\/pdf$/, 'lims:report'],
  ['POST', /^\/api\/admin\/lims\/reports\/[^/]+\/print$/, 'lims:report'],
  ['POST', /^\/api\/admin\/lims\/reports\/[^/]+\/sign$/, 'lims:report'],
  ['POST', /^\/api\/admin\/lims\/reports\/[^/]+\/void$/, 'lims:report:void'],
  // 我的签名档案：只有本人读写，但仍然要求是实验室域账号（lims:task 是 lab 三个账号的基础权限）
  ['GET', /^\/api\/admin\/lims\/signature$/, 'lims:task'],
  ['PUT', /^\/api\/admin\/lims\/signature$/, 'lims:task'],
  ['DELETE', /^\/api\/admin\/lims\/signature$/, 'lims:task'],
  // 质控：录质控的人就是做检测的人，所以跟录入同一个权限口径；报告页只读汇总
  ['GET', /^\/api\/admin\/lims\/qc(\/summary)?$/, 'lims:task'],
  ['POST', /^\/api\/admin\/lims\/qc\/[^/]+\/review$/, 'lims:task:review'],
  ['POST', /^\/api\/admin\/lims\/qc$/, 'lims:task:enter'],
  // 标准曲线：看曲线跟质量域（lims:env），新建/改点/启停是受控动作，收口到质量负责人 lims:env:config
  ['GET', /^\/api\/admin\/lims\/curves(\/meta|\/[^/]+)?$/, 'lims:curve'],
  ['POST', /^\/api\/admin\/lims\/curves$/, 'lims:curve:manage'],
  ['PATCH', /^\/api\/admin\/lims\/curves\/[^/]+$/, 'lims:curve:manage'],
  ['POST', /^\/api\/admin\/lims\/curves\/[^/]+\/(submit|reject|activate|retire)$/, 'lims:curve:manage'],
  // 反算浓度是检测员的日常动作，跟录结果同一口径
  ['POST', /^\/api\/admin\/lims\/curves\/[^/]+\/apply$/, 'lims:curve'],
  // 原始记录 / 附件：挂在检测任务上（读取跟随 lims:task，上传跟随录入权限）
  ['GET', /^\/api\/admin\/lims\/attachments(\/[^/]+\/raw)?$/, 'lims:task'],
  ['POST', /^\/api\/admin\/lims\/attachments$/, 'lims:task:enter'],
  ['POST', /^\/api\/admin\/lims\/attachments\/[^/]+\/verify$/, 'lims:task'],
  ['GET', /^\/api\/admin\/lims\/operations\/(equipment|returns)\/[^/]+$/, 'lims:resource'],
  ['POST', /^\/api\/admin\/lims\/operations\/(equipment|returns)\/[^/]+$/, 'lims:resource:update'],
  ['GET', /^\/api\/admin\/lims\/operations\/alarms\/[^/]+$/, 'lims:env'],
  ['POST', /^\/api\/admin\/lims\/operations\/alarms\/[^/]+$/, 'lims:env'],
  ['GET', /^\/api\/admin\/lims\/reagent-batches$/, 'lims:curve|lims:resource'],
  ['GET', /^\/api\/admin\/lims\/env$/, 'lims:env'],
  ['POST', /^\/api\/admin\/lims\/env\/readings$/, 'lims:env'],
  ['PATCH', /^\/api\/admin\/lims\/env\/points\/[^/]+$/, 'lims:env:config'],
  ['GET', /^\/api\/admin\/lims\/standards$/, 'lims:standard'],
  ['PATCH', /^\/api\/admin\/lims\/standards\/[^/]+$/, 'lims:standard'],
  ['POST', /^\/api\/admin\/lims\/standards\/[^/]+\/toggle$/, 'lims:standard'],
  // 试剂 / 标准物质 / 耗材：看账本用 resource，入库/领用/隔离会动物料和库存，单独收口到 resource:update
  ['GET', /^\/api\/admin\/lims\/reagents/, 'lims:resource'],
  ['POST', /^\/api\/admin\/lims\/reagents/, 'lims:resource:update'],
  ['PATCH', /^\/api\/admin\/lims\/reagents/, 'lims:resource:update'],
  // 资源台账查看与维护分开授权。
  ['GET', /^\/api\/admin\/lims\/resources\/[^/]+$/, 'lims:resource'],
  ['POST', /^\/api\/admin\/lims\/resources\/[^/]+$/, 'lims:resource:update'],
  ['PATCH', /^\/api\/admin\/lims\/resources\/[^/]+\/[^/]+$/, 'lims:resource:update'],
  // 现场派工：调度派单要 lims:job；接单/拒单/报完成只看自己的单（数据边界在 service 里按 assignee 收口）
  ['GET', /^\/api\/admin\/lims\/field-jobs$/, 'lims:job|lims:job:accept'],
  ['POST', /^\/api\/admin\/lims\/field-jobs$/, 'lims:job'],
  ['POST', /^\/api\/admin\/lims\/field-jobs\/schedule-conflicts$/, 'lims:job'],
  ['POST', /^\/api\/admin\/lims\/field-jobs\/[^/]+\/accept$/, 'lims:job:accept'],
  ['POST', /^\/api\/admin\/lims\/field-jobs\/[^/]+\/reject$/, 'lims:job:accept'],
  ['POST', /^\/api\/admin\/lims\/field-jobs\/[^/]+\/done$/, 'lims:job:accept'],
  ['POST', /^\/api\/admin\/lims\/field-jobs\/[^/]+\/cancel$/, 'lims:job'],
  // 仪器数据导入：解析预览、确认写入、放弃批次，都是"往结果库里写数"的动作，单独一个权限
  ['POST', /^\/api\/admin\/lims\/import\/instrument$/, 'lims:import'],
  // 基础资料导入：写的是客户/人员/仪器/车辆台账，和资源台账同一口径，只给能维护台账的人
  ['GET', /^\/api\/admin\/lims\/import\/master\/meta$/, 'lims:resource:import|lims:resource'],
  ['POST', /^\/api\/admin\/lims\/import\/master$/, 'lims:resource:import'],
  // 编号规则：看得见规则 ≠ 能改规则（改编号会影响所有新单据的单号）
  ['GET', /^\/api\/admin\/lims\/numbering$/, 'lims:numbering|lims:resource'],
  ['POST', /^\/api\/admin\/lims\/numbering\/preview$/, 'lims:numbering|lims:resource'],
  ['GET', /^\/api\/admin\/lims\/numbering\/issued$/, 'lims:numbering|lims:resource'],
  ['PATCH', /^\/api\/admin\/lims\/numbering\/[^/]+$/, 'lims:numbering:update'],
  ['GET', /^\/api\/admin\/lims\/imports$/, 'lims:import'],
  ['GET', /^\/api\/admin\/lims\/imports\/[^/]+$/, 'lims:import'],
  ['POST', /^\/api\/admin\/lims\/imports\/[^/]+\/apply$/, 'lims:import'],
  ['POST', /^\/api\/admin\/lims\/imports\/[^/]+\/discard$/, 'lims:import'],
  ['GET', /^\/api\/admin\/lims\/audit$/, 'lims:audit'],
  ['POST', /^\/api\/admin\/lims\/audit\/verify$/, 'lims:audit'],
  ['POST', /^\/api\/admin\/hr\/jobs$/, 'hr:job:create'],
  ['PATCH', /^\/api\/admin\/hr\/jobs\/[^/]+$/, 'hr:job:update'],
  ['DELETE', /^\/api\/admin\/hr\/jobs\/[^/]+$/, 'hr:job:delete'],
  ['POST', /^\/api\/admin\/hr\/trainings$/, 'hr:training:create'],
  ['PATCH', /^\/api\/admin\/hr\/trainings\/[^/]+$/, 'hr:training:update'],
  ['DELETE', /^\/api\/admin\/hr\/trainings\/[^/]+$/, 'hr:training:delete'],
  ['GET', /^\/api\/admin\/audit$/, 'system:audit'],
  ['GET', /^\/api\/admin\/lims\/organization$/, 'lims:org'],
  ['POST', /^\/api\/admin\/lims\/organization\/(departments|positions)$/, 'lims:org'],
  ['PATCH', /^\/api\/admin\/lims\/organization\/(departments|positions)\/[^/]+$/, 'lims:org'],
  ['GET', /^\/api\/admin\/users$/, 'system:user'],
  ['POST', /^\/api\/admin\/users$/, 'system:user:create'],
  ['PATCH', /^\/api\/admin\/users\/[^/]+$/, 'system:user:update'],
  ['DELETE', /^\/api\/admin\/users\/[^/]+$/, 'system:user:delete'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/reset-password$/, 'system:user:reset'],
  ['GET', /^\/api\/admin\/roles$/, 'system:role'],
  ['GET', /^\/api\/admin\/permissions$/, 'system:role'],
  ['POST', /^\/api\/admin\/roles$/, 'system:role:create'],
  ['PATCH', /^\/api\/admin\/roles\/[^/]+$/, 'system:role:update'],
  ['DELETE', /^\/api\/admin\/roles\/[^/]+$/, 'system:role:delete'],
  ['GET', /^\/api\/admin\/dicts$/, 'system:dict'],
  ['POST', /^\/api\/admin\/dicts$/, 'system:dict:create'],
  ['PATCH', /^\/api\/admin\/dicts\/[^/]+$/, 'system:dict:update'],
  ['DELETE', /^\/api\/admin\/dicts\/[^/]+$/, 'system:dict:delete'],
  // 读接口同样进表：默认拒绝之后，"能看"也必须显式给
  ['GET', /^\/api\/admin\/(bootstrap|help|domains)$/, 'admin:console'],
  ['GET', /^\/api\/admin\/hr\/meta$/, 'hr:employee'],
  ['GET', /^\/api\/admin\/hr\/employees$/, 'hr:employee'],
  ['GET', /^\/api\/admin\/hr\/departments$/, 'hr:department'],
  ['GET', /^\/api\/admin\/hr\/jobs$/, 'hr:job'],
  ['GET', /^\/api\/admin\/hr\/trainings$/, 'hr:training'],
  ['GET', /^\/api\/admin\/hr\/snapshots$/, 'hr:snapshot'],
  ['GET', /^\/api\/admin\/hr\/plan-versions$/, 'hr:plan:history'],
  ['GET', /^\/api\/admin\/hr\/plan-imports$/, 'hr:plan:history'],
  // 站内通知：能进后台的人都能看自己的消息
  ['GET', /^\/api\/admin\/notices$/, 'admin:console'],
  ['POST', /^\/api\/admin\/notices\/read-all$/, 'admin:console'],
  ['POST', /^\/api\/admin\/notices\/[^/]+\/read$/, 'admin:console'],
  // 看单据列表/详情：能提、能审一级、能审二级的人都得看得到（否则审批人打开审批中心是空的）
  ['GET', /^\/api\/admin\/hr\/plan-requests(\/[^/]+)?$/, 'hr:plan:submit|hr:plan:approve|hr:plan:approve:final'],
  ['POST', /^\/api\/admin\/alarms\/[^/]+\/action$/, 'alarm:handle'],
  ['PATCH', /^\/api\/admin\/video\/cameras\/[^/]+\/streams$/, 'video:stream:update'],
  ['POST', /^\/api\/admin\/hr\/plan-versions$/, 'hr:plan:import'],
  ['POST', /^\/api\/admin\/hr\/plan-requests$/, 'hr:plan:submit'],
  // 审批链分两级：一级 hr:plan:approve，二级 hr:plan:approve:final，用 | 表示"二者其一"，
  // 具体卡哪一级由单据当前环节判（service 层），守卫只保证"有资格站到这张单前"
  ['POST', /^\/api\/admin\/hr\/plan-requests\/[^/]+\/approve$/, 'hr:plan:approve|hr:plan:approve:final'],
  ['POST', /^\/api\/admin\/hr\/plan-requests\/[^/]+\/reject$/, 'hr:plan:approve|hr:plan:approve:final'],
  ['POST', /^\/api\/admin\/hr\/plan-requests\/[^/]+\/cancel$/, 'hr:plan:submit'],
  ['GET', /^\/api\/admin\/configs$/, 'system:config'],
  ['PATCH', /^\/api\/admin\/configs\/[^/]+$/, 'system:config:update'],
];

/**
 * 全局会话守卫（APP_GUARD）。
 *
 * 设计原则：
 *  1. 默认拒绝：没有合法会话一律 401，只有白名单和 GET 演示读放行；
 *  2. 写操作按角色收口：医疗写入要 doctor/admin，配置与后台写入要 admin；
 *  3. 大屏 iframe 可直接带 ?innerToken= 首跳，之后靠签名 cookie 续用；
 *  4. 失败要能说清是谁被拒：401 未登录 / 403 角色不够，便于前端区分"去登录"还是"无权限"。
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const res = ctx.switchToHttp().getResponse();
    const path = String(req.path ?? req.url ?? '').split('?')[0];
    const method = String(req.method ?? 'GET').toUpperCase();

    // 登录契约端点只返回项目登录配置，不包含密钥或用户数据；登录前必须允许读取，
    // 否则前端无法先解析登录地址再登录，形成 401 初始化死锁。仅开放精确 GET 路由。
    if (method === 'GET' && /^\/api\/assets\/auth\/[^/]+\/endpoints$/.test(path)) return true;
    if (PUBLIC_PREFIXES.some((p) => path.startsWith(p))) return true;

    const user = this.auth.fromRequest(req);
    if (!user) {
      // 现场网关没有"人"的账号：带 X-Device-Key 的推数/探活请求交给业务层按网关凭证校验
      if (this.isDeviceIngest(req, path, method)) return true;
      // 大屏首跳带 innerToken 时直接换取会话，省掉前端一次显式调用
      const raw = typeof req.query?.innerToken === 'string' ? req.query.innerToken : '';
      const inner = raw ? this.auth.inner(raw) : null;
      if (inner) {
        req.user = this.auth.verify(inner.token);
        res?.cookie?.('ssai_sess', inner.token, this.cookieOptions());
        return true;
      }
      throw new UnauthorizedException({ code: 401, message: '未登录或会话已过期' });
    }

    req.user = user;
    // HR 专员能进后台，但只到 HR 域：具体某个写操作再按 PERM_RULES 收口
    if (ADMIN_PREFIXES.some((p) => path.startsWith(p))) {
      // 实验室角色（lab）只进 LIMS 域：能不能点某个写按钮由 PERM_RULES 逐条判，不靠角色粗放放行
      this.require(user.role, res, ['admin', 'hr', 'deptmgr', 'gm', 'lab'], path);
      return this.requirePerm(user, path, method, req);
    }
    // 大屏报警处置：站点角色（operator）靠 alarm:handle 放行，admin 直通。
    // 这条必须排在 ADMIN_WRITE_PREFIXES 前面，否则 operator 会被"写操作要 admin"直接打回。
    if (method !== 'GET' && method !== 'HEAD' && /^\/api\/v1\/alarms\/[^/]+\/actions$/.test(path)) {
      if (user.role === 'admin') return true;
      return this.assertPerm(user, 'alarm:handle', path);
    }
    if (ADMIN_WRITE_PREFIXES.some((p) => path.startsWith(p))) {
      if (method === 'GET' || method === 'HEAD') return true;
      return this.require(user.role, res, ['admin'], path);
    }
    // 医疗域：读放开，写要医生或管理员（患者端只读）
    if (path.startsWith('/api/medical/')) {
      if (method === 'GET' || method === 'HEAD') return true;
      return this.require(user.role, res, ['admin', 'doctor'], path);
    }
    return true;
  }

  /**
   * 网关推数通道：只有「推读数」和「凭证自查」两条路开给设备凭证，
   * 其余 /api/v1 一律仍要求会话。凭证本身的有效性与网关归属在 DeviceKeyService 里判。
   */
  private isDeviceIngest(req: any, path: string, method: string): boolean {
    const hasKey = typeof req.headers?.['x-device-key'] === 'string' && req.headers['x-device-key'].length > 0;
    if (!hasKey) return false;
    if (method === 'POST' && /^\/api\/v1\/(points\/[^/]+\/reading|ingest\/[^/]+)$/.test(path)) return true;
    if (method === 'GET' && path === '/api/v1/ingest/whoami') return true;
    return false;
  }

  /**
   * 接口层权限（不是只把按钮藏起来）。
   *
   * 规则用「方法 + 路径」匹配，命中就要求会话里有对应权限项；
   * admin 角色直接放行（超级管理员语义），hr 等受限角色必须逐项命中。
   * 这张表故意集中在一个地方：权限散落在十几个 controller 里，改一次漏一次。
   */
  private requirePerm(user: { role: Role; perms?: string[] }, path: string, method: string, req: any): boolean {
    if (user.role === 'admin') return true;

    // 单独一条：按 id 看员工详情时，显式展开薪资要薪资权限（列表里 salaryBand 是脱敏的）
    if (method === 'GET' && /^\/api\/admin\/hr\/employees\/[^/]+$/.test(path)) {
      if (String(req?.query?.revealSalary ?? '') === '1') return this.assertPerm(user, 'hr:employee:salary', path);
      return this.assertPerm(user, 'hr:employee', path);
    }

    const hit = PERM_RULES.find(([m, re]) => m === method && re.test(path));
    if (!hit) {
      // 默认拒绝：以后新加的后台接口忘了写规则，是「谁都进不去」而不是「谁都进得去」。
      // 不这么写的话，漏一条规则就等于静默放开一条越权路径（§29 的静态检查就是为这个而生）。
      throw new ForbiddenException({ code: 403, message: `当前角色（${user.role}）无权访问 ${path}` });
    }
    return this.assertPerm(user, hit[2], path);
  }

  private assertPerm(user: { role: Role; perms?: string[] }, perm: string, path: string): boolean {
    const perms = Array.isArray(user.perms) ? user.perms : [];
    const any = perm.split('|').map((p) => p.trim()).filter(Boolean);
    if (any.some((p) => perms.includes(p))) return true;
    throw new ForbiddenException({ code: 403, message: `没有权限：${perm}（访问 ${path}）` });
  }

  private require(role: Role, res: any, allowed: Role[], path: string): boolean {
    if (!allowed.includes(role)) {
      throw new ForbiddenException({ code: 403, message: `当前角色（${role}）无权访问 ${path}` });
    }
    void res;
    return true;
  }

  cookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 8 * 3600 * 1000,
      secure: false,
    };
  }
}
