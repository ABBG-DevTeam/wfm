import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api';

/**
 * ── 조회 범위(Scope) ──────────────────────────────────────────────────────
 * 컨텍스트 바에서 고르고 모든 화면이 읽는다. 전역 상태로 둔 이유: 가디언에서
 * 이 선택이 대시보드·진단관리·자료실에 전부 걸린다. 화면마다 로컬로 두면
 * 메뉴를 옮길 때마다 초기화된다.
 *
 * ⚠️ **고를 수 있는 건 현장·라인·분기 3개뿐이다.** (원본 확인)
 * 발주처·원도급사는 현장을 고르면 따라오는 파생 정보지, 사용자가 고르는 값이 아니다.
 *
 * **현장 목록은 실제 `GET /sites`에서 온다.** `scope.site`가 곧 현장 uuid다 —
 * 목록·대시보드가 이 값을 `?siteId=`로 그대로 넘긴다. 예전엔 목 문자열('s1')이라
 * `siteIdOfScope`로 변환했는데, 이제 변환이 필요 없다(그 함수는 호환용으로만 남긴다).
 * ─────────────────────────────────────────────────────────────────────────
 */
export interface Scope {
  /** 현장 uuid. ''이면 전체(관리자) 또는 아직 로드 전. */
  site: string;
  line: string;
  quarter: string;
}

/**
 * scope.site가 곧 site id다. 예전 목 매핑을 대체 — 이제 그대로 돌려준다.
 * (호출부를 한 번에 못 고치므로 시그니처만 유지한다.)
 */
export function siteIdOfScope(scope: Scope): string {
  return scope.site;
}

/** 현장에 딸린 발주처·원도급사·슬로건. 상단 읽기 카드에 쓴다. */
export interface SiteMeta {
  orderer: string;
  primeContractor: string;
  slogan: string;
}

/** GET /sites 응답 행(필요한 필드만). */
interface SiteRow {
  id: string;
  name: string;
  orderer: string | null;
  aboveContractorId: string | null;
}

interface ScopeContext {
  scope: Scope;
  setScope: (s: Scope) => void;
  /** 로드된 현장 원본 — 발주처 등 메타를 뽑을 때 쓴다 */
  meta: SiteMeta;
  loadingSites: boolean;
  options: {
    sites: { value: string; label: string }[];
    lines: { value: string; label: string }[];
    quarters: { value: string; label: string }[];
  };
}

const Ctx = createContext<ScopeContext | null>(null);

export function ScopeProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [sites, setSites] = useState<SiteRow[]>([]);
  const [lines, setLines] = useState<{ id: string; name: string }[]>([]);
  const [loadingSites, setLoadingSites] = useState(true);
  const [scope, setScope] = useState<Scope>({
    site: '',
    line: 'all',
    quarter: String(Math.floor(new Date().getMonth() / 3) + 1),
  });

  // 실제 현장 목록 로드. 첫 현장을 기본 선택한다(원본도 첫 현장으로 진입).
  useEffect(() => {
    let alive = true;
    api
      .get<{ rows: SiteRow[] }>('/sites?size=500&active=true')
      .then((page) => {
        if (!alive) return;
        setSites(page.rows ?? []);
        setScope((s) => (s.site || page.rows.length === 0 ? s : { ...s, site: page.rows[0].id }));
      })
      .catch(() => {
        // 현장 조회 실패는 치명적이지 않다 — 빈 목록으로 두고 화면이 안내한다
        if (alive) setSites([]);
      })
      .finally(() => alive && setLoadingSites(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setLines([]);
    setScope(s => s.line === 'all' ? s : { ...s, line: 'all' });
    if (scope.site) api.get<{ id: string; name: string }[]>(`/sites/${scope.site}/lines`)
      .then(rows => { if (alive) setLines(rows); })
      .catch(() => { if (alive) setLines([]); });
    return () => { alive = false; };
  }, [scope.site]);

  const meta = useMemo<SiteMeta>(() => {
    const cur = sites.find((s) => s.id === scope.site);
    return {
      orderer: cur?.orderer ?? '—',
      // 원도급사 이름 조인은 백엔드가 아직 안 준다(aboveContractorId만). 후속.
      primeContractor: '—',
      slogan: 'Proactive action is the key to safety',
    };
  }, [sites, scope.site]);

  const options = useMemo(
    () => ({
      sites: sites.map((s) => ({ value: s.id, label: s.name })),
      lines: [
        { value: 'all', label: t('context.allLines') },
        ...lines.map(line => ({ value: line.id, label: line.name })),
      ],
      quarters: [1, 2, 3, 4].map((q) => ({ value: String(q), label: t(`quarter.${q}`) })),
    }),
    [sites, lines, t],
  );

  return (
    <Ctx.Provider value={{ scope, setScope, meta, loadingSites, options }}>{children}</Ctx.Provider>
  );
}

/** 호환용 — Topbar가 metaOfScope(scope)를 부른다. 이제 컨텍스트의 meta를 쓰는 게 정확하지만
 *  시그니처를 유지하려고 남긴다. 실제 값은 useScope().meta가 정본. */
export function metaOfScope(_scope: Scope): SiteMeta {
  return { orderer: '—', primeContractor: '—', slogan: 'Proactive action is the key to safety' };
}

export function useScope(): ScopeContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useScope must be used within ScopeProvider.');
  return ctx;
}

/** Line and quarter apply to assessment scores; operational cards retain their own periods. */
export function dashboardQuery(scope: Scope): string {
  const query = new URLSearchParams({ siteId: scope.site, year: String(new Date().getFullYear()), quarter: scope.quarter });
  if (scope.line && scope.line !== 'all') query.set('lineId', scope.line);
  return query.toString();
}
