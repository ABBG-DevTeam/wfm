/**
 * 시크릿 안전 기본값 가드.
 * 개발 편의를 위한 기본값(dev-secret)이 운영까지 새어 들어가면 인증이 통째로 뚫린다.
 * → 운영(NODE_ENV=production)에서는 기본값/약한 값이면 부팅을 막는다(fail-closed).
 */
export const DEV_JWT_SECRET = 'dev-secret-change-me';

/**
 * JWT 서명 키를 해석한다. gateway·identity가 동일하게 사용한다.
 * 운영에서 미설정·기본값·너무 짧은 값이면 즉시 에러로 부팅 중단.
 */
export function resolveJwtSecret(secret: string | undefined): string {
  const s = secret ?? DEV_JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (s === DEV_JWT_SECRET || s.length < 16)) {
    throw new Error(
      'FATAL: 운영에서는 JWT_SECRET를 강한 값으로 설정해야 합니다 ' +
        '(현재 미설정·기본값·16자 미만). 부팅을 중단합니다. ' +
        '생성 예: openssl rand -hex 32',
    );
  }
  return s;
}
