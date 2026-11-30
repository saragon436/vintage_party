import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AmountComparisonSeries } from '../../Servicios/reports.service';

@Component({
  selector: 'app-amount-comparison-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <h3>Acumulado por día del mes</h3>
    <canvas #plot role="img" aria-label="Evolución del monto acumulado por día y año. Los totales están en la tabla siguiente."></canvas>
    <ul aria-label="Años del gráfico">
      <li *ngFor="let row of series; let i = index">
        <span [style.background]="colors[i]" aria-hidden="true"></span>{{ row.year }}
      </li>
    </ul>
  `,
  styles: [`
    :host { display: block; margin-top: 20px; }
    h3 { font-size: 1rem; margin: 0 0 10px; }
    canvas { display: block; width: 100%; height: 210px; }
    ul { display: flex; flex-wrap: wrap; gap: 14px; margin: 8px 0 0; padding: 0; list-style: none; }
    li { display: flex; align-items: center; gap: 6px; font-size: .78rem; color: var(--vp-text-soft); }
    li span { display: inline-block; width: 15px; height: 3px; border-radius: 2px; }
  `],
})
export class AmountComparisonChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() series: AmountComparisonSeries[] = [];
  @ViewChild('plot') plot?: ElementRef<HTMLCanvasElement>;

  readonly colors = ['#6e2c7f', '#247469', '#a66618'];
  private observer?: ResizeObserver;
  private readonly formatAmount = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 });

  ngAfterViewInit(): void {
    if (!this.plot) return;
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(this.plot.nativeElement);
    this.draw();
  }

  ngOnChanges(): void { this.draw(); }
  ngOnDestroy(): void { this.observer?.disconnect(); }

  private draw(): void {
    const canvas = this.plot?.nativeElement;
    if (!canvas || !this.series.length) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const values = this.series.flatMap(row => row.points);
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    const magnitude = 10 ** Math.floor(Math.log10((max - min || 1) / 4));
    const step = Math.ceil((max - min || 1) / 4 / magnitude) * magnitude;
    const lower = Math.floor(min / step) * step;
    const upper = Math.ceil((max || (min === 0 ? 1 : 0)) / step) * step;
    const days = Math.max(1, ...this.series.map(row => row.points.length));
    const left = 58, right = width - 12, top = 12, bottom = height - 28;
    const x = (day: number) => left + (right - left) * day / days;
    const y = (amount: number) => bottom - (bottom - top) * (amount - lower) / (upper - lower);
    const style = getComputedStyle(canvas);
    ctx.font = '11px system-ui';
    ctx.fillStyle = style.getPropertyValue('--vp-text-soft').trim();
    ctx.strokeStyle = style.getPropertyValue('--vp-line').trim();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';

    const ticks = Math.round((upper - lower) / step);
    for (let index = 0; index <= ticks; index++) {
      const amount = lower + index * step;
      const position = y(amount);
      ctx.beginPath();
      ctx.moveTo(left, position);
      ctx.lineTo(right, position);
      ctx.stroke();
      ctx.fillText('S/ ' + this.formatAmount.format(amount), left - 6, position);
    }

    ctx.textAlign = 'center';
    const xStep = width < 480 ? 10 : 5;
    const dayLabels = [1, ...Array.from({ length: Math.floor((days - 2) / xStep) + 1 }, (_, i) => (i + 1) * xStep)
      .filter(day => day < days - 1), days];
    for (const day of new Set(dayLabels)) ctx.fillText(String(day), Math.min(right - 1, x(day)), bottom + 15);

    this.series.forEach((row, index) => {
      ctx.strokeStyle = this.colors[index];
      ctx.fillStyle = this.colors[index];
      ctx.setLineDash(index === 0 ? [] : index === 1 ? [7, 4] : [2, 4]);
      ctx.lineWidth = 2.25;
      ctx.beginPath();
      ctx.moveTo(x(0), y(0));
      row.points.forEach((amount, day) => ctx.lineTo(x(day + 1), y(amount)));
      ctx.stroke();
      if (row.points.length) {
        ctx.beginPath();
        ctx.arc(x(row.points.length), y(row.points[row.points.length - 1]), 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
}
