import {
  achievement,
  noAccidentDays,
  riskLevelOf,
  riskScore,
  round2,
  safetyGrade,
  safetyScore,
  summarize,
} from './scoring';

/**
 * 이 계산이 사람과 업체의 등급을 매긴다. 등급 경계와 소수 처리를 못 박아 둔다 —
 * 둘 다 조용히 틀리고, 틀린 채로 계약 평가에 쓰인다.
 */
describe('summarize — 소수 배점 합산', () => {
  it('가점·감점을 갈라 더한다', () => {
    const s = summarize([
      { plus: true, totalScore: 0.2 },
      { plus: true, totalScore: 0.15 },
      { plus: false, totalScore: 0.25 },
    ]);
    expect(s.merit).toBe(0.35);
    expect(s.demerit).toBe(0.25);
    expect(s.net).toBe(0.1);
  });

  it('**부동소수 오차가 새지 않는다** — 0.1 + 0.2는 0.30000000000000004가 아니다', () => {
    const s = summarize([
      { plus: true, totalScore: 0.1 },
      { plus: true, totalScore: 0.2 },
    ]);
    expect(s.merit).toBe(0.3);
  });

  it('빈 입력은 0', () => {
    expect(summarize([])).toEqual({ merit: 0, demerit: 0, net: 0 });
  });

  it('감점이 가점보다 크면 순점수가 음수다', () => {
    expect(summarize([{ plus: false, totalScore: 5 }]).net).toBe(-5);
  });
});

describe('safetyScore', () => {
  it('기준 100에서 감점을 빼고 가점을 더한다', () => {
    expect(safetyScore({ merit: 5, demerit: 12, net: -7 })).toBe(93);
  });

  it('0 아래로 내려가지 않는다', () => {
    expect(safetyScore({ merit: 0, demerit: 500, net: -500 })).toBe(0);
  });

  it('100을 넘지 않는다 — 가점만 쌓아 120점이 될 수는 없다', () => {
    expect(safetyScore({ merit: 50, demerit: 0, net: 50 })).toBe(100);
  });
});

describe('safetyGrade — 경계는 "이상"이다', () => {
  it.each([
    [100, 'A'],
    [90, 'A'], // 정확히 90은 A. "초과"로 두면 여기서 항의가 들어온다.
    [89.99, 'B'],
    [80, 'B'],
    [79.99, 'C'],
    [70, 'C'],
    [69.99, 'D'],
    [60, 'D'],
    [59.99, 'E'],
    [0, 'E'],
  ])('%p점 → %s', (score, grade) => {
    expect(safetyGrade(score as number)).toBe(grade);
  });
});

describe('riskScore — 안전점수와 방향이 반대다', () => {
  it('감점이 많을수록 위험도가 높다', () => {
    expect(riskScore({ merit: 0, demerit: 45, net: -45 })).toBe(45);
  });

  it('가점이 감점보다 많으면 위험도 0 (음수가 되지 않는다)', () => {
    expect(riskScore({ merit: 30, demerit: 10, net: 20 })).toBe(0);
  });

  it('안전한 현장이 빨갛게 뜨지 않는다', () => {
    expect(riskLevelOf({ merit: 30, demerit: 0, net: 30 })).toBe('good');
  });

  it.each([
    [0, 'good'],
    [19, 'good'],
    [20, 'caution'],
    [39, 'caution'],
    [40, 'alert'],
    [60, 'danger'],
    [80, 'severe'],
    [100, 'severe'],
  ])('위험도 %p → %s', (demerit, level) => {
    expect(riskLevelOf({ merit: 0, demerit: demerit as number, net: 0 })).toBe(level);
  });
});

describe('noAccidentDays', () => {
  const today = new Date('2026-07-27T00:00:00Z');

  it('기산일부터 오늘까지의 일수', () => {
    expect(noAccidentDays('2026-07-01', today)).toBe(26);
  });

  it('기산일이 없으면 0 — 집계 시작 전이다', () => {
    expect(noAccidentDays(null, today)).toBe(0);
  });

  it('오늘 기산이면 0일', () => {
    expect(noAccidentDays('2026-07-27', today)).toBe(0);
  });

  it('미래 날짜여도 음수가 되지 않는다', () => {
    expect(noAccidentDays('2027-01-01', today)).toBe(0);
  });

  it('깨진 날짜는 0', () => {
    expect(noAccidentDays('없음', today)).toBe(0);
  });
});

describe('achievement', () => {
  it('달성률 %', () => {
    expect(achievement(284, 365)).toBe(77.81);
  });

  it('목표가 0이면 0 — Infinity를 화면에 띄우지 않는다', () => {
    expect(achievement(10, 0)).toBe(0);
  });

  it('**100%를 넘겨서 돌려준다** — 초과 달성을 깎으면 그 사실이 사라진다', () => {
    expect(achievement(40, 30)).toBe(133.33);
  });
});

describe('round2', () => {
  it('소수 2자리로 자른다', () => {
    expect(round2(0.30000000000000004)).toBe(0.3);
    expect(round2(1 / 3)).toBe(0.33);
  });
});
