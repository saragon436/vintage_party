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
@Injectable({ providedIn: 'root' })
export class FurnitureReportService {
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
  contracts(id: string, query: Record<string, any>, headers: HttpHeaders) {
    return this.http.get<FurnitureContractPage>(environment.apiUrl + '/reports/furniture/' + encodeURIComponent(id) + '/contracts', { params: this.params(query), headers });
  }
}
