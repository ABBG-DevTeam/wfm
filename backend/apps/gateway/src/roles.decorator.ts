import { SetMetadata } from '@nestjs/common';
import type { Role } from '@app/common';

export const ROLES_KEY = 'roles';

/** 이 라우트에 필요한 역할을 지정한다. 예: @Roles('owner', 'admin') */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
