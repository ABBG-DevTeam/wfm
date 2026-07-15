import { useMemo, useState } from 'react';
import { Check, FileWarning, Globe, Search, X } from 'lucide-react';

import ConfirmDialog from '@/components/ConfirmDialog';
import { cn } from '@/lib/utils';
import type { ApprovalStatus, SignupRequest } from '@/api';
import { signupRequests as seed } from '@/mock';

const TABS: { value: ApprovalStatus; label: string }[] = [
  { value: 'pending', label: '대기' },
  { value: 'approved', label: '승인' },
  { value: 'rejected', label: '반려' },
];

const TYPE_LABEL = { engineer: '기술인', contractor: '협력사' } as const;

/**
 * 가입 승인 — 이 콘솔의 주 업무 화면.
 *
 * 설계 의도 세 가지:
 *  1) **대기 건이 기본 탭.** 운영자가 여기 오는 이유는 처리할 게 있어서다.
 *  2) **반려는 사유 필수.** 신청자에게 그대로 통보되므로 빈 반려는 막는다.
 *  3) **확인이 필요한 신호를 행에 표시한다** — 서류 미비, 외국인(체류자격 확인 필요).
 *     목록만 보고도 어떤 건을 먼저 열어봐야 하는지 알 수 있어야 한다.
 */
export default function SignupRequests() {
  const [rows, setRows] = useState<SignupRequest[]>(seed);
  const [tab, setTab] = useState<ApprovalStatus>('pending');
  const [keyword, setKeyword] = useState('');
  const [dialog, setDialog] = useState<{ mode: 'approve' | 'reject'; row: SignupRequest } | null>(null);

  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    return rows.filter(
      (r) =>
        r.status === tab &&
        (!k ||
          r.name.toLowerCase().includes(k) ||
          r.loginId.toLowerCase().includes(k) ||
          (r.affiliation ?? '').toLowerCase().includes(k)),
    );
  }, [rows, tab, keyword]);

  const pendingCount = rows.filter((r) => r.status === 'pending').length;

  function decide(reason: string) {
    if (!dialog) return;
    const { mode, row } = dialog;
    // ⚠️ 실제로는 api.approveSignup / api.rejectSignup 호출. 지금은 로컬 상태만 갱신한다.
    setRows((prev) =>
      prev.map((r) =>
        r.id === row.id
          ? {
              ...r,
              status: mode === 'approve' ? 'approved' : 'rejected',
              rejectReason: mode === 'reject' ? reason : null,
              decidedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
              decidedBy: '김창섭',
            }
          : r,
      ),
    );
    setDialog(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight">가입 승인</h1>
          <p className="text-muted-foreground mt-0.5 text-xs">
            기술인·협력사의 가입 신청을 검토하고 승인하거나 반려합니다.
          </p>
        </div>
        {pendingCount > 0 && (
          <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-700 dark:text-amber-400">
            대기 {pendingCount}건
          </span>
        )}
      </header>

      {/* 상태 탭 */}
      <div className="flex items-center gap-1 border-b" role="tablist">
        {TABS.map((t) => {
          const count = rows.filter((r) => r.status === t.value).length;
          const active = tab === t.value;
          return (
            <button
              key={t.value}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.value)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'border-primary text-foreground border-b-2'
                  : 'text-muted-foreground hover:text-foreground border-b-2 border-transparent',
              )}
            >
              {t.label}
              <span className="text-muted-foreground text-xs tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      <label className="bg-card flex items-center gap-2 rounded-xl border px-3 py-2">
        <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="성명 · 업체명 · 아이디로 검색"
          className="h-8 w-full bg-transparent text-sm outline-none"
        />
      </label>

      <div className="bg-card overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground bg-secondary/50 border-b">
              {['구분', '성명 / 업체명', '아이디', '소속', '연락처', '서류', '신청일시', ''].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-muted-foreground py-12 text-center text-sm">
                  해당하는 신청이 없습니다.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="hover:bg-secondary/40 border-b transition-colors last:border-0">
                  <td className="px-3 py-2.5">
                    <span className="bg-secondary rounded px-1.5 py-0.5 text-[11px] font-medium">
                      {TYPE_LABEL[r.type]}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1.5 font-medium">
                      {r.name}
                      {/* 외국인은 체류자격 서류를 추가로 확인해야 한다 */}
                      {r.foreigner && (
                        <span
                          title="외국인 — 체류자격 확인 필요"
                          className="inline-flex items-center gap-0.5 rounded bg-blue-500/15 px-1 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-400"
                        >
                          <Globe className="size-2.5" aria-hidden />
                          외국인
                        </span>
                      )}
                    </span>
                    {r.businessNo && (
                      <span className="text-muted-foreground text-[11px]">{r.businessNo}</span>
                    )}
                  </td>
                  <td className="text-muted-foreground px-3 py-2.5 text-xs">{r.loginId}</td>
                  <td className="px-3 py-2.5 text-xs">{r.affiliation ?? '—'}</td>
                  <td className="text-muted-foreground px-3 py-2.5 text-xs tabular-nums">{r.phone}</td>
                  <td className="px-3 py-2.5">
                    {r.documentCount === 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                        <FileWarning className="size-3.5" aria-hidden />
                        미제출
                      </span>
                    ) : (
                      <span className="text-xs tabular-nums">{r.documentCount}건</span>
                    )}
                  </td>
                  <td className="text-muted-foreground px-3 py-2.5 text-xs tabular-nums">
                    {r.requestedAt}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {r.status === 'pending' ? (
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDialog({ mode: 'approve', row: r })}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                        >
                          <Check className="size-3.5" aria-hidden />
                          승인
                        </button>
                        <button
                          type="button"
                          onClick={() => setDialog({ mode: 'reject', row: r })}
                          className="hover:bg-secondary inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition"
                        >
                          <X className="size-3.5" aria-hidden />
                          반려
                        </button>
                      </div>
                    ) : (
                      <div className="text-muted-foreground text-right text-[11px]">
                        <p>
                          {r.decidedAt} · {r.decidedBy}
                        </p>
                        {r.rejectReason && (
                          <p className="mt-0.5 max-w-56 truncate text-red-600 dark:text-red-400">
                            {r.rejectReason}
                          </p>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={dialog?.mode === 'approve'}
        title={`${dialog?.row.name ?? ''} 가입을 승인할까요?`}
        description="승인하면 즉시 로그인할 수 있게 되고, 신청자에게 알림이 전송됩니다."
        confirmLabel="승인"
        onConfirm={decide}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog?.mode === 'reject'}
        tone="danger"
        title={`${dialog?.row.name ?? ''} 가입을 반려할까요?`}
        description="반려 사유가 신청자에게 그대로 전달됩니다."
        confirmLabel="반려"
        reasonRequired
        reasonLabel="반려 사유"
        onConfirm={decide}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
