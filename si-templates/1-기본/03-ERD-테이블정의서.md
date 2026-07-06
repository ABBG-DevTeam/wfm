# ERD · 테이블 정의서 — <프로젝트명>

| 항목 | 내용 |
|---|---|
| 버전 | v0.1 |
| 작성일 | <YYYY-MM-DD> |
| DBMS | PostgreSQL <버전> |

## 1. ERD
> Mermaid로 관계를 그린다(GitHub·다수 뷰어에서 렌더). 또는 이미지 링크.

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ USERS : has
    USERS ||--o{ ITEMS : creates
    ORGANIZATIONS {
      uuid id PK
      string name
    }
    USERS {
      uuid id PK
      uuid org_id FK
      string email
    }
    ITEMS {
      uuid id PK
      string tenant_id
      uuid created_by
    }
```

## 2. 테이블 목록
| 테이블ID | 테이블명 | 설명 | 비고 |
|---|---|---|---|
| TBL-001 | (예시) users | 사용자 | 멀티테넌트(tenant_id 격리) |
| TBL-002 |  |  |  |

## 3. 테이블 상세

### TBL-001 users
| 컬럼명 | 타입 | PK/FK | Null | 기본값 | 설명 |
|---|---|---|---|---|---|
| id | uuid | PK | N | uuid_generate_v4() | 식별자 |
| org_id | uuid | FK→organizations | N | | 소속 조직(테넌트) |
| email | varchar | | N | | 로그인 이메일(unique) |
| password_hash | varchar | | N | | bcrypt 해시 |
| created_at | timestamp | | N | now() | 생성일시 |

**인덱스**: `UNIQUE(email)`
**관계**: organizations(1) — users(N)

---

### TBL-002 <테이블명>
| 컬럼명 | 타입 | PK/FK | Null | 기본값 | 설명 |
|---|---|---|---|---|---|
|  |  |  |  |  |  |

## 4. 공통 규약
- 모든 업무 테이블에 **테넌트 격리 컬럼**(`tenant_id` 또는 `org_id`) + 그 인덱스.
- PK는 uuid 권장. 생성/수정 일시 컬럼 표준화(`created_at`/`updated_at`).
- 스키마 변경은 **마이그레이션**으로만(런타임 자동 동기화 금지).
