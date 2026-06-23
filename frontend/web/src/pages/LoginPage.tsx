import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Loader2, Lock, ShieldCheck, User } from 'lucide-react';

import { ApiError } from '@/api';
import { useAuth } from '@/console/auth';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';

/**
 * ── 로그인 ────────────────────────────────────────────────────────────────
 * 원본 가디언 `/admin/login`의 구조를 따랐다: 중앙 정렬 브랜드 카드 +
 * 아이디/비밀번호 + "아이디 저장" 체크박스.
 *
 * ⚠️ 원본은 `id`로 로그인하지만 우리 백엔드(identity)는 **이메일**로 인증한다.
 * 프론트는 우리 백엔드에 붙으므로 필드를 이메일로 둔다 — 시각은 원본, 값은 실제.
 *
 * **에러는 code로 분기한다**(CLAUDE.md). `AUTH_INVALID_CREDENTIALS`면 자격증명 안내,
 * `NETWORK_ERROR`면 서버 연결 안내 — 서버 문장을 그대로 띄우지 않는다.
 * ─────────────────────────────────────────────────────────────────────────
 */
const SAVED_EMAIL_KEY = 'wfm.savedEmail';

export default function LoginPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { login, isAuthenticated } = useAuth();

  const [email, setEmail] = useState(() => localStorage.getItem(SAVED_EMAIL_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [saveId, setSaveId] = useState(() => Boolean(localStorage.getItem(SAVED_EMAIL_KEY)));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 이미 로그인돼 있으면 대시보드로 (로그인 화면을 다시 볼 이유가 없다)
  useEffect(() => {
    if (isAuthenticated) nav('/', { replace: true });
  }, [isAuthenticated, nav]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError(t('login.error.empty'));
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
      // 아이디 저장 — 이메일만 저장한다. 비밀번호는 절대 저장하지 않는다.
      if (saveId) localStorage.setItem(SAVED_EMAIL_KEY, email.trim());
      else localStorage.removeItem(SAVED_EMAIL_KEY);
      nav('/', { replace: true });
    } catch (err) {
      // code로 분기 — 사람 문장(서버 message)을 그대로 쓰지 않는다
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(
        code === 'AUTH_INVALID_CREDENTIALS' || code === 'AUTH_USER_NOT_FOUND'
          ? t('login.error.invalid')
          : code === 'NETWORK_ERROR'
            ? t('login.error.network')
            : code === 'TOO_MANY_REQUESTS'
              ? t('login.error.tooMany')
              : t('login.error.unknown'),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-background relative flex min-h-screen items-center justify-center p-4">
      {/* Upper-right display controls. */}
      <div className="absolute right-4 top-4 flex items-center gap-1">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-sm">
        {/* 브랜드 */}
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <span className="bg-primary/10 grid size-12 place-items-center rounded-2xl">
            <ShieldCheck className="text-primary size-7" aria-hidden />
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-tight">{t('brand.name')}</h1>
            <p className="text-muted-foreground text-xs">{t('brand.console')}</p>
          </div>
        </div>

        {/* 카드 */}
        <form onSubmit={submit} className="panel flex flex-col gap-4 p-6">
          <div className="text-center">
            <h2 className="text-sm font-bold">{t('login.title')}</h2>
            <p className="text-muted-foreground mt-1 text-xs">{t('login.subtitle')}</p>
          </div>

          {error && (
            <p
              role="alert"
              className="border-destructive/30 bg-destructive/10 text-destructive flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}

          <label className="flex flex-col">
            <span className="field-label">{t('login.email')}</span>
            <span className="relative">
              <User className="text-muted-foreground pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2" aria-hidden />
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('login.emailPlaceholder')}
                className="field pl-8"
                autoFocus={!email}
              />
            </span>
          </label>

          <label className="flex flex-col">
            <span className="field-label">{t('login.password')}</span>
            <span className="relative">
              <Lock className="text-muted-foreground pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2" aria-hidden />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('login.passwordPlaceholder')}
                className="field pl-8"
                autoFocus={Boolean(email)}
              />
            </span>
          </label>

          {/* 아이디 저장 — 원본의 save_id 체크박스 */}
          <label className="flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={saveId}
              onChange={(e) => setSaveId(e.target.checked)}
              className="accent-primary size-3.5"
            />
            <span className="text-muted-foreground text-xs">{t('login.saveId')}</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className={cn(
              'bg-primary text-primary-foreground hover:bg-primary-hover mt-1 flex h-[var(--control-h)] items-center justify-center gap-2 rounded-md text-sm font-semibold transition disabled:opacity-60',
            )}
          >
            {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t('login.submit')}
          </button>
        </form>

        <p className="text-muted-foreground mt-4 text-center text-2xs">{t('login.footer')}</p>
      </div>
    </div>
  );
}
