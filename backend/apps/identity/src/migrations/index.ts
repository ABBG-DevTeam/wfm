import { Init1782186928729 } from './1782186928729-Init';
import { LoginHistory1785400000000 } from './1785400000000-LoginHistory';

// 런타임(앱 부팅)에서 migrationsRun에 넘길 마이그레이션 목록.
// webpack 번들 때문에 glob이 아니라 명시적 import로 모은다. 새 마이그레이션은 시간순으로 추가.
export const migrations = [Init1782186928729, LoginHistory1785400000000];
