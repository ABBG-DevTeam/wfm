import type { Account, SignupRequest } from './api';

/**
 * ⚠️ 예시 데이터. 백엔드에 운영 관리자 API가 생기면 이 파일을 지우고
 * `api.listSignupRequests()` / `api.listAccounts()`로 갈아끼운다 (타입은 이미 동일).
 */
export const signupRequests: SignupRequest[] = [
  {
    id: 'r1', type: 'engineer', name: '응웬 반 남', loginId: 'nguyen01', phone: '01055512345',
    affiliation: '대한전기공사', businessNo: null, foreigner: true, documentCount: 2,
    status: 'pending', rejectReason: null, requestedAt: '2026-07-27 08:12', decidedAt: null, decidedBy: null,
  },
  {
    id: 'r2', type: 'engineer', name: '박영호', loginId: 'parkyh12', phone: '01077778888',
    affiliation: '세보엠이씨', businessNo: null, foreigner: false, documentCount: 3,
    status: 'pending', rejectReason: null, requestedAt: '2026-07-27 07:40', decidedAt: null, decidedBy: null,
  },
  {
    id: 'r3', type: 'contractor', name: '삼우설비', loginId: 'samwoo01', phone: '0221234567',
    affiliation: null, businessNo: '456-78-90123', foreigner: false, documentCount: 1,
    status: 'pending', rejectReason: null, requestedAt: '2026-07-26 16:05', decidedAt: null, decidedBy: null,
  },
  {
    id: 'r4', type: 'engineer', name: '김철수', loginId: 'kimcs90', phone: '01033334444',
    affiliation: '세보엠이씨', businessNo: null, foreigner: false, documentCount: 3,
    status: 'approved', rejectReason: null, requestedAt: '2026-07-24 09:30', decidedAt: '2026-07-24 11:02', decidedBy: '김창섭',
  },
  {
    id: 'r5', type: 'engineer', name: '이민수', loginId: 'leems', phone: '01099990000',
    affiliation: '한빛건설', businessNo: null, foreigner: false, documentCount: 0,
    status: 'rejected', rejectReason: '필수 제출서류(기초안전보건교육 이수증) 누락',
    requestedAt: '2026-07-23 13:20', decidedAt: '2026-07-23 15:44', decidedBy: '김창섭',
  },
];

export const accounts: Account[] = [
  {
    id: 'a1', type: 'staff', name: '김창섭', loginId: 'admin01', phone: '01012341234',
    affiliation: null, role: 'owner', status: 'active', lastLoginAt: '2026-07-27 08:41', createdAt: '2026-01-02',
  },
  {
    id: 'a2', type: 'contractor', name: '세보엠이씨', loginId: 'sebo01', phone: '0311234567',
    affiliation: null, role: 'admin', status: 'active', lastLoginAt: '2026-07-27 07:55', createdAt: '2026-03-02',
  },
  {
    id: 'a3', type: 'contractor', name: '대한전기공사', loginId: 'daehan01', phone: '0312345678',
    affiliation: null, role: 'admin', status: 'active', lastLoginAt: '2026-07-26 18:20', createdAt: '2026-03-05',
  },
  {
    id: 'a4', type: 'engineer', name: '홍길동', loginId: 'hong1985', phone: '01011112222',
    affiliation: '대한전기공사', role: 'member', status: 'active', lastLoginAt: '2026-07-27 06:12', createdAt: '2026-03-10',
  },
  {
    id: 'a5', type: 'engineer', name: '박영호', loginId: 'parkyh', phone: '01055556666',
    affiliation: '세보엠이씨', role: 'member', status: 'suspended', lastLoginAt: '2026-06-30 09:00', createdAt: '2026-04-01',
  },
];
