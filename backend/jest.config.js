/** 모노레포 전역 Jest 설정 (ts-jest). apps/libs의 *.spec.ts 를 실행. */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  // 경로 별칭 해석 (런타임은 webpack, 테스트는 여기서 매핑)
  moduleNameMapper: {
    '^@app/common$': '<rootDir>/libs/common/src',
    '^@app/common/(.*)$': '<rootDir>/libs/common/src/$1',
    '^@app/contracts$': '<rootDir>/libs/contracts/src',
    '^@app/contracts/(.*)$': '<rootDir>/libs/contracts/src/$1',
  },
  setupFiles: ['reflect-metadata'], // 데코레이터 메타데이터
  testEnvironment: 'node',
};
