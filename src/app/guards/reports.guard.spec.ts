import { ReportsGuard } from './reports.guard';
import { AuthenticationToken } from '../Servicios/autentication-token.service';
import { UsersComponent } from '../admin/users/users.component';
import { of } from 'rxjs';

describe('Acceso a Reportes', () => {
  let auth: AuthenticationToken;
  beforeEach(() => auth = new AuthenticationToken());
  it('denies missing permissions and redirects a direct URL to Inicio', () => {
    const router = { parseUrl: jasmine.createSpy().and.returnValue('inicio') };
    expect(new ReportsGuard(auth, router as any).canActivate()).toBe('inicio' as any);
    expect(auth.canViewReports()).toBeFalse();
  });
  it('allows an explicitly assigned permission', () => {
    auth.permissions = ['reports'];
    expect(new ReportsGuard(auth, {} as any).canActivate()).toBeTrue();
  });
  it('allows the superadministrator without explicit permissions', () => {
    auth.rol = 'SUPER_ADMIN'; expect(auth.canViewReports()).toBeTrue();
  });
  it('offers Reportes once in Usuarios and saves its grant and removal', () => {
    const api = { updateUser: jasmine.createSpy().and.returnValue(of({})), listUsers: jasmine.createSpy().and.returnValue(of([])) };
    const users = new UsersComponent(api as any, auth, {} as any);
    const user: any = { _id: 'user1', rol: 'ADMIN', status: true, permissions: [] };
    expect(users.permissionOptions.filter(p => p.value === 'reports')).toEqual([{ value: 'reports', label: 'Reportes' }]);
    users.startEdit(user); users.editPermissions['reports'] = true; users.submitEdit(user);
    expect(api.updateUser.calls.mostRecent().args[1].permissions).toEqual(['reports']);
    users.startEdit({ ...user, permissions: ['reports'] }); users.editPermissions['reports'] = false; users.submitEdit(user);
    expect(api.updateUser.calls.mostRecent().args[1].permissions).toEqual([]);
  });
});
