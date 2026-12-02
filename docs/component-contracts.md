# 组件契约清单

> 自动生成：`node scripts/gen-component-docs.mjs`。改组件请改代码，不要改本文件。

平台所有可视化组件共用两条基础契约：`title?: string`（面板标题）与 `source?: DataSource | null`（数据桥，组件只读 `source.data`）。业务参数由下面的组件自有 props 声明。

## 总表

| 注册名 | 展示名 | 分类 | 数据绑定 | 支持轮询 | 依赖 | 状态 | 实现文件 |
|---|---|---|---|---|---|---|---|
| GisCanvas | GIS 专题图 | gis | — | 否 | three(按需) | ready | `apps/web/src/components/gis/GisCanvas.vue` |
| TrackReplay | 轨迹回放 | gis | — | 否 | three(按需) | ready | `apps/web/src/components/gis/TrackReplay.vue` |
| DeviceFaultList | 设备故障列表 | business | rest | 是 | — | ready | `apps/web/src/components/business/DeviceFaultList.vue` |
| PipelineMap | 管网GIS地图 | gis | mqtt | 是 | leaflet/cesium | ready | `apps/web/src/components/gis/PipelineMap.vue` |
| SalesPlanCard | 日销计划 | business | rest | 是 | — | ready | `apps/web/src/components/business/SalesPlanCard.vue` |
| AlarmPanel | 综合报警面板 | business | rest | 是 | — | ready | `apps/web/src/components/business/AlarmPanel.vue` |
| AlarmTable | 实时报警列表 | business | rest | 是 | — | ready | `apps/web/src/components/business/AlarmTable.vue` |
| DeviceStatCard | 关键设备状态 | business | rest | 是 | — | ready | `apps/web/src/components/business/DeviceStatCard.vue` |
| FaultRank | 故障排名 | charts | rest | 是 | echarts | ready | `apps/web/src/components/charts/FaultRank.vue` |
| FaultTrend | 故障趋势 | charts | rest | 是 | echarts | ready | `apps/web/src/components/charts/FaultTrend.vue` |
| FaultPie | 故障分类分级 | charts | rest | 是 | echarts | ready | `apps/web/src/components/charts/FaultPie.vue` |
| AiBriefCard | AI 智能快报卡 | business | rest | 是 | — | ready | `apps/web/src/components/ai/AiBriefCard.vue` |
| AiCopilotPanel | 数智员工对话面板 | business | rest | 否 | — | ready | `apps/web/src/components/ai/AiCopilotPanel.vue` |
| AlarmAiDrawer | 报警 AI 研判抽屉 | business | rest | 否 | — | ready | `apps/web/src/components/ai/AlarmAiDrawer.vue` |
| AiAssistantOverlay | 数智员工全局浮层 | business | rest | 否 | — | ready | `apps/web/src/components/ai/AiAssistantOverlay.vue` |
| SalesDoneChart | 销量完成 | charts | rest | 是 | echarts | todo | — |
| GrowthBar | 同比增长 | charts | rest | 是 | echarts | todo | — |
| AlarmTrendCard | 报警趋势 | business | rest | 是 | — | todo | — |
| NetworkStats | 管网统计 | business | rest | 是 | — | todo | — |
| LineDynList | 线路启停动态 | business | mqtt | 是 | — | todo | — |
| LoadRateChart | 负荷率 | charts | rest | 是 | echarts | todo | — |

## 组件参数契约

### GisCanvas · GIS 专题图

| 参数 | 必填 | 类型 |
|---|---|---|
| `options` | 否 | `GisOptions` |

### TrackReplay · 轨迹回放

| 参数 | 必填 | 类型 |
|---|---|---|
| `options` | 否 | `TrackOptions` |

### DeviceFaultList · 设备故障列表

| 参数 | 必填 | 类型 |
|---|---|---|
| `interactions` | 否 | `Interaction[]` |

### PipelineMap · 管网GIS地图

| 参数 | 必填 | 类型 |
|---|---|---|
| `center` | 否 | `[number, number]` |
| `zoom` | 否 | `number` |
| `devicePoints` | 否 | `DevicePoint[]` |
| `models` | 否 | `GisModel[]` |
| `tilesets` | 否 | `GisTileset[]` |

### SalesPlanCard · 日销计划

无组件自有参数（使用平台通用契约）。

### AlarmPanel · 综合报警面板

无组件自有参数（使用平台通用契约）。

### AlarmTable · 实时报警列表

无组件自有参数（使用平台通用契约）。

### DeviceStatCard · 关键设备状态

无组件自有参数（使用平台通用契约）。

### FaultRank · 故障排名

无组件自有参数（使用平台通用契约）。

### FaultTrend · 故障趋势

无组件自有参数（使用平台通用契约）。

### FaultPie · 故障分类分级

无组件自有参数（使用平台通用契约）。

### AiBriefCard · AI 智能快报卡

无组件自有参数（使用平台通用契约）。

### AiCopilotPanel · 数智员工对话面板

| 参数 | 必填 | 类型 |
|---|---|---|
| `tenantId` | 是 | `string` |

### AlarmAiDrawer · 报警 AI 研判抽屉

| 参数 | 必填 | 类型 |
|---|---|---|
| `visible` | 是 | `boolean` |
| `alarmId` | 是 | `string | null` |
| `tenantId` | 是 | `string` |

### AiAssistantOverlay · 数智员工全局浮层

未声明自有 props（仅使用平台通用契约）。

