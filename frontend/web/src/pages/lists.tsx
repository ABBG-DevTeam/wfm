import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import ListPage, { type Cell, type Column } from './ListPage';
import FilterSelect, { StatusBadge, useCodeLabel } from '@/components/FilterSelect';
import { useScope, siteIdOfScope } from '@/console/scope';
import {
  APPROVAL_STATUSES, APPROVAL_STYLE, DOC_STATUSES, DOC_STATUS_STYLE, DUTIES,
  EVL_STATUSES, MANAGER_ROLES, NATIONALITIES, POSITIONS, VOC_CATEGORIES,
  VOC_STATUSES, WORK_STATUSES, isPlus,
} from '@/domain/codes';
import { useCollection } from '@/store/store';
import { useList, useArray } from '@/store/useList';
import {
  ATTENDANCES, CONTRACTORS, DIAGNOSTICS, ENGINEERS, MANAGERS, NOTICES, REFERENCES, SITES, VOCS,
} from '@/store/seeds';

/**
 * ── 목록 화면 13개 ────────────────────────────────────────────────────────
 * 세 가지가 실제로 동작한다:
 *  1) **스토어 연동** — 등록·수정에서 저장하면 여기 바로 반영된다
 *  2) **전용 필터가 실제로 필터링** — 앞서는 UI만 있고 표가 안 바뀌었다
 *  3) **컨텍스트바(현장·분기) 반영** — 상단에서 현장을 바꾸면 목록이 좁혀진다
 * ─────────────────────────────────────────────────────────────────────────
 */
const col = (key: string, align?: Column['align']): Column => ({ key, align });

const VOC_STYLE: Record<string, string> = {
  new: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
  received: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  closed: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  canceled: 'bg-secondary text-muted-foreground',
};

// ── 현장정보 ────────────────────────────────────────────────────────────────
/** GET /sites 행 (표시에 쓰는 필드만) */
interface SiteRow {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string | null;
  orderer: string | null;
}

export function FieldList() {
  const { t } = useTranslation();
  // **실데이터.** 현장은 조직 전체를 보므로 스코프 필터를 걸지 않는다(현장 자체가 스코프의 원천).
  const { rows, total, loading, errorCode, reload } = useList<SiteRow>('/sites', { active: 'true' });

  return (
    <ListPage
      title={t('field.title')}
      total={total}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo="/field/insert"
      rowLink={(i) => `/field/view/${rows[i]?.id ?? ''}`}
      columns={[
        col('field.columns.code'),
        col('field.columns.name'),
        col('field.columns.startDate', 'center'),
        col('field.columns.endDate', 'center'),
        col('field.columns.orderer'),
      ]}
      rows={rows.map((r) => [r.code, r.name, r.startDate, r.endDate ?? '—', r.orderer ?? '—'])}
    />
  );
}

// ── 원도급사 / 하수급사 ─────────────────────────────────────────────────────
/** GET /contractors 행 */
interface ContractorRow {
  id: string;
  type: 'above' | 'under';
  name: string;
  businessNo: string;
  representative: string | null;
  phone: string | null;
  loginId: string | null;
  createdAt: string;
}

function ContractorList({ type, title, base }: { type: 'above' | 'under'; title: string; base: string }) {
  const { t } = useTranslation();
  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);

  // **실데이터 + 서버 필터.** type과 현장을 백엔드에 넘긴다 — 컨텍스트바 선택이 서버 질의에 걸린다.
  const { rows, total, loading, errorCode, reload } = useList<ContractorRow>('/contractors', {
    type,
    siteId: siteId || undefined,
  });

  return (
    <ListPage
      title={title}
      total={total}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo={`${base}/insert`}
      rowLink={(i) => `${base}/view/${rows[i]?.id ?? ''}`}
      columns={[
        col('contractor.columns.name'),
        col('contractor.columns.businessNo'),
        col('contractor.form.representative'),
        col('contractor.columns.phone'),
        col('contractor.columns.loginId'),
        col('common.createdAt', 'center'),
      ]}
      rows={rows.map((r) => [
        r.name,
        r.businessNo,
        r.representative ?? '—',
        r.phone ?? '—',
        r.loginId ?? '—',
        r.createdAt.slice(0, 10),
      ])}
    />
  );
}

export const AboveList = () => {
  const { t } = useTranslation();
  return <ContractorList type="above" title={t('contractor.aboveTitle')} base="/above" />;
};
export const UnderList = () => {
  const { t } = useTranslation();
  return <ContractorList type="under" title={t('contractor.underTitle')} base="/under" />;
};

// ── 기술인 (전용 필터) ─────────────────────────────────────────────────────
/** GET /engineers 행 */
interface EngineerRow {
  id: string;
  name: string;
  duty: string;
  position: string;
  contractorId: string | null;
  birthDate: string | null;
  phone: string | null;
  workStatus: string;
  docStatus: string;
}

export function EngineerList() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);
  // 대시보드의 제출서류 현황에서 넘어온 필터를 그대로 받는다 (원본과 같은 동선)
  const [params] = useSearchParams();
  const [f, setF] = useState({
    nationality: '', position: '', duty: '',
    docStatus: params.get('docStatus') ?? '',
  });

  // **필터를 서버로 넘긴다.** 백엔드가 걸러 주므로 클라이언트 재필터가 필요 없다.
  const { rows, total, loading, errorCode, reload } = useList<EngineerRow>('/engineers', {
    siteId: siteId || undefined,
    nationality: f.nationality || undefined,
    position: f.position || undefined,
    duty: f.duty || undefined,
    docStatus: f.docStatus || undefined,
  });

  // 소속(하수급사) 이름 — 엔진니어 행엔 contractorId만 있어 이름을 따로 조회해 매핑한다.
  // (백엔드가 조인해 주면 이 조회는 사라진다.)
  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors', { type: 'under' });
  const nameOf = useMemo(
    () => Object.fromEntries(contractors.map((c) => [c.id, c.name])),
    [contractors],
  );

  return (
    <ListPage
      title={t('engineer.title')}
      excel
      total={total}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      rowLink={(i) => `/engineer/view/${rows[i]?.id ?? ''}`}
      filters={
        <>
          <FilterSelect label="filter.nationality" value={f.nationality} options={NATIONALITIES} onChange={(v) => setF({ ...f, nationality: v })} />
          <FilterSelect label="filter.position" value={f.position} options={POSITIONS} onChange={(v) => setF({ ...f, position: v })} />
          <FilterSelect label="filter.duty" value={f.duty} options={DUTIES} onChange={(v) => setF({ ...f, duty: v })} className="max-w-52" />
          <FilterSelect label="filter.docStatus" value={f.docStatus} options={DOC_STATUSES} onChange={(v) => setF({ ...f, docStatus: v })} />
        </>
      }
      columns={[
        col('engineer.columns.duty'),
        col('engineer.columns.position'),
        col('engineer.columns.affiliation'),
        col('engineer.columns.name'),
        col('engineer.columns.birthDate', 'center'),
        col('engineer.columns.phone'),
        col('engineer.columns.status', 'center'),
        col('filter.docStatus', 'center'),
      ]}
      rows={rows.map((r): Cell[] => [
        label(DUTIES, r.duty),
        label(POSITIONS, r.position),
        (r.contractorId && nameOf[r.contractorId]) || '—',
        r.name,
        r.birthDate ?? '—',
        r.phone ?? '—',
        label(WORK_STATUSES, r.workStatus),
        <StatusBadge key={r.id} codes={DOC_STATUSES} value={r.docStatus} styleMap={DOC_STATUS_STYLE} />,
      ])}
    />
  );
}

// ── 출역현황 ────────────────────────────────────────────────────────────────
interface AttendanceRow {
  id: string;
  siteId: string;
  workDate: string;
  group: string;
  foreigner: number;
  elderly: number;
  male: number;
  female: number;
  other: number;
  newcomer: number;
}

export function AttendanceList() {
  const { t } = useTranslation();
  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);
  // 출역은 (현장·날짜·구분) 단위 행이다 — 날짜를 첫 컬럼으로 둬 하루치 3구분이 함께 읽히게 한다
  const { rows, loading, errorCode, reload } = useList<AttendanceRow>('/attendances', { siteId });

  return (
    <ListPage
      title={t('attendance.title')}
      excel
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo="/attendance/insert"
      rowLink={(i) => `/attendance/update/${rows[i]?.id ?? ''}`}
      columns={[
        col('attendance.form.workDate'),
        col('attendance.columns.type'),
        col('attendance.columns.foreigner', 'right'),
        col('attendance.columns.elderly', 'right'),
        col('attendance.columns.male', 'right'),
        col('attendance.columns.female', 'right'),
        col('attendance.columns.other', 'right'),
        col('attendance.columns.new', 'right'),
        col('attendance.columns.total', 'right'),
      ]}
      rows={rows.map((r) => [
        r.workDate,
        t(`dashboard.attendance.series.${r.group}`),
        r.foreigner, r.elderly, r.male, r.female, r.other, r.newcomer,
        // 합계 = 남+여+기타 (부분집합인 외국인·고령자·신규는 더하지 않는다)
        r.male + r.female + r.other,
      ])}
    />
  );
}

// ── 진단관리 (감점/가점) ────────────────────────────────────────────────────
interface DiagnosticRow {
  id: string;
  evlStatus: string;
  siteId: string;
  lineId: string | null;
  contractorId: string | null;
  engineerId: string | null;
  className: string | null;
  itemName: string | null;
  point: number;
  caseCount: number;
  totalScore: number; // 서버가 배점×건수로 계산한 값 — 다시 계산하지 않는다
  approval: string;
  detectedAt: string;
}

export function DiagnosticList({ point }: { point: 'deducted' | 'increase' }) {
  const { t } = useTranslation();
  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);
  const [f, setF] = useState({ line: '', approval: '', evlStatus: '' });

  // 선택 현장이 바뀌면 라인 필터를 비운다 — 다른 현장 라인 uuid가 남으면 0건이 된다
  useEffect(() => { setF((p) => ({ ...p, line: '' })); }, [siteId]);

  // ── 서버 필터로 좁혀 받는다 (구분·승인·라인·현장·분기는 백엔드가 건다) ──
  const { rows, loading, errorCode, reload } = useList<DiagnosticRow>('/diagnostics', {
    point,
    siteId,
    quarter: scope.quarter,
    approval: f.approval || undefined,
    evlStatus: f.evlStatus || undefined,
    lineId: f.line || undefined,
  });

  // ── 이름 조인 — 진단 행은 id만 갖는다(분류·항목명만 스냅샷). 업체·기술인·라인은 이름을 붙인다 ──
  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors');
  const { rows: engineers } = useList<{ id: string; name: string }>('/engineers', { siteId });
  const { rows: lines } = useArray<{ id: string; name: string }>(siteId ? `/sites/${siteId}/lines` : null);
  const nameOf = (list: { id: string; name: string }[], id: string | null) =>
    (id && list.find((x) => x.id === id)?.name) || '—';

  return (
    <ListPage
      title={`${t('diagnostic.title')} · ${t(point === 'deducted' ? 'diagnostic.deducted' : 'diagnostic.increase')}`}
      excel
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo="/diagnostic/insert"
      rowLink={(i) => `/diagnostic/view/${rows[i]?.id ?? ''}`}
      filters={
        <>
          <FilterSelect
            label="filter.line"
            value={f.line}
            options={lines.map((l) => ({ value: l.id, key: l.name }))}
            onChange={(v) => setF({ ...f, line: v })}
          />
          {/* 개인/업체 구분 — 원본 4종 중 이 화면의 부호에 해당하는 둘만 */}
          <FilterSelect
            label="diagnostic.columns.type"
            value={f.evlStatus}
            options={EVL_STATUSES.filter((e) => isPlus(e.value) === (point === 'increase'))}
            onChange={(v) => setF({ ...f, evlStatus: v })}
            className="max-w-40"
          />
          <FilterSelect label="filter.approval" value={f.approval} options={APPROVAL_STATUSES} onChange={(v) => setF({ ...f, approval: v })} />
        </>
      }
      columns={[
        col('diagnostic.columns.type', 'center'),
        col('diagnostic.form.category'),
        col('diagnostic.form.item'),
        col('diagnostic.columns.company'),
        col('diagnostic.columns.engineer'),
        col(point === 'increase' ? 'diagnostic.columns.merit' : 'diagnostic.columns.demerit', 'right'),
        col('diagnostic.columns.approval', 'center'),
        col('diagnostic.columns.detectedAt', 'center'),
      ]}
      rows={rows.map((r): Cell[] => [
        t(EVL_STATUSES.find((e) => e.value === r.evlStatus)?.key ?? ''),
        r.className ?? '—',
        r.itemName ?? '—',
        nameOf(contractors, r.contractorId),
        nameOf(engineers, r.engineerId),
        // 서버가 계산한 총점 — 여기서 다시 곱하지 않는다(스냅샷 배점과 어긋날 수 있다)
        r.totalScore,
        <StatusBadge key={r.id} codes={APPROVAL_STATUSES} value={r.approval} styleMap={APPROVAL_STYLE} />,
        r.detectedAt?.replace('T', ' ').slice(0, 16) ?? '',
      ])}
    />
  );
}

/** URL의 `?point=`로 감점/가점을 가른다 (가디언과 동일). */
export function DiagnosticRoute() {
  const [params] = useSearchParams();
  return <DiagnosticList point={params.get('point') === 'increase' ? 'increase' : 'deducted'} />;
}

// ── 평가관리 ────────────────────────────────────────────────────────────────
interface EvaluationRow {
  id: string;
  name: string;
  pointType: 'plus' | 'minus';
  itemCount: number;
  filledCount: number;
  createdAt: string;
}

export function EvaluationList() {
  const { t } = useTranslation();
  const { rows, loading, errorCode, reload } = useList<EvaluationRow>('/evaluations');

  return (
    <ListPage
      title={t('evaluation.title')}
      createLabel={t('common.register')}
      createTo="/evaluation/insert"
      rowLink={(i) => `/evaluation/${rows[i]?.id ?? ''}`}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      columns={[
        col('evaluation.columns.name'),
        col('evaluation.form.pointType', 'center'),
        col('evaluation.columns.itemCount', 'right'),
        col('notice.columns.writtenAt', 'center'),
      ]}
      rows={rows.map((r) => [
        r.name,
        // 가점표/감점표는 표 단위 속성 — 한눈에 갈리도록 색으로만이 아니라 라벨로도 구분
        <span
          key="pt"
          className={
            r.pointType === 'plus'
              ? 'text-emerald-700 dark:text-emerald-400 text-xs font-semibold'
              : 'text-red-700 dark:text-red-400 text-xs font-semibold'
          }
        >
          {t(r.pointType === 'plus' ? 'diagnostic.increase' : 'diagnostic.deducted')}
        </span>,
        // 채운 항목 / 전체 문항 — 마스터가 얼마나 완성됐는지
        `${r.filledCount} / ${r.itemCount}`,
        r.createdAt?.slice(0, 10) ?? '',
      ])}
    />
  );
}

// ── 공지 ────────────────────────────────────────────────────────────────────
interface NoticeRow { id: string; subject: string; pinned: boolean; writtenAt: string }

function NoticeList({ target, title, base }: { target: 'under' | 'engineer'; title: string; base: string }) {
  const { t } = useTranslation();
  const { rows, loading, errorCode, reload } = useList<NoticeRow>('/notices', { target });

  return (
    <ListPage
      title={title}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo={`${base}/insert`}
      rowLink={(i) => `${base}/view/${rows[i]?.id ?? ''}`}
      columns={[col('notice.form.pinned', 'center'), col('notice.columns.subject'), col('notice.columns.writtenAt', 'center')]}
      rows={rows.map((r) => [r.pinned ? '★' : '', r.subject, r.writtenAt?.slice(0, 10) ?? ''])}
    />
  );
}
export const UnderNoticeList = () => {
  const { t } = useTranslation();
  return <NoticeList target="under" title={t('notice.underTitle')} base="/notice/under" />;
};
export const EngineerNoticeList = () => {
  const { t } = useTranslation();
  return <NoticeList target="engineer" title={t('notice.engineerTitle')} base="/notice/engineer" />;
};

// ── 자료실 ──────────────────────────────────────────────────────────────────
interface ReferenceRow { id: string; siteId: string | null; lineId: string | null; subject: string; writtenAt: string }

export function ReferenceList() {
  const { t } = useTranslation();
  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);
  const [lineId, setLineId] = useState('');

  useEffect(() => { setLineId(''); }, [siteId]);

  const { rows, loading, errorCode, reload } = useList<ReferenceRow>('/references', {
    siteId,
    lineId: lineId || undefined,
  });
  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  const { rows: lines } = useArray<{ id: string; name: string }>(siteId ? `/sites/${siteId}/lines` : null);
  const lineName = (id: string | null) => (id && lines.find((l) => l.id === id)?.name) || '—';

  return (
    <ListPage
      title={t('reference.title')}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo="/reference/insert"
      rowLink={(i) => `/reference/view/${rows[i]?.id ?? ''}`}
      filters={
        <FilterSelect
          label="filter.line"
          value={lineId}
          options={lines.map((l) => ({ value: l.id, key: l.name }))}
          onChange={setLineId}
        />
      }
      columns={[col('reference.columns.site'), col('reference.columns.line', 'center'), col('reference.columns.subject'), col('reference.columns.writtenAt', 'center')]}
      rows={rows.map((r) => [
        (r.siteId && sites.find((s) => s.id === r.siteId)?.name) || '—',
        lineName(r.lineId),
        r.subject,
        r.writtenAt?.slice(0, 10) ?? '',
      ])}
    />
  );
}

// ── VOC ─────────────────────────────────────────────────────────────────────
interface VocRow {
  id: string;
  status: string;
  category: string;
  subject: string;
  writerName: string | null;
  writerAffiliation: string | null;
  createdAt: string;
}

export function VocList() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);
  const [f, setF] = useState({ status: '', category: '' });

  const { rows, loading, errorCode, reload } = useList<VocRow>('/vocs', {
    siteId,
    status: f.status || undefined,
    category: f.category || undefined,
  });

  return (
    <ListPage
      title={t('voc.title')}
      excel
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      rowLink={(i) => `/voc/${rows[i]?.id ?? ''}`}
      filters={
        <>
          <FilterSelect label="filter.status" value={f.status} options={VOC_STATUSES} onChange={(v) => setF({ ...f, status: v })} />
          <FilterSelect label="filter.category" value={f.category} options={VOC_CATEGORIES} onChange={(v) => setF({ ...f, category: v })} />
        </>
      }
      columns={[
        col('voc.columns.status', 'center'),
        col('voc.columns.category'),
        col('voc.columns.subject'),
        col('voc.columns.writer'),
        col('voc.columns.affiliation'),
        col('common.createdAt', 'center'),
      ]}
      rows={rows.map((r): Cell[] => [
        <StatusBadge key={r.id} codes={VOC_STATUSES} value={r.status} styleMap={VOC_STYLE} />,
        label(VOC_CATEGORIES, r.category),
        r.subject,
        r.writerName ?? '—',
        r.writerAffiliation ?? '—',
        r.createdAt?.replace('T', ' ').slice(0, 16) ?? '',
      ])}
    />
  );
}

// ── 관리자 · 접속이력 ───────────────────────────────────────────────────────
interface MemberRow { id: string; email: string; role: string; createdAt: string }

export function ManagerList() {
  const { t } = useTranslation();
  const { rows, loading, errorCode, reload } = useList<MemberRow>('/members');
  return (
    <ListPage
      title={t('manager.title')}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo="/manager/insert"
      rowLink={(i) => `/manager/update/${rows[i]?.id ?? ''}`}
      columns={[col('manager.form.role'), col('manager.columns.email'), col('common.createdAt', 'center')]}
      rows={rows.map((r) => [t(`code.role.${r.role}`), r.email, r.createdAt?.slice(0, 10) ?? ''])}
    />
  );
}

interface HistoryRow { id: string; email: string; ip: string | null; createdAt: string }

/** 접속이력 — 로그인 성공마다 쌓인 실 로그(identity `/members/history`). 최근순. */
export function ManagerHistoryList() {
  const { t } = useTranslation();
  const { rows, loading, errorCode, reload } = useList<HistoryRow>('/members/history');
  return (
    <ListPage
      title={t('manager.historyTitle')}
      excel
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      columns={[col('manager.columns.email'), col('manager.columns.ip', 'center'), col('common.createdAt', 'center')]}
      rows={rows.map((r) => [r.email, r.ip ?? '—', r.createdAt?.replace('T', ' ').slice(0, 19) ?? ''])}
    />
  );
}
