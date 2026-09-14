import type { Skill } from '../skill.interface';

/**
 * 地图渲染技能（map-renderer）：指导 AI 生成 GIS 地图模块配置。
 * 覆盖：管线路由、场站/站点标注、区域高亮、地图弹窗联动、三维模型（glTF/3D Tiles）。
 * 2D 场景用 FreeMap（Leaflet 暗色科技风）；3D 场景用 PipelineMap（Cesium 3D 地球）。
 */
export const mapRendererSkill: Skill = {
  name: 'map-renderer',
  description: '地图/GIS 渲染技能：管线/管网/路网路线、场站站点标注、区域高亮、地图弹窗联动、三维模型（Cesium 3D）加载',
  triggers: [
    '地图', 'GIS', '管线', '管网', '管道', '路线', '路网', '交通路线',
    '场站', '站点', '站场', '阀室', '设备点', '点位',
    '高亮', '区域', '板块', '省份', '行政区域',
    '3D', '三维', '三维模型', '模型', '倾斜摄影', 'BIM', 'cesium', 'gltf', 'glb',
    '地图弹窗', '点击弹窗', '点击场站',
  ],
  instructions: `## 地图渲染技能（map-renderer）
本技能用于生成大屏中间的 GIS 地图模块。**地图统一用 Cesium 渲染**（PipelineMap 3D 地球）；2D 工业地图场景用 FreeMap（Leaflet 暗色科技风）。

### 1. 选型
- **3D 地球/真实坐标**（场站、管线、路网按经纬度铺在真实地图上、可缩放拖拽）→ 中间区域组件用 \`PipelineMap\`：options.center=[纬度,经度]、options.zoom、options.devicePoints=[{lat,lng,name,status}]。
- **2D 工业/示意地图**（拓扑、管网示意图、厂区平面，不要求真实地理）→ \`FreeMap\`：options.center、zoom、pipelines=[{name,points:[[lat,lng],...],color?,width?,dashed?}]、stations=[{name,type?,position:[lat,lng],status?('normal'|'warning'|'fault'),color?}]；默认自动 fitBounds。

### 2. 常用能力
- **管线路由**：pipelines/devicePoints 连线，color 用主题 chartPalette，重点线路 width 加粗、dashed 表示规划/检修中。
- **场站/站点标注**：station/devicePoints 带 name 与 status；status 语义色：normal=#39D6F6（或主题主色）、warning=#F5B042、fault=#FF4D4F。
- **区域高亮**：\`options.highlightRegions\`=[{name, area:'区域关键词(如 内蒙古/京津冀)', color?, opacity?}]，配合板块图例展示管辖范围。
- **地图弹窗联动**：模块 \`interactions\` 配置 \`{event:"click",action:"open-dialog",dialog:{title:"场站详情",width:520,fields:[{label,key}]}}\`，点击场站/设备点弹出详情；字段按业务（设备/视频/告警）组织。
- **三维模型（P2 新增）**：\`options.models\`=[{lat,lng,url,scale?,heading?,height?,name?}] 加载 glTF/GLB 模型（本地 /models/xxx.glb 或公网 CORS 允许地址），用于场站/设备/风机等 3D 实体；\`options.tilesets\`=[{url,show?}] 加载 3D Tiles（倾斜摄影/BIM 白模）。

### 2.1 程序化 3D 场景（Three.js，对标 le5le/DataV 3D 大屏）
- 用户要"3D 城市/智慧城市/3D 路口/3D 交通/3D 园区/3D 厂区/3D 工厂"等**非真实地理的 3D 场景**时，用 \`GisCity3D\`（Three.js 程序化生成，无外部模型、离线可跑）：options.buildings=楼栋数量、options.traffic=车流粒子数(0 关闭)、options.autoRotate=自动环绕、options.color=主色(0x39d6f6 科技蓝)、options.title=场景标题。
- 用户要"3D 场站/场站三维/管道场站/厂区仿真/储罐区/油气场站"等**工业场站 3D 场景**时，用 \`GisFactory3D\`（**可参数化复用，支持 industry 行业分支**）：
  - **油气场站（默认 oilgas）**：options.industry='oilgas'（可省略）、options.title=场站名、options.tanks=立式储罐数、options.spheres=球罐数、options.tech=true 科技蓝风（默认写实风）、options.autoRotate、options.cameraHeight。要素：立式储罐(红环带)+球罐+红顶厂房+办公楼+黄色管线+红色标识桩+围栏+绿化+进厂道路。
  - **交通路口/公交站（traffic）**：options.industry='traffic' → 十字路口沥青双道+斑马线+环岛、四组红绿灯（红绿黄周期切换+灯球呼吸）、2 个公交站台（可点击：线路/客流）、黄色公交车沿道路往复、10 辆小轿车车流（东西/南北双向往复）、两侧 12 栋楼宇（可点击：楼层/用途/人流量）。
  - **水务水厂（water）**：options.industry='water' → 圆形沉淀池（蓝色水面涟漪呼吸+刻度环）+ 方形絮凝反应池、高位水塔（球罐+环）、一级加压泵房（warning 状态）、蓝色管网+水流流动粒子，全部可点击（处理量/液位/浊度、容积/水位/出水压、机组/流量等）。
- **动态元素配置（P2）**：所有 3D 场景自动携带动态效果——oilgas 罐体液位 sin 波动+管线流动粒子+进厂车辆+告警闪烁点；traffic 红绿灯 6s 周期切换+公交往复+车流；water 水面涟漪呼吸+水流粒子。无需额外配置，随组件默认开启。
- **3D 点击联动（P2）**：GisFactory3D/GisCity3D 均内置 Raycaster 点击拾取，点击储罐/球罐/管线/标识桩/公交站/楼宇/水池/水塔/泵房等目标后自动：① emit station-click 打开场站/设备详情弹窗（复用 ScreenPage 既有 mapDialog）；② 相机平滑飞近聚焦到被点击物体（聚焦期间暂停自动环绕，聚焦完成自动恢复）。字段口径与 GisStation.detail 一致，按行业组织。
- **周边环境扩展（P2）**：3D 场景外圈自动生成 46 座环山+地平线光带，缩放相机可看到"周边地形延伸"；controls.maxDistance 已按 S*2.8 提升，可自由拉远看整体。
- 真实地理坐标/卫星影像/场站三维实体 → 仍用 PipelineMap（Cesium + models/tilesets）；3D 城市 → GisCity3D；3D 场站/厂区 → GisFactory3D。
- GisCity3D / GisFactory3D 与 PipelineMap 同属 gis 类组件，zone 固定为 center，不显示 panel-title。

### 2.1.1 3D 行业模板配置样例（可直接套用，2026-09 沉淀）
命中交通/水务/油气行业时，center 区域按以下 options 直接落地（可微调 title/数量），无需从零描述：

**交通路口/公交站（GisFactory3D, industry=traffic）**：component=GisFactory3D, zone=center, options 含 industry="traffic"、title（如"人民路交通路口"）、tech=true、autoRotate=true、cameraHeight=120。
内置：十字路口+斑马线+环岛、四组红绿灯（红 6s 周期切换+呼吸，点击弹方向/模式/周期/车流量）、2 个公交站台（点击弹线路/距下站/日客流量）、黄色公交南北往复、10 辆轿车车流（东西/南北双向）、12 栋楼宇（点击弹楼层/用途/人流量）。

**水务水厂（GisFactory3D, industry=water）**：component=GisFactory3D, zone=center, options 含 industry="water"、title（如"第一水厂"）、tech=true、autoRotate=true。
内置：圆形沉淀池（水面涟漪呼吸+刻度环，点击弹处理量/液位/浊度）、方形絮凝池（点击弹容积/搅拌机/投药/pH）、高位水塔（点击弹容积/水位/出水压）、一级加压泵房（warning 告警态，点击弹机组/出口压力/流量/电流）、蓝色管网+水流流动粒子。

**油气场站（GisFactory3D, industry=oilgas）**：component=GisFactory3D, zone=center, options 含 industry="oilgas"、title（如"XX 输气首站"）、tech=true、autoRotate=true、tanks=4、spheres=2。
内置：立式储罐（红色环带+液位 sin 波动+点击弹罐号/液位/温度/压力）、球罐（点击弹球罐参数）、红顶厂房、办公楼、黄色管线+流动粒子、红色标识桩、告警闪烁点（T-102 顶部）、围栏+绿化+进厂道路+进厂车辆。

**3D 城市（GisCity3D）**：component=GisCity3D, zone=center, options 含 title（如"智慧城市"）、buildings=42、traffic=200、autoRotate=true、color=3780326（0x39d6f6）。
内置：程序化楼群+车流粒子+自动环绕+点击弹窗；无需经纬度、离线可跑。

### 2.2 地图图例与行业点位语义（2026-09 P2 深化）
- **图例（legend）**：地图有区域高亮/多类点位/多色路线时，自动生成图例（左上角或右下角，半透明面板 + 色块/线型 + 名称，文字 ≥11px）；options.legend=true 开启，默认关闭。区域高亮图例与 highlightRegions 颜色一一对应，禁止图例与渲染不一致。
- **行业点位语义（status 统一口径）**：
  - 交通：信号灯状态（正常=主色/故障=#FF4D4F）、路况（畅通=#39D6F6/缓行=#F5B042/拥堵=#FF4D4F）、公交站/枢纽。
  - 水务：水厂/泵站、管网压力点（正常/低压预警=#F5B042/爆管=#FF4D4F）。
  - 油气能源：场站/阀室/检测桩（正常/告警=#F5B042/故障=#FF4D4F）、变电站/光伏站（发电正常/停机）。
- **路网/管网 2D 语义线型**：pipelines 支持 type 语义——高压/主管/干线（width 4 实线）、中压/支线（width 2.5 实线）、低压/规划/检修（width 2 dashed）；颜色统一取主题 chartPalette，重点线路可提亮。

### 3. 校验
- 地图组件必须给 center（城市级坐标，如北京 [39.9,116.4]、呼和浩特 [40.84,111.75]）与 zoom（默认 10，城市集中区域 11-12）；GisCity3D 不需要经纬度。
- 地图模块 zone 固定为 center；其余左右下模块不得使用地图组件。
- 管线点坐标必须是 [lat,lng] 数字对，禁止字符串；路线闭合/分段合理。
- 地图模块不显示 panel-title（标题栏），由场景本身呈现。`,
  requiredTools: ['config_generate', 'asset_search'],
};
