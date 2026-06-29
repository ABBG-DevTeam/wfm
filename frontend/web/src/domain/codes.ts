/**
 * ── 도메인 코드 (가디언 원본 값) ──────────────────────────────────────────
 * 추측이 아니라 원본 화면의 `<select>`·`<input type=radio>`에서 그대로 뽑은 값이다.
 * 근거·출처: docs/legacy-guardian/flows.md §5
 *
 * 각 코드는 `{ value, label }` 쌍이다 — value는 DB·API가 쓰고 label만 번역한다.
 * label에 한국어를 직접 넣지 않고 i18n 키를 쓰는 이유는 영문 화면 때문이다.
 * ─────────────────────────────────────────────────────────────────────────
 */

export interface Code {
  value: string;
  /** i18n 키 */
  key: string;
}

const code = (value: string, key: string): Code => ({ value, key });

/** 국적 */
export const NATIONALITIES: Code[] = [
  code('domestic', 'code.nationality.domestic'),
  code('foreign', 'code.nationality.foreign'),
];

/** 직위 — 현장 위계 */
export const POSITIONS: Code[] = [
  code('leader', 'code.position.leader'),
  code('skilled', 'code.position.skilled'),
  code('semiSkilled', 'code.position.semiSkilled'),
  code('helper', 'code.position.helper'),
  code('etc', 'code.position.etc'),
];

/**
 * 직무 — **직업 분류가 아니라 그 작업에서 맡은 안전 역할**이다.
 * 신호수·화기감시자·밀폐공간 작업 참여자처럼 위험작업 배치와 직결된다.
 */
export const DUTIES: Code[] = [
  code('manage', 'code.duty.manage'),
  code('workCommander', 'code.duty.workCommander'),
  code('attendant', 'code.duty.attendant'),
  code('signaler', 'code.duty.signaler'),
  code('guide', 'code.duty.guide'),
  code('controller', 'code.duty.controller'),
  code('fireWatch', 'code.duty.fireWatch'),
  code('hazardousGasA', 'code.duty.hazardousGasA'),
  code('confinedSpace', 'code.duty.confinedSpace'),
  code('etc', 'code.duty.etc'),
];

/**
 * 서류 상태 — 3색 신호등.
 * 가디언에 가입 승인 절차가 없는 대신 **이 상태로 현장 투입을 통제**한다.
 * 대시보드의 585 / 3 / 4가 이 값이다.
 */
export const DOC_STATUSES: Code[] = [
  code('action', 'code.docStatus.action'),
  code('renewal', 'code.docStatus.renewal'),
  code('normal', 'code.docStatus.normal'),
];

/** 서류상태 표시색 — 색만으로 전달하지 않고 항상 라벨과 함께 쓴다. */
export const DOC_STATUS_STYLE: Record<string, string> = {
  action: 'bg-red-500/15 text-red-700 dark:text-red-400',
  renewal: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  normal: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
};

/**
 * 진단 구분 — **개인/업체 × 가점/감점 4종**. 이 시스템의 뼈대다.
 * 현장마다 이 4종에 대응하는 진단표가 따로 배정된다(flows.md §2).
 */
export const EVL_STATUSES: Code[] = [
  code('IND_PLUS', 'code.evlStatus.indPlus'),
  code('IND_MINUS', 'code.evlStatus.indMinus'),
  code('COM_PLUS', 'code.evlStatus.comPlus'),
  code('COM_MINUS', 'code.evlStatus.comMinus'),
];

export const isIndividual = (evlStatus: string) => evlStatus.startsWith('IND_');
export const isPlus = (evlStatus: string) => evlStatus.endsWith('_PLUS');

/** 진단 승인 상태 4단계 */
export const APPROVAL_STATUSES: Code[] = [
  code('confirmed', 'code.approval.confirmed'),
  code('pending', 'code.approval.pending'),
  code('approved', 'code.approval.approved'),
  code('rejected', 'code.approval.rejected'),
];

export const APPROVAL_STYLE: Record<string, string> = {
  confirmed: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  approved: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  rejected: 'bg-red-500/15 text-red-700 dark:text-red-400',
};

/** VOC */
export const VOC_STATUSES: Code[] = [
  code('new', 'code.vocStatus.new'),
  code('received', 'code.vocStatus.received'),
  code('closed', 'code.vocStatus.closed'),
  code('canceled', 'code.vocStatus.canceled'),
];

export const VOC_CATEGORIES: Code[] = [
  code('systemError', 'code.vocCategory.systemError'),
  code('improvement', 'code.vocCategory.improvement'),
  code('inquiry', 'code.vocCategory.inquiry'),
  code('etc', 'code.vocCategory.etc'),
];

/** 기술인 검색 대상 — 체류자격·영문이름이 있는 건 외국인 비중이 크다는 뜻이다. */
export const ENGINEER_SEARCH_FIELDS: Code[] = [
  code('all', 'code.searchField.all'),
  code('visa', 'code.searchField.visa'),
  code('birthDate', 'code.searchField.birthDate'),
  code('phone', 'code.searchField.phone'),
  code('nameKo', 'code.searchField.nameKo'),
  code('nameEn', 'code.searchField.nameEn'),
];

/** 현장정보 검색 대상 */
export const FIELD_SEARCH_FIELDS: Code[] = [
  code('all', 'code.searchField.all'),
  code('siteCode', 'field.columns.code'),
  code('siteName', 'field.columns.name'),
  code('orderer', 'field.columns.orderer'),
  code('contractor', 'field.columns.contractor'),
];

/** 관리자 권한등급 */
export const MANAGER_ROLES: Code[] = [
  code('super', 'code.managerRole.super'),
  code('normal', 'code.managerRole.normal'),
  code('readonly', 'code.managerRole.readonly'),
];

/**
 * 외국인 체류자격 — 기술인 수정 화면의 `frgnr_status` 실제 값.
 * 건설현장 외국인력의 대표 비자 3종이다.
 */
export const VISA_STATUSES: Code[] = [
  code('E-9', 'code.visa.e9'),
  code('E-7-4', 'code.visa.e74'),
  code('H-2', 'code.visa.h2'),
];

/**
 * 제출서류 유효기간 — 현장 등록에서 서류를 정의할 때 쓴다.
 * 이 기간이 서류상태(🔴🟡🟢) 판정의 기준이 된다.
 */
export const DOCUMENT_TYPES: Code[] = [
  code('original', 'code.docType.original'),
  code('m1', 'code.docType.m1'),
  code('m3', 'code.docType.m3'),
  code('m6', 'code.docType.m6'),
  code('m12', 'code.docType.m12'),
  code('m18', 'code.docType.m18'),
  code('m24', 'code.docType.m24'),
  code('m36', 'code.docType.m36'),
];

/** 평가표 항목 분류 (가점 부문) — 평가표 상세의 `category_nm` select */
export const EVALUATION_CLASSES: Code[] = [
  code('handRaise', 'code.evlClass.handRaise'),
  code('stopWork', 'code.evlClass.stopWork'),
  code('riskAssessment', 'code.evlClass.riskAssessment'),
  code('emergencyDrill', 'code.evlClass.emergencyDrill'),
  code('award', 'code.evlClass.award'),
  code('improveSelf', 'code.evlClass.improveSelf'),
  code('improveSpecial', 'code.evlClass.improveSpecial'),
];

/** 이메일 도메인 — 업체 등록 폼의 email_type */
export const EMAIL_DOMAINS = [
  'direct', 'gmail.com', 'naver.com', 'hotmail.com', 'hanmail.net', 'nate.com',
] as const;

/** 재직 상태 */
export const WORK_STATUSES: Code[] = [
  code('active', 'code.workStatus.active'),
  code('leave', 'code.workStatus.leave'),
  code('retired', 'code.workStatus.retired'),
];


/**
 * ── 위험 경보 5단계 (원본 값) ─────────────────────────────────────────────
 * 가디언 대시보드 chart5의 `LEVELS` 배열에서 그대로 가져왔다.
 * 내가 앞서 임의로 넣었던 `안전/관심/주의/경계/심각`은 **틀렸다** — 아래가 정답이다.
 *
 * 색도 원본 값을 쓴다. 다만 **색만으로 단계를 전달하지 않는다** — 배지에 항상 라벨이 붙는다
 * (야외 직사광선·색약 대응).
 * ─────────────────────────────────────────────────────────────────────────
 */
export const RISK_LEVEL_VALUES = ['good', 'caution', 'alert', 'danger', 'severe'] as const;
export type RiskLevel = (typeof RISK_LEVEL_VALUES)[number];

/**
 * 위험 5단계 코드.
 *
 * ⚠️ **색은 여기 없다.** 이전엔 각 단계에 `color`를 박아 뒀는데, 그러면
 *  · 라이트/다크에서 같은 색을 쓰게 되고(다크에서 #A31312는 배경에 묻힌다)
 *  · 큰 면적용과 글자용을 구분할 수 없다(#FFBA07은 흰 배경에서 대비 1.71:1)
 * 색은 `domain/risk-colors.ts`가 모드·용도별로 관리한다(검증 근거도 거기 있다).
 */
export const RISK_LEVELS: (Code & { value: RiskLevel })[] = [
  { value: 'good', key: 'code.riskLevel.good' },
  { value: 'caution', key: 'code.riskLevel.caution' },
  { value: 'alert', key: 'code.riskLevel.alert' },
  { value: 'danger', key: 'code.riskLevel.danger' },
  { value: 'severe', key: 'code.riskLevel.severe' },
];

/** 위험도 점수(0~100, 높을수록 위험) → 5단계. 20점 구간으로 나눈다. */
export function toRiskLevel(score: number) {
  const i = Math.min(4, Math.floor(Math.max(0, score) / 20));
  return RISK_LEVELS[i];
}
