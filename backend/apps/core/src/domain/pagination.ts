import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ToInt } from './query.util';

/**
 * ── 목록 조회 공통 규격 ───────────────────────────────────────────────────
 * 프론트 `ListPage`가 페이지네이션·검색·엑셀을 전부 이 모양에 맞춰 그린다.
 * 응답이 배열이 아니라 `{ rows, total, page, size }`인 이유: 총 건수를 모르면
 * 페이지 번호("1 … 4 5 [6] 7 … 112")를 그릴 수가 없다.
 *
 * `size` 상한을 500으로 막아 둔다 — 엑셀 내려받기가 전체를 요구하지만,
 * 무제한을 허용하면 한 번의 요청으로 DB를 통째로 긁어갈 수 있다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export class PageQuery {
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(500)
  size?: number = 20;

  /** 통합 검색어 — 리소스마다 어느 컬럼을 볼지 정한다 */
  @IsOptional()
  @IsString()
  keyword?: string;

  /** 검색 대상 컬럼 (원본의 `searchField` select) */
  @IsOptional()
  @IsString()
  searchField?: string;
}

export interface PageResult<T> {
  rows: T[];
  total: number;
  page: number;
  size: number;
}

/** TypeORM `findAndCount` 결과를 응답 규격으로. */
export function toPage<T>([rows, total]: [T[], number], q: PageQuery): PageResult<T> {
  return { rows, total, page: q.page ?? 1, size: q.size ?? 20 };
}

/** `findAndCount`에 넘길 skip/take. */
export function pageArgs(q: PageQuery) {
  const page = q.page ?? 1;
  const size = q.size ?? 20;
  return { skip: (page - 1) * size, take: size };
}
