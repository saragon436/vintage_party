import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { WeeklyWorkComponent } from './weekly-work.component';
import { AuthenticationToken } from '../../Servicios/autentication-token.service';

describe('WeeklyWorkComponent', () => {
  let component: WeeklyWorkComponent;
  let fixture: ComponentFixture<WeeklyWorkComponent>;
  let route: any;
  let http: HttpTestingController;

  beforeEach(async () => {
    route = { snapshot: { queryParamMap: convertToParamMap({}) } };
    await TestBed.configureTestingModule({
      imports: [CommonModule, RouterTestingModule, HttpClientTestingModule],
      declarations: [ WeeklyWorkComponent ],
      providers: [AuthenticationToken, { provide: ActivatedRoute, useValue: route }],
      schemas: [NO_ERRORS_SCHEMA],
    })
    .compileComponents();

    fixture = TestBed.createComponent(WeeklyWorkComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http = TestBed.inject(HttpTestingController);
    http.match(request => request.url.includes('/contract/summary/weekly')).forEach(request => request.flush([]));
  });

  afterEach(() => http.verify());

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens the week and warehouse passed by Inicio across a year boundary', () => {
    route.snapshot.queryParamMap = convertToParamMap({ weekStart: '2026-12-28', warehouse: '2' });
    component.ngOnInit();
    expect(component.currentWeekStart.toISOString().slice(0, 10)).toBe('2026-12-28');
    expect(component.selectedWarehouse).toBe(2);
    const requests = http.match(request => request.url.includes('/contract/summary/weekly'));
    expect(requests).toHaveSize(2);
    requests.forEach(request => request.flush([]));
    expect(component.selectedWeekRange).toBe('2026-12-28 / 2027-01-03');
  });

  it('ignores invalid dates and warehouses without changing the normal week', () => {
    const original = component.currentWeekStart.toISOString();
    route.snapshot.queryParamMap = convertToParamMap({ weekStart: '2026-02-31', warehouse: '99' });
    component.ngOnInit();
    expect(component.currentWeekStart.toISOString()).toBe(original);
    expect(component.selectedWarehouse).toBe(1);
  });
});
