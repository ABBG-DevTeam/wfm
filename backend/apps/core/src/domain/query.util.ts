import { Transform } from 'class-transformer';
import { Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';

/**
 * 쿼리스트링 boolean 변환.
 *
 * `@Type(() => Boolean)`을 쓰면 안 된다 — Boolean('false')는 **true**라서
 * `?active=false`가 조용히 반대로 동작한다. 문자열을 명시적으로 비교한다.
 */
export const ToBoolean = () =>
  Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return value; // 그 외 값은 그대로 넘겨 @IsBoolean이 400으로 잡게 한다
  });

/** 쿼리스트링 정수 변환 (빈 값은 undefined로). */
export const ToInt = () =>
  Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    const n = Number(value);
    return Number.isInteger(n) ? n : value;
  });

/**
 * from/to 기간 필터를 TypeORM where 조각으로. 한쪽만 줘도, 둘 다 없어도 동작한다.
 *
 * where에 undefined를 넣으면 TypeORM이 그 조건을 **통째로 무시**해서 전체가 새어나간다.
 * 그래서 조건 자체를 만들지 않는 방식으로 분기한다. (모든 목록 API가 이걸 쓴다)
 */
export function dateRange<T>(field: string, from?: T, to?: T): Record<string, unknown> {
  if (from !== undefined && to !== undefined) return { [field]: Between(from, to) };
  if (from !== undefined) return { [field]: MoreThanOrEqual(from) };
  if (to !== undefined) return { [field]: LessThanOrEqual(to) };
  return {};
}
