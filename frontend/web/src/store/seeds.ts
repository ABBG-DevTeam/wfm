import type { Entity } from './store';

/**
 * ⚠️ 초기 데이터. 회사·현장·사람 이름은 원본 화면에서 확인된 실제 값이다.
 * API가 붙으면 이 파일을 지운다.
 *
 * **키는 백엔드 리소스 이름과 맞춰 뒀다** — `sites` `contractors` `engineers` …
 */

export interface Site extends Entity {
  code: string; name: string; startDate: string; endDate: string;
  orderer: string; contractor: string;
  /** 배정된 진단표 */
  diagnosisPlus: string; diagnosisMinus: string;
  /** 위험도 점수 0~100 (높을수록 위험) */
  riskScore: number;
}

export interface Contractor extends Entity {
  type: 'above' | 'under';
  name: string; businessNo: string; representative: string; phone: string;
  loginId: string; createdAt: string;
  /** 소속 현장 id */
  siteIds: string[];
}

export interface Engineer extends Entity {
  duty: string; position: string; nationality: string; visa: string;
  affiliation: string; name: string; birthDate: string; phone: string;
  siteId: string; workStatus: string; docStatus: string; grade: string;
}

export interface Diagnostic extends Entity {
  evlStatus: string; siteId: string; line: string;
  subcontractor: string; engineer: string; birthDate: string;
  className: string; item: string; point: number; caseCount: number;
  approval: string; detectedAt: string; quarter: number;
}

export interface Notice extends Entity {
  target: 'under' | 'engineer';
  subject: string; writtenAt: string; pinned: boolean;
}

export interface Reference extends Entity {
  siteId: string; line: string; subject: string; writtenAt: string;
}

export interface Voc extends Entity {
  status: string; category: string; subject: string;
  writer: string; affiliation: string; createdAt: string;
}

export interface Manager extends Entity {
  loginId: string; name: string; role: string; createdAt: string;
}

export interface Attendance extends Entity {
  siteId: string; workDate: string; group: string;
  foreigner: number; elderly: number; male: number; female: number; other: number; isNew: number;
}

export const SITES: Site[] = [
  { id: 's1', code: 'PG-2026-01', name: 'SK하이닉스 청주 훅업공사', startDate: '2026-03-02', endDate: '2027-08-31', orderer: 'SK하이닉스', contractor: '세보엠이씨', diagnosisPlus: 'e17', diagnosisMinus: 'e18', riskScore: 48 },
  { id: 's2', code: 'IC-2026-02', name: 'SK 하이닉스 이천 훅업 공사', startDate: '2026-01-15', endDate: '2027-03-31', orderer: 'SK하이닉스', contractor: '세보엠이씨', diagnosisPlus: 'e17', diagnosisMinus: 'e18', riskScore: 22 },
  { id: 's3', code: 'IF-2026-03', name: 'SK하이닉스 동방성장협의회 인프라분과 공통과제', startDate: '2026-02-01', endDate: '2026-02-28', orderer: 'SK하이닉스', contractor: '한빛건설', diagnosisPlus: 'e17', diagnosisMinus: 'e18', riskScore: 71 },
];

export const CONTRACTORS: Contractor[] = [
  { id: 'a1', type: 'above', name: '세보엠이씨', businessNo: '123-45-67890', representative: '김대표', phone: '031-123-4567', loginId: 'sebo01', createdAt: '2026-03-02', siteIds: ['s1', 's2'] },
  { id: 'a2', type: 'above', name: '한빛건설', businessNo: '345-67-89012', representative: '박대표', phone: '031-345-6789', loginId: 'hanbit01', createdAt: '2026-03-11', siteIds: ['s3'] },
  { id: 'u1', type: 'under', name: '(주)대명이엔지', businessNo: '456-78-90123', representative: '이대표', phone: '031-456-7890', loginId: 'daemyung01', createdAt: '2026-03-05', siteIds: ['s1'] },
  { id: 'u2', type: 'under', name: '(주)탑엔지니어링', businessNo: '567-89-01234', representative: '최대표', phone: '031-567-8901', loginId: 'top01', createdAt: '2026-03-07', siteIds: ['s1'] },
  { id: 'u3', type: 'under', name: '(주)태성이엔씨', businessNo: '678-90-12345', representative: '정대표', phone: '031-678-9012', loginId: 'taesung01', createdAt: '2026-03-09', siteIds: ['s1', 's3'] },
  { id: 'u4', type: 'under', name: '(주)세보직영팀', businessNo: '789-01-23456', representative: '강대표', phone: '031-789-0123', loginId: 'sebodirect01', createdAt: '2026-03-12', siteIds: ['s2'] },
];

export const ENGINEERS: Engineer[] = [
  { id: 'e1201', duty: 'signaler', position: 'skilled', nationality: 'domestic', visa: '', affiliation: '(주)대명이엔지', name: '홍길동', birthDate: '1985-06-01', phone: '010-1111-2222', siteId: 's1', workStatus: 'active', docStatus: 'renewal', grade: 'C' },
  { id: 'e1202', duty: 'confinedSpace', position: 'helper', nationality: 'foreign', visa: 'E-9', affiliation: '(주)태성이엔씨', name: '응웬 반 남', birthDate: '1995-04-22', phone: '010-5551-2345', siteId: 's1', workStatus: 'active', docStatus: 'action', grade: 'D' },
  { id: 'e1203', duty: 'manage', position: 'leader', nationality: 'domestic', visa: '', affiliation: '(주)세보직영팀', name: '이민수', birthDate: '1988-08-08', phone: '010-9999-0000', siteId: 's2', workStatus: 'active', docStatus: 'normal', grade: 'A' },
  { id: 'e1204', duty: 'fireWatch', position: 'semiSkilled', nationality: 'domestic', visa: '', affiliation: '(주)탑엔지니어링', name: '박영호', birthDate: '1978-11-30', phone: '010-7777-8888', siteId: 's1', workStatus: 'active', docStatus: 'normal', grade: 'B' },
  { id: 'e1205', duty: 'attendant', position: 'skilled', nationality: 'foreign', visa: 'H-2', affiliation: '(주)대명이엔지', name: '김철수', birthDate: '1990-02-14', phone: '010-3333-4444', siteId: 's3', workStatus: 'active', docStatus: 'renewal', grade: 'B' },
];

export const DIAGNOSTICS: Diagnostic[] = [
  { id: '2074', evlStatus: 'IND_MINUS', siteId: 's1', line: 'M14', subcontractor: '(주)대명이엔지', engineer: '홍길동', birthDate: '1985-06-01', className: '보호구', item: '안전모 미착용', point: 0.2, caseCount: 2, approval: 'pending', detectedAt: '2026-07-26 14:30', quarter: 3 },
  { id: '2075', evlStatus: 'IND_MINUS', siteId: 's1', line: 'M16', subcontractor: '(주)태성이엔씨', engineer: '응웬 반 남', birthDate: '1995-04-22', className: '추락·개구부', item: '안전난간 미설치', point: 0.15, caseCount: 1, approval: 'approved', detectedAt: '2026-07-25 10:12', quarter: 3 },
  { id: '2076', evlStatus: 'COM_MINUS', siteId: 's1', line: 'M14', subcontractor: '(주)탑엔지니어링', engineer: '', birthDate: '', className: '정리정돈', item: '자재 적치 불량', point: 0.1, caseCount: 3, approval: 'confirmed', detectedAt: '2026-07-24 16:40', quarter: 3 },
  { id: '2072', evlStatus: 'IND_PLUS', siteId: 's1', line: 'M14', subcontractor: '(주)대명이엔지', engineer: '박영호', birthDate: '1978-11-30', className: '작업중지권 행사', item: '위험상황 발생 시 안전확보권 행사', point: 0.2, caseCount: 1, approval: 'approved', detectedAt: '2026-07-23 09:05', quarter: 3 },
  { id: '2073', evlStatus: 'IND_PLUS', siteId: 's2', line: 'M10', subcontractor: '(주)세보직영팀', engineer: '이민수', birthDate: '1988-08-08', className: '위험성평가 참여', item: '사전 위험요소 발굴 및 개선조치 등', point: 0.15, caseCount: 2, approval: 'pending', detectedAt: '2026-07-22 13:20', quarter: 3 },
  { id: '2060', evlStatus: 'IND_MINUS', siteId: 's3', line: '', subcontractor: '(주)태성이엔씨', engineer: '김철수', birthDate: '1990-02-14', className: '화기·전기', item: '화기감시자 미배치', point: 0.25, caseCount: 1, approval: 'rejected', detectedAt: '2026-05-14 11:00', quarter: 2 },
];

export const NOTICES: Notice[] = [
  { id: 'n85', target: 'under', subject: '인프라 분과 공통과제 운영 일정 안내 (2026.02.28 종료)', writtenAt: '2026-02-01', pinned: true },
  { id: 'n86', target: 'under', subject: '업체별 불합리 건수 현황 대시보드 반영 안내', writtenAt: '2026-06-14', pinned: false },
  { id: 'n25', target: 'engineer', subject: '기술인 제출서류 관리 및 자료실 공지 개선 요청', writtenAt: '2026-06-20', pinned: false },
];

export const REFERENCES: Reference[] = [
  { id: 'r2', siteId: 's1', line: 'M14', subject: '고소작업 안전작업 절차서', writtenAt: '2026-05-02' },
  { id: 'r3', siteId: 's1', line: 'M16', subject: '밀폐공간 작업 안전수칙', writtenAt: '2026-06-11' },
];

export const VOCS: Voc[] = [
  { id: '1', status: 'received', category: 'improvement', subject: '3층 개구부 안전난간 요청', writer: '홍길동', affiliation: '(주)대명이엔지', createdAt: '2026-07-25' },
  { id: '2', status: 'closed', category: 'inquiry', subject: 'TBM 자료 공유 요청', writer: '김철수', affiliation: '(주)태성이엔씨', createdAt: '2026-07-20' },
];

export const MANAGERS: Manager[] = [
  { id: 'm1', loginId: 'admin01', name: '김창섭', role: 'super', createdAt: '2026-01-02' },
];

export const ATTENDANCES: Attendance[] = [
  { id: 'at1', siteId: 's1', workDate: '2026-07-27', group: 'worker', foreigner: 128, elderly: 64, male: 452, female: 46, other: 12, isNew: 18 },
  { id: 'at2', siteId: 's1', workDate: '2026-07-27', group: 'manager', foreigner: 2, elderly: 9, male: 36, female: 4, other: 0, isNew: 1 },
  { id: 'at3', siteId: 's1', workDate: '2026-07-27', group: 'engineer', foreigner: 31, elderly: 18, male: 112, female: 12, other: 3, isNew: 6 },
];
