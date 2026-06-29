/**
 * ── 도메인 공통 코드 (제품마다 갈아끼우는 파일) ────────────────────────────
 * gateway(외부 API 스펙·검증)와 core(도메인·DB)가 **같은 열거값**을 봐야 하므로
 * 계약(libs/contracts)에 둔다. 한쪽만 고치면 400/500이 나는 종류의 값들.
 *
 * ⚠️ **이 파일의 값은 프론트 `frontend/web/src/domain/codes.ts`와 1:1로 같아야 한다.**
 * 그 파일은 원본 가디언 화면의 `<select>`·`<radio>`에서 뽑은 실제 값이고,
 * 화면이 스펙이므로 백엔드가 화면을 따라간다. 한쪽만 바꾸면 필터가 조용히 빈 결과를 준다.
 * 근거·출처: docs/legacy-guardian/flows.md §5
 *
 * 포크(다른 제품)할 때는 이 파일의 내용만 통째로 갈아끼운다. 파일 이름·위치는 유지.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** 업체 구분 — 원도급사(above) / 하수급사(under) */
export const CONTRACTOR_TYPES = ['above', 'under'] as const;
export type ContractorType = (typeof CONTRACTOR_TYPES)[number];

/** 국적 */
export const NATIONALITIES = ['domestic', 'foreign'] as const;
export type Nationality = (typeof NATIONALITIES)[number];

/**
 * 외국인 체류자격 — 기술인 수정 화면 `frgnr_status`의 실제 값.
 * 건설현장 외국인력의 대표 비자 3종.
 */
export const VISA_STATUSES = ['E-9', 'E-7-4', 'H-2'] as const;
export type VisaStatus = (typeof VISA_STATUSES)[number];

/** 직위 — 현장 위계 */
export const POSITIONS = ['leader', 'skilled', 'semiSkilled', 'helper', 'etc'] as const;
export type Position = (typeof POSITIONS)[number];

/**
 * 직무 — **직업 분류가 아니라 그 작업에서 맡은 안전 역할**이다.
 * 신호수·화기감시자·밀폐공간 작업자처럼 위험작업 배치와 직결된다.
 * 현장의 "직무별 필수서류" 정의가 이 값을 키로 쓴다.
 */
export const DUTIES = [
  'manage', // 관리
  'workCommander', // 작업지휘자
  'attendant', // 입회자
  'signaler', // 신호수
  'guide', // 유도자
  'controller', // 통제자
  'fireWatch', // 화기감시자
  'hazardousGasA', // 가스케미칼 A급
  'confinedSpace', // 밀폐공간
  'etc',
] as const;
export type Duty = (typeof DUTIES)[number];

/** 재직 상태 */
export const WORK_STATUSES = ['active', 'leave', 'retired'] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

/**
 * 서류 상태 — 3색 신호등. **파생값이지 입력값이 아니다**
 * (제출서류의 만료일로 계산한다 — domain/engineers/doc-status.ts).
 * 가디언에 가입 승인 절차가 없는 대신 이 상태로 현장 투입을 통제한다.
 */
export const DOC_STATUSES = [
  'action', // 🔴 조치필요 — 미제출이거나 만료됨
  'renewal', // 🟡 갱신준비 — 만료 임박
  'normal', // 🟢 정상
] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

/**
 * 제출서류 유효기간 — 현장 등록에서 직무별 필수서류를 정의할 때 쓴다.
 * 이 값이 서류상태(🔴🟡🟢) 판정의 기준이 된다. `m<개월수>` 형식.
 */
export const DOCUMENT_VALIDITIES = [
  'original', // 원본(만료 없음)
  'm1',
  'm3',
  'm6',
  'm12',
  'm18',
  'm24',
  'm36',
] as const;
export type DocumentValidity = (typeof DOCUMENT_VALIDITIES)[number];

/** 유효기간 코드 → 개월 수. `original`은 만료가 없어 null. */
export const VALIDITY_MONTHS: Record<DocumentValidity, number | null> = {
  original: null,
  m1: 1,
  m3: 3,
  m6: 6,
  m12: 12,
  m18: 18,
  m24: 24,
  m36: 36,
};

/**
 * ── 진단 구분 — 개인/업체 × 가점/감점 4종. 이 시스템의 뼈대다. ──────────────
 * 현장마다 이 4종에 대응하는 진단표(평가표)가 따로 배정된다.
 */
export const EVL_STATUSES = ['IND_PLUS', 'IND_MINUS', 'COM_PLUS', 'COM_MINUS'] as const;
export type EvlStatus = (typeof EVL_STATUSES)[number];

/** 개인 진단인가(IND_*) — 개인이면 대상 기술인을 반드시 지정해야 한다. */
export const isIndividual = (s: EvlStatus | string) => String(s).startsWith('IND_');
/** 가점인가(_PLUS) — 아니면 감점. 점수 부호가 여기서 갈린다. */
export const isPlus = (s: EvlStatus | string) => String(s).endsWith('_PLUS');

/**
 * 진단 승인 상태 4단계.
 * pending(승인대기) → approved(승인) | rejected(반려), confirmed는 확정(집계 반영 완료).
 * **집계에 잡히는 것은 approved·confirmed뿐이다** — 대기·반려 건이 점수에 섞이면
 * 이의제기 중인 감점이 이미 순위에 반영돼 버린다.
 */
export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'confirmed'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** 집계에 반영되는 승인 상태 */
export const SCORED_APPROVALS: readonly ApprovalStatus[] = ['approved', 'confirmed'];

/** 평가표 부호 — 가점표 / 감점표 */
export const POINT_TYPES = ['plus', 'minus'] as const;
export type PointType = (typeof POINT_TYPES)[number];

/**
 * 평가표 항목 분류 (가점 부문) — 평가표 상세의 `category_nm` select 값.
 * 감점 부문은 현장별로 분류를 자유 등록하므로 코드로 묶지 않는다.
 */
export const EVALUATION_CLASSES = [
  'handRaise', // 손들기(즉시 개입)
  'stopWork', // 작업중지권 행사
  'riskAssessment', // 위험성평가 참여
  'emergencyDrill', // 훈련·교육 참여
  'award', // 안전 관련 수상
  'improveSelf', // 자체 개선활동
  'improveSpecial', // 직무 우수
] as const;
export type EvaluationClassCode = (typeof EVALUATION_CLASSES)[number];

/** 출역 집계 대상 구분 — 근로자 / 관리자 / 기술인 */
export const ATTENDANCE_GROUPS = ['worker', 'manager', 'engineer'] as const;
export type AttendanceGroup = (typeof ATTENDANCE_GROUPS)[number];

/**
 * 건설기계 종류 — 대시보드 "건설기계 투입 현황" 레이더의 축이 그대로 코드다.
 * ⚠️ 원본 등록 화면은 하수급사 권한 전용이라 확보하지 못했다(추정).
 */
export const MACHINE_TYPES = ['aerialLift', 'forklift', 'crane', 'excavator', 'etc'] as const;
export type MachineType = (typeof MACHINE_TYPES)[number];

/** 건설기계 운용 상태 */
export const MACHINE_STATUSES = ['operating', 'standby', 'repair', 'released'] as const;
export type MachineStatus = (typeof MACHINE_STATUSES)[number];

/** VOC 처리 상태 */
export const VOC_STATUSES = ['new', 'received', 'closed', 'canceled'] as const;
export type VocStatus = (typeof VOC_STATUSES)[number];

/** VOC 유형 */
export const VOC_CATEGORIES = ['systemError', 'improvement', 'inquiry', 'etc'] as const;
export type VocCategory = (typeof VOC_CATEGORIES)[number];

/** 공지 대상 */
export const NOTICE_TARGETS = ['under', 'engineer'] as const;
export type NoticeTarget = (typeof NOTICE_TARGETS)[number];

/**
 * ── 위험 경보 5단계 ────────────────────────────────────────────────────────
 * 원본 대시보드 chart5의 `LEVELS` 배열 값이다. 색까지 원본을 따른다
 * (화면에서는 **색만으로 단계를 전달하지 않고** 항상 라벨을 붙인다).
 */
export const RISK_LEVELS = ['good', 'caution', 'alert', 'danger', 'severe'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** 위험도 점수(0~100, 높을수록 위험) → 5단계. 20점 구간. 프론트 toRiskLevel과 같은 식. */
export function toRiskLevel(score: number): RiskLevel {
  const i = Math.min(4, Math.floor(Math.max(0, score) / 20));
  return RISK_LEVELS[i];
}

/** 업체·기술인 안전등급 */
export const SAFETY_GRADES = ['A', 'B', 'C', 'D', 'E'] as const;
export type SafetyGrade = (typeof SAFETY_GRADES)[number];

/** 관리자 권한등급 — identity의 owner/admin/member에 대응 */
export const MANAGER_ROLES = ['super', 'normal', 'readonly'] as const;
export type ManagerRole = (typeof MANAGER_ROLES)[number];

/**
 * 첨부파일이 붙을 수 있는 대상.
 * 다형 연결(ownerType + ownerId)이라 대상이 늘어도 테이블은 늘지 않는다.
 */
export const ATTACHMENT_OWNER_TYPES = [
  'site', // 현장 (조감도·안전서류)
  'contractor', // 업체 (사업자등록증)
  'engineer', // 기술인 (사진)
  'engineerDocument', // 기술인 개별 제출서류 파일
  'diagnostic', // 진단 (현장 사진)
  'notice', // 공지 첨부
  'reference', // 자료실 첨부
  'voc', // VOC 첨부
  'machine', // 건설기계 (검사증)
] as const;
export type AttachmentOwnerType = (typeof ATTACHMENT_OWNER_TYPES)[number];

/** 업로드 URL 발급 시 쓰는 용도 분류 — 스토리지 폴더가 이 값으로 갈린다. */
export const UPLOAD_CATEGORIES = [
  'site',
  'contractor',
  'engineer',
  'document',
  'diagnostic',
  'content',
  'etc',
] as const;
export type UploadCategory = (typeof UPLOAD_CATEGORIES)[number];
