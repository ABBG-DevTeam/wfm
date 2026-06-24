import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import type { ValueTransformer } from 'typeorm';

/**
 * ── 필드 레벨 암호화 (at-rest) seam ────────────────────────────────
 * 고민감 컬럼(주민번호·결제정보·외부 토큰 등)을 DB에 암호화해 저장한다.
 * AES-256-GCM(인증 암호화) — 변조 시 복호화가 실패한다.
 *
 * 기본 뼈대에는 적용된 컬럼이 없다(불필요). 포크한 제품이 민감 필드를 만들 때만
 * 엔티티에서 이렇게 켠다:
 *
 *   @Column({ type: 'text', transformer: encryptedColumn() })
 *   ssn: string;
 *
 * 주의:
 *  - IV가 매번 랜덤이라 같은 평문도 매번 다른 암호문 → **값으로 WHERE 검색 불가**.
 *    조회 키(이메일 등)에는 쓰지 말 것. 표시·보관용 데이터에만.
 *  - 키는 env `FIELD_ENCRYPTION_KEY`(32바이트 hex 64자 또는 base64). 운영은 KMS/Secret로 관리.
 *  - fail-closed: 키가 없거나 형식이 틀리면 평문 저장 대신 **에러**를 던진다.
 *  - 키를 잃으면 복호화 불가 → 키 백업/로테이션 정책은 제품에서 정한다.
 * ─────────────────────────────────────────────────────────────────
 */
const ALGO = 'aes-256-gcm';

let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = process.env.FIELD_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      'FIELD_ENCRYPTION_KEY 환경변수가 필요합니다 (AES-256: 32바이트, hex 64자 또는 base64).',
    );
  }
  const key = raw.length === 64 ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('FIELD_ENCRYPTION_KEY는 32바이트여야 합니다 (AES-256).');
  }
  cachedKey = key;
  return key;
}

/** 평문 → "iv:authTag:ciphertext" (각 base64). */
export function encryptField(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join(':');
}

/** encryptField가 만든 문자열을 복호화한다. 변조/키 불일치 시 throw. */
export function decryptField(stored: string): string {
  const [ivB64, tagB64, dataB64] = stored.split(':');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('암호화 필드 형식이 올바르지 않습니다.');
  }
  const decipher = createDecipheriv(ALGO, getKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

/** 민감 컬럼용 TypeORM ValueTransformer. null/undefined는 그대로 통과. */
export function encryptedColumn(): ValueTransformer {
  return {
    to: (value?: string | null) => (value == null ? value : encryptField(value)),
    from: (value?: string | null) => (value == null ? value : decryptField(value)),
  };
}

/** 테스트/키 로테이션용 — 캐시된 키를 비운다. */
export function _resetKeyCache(): void {
  cachedKey = null;
}
