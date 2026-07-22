/**
 * 마이그레이션 배럴.
 * webpack 번들에서는 glob 경로(`dist/migrations/*.js`)가 동작하지 않아 **명시적으로** 나열한다.
 * 새 마이그레이션을 생성하면 반드시 여기 추가할 것 — 빠뜨리면 조용히 적용되지 않는다.
 * **순서가 곧 실행 순서다.**
 */
import { Init1785204608565 } from './1785204608565-Init';
import { ForeignKeys1785300000000 } from './1785300000000-ForeignKeys';
import { PrincipalIndexes1785310000000 } from './1785310000000-PrincipalIndexes';

export const migrations = [
  Init1785204608565,
  ForeignKeys1785300000000,
  PrincipalIndexes1785310000000,
];
