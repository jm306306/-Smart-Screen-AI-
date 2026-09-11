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
- 用户要"3D 场站/场站三维/管道场站/厂区仿真/储罐区/油气场站"等**工业场站 3D 场景**时，用 \`GisFactory3D\`：options.title=场站名、options.tanks=立式储罐数、options.spheres=球罐数、options.tech=true 科技蓝风（默认写实风）、options.autoRotate、options.cameraHeight。要素：立式储罐(红环带)+球罐+红顶厂房+办公楼+黄色管线+红色标识桩+围栏+绿化+进厂道路，右上角 N 指北针+缩放控件。
- 真实地理坐标/卫星影像/场站三维实体 → 仍用 PipelineMap（Cesium + models/tilesets）；3D 城市 → GisCity3D；3D 场站/厂区 → GisFactory3D。
- GisCity3D / GisFactory3D 与 PipelineMap 同属 gis 类组件，zone 固定为 center，不显示 panel-title。

### 3. 校验
- 地图组件必须给 center（城市级坐标，如北京 [39.9,116.4]、呼和浩特 [40.84,111.75]）与 zoom（默认 10，城市集中区域 11-12）；GisCity3D 不需要经纬度。
- 地图模块 zone 固定为 center；其余左右下模块不得使用地图组件。
- 管线点坐标必须是 [lat,lng] 数字对，禁止字符串；路线闭合/分段合理。
- 地图模块不显示 panel-title（标题栏），由场景本身呈现。`,
  requiredTools: ['config_generate', 'asset_search'],
};
