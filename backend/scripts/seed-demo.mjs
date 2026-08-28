#!/usr/bin/env node
/**
 * ── 데모 데이터 시더 ──────────────────────────────────────────────────────
 * 원본 가디언(wfm.ai.kr) 분석 자료(docs/legacy-guardian)를 근거로 화면이 채워진
 * 상태를 만든다. 빈 화면으로는 정렬·집계·필터·신호등이 맞는지 볼 수가 없다.
 *
 * **원본에서 확인된 값**(그대로 씀): 현장 SK하이닉스 청주 훅업공사 · 라인 M14/M16/P&T5 ·
 *   원도급사 세보엠이씨 · 평가표 이름과 가점 항목 7개(배점 0.1~0.25) · 감점:가점 건수비(1115:654) ·
 *   직위/직무/체류자격/VOC 코드값.
 * **추정**(원본 미확보 — 바꿔도 되는 부분): 하수급사 상호·기술인 인적사항·감점 평가표 항목·
 *   출역 인원수·건설기계·공지/자료실/VOC 문구.  ← 전부 이 파일 상단 상수에 모아 뒀다.
 *
 * 쓰기는 **core(:8082)에 직접** 보낸다. 게이트웨이(:8080)는 IP당 1분 100회 제한이 있어
 * 수백 건 시딩이 429로 죽는다. core는 x-org-id/x-user-id 헤더로 신원을 받으므로
 * 도메인 규칙(점수 서버계산·스냅샷·참조검증)은 그대로 다 탄다.
 *
 * 실행:
 *   node scripts/seed-demo.mjs --email <owner이메일> --password <비번>
 *   node scripts/seed-demo.mjs ... --force-diagnostics   # 진단이 이미 많아도 더 넣기
 * ─────────────────────────────────────────────────────────────────────────
 */

const args = parseArgs(process.argv.slice(2));
const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8085';
const CORE = process.env.CORE_URL ?? 'http://localhost:8082';
const EMAIL = args.email ?? process.env.SEED_EMAIL;
const PASSWORD = args.password ?? process.env.SEED_PASSWORD;
const CONCURRENCY = Number(args.concurrency ?? 8);

/** 오늘 기준 — 데이터가 "지금"에 붙어야 대시보드(이번 분기·최근 1주)가 채워진다 */
const TODAY = new Date();
const YEAR = TODAY.getFullYear();

// ── 원본 확인값 ───────────────────────────────────────────────────────────
const ABOVE = { name: '세보엠이씨', businessNo: '123-45-6652' };

const SITES = [
  {
    code: 'CJ-652',
    name: 'SK하이닉스 청주 훅업공사',
    orderer: 'SK하이닉스',
    startDate: `${YEAR}-03-02`,
    endDate: `${YEAR + 1}-08-31`,
    lines: ['M14', 'M16', 'P&T5'], // 원본 대시보드 라인 선택값
    zipcode: '28126',
    addr1: '충청북도 청주시 흥덕구 흥덕로 100',
    addr2: 'M14 훅업 사무동',
    machineTarget: 40,
    noAccidentTarget: 365,
    noAccidentDaysAgo: 212,
    overview: '반도체 팹 훅업(Hook-up) 공사 — 배관·덕트·전기·계장 통합 시공',
  },
  {
    code: 'IC-2026-02',
    name: 'SK하이닉스 이천 클린룸 개선공사',
    orderer: 'SK하이닉스',
    startDate: `${YEAR}-05-11`,
    endDate: `${YEAR + 1}-04-30`,
    lines: ['M10', 'M14A'],
    zipcode: '17336',
    addr1: '경기도 이천시 부발읍 경충대로 2091',
    addr2: '클린룸 개선 현장사무소',
    machineTarget: 18,
    noAccidentTarget: 365,
    noAccidentDaysAgo: 78,
    overview: '가동 중 클린룸 부분 개선 — 무진 환경 유지 시공',
  },
];

/** 원본 평가표 이름 (현장 등록의 진단표 셀렉트 선택지 그대로) */
const EVAL_PLUS_NAME = '안전보건 가점활동 (원도급사/하수급사 공통)';
const EVAL_MINUS_NAME = '안전보건 감점지표 (원도급사/하수급사 공통)';

/** 가점 분류·항목 — **원본 `/admin/evaluation/view` 실제 등록값** (배점 소수) */
const PLUS_CLASSES = [
  { code: 'handRaise', name: '손들기 행사' },
  { code: 'stopWork', name: '작업중지권 행사' },
  { code: 'riskAssessment', name: '위험성평가 참여' },
  { code: 'emergencyDrill', name: '비상대응훈련 참여' },
  { code: 'award', name: '기타(수상 등)' },
  { code: 'improveSelf', name: '가점 부문 기타 개선활동(자체)' },
  { code: 'improveSpecial', name: '기타 개선활동(특화)' },
];
const PLUS_ITEMS = [
  { cls: 'handRaise', name: '작업 간 위험상황 발생 시 즉시 개입 등', point: 0.1 },
  { cls: 'stopWork', name: '위험상황 발생 시 안전확보권(작업중지권) 행사', point: 0.2 },
  { cls: 'riskAssessment', name: '사전 위험요소 발굴 및 개선조치 등', point: 0.15 },
  { cls: 'emergencyDrill', name: '훈련 및 교육 적극 참여 등', point: 0.1 },
  { cls: 'award', name: '안전 관련 수상 등 (자체 포함)', point: 0.25 },
  { cls: 'improveSelf', name: '안전 관련 적극 개입 활동 등 (자체 포함)', point: 0.25 },
  { cls: 'improveSpecial', name: '안전 관련 직무 및 업무 활동 우수 등', point: 0.25 },
];

/**
 * 감점 분류·항목 — **추정**. 원본 감점표 상세는 확보하지 못했다.
 * 분류 3종은 원본 대시보드 위젯 축(사건·사고 / 법규·규정 위반 1~3급 / 기타 위반 계도·권고)에서 역산했다.
 */
const MINUS_CLASSES = [
  { code: 'accident', name: '사건·사고' },
  { code: 'law', name: '법규·규정 위반' },
  { code: 'etcViolation', name: '기타 위반' },
];
const MINUS_ITEMS = [
  { cls: 'accident', name: '추락·낙하 등 고위험 사고 발생', point: 1.0 },
  { cls: 'accident', name: '협착·전도 등 일반 사고 발생', point: 0.5 },
  { cls: 'accident', name: '생활 안전사고(찰과·염좌 등)', point: 0.25 },
  { cls: 'law', name: '1급 — 추락방호조치 미실시(안전난간·개구부 덮개)', point: 0.75 },
  { cls: 'law', name: '1급 — 밀폐공간 작업절차 미준수', point: 0.75 },
  { cls: 'law', name: '1급 — 정전·활선 작업 안전조치 미이행', point: 0.75 },
  { cls: 'law', name: '2급 — 개인보호구 미착용', point: 0.5 },
  { cls: 'law', name: '2급 — 화기작업 허가 미이행', point: 0.5 },
  { cls: 'law', name: '2급 — 고소작업대·사다리 사용기준 위반', point: 0.5 },
  { cls: 'law', name: '3급 — 작업허가서 미비치', point: 0.25 },
  { cls: 'law', name: '3급 — 자재 적치·정리정돈 불량', point: 0.25 },
  { cls: 'etcViolation', name: '계도 — 경미한 안전수칙 미준수', point: 0.1 },
  { cls: 'etcViolation', name: '권고 — 반복 지적사항 미개선', point: 0.15 },
  { cls: 'etcViolation', name: '기타 — 현장 질서 저해 행위', point: 0.1 },
];

/** 직무별 필수 제출서류 — 원본 `field/insert`의 doc_nm + document_type + job_type 구조 (내용은 추정) */
const REQUIRED_DOCS = [
  { duty: 'manage', docName: '안전보건교육 이수증', validity: 'm12' },
  { duty: 'manage', docName: '건강진단 결과서', validity: 'm12' },
  { duty: 'manage', docName: '근로계약서 사본', validity: 'original' },
  { duty: 'workCommander', docName: '작업지휘자 지정서', validity: 'original' },
  { duty: 'workCommander', docName: '위험성평가 교육 이수증', validity: 'm12' },
  { duty: 'attendant', docName: '입회자 직무교육 이수증', validity: 'm12' },
  { duty: 'signaler', docName: '신호수 교육 이수증', validity: 'm6' },
  { duty: 'signaler', docName: '건강진단 결과서', validity: 'm12' },
  { duty: 'guide', docName: '유도자 직무교육 이수증', validity: 'm12' },
  { duty: 'controller', docName: '통제자 직무교육 이수증', validity: 'm12' },
  { duty: 'fireWatch', docName: '화기감시자 교육 이수증', validity: 'm6' },
  { duty: 'fireWatch', docName: '소화설비 취급교육 이수증', validity: 'm12' },
  { duty: 'hazardousGasA', docName: '가스·케미칼 취급 교육 이수증', validity: 'm3' },
  { duty: 'hazardousGasA', docName: '특수건강진단 결과서', validity: 'm6' },
  { duty: 'confinedSpace', docName: '밀폐공간 작업 교육 이수증', validity: 'm3' },
  { duty: 'confinedSpace', docName: '특수건강진단 결과서', validity: 'm6' },
  { duty: 'etc', docName: '안전보건교육 이수증', validity: 'm12' },
];

// ── 추정값(원본 미확보) ───────────────────────────────────────────────────
/** 하수급사 — 상호는 가상이다. 공정 구성만 훅업 현장 실제 구성을 따랐다. */
const SUBS = [
  { name: '(주)한성전기', businessNo: '214-81-31005', process: '전기·동력 배선', trade: '전기' },
  { name: '대성기계설비(주)', businessNo: '312-81-44219', process: '기계설비·장비 반입', trade: '기계' },
  { name: '(주)정우배관', businessNo: '128-86-90117', process: 'PROCESS 배관 시공', trade: '배관' },
  { name: '신영덕트(주)', businessNo: '506-81-22740', process: '덕트·환기 시공', trade: '덕트' },
  { name: '(주)태산소방', businessNo: '135-81-66802', process: '소방설비 시공', trade: '소방' },
  { name: '광진계장(주)', businessNo: '607-81-10933', process: '계장·제어 시공', trade: '계장' },
  { name: '(주)유일보온', businessNo: '410-81-58124', process: '보온·단열', trade: '보온' },
  { name: '명진크린룸(주)', businessNo: '220-88-71406', process: '크린룸 판넬·FFU', trade: '크린룸' },
];

const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '류', '홍'];
const GIVEN = ['민수', '성호', '재현', '동현', '준영', '태윤', '상철', '기훈', '영수', '광일', '경식', '진우', '용준', '세환', '병철', '수영', '현우', '정민', '대호', '찬영', '규현', '종석', '승우', '한솔', '태호'];
const FOREIGN = [
  { name: '응우옌 반 훙', nameEn: 'NGUYEN VAN HUNG', visa: 'E-9' },
  { name: '쩐 반 남', nameEn: 'TRAN VAN NAM', visa: 'E-9' },
  { name: '레 반 퐁', nameEn: 'LE VAN PHONG', visa: 'E-9' },
  { name: '팜 반 두', nameEn: 'PHAM VAN DU', visa: 'E-9' },
  { name: '호앙 반 손', nameEn: 'HOANG VAN SON', visa: 'E-9' },
  { name: '수라차이 분마', nameEn: 'SURACHAI BOONMA', visa: 'E-9' },
  { name: '아웅 묘', nameEn: 'AUNG MYO', visa: 'E-9' },
  { name: '리 지앙', nameEn: 'LI JIANG', visa: 'H-2' },
  { name: '왕 하이', nameEn: 'WANG HAI', visa: 'H-2' },
  { name: '장 밍', nameEn: 'ZHANG MING', visa: 'H-2' },
  { name: '진 철호', nameEn: 'JIN CHUL HO', visa: 'H-2' },
  { name: '박 성남', nameEn: 'PARK SUNG NAM', visa: 'H-2' },
  { name: '응우옌 티 란', nameEn: 'NGUYEN THI LAN', visa: 'E-7-4' },
  { name: '딘 반 콩', nameEn: 'DINH VAN CONG', visa: 'E-7-4' },
];

const POSITION_MIX = [
  ...rep('leader', 8), ...rep('skilled', 24), ...rep('semiSkilled', 16), ...rep('helper', 10), ...rep('etc', 2),
];
const DUTY_MIX = [
  ...rep('manage', 8), ...rep('workCommander', 6), ...rep('attendant', 5), ...rep('signaler', 12),
  ...rep('guide', 5), ...rep('controller', 4), ...rep('fireWatch', 8), ...rep('hazardousGasA', 4),
  ...rep('confinedSpace', 5), ...rep('etc', 3),
];

const MACHINE_MODELS = {
  aerialLift: ['G-1932 시저리프트', 'S-45 붐리프트', 'GS-2646 시저리프트', 'Z-45 굴절붐'],
  forklift: ['현대 25D-9', '두산 D30S-7', '클라크 C25', '도요타 8FD25'],
  crane: ['카고크레인 5톤', '카고크레인 11톤', '이동식 크레인 25톤'],
  excavator: ['미니굴착기 02W', '굴착기 06W', '굴착기 08W'],
  etc: ['고소작업차 12m', '지게차형 텔레핸들러', '진공흡착기', '용접기 트레일러'],
};

const NOTICES = [
  { target: 'under', subject: '[필독] 하절기 폭염 대비 옥외작업 중지 기준 안내', pinned: true },
  { target: 'under', subject: '3분기 산업안전보건위원회 개최 결과 통보', pinned: false },
  { target: 'under', subject: '협력사 안전관리 평가(가·감점) 이의신청 절차 안내', pinned: false },
  { target: 'under', subject: '고소작업대 사용 전 점검표 서식 변경 안내', pinned: false },
  { target: 'under', subject: '월간 안전보건 목표 및 추진계획 공유(7월)', pinned: false },
  { target: 'under', subject: '밀폐공간 작업허가 절차 강화 시행 안내', pinned: true },
  { target: 'engineer', subject: '기술인 앱 제출서류 갱신 요청 — 만료 예정자 확인 바랍니다', pinned: true },
  { target: 'engineer', subject: '신호수·화기감시자 보수교육 일정 안내', pinned: false },
  { target: 'engineer', subject: '외국인 근로자 안전교육(베트남어) 실시 안내', pinned: false },
  { target: 'engineer', subject: '개인보호구 지급 및 교체 신청 방법', pinned: false },
  { target: 'engineer', subject: '무재해 목표 달성 포상 안내(작업중지권 행사 우수자)', pinned: false },
  { target: 'engineer', subject: '혹서기 건강관리 및 온열질환 예방 수칙', pinned: false },
];

const REFERENCES = [
  '훅업공사 위험성평가표 서식(2026 개정)',
  '작업허가서(PTW) 표준 서식',
  '밀폐공간 작업 안전작업계획서 양식',
  '고소작업대 사용 전 점검표',
  'TBM 회의록 표준 양식',
  '중량물 취급 작업계획서 양식',
  '화기작업 허가서 및 감시자 배치 기준',
  '개인보호구 지급대장 양식',
  '월간 안전보건 활동 실적 보고 양식',
  '비상연락망 및 비상대응 절차서',
];

const VOCS = [
  { category: 'systemError', subject: '진단 등록 시 항목 목록이 비어서 나옵니다', status: 'closed' },
  { category: 'systemError', subject: '기술인 서류 첨부 후 저장이 안 됩니다', status: 'received' },
  { category: 'improvement', subject: '출역 등록 화면에서 전일 인원 복사 기능 요청', status: 'received' },
  { category: 'improvement', subject: '감점 이력 엑셀에 라인 컬럼 추가 요청', status: 'closed' },
  { category: 'improvement', subject: '대시보드 기간을 월 단위로도 볼 수 있으면 좋겠습니다', status: 'new' },
  { category: 'inquiry', subject: '가점 진단 승인은 누가 처리하나요?', status: 'closed' },
  { category: 'inquiry', subject: '서류 만료 임박 알림은 며칠 전부터 오나요?', status: 'closed' },
  { category: 'inquiry', subject: '하수급사 계정으로 타 업체 감점이 보이는지 문의', status: 'closed' },
  { category: 'etc', subject: '현장 라인 명칭 변경 요청(P&T5 → P&T5-A)', status: 'new' },
  { category: 'systemError', subject: '모바일에서 공지 첨부파일이 열리지 않습니다', status: 'received' },
  { category: 'improvement', subject: '건설기계 검사만료 임박 목록 필요', status: 'new' },
  { category: 'inquiry', subject: '외국인 기술인 체류자격 변경 시 처리 방법', status: 'canceled' },
];

const PLACES = [
  '3층 배관 랙 구간', '지하 1층 전기실', 'FAB 2층 덕트 설치구간', '옥상 실외기 반입구',
  '자재 야적장', 'CT동 지하 피트', '4층 크린룸 판넬 구간', '지상 1층 하역장',
  'UT동 계단실', '2층 케이블 트레이 구간', 'M/E실 앞 통로', '옥외 가설 계단',
];

// ── 실행 ─────────────────────────────────────────────────────────────────
const rand = mulberry32(20260729); // 고정 시드 — 재실행해도 같은 데이터가 나온다
let ctx = null;
const stats = {};

main().catch((err) => {
  console.error('\n❌ 시딩 실패:', err.message);
  if (err.detail) console.error(JSON.stringify(err.detail, null, 2));
  process.exit(1);
});

async function main() {
  if (!EMAIL || !PASSWORD) fail('--email, --password (또는 SEED_EMAIL/SEED_PASSWORD)가 필요합니다.');
  ctx = await login();
  console.log(`▶ 대상 조직 ${ctx.orgId} (${EMAIL})`);
  console.log(`▶ core=${CORE} · 오늘=${iso(TODAY)}\n`);

  const evaluations = await seedEvaluations();
  const above = await seedAbove();
  const subs = await seedSubs();
  const sites = await seedSites(above, evaluations);
  await linkSubsToSites(subs, sites);
  const engineers = await seedEngineers(sites, subs);
  await seedDiagnostics(sites, subs, engineers, above);
  await seedAttendances(sites);
  await seedMachines(sites, subs);
  await seedContents(sites);
  await seedCommitteeAndHealth(sites);

  console.log('\n✅ 완료');
  for (const [k, v] of Object.entries(stats)) console.log(`   ${k.padEnd(14)} ${v}`);
  console.log('\n   확인: http://localhost:3009  (대시보드 → 현장 선택)');
}

// ── 평가표 ────────────────────────────────────────────────────────────────
async function seedEvaluations() {
  const existing = (await get('/evaluations', { size: 500 })).rows;
  const out = {};

  for (const [key, name, pointType, classes, items] of [
    ['plus', EVAL_PLUS_NAME, 'plus', PLUS_CLASSES, PLUS_ITEMS],
    ['minus', EVAL_MINUS_NAME, 'minus', MINUS_CLASSES, MINUS_ITEMS],
  ]) {
    // 이름이 정확히 같거나(재실행), 같은 부호의 "안전보건 …" 표가 이미 있으면 그걸 쓴다.
    // 새로 만들면 평가표 목록에 같은 표가 두 개 쌓인다.
    const found =
      existing.find((e) => e.name === name) ??
      existing.find((e) => e.pointType === pointType && e.name.startsWith('안전보건'));

    let evaluation = found;
    if (!evaluation) {
      evaluation = await post('/evaluations', { name, pointType, itemCount: 40 });
      bump('평가표', 1);
    } else if (evaluation.name !== name) {
      evaluation = await patch(`/evaluations/${evaluation.id}`, { name, itemCount: 40 });
    }

    /**
     * 항목 일괄 저장은 **통째 교체**다. 두 가지를 지켜야 한다:
     *  - 기존 분류·항목 id를 그대로 넘겨야 이미 등록된 진단이 참조를 잃지 않는다.
     *  - 내 목록에 없는 기존 분류도 payload에 실어 보낸다 — 빼면 삭제 대상이 되고,
     *    진단이 쓰고 있으면 EVALUATION_CLASS_IN_USE로 전체가 롤백된다.
     * classId가 필요해 2단계로 나눈다(1차 분류 저장 → id 확보 → 2차 항목 저장).
     */
    const before = await get(`/evaluations/${evaluation.id}`);
    const mine = new Set(classes.map((c) => c.code));
    const byCode = new Map((before.classes ?? []).map((c) => [c.code ?? c.name, c]));
    const carryOver = (before.classes ?? [])
      .filter((c) => !mine.has(c.code))
      .map((c) => ({ id: c.id, code: c.code ?? undefined, name: c.name, sortOrder: c.sortOrder ?? 99 }));
    const classPayload = [
      ...classes.map((c, i) => ({
        ...(byCode.has(c.code) ? { id: byCode.get(c.code).id } : {}),
        code: c.code,
        name: c.name,
        sortOrder: i,
      })),
      ...carryOver,
    ];

    await put(`/evaluations/${evaluation.id}/items`, { classes: classPayload, items: [] });
    const mid = await get(`/evaluations/${evaluation.id}`);
    const idByCode = new Map((mid.classes ?? []).map((c) => [c.code ?? c.name, c.id]));
    const itemIdByName = new Map((mid.items ?? []).map((it) => [it.name, it.id]));

    const itemPayload = items.map((it, i) => ({
      ...(itemIdByName.has(it.name) ? { id: itemIdByName.get(it.name) } : {}),
      classId: idByCode.get(it.cls),
      no: i + 1,
      name: it.name,
      point: it.point,
    }));
    await put(`/evaluations/${evaluation.id}/items`, {
      classes: classPayload.map((c) => ({ ...c, id: idByCode.get(c.code ?? c.name) ?? c.id })),
      items: itemPayload,
    });
    const final = await get(`/evaluations/${evaluation.id}`);
    out[key] = { id: evaluation.id, items: final.items ?? [] };
    bump('평가표 항목', itemPayload.length);
  }
  return out;
}

// ── 업체 ─────────────────────────────────────────────────────────────────
async function seedAbove() {
  const rows = (await get('/contractors', { size: 500, type: 'above' })).rows;
  const found = rows.find((c) => c.name === ABOVE.name) ?? rows.find((c) => c.businessNo === ABOVE.businessNo);
  const body = {
    name: ABOVE.name,
    representative: '김태석',
    phone: '031-8092-7000',
    email: 'safety@sebo.example.co.kr',
    zipcode: '13494',
    addr1: '경기도 성남시 분당구 판교로 255',
    addr2: '세보엠이씨 사옥 7층',
    slogan: '안전이 곧 공정이다',
    noAccidentTarget: 365,
    accidentTarget: 0,
    lawsTarget: 12,
    etcTarget: 24,
  };
  const above = found
    ? await patch(`/contractors/${found.id}`, body)
    : await post('/contractors', { ...body, type: 'above', businessNo: ABOVE.businessNo });
  if (!found) bump('원도급사', 1);
  return above;
}

async function seedSubs() {
  const rows = (await get('/contractors', { size: 500, type: 'under' })).rows;
  const byNo = new Map(rows.map((c) => [c.businessNo, c]));
  const out = [];
  for (const [i, s] of SUBS.entries()) {
    const found = byNo.get(s.businessNo) ?? rows.find((c) => c.name === s.name);
    const body = {
      name: s.name,
      representative: `${pick(SURNAMES)}${pick(['성진', '재호', '동수', '광호', '병준', '태석'])}`,
      phone: `0${pickInt(2, 6)}1-${pickInt(200, 999)}-${pickInt(1000, 9999)}`,
      email: `safety${i + 1}@partner.example.co.kr`,
      process: s.process,
      slogan: pick(['무재해 사업장 실현', '기본을 지키는 안전', '작업 전 점검, 작업 중 확인']),
      noAccidentTarget: 365,
      accidentTarget: 0,
      lawsTarget: pickInt(4, 10),
      etcTarget: pickInt(8, 20),
    };
    const saved = found
      ? await patch(`/contractors/${found.id}`, body)
      : await post('/contractors', { ...body, type: 'under', businessNo: s.businessNo });
    if (!found) bump('하수급사', 1);
    out.push({ ...saved, trade: s.trade });
  }
  return out;
}

// ── 현장 ─────────────────────────────────────────────────────────────────
async function seedSites(above, evaluations) {
  const rows = (await get('/sites', { size: 500 })).rows;
  const out = [];

  for (const s of SITES) {
    const found = rows.find((r) => r.code === s.code);
    const current = found ? await get(`/sites/${found.id}`) : null;
    const lineIdByName = new Map((current?.lines ?? []).map((l) => [l.name, l.id]));
    const docIdByKey = new Map((current?.requiredDocs ?? []).map((d) => [`${d.duty}|${d.docName}`, d.id]));

    const body = {
      name: s.name,
      startDate: s.startDate,
      endDate: s.endDate,
      orderer: s.orderer,
      aboveContractorId: above.id,
      evaluationPlusId: evaluations.plus.id,
      evaluationMinusId: evaluations.minus.id,
      overview: s.overview,
      zipcode: s.zipcode,
      addr1: s.addr1,
      addr2: s.addr2,
      machineTarget: s.machineTarget,
      noAccidentTarget: s.noAccidentTarget,
      noAccidentSince: iso(daysAgo(s.noAccidentDaysAgo)),
      lines: s.lines.map((name, i) => ({
        ...(lineIdByName.has(name) ? { id: lineIdByName.get(name) } : {}),
        name,
        sortOrder: i,
      })),
      requiredDocs: REQUIRED_DOCS.map((d, i) => ({
        ...(docIdByKey.has(`${d.duty}|${d.docName}`) ? { id: docIdByKey.get(`${d.duty}|${d.docName}`) } : {}),
        duty: d.duty,
        docName: d.docName,
        validity: d.validity,
        renewalWindowDays: 30,
        sortOrder: i,
      })),
    };

    const saved = found
      ? await patch(`/sites/${found.id}`, body)
      : await post('/sites', { ...body, code: s.code });
    if (!found) bump('현장', 1);

    const detail = await get(`/sites/${saved.id}`);
    out.push({ ...detail, meta: s });
  }
  return out;
}

/** 업체 투입 — 원도급사 화면의 "하수급사 다중 추가"에 대응한다 */
async function linkSubsToSites(subs, sites) {
  for (const [i, sub] of subs.entries()) {
    // 앞 6개사는 두 현장 모두, 나머지는 청주만 — 현장 필터가 실제로 갈리게 한다
    const targets = i < 6 ? sites : [sites[0]];
    await patch(`/contractors/${sub.id}`, {
      sites: targets.map((s) => ({
        siteId: s.id,
        startDate: s.meta.startDate,
        endDate: s.meta.endDate,
        scope: sub.process ?? undefined,
      })),
    });
  }
  bump('현장 투입', subs.length);
}

// ── 기술인 ───────────────────────────────────────────────────────────────
async function seedEngineers(sites, subs) {
  const existing = (await get('/engineers', { size: 500 })).rows;
  const byLoginId = new Map(existing.filter((e) => e.loginId).map((e) => [e.loginId, e]));
  const TOTAL = 60;
  const tasks = [];

  for (let i = 0; i < TOTAL; i++) {
    const loginId = `eng${String(i + 1).padStart(3, '0')}`;
    const foreign = i % 4 === 3 && FOREIGN[Math.floor(i / 4)] ? FOREIGN[Math.floor(i / 4)] : null;
    const site = i < 42 ? sites[0] : sites[1];
    const sub = subs[i % (site === sites[0] ? subs.length : 6)];
    const position = POSITION_MIX[i % POSITION_MIX.length];
    const duty = DUTY_MIX[i % DUTY_MIX.length];
    const birthYear = 1962 + Math.floor(rand() * 40);
    const startDate = iso(daysAgo(pickInt(20, 400)));
    const workStatus = i >= 57 ? (i === 59 ? 'retired' : 'leave') : 'active';

    const body = {
      name: foreign ? foreign.name : `${pick(SURNAMES)}${pick(GIVEN)}`,
      ...(foreign ? { nameEn: foreign.nameEn, nationality: 'foreign', visa: foreign.visa } : { nationality: 'domestic' }),
      gender: foreign?.nameEn?.includes('THI') ? 'F' : rand() < 0.06 ? 'F' : 'M',
      birthDate: `${birthYear}-${pad(pickInt(1, 12))}-${pad(pickInt(1, 28))}`,
      phone: `010-${pickInt(2000, 9999)}-${pickInt(1000, 9999)}`,
      bloodRh: rand() < 0.95 ? 'RH+' : 'RH-',
      bloodType: pick(['A', 'B', 'O', 'AB']),
      contractorId: sub.id,
      siteId: site.id,
      position,
      duty,
      startDate,
      workStatus,
      loginId,
      interviewStatus: rand() < 0.8 ? '완료' : '예정',
      healthStatus: rand() < 0.85 ? '정상' : '관찰',
      documents: buildDocuments(site, duty, i),
    };

    const found = byLoginId.get(loginId);
    tasks.push(async () => {
      const saved = found ? await patch(`/engineers/${found.id}`, body) : await post('/engineers', body);
      if (!found) bump('기술인', 1);
      return { ...saved, siteId: site.id, contractorId: sub.id };
    });
  }
  return pMap(tasks);
}

/**
 * 제출서류 — 신호등이 한쪽으로 쏠리지 않게 섞는다.
 * 만료일은 보내지 않는다. 발급일 + 현장 정의 유효기간으로 **서버가 계산**한다.
 */
function buildDocuments(site, duty, i) {
  const required = (site.requiredDocs ?? []).filter((d) => d.duty === duty);
  const mode = i % 12 === 5 ? 'missing' : i % 12 === 7 ? 'expired' : i % 12 === 3 ? 'expiring' : 'normal';

  return required
    .map((d, k) => {
      if (mode === 'missing' && k === 0) return null; // 한 건만 빠뜨린다 → 🔴 조치필요
      const months = { m1: 1, m3: 3, m6: 6, m12: 12, m18: 18, m24: 24, m36: 36 }[d.validity] ?? null;
      let issuedDaysAgo;
      if (months === null) issuedDaysAgo = pickInt(60, 400);
      else if (mode === 'expired' && k === 0) issuedDaysAgo = months * 30 + pickInt(10, 60);
      else if (mode === 'expiring' && k === 0) issuedDaysAgo = months * 30 - pickInt(5, 25);
      else issuedDaysAgo = Math.max(1, Math.floor(months * 30 * (0.1 + rand() * 0.5)));
      return {
        requiredDocId: d.id,
        docName: d.docName,
        issuedAt: iso(daysAgo(issuedDaysAgo)),
        fileName: `${d.docName}.pdf`,
      };
    })
    .filter(Boolean);
}

// ── 진단 ─────────────────────────────────────────────────────────────────
async function seedDiagnostics(sites, subs, engineers, above) {
  const already = (await get('/diagnostics', { size: 1 })).total;
  if (already >= 200 && !args['force-diagnostics']) {
    console.log(`· 진단 ${already}건이 이미 있어 건너뜀 (--force-diagnostics로 강제)`);
    return;
  }

  // 원본 건수비 감점 1,115 : 가점 654 ≈ 63 : 37
  const PLAN = [
    { evlStatus: 'IND_MINUS', count: 105 },
    { evlStatus: 'COM_MINUS', count: 60 },
    { evlStatus: 'IND_PLUS', count: 62 },
    { evlStatus: 'COM_PLUS', count: 33 },
  ];
  const active = engineers.filter((e) => e.workStatus === 'active');
  const tasks = [];

  for (const { evlStatus, count } of PLAN) {
    const plus = evlStatus.endsWith('_PLUS');
    for (let n = 0; n < count; n++) {
      tasks.push(async () => {
        const engineer = plus
          ? pick(active) // 가점은 골고루
          : rand() < 0.45
            ? active[Math.floor(rand() * Math.min(18, active.length))] // 감점은 상위 몇 명에 몰린다
            : pick(active);
        const site = sites.find((s) => s.id === engineer.siteId) ?? sites[0];
        const items = (plus ? site.evaluationPlusId : site.evaluationMinusId)
          ? await itemsOf(site, plus)
          : [];
        if (!items.length) return null;
        const item = weightedItem(items, plus);
        const detectedAt = randomWorkMoment();

        const created = await post('/diagnostics', {
          evlStatus,
          siteId: site.id,
          lineId: pick(site.lines ?? [])?.id,
          aboveContractorId: above.id,
          ...(evlStatus.startsWith('IND_')
            ? { engineerId: engineer.id, contractorId: engineer.contractorId }
            : { contractorId: pick(subs).id }),
          itemId: item.id,
          caseCount: rand() < 0.78 ? 1 : pickInt(2, 3),
          detectedAt,
          place: pick(PLACES),
          note: plus
            ? pick(['현장 순회 중 확인', '협력사 자체 보고', 'TBM 중 제안 채택'])
            : pick(['정기 안전점검 지적', '불시 점검 적발', '합동 순회점검 지적']),
        });
        bump('진단', 1);

        // 승인 흐름 — 집계에 잡히는 건 approved·confirmed뿐이다
        const roll = rand();
        if (roll < 0.6) {
          await post(`/diagnostics/${created.id}/decision`, { status: 'approved' });
          await post(`/diagnostics/${created.id}/decision`, { status: 'confirmed' });
        } else if (roll < 0.82) {
          await post(`/diagnostics/${created.id}/decision`, { status: 'approved' });
        } else if (roll < 0.88) {
          await post(`/diagnostics/${created.id}/decision`, {
            status: 'rejected',
            reason: pick(['적발 대상자 상이 — 재확인 필요', '동일 건 중복 등록', '사진·근거 미첨부']),
          });
        } // 나머지는 승인대기(pending)로 남긴다
        return created;
      });
    }
  }
  await pMap(tasks);
}

/**
 * 등록 화면과 **같은 경로**로 항목을 얻는다: 현장+구분 → 분류 → 항목.
 * 평가표에서 직접 읽으면 현장에 배정되지 않은 표의 항목을 쓰게 되고, 그건 등록에서 막힌다.
 */
const itemCache = new Map();
async function itemsOf(site, plus) {
  const key = `${site.id}|${plus}`;
  if (!itemCache.has(key)) {
    const promise = (async () => {
      const classes = await get('/diagnostics/lookup/classes', {
        siteId: site.id,
        evlStatus: plus ? 'IND_PLUS' : 'IND_MINUS',
      });
      const lists = [];
      for (const c of classes ?? []) lists.push(await get('/diagnostics/lookup/items', { classId: c.id }));
      return lists.flat();
    })();
    itemCache.set(key, promise);
  }
  return itemCache.get(key);
}

/** 배점이 큰 항목일수록 드물게 — 고위험 사고가 경미 지적만큼 자주 나면 현실이 아니다 */
function weightedItem(items, plus) {
  if (plus) return pick(items);
  const weights = items.map((it) => 1 / (Number(it.point) + 0.15));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** 올해 1월~오늘 사이 평일 07~18시(KST) */
function randomWorkMoment() {
  const start = new Date(Date.UTC(YEAR, 0, 5));
  const span = TODAY.getTime() - start.getTime();
  // 최근으로 갈수록 조금 더 촘촘하게(제곱근 가중) — 이번 분기 대시보드가 비지 않게
  const t = start.getTime() + span * Math.pow(rand(), 0.75);
  const d = new Date(t);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
  if (d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 2);
  const hourKst = pickInt(7, 18);
  return `${iso(d)}T${pad(hourKst)}:${pad(pickInt(0, 59))}:00+09:00`;
}

// ── 출역 ─────────────────────────────────────────────────────────────────
async function seedAttendances(sites) {
  const tasks = [];
  for (const site of sites) {
    const scale = site.meta.code === 'CJ-652' ? 1 : 0.35;
    for (let d = 70; d >= 0; d--) {
      const day = daysAgo(d);
      if (day.getUTCDay() === 0) continue; // 일요일 휴무
      const sat = day.getUTCDay() === 6;
      const factor = (sat ? 0.45 : 1) * scale * (0.9 + rand() * 0.2);
      const workerMale = Math.round(210 * factor);
      const rows = [
        {
          group: 'worker',
          male: workerMale,
          female: Math.round(9 * factor),
          other: 0,
          foreigner: Math.round(workerMale * (0.18 + rand() * 0.06)),
          elderly: Math.round(workerMale * (0.12 + rand() * 0.05)),
          newcomer: sat ? 0 : pickInt(0, 6),
        },
        {
          group: 'manager',
          male: Math.round(19 * factor),
          female: Math.round(3 * factor),
          other: 0,
          foreigner: 0,
          elderly: Math.round(2 * factor),
          newcomer: rand() < 0.1 ? 1 : 0,
        },
        {
          group: 'engineer',
          male: Math.round(34 * factor),
          female: Math.round(2 * factor),
          other: 0,
          foreigner: Math.round(6 * factor),
          elderly: Math.round(5 * factor),
          newcomer: rand() < 0.15 ? 1 : 0,
        },
      ];
      tasks.push(async () => {
        await post('/attendances', { siteId: site.id, workDate: iso(day), rows });
        bump('출역(일자)', 1);
      });
    }
  }
  await pMap(tasks);
}

// ── 건설기계 ─────────────────────────────────────────────────────────────
async function seedMachines(sites, subs) {
  const existing = (await get('/machines', { size: 500 })).rows;
  const byPlate = new Set(existing.map((m) => m.plateNo).filter(Boolean));
  const MIX = [
    ...rep('aerialLift', 14), ...rep('forklift', 8), ...rep('crane', 5),
    ...rep('excavator', 4), ...rep('etc', 4),
  ];
  const tasks = [];
  MIX.forEach((type, i) => {
    const plateNo = `${pickInt(10, 99)}${pick(['가', '나', '다', '라', '마'])} ${pickInt(1000, 9999)}`;
    if (byPlate.has(plateNo)) return;
    const site = i < 24 ? sites[0] : sites[1];
    const status = rand() < 0.72 ? 'operating' : rand() < 0.7 ? 'standby' : rand() < 0.6 ? 'repair' : 'released';
    tasks.push(async () => {
      await post('/machines', {
        siteId: site.id,
        contractorId: pick(subs).id,
        type,
        model: pick(MACHINE_MODELS[type]),
        plateNo,
        driver: `${pick(SURNAMES)}${pick(['성수', '동필', '재만', '광수', '병호', '태식'])}`,
        inspectionDue: iso(daysFromNow(pickInt(-20, 300))), // 몇 대는 만료 임박·경과
        startDate: iso(daysAgo(pickInt(10, 200))),
        status,
      });
      bump('건설기계', 1);
    });
  });
  await pMap(tasks);
}

// ── 공지 · 자료실 · VOC ──────────────────────────────────────────────────
async function seedContents(sites) {
  const notices = (await get('/notices', { size: 500 })).rows;
  const refs = (await get('/references', { size: 500 })).rows;
  const vocs = (await get('/vocs', { size: 500 })).rows;
  const tasks = [];

  NOTICES.forEach((n, i) => {
    if (notices.some((r) => r.subject === n.subject)) return;
    tasks.push(async () => {
      await post('/notices', {
        target: n.target,
        subject: n.subject,
        content: `${n.subject}\n\n자세한 내용은 첨부와 현장 안전관리자 안내를 확인해 주십시오.\n문의: 현장 안전보건팀`,
        siteId: i % 3 === 2 ? sites[1].id : sites[0].id,
        pinned: n.pinned,
        writtenAt: iso(daysAgo(pickInt(1, 90))),
      });
      bump('공지', 1);
    });
  });

  REFERENCES.forEach((subject, i) => {
    if (refs.some((r) => r.subject === subject)) return;
    const site = i % 3 === 2 ? sites[1] : sites[0];
    tasks.push(async () => {
      await post('/references', {
        subject,
        content: `${subject} — 최신본입니다. 이전 서식은 폐기해 주십시오.`,
        siteId: site.id,
        lineId: pick(site.lines ?? [])?.id,
        writtenAt: iso(daysAgo(pickInt(3, 150))),
      });
      bump('자료실', 1);
    });
  });

  VOCS.forEach((v, i) => {
    if (vocs.some((r) => r.subject === v.subject)) return;
    tasks.push(async () => {
      const created = await post('/vocs', {
        category: v.category,
        subject: v.subject,
        content: `${v.subject}에 대해 확인 부탁드립니다.`,
        siteId: i % 3 === 2 ? sites[1].id : sites[0].id,
        writerName: `${pick(SURNAMES)}${pick(['현수', '준혁', '민재', '지훈', '정우'])}`,
        writerAffiliation: pick(SUBS).name,
      });
      bump('VOC', 1);
      // 상태 변경은 답변과 함께만 가능하다 — 사유 없는 종료를 막는 설계
      if (v.status !== 'new') {
        await post(`/vocs/${created.id}/replies`, {
          body:
            v.status === 'closed'
              ? '확인 후 조치 완료했습니다. 추가 문의는 재등록 부탁드립니다.'
              : v.status === 'canceled'
                ? '중복 등록으로 취소 처리합니다.'
                : '접수했습니다. 확인 후 회신드리겠습니다.',
          status: v.status,
        });
      }
    });
  });

  await pMap(tasks);
}

// ── 산업안전보건위원회 · 보건 ────────────────────────────────────────────
async function seedCommitteeAndHealth(sites) {
  const quarters = [1, 2, 3, 4].filter((q) => q <= Math.floor(TODAY.getMonth() / 3) + 1);
  const tasks = [];
  for (const site of sites) {
    for (const quarter of quarters) {
      tasks.push(async () => {
        const resolutions = pickInt(6, 14);
        await post('/committees', {
          siteId: site.id,
          year: YEAR,
          quarter,
          heldAt: iso(new Date(Date.UTC(YEAR, (quarter - 1) * 3 + 1, pickInt(10, 25)))),
          attendanceRate: Number((82 + rand() * 16).toFixed(1)),
          resolutions,
          processed: Math.max(0, resolutions - pickInt(0, 3)),
          note: '분기 정기회의 — 위험성평가 결과 및 개선요구 사항 심의',
        });
        bump('위원회', 1);

        const target = site.meta.code === 'CJ-652' ? pickInt(240, 300) : pickInt(70, 110);
        const examined = Math.round(target * (0.82 + rand() * 0.16));
        await post('/health-records', {
          siteId: site.id,
          year: YEAR,
          quarter,
          targetCount: target,
          examinedCount: examined,
          findingCount: Math.round(examined * (0.1 + rand() * 0.08)),
          focusCount: Math.round(examined * (0.03 + rand() * 0.03)),
          cardioHighCount: Math.round(examined * (0.02 + rand() * 0.03)),
        });
        bump('보건', 1);
      });
    }
  }
  await pMap(tasks);
}

// ── HTTP ─────────────────────────────────────────────────────────────────
async function login() {
  const res = await fetch(`${GATEWAY}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) fail(`로그인 실패 (${res.status}) ${json.code ?? ''}`);
  const token = json.payload?.accessToken;
  if (!token) fail('accessToken을 받지 못했습니다.');
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  if (claims.role !== 'owner' && claims.role !== 'admin') {
    fail(`owner/admin 계정이 필요합니다 (현재 ${claims.role}).`);
  }
  return { orgId: claims.orgId, userId: claims.sub, role: claims.role };
}

function headers() {
  return {
    'Content-Type': 'application/json',
    'x-org-id': ctx.orgId,
    'x-user-id': ctx.userId,
    'x-user-role': ctx.role,
  };
}

async function request(method, path, { query, body } = {}) {
  const url = new URL(CORE + path);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetch(url, {
    method,
    headers: headers(),
    ...(body ? { body: JSON.stringify(strip(body)) } : {}),
  });
  const text = await res.text();
  const json = text ? safeJson(text) : null;
  if (!res.ok) {
    const err = new Error(`${method} ${path} → ${res.status} ${json?.code ?? ''}`);
    err.detail = json ?? text;
    throw err;
  }
  return json;
}

const get = (p, query) => request('GET', p, { query });
const post = (p, body) => request('POST', p, { body });
const patch = (p, body) => request('PATCH', p, { body });
const put = (p, body) => request('PUT', p, { body });

/** 빈 값은 보내지 않는다 — 게이트웨이·core 검증이 빈 문자열을 형식 오류로 잡는다 */
function strip(obj) {
  if (Array.isArray(obj)) return obj.map(strip);
  if (obj && typeof obj === 'object' && !(obj instanceof Date)) {
    return Object.fromEntries(
      Object.entries(obj)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => [k, strip(v)]),
    );
  }
  return obj;
}

// ── 유틸 ─────────────────────────────────────────────────────────────────
async function pMap(tasks) {
  const out = new Array(tasks.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const i = cursor++;
      out[i] = await tasks[i]();
    }
  });
  await Promise.all(workers);
  return out.filter((v) => v !== null && v !== undefined);
}

function bump(key, n) {
  stats[key] = (stats[key] ?? 0) + n;
  const total = Object.values(stats).reduce((a, b) => a + b, 0);
  if (total % 25 === 0) process.stdout.write(`\r· 진행 ${total}건`);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { out[key] = next; i++; } else out[key] = true;
  }
  return out;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (arr) => arr[Math.floor(rand() * arr.length)] ?? arr[0];
const pickInt = (min, max) => min + Math.floor(rand() * (max - min + 1));
// 함수 선언이어야 한다 — 상단 상수(POSITION_MIX 등)가 모듈 초기화 시점에 부른다
function rep(v, n) { return Array.from({ length: n }, () => v); }
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => new Date(TODAY.getTime() - n * 86400000);
const daysFromNow = (n) => new Date(TODAY.getTime() + n * 86400000);
const safeJson = (t) => { try { return JSON.parse(t); } catch { return null; } };
function fail(msg) { throw new Error(msg); }
