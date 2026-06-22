import * as Joi from 'joi';

/**
 * ── 환경변수 검증 스키마 ──────────────────────────────────────────────────
 * 설정 실수는 **부팅 때** 잡아야 한다. 안 그러면 첫 요청이 들어오는 새벽에
 * `undefined`가 DB URL로 들어가 있는 걸 발견하게 된다.
 *
 * 원칙:
 *  - 없으면 서비스가 성립 안 되는 값(DB URL 등)은 `required()`
 *  - 없어도 되는 부가 기능(Redis·S3)은 `optional()` + 런타임 graceful degrade
 *  - 기본값이 안전한 값은 `default()`
 * ─────────────────────────────────────────────────────────────────────────
 */

/**
 * 선택 문자열 값.
 *
 * `Joi.string().optional()`만 쓰면 안 된다 — docker-compose가 `${S3_BUCKET:-}` 형태로
 * **빈 문자열**을 넘기는데 Joi는 빈 문자열을 `optional`로 봐주지 않고 거부한다.
 * (미설정 = 빈 문자열이 정상 입력인 환경이므로 `allow('')`가 필요하다)
 */
const optionalString = () => Joi.string().allow('').optional();
const optionalUri = () => Joi.string().uri().allow('').optional();
const optionalBoolText = () => Joi.string().valid('true', 'false').allow('').optional();

/** 두 앱이 공통으로 쓰는 값. */
const base = {
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  LOG_LEVEL: Joi.string()
    .valid('trace', 'debug', 'info', 'warn', 'error', 'fatal')
    .default('info'),
  HTTP_PORT: Joi.number().port().default(3000),

  // JWT — gateway는 검증, identity는 발급. 값이 같아야 한다.
  // (운영에서 기본값/16자 미만이면 resolveJwtSecret이 부팅을 막는다 — secrets.ts)
  JWT_SECRET: Joi.string().default('dev-secret-change-me'),

  // 다국어 번역 JSON 경로 (기본: 프로세스 cwd의 i18n/)
  I18N_PATH: optionalString(),

  // Redis — 없으면 rate limit이 인메모리로, 캐시는 미적용으로 동작한다.
  REDIS_HOST: optionalString(),
  REDIS_PORT: Joi.number().port().default(6379),
  REDIS_PASSWORD: optionalString(),
};

/** 게이트웨이 전용. */
export const gatewayEnvSchema = Joi.object({
  ...base,
  API_PREFIX: Joi.string().allow('').default('api/v1'),
  API_TITLE: Joi.string().default('WFM 안전관리 API'),
  SWAGGER_ENABLED: optionalBoolText(),
  CORS_ORIGINS: optionalString(),
  BODY_LIMIT: Joi.string().default('20mb'),

  // 리프레시 쿠키 — 기본값은 NODE_ENV로 정해진다(운영이면 Secure).
  // 프론트와 API 도메인이 다르면 COOKIE_SAMESITE=none + COOKIE_SECURE=true가 필요하다.
  COOKIE_SECURE: optionalBoolText(),
  COOKIE_SAMESITE: Joi.string().valid('lax', 'strict', 'none').allow('').optional(),
  COOKIE_DOMAIN: optionalString(),

  IDENTITY_HTTP_URL: Joi.string().uri().default('http://localhost:3001'),
  CORE_HTTP_URL: Joi.string().uri().default('http://localhost:3002'),
}).unknown(true); // compose가 넣어 주는 무관한 변수까지 막을 이유는 없다

/** identity 전용. */
export const identityEnvSchema = Joi.object({
  ...base,
  DATABASE_URL: Joi.string().required(),
  GRPC_URL: Joi.string().default('0.0.0.0:50051'),

  // 토큰 수명. 액세스는 짧게(로그아웃·권한변경 반영 지연 = 이 값),
  // 리프레시는 길게(Redis 세션이 있어 언제든 끊을 수 있다).
  ACCESS_TOKEN_TTL: Joi.string().default('15m'),
  REFRESH_TOKEN_TTL_SECONDS: Joi.number().integer().min(60).default(14 * 24 * 3600),
}).unknown(true);

/** core(도메인) 전용. */
export const coreEnvSchema = Joi.object({
  ...base,
  DATABASE_URL: Joi.string().required(),
  IDENTITY_GRPC_URL: Joi.string().default('localhost:50051'),

  // 파일 저장소 — 없으면 파일 기능만 비활성(부팅은 된다).
  S3_ENDPOINT: optionalUri(),
  S3_REGION: Joi.string().default('kr-standard'),
  S3_BUCKET: optionalString(),
  S3_TEMP_BUCKET: optionalString(),
  S3_PREFIX: Joi.string().default('wfm'),
  S3_ACCESS_KEY_ID: optionalString(),
  S3_SECRET_ACCESS_KEY: optionalString(),
  S3_PUBLIC_BASE_URL: optionalUri(),
  S3_FORCE_PATH_STYLE: optionalBoolText(),

  // 대시보드 집계 캐시 TTL(초). 0이면 캐시 안 함.
  DASHBOARD_CACHE_TTL: Joi.number().min(0).default(60),

  FIELD_ENCRYPTION_KEY: optionalString(),
}).unknown(true);
