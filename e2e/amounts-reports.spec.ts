import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('montos y cobros usa la fecha de cada métrica y deja consultar sus movimientos', async ({ page }) => {
  await login(page);
  const writes: string[] = [];
  page.on('request', request => {
    if (request.url().includes('localhost:3001') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      writes.push(request.url());
    }
  });

  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  await page.getByRole('button', { name: 'Montos y cobros' }).click();
  await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('day');
  const report = page.getByLabel('Indicadores de montos y cobros');
  await expect(report).toContainText('S/ 700.00');
  await expect(page.locator('tbody tr')).toHaveCount(7);
  await expect(page.getByRole('columnheader', { name: 'Fecha del evento' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Indicador', exact: true }).selectOption('collected');
  await expect(report).toContainText('S/ 25.00');
  await expect(page.getByRole('columnheader', { name: 'Fecha del abono' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('OP-HOY');

  const today = await page.getByLabel('Fecha', { exact: true }).inputValue();
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('range');
  await page.getByLabel('Desde', { exact: true }).fill(yesterday);
  await page.getByLabel('Hasta', { exact: true }).fill(today);
  await page.getByRole('button', { name: 'Aplicar rango' }).click();
  await expect(report).toContainText('S/ 37.35');
  await expect(page.locator('tbody tr')).toHaveCount(2);

  await page.getByRole('button', { name: /S\/ 12\.35/ }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('OP-AYER');
  await expect(report).toContainText('S/ 37.35');
  await page.getByRole('button', { name: 'Ver todo el período' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(2);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('month');
  await expect(page.locator('.amount-chart-scroll')).toBeVisible();
  expect(await page.locator('.reports-wrap').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBeTruthy();
  await page.getByRole('button', { name: 'Rotación', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mobiliarios presentes en más contratos' })).toBeVisible();
  expect(writes).toEqual([]);
});

test('el año carga solo totales y compara los movimientos del mes elegido con años anteriores', async ({ page }) => {
  await login(page);
  const summaryRequests: URL[] = [];
  const movementRequests: URL[] = [];
  const trackingRequests: URL[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/reports/amounts/summary') summaryRequests.push(url);
    if (url.pathname === '/reports/amounts') movementRequests.push(url);
    if (url.pathname === '/reports/amounts/tracking') trackingRequests.push(url);
  });

  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  await page.getByRole('button', { name: 'Montos y cobros' }).click();
  const period = page.getByRole('combobox', { name: 'Período', exact: true });
  await expect(period).toHaveValue('year');
  await expect(page.locator('.filters-panel + .tracking-panel')).toBeVisible();
  await expect(page.locator('.amount-column')).toHaveCount(12);
  await expect(page.locator('tbody tr')).toHaveCount(0);
  const tracking = page.getByLabel('Seguimiento anual', { exact: true });
  await expect(tracking.getByRole('progressbar')).toBeVisible();
  expect(trackingRequests.at(-1)?.searchParams.get('metric')).toBe('contracted');
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const datePart = (type: Intl.DateTimeFormatPartTypes) => dateParts.find(part => part.type === type)!.value;
  const today = `${datePart('year')}-${datePart('month')}-${datePart('day')}`;
  const [year, month, day] = today.split('-').map(Number);
  const monthName = new Intl.DateTimeFormat('es-PE', { month: 'long', timeZone: 'UTC' }).format(new Date(today));
  const previousMonthEnd = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();

  await page.getByRole('combobox', { name: 'Indicador', exact: true }).selectOption('collected');
  await expect(page.locator('.amount-column')).toHaveCount(12);
  expect(summaryRequests.at(-1)?.searchParams.get('year')).toBe(String(year));
  expect(summaryRequests.at(-1)?.searchParams.has('month')).toBe(false);
  await expect(page.locator('.amount-column-value')).toHaveCount(12);
  const firstDayOfYear = month === 1 && day === 1;
  const currentTotal = firstDayOfYear ? 25 : 37.35;
  const previousTotal = firstDayOfYear ? 87.35 : 75;
  const previousMonthTotal = month === 12 ? 75 : 25;
  const comparableTotal = day >= previousMonthEnd ? previousMonthTotal : 10;
  const growth = ((currentTotal - comparableTotal) / comparableTotal * 100).toFixed(1);
  await expect(tracking).toContainText('S/ ' + currentTotal.toFixed(2));
  await expect(tracking).toContainText('S/ ' + previousTotal.toFixed(2));
  await expect(tracking).toContainText('Faltan S/ ' + (previousTotal - currentTotal).toFixed(2));
  await expect(tracking.locator('.tracking-change')).toContainText((Number(growth) > 0 ? '+' : '') + Number(growth) + '%');
  await expect(tracking.getByRole('progressbar')).toHaveAttribute('value', String(Math.round(currentTotal * 100) / Math.round(previousTotal * 100)));
  expect(trackingRequests).toHaveLength(2);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('.reports-wrap').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBeTruthy();
  await page.setViewportSize({ width: 1280, height: 900 });
  const beforeMonthClick = movementRequests.length;
  await page.locator('.amount-column').nth(month - 1).click();
  await expect(page.getByRole('button', { name: 'Comparar este mes' })).toBeVisible();
  await expect(page.locator('tbody')).toContainText('OP-HOY');
  expect(movementRequests).toHaveLength(beforeMonthClick + 1);
  expect(movementRequests.at(-1)?.searchParams.get('scope')).toBe('detail');

  await page.getByRole('button', { name: 'Comparar este mes' }).click();
  const comparison = page.getByRole('table', { name: 'Comparación mensual por año' });
  await expect(comparison.locator('tbody tr')).toHaveCount(2);
  await page.getByLabel('Segundo año opcional').selectOption({ label: String(year - 2) });
  await expect(comparison.locator('tbody tr')).toHaveCount(3);
  await expect(page.getByRole('img', { name: /Evolución del monto acumulado por día y año/ })).toBeVisible();
  expect(summaryRequests.at(-1)?.searchParams.get('month')).toBe(String(month));
  expect(summaryRequests.at(-1)?.searchParams.get('previousYears')).toBe(`${year - 1},${year - 2}`);
  expect(movementRequests).toHaveLength(beforeMonthClick + 1);
  const previousRow = comparison.locator('tbody tr').nth(1);
  await expect(previousRow).toContainText('S/ ' + comparableTotal.toFixed(2));

  await page.getByRole('button', { name: `Ver movimientos de ${year - 1}` }).click();
  await expect(page.locator('tbody').filter({ hasText: 'OP-ANTERIOR' })).toBeVisible();
  const cutoff = String(Math.min(day, previousMonthEnd)).padStart(2, '0');
  expect(movementRequests.at(-1)?.searchParams.get('to')).toBe(`${year - 1}-${today.slice(5, 7)}-${cutoff}`);

  await page.getByLabel('Año del reporte').selectOption({ label: String(year - 1) });
  await expect(tracking).toHaveCount(0);
  await expect(page.locator('.amount-column')).toHaveCount(12);
  expect(trackingRequests).toHaveLength(2);
  await page.getByRole('button', { name: new RegExp(`${monthName} ${year - 1}.*S/ ${previousMonthTotal}\\.00`, 'i') }).click();
  await expect(page.locator('tbody')).toContainText('OP-FIN-DE-MES');
});
