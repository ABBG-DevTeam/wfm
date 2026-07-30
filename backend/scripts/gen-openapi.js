// 실행 중인 게이트웨이에서 OpenAPI 스펙을 받아 docs/openapi.{json,yaml}로 저장한다.
// 사용: 게이트웨이가 떠 있는 상태에서  `npm run openapi`
// → docs/openapi.yaml 은 AI에게 그대로 주거나 복붙하기 좋은 형태.
const http = require('http');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const URL = process.env.OPENAPI_URL || 'http://localhost:8085/api-json';
const outDir = path.join(__dirname, '..', 'docs');

http
  .get(URL, (res) => {
    let data = '';
    res.on('data', (c) => (data += c));
    res.on('end', () => {
      try {
        const spec = JSON.parse(data);
        fs.writeFileSync(path.join(outDir, 'openapi.json'), JSON.stringify(spec, null, 2));
        fs.writeFileSync(path.join(outDir, 'openapi.yaml'), yaml.dump(spec));
        console.log('✓ docs/openapi.json, docs/openapi.yaml 생성 완료');
      } catch (e) {
        console.error('스펙 파싱 실패:', e.message);
        process.exit(1);
      }
    });
  })
  .on('error', (e) => {
    console.error(`게이트웨이(${URL})에 연결 실패 — docker compose up 됐는지 확인:`, e.message);
    process.exit(1);
  });
