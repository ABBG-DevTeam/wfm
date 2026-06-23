import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMemo, useState } from 'react';

import DetailPage, { type DetailRow } from './DetailPage';
import { StatusBadge, useCodeLabel } from '@/components/FilterSelect';
import {
  DOC_STATUSES, DOC_STATUS_STYLE, DUTIES, NATIONALITIES, POSITIONS,
  VISA_STATUSES, WORK_STATUSES,
} from '@/domain/codes';
import { useCollection, flash } from '@/store/store';
import { useArray, useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';
import { CONTRACTORS, ENGINEERS, NOTICES, REFERENCES, SITES } from '@/store/seeds';

/**
 * 읽기 전용 상세 화면 6개 — 원본의 `/admin/{리소스}/view/{id}`에 대응.
 * 목록에서 행을 누르면 여기로 오고, [수정]을 눌러야 편집 화면으로 간다.
 */

/** GET /sites/:id 상세 (라인·필수서류 포함) */
interface SiteDetail {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string | null;
  orderer: string | null;
  aboveContractorId: string | null;
  evaluationPlusId: string | null;
  evaluationMinusId: string | null;
  lines: { id: string; name: string }[];
  requiredDocs: { id: string; duty: string; docName: string; validity: string }[];
}

/**
 * 삭제 요청을 실제 DELETE로. 성공하면 목록으로, 실패하면 code로 안내.
 * (409 = 진단 이력이 있어 비활성화만 됨. 그것도 성공으로 본다.)
 */
function useDelete(path: string) {
  const { t } = useTranslation();
  // DetailPage가 confirm·이동을 소유한다. 여기선 삭제만 하고 안내를 flash한다.
  // 성공/이동은 정상 반환, **하드 에러는 throw**해서 DetailPage가 이 화면에 남게 한다.
  return async () => {
    try {
      const res = await api.del<{ deactivated?: boolean; retired?: boolean }>(path);
      // 참조 이력이 있으면 서버가 비활성화만 한다(deactivated/retired) — 사용자 눈엔 처리됨
      flash(res?.deactivated || res?.retired ? t('common.deactivated') : t('common.deleted'));
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      // 409(참조로 삭제 불가)도 서버가 비활성화로 처리하지만, 혹시 순수 409면 안내 후 통과
      if (code === 'CONFLICT') {
        flash(t('common.deactivated'));
        return;
      }
      alert(code === 'NETWORK_ERROR' ? t('common.errorNetwork') : t('common.errorDelete'));
      throw err; // DetailPage가 이동하지 않게
    }
  };
}

// ── 현장 상세 ───────────────────────────────────────────────────────────────
export function FieldDetail() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const { id = '' } = useParams();
  const { data: site, loading, errorCode, reload } = useOne<SiteDetail>(id ? `/sites/${id}` : null);
  const del = useDelete(`/sites/${id}`);

  // 진단표·원도급사 이름 조인 — 상세는 id가 아니라 이름을 보여줘야 한다
  const { rows: evals } = useList<{ id: string; name: string }>('/evaluations');
  const { rows: aboves } = useList<{ id: string; name: string }>('/contractors', { type: 'above' });
  const evalName = useMemo(() => Object.fromEntries(evals.map((e) => [e.id, e.name])), [evals]);
  const aboveName = useMemo(() => Object.fromEntries(aboves.map((a) => [a.id, a.name])), [aboves]);

  if (loading || errorCode || !site) {
    return (
      <DetailPage
        title=""
        listTo="/field"
        loading={loading}
        errorCode={errorCode ?? (!loading ? 'NOT_FOUND' : null)}
        onRetry={reload}
        rows={[]}
      />
    );
  }

  return (
    <DetailPage
      title={site.name}
      subtitle={site.code}
      editTo={`/field/update/${site.id}`}
      onDelete={del}
      listTo="/field"
      sections={[
        {
          title: t('form.basic'),
          rows: [
            { label: t('field.columns.code'), value: site.code },
            { label: t('field.columns.name'), value: site.name },
            { label: t('field.columns.startDate'), value: site.startDate },
            { label: t('field.columns.endDate'), value: site.endDate || '—' },
            { label: t('field.columns.orderer'), value: site.orderer || '—' },
            {
              label: t('field.columns.contractor'),
              value: (site.aboveContractorId && aboveName[site.aboveContractorId]) || '—',
            },
          ],
        },
        {
          // 이 현장의 진단이 어느 표를 쓰는지 — 상세에서 가장 중요한 정보다
          title: t('field.form.diagnosisTitle'),
          rows: [
            {
              label: t('field.form.diagnosisPlus'),
              value: (site.evaluationPlusId && evalName[site.evaluationPlusId]) || '—',
            },
            {
              label: t('field.form.diagnosisMinus'),
              value: (site.evaluationMinusId && evalName[site.evaluationMinusId]) || '—',
            },
          ],
        },
        // 라인 — 있을 때만 섹션을 그린다
        ...(site.lines.length
          ? [
              {
                title: t('field.form.lineTitle'),
                rows: [
                  {
                    label: t('context.line'),
                    value: site.lines.map((l) => l.name).join(', '),
                    wide: true,
                  } as DetailRow,
                ],
              },
            ]
          : []),
        // 직무별 필수서류 — 있을 때만
        ...(site.requiredDocs.length
          ? [
              {
                title: t('field.form.docTitle'),
                rows: site.requiredDocs.map(
                  (d): DetailRow => ({
                    label: label(DUTIES, d.duty),
                    value: `${d.docName} · ${t(`code.docType.${d.validity}`, { defaultValue: d.validity })}`,
                  }),
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

// ── 업체 상세 (원도급사 / 하수급사) ─────────────────────────────────────────
interface ContractorDetailData {
  id: string;
  type: 'above' | 'under';
  name: string;
  businessNo: string;
  representative: string | null;
  phone: string | null;
  email: string | null;
  loginId: string | null;
  createdAt: string;
  safetyGrade: string | null;
  sites: { siteId: string; startDate: string | null; endDate: string | null }[];
}

function ContractorDetail({ type }: { type: 'above' | 'under' }) {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const base = type === 'above' ? '/above' : '/under';
  const { data: c, loading, errorCode, reload } = useOne<ContractorDetailData>(id ? `/contractors/${id}` : null);
  const del = useDelete(`/contractors/${id}`);

  // 참여 현장 이름 조인
  const { rows: sites } = useList<{ id: string; name: string }>('/sites');
  const siteName = useMemo(() => Object.fromEntries(sites.map((s) => [s.id, s.name])), [sites]);

  if (loading || errorCode || !c) {
    return (
      <DetailPage title="" listTo={base} loading={loading}
        errorCode={errorCode ?? (!loading ? 'NOT_FOUND' : null)} onRetry={reload} rows={[]} />
    );
  }

  const activeSites = c.sites.filter((s) => !s.endDate);
  return (
    <DetailPage
      title={c.name}
      subtitle={c.businessNo}
      editTo={`${base}/update/${c.id}`}
      onDelete={del}
      listTo={base}
      sections={[
        {
          title: t('form.basic'),
          rows: [
            { label: t('contractor.columns.loginId'), value: c.loginId || '—' },
            { label: t('contractor.columns.businessNo'), value: c.businessNo },
            { label: t('contractor.columns.name'), value: c.name },
            { label: t('contractor.form.representative'), value: c.representative || '—' },
            { label: t('contractor.columns.phone'), value: c.phone || '—' },
            { label: t('contractor.form.email'), value: c.email || '—' },
          ],
        },
        {
          title: t('filter.site'),
          rows: [
            {
              label: t('field.title'),
              value:
                activeSites.map((s) => siteName[s.siteId]).filter(Boolean).join(', ') || '—',
              wide: true,
            },
          ],
        },
      ]}
    />
  );
}
export const AboveDetail = () => <ContractorDetail type="above" />;
export const UnderDetail = () => <ContractorDetail type="under" />;

// ── 기술인 상세 ─────────────────────────────────────────────────────────────
interface EngineerDetailData {
  id: string;
  name: string;
  nameEn: string | null;
  nationality: string;
  visa: string | null;
  birthDate: string | null;
  phone: string | null;
  contractorId: string | null;
  siteId: string | null;
  position: string;
  duty: string;
  workStatus: string;
  docStatus: string;
  safetyGrade: string | null;
  documents: { id: string; docName: string; expiresAt: string | null }[];
  /** 서류 판정 근거 — 무엇이 미제출·만료·임박인가 */
  docEvaluation: { status: string; missing: string[]; expired: string[]; expiring: string[] };
}

export function EngineerDetail() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const { id = '' } = useParams();
  const { data: e, loading, errorCode, reload } = useOne<EngineerDetailData>(id ? `/engineers/${id}` : null);
  const del = useDelete(`/engineers/${id}`);

  // 소속·현장 이름 조인
  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors', { type: 'under' });
  const { rows: sites } = useList<{ id: string; name: string }>('/sites');
  const contractorName = useMemo(() => Object.fromEntries(contractors.map((c) => [c.id, c.name])), [contractors]);
  const siteName = useMemo(() => Object.fromEntries(sites.map((s) => [s.id, s.name])), [sites]);

  if (loading || errorCode || !e) {
    return (
      <DetailPage title="" listTo="/engineer" loading={loading}
        errorCode={errorCode ?? (!loading ? 'NOT_FOUND' : null)} onRetry={reload} rows={[]} />
    );
  }

  const affiliation = (e.contractorId && contractorName[e.contractorId]) || '—';
  const basic: DetailRow[] = [
    { label: t('engineer.columns.name'), value: e.name },
    ...(e.nameEn ? [{ label: t('engineer.form.nameEn'), value: e.nameEn }] : []),
    { label: t('engineer.columns.birthDate'), value: e.birthDate || '—' },
    { label: t('engineer.columns.phone'), value: e.phone || '—' },
    { label: t('filter.nationality'), value: label(NATIONALITIES, e.nationality) },
  ];
  // 외국인만 체류자격을 보여준다 — 내국인 행에 '—'를 남기면 표가 지저분해진다
  if (e.nationality === 'foreign' && e.visa) {
    basic.push({ label: t('engineer.form.visa'), value: label(VISA_STATUSES, e.visa) });
  }

  // 서류상태가 정상이 아니면 무엇이 문제인지 함께 보여준다 — 상태 글자만으론 조치 못 한다
  const ev = e.docEvaluation;
  const docIssues = [...ev.missing, ...ev.expired, ...ev.expiring];

  return (
    <DetailPage
      title={e.name}
      subtitle={`${affiliation} · ${label(DUTIES, e.duty)}`}
      editTo={`/engineer/update/${e.id}`}
      onDelete={del}
      listTo="/engineer"
      sections={[
        { title: t('form.basic'), rows: basic },
        {
          title: t('engineer.form.affiliationTitle'),
          rows: [
            { label: t('filter.subcontractor'), value: affiliation },
            { label: t('filter.position'), value: label(POSITIONS, e.position) },
            { label: t('filter.duty'), value: label(DUTIES, e.duty) },
            { label: t('engineer.form.workStatus'), value: label(WORK_STATUSES, e.workStatus) },
          ],
        },
        {
          title: t('engineer.form.statusTitle'),
          rows: [
            { label: t('filter.site'), value: (e.siteId && siteName[e.siteId]) || '—' },
            {
              label: t('filter.docStatus'),
              value: (
                <span className="flex flex-col gap-1">
                  <StatusBadge codes={DOC_STATUSES} value={e.docStatus} styleMap={DOC_STATUS_STYLE} />
                  {docIssues.length > 0 && (
                    <span className="text-muted-foreground text-2xs">{docIssues.join(', ')}</span>
                  )}
                </span>
              ),
            },
            { label: t('engineer.columns.grade'), value: e.safetyGrade || '—' },
          ],
        },
        // 제출서류 — 있을 때만
        ...(e.documents.length
          ? [
              {
                title: t('engineer.columns.documents'),
                rows: e.documents.map(
                  (d): DetailRow => ({
                    label: d.docName,
                    value: d.expiresAt ? `~ ${d.expiresAt}` : t('engineer.doc.noExpiry'),
                  }),
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

// ── 공지 상세 ───────────────────────────────────────────────────────────────
interface NoticeDetailDto {
  subject: string;
  content: string | null;
  pinned: boolean;
  writtenAt: string;
}

function NoticeDetail({ target }: { target: 'under' | 'engineer' }) {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const base = target === 'under' ? '/notice/under' : '/notice/engineer';
  const { data: n, loading, errorCode, reload } = useOne<NoticeDetailDto>(id ? `/notices/${id}` : null);
  const del = useDelete(`/notices/${id}`);

  return (
    <DetailPage
      title={n?.subject ?? ''}
      subtitle={n?.writtenAt?.slice(0, 10)}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      editTo={n ? `${base}/update/${id}` : undefined}
      onDelete={n ? del : undefined}
      listTo={base}
      rows={
        n
          ? [
              { label: t('notice.form.pinned'), value: n.pinned ? '★' : '—' },
              { label: t('notice.columns.writtenAt'), value: n.writtenAt?.slice(0, 10) ?? '—' },
              { label: t('notice.form.content'), value: n.content || '—', wide: true },
            ]
          : []
      }
    />
  );
}
export const UnderNoticeDetail = () => <NoticeDetail target="under" />;
export const EngineerNoticeDetail = () => <NoticeDetail target="engineer" />;

// ── 자료실 상세 ─────────────────────────────────────────────────────────────
interface ReferenceDetailDto {
  siteId: string | null;
  lineId: string | null;
  subject: string;
  content: string | null;
  writtenAt: string;
}

export function ReferenceDetail() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const { data: r, loading, errorCode, reload } = useOne<ReferenceDetailDto>(id ? `/references/${id}` : null);
  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  const { rows: lines } = useArray<{ id: string; name: string }>(r?.siteId ? `/sites/${r.siteId}/lines` : null);
  const del = useDelete(`/references/${id}`);

  return (
    <DetailPage
      title={r?.subject ?? ''}
      subtitle={r?.writtenAt?.slice(0, 10)}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      editTo={r ? `/reference/update/${id}` : undefined}
      onDelete={r ? del : undefined}
      listTo="/reference"
      rows={
        r
          ? [
              { label: t('reference.columns.site'), value: (r.siteId && sites.find((s) => s.id === r.siteId)?.name) || '—' },
              { label: t('reference.columns.line'), value: (r.lineId && lines.find((l) => l.id === r.lineId)?.name) || '—' },
              { label: t('reference.columns.writtenAt'), value: r.writtenAt?.slice(0, 10) ?? '—' },
              { label: t('notice.form.content'), value: r.content || '—', wide: true },
            ]
          : []
      }
    />
  );
}
