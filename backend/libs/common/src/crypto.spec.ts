import {
  _resetKeyCache,
  decryptField,
  encryptField,
  encryptedColumn,
} from './crypto';

describe('필드 암호화 (AES-256-GCM)', () => {
  beforeAll(() => {
    process.env.FIELD_ENCRYPTION_KEY = '0'.repeat(64); // 32바이트 hex
    _resetKeyCache();
  });

  it('암호화→복호화 왕복', () => {
    const plain = '주민번호-900101-1234567';
    expect(decryptField(encryptField(plain))).toBe(plain);
  });

  it('같은 평문도 매번 다른 암호문 (랜덤 IV)', () => {
    expect(encryptField('same')).not.toBe(encryptField('same'));
  });

  it('변조되면 복호화 실패 (인증 암호화)', () => {
    const enc = encryptField('secret');
    const [iv, tag, data] = enc.split(':');
    const tampered = [iv, tag, Buffer.from('xxxx').toString('base64')].join(':');
    expect(() => decryptField(tampered)).toThrow();
  });

  it('transformer: null/undefined는 그대로 통과', () => {
    const t = encryptedColumn();
    expect(t.to(null)).toBeNull();
    expect(t.from(undefined)).toBeUndefined();
  });

  it('transformer: to로 암호화하면 from으로 원복', () => {
    const t = encryptedColumn();
    const stored = t.to('hello') as string;
    expect(stored).not.toBe('hello');
    expect(t.from(stored)).toBe('hello');
  });
});

describe('필드 암호화 — 키 미설정 시 fail-closed', () => {
  it('키 없으면 에러(평문 저장 안 함)', () => {
    delete process.env.FIELD_ENCRYPTION_KEY;
    _resetKeyCache();
    expect(() => encryptField('x')).toThrow(/FIELD_ENCRYPTION_KEY/);
  });
});
