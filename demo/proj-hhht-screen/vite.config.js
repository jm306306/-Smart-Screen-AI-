import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import postcssPxToViewport from 'postcss-px-to-viewport-8-plugin'
import AutoImport from 'unplugin-auto-import/vite'
import IconsResolver from 'unplugin-icons/resolver'
import Icons from 'unplugin-icons/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import { defineConfig, loadEnv } from 'vite'
import compress from 'vite-plugin-compression'
import svgLoader from 'vite-svg-loader'
import { viteExternalsPlugin } from 'vite-plugin-externals'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { h, insertHtml } from 'vite-plugin-insert-html'

// 封装路径解析方法
const resolvePath = (p) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  return {
    base: "/",

    server: {
      host: "0.0.0.0",
      port: Number(env.VITE_APP_PORT ?? 5173),
      open: true,
      allowedHosts: ["localhost","127.0.0.1"],
      proxy: {
        "/yapi": {
          // 可选环境：
          target: "http://10.168.239.101:5002", // 118现场
          changeOrigin: true,
          secure: false,
          rewrite: (p) => p.replace("^/yapi", ''),
        },
        "/yapi/websocket": {
          // 可选环境：
          target: "ws://10.168.239.101:5002/websocket", // 118现场
          changeOrigin: true,
          secure: false,
          ws: true, // 关键：启用 WebSocket 代理
          rewrite: (p) => p.replace("^/yapi/websocket", ''),
        },
      },
    },

    plugins: [
      vue({ template: { transformAssetUrls: { includeAbsolute: false } } }),
      vueJsx(),
      svgLoader({ defaultImport: 'url' }),
      AutoImport({
        imports: ['vue', 'vue-router', 'pinia'],
        dts: resolvePath('./src/types/auto-imports.d.ts'),
        resolvers: [ElementPlusResolver(), IconsResolver()],
      }),
      Components({
        dts: resolvePath('./src/types/components.d.ts'),
        dirs: [resolvePath('./src/components')],
        extensions: ['vue'],
        deep: true,
        resolvers: [ElementPlusResolver({ importStyle: 'sass' }), IconsResolver({ prefix: 'Icon' })],
      }),
      Icons({ autoInstall: true }),
      viteExternalsPlugin({ cesium: 'Cesium' }),
      viteStaticCopy({
        targets: [{
          src: 'node_modules/cesium/Build/CesiumUnminified/Cesium.js',
          dest: 'libs/cesium/',
        }, ...['Assets', 'ThirdParty', 'Workers', 'Widgets'].map((item) => ({
          src: `node_modules/cesium/Build/CesiumUnminified/${item}/*`,
          dest: `libs/cesium/${item}`,
        }))],
      }),
      insertHtml({ head: [h('script', { src: `${env['VITE_CESIUM_BASE_URL']}Cesium.js` })] }),
      compress({ threshold: 10 * 1024 }),
    ],

    resolve: {
      alias: {
        '@': resolvePath('./src'),
        '~@': resolvePath('./src'),
      },
    },
    css: {
      preprocessorOptions: {
        scss: { additionalData: `@use "@/styles/variables.scss" as *;` },
      },
      postcss: { plugins: [
        postcssPxToViewport({ unitToConvert: 'px', viewportWidth: 1920, viewportUnit: 'vw', unitPrecision: 5, propList: ['*'] }),
      ] },
    },
    build: {
      chunkSizeWarningLimit: 1048576,
      reportCompressedSize: false,
      sourcemap: false,
      rollupOptions: {
        output: {
          chunkFileNames: 'assets/chunk-[hash].js',
          entryFileNames: 'assets/entry-[hash].js',
          assetFileNames: 'assets/asset-[hash][extname]',
        },
      },
    },
    assetsInclude: ['**/*.svg'],
  };
});