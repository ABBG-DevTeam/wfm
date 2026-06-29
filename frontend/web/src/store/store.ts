import { useEffect, useState } from 'react';

/**
 * ── 세션 스토어 ───────────────────────────────────────────────────────────
 * 백엔드 API가 붙기 전까지 **저장이 실제로 반영되게** 하는 최소 저장소다.
 *
 * 왜 필요한가: 폼에서 저장을 누르면 목록으로 돌아가는데 방금 넣은 행이 없었다.
 * "저장했는데 아무 일도 없다"는 상태는 화면을 검토할 수 없게 만든다.
 *
 * sessionStorage를 쓴다 — 새로고침에는 남고, 탭을 닫으면 사라진다.
 * (localStorage면 목업 데이터가 영구히 쌓여 다음에 헷갈린다)
 *
 * API가 붙으면 이 파일을 지우고 `useQuery`류로 바꾸면 된다. 화면은
 * `useCollection(key, seed)` 시그니처만 보므로 호출부 수정이 적다.
 * ─────────────────────────────────────────────────────────────────────────
 */
const PREFIX = 'wfm.mock.';

/** 같은 컬렉션을 보는 컴포넌트들이 함께 갱신되도록 구독을 둔다. */
const listeners = new Map<string, Set<() => void>>();

function notify(key: string) {
  listeners.get(key)?.forEach((fn) => fn());
}

function read<T>(key: string, seed: T[]): T[] {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T[]) : seed;
  } catch {
    return seed;
  }
}

function write<T>(key: string, rows: T[]) {
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(rows));
  } catch {
    /* 저장 실패는 무시 — 목업이라 없어도 화면은 동작한다 */
  }
  notify(key);
}

export interface Entity {
  id: string;
}

/**
 * 컬렉션 하나를 읽고 쓴다.
 *
 *   const { rows, insert, update, remove } = useCollection('sites', SEED);
 */
export function useCollection<T extends Entity>(key: string, seed: T[]) {
  const [rows, setRows] = useState<T[]>(() => read(key, seed));

  useEffect(() => {
    const fn = () => setRows(read(key, seed));
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(fn);
    return () => {
      listeners.get(key)!.delete(fn);
    };
    // seed는 최초 1회만 의미가 있다 — 배열 리터럴이 매 렌더 새로 만들어져도 재구독하지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    rows,
    find: (id: string) => rows.find((r) => r.id === id),
    /** 새 행을 맨 앞에 넣는다 — 목록이 최신순이라 방금 넣은 게 바로 보여야 한다 */
    insert: (row: Omit<T, 'id'> & { id?: string }) => {
      const next = [{ ...row, id: row.id ?? crypto.randomUUID() } as T, ...read(key, seed)];
      write(key, next);
    },
    update: (id: string, patch: Partial<T>) => {
      write(
        key,
        read(key, seed).map((r) => (r.id === id ? { ...r, ...patch } : r)),
      );
    },
    remove: (id: string) => {
      write(
        key,
        read(key, seed).filter((r) => r.id !== id),
      );
    },
  };
}

/** 저장 성공 안내를 다음 화면에서 한 번 보여주기 위한 임시 값. */
export function flash(message: string) {
  sessionStorage.setItem(PREFIX + 'flash', message);
}

export function takeFlash(): string | null {
  const v = sessionStorage.getItem(PREFIX + 'flash');
  if (v) sessionStorage.removeItem(PREFIX + 'flash');
  return v;
}
