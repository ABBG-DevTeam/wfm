import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/api';

/**
 * ── 목록 조회 훅 ──────────────────────────────────────────────────────────
 * 백엔드의 페이지네이션 응답 `{ rows, total, page, size }`를 받아 화면에 준다.
 *
 * **한 번에 넉넉히(size=500) 받아 온다.** 그러면 `ListPage`의 클라이언트
 * 검색·페이지네이션·CSV가 그대로 동작해서 화면 코드를 안 고쳐도 된다.
 * (백엔드 size 상한이 500이다. 그보다 커지면 서버 페이징으로 바꾼다 — 그때
 *  `ListPage`에 page/keyword를 쿼리로 넘기는 작업이 필요하다.)
 *
 * 파라미터가 바뀌면(현장 선택 등) 자동으로 다시 부른다. 응답 순서 뒤집힘을
 * `reqId`로 막는다 — 느린 요청이 빠른 요청보다 늦게 도착해 옛 데이터로 덮는 걸 방지.
 * ─────────────────────────────────────────────────────────────────────────
 */
export interface Page<T> {
  rows: T[];
  total: number;
  page: number;
  size: number;
}

export interface ListState<T> {
  rows: T[];
  total: number;
  loading: boolean;
  /** ApiError code — 화면이 이 code로 안내를 고른다 */
  errorCode: string | null;
  reload: () => void;
}

/** params는 쿼리스트링으로 붙는다. undefined·''·null 값은 뺀다(빈 필터가 400을 만들지 않게). */
export function useList<T>(
  path: string,
  params: Record<string, string | number | undefined | null> = {},
): ListState<T> {
  const [state, setState] = useState<{ rows: T[]; total: number; loading: boolean; errorCode: string | null }>({
    rows: [],
    total: 0,
    loading: true,
    errorCode: null,
  });

  // 파라미터를 문자열로 굳혀 의존성으로 쓴다 — 객체 참조가 매 렌더 바뀌어도 재요청 안 하게
  const qs = buildQuery({ size: 500, ...params });
  const reqId = useRef(0);

  const load = useCallback(() => {
    const id = ++reqId.current;
    setState((s) => ({ ...s, loading: true, errorCode: null }));
    api
      .get<Page<T>>(`${path}${qs}`)
      .then((page) => {
        if (id !== reqId.current) return; // 더 최근 요청이 있으면 이 응답은 버린다
        setState({ rows: page.rows ?? [], total: page.total ?? 0, loading: false, errorCode: null });
      })
      .catch((err) => {
        if (id !== reqId.current) return;
        const code = err instanceof ApiError ? err.code : 'UNKNOWN';
        setState({ rows: [], total: 0, loading: false, errorCode: code });
      });
  }, [path, qs]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, reload: load };
}

/** 단건 조회 — 상세 화면용. */
export function useOne<T>(path: string | null): {
  data: T | null;
  loading: boolean;
  errorCode: string | null;
  reload: () => void;
} {
  const [state, setState] = useState<{ data: T | null; loading: boolean; errorCode: string | null }>({
    data: null,
    loading: Boolean(path),
    errorCode: null,
  });
  const reqId = useRef(0);

  const load = useCallback(() => {
    if (!path) {
      setState({ data: null, loading: false, errorCode: null });
      return;
    }
    const id = ++reqId.current;
    setState((s) => ({ ...s, loading: true, errorCode: null }));
    api
      .get<T>(path)
      .then((data) => {
        if (id !== reqId.current) return;
        setState({ data, loading: false, errorCode: null });
      })
      .catch((err) => {
        if (id !== reqId.current) return;
        setState({ data: null, loading: false, errorCode: err instanceof ApiError ? err.code : 'UNKNOWN' });
      });
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, reload: load };
}

/**
 * ── 배열 응답 조회 훅 ─────────────────────────────────────────────────────
 * 페이지 봉투가 아니라 **평평한 배열**을 주는 엔드포인트용
 * (`/sites/:id/lines`, `/diagnostics/lookup/*`, `/engineers/search`).
 * `useList`는 `payload.rows`를 꺼내므로 이런 배열엔 못 쓴다.
 *
 * `path`가 null이면 조회를 건너뛴다 — 진단 등록의 연쇄 조회처럼 상위 선택이
 * 아직 없으면 하위를 아예 부르지 않게 하려는 것이다.
 */
export function useArray<T>(
  path: string | null,
  params: Record<string, string | number | undefined | null> = {},
): { rows: T[]; loading: boolean; errorCode: string | null; reload: () => void } {
  const [state, setState] = useState<{ rows: T[]; loading: boolean; errorCode: string | null }>({
    rows: [],
    loading: Boolean(path),
    errorCode: null,
  });
  const qs = buildQuery(params);
  const reqId = useRef(0);

  const load = useCallback(() => {
    if (!path) {
      setState({ rows: [], loading: false, errorCode: null });
      return;
    }
    const id = ++reqId.current;
    setState((s) => ({ ...s, loading: true, errorCode: null }));
    api
      .get<T[]>(`${path}${qs}`)
      .then((rows) => {
        if (id !== reqId.current) return;
        setState({ rows: rows ?? [], loading: false, errorCode: null });
      })
      .catch((err) => {
        if (id !== reqId.current) return;
        setState({ rows: [], loading: false, errorCode: err instanceof ApiError ? err.code : 'UNKNOWN' });
      });
  }, [path, qs]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, reload: load };
}

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
