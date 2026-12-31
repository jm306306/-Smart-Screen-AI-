# LIMS 登录、菜单与权限验收

## 升级与使用

更新后重启服务端和前端。服务端会自动建立 admin_session 表。旧的账号密码登录会话缺少会话标识，升级后请重新登录一次。默认会话有效期为 8 小时，受 SSAI_AUTH_TTL 控制，单位为秒。

在「系统设置 → 角色权限」创建实验室角色，勾选进入管理后台（admin:console）、委托查看（lims:entrust）以及岗位需要的菜单和操作。再在「用户管理」创建用户、选择角色并启用。多个启用角色的操作权限合并，部门范围沿用原有较严格的限制。新增用户需要用户查看、新增和角色查看。只读用户无需角色管理权限。仅授予查看不会开放写入。

点击左侧分组标题展开或收起。折叠偏好按账号存于当前浏览器。标签页按账号保留在当前标签窗口，退出时清除。切换到已折叠分组中的页面会展开该组。切换窗口焦点、导航、后台返回 403 时会更新菜单，页面停留期间每 60 秒同步。服务端每次请求重新核对账号和角色。

## 接口和验收点

| 操作 | 预期 |
|---|---|
| POST /api/auth/login，随后 GET /api/auth/me | Cookie 登录可用，刷新后保留会话 |
| GET /api/admin/bootstrap?product=lims | 按权限返回 menuTree 和 user.perms |
| GET /api/admin/users | system:user 可以读，无权限时返回 403 |
| PATCH /api/admin/users/:id | 需 system:user:update，停用撤销会话，更新状态保留原组织和手机 |
| POST /api/admin/users/:id/reset-password | 需 system:user:reset，重置后原会话失效 |
| GET /api/admin/lims/organization | 有 lims:org 的主管可用，普通检测员无权访问 |
| POST /api/auth/logout | 撤销当前账号登录会话并清除 Cookie，旧凭据再访问返回 401 |

系统设置的写操作使用会话账号记审计日志。403 保留登录状态，401 返回登录页。通过角色停用、撤销授权或修改用户角色后，应在下一次受保护请求看到权限变化。

## 回归

在仓库根目录执行，依赖已安装的工作区、支持 node:sqlite 的 Node、Python 3 和 SQLite 3.35 以上。

```bash
corepack pnpm --filter @ssai/server exec tsc
corepack pnpm --filter @ssai/web typecheck
corepack pnpm --filter @ssai/web build
python3 scripts/lims-regression.py
```

脚本启动临时服务，使用独立 SQLite、随机端口和临时签章密钥。模拟旧委托表迁移和重启，再执行组件、会话、组织授权、系统设置增删改查、操作日志、委托评审、样品流转、检测和报告签发回归。实际部署需要自行配置并妥善保存 SSAI_SIGN_KEY，临时密钥仅用于测试。

本轮结果为权限与系统接口 65 项、业务主流程 67 项、评审 32 项、样品单据 41 项通过。另已通过登录超时、人员资质及 Vue 内存渲染器中的组件逻辑检查。业务测试使用管理员、检测员、主管和临时授权账号，未覆盖所有岗位逐一浏览器操作。

## 浏览器验收

1. 用管理员登录并打开系统设置五个页面，收起另一个分组，刷新后确认分组和当前页签。
2. 通过顶部标签切换到折叠分组内的页面，检查滚动定位、高亮和键盘焦点。
3. 换只读账号，确认不显示其他账号的标签页，用户列表正常，新增、删除、重置密码入口不可用。
4. 在另一个浏览器窗口以管理员撤销权限，回到原窗口确认失权菜单消失。用独立浏览器配置文件隔离两个账号的 Cookie。
5. 退出后访问旧链接，确认回到登录页。此清单仍需真实浏览器验证。
