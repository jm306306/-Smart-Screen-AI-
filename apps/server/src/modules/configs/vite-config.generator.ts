import { Injectable, Logger } from '@nestjs/common';
import type { BuildConfig, ProxyRule } from '@ssai/core-schema';

/**
 * Vite 配置生成器
 * 将项目 BuildConfig（服务器/代理/构建/环境变量）渲染为可直接落盘的 vite.config.js。
 *
 * 忠实保留真实项目工作流：激活环境的代理 target 落地，其余环境以注释保留，
 * 实现"改配置即可切环境，无需手改 vite.config"。
 */
@Injectable()
export class ViteConfigGenerator {
  private readonly logger = new Logger(ViteConfigGenerator.name);

  /** 渲染完整的 vite.config.js（ESM） */
  render(cfg: BuildConfig): string {
    const lines: string[] = [];
    lines.push(`import path from 'node:path'`);
    lines.push(`import { fileURLToPath, URL } from 'node:url'`);
    lines.push(``);
    lines.push(`import vue from '@vitejs/plugin-vue'`);
    lines.push(`import vueJsx from '@vitejs/plugin-vue-jsx'`);
    lines.push(`import postcssPxToViewport from 'postcss-px-to-viewport-8-plugin'`);
    lines.push(`import AutoImport from 'unplugin-auto-import/vite'`);
    lines.push(`import IconsResolver from 'unplugin-icons/resolver'`);
    lines.push(`import Icons from 'unplugin-icons/vite'`);
    lines.push(`import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'`);
    lines.push(`import Components from 'unplugin-vue-components/vite'`);
    lines.push(`import { defineConfig, loadEnv } from 'vite'`);
    lines.push(`import compress from 'vite-plugin-compression'`);
    lines.push(`import svgLoader from 'vite-svg-loader'`);
    if (cfg.extras?.cesium) {
      lines.push(`import { viteExternalsPlugin } from 'vite-plugin-externals'`);
      lines.push(`import { viteStaticCopy } from 'vite-plugin-static-copy'`);
      lines.push(`import { h, insertHtml } from 'vite-plugin-insert-html'`);
    }
    lines.push(``);
    lines.push(`// 封装路径解析方法`);
    lines.push(`const resolvePath = (p) => fileURLToPath(new URL(p, import.meta.url))`);
    lines.push(``);
    lines.push(`export default defineConfig(({ mode }) => {`);
    lines.push(`  const env = loadEnv(mode, process.cwd())`);
    lines.push(`  return {`);
    lines.push(`    base: ${JSON.stringify(cfg.base ?? '/')},`);
    lines.push(``);
    lines.push(`    server: {`);
    lines.push(`      host: ${JSON.stringify(cfg.devServer?.host ?? '0.0.0.0')},`);
    lines.push(`      port: Number(env.VITE_APP_PORT ?? ${cfg.devServer?.port ?? 5173}),`);
    lines.push(`      open: ${cfg.devServer?.open ?? true},`);
    lines.push(`      allowedHosts: ${JSON.stringify(cfg.devServer?.allowedHosts ?? ['localhost', '127.0.0.1'])},`);
    lines.push(`      proxy: {`);
    for (const rule of cfg.proxy ?? []) {
      lines.push(...this.renderProxyRule(rule));
    }
    lines.push(`      },`);
    lines.push(`    },`);
    lines.push(``);
    lines.push(`    plugins: [`);
    lines.push(`      vue({ template: { transformAssetUrls: { includeAbsolute: false } } }),`);
    lines.push(`      vueJsx(),`);
    lines.push(`      svgLoader({ defaultImport: 'url' }),`);
    lines.push(`      AutoImport({`);
    lines.push(`        imports: ['vue', 'vue-router', 'pinia'],`);
    lines.push(`        dts: resolvePath('./src/types/auto-imports.d.ts'),`);
    lines.push(`        resolvers: [ElementPlusResolver(), IconsResolver()],`);
    lines.push(`      }),`);
    lines.push(`      Components({`);
    lines.push(`        dts: resolvePath('./src/types/components.d.ts'),`);
    lines.push(`        dirs: [resolvePath('./src/components')],`);
    lines.push(`        extensions: ['vue'],`);
    lines.push(`        deep: true,`);
    lines.push(`        resolvers: [ElementPlusResolver({ importStyle: 'sass' }), IconsResolver({ prefix: 'Icon' })],`);
    lines.push(`      }),`);
    lines.push(`      Icons({ autoInstall: true }),`);
    if (cfg.extras?.cesium) {
      lines.push(`      viteExternalsPlugin({ cesium: 'Cesium' }),`);
      lines.push(`      viteStaticCopy({`);
      lines.push(`        targets: [{`);
      lines.push(`          src: 'node_modules/cesium/Build/CesiumUnminified/Cesium.js',`);
      lines.push(`          dest: 'libs/cesium/',`);
      lines.push(`        }, ...['Assets', 'ThirdParty', 'Workers', 'Widgets'].map((item) => ({`);
      lines.push(`          src: \`node_modules/cesium/Build/CesiumUnminified/\${item}/*\`,`);
      lines.push(`          dest: \`libs/cesium/\${item}\`,`);
      lines.push(`        }))],`);
      lines.push(`      }),`);
      lines.push(`      insertHtml({ head: [h('script', { src: \`\${env['VITE_CESIUM_BASE_URL']}Cesium.js\` })] }),`);
    }
    lines.push(`      compress({ threshold: 10 * 1024 }),`);
    lines.push(`    ],`);
    lines.push(``);
    lines.push(`    resolve: {`);
    lines.push(`      alias: {`);
    lines.push(`        '@': resolvePath('./src'),`);
    lines.push(`        '~@': resolvePath('./src'),`);
    lines.push(`      },`);
    lines.push(`    },`);
    lines.push(`    css: {`);
    lines.push(`      preprocessorOptions: {`);
    lines.push(`        scss: { additionalData: \`@use "@/styles/variables.scss" as *;\` },`);
    lines.push(`      },`);
    if (cfg.extras?.pxToViewport?.enabled) {
      lines.push(`      postcss: { plugins: [`);
      lines.push(`        postcssPxToViewport({ unitToConvert: 'px', viewportWidth: ${cfg.extras.pxToViewport.viewportWidth ?? 1920}, viewportUnit: 'vw', unitPrecision: 5, propList: ['*'] }),`);
      lines.push(`      ] },`);
    }
    lines.push(`    },`);
    lines.push(`    build: {`);
    lines.push(`      chunkSizeWarningLimit: ${cfg.build?.chunkSizeWarningLimit ?? 1024 * 1024},`);
    lines.push(`      reportCompressedSize: false,`);
    lines.push(`      sourcemap: ${cfg.build?.sourcemap ?? false},`);
    lines.push(`      rollupOptions: {`);
    lines.push(`        output: {`);
    lines.push(`          chunkFileNames: 'assets/chunk-[hash].js',`);
    lines.push(`          entryFileNames: 'assets/entry-[hash].js',`);
    lines.push(`          assetFileNames: 'assets/asset-[hash][extname]',`);
    lines.push(`        },`);
    lines.push(`      },`);
    lines.push(`    },`);
    lines.push(`    assetsInclude: ['**/*.svg'],`);
    lines.push(`  };`);
    lines.push(`});`);
    return lines.join('\n');
  }

  /** 渲染 .env 内容（按 env 键值） */
  renderEnv(env: Record<string, string>): string {
    return Object.entries(env ?? {})
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');
  }

  private renderProxyRule(rule: ProxyRule): string[] {
    const out: string[] = [];
    const active = rule.targets.find((t) => t.name === rule.active) ?? rule.targets[0];
    out.push(`        ${JSON.stringify(rule.prefix)}: {`);
    out.push(`          // 可选环境：`);
    for (const t of rule.targets) {
      if (t.name !== active.name) out.push(`          // target: ${JSON.stringify(t.target)}, // ${t.name}`);
    }
    out.push(`          target: ${JSON.stringify(active.target)}, // ${active.name}`);
    out.push(`          changeOrigin: ${rule.changeOrigin ?? true},`);
    out.push(`          secure: ${rule.secure ?? false},`);
    if (rule.ws) out.push(`          ws: true, // 关键：启用 WebSocket 代理`);
    if (rule.rewrite) out.push(`          rewrite: (p) => p.replace(${JSON.stringify(rule.rewrite)}, ''),`);
    out.push(`        },`);
    return out;
  }
}
