# frontend

`fullstack-chassis`의 프론트엔드 — **완전 독립된 두 앱**(모노레포 아님). 각 앱은 자기 폴더에서 따로 빌드·실행하며, 상세는 각 앱 README를 본다.

| 앱 | 폴더 | 포트 | 용도 | 상세 |
|---|---|---|---|---|
| 홈페이지 | [`web/`](web) | 3009 | 공개 앱 | [web/README.md](web/README.md) |
| 관리자 콘솔 | [`admin/`](admin) | 3010 | 내부 운영 도구 (noindex) | [admin/README.md](admin/README.md) |

```bash
cd web   && npm install && npm run dev   # http://localhost:3009
cd admin && npm install && npm run dev   # http://localhost:3010
```

- 둘은 **서로 연결되지 않는다** — 독립 배포/도메인 가능(예: `acme.com` / `admin.acme.com`).
- 각 앱은 자기 `package.json`·`node_modules`·`vite.config`·테마(`src/index.css`)를 가진다.
- 백엔드 게이트웨이 호출: `VITE_API_BASE`(기본 `http://localhost:8085`).
- 둘 다 현재 **검색엔진 비노출**(noindex + robots.txt).
