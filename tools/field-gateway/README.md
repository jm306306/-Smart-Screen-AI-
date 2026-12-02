# 现场网关联调模拟器

本地联调工具，用来验证「后台现场接入 → 服务端代理取数 → 前台刷新」整条链路，不代表客户真实现场。

```bash
node tools/field-gateway/server.mjs
# 默认 http://127.0.0.1:4010
```

接口：

```text
GET /health
GET /field/<projectId>/<pageId>/<dataset>
```

返回标准 `{ code, source, ts, data }`，`data` 取自项目种子数据并注入时变模拟量。后台「现场接入」填基地址 `http://127.0.0.1:4010/field` 即可。

生产接入时替换为客户 SCADA / API 网关，保持同样的路径与 JSON 结构，本工具不部署。
