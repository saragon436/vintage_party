import { HttpHeaders } from '@angular/common/http';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { DashboardHomeComponent } from './dashboard-home.component';
import { ContractService } from '../../Servicios/contract.service';
import { AccessoryService } from '../../Servicios/accessory.service';
import { AuthenticationToken } from '../../Servicios/autentication-token.service';
import { ContractComponent } from '../../contract/contract.component';
import { AccessoryAvailabilityComponent } from '../../accessory/accessory-availability/accessory-availability.component';

describe('DashboardHomeComponent organization', () => {
  let component: DashboardHomeComponent;
  let contracts: jasmine.SpyObj<ContractService>;
  let accessories: jasmine.SpyObj<AccessoryService>;
  let router: jasmine.SpyObj<Router>;
  let modal: jasmine.SpyObj<NgbModal>;
  const item = (extra: any = {}) => ({ contractId: 'c1', codContract: '2026-1', customerName: 'Cliente A', address: 'Av. A', district: 'Surco', accessoryId: 'a1', description: 'Silla', amount: 3, warehouse: 1, ...extra });
  const summary = (days: any[]) => [{ weekNumber: 1, from: days[0]?.date || '', to: days[days.length - 1]?.date || '', days }];

  beforeEach(() => {
    contracts = jasmine.createSpyObj('ContractService', ['getWeeklySummary', 'listContractById']);
    accessories = jasmine.createSpyObj('AccessoryService', ['listAccessory']);
    router = jasmine.createSpyObj('Router', ['navigate']);
    modal = jasmine.createSpyObj('NgbModal', ['open']);
    const token = new AuthenticationToken();
    token.myValue = 'test-token';
    contracts.getWeeklySummary.and.returnValue(of([]));
    accessories.listAccessory.and.returnValue(of([{ _id: 'a1', description: 'Silla', stock: 10 }]));
    modal.open.and.returnValue({ componentInstance: {} } as any);
    component = new DashboardHomeComponent(contracts, accessories, token, router, modal);
    component.currentWeekStart = new Date('2026-11-23T00:00:00Z');
  });
  afterEach(() => component.ngOnDestroy());

  it('counts a contract once per day, aggregates both warehouses and includes zero days', () => {
    contracts.getWeeklySummary.and.returnValue(of(summary([
      { date: '2026-11-23', items: [item(), item({ accessoryId: 'a2', warehouse: 2 })] },
      { date: '2026-11-25', items: [item({ contractId: 'c2', codContract: '2026-2' })] },
    ])));
    accessories.listAccessory.and.returnValue(of([{ _id: 'a1', description: 'Silla', stock: 10 }, { _id: 'a2', description: 'Mesa', stock: 10 }]));
    component.loadWeek();
    expect(component.days).toHaveSize(7);
    expect(component.days[0].contracts).toHaveSize(1);
    expect(component.days[0].contracts[0].warehouses).toEqual([1, 2]);
    expect(component.days[1].contracts).toHaveSize(0);
    expect(component.contractsCount).toBe(2);
    expect(component.installationDaysCount).toBe(2);
    component.selectDay(component.days[1]);
    expect(component.visibleDays).toEqual([component.days[1]]);
    expect(component.contractsCount).toBe(2);
    component.selectDay(component.days[1]);
    expect(component.selectedDay).toBeNull();
  });

  it('loads both months across a year boundary without duplicating dates', () => {
    component.currentWeekStart = new Date('2026-12-28T00:00:00Z');
    contracts.getWeeklySummary.and.callFake((year: number) => of(summary(year === 2026
      ? [{ date: '2026-12-28', items: [item()] }]
      : [{ date: '2027-01-03', items: [item({ contractId: 'c2', codContract: '2027-1' })] }])));
    component.loadWeek();
    expect(contracts.getWeeklySummary.calls.allArgs().map(args => args.slice(0, 2))).toEqual([[2026, 12], [2027, 1]]);
    expect(component.days[0].date).toBe('2026-12-28');
    expect(component.days[6].date).toBe('2027-01-03');
    expect(component.contractsCount).toBe(2);
  });

  it('compares the maximum daily demand, rather than adding different days together', () => {
    contracts.getWeeklySummary.and.returnValue(of(summary([
      { date: '2026-11-23', items: [item({ amount: 6 })] },
      { date: '2026-11-24', items: [item({ amount: 6 })] },
    ])));
    component.loadWeek();
    expect(component.stockAlert).toBeNull();
    expect(component.stockError).toBeFalse();
  });

  it('detects daily demand from multiple contracts and opens the existing availability modal', () => {
    contracts.getWeeklySummary.and.returnValue(of(summary([{ date: '2026-11-23', items: [item({ amount: 7 }), item({ contractId: 'c2', amount: 5 })] }])));
    component.loadWeek();
    expect(component.stockAlert?.demand).toBe(12);
    component.openAvailability();
    expect(modal.open).toHaveBeenCalledWith(AccessoryAvailabilityComponent, jasmine.anything());
    expect(modal.open.calls.mostRecent().returnValue.componentInstance.accessory).toEqual({ _id: 'a1', description: 'Silla', stock: 10 });
  });

  it('retains the agenda but does not claim stock is OK when the catalogue fails', () => {
    contracts.getWeeklySummary.and.returnValue(of(summary([{ date: '2026-11-23', items: [item()] }])));
    accessories.listAccessory.and.returnValue(throwError(() => new Error('catalogue offline')));
    component.loadWeek();
    expect(component.loadError).toBeFalse();
    expect(component.stockError).toBeTrue();
    expect(component.contractsCount).toBe(1);
  });

  it('does not claim stock is OK for an accessory missing from the catalogue', () => {
    contracts.getWeeklySummary.and.returnValue(of(summary([{ date: '2026-11-23', items: [item({ accessoryId: 'missing' })] }])));
    component.loadWeek();
    expect(component.stockError).toBeTrue();
  });

  it('shows an error instead of a zero-filled success when the summary fails, then allows retry', () => {
    contracts.getWeeklySummary.and.returnValue(throwError(() => new Error('offline')));
    component.loadWeek();
    expect(component.loadError).toBeTrue();
    expect(component.days).toEqual([]);
    contracts.getWeeklySummary.and.returnValue(of([]));
    component.loadWeek();
    expect(component.loadError).toBeFalse();
    expect(component.days).toHaveSize(7);
  });

  it('cancels the previous load so a late response cannot overwrite the selected week', () => {
    const delayed = new Subject<any>();
    contracts.getWeeklySummary.and.returnValue(delayed);
    component.loadWeek();
    contracts.getWeeklySummary.and.returnValue(of([]));
    component.currentWeekStart = new Date('2026-11-30T00:00:00Z');
    component.loadWeek();
    delayed.next(summary([{ date: '2026-11-23', items: [item()] }]));
    delayed.complete();
    expect(component.weekKey).toBe('2026-11-30');
    expect(component.contractsCount).toBe(0);
  });

  it('passes the same Monday and warehouse to weekly furniture, but leaves Programming unchanged', () => {
    component.openWeeklyFurniture(2);
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard/weekly-work'], { queryParams: { weekStart: '2026-11-23', warehouse: 2 } });
    component.openProgramming();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard/calendar']);
  });

  it('loads a full contract before opening its existing modal, without sending updates', () => {
    const contract = { _id: 'c1', customer: { name: 'Cliente A' } };
    contracts.listContractById.and.returnValue(of(contract));
    component.openContract({ ...item(), warehouses: [1, 2] });
    expect(contracts.listContractById).toHaveBeenCalledWith('c1', jasmine.any(HttpHeaders));
    expect(modal.open).toHaveBeenCalledWith(ContractComponent, jasmine.anything());
    expect(modal.open.calls.mostRecent().returnValue.componentInstance.initialContract).toBe(contract);
  });

  it('moves in seven-day steps and resets the daily filter', () => {
    component.selectedDay = '2026-11-23';
    component.changeWeek(1);
    expect(component.weekKey).toBe('2026-11-30');
    expect(component.selectedDay).toBeNull();
    component.changeWeek(-1);
    expect(component.weekKey).toBe('2026-11-23');
  });
});
