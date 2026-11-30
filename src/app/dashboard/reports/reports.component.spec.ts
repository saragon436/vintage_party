import { of, Subject } from 'rxjs';
import { convertToParamMap } from '@angular/router';
import { ReportsComponent } from './reports.component';

describe('ReportsComponent', () => {
  let component: ReportsComponent;
  let api: any;
  const result = { items: [], chart: [], withoutHistory: [], total: 0, page: 1, limit: 10,
    period: { from: '2026-11-01', to: '2026-11-30', asOf: '2026-11-29' }, metrics: { idleTotal: 0, withHistory: 0, withoutHistory: 0 } };
  beforeEach(() => {
    api = { rotation: jasmine.createSpy().and.returnValue(of(result)) };
    component = new ReportsComponent(api, { myValue: 'test-token' } as any, {} as any, {} as any,
      { snapshot: { queryParamMap: convertToParamMap({}) } } as any, { navigate: jasmine.createSpy() } as any);
  });
  it('queries a whole Monday–Sunday week, including cross-month days', () => {
    component.mode = 'week'; component.week = '2026-11-01'; component.load();
    expect(api.rotation.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ from: '2026-10-26', to: '2026-11-01' }));
  });
  it('queries a complete selected month and preserves its future reservations', () => {
    component.month = '2026-11'; component.load();
    expect(api.rotation.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ from: '2026-11-01', to: '2026-11-30' }));
  });
  it('rejects invalid, reversed and excessive dates without querying the backend', () => {
    component.mode = 'range';
    for (const [from, to] of [['20263-01-01', '2026-02-01'], ['2026-02-31', '2026-03-01'], ['2026-03-01', '2026-01-01'], ['2024-01-01', '2026-01-01']]) {
      component.from = from; component.to = to; component.load(); expect(component.error).toContain('fechas válidas');
    }
    expect(api.rotation).not.toHaveBeenCalled();
  });
  it('does not retain stale data or convert failed requests into zero counts', () => {
    const pending = new Subject<any>(); api.rotation.and.returnValue(pending);
    component.load(); pending.error({ status: 503 });
    expect(component.report).toBeNull(); expect(component.error).toContain('No se pudo cargar'); expect(component.loading).toBeFalse();
  });
  it('cancels an earlier request when filters change', () => {
    const first = new Subject<any>(); const second = new Subject<any>();
    api.rotation.and.returnValues(first, second);
    component.load(); component.load(); first.next({ ...result, total: 99 }); second.next(result);
    expect(component.report?.total).toBe(0);
  });
  it('requests idle history separately from reporting dates and keeps warehouse and search filters', () => {
    component.view = 'idle'; component.days = 60; component.warehouse = '2'; component.search = ' Silla '; component.load();
    const query = api.rotation.calls.mostRecent().args[0];
    expect(query).toEqual(jasmine.objectContaining({ days: 60, warehouse: '2', search: 'Silla', view: 'idle' })); expect(query.from).toBeUndefined();
  });
  it('returns from contract detail without losing the underlying page or selection', () => {
    const previous: any = { kind: 'period', pastPage: 2, row: { id: 'a' } };
    component.modalStack = [previous, { kind: 'contract' } as any]; component.back();
    expect(component.modal).toBe(previous); expect(component.modal?.pastPage).toBe(2);
  });
  it('uses the actual maximum to scale bars', () => {
    component.report = { ...result, chart: [{ contractsCount: 1 }, { contractsCount: 4 }] } as any;
    expect(component.maxChart).toBe(4);
  });
});
