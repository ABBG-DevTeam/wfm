/**
 * ── 게이트웨이 API 클라이언트 ─────────────────────────────────────────────
 * 기본 주소는 `/api/v1`까지 포함한다 — 게이트웨이 프리픽스라 빠뜨리면 전부 404.
 *
 * **응답은 항상 봉투** `{ code, message, statusCode, payload? }`다(CLAUDE.md).
 * 그래서 프론트는 `message`(사람 문장)가 아니라 **`code`로 분기**한다 —
 * 언어가 바뀌어도 분기 로직이 안 바뀐다. `ApiError`가 그 code를 들고 온다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ??
  '/api/v1';

/** 토큰 키 — 앱 전체가 이 하나만 쓴다(앞서 'token'과 'wfm.token'이 갈려 있었다). */
export const TOKEN_KEY = 'wfm.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

/** 봉투 응답. payload 타입은 호출부가 지정한다. */
export interface Envelope<T> {
  code: string;
  message: string;
  statusCode: number;
  payload?: T;
}

/** 봉투의 code를 들고 오는 에러 — 화면은 이 code로 분기한다. */
export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * ── 세션 만료 통지 ────────────────────────────────────────────────────────
 * 토큰만 지우면 **화면은 로그인된 채로 남는다** — 라우트 가드는 React 상태를 보기 때문에,
 * 데이터만 안 나오고 로그인 화면으로 넘어가지 않는다(실제로 그 상태였다).
 * 그래서 세션이 끝나면 여기서 알리고 `AuthProvider`가 상태까지 비운다.
 */
type ExpiredHandler = (code: string) => void;
const expiredHandlers = new Set<ExpiredHandler>();

export function onSessionExpired(handler: ExpiredHandler): () => void {
  expiredHandlers.add(handler);
  return () => expiredHandlers.delete(handler);
}

function notifyExpired(code: string) {
  clearToken();
  for (const h of expiredHandlers) h(code);
}

async function rawFetch<T>(
  path: string,
  opts: RequestInit,
): Promise<{ res: Response; body: Envelope<T> }> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...opts,
      // 리프레시 토큰은 httpOnly 쿠키로 오간다 — credentials가 없으면 쿠키가 안 붙어
      // 갱신이 항상 실패한다(그리고 원인이 화면에 안 드러난다).
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers ?? {}),
      },
    });
  } catch {
    // 네트워크 단절 — 게이트웨이가 안 떠 있을 때. code로 구분해 화면이 안내한다.
    throw new ApiError('NETWORK_ERROR', 'network', 0);
  }

  const body: Envelope<T> = await res.json().catch(() => ({
    code: 'INVALID_RESPONSE',
    message: '',
    statusCode: res.status,
  }));
  return { res, body };
}

/**
 * 갱신 요청은 **한 번에 하나만** 날린다(single-flight).
 * 대시보드는 화면 하나가 API를 여러 개 부르는데, 만료 시점에 그게 동시에 401을 맞는다.
 * 각자 갱신하면 리프레시가 병렬로 회전하면서 서로를 "재사용"으로 만들어 세션이 통째로 폐기된다.
 */
let refreshing: Promise<string | null> | null = null;

function refreshOnce(): Promise<string | null> {
  if (!refreshing) {
    refreshing = rawFetch<LoginResult>('/auth/refresh', { method: 'POST' })
      .then(({ res, body }) => {
        if (!res.ok || !body.payload?.accessToken) return null;
        setToken(body.payload.accessToken);
        return body.payload.accessToken;
      })
      .catch(() => null)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

async function req<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const first = await rawFetch<T>(path, opts);
  let { res, body } = first;

  // 401 = 액세스 토큰 만료·무효. 쿠키에 살아 있는 리프레시가 있으면 조용히 갱신하고 한 번 재시도한다.
  // 갱신 경로 자체와 로그인은 제외 — 실패한 로그인을 갱신으로 되살리려 하면 안 된다.
  if (res.status === 401 && !path.startsWith('/auth/')) {
    const renewed = await refreshOnce();
    if (renewed) {
      ({ res, body } = await rawFetch<T>(path, opts));
    }
    if (!renewed || res.status === 401) {
      notifyExpired(body.code ?? 'AUTH_TOKEN_INVALID');
      throw new ApiError(body.code ?? 'UNKNOWN', body.message ?? '', 401);
    }
  }

  if (!res.ok) {
    throw new ApiError(body.code ?? 'UNKNOWN', body.message ?? '', res.status);
  }
  return body.payload as T;
}

// ── 인증 ────────────────────────────────────────────────────────────────

export interface AuthUser {
  userId: string;
  orgId: string;
  email: string;
  role: string;
}

export interface LoginResult extends AuthUser {
  accessToken: string;
}

export const api = {
  login: (email: string, password: string) =>
    req<LoginResult>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signup: (orgName: string, email: string, password: string) =>
    req<LoginResult>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ orgName, email, password }),
    }),

  /** 서버 세션 폐기 + 쿠키 삭제. 실패해도 화면은 로그아웃한다(멱등). */
  logout: () => req<{ revoked: number }>('/auth/logout', { method: 'POST' }),
  /** 전 기기 로그아웃 — 비밀번호 유출이 의심될 때. */
  logoutAll: () => req<{ revoked: number }>('/auth/logout-all', { method: 'POST' }),
  /**
   * 저장된 액세스 토큰 없이 쿠키만으로 세션을 되살린다(새로고침·재방문).
   * 성공하면 토큰이 저장되고 사용자 정보를 돌려준다.
   */
  restore: async (): Promise<LoginResult | null> => {
    const { res, body } = await rawFetch<LoginResult>('/auth/refresh', { method: 'POST' });
    if (!res.ok || !body.payload?.accessToken) return null;
    setToken(body.payload.accessToken);
    return body.payload;
  },

  get: <T>(path: string) => req<T>(path),
  post: <T>(path: string, data: unknown) =>
    req<T>(path, { method: 'POST', body: JSON.stringify(data) }),
  patch: <T>(path: string, data: unknown) =>
    req<T>(path, { method: 'PATCH', body: JSON.stringify(data) }),
  put: <T>(path: string, data: unknown) =>
    req<T>(path, { method: 'PUT', body: JSON.stringify(data) }),
  del: <T>(path: string) => req<T>(path, { method: 'DELETE' }),
};
