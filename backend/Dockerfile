# 세 앱(gateway/identity/core)이 같은 모노레포를 공유하므로 하나의 Dockerfile을
# APP 빌드인자로 파라미터화한다. docker-compose에서 APP=gateway / identity / core로 빌드.
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
ARG APP
RUN npx nest build ${APP}

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ARG APP
ENV APP=${APP}
COPY package*.json ./
RUN npm install --omit=dev
# 빌드 산출물
COPY --from=build /app/dist ./dist
# 런타임에 필요한 .proto 계약 파일 (gRPC가 부팅 때 읽는다)
COPY --from=build /app/libs/contracts/identity.proto ./libs/contracts/identity.proto
# 다국어 번역 JSON — webpack 번들에 안 실리므로 파일로 복사해야 한다.
# nestjs-i18n이 process.cwd()/i18n 에서 읽는다 (I18N_PATH로 재지정 가능).
COPY --from=build /app/i18n ./i18n
CMD ["sh", "-c", "node dist/apps/$APP/main.js"]
