import { Component, OnDestroy, OnInit, TemplateRef, ViewChild } from '@angular/core';
import { HttpHeaders } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { forkJoin, Subscription } from 'rxjs';
import { FurnitureContractPage, FurnitureReport, FurnitureReportRow, FurnitureReportService } from '../../Servicios/furniture-report.service';
import { AuthenticationToken } from '../../Servicios/autentication-token.service';
import { ContractService } from '../../Servicios/contract.service';
import { furnitureDescription } from '../furniture-ranking/furniture-ranking';

interface ReportModal {
  kind: 'period' | 'history' | 'item' | 'contract'; row: FurnitureReportRow;
  loading: boolean; error: string; past?: FurnitureContractPage; future?: FurnitureContractPage;
  pastPage: number; futurePage: number; contract?: any; contractId?: string;
}
@Component({ selector: 'app-reports', templateUrl: './reports.component.html', styleUrls: ['./reports.component.css'] })
export class ReportsComponent implements OnInit, OnDestroy {
  @ViewChild('detailModal') detailModal!: TemplateRef<any>;
  readonly pageSize = 10;
  view: 'top' | 'idle' = 'top';
  mode: 'month' | 'week' | 'range' = 'month';
  asOf = this.localDay();
  month = this.asOf.slice(0, 7);
  week = this.asOf;
  from = this.month + '-01';
  to = this.asOf;
  days = 90;
  warehouse = '';
  search = '';
  group: 'all' | 'previous' | 'never' = 'all';
  loading = false;
  error = '';
  report: FurnitureReport | null = null;
  page = 1;
  modalStack: ReportModal[] = [];
  private request?: Subscription;
  private modalRequest?: Subscription;
  private modalRef?: NgbModalRef;

  constructor(private reports: FurnitureReportService, private auth: AuthenticationToken,
    private contracts: ContractService, private modals: NgbModal, private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('view') === 'idle') this.view = 'idle';
    this.load();
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.modalRequest?.unsubscribe(); this.modalRef?.dismiss(); }
  private localDay(): string {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    return `${parts.find(p => p.type === 'year')!.value}-${parts.find(p => p.type === 'month')!.value}-${parts.find(p => p.type === 'day')!.value}`;
  }
  private headers(): HttpHeaders { return new HttpHeaders().set('Authorization', 'Bearer ' + this.auth.myValue); }
  name(row: FurnitureReportRow): string { return furnitureDescription({ ...row, amount: 1 }); }
  get pages(): number { return Math.max(1, Math.ceil((this.report?.total || 0) / this.pageSize)); }
  get maxChart(): number {
    return Math.max(1, ...(this.report?.chart || []).map(row => this.view === 'top' ? row.contractsCount : row.daysSinceLast || 0));
  }
  get modal(): ReportModal | undefined { return this.modalStack[this.modalStack.length - 1]; }
  get modalTitle(): string { return this.modal?.kind === 'contract' ? 'Contrato ' + (this.modal.contract?.codContract || '') : this.modal ? this.name(this.modal.row) : ''; }
  get modalLabel(): string { return this.modal?.kind === 'period' ? 'Contratos del período' : this.modal?.kind === 'history' ? 'Historial del mobiliario' : this.modal?.kind === 'item' ? 'Ficha del mobiliario' : 'Detalle del contrato'; }
  private date(key: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const d = new Date(key + 'T00:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === key && d.getUTCFullYear() >= 1900 && d.getUTCFullYear() <= 2100 ? d : null;
  }
  private selectedRange(): { from: string; to: string } | null {
    let from = this.from, to = this.to;
    if (this.mode === 'month') {
      if (!/^\d{4}-\d{2}$/.test(this.month)) return null;
      const [year, month] = this.month.split('-').map(Number);
      if (month < 1 || month > 12) return null;
      from = this.month + '-01'; to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    } else if (this.mode === 'week') {
      const day = this.date(this.week); if (!day) return null;
      day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7); from = day.toISOString().slice(0, 10);
      day.setUTCDate(day.getUTCDate() + 6); to = day.toISOString().slice(0, 10);
    }
    const start = this.date(from), end = this.date(to);
    return start && end && start <= end && (end.getTime() - start.getTime()) / 86400000 <= 365 ? { from, to } : null;
  }
  load(page = 1): void {
    const range = this.view === 'top' ? this.selectedRange() : null;
    if (this.view === 'top' && !range) { this.error = 'Selecciona fechas válidas y ordenadas, con un rango máximo de 366 días.'; return; }
    this.request?.unsubscribe(); this.loading = true; this.error = ''; this.report = null;
    this.request = this.reports.rotation({ view: this.view, ...range, days: this.days, warehouse: this.warehouse,
      search: this.search.trim(), group: this.group, page, limit: this.pageSize }, this.headers()).subscribe({
      next: report => { this.report = report; this.page = report.page; this.asOf = report.period.asOf; this.loading = false; },
      error: error => { this.loading = false; this.error = this.errorText(error, 'No se pudo cargar el reporte. No se muestran ceros porque no hay datos confirmados.'); },
    });
  }
  setView(view: 'top' | 'idle'): void {
    this.view = view;
    this.router.navigate([], { relativeTo: this.route, queryParams: { view }, queryParamsHandling: 'merge', replaceUrl: true });
    this.load();
  }
  setMode(mode: 'month' | 'week' | 'range'): void { this.mode = mode; this.load(); }
  setGroup(group: 'all' | 'previous' | 'never'): void { this.group = group; this.load(); }
  reset(): void {
    this.mode = 'month'; this.month = this.asOf.slice(0, 7); this.week = this.asOf;
    this.from = this.month + '-01'; this.to = this.asOf; this.days = 90; this.warehouse = ''; this.search = ''; this.group = 'all'; this.load();
  }
  private errorText(error: any, fallback: string): string {
    if (error?.status === 403) return 'No tienes permiso para consultar Reportes. Solicita el acceso al administrador.';
    if (error?.status === 401) return 'Tu sesión venció o no está autorizada. Vuelve a iniciar sesión.';
    const message = error?.error?.message;
    return typeof message === 'string' ? message : fallback;
  }
  openRow(row: FurnitureReportRow, kind: 'period' | 'history' | 'item'): void {
    this.modalStack = [{ kind, row, loading: true, error: '', pastPage: 1, futurePage: 1 }];
    this.modalRef = this.modals.open(this.detailModal, { size: 'xl', scrollable: true, centered: true });
    this.modalRef.result.then(() => this.clearModal(), () => this.clearModal());
    this.loadModal();
  }
  private clearModal(): void { this.modalRequest?.unsubscribe(); this.modalStack = []; this.modalRef = undefined; }
  loadModal(): void {
    const view = this.modal; if (!view) return;
    this.modalRequest?.unsubscribe(); view.loading = true; view.error = '';
    if (view.kind === 'contract') {
      this.modalRequest = this.contracts.listContractById(view.contractId!, this.headers()).subscribe({
        next: contract => { view.contract = contract; view.loading = false; },
        error: error => { view.loading = false; view.error = this.errorText(error, 'No se pudo abrir el contrato.'); },
      });
      return;
    }
    const period = this.report!.period;
    const past = this.reports.contracts(view.row.id, { scope: view.kind === 'period' ? 'period' : 'past',
      ...(view.kind === 'period' ? { from: period.from, to: period.to } : {}), page: view.pastPage, limit: 5 }, this.headers());
    const future = this.reports.contracts(view.row.id, { scope: 'future', page: view.futurePage, limit: 5 }, this.headers());
    this.modalRequest = (view.kind === 'period' ? forkJoin({ past }) : forkJoin({ past, future })).subscribe({
      next: result => { view.past = result.past; view.future = 'future' in result ? result.future as FurnitureContractPage : undefined; view.loading = false; },
      error: error => { view.loading = false; view.error = this.errorText(error, 'No se pudo cargar el detalle. Inténtalo nuevamente.'); },
    });
  }
  modalPage(type: 'past' | 'future', page: number): void {
    const view = this.modal!; if (type === 'past') view.pastPage = page; else view.futurePage = page; this.loadModal();
  }
  pageCount(data?: FurnitureContractPage): number { return Math.max(1, Math.ceil((data?.total || 0) / 5)); }
  openContract(id: string): void {
    this.modalStack.push({ kind: 'contract', row: this.modal!.row, contractId: id, pastPage: 1, futurePage: 1, loading: true, error: '' });
    this.loadModal();
  }
  openHistory(): void {
    this.modalStack.push({ kind: 'history', row: this.modal!.row, pastPage: 1, futurePage: 1, loading: true, error: '' }); this.loadModal();
  }
  back(): void { this.modalRequest?.unsubscribe(); this.modalStack.pop(); }
  paid(contract: any): number { return (contract?.onAccount || []).reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0); }
}
