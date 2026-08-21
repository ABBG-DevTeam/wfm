/**
 * ── 안전관리 도메인 엔티티 배럴 ───────────────────────────────────────────
 * data-source.ts(마이그레이션 CLI)와 마이그레이션 생성이 이 목록을 기준으로 스키마를 만든다.
 * 새 엔티티를 추가하면 여기에도 반드시 등록할 것.
 *
 * ⚠️ **union 타입 컬럼(`status`·`type`·`duty` 등)에는 반드시 `type: 'varchar'`를 명시한다.**
 * TypeScript union은 `emitDecoratorMetadata`에서 `Object`로 나오고, webpack 번들에서는
 * TypeORM이 그걸 컬럼 타입으로 못 바꿔 부팅이 실패한다
 * (`DataTypeNotSupportedError: Data type "Object" in ...`).
 * **ts-node로는 통과해서, 컨테이너에 올린 뒤에야 터지는 종류의 함정이다.**
 *
 * ⚠️ **소수 점수 컬럼은 `decimalColumn()`을 쓴다.** pg가 numeric을 문자열로 돌려주기 때문에
 * 변환기 없이는 `0.2 + 0.15`가 `"0.20.15"`가 된다. 진단 배점이 정확히 이 경우다.
 * ─────────────────────────────────────────────────────────────────────────
 */

// ── 평가표 (진단 항목 마스터) ──
export { Evaluation } from './evaluation.entity';
export { EvaluationClass } from './evaluation-class.entity';
export { EvaluationItem } from './evaluation-item.entity';

// ── 현장 ──
export { Site } from './site.entity';
export { SiteLine } from './site-line.entity';
export { SiteRequiredDoc } from './site-required-doc.entity';

// ── 업체 ──
export { Contractor } from './contractor.entity';
export { SiteContractor } from './site-contractor.entity';

// ── 기술인 ──
export { Engineer } from './engineer.entity';
export { EngineerDocument } from './engineer-document.entity';

// ── 진단 ──
export { Diagnostic } from './diagnostic.entity';
export { DiagnosticHistory } from './diagnostic-history.entity';

// ── 현장 활동 ──
export { Attendance } from './attendance.entity';
export { Machine } from './machine.entity';
export { CommitteeMeeting } from './committee-meeting.entity';
export { HealthRecord } from './health-record.entity';

// ── 콘텐츠 ──
export { Notice } from './notice.entity';
export { Reference } from './reference.entity';
export { Voc } from './voc.entity';
export { VocComment } from './voc-comment.entity';

// ── 첨부 ──
export { Attachment } from './attachment.entity';

// ── 공용 컬럼 헬퍼 ──
export { decimalColumn, sumPoints, scoreOf } from './numeric.transformer';
