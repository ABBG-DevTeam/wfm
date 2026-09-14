# admin — 관리자 콘솔

내부 운영 도구. 홈페이지(`../web`)와 **완전 독립** — 별도 빌드·테마·포트·배포. **검색엔진 비노출**(내부 도구).

## 실행
```bash
npm install
npm run dev        # http://localhost:3009
npm run build
npm run typecheck
```

## 특징
- **자체 테마**: 라이트 블루 콘솔(홈페이지의 다크 네온과 의도적으로 다름). 우상단 토글로 다크 전환.
- **검색엔진 차단**: `index.html`의 `noindex` + [public/robots.txt](public/robots.txt).
- **현재 스캐폴드**: 사이드바 셸(`AdminLayout`) + 대시보드 placeholder. 인증·페이지는 비어 있음(여기서 확장).

## 확장 (제품에서 채우는 부분)
- **인증**: 로그인/세션 (홈페이지와 별도 정책 가능). `api.ts`로 게이트웨이(:8080) 호출.
- **라우팅/페이지**: `react-router-dom` 추가 후 프로젝트·결제·멤버 등 운영 화면.
- **컴포넌트**: `npx shadcn@latest add <component>` (components.json 설정됨).

## 구조
```
src/
├─ main.tsx            진입 (테마 초기화)
├─ App.tsx             AdminLayout + Dashboard
├─ api.ts              백엔드 클라이언트 (게이트웨이 :8080)
├─ layout/AdminLayout  사이드바 + 상단바 셸
├─ pages/Dashboard     대시보드 placeholder
└─ components/         ui(shadcn) · theme-toggle
```

## 백엔드 연동
- API 주소: `VITE_API_BASE` (기본 `http://localhost:8085`). [.env.example](.env.example) 참고.
