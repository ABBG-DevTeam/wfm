import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, clearToken, getToken, onSessionExpired, setToken, type AuthUser } from '@/api';

/**
 * ── 인증 상태 ─────────────────────────────────────────────────────────────
 * 토큰이 두 개다. **액세스 토큰(15분)**은 localStorage에 있고, **리프레시 토큰(14일)**은
 * httpOnly 쿠키라 이 코드가 아예 볼 수 없다 — 갱신은 `POST /auth/refresh`가 대신 한다.
 *
 * ⚠️ **JWT를 프론트에서 해석하지 않는다.** 만료·서명 검증은 게이트웨이의 일이고,
 * 프론트가 exp를 직접 읽으면 서버와 시계가 어긋날 때 갈린다. 대신 401이 오면
 * api.ts가 조용히 한 번 갱신하고, 그마저 실패할 때만 세션 종료를 알린다.
 *
 * **세션이 끝나면 상태까지 비운다.** 토큰만 지우면 라우트 가드(`isAuthenticated`)가
 * 옛 상태를 보고 화면을 계속 열어 둬서, 데이터만 안 나오는 상태로 남는다.
 *
 * 저장한 사용자 정보는 표시용일 뿐 — 권한 판단은 항상 서버가 한다(소속 기반).
 * ─────────────────────────────────────────────────────────────────────────
 */
const USER_KEY = 'wfm.user';

interface AuthContext {
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** 쿠키로 세션 복구를 시도하는 동안 true — 그 사이 로그인 화면을 띄우면 깜빡인다 */
  restoring: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  logoutAll: () => Promise<void>;
}

const Ctx = createContext<AuthContext | null>(null);

function loadUser(): AuthUser | null {
  // 토큰이 없으면 사용자 정보도 무효 — 둘이 어긋나면 토큰이 진실이다
  if (!getToken()) return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(loadUser);
  // 토큰이 없어도 쿠키가 살아 있을 수 있다 → 복구를 시도하는 동안은 판단을 미룬다
  const [restoring, setRestoring] = useState(() => !getToken());

  const remember = useCallback((result: AuthUser) => {
    const u: AuthUser = {
      userId: result.userId,
      orgId: result.orgId,
      email: result.email,
      role: result.role,
    };
    localStorage.setItem(USER_KEY, JSON.stringify(u));
    setUser(u);
  }, []);

  const forget = useCallback(() => {
    clearToken();
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await api.login(email, password);
      setToken(result.accessToken);
      remember(result);
    },
    [remember],
  );

  const logout = useCallback(() => {
    // 서버 세션(리프레시)을 먼저 끊는다. 응답을 기다리지 않는 이유: 네트워크가 끊겨도
    // 이 브라우저는 즉시 로그아웃돼야 한다. 서버 폐기는 게이트웨이가 쿠키로 처리한다.
    void api.logout().catch(() => undefined);
    forget();
  }, [forget]);

  const logoutAll = useCallback(async () => {
    await api.logoutAll().catch(() => undefined);
    forget();
  }, [forget]);

  // 액세스 토큰이 없는 상태로 들어왔을 때(15분 만료 후 새로고침·재방문) 쿠키로 세션을 되살린다.
  useEffect(() => {
    if (!restoring) return;
    let alive = true;
    api
      .restore()
      .then((result) => {
        if (!alive) return;
        if (result) remember(result);
        else forget();
      })
      .catch(() => alive && forget())
      .finally(() => alive && setRestoring(false));
    return () => {
      alive = false;
    };
  }, [restoring, remember, forget]);

  // 갱신까지 실패해 세션이 끝났을 때 — 상태를 비워 라우트 가드가 로그인 화면으로 보낸다
  useEffect(() => onSessionExpired(() => forget()), [forget]);

  const value = useMemo(
    () => ({ user, isAuthenticated: Boolean(user), restoring, login, logout, logoutAll }),
    [user, restoring, login, logout, logoutAll],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider.');
  return ctx;
}
