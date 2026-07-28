/** ⚠️ 예시 선택지. `GET /contractors?type=prime` · `GET /evaluations`가 붙으면 교체한다. */
export const aboveContractors = [
  { value: 'a1', label: '세보엠이씨' },
  { value: 'a2', label: '세보엠이씨_청주' },
  { value: 'a3', label: 'SK하이닉스 동방성장협의회 인프라분과' },
];

/** 평가표 = 진단 항목 마스터. 현장 등록에서 가점표·감점표로 하나씩 배정한다. */
export const evaluations = [
  { value: 'e17', label: '안전보건 가점활동 (원도급사/하수급사 공통)' },
  { value: 'e18', label: '안전보건 감점지표 (원도급사/하수급사 공통)' },
];
