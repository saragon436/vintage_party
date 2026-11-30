import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { forkJoin, of, Subscription } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ContractService } from '../../Servicios/contract.service';
import { AccessoryService } from '../../Servicios/accessory.service';
import { AuthenticationToken } from '../../Servicios/autentication-token.service';
import { WeekSummaryDto, AccessorySummaryDto } from '../../kardex/models/weekly-summary.model';
import { ContractComponent } from '../../contract/contract.component';
import { AccessoryAvailabilityComponent } from '../../accessory/accessory-availability/accessory-availability.component';

interface StockItem { _id: string; description: string; stock: number; }
interface AgendaItem {
  contractId: string;
  codContract: string;
  customerName: string;
  address: string;
  district: string;
  warehouses: number[];
}
interface AgendaDay { date: string; label: string; shortLabel: string; number: number; isToday: boolean; contracts: AgendaItem[]; }
interface StockNotice extends StockItem { demand: number; }

@Component({
  selector: 'app-dashboard-home',
  templateUrl: './dashboard-home.component.html',
  styleUrls: ['./dashboard-home.component.css'],
})
export class DashboardHomeComponent implements OnInit, OnDestroy {
  isLoading = false;
  loadError = false;
  stockError = false;
  actionError = '';
  openingContractId = '';
  currentWeekStart = this.mondayOfWeek(this.today());
  selectedDay: string | null = null;
  days: AgendaDay[] = [];
  stockAlert: StockNotice | null = null;
  private subscriptions = new Subscription();
  private weekSubscription?: Subscription;

  constructor(
    private contractService: ContractService,
    private accessoryService: AccessoryService,
    private authenticationToken: AuthenticationToken,
    private router: Router,
    private modalService: NgbModal,
  ) {}

  ngOnInit(): void { this.loadWeek(); }
  ngOnDestroy(): void { this.weekSubscription?.unsubscribe(); this.subscriptions.unsubscribe(); }

  get weekKey(): string { return this.dateKey(this.currentWeekStart); }
  get weekRangeLabel(): string {
    return `${this.dayLabel(this.currentWeekStart)} – ${this.dayLabel(this.addDays(this.currentWeekStart, 6))}`;
  }
  get isCurrentWeek(): boolean { return this.weekKey === this.dateKey(this.mondayOfWeek(this.today())); }
  get contractsCount(): number { return new Set(this.days.flatMap(day => day.contracts.map(c => c.contractId))).size; }
  get installationDaysCount(): number { return this.days.filter(day => day.contracts.length > 0).length; }
  get visibleDays(): AgendaDay[] {
    return this.selectedDay ? this.days.filter(day => day.date === this.selectedDay) : this.days.filter(day => day.contracts.length > 0);
  }
  get selectedDayLabel(): string { return this.days.find(day => day.date === this.selectedDay)?.label || ''; }
  get maxDailyCount(): number { return Math.max(1, ...this.days.map(day => day.contracts.length)); }

  changeWeek(offset: number): void {
    if (this.isLoading) return;
    this.currentWeekStart = this.addDays(this.currentWeekStart, offset * 7);
    this.loadWeek();
  }
  goToCurrentWeek(): void {
    if (this.isLoading) return;
    this.currentWeekStart = this.mondayOfWeek(this.today());
    this.loadWeek();
  }
  selectDay(day: AgendaDay): void { this.selectedDay = this.selectedDay === day.date ? null : day.date; }

  loadWeek(): void {
    this.weekSubscription?.unsubscribe();
    this.isLoading = true;
    this.loadError = false;
    this.stockError = false;
    this.actionError = '';
    this.selectedDay = null;
    this.stockAlert = null;
    this.days = [];
    const headers = this.headers();
    const months = new Map<string, { year: number; month: number }>();
    for (let i = 0; i < 7; i++) {
      const date = this.addDays(this.currentWeekStart, i);
      months.set(`${date.getUTCFullYear()}-${date.getUTCMonth()}`, { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 });
    }
    this.weekSubscription = forkJoin({
      weeks: forkJoin([...months.values()].map(m => this.contractService.getWeeklySummary(m.year, m.month, headers))),
      accessories: this.accessoryService.listAccessory(headers).pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ weeks, accessories }) => {
        this.stockError = accessories === null;
        this.buildAgenda(weeks, accessories || []);
        this.isLoading = false;
      },
      error: () => { this.isLoading = false; this.loadError = true; },
    });
  }

  openProgramming(): void { this.router.navigate(['/dashboard/calendar']); }
  openWeeklyFurniture(warehouse?: number): void {
    this.router.navigate(['/dashboard/weekly-work'], { queryParams: {
      weekStart: this.weekKey, ...(warehouse ? { warehouse } : {}),
    } });
  }
  openContract(item: AgendaItem): void {
    if (this.openingContractId) return;
    this.actionError = '';
    this.openingContractId = item.contractId;
    this.subscriptions.add(this.contractService.listContractById(item.contractId, this.headers()).subscribe({
      next: contract => {
        this.openingContractId = '';
        const modal = this.modalService.open(ContractComponent, { size: 'xl', scrollable: true, centered: true });
        modal.componentInstance.initialContract = contract;
      },
      error: () => { this.openingContractId = ''; this.actionError = 'No se pudo abrir el contrato. Inténtalo nuevamente.'; },
    }));
  }
  openAvailability(): void {
    if (!this.stockAlert) return;
    const modal = this.modalService.open(AccessoryAvailabilityComponent, { size: 'xl', centered: true, scrollable: true });
    modal.componentInstance.accessory = { _id: this.stockAlert._id, description: this.stockAlert.description, stock: this.stockAlert.stock };
  }

  private buildAgenda(weeks: WeekSummaryDto[][], accessories: StockItem[]): void {
    const byDate = new Map<string, AccessorySummaryDto[]>();
    // Un mes puede devolver semanas parciales: la clave por fecha evita contar dos veces un día.
    weeks.forEach(list => (list || []).forEach(week => (week.days || []).forEach(day => byDate.set(day.date.slice(0, 10), day.items || []))));
    const catalogue = new Map(accessories.map(item => [String(item._id), item]));
    const todayKey = this.dateKey(this.today());
    const maxDemand = new Map<string, number>();
    this.days = Array.from({ length: 7 }, (_, index) => {
      const date = this.addDays(this.currentWeekStart, index);
      const key = this.dateKey(date);
      const contracts = new Map<string, AgendaItem>();
      const demand = new Map<string, number>();
      (byDate.get(key) || []).forEach(item => {
        const contractId = String(item.contractId || '');
        if (!contractId) return;
        let contract = contracts.get(contractId);
        if (!contract) {
          contract = { contractId, codContract: item.codContract, customerName: item.customerName, address: item.address,
            district: item.district, warehouses: [] };
          contracts.set(contractId, contract);
        }
        const warehouse = Number(item.warehouse ?? 1);
        if (!contract.warehouses.includes(warehouse)) contract.warehouses.push(warehouse);
        const accessoryId = String(item.accessoryId);
        demand.set(accessoryId, (demand.get(accessoryId) || 0) + Number(item.amount || 0));
      });
      demand.forEach((amount, id) => maxDemand.set(id, Math.max(maxDemand.get(id) || 0, amount)));
      const rows = [...contracts.values()].sort((a, b) => a.codContract.localeCompare(b.codContract, 'es', { numeric: true }));
      rows.forEach(row => row.warehouses.sort((a, b) => a - b));
      return { date: key, label: this.dayLabel(date), shortLabel: date.toLocaleDateString('es-PE', { weekday: 'short', timeZone: 'UTC' }),
        number: date.getUTCDate(), isToday: key === todayKey, contracts: rows };
    });
    maxDemand.forEach((demand, id) => {
      const item = catalogue.get(id);
      if (!item) { this.stockError = true; return; }
      if (demand > item.stock && (!this.stockAlert || demand - item.stock > this.stockAlert.demand - this.stockAlert.stock)) {
        this.stockAlert = { ...item, demand };
      }
    });
  }
  private headers(): HttpHeaders { return new HttpHeaders().set('Authorization', 'Bearer ' + this.authenticationToken.myValue); }
  private today(): Date { const now = new Date(); return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())); }
  private mondayOfWeek(date: Date): Date { return this.addDays(date, -((date.getUTCDay() + 6) % 7)); }
  private addDays(date: Date, amount: number): Date { const copy = new Date(date); copy.setUTCDate(copy.getUTCDate() + amount); return copy; }
  private dateKey(date: Date): string { return date.toISOString().slice(0, 10); }
  private dayLabel(date: Date): string {
    return date.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
}
