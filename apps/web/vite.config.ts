import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { viteStaticCopy } from 'vite-plugin-static-copy';

export default defineConfig({
  plugins: [
    vue(),
    // 构建时把 Cesium 静态资源（Workers/Assets/Widgets）复制到 dist/cesium
    // dev 环境使用 apps/web/public/cesium（本地已复制，gitignore）
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/cesium/Build/Cesium/Workers',
          dest: 'cesium',
        },
        {
          src: 'node_modules/cesium/Build/Cesium/Assets',
          dest: 'cesium',
        },
        {
          src: 'node_modules/cesium/Build/Cesium/Widgets',
          dest: 'cesium',
        },
        {
          src: 'node_modules/cesium/Build/Cesium/ThirdParty',
          dest: 'cesium',
        },
      ],
    }),
  ],
  // 关键：cesium 的源码或 Build 文件被 vite optimizeDeps(esbuild) 预构建时，
  // 因 Cesium 复杂循环依赖会产生两个 ContextLimits 实例（_default / _default2），
  // 导致 ContextLimits.maximumTextureSize=0 → 地图渲染报 DeveloperError 空白。
  // 解决：alias '@cesium' 直指官方 Build 单文件（自包含、单实例、无外部依赖），
  // 并 exclude 不参与预构建，由 vite 直接 transform；css 同样走 alias 避免触发包预构建。
  optimizeDeps: {
    exclude: ['@cesium', '@cesium-css'],
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@cesium': fileURLToPath(new URL('./node_modules/cesium/Build/Cesium/index.js', import.meta.url)),
      '@cesium-css': fileURLToPath(new URL('./node_modules/cesium/Build/Cesium/Widgets/widgets.css', import.meta.url)),
    },
  },
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: true } } },
});
