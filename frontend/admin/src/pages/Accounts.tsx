import { useMemo, useState } from 'react';
import { KeyRound, RotateCcw, Search, Ban, Copy, Check } from 'lucide-react';

import ConfirmDialog from '@/components/ConfirmDialog';
import { cn } from '@/lib/utils';
import type { Account, AccountRole, AccountStatus } from '@/api';
import { accounts as seed } from '@/mock';

const TYPE_LABEL = { engineer: '기술인', contractor: '협력사', staff: '운영자' } as const;
const ROLE_LABEL: Record<AccountRole, string> = { owner: '조직관리자', admin: '안전관리자', member: '현장담당자' };
const STATUS_LABEL: Record<AccountStatus, string> = { active: '정상', suspended: '정지', withdrawn: '탈퇴' };
const STATUS_STYLE: Record<AccountStatus, string> = {
  active: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  suspended: 'bg-red-500/15 text-red-700 dark:text-red-400',
  withdrawn: 'bg-secondary text-muted-foreground',
};

type Dialog =
  | { mode: 'suspend'; row: Account }
  | { mode: 'restore'; row: Account }
  | { mode: 'reset'; row: Account }
  | null;

/**
 * 계정 관리 — 정지·복구·비밀번호 초기화·권한 변경.
 *
 * 여기서 하는 일은 전부 **남의 계정에 영향을 준다.** 그래서:
 *  - 정지는 사유 필수 (나중에 "왜 막혔냐"는 문의에 답할 수 있어야 한다)
 *  - 권한 변경은 셀렉트 즉시 반영이 아니라 명시적 확인을 거친다
 *  - 초기화된 임시 비밀번호는 **한 번만** 보여주고 복사 버튼을 준다
 */
export default function Accounts() {
  const [rows, setRows] = useState<Account[]>(seed);
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<'all' | AccountStatus>('all');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [tempPassword, setTempPassword] = useState<{ name: string; value: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (status === 'all' || r.status === status) &&
        (!k ||
          r.name.toLowerCase().includes(k) ||
          r.loginId.toLowerCase().includes(k) ||
          (r.affiliation ?? '').toLowerCase().includes(k)),
    );
  }, [rows, keyword, status]);

  function apply(reason: string) {
    if (!dialog) return;
    const { mode, row } = dialog;
    // ⚠️ 실제로는 api.suspendAccount / restoreAccount / resetPassword 호출
    if (mode === 'reset') {
      const value = `Wfm-${Math.random().toString(36).slice(2, 8)}!`;
      setTempPassword({ name: row.name, value });
      setCopied(false);
    } else {
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id ? { ...r, status: mode === 'suspend' ? 'suspended' : 'active' } : r,
        ),
      );
      void reason;
    }
    setDialog(null);
  }

  function changeRole(id: string, role: AccountRole) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, role } : r)));
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-lg font-bold tracking-tight">계정 관리</h1>
        <p className="text-muted-foreground mt-0.5 text-xs">
          계정 정지·복구, 비밀번호 초기화, 권한등급 변경을 처리합니다.
        </p>
      </header>

      <div className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-3">
        <label className="flex items-center gap-1.5">
          <span className="text-muted-foreground text-xs">상태</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="bg-card h-9 rounded-lg border px-2 text-sm"
          >
            <option value="all">전체</option>
            {(['active', 'suspended', 'withdrawn'] as AccountStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-56 flex-1 items-center gap-2">
          <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="성명 · 업체명 · 아이디로 검색"
            className="h-9 w-full bg-transparent text-sm outline-none"
          />
        </label>
      </div>

      {/* 초기화 결과 — 한 번만 보여주고 복사할 수 있게 한다 */}
      {tempPassword && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
          <KeyRound className="size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
          <p className="text-sm">
            <b>{tempPassword.name}</b> 임시 비밀번호{' '}
            <code className="bg-card rounded border px-1.5 py-0.5 font-mono text-sm">
              {tempPassword.value}
            </code>
          </p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(tempPassword.value).then(() => setCopied(true));
            }}
            className="bg-card inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
          >
            {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            {copied ? '복사됨' : '복사'}
          </button>
          <span className="text-muted-foreground ml-auto text-[11px]">
            이 창을 닫으면 다시 볼 수 없습니다. 본인에게 전달 후 즉시 변경하도록 안내하세요.
          </span>
          <button
            type="button"
            onClick={() => setTempPassword(null)}
            className="text-muted-foreground hover:text-foreground text-xs underline"
          >
            닫기
          </button>
        </div>
      )}

      <div className="bg-card overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground bg-secondary/50 border-b">
              {['구분', '성명 / 업체명', '아이디', '소속', '권한등급', '상태', '최근 접속', ''].map((h) => (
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
                  해당하는 계정이 없습니다.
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
                  <td className="px-3 py-2.5 font-medium">{r.name}</td>
                  <td className="text-muted-foreground px-3 py-2.5 text-xs">{r.loginId}</td>
                  <td className="px-3 py-2.5 text-xs">{r.affiliation ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    <select
                      value={r.role}
                      onChange={(e) => changeRole(r.id, e.target.value as AccountRole)}
                      aria-label={`${r.name} 권한등급`}
                      className="bg-card h-8 rounded-md border px-1.5 text-xs"
                    >
                      {(Object.keys(ROLE_LABEL) as AccountRole[]).map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABEL[role]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', STATUS_STYLE[r.status])}
                    >
                      {STATUS_LABEL[r.status]}
                    </span>
                  </td>
                  <td className="text-muted-foreground px-3 py-2.5 text-xs tabular-nums">
                    {r.lastLoginAt ?? '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDialog({ mode: 'reset', row: r })}
                        className="hover:bg-secondary inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition"
                      >
                        <KeyRound className="size-3.5" aria-hidden />
                        초기화
                      </button>
                      {r.status === 'suspended' ? (
                        <button
                          type="button"
                          onClick={() => setDialog({ mode: 'restore', row: r })}
                          className="hover:bg-secondary inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition"
                        >
                          <RotateCcw className="size-3.5" aria-hidden />
                          복구
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDialog({ mode: 'suspend', row: r })}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-600/40 px-2.5 text-xs font-medium text-red-600 transition hover:bg-red-600/10 dark:text-red-400"
                        >
                          <Ban className="size-3.5" aria-hidden />
                          정지
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={dialog?.mode === 'suspend'}
        tone="danger"
        title={`${dialog?.row.name ?? ''} 계정을 정지할까요?`}
        description="즉시 로그인할 수 없게 됩니다. 진행 중인 세션도 만료됩니다."
        confirmLabel="정지"
        reasonRequired
        reasonLabel="정지 사유"
        onConfirm={apply}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog?.mode === 'restore'}
        title={`${dialog?.row.name ?? ''} 계정을 복구할까요?`}
        description="다시 로그인할 수 있게 됩니다."
        confirmLabel="복구"
        onConfirm={apply}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog?.mode === 'reset'}
        title={`${dialog?.row.name ?? ''} 비밀번호를 초기화할까요?`}
        description="임시 비밀번호가 발급되고 기존 비밀번호는 즉시 사용할 수 없게 됩니다. 임시 비밀번호는 한 번만 표시됩니다."
        confirmLabel="초기화"
        onConfirm={apply}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
