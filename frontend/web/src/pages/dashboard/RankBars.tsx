import { palette, type Mode } from '@/charts/tokens';
import { cn } from '@/lib/utils';

export interface RankItem {
  name: string;
  value: number;
  grade?: 'A' | 'B' | 'C' | 'D' | 'E';
}

/**
 * 순위 막대 — 하수급사 가점/감점/총점, 협력사별 장비 수.
 *
 * ECharts를 쓰지 않고 HTML로 그렸다. 이유:
 *  - 이름·값이 **항상 직접 라벨**로 보여야 한다(색 대비가 낮아도 읽힌다)
 *  - 순위 목록은 텍스트로 존재해야 스크린리더·복사·검색이 된다
 *  - 5~10행짜리 가로 막대에 차트 엔진은 과하다
 *
 * 색은 **크기(순차 램프)** 를 나타낼 뿐 엔티티를 구분하지 않는다 — 순위가 바뀌어도
 * 같은 업체가 다른 색이 되는 일이 없도록 값 기준으로만 칠한다.
 */
export function RankBars({
  mode,
  items,
  unit,
  tone = 'default',
  showGrade,
}: {
  mode: Mode;
  items: RankItem[];
  unit: string;
  /** 감점처럼 '클수록 나쁜' 지표는 경고색 계열로 */
  tone?: 'default' | 'critical';
  showGrade?: boolean;
}) {
  const p = palette(mode);
  const max = Math.max(...items.map((i) => i.value), 1);

  return (
    <ol className="flex flex-col gap-2">
      {items.map((item, i) => {
        const pct = Math.round((item.value / max) * 100);
        const color =
          tone === 'critical'
            ? i === 0
              ? p.status.critical
              : p.status.serious
            : p.sequential[Math.max(0, p.sequential.length - 1 - i)];

        return (
          <li key={item.name} className="grid grid-cols-[1.25rem_1fr_auto] items-center gap-2">
            <span className="text-muted-foreground text-[11px] tabular-nums">{i + 1}</span>

            <div className="min-w-0">
              <div className="mb-1 flex items-center gap-1.5">
                <span className="truncate text-xs font-medium">{item.name}</span>
                {showGrade && item.grade && (
                  <span className="text-muted-foreground rounded border px-1 text-[10px] font-bold">
                    {item.grade}
                  </span>
                )}
              </div>
              {/* 막대 — 얇게, 데이터 끝만 라운드, 트랙은 물러남 */}
              <div
                className="h-2 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: p.chrome.grid }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </div>
            </div>

            <span className={cn('text-xs font-semibold tabular-nums')}>
              {item.value}
              <span className="text-muted-foreground ml-0.5 text-[10px] font-normal">{unit}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
