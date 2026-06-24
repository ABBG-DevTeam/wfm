import { useTranslation } from 'react-i18next';
import type { Code } from '@/domain/codes';
import { cn } from '@/lib/utils';

/**
 * 목록 화면의 전용 필터 셀렉트.
 *
 * 가디언 목록은 화면마다 필터가 다르다(기술인 6종, 진단 4종, 자료실 2종…).
 * 필터마다 "전체" 옵션을 손으로 넣으면 반드시 빠뜨리는 화면이 생기므로 여기서 강제한다.
 *
 * 라벨은 i18n 키로만 받는다 — 옵션 텍스트도 번역 대상이다.
 */
export default function FilterSelect({
  label,
  value,
  options,
  onChange,
  className,
}: {
  /** i18n 키 (filter.*) */
  label: string;
  value: string;
  options: Code[];
  onChange: (v: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const labelText = t(label);

  return (
    <label className="flex items-center gap-1.5">
      <span className="text-muted-foreground shrink-0 text-xs">{labelText}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'bg-card focus:border-ring focus:ring-ring/15 h-9 rounded-lg border px-2 text-xs outline-none transition focus:ring-2',
          className,
        )}
      >
        {/* "전체"는 항상 첫 옵션 — 화면마다 다르게 만들지 않는다 */}
        <option value="">{t('filter.allOf', { label: labelText })}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {t(o.key)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** 코드값 → 번역된 라벨. 표 셀에서 쓴다. */
export function useCodeLabel() {
  const { t } = useTranslation();
  return (codes: Code[], value: string | null | undefined) => {
    if (!value) return '—';
    const hit = codes.find((c) => c.value === value);
    return hit ? t(hit.key) : value;
  };
}

/** 상태 배지 — 색 + 라벨을 항상 함께 (색만으로 전달하지 않는다). */
export function StatusBadge({
  codes,
  value,
  styleMap,
}: {
  codes: Code[];
  value: string;
  styleMap: Record<string, string>;
}) {
  const { t } = useTranslation();
  const hit = codes.find((c) => c.value === value);
  return (
    <span
      className={cn(
        'inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold',
        styleMap[value] ?? 'bg-secondary text-muted-foreground',
      )}
    >
      {hit ? t(hit.key) : value}
    </span>
  );
}
