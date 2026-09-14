import { useEffect, useState } from 'react';

/**
 * ── 외부 연동 (날씨 · 고용노동부 RSS) ─────────────────────────────────────
 * 원본 가디언 대시보드 상단에 실제로 붙어 있는 두 외부 소스다.
 * 트래픽 인터셉트로 확인한 실제 엔드포인트·응답 구조에 맞췄다:
 *   GET /api/weather              → 실시간 기상
 *   GET /api/rss/moel/latest      → 고용노동부 최신 공지 (Breaking News 티커의 소스)
 *
 * ⚠️ 지금은 예시값이다. `VITE_API_BASE`가 붙으면 fetch로 교체하면 된다 —
 * 아래 타입이 원본 응답과 1:1이라 화면은 안 고쳐도 된다.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** GET /api/weather 응답 (실제 필드명) */
export interface Weather {
  stationName: string;
  tm: string; // 관측 시각 "2026-07-28 16:00"
  ta: number; // 기온 ℃
  hm: number; // 습도 %
  ws: number; // 풍속 m/s
  /** 체감온도 — 원본은 별도 계산해 표시. ta·ws·hm로 근사한다. */
  feelsLike: number;
}

/** GET /api/rss/moel/latest 응답 (실제 필드명) */
export interface MoelNotice {
  title: string;
  date: string; // "2026-07-22 15:33:06"
  link: string;
}

const SAMPLE_WEATHER: Weather = {
  stationName: 'Seoul (sample)',
  tm: '2026-07-28 16:00',
  ta: 29.8,
  hm: 76,
  ws: 6.8,
  feelsLike: 29.0,
};

const SAMPLE_MOEL: MoelNotice[] = [
  {
    title: 'Sample notice: Review the site safety checklist before work',
    date: '2026-07-22 15:33:06',
    link: '#',
  },
  {
    title: 'Sample notice: Check fall protection before working at height',
    date: '2026-07-18 09:10:00',
    link: '#',
  },
  {
    title: 'Sample notice: Keep safety training records up to date',
    date: '2026-07-11 14:02:00',
    link: '#',
  },
];

const BASE = import.meta.env.VITE_API_BASE as string | undefined;

async function safeJson<T>(path: string, fallback: T): Promise<T> {
  if (!BASE) return fallback; // API 미연결 — 예시값
  try {
    const res = await fetch(`${BASE}${path}`, { credentials: 'include' });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    // 날씨·RSS는 없어도 대시보드가 돌아가야 한다 — 실패는 삼키고 예시값
    return fallback;
  }
}

export function useWeather(): Weather {
  const [w, setW] = useState<Weather>(SAMPLE_WEATHER);
  useEffect(() => {
    void safeJson('/api/weather', SAMPLE_WEATHER).then((value) => {
      setW(value && typeof value.stationName === 'string' &&
        !/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u.test(value.stationName) &&
        Number.isFinite(value.ta) && Number.isFinite(value.feelsLike)
        ? value : SAMPLE_WEATHER);
    });
  }, []);
  return w;
}

export function useMoelNotices(): MoelNotice[] {
  const [n, setN] = useState<MoelNotice[]>(SAMPLE_MOEL);
  useEffect(() => {
    void safeJson('/api/rss/moel/latest', SAMPLE_MOEL).then((r) => {
      const notices = (Array.isArray(r) ? r : [r]).filter((notice) =>
        notice && typeof notice.title === 'string' &&
        !/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u.test(notice.title));
      setN(notices.length ? notices : SAMPLE_MOEL);
    });
  }, []);
  return n;
}
