# AI-Claw V1.5 · 岗位提醒试点

本分支在现有助手的知识问答和智能问数旁增加“岗位提醒”，不改变研判、报警动作与报表。默认隐藏，单独启用。原系统与 AI-Claw 版本独立。

## 本机演练

先将两个仓库放入同一父目录。进入 AI-Claw V1.5 根目录，安装依赖后运行下列命令。SCREEN_DIR 指向本仓库带有 ClawDuty.vue 的受信工作副本。

```bash
npm ci
SCREEN_DIR=../-Smart-Screen-AI- npm run preview:screen
```

浏览器打开 http://127.0.0.1:4388 ，进入岗位提醒，输入终端临时演练码。演练只启动助手与桥接所需的组件和接口，使用内存数据库，不连接生产系统。Ctrl+C 结束。需要验证完整业务时继续使用原仓库的启动方式。

## 接入独立企业

1. AI-Claw 以独立 COMPANY 启动，启用目标岗位并上报读数。在 AI-Claw 目录运行 `node scripts/screen-key.mjs demo pipeline alarms alarm_count`。将四个示例参数依次替换为实际租户、项目、页面、指标。把输出的授权条目放入 AI-Claw 的 CLAW_SCREEN_GRANTS JSON 数组并重启。明文码仅私下交付当班人员。
2. 本仓库后端进程设置 SSAI_CLAW_ORIGIN 为实际大屏页面源，例如 http://localhost:5173 ，不要附加路径和末尾斜线。SSAI_CLAW_PORT 默认 4170，AI-Claw 与本后端应可通过回环地址互通。浏览器经同源 /api 转发。
3. 前端设置 VITE_CLAW_ENABLED=1 后重启开发服务或重新构建。只有同时存在项目和页面标识才显示入口。不要把访问码和应用令牌放进 VITE 变量。
4. 进入页面，打开原助手并连接岗位。上报一条超限读数，手动刷新并核对统计日。切换页面后复用旧访问码应失败。离开岗位会清除授权。原助手问题不会自动提交到 AI-Claw。

访问码属于独立的临时授权，未接入企业 SSO。生产试点应使用 HTTPS，配置网关身份校验、访问频率和日志脱敏，限制请求头 X-Screen-Key 的记录。移除 SSAI_CLAW_ORIGIN 并重启关闭后端通路，撤销 AI-Claw 对应授权，前端关闭开关并重新构建。已导出独立项目需另行检查入口。
