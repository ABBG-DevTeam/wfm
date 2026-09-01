# 배포 가이드

단일 서버(Docker Compose)가 기본이고, 규모가 커지면 Docker Swarm으로 확장한다. (쿠버네티스 미사용)

---

## 1. 단일 서버 (Docker Compose) — 기본

대부분의 경우 한 서버로 충분하다.

### 1.1 서버 준비
- Docker + docker compose 설치
- 방화벽: **게이트웨이 포트(또는 앞단 프록시)만** 인바운드 허용. DB·내부 서비스 포트는 외부에 열지 않는다.

### 1.2 비밀값 설정 (`.env`)
운영 비밀값은 코드가 아니라 서버의 `.env`에 둔다. [.env.example](../.env.example) 참고.
```bash
# 서버의 프로젝트 디렉터리에 .env 생성
JWT_SECRET=<길고 무작위한 값>        # gateway·identity 공유 — 반드시 교체
DB_PASSWORD=<강한 비밀번호>
CORS_ORIGINS=https://app.example.com  # 프론트 도메인만
GATEWAY_PORT=8085
```

### 1.3 기동
```bash
docker network create msa-chassis-net 2>/dev/null || true
docker compose -f docker-compose.db.yml up -d   # DB (영구 볼륨)
docker compose up -d --build                    # 앱 + 관측성
```
> CI/CD를 붙였다면 이 과정은 셀프호스티드 러너가 자동 수행한다([../README.md](../README.md) CI/CD 참고).

### 1.4 업데이트 / 롤백
```bash
git pull && docker compose up -d --build   # 업데이트
git checkout <이전커밋> && docker compose up -d --build  # 롤백
```
DB 데이터는 named volume에 보존되므로 앱 재배포에 영향받지 않는다.

---

## 2. 리버스 프록시 + HTTPS

게이트웨이는 HTTP만 제공한다. 운영에선 **앞단에 리버스 프록시(Caddy/Nginx)** 를 두어 TLS(HTTPS)를 종료하고 게이트웨이로 전달한다.

```
[인터넷] ─HTTPS─▶ [Caddy/Nginx :443] ─HTTP─▶ [gateway :8080]
```
- Caddy는 Let's Encrypt 인증서를 자동 발급·갱신해 가장 간단하다.
- 프록시만 외부 노출, 게이트웨이 포트는 localhost 바인딩 권장.

예) Caddyfile:
```
app.example.com {
    reverse_proxy localhost:8085
}
```

---

## 3. 성장 경로 — 단일 → DB 분리 → 멀티서버 스케일아웃

규모에 따라 **단계적으로** 늘린다. 코드는 그대로고, 바뀌는 건 "주소(env)"와 "배포 도구"뿐이다.

```
①  단일 서버              : 전부 한 대 (위 §1)
②  서비스서버 1 + DB 분리  : 앱은 한 대, DB는 별도 서버/관리형 — env로 DB 호스트만 가리킴
③  멀티서버 + 스케일아웃   : Swarm으로 노드 추가, 바쁜 서비스만 replicas 증설
```

왜 단계적 이행이 매끄러운가 — 서비스는 **무상태 + 독립 이미지 + DB-per-service**이고, 호출은 **이름 기반**이라 주소만 갈아끼우면 된다. (compose의 DB 호스트·gRPC·서비스 URL은 모두 `${VAR:-기본}`이라 env로 덮어쓸 수 있다.)

> **Swarm은 언제부터?** ①②는 그냥 `docker compose`로 충분하다(DB를 별도 서버/관리형으로 빼도 env만 바꾸면 됨 — Swarm 불필요). **앱을 두 번째 서버에도 띄워 늘릴 때 비로소 ③(Swarm)** 이 등장한다. 즉 "서버 한 대 더"가 Swarm을 켜는 신호다.

### ② 서비스서버 1 + DB 분리 (관리형 DB 포함)
DB를 다른 서버나 관리형(RDS/Cloud SQL 등)으로 빼는 경우. **앱 compose는 그대로 두고 env로 DB 호스트만** 가리킨다(코드·compose 수정 없음):
```bash
# 앱 서버의 .env
IDENTITY_DB_HOST=db.internal      # 또는 관리형 엔드포인트
CORE_DB_HOST=db.internal
BILLING_DB_HOST=db.internal
DB_USER=app
DB_PASSWORD=<강한 비밀번호>
# 앱만 기동 (DB compose는 안 띄움 — DB는 별도/관리형)
docker compose up -d --build
```
- 별도 **자체 DB 서버**라면 그 서버에서 `docker-compose.db.yml`을 띄우되, 포트를 **사설망 인터페이스**에 바인딩한다(기본은 `127.0.0.1`이라 외부 불가 — 사설망 IP로 변경). 관리형 DB면 이 고민이 없다.
- 앱↔DB 사이는 **사설망(VPC)** 위에서만 통신시키고 공인망 노출 금지.

### ③ 멀티서버 + 스케일아웃 (Docker Swarm)
특정 서비스(예: 결제) 트래픽이 커지면 **그 서비스만 인스턴스 증설**. compose 대비 두 가지가 다르다:
1. `build:` 대신 **레지스트리 이미지**(`image:`) 사용 — CI에서 빌드·push.
2. **stateful(DB)은 노드 고정**(placement) 또는 관리형으로.

스택 파일은 [docker-stack.yml](../docker-stack.yml)에 예시가 있다(replicas·placement·overlay 암호화 포함). 절차:
```bash
docker swarm init                                       # 매니저
docker swarm join --token <...> <매니저IP>:2377         # 워커들 합류
docker node update --label-add role=app <node>          # 앱 노드(들)
docker node update --label-add role=db  <db-node>       # DB 노드

# 이미지 빌드+푸시 (CI 권장)
docker build --build-arg APP=billing -t ghcr.io/<org>/msa-chassis-billing:latest .
docker push ghcr.io/<org>/msa-chassis-billing:latest    # gateway/identity/core도

# 배포
REGISTRY=ghcr.io/<org> TAG=latest docker stack deploy -c docker-stack.yml msa-chassis

# 결제 폭증 → billing만 3개로 스케일아웃 (노드 추가 후)
docker service scale msa-chassis_billing=3
```
- **로드밸런싱은 공짜**: gateway는 `http://billing:3003`(이름)으로 호출하고, overlay의 **VIP가 모든 billing 복제본에 자동 분산**한다 — gateway/코드 변경 없음.
- **overlay 암호화**: `docker-stack.yml`의 `appnet`이 `encrypted: "true"` — 노드 간 평문 gRPC/HTTP를 overlay가 감싼다.
- ⚠️ **다중 billing이면 멱등키 필수**: 같은 결제가 다른 인스턴스로 두 번 가면 이중 결제. `billing.service.ts` `pay()`의 `[멱등키 seam]` 주석대로 구현한다.
- ⚠️ **gateway를 여러 개로 늘리면** rate limit이 인메모리라 인스턴스별로 적용된다(전역 제한이 필요하면 Throttler 스토리지를 Redis로).
- ⚠️ **identity를 여러 개로 늘릴 때**: gRPC는 HTTP/2 단일 커넥션을 재사용해 L4 VIP만으로는 한 복제본에 쏠릴 수 있다 — 클라이언트 LB나 프록시(예: Linkerd)가 필요. (billing 스케일아웃엔 해당 없음)

---

## 4. CI/CD — GitHub 셀프호스티드 러너 설정 (Linux)

방화벽이 인바운드를 제한해도(허용 IP만 열려 있어도), 러너가 **서버→GitHub로 outbound** 연결해 배포 작업을 받아온다. 포트를 열 필요 없음. (비공개 저장소에서만 사용)

### 4.1 서버 사전 준비
```bash
# Docker + compose 설치 (Ubuntu 예시)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # docker를 sudo 없이 — 재로그인 후 적용
```

### 4.2 러너 설치
GitHub 저장소 → **Settings → Actions → Runners → New self-hosted runner → Linux** 를 열면
아래 명령(토큰 포함)이 안내된다. 그대로 실행:
```bash
mkdir actions-runner && cd actions-runner
# (페이지에 표시된 최신 URL/버전 사용)
curl -o actions-runner-linux-x64.tar.gz -L https://github.com/actions/runner/releases/download/vX.X.X/actions-runner-linux-x64-X.X.X.tar.gz
tar xzf actions-runner-linux-x64.tar.gz
./config.sh --url https://github.com/<org>/<repo> --token <페이지의-토큰>
```
설정 중 라벨/이름은 기본값으로 둬도 된다(기본 라벨: `self-hosted`).

### 4.3 서비스로 등록 (재부팅 후에도 자동 실행)
```bash
sudo ./svc.sh install
sudo ./svc.sh start
sudo ./svc.sh status   # 동작 확인
```
GitHub의 Runners 목록에 **Idle** 로 뜨면 성공. (러너 실행 계정이 docker 그룹에 있어야 배포 step에서 docker 사용 가능 — 4.1 참고)

### 4.4 비밀값 — 서버에 env 파일로 직접 관리
비밀값은 **서버에 둔 env 파일**에서 읽는다. 체크아웃 폴더 밖이라 배포해도 안 지워지고, 직접 수정하면 된다. (GitHub Secrets 불필요)

```bash
# 서버에서 한 번 생성 (러너 실행 계정의 홈)
cat > ~/msa-chassis.env <<'EOF'
JWT_SECRET=<길고 무작위한 값>          # gateway·identity 공유
DB_PASSWORD=<강한 비밀번호>
CORS_ORIGINS=https://app.example.com   # 프론트 도메인만
EOF
chmod 600 ~/msa-chassis.env
```
워크플로(`.github/workflows/ci-cd.yml`)가 `docker compose --env-file ~/msa-chassis.env ...` 로 주입한다.
- **값 변경**: 이 파일을 직접 수정 → 다음 배포(또는 서버에서 `docker compose --env-file ~/msa-chassis.env up -d`)에 반영.
- **경로 변경**: 저장소 Settings → Secrets and variables → Actions → *Variables* 에 `ENV_FILE` 설정.

→ **`main`에 푸시하면**: GitHub 클라우드에서 테스트 → 통과 시 서버 러너가 빌드·배포.

---

## 5. 백업 / 복구

DB 데이터는 named volume에 있지만, **볼륨 삭제·서버 손상**에 대비해 `pg_dump` 논리 백업을 둔다. (`scripts/backup-db.sh`, `scripts/restore-db.sh`)

```bash
# 수동 백업 (identity·core·billing → backups/ 타임스탬프 파일, 최근 7개 보관)
./scripts/backup-db.sh

# 주기적 백업 — 서버 crontab -e 에 등록 (매일 새벽 3시)
0 3 * * * cd /path/to/msa-chassis && ./scripts/backup-db.sh >> backups/backup.log 2>&1

# 복원
./scripts/restore-db.sh backups/core-20260623-030000.dump core
```

- 보관 개수 조정: `KEEP=30 ./scripts/backup-db.sh`
- **서버 밖 보관 필수**: 같은 서버 백업은 서버와 함께 사라진다 → `backup-db.sh` 하단 주석의 `rclone`/`aws s3` 로 오브젝트 스토리지에 복사.
- 서버 이전(1→2번)도 이 덤프를 옮겨 `restore-db.sh`로 복원하면 된다 (버전·환경 차이를 흡수).

---

## 6. 프로덕션 체크리스트

- [ ] `JWT_SECRET` 강한 무작위 값 (gateway·identity 동일) — **미설정/기본값이면 운영 부팅이 막힘(fail-closed)**. `openssl rand -hex 32`
- [ ] `DB_PASSWORD` 강한 값. DB·서비스 디버그 포트는 **외부 비공개** — compose가 `127.0.0.1`로 바인딩(서버 외부 접근 차단, 로컬·SSH터널만). 외부 진입점은 gateway(8080)뿐
- [ ] `CORS_ORIGINS` 프론트 도메인만 (전체 허용 X)
- [ ] 리버스 프록시 + HTTPS(TLS)
- [ ] DB 백업 정책 (volume 스냅샷 또는 관리형 DB의 자동 백업)
- [ ] 로그·DB 볼륨 보존 확인 (`down -v` 주의)
- [ ] 이미지 취약점 스캔(trivy 등) — CI에 추가 가능
- [ ] **저장 데이터 암호화(at-rest)** — 관리형 DB의 암호화 옵션 또는 암호화된 볼륨 사용
- [ ] (민감 필드 사용 시) `FIELD_ENCRYPTION_KEY` 설정 + 키 백업·로테이션 (KMS/Secret 권장)
- [ ] (멀티서버) 레지스트리 인증, DB 노드 고정/관리형 전환
