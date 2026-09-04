// vite alias '@cesium' -> cesium/Build/Cesium/index.js（运行时单文件）
// 类型复用 cesium 包官方类型声明
declare module '@cesium' {
  export * from 'cesium';
}

declare module '@cesium-css';
