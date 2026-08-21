import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * 되돌리기 어려운 조작(가입 반려·계정 정지) 앞에 세우는 확인 대화상자.
 *
 * `reasonRequired`면 **사유 없이 진행할 수 없다.** 반려·정지는 상대방에게 통보되는
 * 처분이라, 사유가 비어 있으면 나중에 왜 그랬는지 아무도 대답할 수 없다.
 *
 * Esc로 닫히고, 열릴 때 첫 입력에 포커스가 간다 — 마우스 없이도 처리할 수 있어야 한다.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'default',
  reasonRequired,
  reasonLabel = '사유',
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  tone?: 'default' | 'danger';
  reasonRequired?: boolean;
  reasonLabel?: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const first = useRef<HTMLTextAreaElement | HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setReason('');
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const blocked = Boolean(reasonRequired) && reason.trim().length === 0;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute inset-0 bg-black/50" />

      <div className="bg-card relative w-full max-w-md rounded-xl border p-5 shadow-2xl">
        <div className="mb-3 flex items-start gap-3">
          {tone === 'danger' && (
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold">{title}</h2>
            {description && (
              <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="text-muted-foreground hover:text-foreground -mr-1 -mt-1 grid size-8 place-items-center rounded-lg transition"
          >
            <X className="size-4" />
          </button>
        </div>

        {reasonRequired && (
          <label className="mt-4 block">
            <span className="text-sm font-medium">
              {reasonLabel}
              <span className="ml-1 text-red-600" aria-hidden>*</span>
            </span>
            <textarea
              ref={first as React.RefObject<HTMLTextAreaElement>}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              // 사유는 상대방에게 그대로 전달된다 — 그 사실을 입력 시점에 알려 준다
              placeholder="신청자에게 그대로 전달됩니다. 무엇을 보완해야 하는지 적어 주세요."
              className="focus:border-ring focus:ring-ring/15 mt-1.5 w-full resize-none rounded-lg border px-3 py-2 text-sm outline-none transition focus:ring-2"
            />
          </label>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="hover:bg-secondary h-10 rounded-lg border px-4 text-sm font-medium transition"
          >
            취소
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={() => onConfirm(reason.trim())}
            className={cn(
              'h-10 rounded-lg px-4 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-45',
              tone === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-primary text-primary-foreground hover:opacity-90',
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
