# 登录端点初始化 401 修复

## 问题
前端启动时先请求 `GET /api/assets/auth/:projectId/endpoints?env=...` 读取登录契约，再创建登录服务。全局 AuthGuard 原先把 `/api/assets/` 整个路径纳入管理端会话保护，导致尚未登录时读取登录契约即返回 401，登录流程无法启动。

## 修复
AuthGuard 增加精确公开路由：仅 `GET /api/assets/auth/:projectId/endpoints` 可在登录前读取。其他 `/api/assets/` 路由继续走原有身份认证与权限检查，不放宽资产写入权限。

## 本地更新与重启
```bash
cd ~/Doubao/chats/2026-09-02/new-chat-2/ai-screen-platform
git pull origin main
pnpm install
```
停止旧后端进程（终端按 Ctrl+C），重新执行：
```bash
pnpm dev:server
```
前端保持运行，浏览器执行 Cmd+Shift+R 强制刷新。

## 验收
1. 清除旧会话或使用无痕窗口打开登录页。
2. Network 中 `GET /api/assets/auth/proj-demo-a/endpoints?env=...` 应返回 200，而不是 401。
3. 未登录访问其他受保护的 `/api/assets/` 资源仍应返回 401。
4. 登录后 `/api/auth/me` 应返回当前用户。
5. 登录后项目接口按原权限规则正常工作。

## 安全边界与验证状态
公开的只是登录端点契约读取接口，不包含认证令牌、密码或用户资料；其他资产接口未开放。本次代码已提交 GitHub。需要在本机重启后端执行上述验收；当前尚无可确认的 CI 构建或本机运行结果。