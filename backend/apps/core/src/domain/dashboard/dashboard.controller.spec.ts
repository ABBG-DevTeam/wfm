import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { PrincipalService, PrincipalKind } from '../principal';

describe('dashboard landing follows affiliation', () => {
  const resolve = jest.fn();
  const controller = new DashboardController({} as DashboardService, { resolve } as unknown as PrincipalService);
  const ctx = { userId: 'user', orgId: 'org', role: 'admin' } as any;
  it.each<[PrincipalKind, string]>([['admin', 'above'], ['above', 'above'], ['under', 'under'], ['engineer', 'engineer']])('%s lands on %s even with an admin role', async (kind, path) => {
    resolve.mockResolvedValue({ kind });
    expect(await controller.home(ctx)).toEqual({ path: `/dashboard/${path}` });
  });
  it('does not choose a privileged fallback for an unlinked account', async () => {
    resolve.mockRejectedValue(new Error('PRINCIPAL_NOT_LINKED'));
    await expect(controller.home(ctx)).rejects.toThrow('PRINCIPAL_NOT_LINKED');
  });
});
