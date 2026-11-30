import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { environment } from '../../environments/environment';

export interface FurnitureReportRow {
  id: string; description: string; color?: string; design?: string; high?: string; width?: string;
  large?: string; bottom?: string; diameter?: string; warehouse: number; stock: number; price: number;
  contractsCount: number; units: number; lastEventDate: string | null; nextReservationDate: string | null; daysSinceLast: number | null;
}
export interface FurnitureReport {
  items: FurnitureReportRow[]; total: number; page: number; limit: number; chart: FurnitureReportRow[]; withoutHistory: FurnitureReportRow[];
  metrics: { idleTotal: number; withHistory: number; withoutHistory: number };
  period: { from: string; to: string; asOf: string; includesFuture: boolean };
}
export interface FurnitureContract {
  id: string; codContract: string; customerName: string; eventDate: string; status: string; units: number;
}
export interface FurnitureContractPage {
  item: FurnitureReportRow; items: FurnitureContract[]; total: number; totalUnits: number; page: number; limit: number; asOf: string;
}
export type AmountMetric = 'contracted' | 'collected';

export interface AmountBucket {
  from: string;
  to: string;
  amount: number;
  count: number;
}

export interface AmountComparisonSeries {
  year: number;
  points: number[];
}

export interface AmountsTracking {
  cutoff: string;
  previousCutoff: string;
  current: number;
  previousTotal: number;
  previousComparable: number;
  difference: number;
  remaining: number;
  progress: number | null;
  variation: number | null;
}

export interface AmountsOverview {
  period: Pick<AmountBucket, 'from' | 'to'>;
  chart: AmountBucket[];
  series?: AmountComparisonSeries[];
  amount: number;
  count: number;
}

export interface AmountsReport extends AmountsOverview {
  items: { id: string; codContract: string; customerName: string; date: string; amount: number; operation?: string }[];
  total: number;
  detailAmount: number;
  page: number;
}

@Injectable({ providedIn: 'root' })
export class ReportsService {
  constructor(private http: HttpClient) {}
  private params(query: Record<string, any>): HttpParams {
    let params = new HttpParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== '' && value !== null && value !== undefined) params = params.set(key, String(value));
    });
    return params;
  }
  rotation(query: Record<string, any>, headers: HttpHeaders) {
    return this.http.get<FurnitureReport>(environment.apiUrl + '/reports/furniture/rotation', { params: this.params(query), headers });
  }
  amounts(query: { metric: AmountMetric; from: string; to: string; bucket?: string; scope?: 'detail'; page: number; limit: number }, headers: HttpHeaders) {
    return this.http.get<AmountsReport>(environment.apiUrl + '/reports/amounts', { params: this.params(query), headers });
  }
  amountsSummary(query: { metric: AmountMetric; year: number; month?: number; previousYears?: string }, headers: HttpHeaders) {
    return this.http.get<AmountsOverview>(environment.apiUrl + '/reports/amounts/summary', { params: this.params(query), headers });
  }
  amountsTracking(metric: AmountMetric, headers: HttpHeaders) {
    return this.http.get<AmountsTracking>(environment.apiUrl + '/reports/amounts/tracking', { params: this.params({ metric }), headers });
  }
  contracts(id: string, query: Record<string, any>, headers: HttpHeaders) {
    return this.http.get<FurnitureContractPage>(environment.apiUrl + '/reports/furniture/' + encodeURIComponent(id) + '/contracts', { params: this.params(query), headers });
  }
}
