import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  APPROVAL_STATUSES,
  ATTACHMENT_OWNER_TYPES,
  ATTENDANCE_GROUPS,
  CONTRACTOR_TYPES,
  DOCUMENT_VALIDITIES,
  DOC_STATUSES,
  DUTIES,
  EVL_STATUSES,
  MACHINE_STATUSES,
  MACHINE_TYPES,
  NATIONALITIES,
  NOTICE_TARGETS,
  POINT_TYPES,
  POSITIONS,
  VISA_STATUSES,
  VOC_CATEGORIES,
  VOC_STATUSES,
  WORK_STATUSES,
} from '@app/contracts';

/**
 * ── 게이트웨이 DTO (Swagger 스펙 전용) ─────────────────────────────────────
 * **검증은 core가 한다.** 여기 있는 클래스는 `/api` 문서에 요청 모양을 그리기 위한 것이다.
 * 게이트웨이에서도 검증하면 규칙이 두 벌이 되고, 한쪽만 고쳐서 어긋나기 시작한다.
 *
 * 그래서 필드는 전부 optional로 두고 `enum`·설명만 정확히 채운다 —
 * 프론트 개발자가 문서만 보고 요청을 만들 수 있으면 목적을 달성한 것이다.
 * ─────────────────────────────────────────────────────────────────────────
 */

// ── 평가표 ────────────────────────────────────────────────────────────────
export class CreateEvaluationDto {
  @ApiProperty({ example: '안전보건 가점활동 (원도급사/하수급사 공통)' })
  name: string;

  @ApiProperty({ enum: POINT_TYPES, description: '가점표 / 감점표' })
  pointType: string;

  @ApiPropertyOptional({ example: 40, description: '문항 정원 (원본은 40)' })
  itemCount?: number;
}

export class UpdateEvaluationDto {
  @ApiPropertyOptional() name?: string;
  @ApiPropertyOptional() itemCount?: number;
  @ApiPropertyOptional() active?: boolean;
}

export class EvaluationClassDto {
  @ApiPropertyOptional({ description: '기존 분류 수정 시에만' }) id?: string;
  @ApiPropertyOptional({ description: '가점표 분류 코드 (감점표는 자유 등록)' }) code?: string;
  @ApiProperty({ example: '작업중지권 행사' }) name: string;
  @ApiPropertyOptional() sortOrder?: number;
}

export class EvaluationItemDto {
  @ApiPropertyOptional() id?: string;
  @ApiProperty() classId: string;
  @ApiProperty({ example: 1, description: '문항 번호 (1~40)' }) no: number;
  @ApiProperty({ example: '위험상황 발생 시 안전확보권(작업중지권) 행사' }) name: string;
  @ApiPropertyOptional() detail?: string;
  @ApiProperty({
    example: 0.2,
    description: '⚠️ **배점은 소수다** (0.1 / 0.15 / 0.2 / 0.25). 정수가 아니다.',
  })
  point: number;
}

export class SaveEvaluationItemsDto {
  @ApiProperty({ type: [EvaluationClassDto] }) classes: EvaluationClassDto[];
  @ApiProperty({ type: [EvaluationItemDto], description: '40행을 통째로 보낸다 (전체 교체)' })
  items: EvaluationItemDto[];
}

// ── 현장 ──────────────────────────────────────────────────────────────────
export class SiteLineDto {
  @ApiPropertyOptional() id?: string;
  @ApiProperty({ example: 'M14' }) name: string;
  @ApiPropertyOptional() sortOrder?: number;
}

export class SiteRequiredDocDto {
  @ApiPropertyOptional() id?: string;
  @ApiProperty({ enum: DUTIES, description: '이 서류를 요구하는 직무' }) duty: string;
  @ApiProperty({ example: '신호수 교육이수증' }) docName: string;
  @ApiProperty({ enum: DOCUMENT_VALIDITIES, description: '유효기간 — 서류상태 판정의 기준' })
  validity: string;
  @ApiPropertyOptional({ example: 30, description: '만료 며칠 전부터 🟡로 볼 것인가' })
  renewalWindowDays?: number;
}

export class CreateSiteDto {
  @ApiProperty({ example: 'PG-2026-01' }) code: string;
  @ApiProperty({ example: 'SK하이닉스 청주 훅업공사' }) name: string;
  @ApiProperty({ example: '2026-03-02' }) startDate: string;
  @ApiPropertyOptional() endDate?: string;
  @ApiPropertyOptional({ example: 'SK하이닉스' }) orderer?: string;
  @ApiPropertyOptional() aboveContractorId?: string;
  @ApiPropertyOptional({ description: '배정 가점 진단표 — 진단 등록의 항목이 여기서 나온다' })
  evaluationPlusId?: string;
  @ApiPropertyOptional({ description: '배정 감점 진단표' }) evaluationMinusId?: string;
  @ApiPropertyOptional({ example: 30, description: '건설기계 투입 목표 대수' })
  machineTarget?: number;
  @ApiPropertyOptional({ example: 365 }) noAccidentTarget?: number;
  @ApiPropertyOptional({ description: '무재해 기산일 — 사고 시 리셋' }) noAccidentSince?: string;
  @ApiPropertyOptional({ type: [SiteLineDto] }) lines?: SiteLineDto[];
  @ApiPropertyOptional({ type: [SiteRequiredDocDto], description: '직무별 필수서류 정의' })
  requiredDocs?: SiteRequiredDocDto[];
}

export class UpdateSiteDto extends CreateSiteDto {
  @ApiPropertyOptional() declare code: string;
  @ApiPropertyOptional() declare name: string;
  @ApiPropertyOptional() declare startDate: string;
  @ApiPropertyOptional() active?: boolean;
}

// ── 업체 ──────────────────────────────────────────────────────────────────
export class ContractorSiteDto {
  @ApiProperty() siteId: string;
  @ApiPropertyOptional() startDate?: string;
  @ApiPropertyOptional() endDate?: string;
  @ApiPropertyOptional() scope?: string;
}

export class CreateContractorDto {
  @ApiProperty({ enum: CONTRACTOR_TYPES, description: '원도급사 / 하수급사' }) type: string;
  @ApiProperty({ example: '(주)대명이엔지' }) name: string;
  @ApiProperty({ example: '456-78-90123' }) businessNo: string;
  @ApiPropertyOptional() representative?: string;
  @ApiPropertyOptional() phone?: string;
  @ApiPropertyOptional() email?: string;
  @ApiPropertyOptional({ description: '로그인 아이디 — 가입이 아니라 관리자가 발급한다' })
  loginId?: string;
  @ApiPropertyOptional() slogan?: string;
  @ApiPropertyOptional({ type: [ContractorSiteDto] }) sites?: ContractorSiteDto[];
}

export class UpdateContractorDto extends CreateContractorDto {
  @ApiPropertyOptional() declare type: string;
  @ApiPropertyOptional() declare name: string;
  @ApiPropertyOptional() declare businessNo: string;
  @ApiPropertyOptional() active?: boolean;
}

// ── 기술인 ────────────────────────────────────────────────────────────────
export class EngineerDocumentDto {
  @ApiPropertyOptional() id?: string;
  @ApiPropertyOptional({ description: '충족하는 현장 필수서류 항목' }) requiredDocId?: string;
  @ApiProperty({ example: '신호수 교육이수증' }) docName: string;
  @ApiPropertyOptional({ description: '발급일 — 만료일은 서버가 계산한다' }) issuedAt?: string;
  @ApiPropertyOptional() objectKey?: string;
  @ApiPropertyOptional() fileName?: string;
}

export class CreateEngineerDto {
  @ApiProperty({ example: '홍길동' }) name: string;
  @ApiPropertyOptional({ example: 'HONG GILDONG' }) nameEn?: string;
  @ApiPropertyOptional({ enum: NATIONALITIES }) nationality?: string;
  @ApiPropertyOptional({ enum: VISA_STATUSES, description: '외국인만' }) visa?: string;
  @ApiPropertyOptional() birthDate?: string;
  @ApiPropertyOptional() phone?: string;
  @ApiPropertyOptional({ description: '소속 하수급사' }) contractorId?: string;
  @ApiPropertyOptional() siteId?: string;
  @ApiPropertyOptional({ enum: POSITIONS }) position?: string;
  @ApiPropertyOptional({ enum: DUTIES, description: '안전 직무 — 필수서류 판정의 키' })
  duty?: string;
  @ApiPropertyOptional({ enum: WORK_STATUSES }) workStatus?: string;
  @ApiPropertyOptional({ type: [EngineerDocumentDto] }) documents?: EngineerDocumentDto[];
}

export class UpdateEngineerDto extends CreateEngineerDto {
  @ApiPropertyOptional() declare name: string;
}

// ── 진단 ──────────────────────────────────────────────────────────────────
export class CreateDiagnosticDto {
  @ApiProperty({ enum: EVL_STATUSES, description: '개인/업체 × 가점/감점 4종' })
  evlStatus: string;

  @ApiProperty() siteId: string;
  @ApiPropertyOptional() lineId?: string;
  @ApiPropertyOptional() aboveContractorId?: string;

  @ApiPropertyOptional({ description: '업체 진단(COM_*)이면 필수' }) contractorId?: string;
  @ApiPropertyOptional({ description: '개인 진단(IND_*)이면 필수' }) engineerId?: string;

  @ApiProperty({ description: '평가표 항목 — 배점이 여기서 나온다' }) itemId: string;
  @ApiProperty({ example: 2 }) caseCount: number;
  @ApiProperty({ example: '2026-07-26T14:30:00Z' }) detectedAt: string;

  @ApiPropertyOptional() place?: string;
  @ApiPropertyOptional() note?: string;
}

export class UpdateDiagnosticDto {
  @ApiPropertyOptional() lineId?: string;
  @ApiPropertyOptional() contractorId?: string;
  @ApiPropertyOptional() engineerId?: string;
  @ApiPropertyOptional() itemId?: string;
  @ApiPropertyOptional() caseCount?: number;
  @ApiPropertyOptional() detectedAt?: string;
  @ApiPropertyOptional() place?: string;
  @ApiPropertyOptional() note?: string;
}

export class DecideDiagnosticDto {
  @ApiProperty({ enum: APPROVAL_STATUSES.filter((s) => s !== 'pending') })
  status: string;

  @ApiPropertyOptional({ description: '**반려는 사유가 필수다.**' }) reason?: string;
}

// ── 출역 ──────────────────────────────────────────────────────────────────
export class AttendanceRowDto {
  @ApiProperty({ enum: ATTENDANCE_GROUPS }) group: string;
  @ApiPropertyOptional({ description: '총원 = 남 + 여 + 기타' }) male?: number;
  @ApiPropertyOptional() female?: number;
  @ApiPropertyOptional() other?: number;
  @ApiPropertyOptional({ description: '부분집합 — 합계에 더하지 않는다' }) foreigner?: number;
  @ApiPropertyOptional({ description: '부분집합' }) elderly?: number;
  @ApiPropertyOptional({ description: '부분집합' }) newcomer?: number;
}

export class SaveAttendanceDto {
  @ApiProperty() siteId: string;
  @ApiProperty({ example: '2026-07-27' }) workDate: string;
  @ApiProperty({ type: [AttendanceRowDto], description: '3구분을 한 번에 (같은 날 재입력은 정정)' })
  rows: AttendanceRowDto[];
}

// ── 건설기계 ──────────────────────────────────────────────────────────────
export class CreateMachineDto {
  @ApiProperty() siteId: string;
  @ApiProperty({ enum: MACHINE_TYPES }) type: string;
  @ApiPropertyOptional() contractorId?: string;
  @ApiPropertyOptional() model?: string;
  @ApiPropertyOptional() plateNo?: string;
  @ApiPropertyOptional() driver?: string;
  @ApiPropertyOptional({ description: '정기검사 만료일' }) inspectionDue?: string;
  @ApiPropertyOptional({ enum: MACHINE_STATUSES }) status?: string;
}

export class UpdateMachineDto extends CreateMachineDto {
  @ApiPropertyOptional() declare siteId: string;
  @ApiPropertyOptional() declare type: string;
}

// ── 위원회 · 보건 ─────────────────────────────────────────────────────────
export class SaveCommitteeDto {
  @ApiProperty() siteId: string;
  @ApiProperty({ example: 2026 }) year: number;
  @ApiProperty({ example: 3, description: '1~4' }) quarter: number;
  @ApiPropertyOptional() heldAt?: string;
  @ApiPropertyOptional({ example: 95, description: '참석률 %' }) attendanceRate?: number;
  @ApiPropertyOptional({ example: 5 }) resolutions?: number;
  @ApiPropertyOptional({ example: 3, description: '의결 건수를 넘을 수 없다' }) processed?: number;
}

export class SaveHealthDto {
  @ApiProperty() siteId: string;
  @ApiProperty({ example: 2026 }) year: number;
  @ApiProperty({ example: 3 }) quarter: number;
  @ApiPropertyOptional({ description: '집중관리 대상' }) focusCount?: number;
  @ApiPropertyOptional({ description: '뇌심혈관 고위험군' }) cardioHighCount?: number;
  @ApiPropertyOptional({ description: '유소견자' }) findingCount?: number;
  @ApiPropertyOptional() targetCount?: number;
  @ApiPropertyOptional() examinedCount?: number;
}

// ── 콘텐츠 ────────────────────────────────────────────────────────────────
export class CreateNoticeDto {
  @ApiProperty({ enum: NOTICE_TARGETS }) target: string;
  @ApiProperty() subject: string;
  @ApiPropertyOptional() content?: string;
  @ApiPropertyOptional() siteId?: string;
  @ApiPropertyOptional({ description: '상단고정 — 대시보드 실시간 공지가 이 순서를 쓴다' })
  pinned?: boolean;
  @ApiPropertyOptional() writtenAt?: string;
}

export class UpdateNoticeDto extends CreateNoticeDto {
  @ApiPropertyOptional() declare target: string;
  @ApiPropertyOptional() declare subject: string;
}

export class CreateReferenceDto {
  @ApiProperty() subject: string;
  @ApiPropertyOptional() content?: string;
  @ApiPropertyOptional() siteId?: string;
  @ApiPropertyOptional() lineId?: string;
  @ApiPropertyOptional() writtenAt?: string;
}

export class UpdateReferenceDto extends CreateReferenceDto {
  @ApiPropertyOptional() declare subject: string;
}

export class CreateVocDto {
  @ApiProperty({ enum: VOC_CATEGORIES }) category: string;
  @ApiProperty() subject: string;
  @ApiPropertyOptional() content?: string;
  @ApiPropertyOptional() siteId?: string;
  @ApiPropertyOptional() writerName?: string;
  @ApiPropertyOptional() writerAffiliation?: string;
}

export class ReplyVocDto {
  @ApiProperty({ description: '답변 내용' }) body: string;
  @ApiPropertyOptional({
    enum: VOC_STATUSES,
    description: '상태 변경 — 코멘트와 함께만 바꿀 수 있다',
  })
  status?: string;
}

/** 목록 응답 공통 모양 (Swagger 표시용) */
export class PageResultDto {
  @ApiProperty({ isArray: true, type: Object }) rows: unknown[];
  @ApiProperty({ example: 2247 }) total: number;
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: 20 }) size: number;
}

export { DOC_STATUSES };

/**
 * 첨부 확정 — `GET /files/upload-url`로 올린 뒤 이 호출로 대상에 붙인다.
 * (업로드만 하고 확정하지 않은 파일은 영구 버킷에 남지 않는다)
 */
export class CreateAttachmentDto {
  @ApiProperty({
    enum: ATTACHMENT_OWNER_TYPES,
    description: '붙일 대상 종류 — 다형 연결이라 대상이 늘어도 테이블은 안 는다',
  })
  ownerType: string;

  @ApiProperty({ description: '붙일 대상 id' }) ownerId: string;
  @ApiProperty({ description: '서버가 발급한 objectKey만 유효하다' }) objectKey: string;
  @ApiProperty({ example: '안전작업 절차서.pdf' }) fileName: string;
  @ApiPropertyOptional() contentType?: string;
  @ApiPropertyOptional() fileSize?: number;
  @ApiPropertyOptional({ description: '사진 설명·촬영 위치' }) caption?: string;
}
