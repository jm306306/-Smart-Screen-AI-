# 多阶段构建：Node 22 编译 → Nginx 运行
FROM node:22-alpine AS build
WORKDIR /app
# 国内网络使用镜像源，加速依赖安装
RUN npm config set registry https://registry.npmmirror.com
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
