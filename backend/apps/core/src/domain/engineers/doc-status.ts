import { VALIDITY_MONTHS, type DocStatus, type DocumentValidity } from '@app/contracts';

/**
 * ── 서류 신호등 판정 ──────────────────────────────────────────────────────
 * 대시보드의 "하수급사 제출서류 현황 585 / 3 / 4"가 나오는 자리다.
 * DB도 HTTP도 모르는 **순수 함수**로 둔 이유: 이 규칙이 틀리면 사람이 자격 없이
 * 현장에 들어간다. 테스트로 못을 박을 수 있어야 한다(doc-status.spec.ts).
 *
 * 판정 규칙 — **가장 나쁜 서류 하나가 그 사람의 상태를 결정한다**:
 *   요구 서류 중 하나라도 미제출·만료  → 🔴 action  (조치필요)
 *   그렇지 않고 하나라도 만료 임박      → 🟡 renewal (갱신준비)
 *   전부 유효                          → 🟢 normal  (정상)
 *
 * 최악값을 쓰는 이유: 서류 10개 중 9개가 멀쩡해도 신호수 교육이수증 하나가 만료면
 * 그 사람은 신호수로 못 선다. 평균을 내면 그 사실이 묻힌다.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** 현장이 요구하는 서류 한 건 */
export interface RequiredDoc {
  id: string;
  docName: string;
  validity: DocumentValidity;
  renewalWindowDays: number;
}

/** 기술인이 실제로 낸 서류 한 건 */
export interface SubmittedDoc {
  requiredDocId: string | null;
  docName: string;
  /** null이면 만료 없음(원본 서류) */
  expiresAt: string | null;
}

export interface DocEvaluation {
  status: DocStatus;
  /** 왜 이 상태인지 — 화면이 "무엇을 내야 하는지"를 보여줄 수 있어야 한다 */
  missing: string[];
  expired: string[];
  expiring: string[];
}

/** 요구 서류가 하나도 없으면 판정할 게 없다 → 정상으로 본다. */
export function evaluateDocStatus(
  required: RequiredDoc[],
  submitted: SubmittedDoc[],
  today: Date = new Date(),
): DocEvaluation {
  const result: DocEvaluation = { status: 'normal', missing: [], expired: [], expiring: [] };
  if (required.length === 0) return result;

  const todayMs = startOfDay(today).getTime();

  for (const req of required) {
    // 요구항목 id로 먼저 찾고, 없으면 서류명으로 — 현장 정의가 바뀌기 전에 낸 서류를 구제한다
    const doc =
      submitted.find((s) => s.requiredDocId === req.id) ??
      submitted.find((s) => s.requiredDocId === null && s.docName === req.docName);

    if (!doc) {
      result.missing.push(req.docName);
      continue;
    }
    // 만료 없는 서류(original)는 제출만 돼 있으면 통과
    if (doc.expiresAt === null) continue;

    const expiresMs = startOfDay(new Date(doc.expiresAt)).getTime();
    if (Number.isNaN(expiresMs)) {
      // 만료일이 깨진 값이면 통과시키지 않는다 — 조용히 🟢로 넘기는 게 최악이다
      result.missing.push(req.docName);
      continue;
    }

    if (expiresMs < todayMs) {
      result.expired.push(req.docName);
      continue;
    }
    const daysLeft = Math.floor((expiresMs - todayMs) / 86_400_000);
    if (daysLeft <= req.renewalWindowDays) result.expiring.push(req.docName);
  }

  if (result.missing.length || result.expired.length) result.status = 'action';
  else if (result.expiring.length) result.status = 'renewal';
  return result;
}

/**
 * 발급일 + 유효기간 → 만료일.
 * 저장 시점에 계산해 굳혀 둔다 — 조회할 때마다 계산하면 "만료 임박자 전원" 질의가
 * 인덱스를 못 타고 전체 스캔이 된다.
 */
export function calcExpiresAt(issuedAt: string | null, validity: DocumentValidity): string | null {
  const months = VALIDITY_MONTHS[validity];
  if (months === null || !issuedAt) return null;

  const d = new Date(issuedAt);
  if (Number.isNaN(d.getTime())) return null;

  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  // 1/31 + 1개월이 3/2가 되는 걸 막는다 — 월말로 당긴다
  if (d.getUTCDate() !== day) d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

function startOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
