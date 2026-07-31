import type { Request, Response } from 'express';

/**
 * ── 리프레시 쿠키 ─────────────────────────────────────────────────────────
 * 리프레시 토큰은 **브라우저 JS가 못 읽는 곳**에 둔다(httpOnly). localStorage에 두면
 * XSS 한 번에 14일짜리 세션이 통째로 나간다 — 액세스 토큰(15분)과 위험이 다르다.
 *
 * 의존성을 하나 더 붙이지 않으려고 파싱·발급을 직접 한다(cookie-parser 불필요).
 * 이 파일이 쿠키에 관해 아는 유일한 곳이고, identity는 쿠키를 모른다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export const REFRESH_COOKIE = 'wfm.rt';

/**
 * 쿠키 경로를 인증 라우트로 **좁힌다**. 모든 요청에 리프레시 토큰이 실려 다니면
 * 그만큼 노출면이 넓어진다 — 필요한 라우트(login/refresh/logout)에만 간다.
 */
export function cookiePath(): string {
  const prefix = (process.env.API_PREFIX ?? 'api/v1').replace(/^\/|\/$/g, '');
  return prefix ? `/${prefix}/auth` : '/auth';
}

export function readRefreshCookie(req: Request): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === REFRESH_COOKIE) {
      return decodeURIComponent(part.slice(eq + 1).trim()) || undefined;
    }
  }
  return undefined;
}

/**
 * @param maxAgeSeconds identity가 알려 준 리프레시 수명. 쿠키와 토큰 수명을 따로 정하면
 *   한쪽만 살아남아 "쿠키는 있는데 서버가 거부하는" 상태가 된다.
 */
export function setRefreshCookie(
  req: Request,
  res: Response,
  token: string,
  maxAgeSeconds: number,
): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    // https 요청일 때만 Secure. 로컬 http에서 Secure를 켜면 브라우저가 쿠키를 **아예 저장하지
    // 않아** 갱신이 조용히 실패한다. NODE_ENV로 정하면 컨테이너가 production인 로컬에서 그 일이
    // 그대로 벌어져서, 프로토콜(x-forwarded-proto)로 판단한다. COOKIE_SECURE를 주면 그 값이 이긴다.
    secure: cookieSecure(req),
    // 프론트와 API가 같은 사이트면 lax로 충분하다. 도메인이 다르면 none+secure가 필요하다
    // (COOKIE_SAMESITE=none). lax인 채로 교차 사이트에 올리면 갱신이 조용히 실패한다.
    sameSite: cookieSameSite(),
    path: cookiePath(),
    maxAge: maxAgeSeconds * 1000,
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  });
}

/** 로그아웃 — 지울 때도 발급과 **같은 속성**을 줘야 브라우저가 같은 쿠키로 인식해 지운다. */
export function clearRefreshCookie(req: Request, res: Response): void {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: cookieSecure(req),
    sameSite: cookieSameSite(),
    path: cookiePath(),
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  });
}

function cookieSecure(req: Request): boolean {
  if (process.env.COOKIE_SECURE) return process.env.COOKIE_SECURE === 'true';
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  return (proto ?? req.protocol) === 'https';
}

function cookieSameSite(): 'lax' | 'strict' | 'none' {
  const v = (process.env.COOKIE_SAMESITE ?? 'lax').toLowerCase();
  return v === 'none' || v === 'strict' ? v : 'lax';
}
