FROM node:22-bookworm
# 플러그인 메이커 컴파일용 JDK 21 + Maven (워커에서 사용, Paper 1.21 API 는 Java 21 필요)
COPY --from=eclipse-temurin:21-jdk /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk PATH=/opt/java/openjdk/bin:$PATH
RUN apt-get update && apt-get install -y --no-install-recommends maven && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages ./packages
COPY apps/web ./apps/web
COPY apps/worker ./apps/worker
COPY apps/bot ./apps/bot
COPY apps/ssh-gateway ./apps/ssh-gateway
COPY apps/mc-shield ./apps/mc-shield
COPY apps/tunnel ./apps/tunnel
RUN npm ci || npm install
ARG NEXT_PUBLIC_PORTONE_IMP_CODE=""
ARG NEXT_PUBLIC_ADSENSE_CLIENT=""
ARG NEXT_PUBLIC_ADSENSE_SLOT=""
RUN npm -w @aude/web run build
ENV NODE_ENV=production
