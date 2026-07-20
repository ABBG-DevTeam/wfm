import { calcExpiresAt, evaluateDocStatus, type RequiredDoc } from './doc-status';

/**
 * 서류 신호등은 "이 사람이 현장에 들어가도 되는가"를 판정한다.
 * 여기서 🔴를 🟢로 잘못 내면 자격 없는 사람이 통과한다 — 조용히 틀릴 수 있는 종류의 버그라
 * 경계값을 전부 못 박아 둔다.
 */
const TODAY = new Date('2026-07-27T00:00:00Z');

const req = (id: string, docName: string, window = 30): RequiredDoc => ({
  id,
  docName,
  validity: 'm12',
  renewalWindowDays: window,
});

describe('evaluateDocStatus', () => {
  it('요구 서류가 없으면 정상 — 판정할 게 없다', () => {
    expect(evaluateDocStatus([], [], TODAY).status).toBe('normal');
  });

  it('미제출이 하나라도 있으면 조치필요', () => {
    const r = evaluateDocStatus([req('d1', '신호수 교육이수증')], [], TODAY);
    expect(r.status).toBe('action');
    expect(r.missing).toEqual(['신호수 교육이수증']);
  });

  it('만료된 서류는 조치필요', () => {
    const r = evaluateDocStatus(
      [req('d1', '건강진단 결과서')],
      [{ requiredDocId: 'd1', docName: '건강진단 결과서', expiresAt: '2026-07-26' }],
      TODAY,
    );
    expect(r.status).toBe('action');
    expect(r.expired).toEqual(['건강진단 결과서']);
  });

  it('오늘 만료는 아직 유효하다 — 당일까지는 쓸 수 있다', () => {
    const r = evaluateDocStatus(
      [req('d1', '건강진단 결과서')],
      [{ requiredDocId: 'd1', docName: '건강진단 결과서', expiresAt: '2026-07-27' }],
      TODAY,
    );
    expect(r.status).toBe('renewal'); // 만료는 아니지만 임박
    expect(r.expired).toEqual([]);
  });

  it('갱신 기간(기본 30일) 안에 들어오면 갱신준비', () => {
    const r = evaluateDocStatus(
      [req('d1', '교육이수증')],
      [{ requiredDocId: 'd1', docName: '교육이수증', expiresAt: '2026-08-20' }], // 24일 남음
      TODAY,
    );
    expect(r.status).toBe('renewal');
    expect(r.expiring).toEqual(['교육이수증']);
  });

  it('갱신 기간 경계 하루 밖이면 정상', () => {
    const r = evaluateDocStatus(
      [req('d1', '교육이수증')],
      [{ requiredDocId: 'd1', docName: '교육이수증', expiresAt: '2026-08-27' }], // 31일 남음
      TODAY,
    );
    expect(r.status).toBe('normal');
  });

  it('만료 없는 원본 서류는 제출만 돼 있으면 통과', () => {
    const r = evaluateDocStatus(
      [{ id: 'd1', docName: '자격증 사본', validity: 'original', renewalWindowDays: 30 }],
      [{ requiredDocId: 'd1', docName: '자격증 사본', expiresAt: null }],
      TODAY,
    );
    expect(r.status).toBe('normal');
  });

  it('**최악값이 이긴다** — 9개가 멀쩡해도 1개가 만료면 조치필요', () => {
    const required = [req('d1', 'A'), req('d2', 'B'), req('d3', 'C')];
    const r = evaluateDocStatus(
      required,
      [
        { requiredDocId: 'd1', docName: 'A', expiresAt: '2027-01-01' }, // 정상
        { requiredDocId: 'd2', docName: 'B', expiresAt: '2026-08-01' }, // 임박
        { requiredDocId: 'd3', docName: 'C', expiresAt: '2026-01-01' }, // 만료
      ],
      TODAY,
    );
    expect(r.status).toBe('action');
  });

  it('현장 정의가 바뀌기 전에 낸 서류는 이름으로 구제한다', () => {
    const r = evaluateDocStatus(
      [req('new-id', '신호수 교육이수증')],
      [{ requiredDocId: null, docName: '신호수 교육이수증', expiresAt: '2027-01-01' }],
      TODAY,
    );
    expect(r.status).toBe('normal');
  });

  it('만료일이 깨진 값이면 통과시키지 않는다 — 조용한 🟢가 최악이다', () => {
    const r = evaluateDocStatus(
      [req('d1', '교육이수증')],
      [{ requiredDocId: 'd1', docName: '교육이수증', expiresAt: 'not-a-date' }],
      TODAY,
    );
    expect(r.status).toBe('action');
  });
});

describe('calcExpiresAt', () => {
  it('유효기간만큼 더한다', () => {
    expect(calcExpiresAt('2026-01-15', 'm12')).toBe('2027-01-15');
    expect(calcExpiresAt('2026-01-15', 'm6')).toBe('2026-07-15');
  });

  it('원본 서류는 만료가 없다', () => {
    expect(calcExpiresAt('2026-01-15', 'original')).toBeNull();
  });

  it('발급일이 없으면 계산할 수 없다', () => {
    expect(calcExpiresAt(null, 'm12')).toBeNull();
  });

  it('월말은 넘치지 않고 월말로 당긴다 — 1/31 + 1개월은 3/2가 아니라 2/28', () => {
    expect(calcExpiresAt('2026-01-31', 'm1')).toBe('2026-02-28');
  });

  it('윤년의 월말도 맞다', () => {
    expect(calcExpiresAt('2024-01-31', 'm1')).toBe('2024-02-29');
  });
});
