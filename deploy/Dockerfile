# Smart-Screen-AI · 服务端镜像
# 只打后端。前端是静态文件，由 nginx/对象存储发，不进 Node 进程。
#
# 构建：docker build -f deploy/Dockerfile -t ssai-server:1.0 .
# 运行：见 deploy/docker-compose.yml
#
# 为什么用 Node 22：数据库用的是内置 node:sqlite（DatabaseSync），
# Node 20 没有这个模块，起服务会直接报 "Cannot find module 'node:sqlite'"。

FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate
WORKDIR /app

# 先只拷清单，锁文件不变时这层能命中缓存，改代码不用重装依赖
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/core-schema/package.json packages/core-schema/
RUN pnpm install --frozen-lockfile

COPY . .
# 先构建被服务端引用的公共包，再构建服务端。
# 前端不在这里构建：Vite 构建峰值内存 >2G，2G 小机上会 OOM；前端在开发机/CI 执行
# `pnpm --filter @ssai/web build` 后把 apps/web/dist 发布到 nginx（见 docker-compose.yml 的 bind mount）。
RUN pnpm --filter @ssai/core-schema build \
 && pnpm --filter @ssai/server build

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
ENV SSAI_DATA_DIR=/var/lib/ssai
WORKDIR /app

# 依赖整包带过来（含 workspace 软链）；路径与构建阶段一致，软链才不会断
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server/node_modules ./apps/server/node_modules
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/server/package.json ./apps/server/package.json
# workspace 软链 node_modules/@ssai/core-schema → packages/core-schema，须一起拷过来
COPY --from=build /app/packages/core-schema ./packages/core-schema
# node_modules 里的 @ssai/core-schema 是指向 packages/ 的软链，包本体（含 dist）必须一起带过来
COPY --from=build /app/packages/core-schema ./packages/core-schema
COPY deploy ./deploy

# 不用 root 跑；数据目录归属它，容器重建后挂卷还在
RUN useradd -r -u 10001 -m ssai && mkdir -p /var/lib/ssai && chown -R ssai:ssai /var/lib/ssai /app
USER ssai

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/auth/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/server/dist/main.js"]
