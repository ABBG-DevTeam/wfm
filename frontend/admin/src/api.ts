/**
 * ── 운영 관리자 API 클라이언트 ────────────────────────────────────────────
 * 백엔드는 성공·실패 모두 `{ code, message, statusCode, payload? }` 봉투로 응답한다.
 * 여기서 payload를 벗겨 주고, 실패는 `code`를 들고 있는 ApiError로 던진다.
 *
 * ⚠️ 이 콘솔이 쓰는 엔드포인트는 백엔드에 **아직 없다.**
 * 필요한 것: 가입 신청 목록·승인·반려, 계정 목록·정지·복구·비밀번호 초기화, 권한 변경.
 * 아래 `api` 객체가 그 계약(shape)을 정의해 두었으니, 백엔드가 생기면 mock만 걷어내면 된다.
 * ─────────────────────────────────────────────────────────────────────────
 */
const BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8085';
const PREFIX = import.meta.env.VITE_API_PREFIX ?? '/api/v1';

const TOKEN_KEY = 'wfm.admin.token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function req<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${BASE}${PREFIX}${path}`, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('NETWORK_ERROR', '네트워크 연결을 확인해 주세요.', 0);
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) clearToken();
    throw new ApiError(body?.code ?? 'UNKNOWN', body?.message ?? '알 수 없는 오류가 발생했습니다.', res.status);
  }
  return (body?.payload ?? null) as T;
}

// ── 도메인 타입 ─────────────────────────────────────────────────────────────

/** 가입 신청자 유형 — 기술인 개인, 협력사(업체) */
export type ApplicantType = 'engineer' | 'contractor';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type AccountStatus = 'active' | 'suspended' | 'withdrawn';
export type AccountRole = 'owner' | 'admin' | 'member';

export interface SignupRequest {
  id: string;
  type: ApplicantType;
  /** 기술인이면 성명, 협력사면 업체명 */
  name: string;
  loginId: string;
  phone: string;
  /** 소속 업체 (기술인만) */
  affiliation: string | null;
  /** 사업자등록번호 (협력사만) */
  businessNo: string | null;
  /** 외국인 여부 — 체류 서류 확인이 추가로 필요하다 */
  foreigner: boolean;
  documentCount: number;
  status: ApprovalStatus;
  /** 반려 사유 (반려된 건만) */
  rejectReason: string | null;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface Account {
  id: string;
  type: ApplicantType | 'staff';
  name: string;
  loginId: string;
  phone: string;
  affiliation: string | null;
  role: AccountRole;
  status: AccountStatus;
  lastLoginAt: string | null;
  createdAt: string;
}

export const api = {
  // ── 가입 승인 ──
  listSignupRequests: (status?: ApprovalStatus) =>
    req<SignupRequest[]>(`/admin/signup-requests${status ? `?status=${status}` : ''}`),
  approveSignup: (id: string) =>
    req<SignupRequest>(`/admin/signup-requests/${id}/approve`, { method: 'POST' }),
  rejectSignup: (id: string, reason: string) =>
    req<SignupRequest>(`/admin/signup-requests/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  // ── 계정 관리 ──
  listAccounts: () => req<Account[]>('/admin/accounts'),
  suspendAccount: (id: string, reason: string) =>
    req<Account>(`/admin/accounts/${id}/suspend`, { method: 'POST', body: JSON.stringify({ reason }) }),
  restoreAccount: (id: string) => req<Account>(`/admin/accounts/${id}/restore`, { method: 'POST' }),
  resetPassword: (id: string) =>
    req<{ temporaryPassword: string }>(`/admin/accounts/${id}/reset-password`, { method: 'POST' }),
  changeRole: (id: string, role: AccountRole) =>
    req<Account>(`/admin/accounts/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
};
