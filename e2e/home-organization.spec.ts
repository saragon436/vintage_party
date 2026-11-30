import { test, expect } from '@playwright/test';
import { login } from './helpers';

function weekStart(): Date {
  const now = new Date();
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date;
}
function dateKey(date: Date): string { return date.toISOString().slice(0, 10); }

async function mockOrganization(page: any, stock: 'ok' | 'warning' | 'error' = 'ok') {
  const monday = weekStart();
  const wednesday = new Date(monday); wednesday.setUTCDate(wednesday.getUTCDate() + 2);
  const base = { contractId: 'contract-a', codContract: '2026-0000000125', customerName: 'Cliente de prueba A', address: 'Av. Primavera 240', district: 'San Borja', accessoryId: 'chair', amount: 4, warehouse: 1 };
  const days = [
    { date: dateKey(monday), dayName: 'lunes', items: [base, { ...base, accessoryId: 'table', warehouse: 2 }] },
    { date: dateKey(wednesday), dayName: 'miércoles', items: Array.from({ length: 4 }, (_, index) => ({ ...base, contractId: 'contract-b-' + index, codContract: '2026-000000012' + (6 + index), customerName: 'Cliente de prueba B' + index, amount: 1 })) },
  ];
  await page.route('**/contract/summary/weekly?**', (route: any) => route.fulfill({ json: [{ weekNumber: 1, from: dateKey(monday), to: dateKey(wednesday), days }] }));
  await page.route('**/accessory', (route: any) => stock === 'error'
    ? route.fulfill({ status: 503, json: { message: 'Catalogue unavailable' } })
    : route.fulfill({ json: [{ _id: 'chair', description: 'Silla de prueba', stock: stock === 'warning' ? 2 : 10 }, { _id: 'table', description: 'Mesa de prueba', stock: 10 }] }));
  return monday;
}

test('organizes one Monday–Sunday period with unique contracts and keeps the week when opening warehouse furniture', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  const monday = await mockOrganization(page);
  await login(page);
  const home = page.locator('app-dashboard-home');
  await expect(home.getByRole('heading', { name: 'Organización de la semana' })).toBeVisible();
  await expect(home.locator('.day-column')).toHaveCount(7);
  await expect(home.locator('.agenda-row')).toHaveCount(5);
  const assertProportionalBars = async () => {
    const bars = home.locator('.bar-fill');
    const sizes = await bars.evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return { height: rect.height, bottom: rect.bottom };
    }));
    expect(sizes[0].height).toBeGreaterThan(0);
    expect(sizes[2].height / sizes[0].height).toBeCloseTo(4, 1);
    expect(sizes[1].height).toBe(0);
    expect(Math.abs(sizes[0].bottom - sizes[2].bottom)).toBeLessThan(1);
  };
  await assertProportionalBars();
  const multiWarehouse = home.locator('.agenda-row').filter({ hasText: 'Cliente de prueba A' });
  await expect(multiWarehouse.getByRole('button', { name: 'Ver mobiliario semanal del almacén 1' })).toBeVisible();
  await expect(multiWarehouse.getByRole('button', { name: 'Ver mobiliario semanal del almacén 2' })).toBeVisible();
  await expect(home.getByText('Sin diferencias detectadas', { exact: false })).toBeVisible();
  await home.locator('.day-column').nth(1).click();
  await expect(home.getByText('No hay instalaciones registradas para este día.')).toBeVisible();
  await expect(home.locator('.summary-card').first()).toContainText('5');
  await home.getByRole('button', { name: 'Ver toda la semana' }).click();
  await page.screenshot({ path: '/private/tmp/vintage-inicio-organizacion-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await assertProportionalBars();
  await expect(home.getByRole('heading', { name: 'Organización de la semana' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await page.screenshot({ path: '/private/tmp/vintage-inicio-organizacion-mobile.png', fullPage: true });
  await multiWarehouse.getByRole('button', { name: 'Ver mobiliario semanal del almacén 2' }).click();
  await expect(page).toHaveURL(new RegExp('weekly-work\\?weekStart=' + dateKey(monday) + '&warehouse=2'));
  await expect(page.locator('.warehouse-tab.active')).toContainText('Almacén 2');
  await expect(page.locator('.week-range')).toContainText(dateKey(monday));
});

test('shows a stock notice and never shows a false all-clear after the catalogue fails', async ({ page }) => {
  await mockOrganization(page, 'warning');
  await login(page);
  const home = page.locator('app-dashboard-home');
  await expect(home.getByText('Revisar diferencia: 2 unidades')).toBeVisible();
  await expect(home.getByRole('button', { name: 'Consultar disponibilidad actual' })).toBeVisible();
  await page.route('**/accessory', route => route.fulfill({ status: 503, json: {} }));
  await home.getByRole('button', { name: 'Actualizar resumen semanal' }).click();
  await expect(home.getByText('No se pudo comprobar todo el stock.')).toBeVisible();
  await expect(home.getByText('Sin diferencias detectadas', { exact: false })).toHaveCount(0);
  await expect(home.locator('.agenda-row')).toHaveCount(5);
});
