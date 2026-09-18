import { resolveJwtSecret, DEV_JWT_SECRET } from './secrets';

describe('resolveJwtSecret — 운영 fail-closed', () => {
  const original = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = original;
  });

  it('개발(NODE_ENV!=production): 기본값이어도 통과', () => {
    process.env.NODE_ENV = 'development';
    expect(resolveJwtSecret(undefined)).toBe(DEV_JWT_SECRET);
    expect(resolveJwtSecret('dev-local-secret-not-for-prod-0000')).toBe(
      'dev-local-secret-not-for-prod-0000',
    );
  });

  describe('운영(NODE_ENV=production)', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'production';
    });

    it('미설정이면 부팅 차단', () => {
      expect(() => resolveJwtSecret(undefined)).toThrow();
    });

    it('레거시 기본값(dev-secret-change-me)이면 부팅 차단', () => {
      expect(() => resolveJwtSecret(DEV_JWT_SECRET)).toThrow();
    });

    it('16자 미만이면 부팅 차단', () => {
      expect(() => resolveJwtSecret('short')).toThrow();
    });

    it('강한 값(16자 이상, 기본값 아님)은 통과', () => {
      const strong = 'a'.repeat(64);
      expect(resolveJwtSecret(strong)).toBe(strong);
    });
  });
});
