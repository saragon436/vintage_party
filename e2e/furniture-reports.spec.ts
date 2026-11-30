import { test, expect } from '@playwright/test';
import { login } from './helpers';

test('reportes reales: ranking por contratos, detalle, historial y consultas sin escrituras', async ({ page }) => {
  await login(page);
  const writes: string[] = [];
  page.on('request', req => { if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method()) && req.url().includes('localhost:3001')) writes.push(req.url()); });
  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mobiliarios presentes en más contratos' })).toBeVisible();
  await page.getByLabel('Buscar mobiliario').fill('Reporte');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const table = page.locator('.reports-wrap table');
  const mesa = table.locator('tbody tr', { hasText: 'Reporte Mesa E2E' });
  const silla = table.locator('tbody tr', { hasText: 'Reporte Silla E2E' });
  await expect(mesa.locator('td').nth(1)).toHaveText('7');
  await expect(silla.locator('td').nth(1)).toHaveText('1');
  await expect(silla.locator('td').nth(2)).toHaveText('100');
  const widths = await page.locator('.bar-fill').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
  expect(widths[0]).toBeGreaterThan(widths[1] * 6);
  await mesa.getByRole('button', { name: 'Ver contratos', exact: true }).click();
  const modal = page.locator('ngb-modal-window');
  await expect(modal.getByText('7 contratos', { exact: true })).toBeVisible();
  await modal.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(modal.getByText('Página 2 de 2', { exact: false })).toBeVisible();
  await modal.getByRole('button', { name: /REPORTE-\d/ }).first().click();
  await expect(modal.getByRole('heading', { name: 'Mobiliarios del contrato' })).toBeVisible();
  await expect(modal.getByText('Cliente Reportes E2E', { exact: true })).toBeVisible();
  await modal.getByRole('button', { name: '← Volver a la lista' }).click();
  await expect(modal.getByText('Página 2 de 2', { exact: false })).toBeVisible();
  await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('tab', { name: 'Sin movimiento', exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await page.getByRole('button', { name: /Ver historial de Reporte Antiguo/ }).click();
  await expect(modal.getByRole('button', { name: 'REPORTE-ANTIGUO ↗' })).toBeVisible();
  await expect(modal.getByRole('button', { name: 'REPORTE-FUTURO ↗' })).toBeVisible();
  await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await table.locator('tbody tr', { hasText: 'Reporte Sin historial' }).getByRole('button', { name: 'Ver mobiliario' }).click();
  await expect(modal.getByText('Sin eventos pasados registrados en el historial disponible.')).toBeVisible();
  await modal.getByRole('button', { name: 'Consultar historial completo' }).click();
  await expect(modal.getByText('Sin contratos registrados en esta sección.')).toBeVisible();
  await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('combobox', { name: 'Almacén', exact: true }).selectOption('2');
  await expect(table.getByText('Sin resultados para estos filtros.')).toBeVisible();
  expect(writes).toEqual([]);
});

test('error de API, reintento y diseño móvil', async ({ page }) => {
  await login(page);
  await page.route('**/reports/furniture/rotation?**', route => route.fulfill({ status: 503, json: { message: 'Servicio temporalmente no disponible' } }));
  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Servicio temporalmente no disponible');
  await expect(page.locator('.reports-wrap table')).toHaveCount(0);
  await page.unroute('**/reports/furniture/rotation?**');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('.reports-wrap table')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('.reports-wrap').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBeTruthy();
  await page.screenshot({ path: '/private/tmp/vintage-reportes-mobile.png', fullPage: true });
});

test('sin permiso: oculta el tab, bloquea URL directa y rechaza las APIs de reportes', async ({ page, request }) => {
  const auth = await request.post('http://localhost:3001/auth', { data: { userName: 'e2e_restricted', password: 'Test1234!' } });
  expect(auth.ok()).toBeTruthy();
  const { token, user } = await auth.json();
  expect(user.permissions).toEqual([]);
  const headers = { Authorization: `Bearer ${token}` };
  const denied = await request.get('http://localhost:3001/reports/furniture/rotation?view=idle', { headers });
  expect(denied.status()).toBe(403);
  const deniedAmounts = await request.get('http://localhost:3001/reports/amounts?from=2026-11-01&to=2026-11-30', { headers });
  expect(deniedAmounts.status()).toBe(403);
  const deniedDetail = await request.get('http://localhost:3001/reports/furniture/000000000000000000000001/contracts?scope=past', { headers });
  expect(deniedDetail.status()).toBe(403);
  await page.goto('/login?redirect=%2Fdashboard%2Freports');
  await page.locator('input[name="email"]').fill('e2e_restricted');
  await page.locator('input[name="password"]').fill('Test1234!');
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('link', { name: 'Reportes', exact: true })).toHaveCount(0);
});

test('la X es visible y cierra todas las modales de reportes en escritorio y móvil', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  await page.getByLabel('Buscar mobiliario').fill('Reporte');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const modal = page.locator('ngb-modal-window');
  const checkClose = async () => {
    const close = modal.getByRole('button', { name: 'Cerrar ventana', exact: true });
    await expect(modal).toHaveCSS('opacity', '1');
    await expect(modal.locator('.modal-dialog')).toHaveCSS('transform', 'none');
    await expect(close.locator('svg path')).toHaveAttribute('d', 'M6 6l12 12M18 6L6 18');
    await expect(close.locator('svg')).toBeVisible();
    const size = await close.boundingBox();
    expect(size!.width).toBeGreaterThanOrEqual(40);
    await expect(close).toBeInViewport();
    await close.click();
    await expect(modal).toHaveCount(0);
  };
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole('tab', { name: 'Más pedidos', exact: true }).click();
    const mesa = page.locator('.reports-wrap table tbody tr', { hasText: 'Reporte Mesa E2E' });
    await mesa.getByRole('button', { name: 'Ver contratos', exact: true }).click();
    await checkClose();
    await mesa.getByRole('button', { name: 'Ver contratos', exact: true }).click();
    await modal.getByRole('button', { name: /REPORTE-\d/ }).first().click();
    await expect(modal.getByRole('heading', { name: 'Mobiliarios del contrato' })).toBeVisible();
    await checkClose();
    await page.getByRole('tab', { name: 'Sin movimiento', exact: true }).click();
    await page.getByRole('button', { name: /Ver historial de Reporte Antiguo/ }).click();
    await expect(modal.getByRole('button', { name: 'REPORTE-ANTIGUO ↗' })).toBeVisible();
    await expect(modal).toHaveCSS('opacity', '1');
    await expect(modal.locator('.modal-dialog')).toHaveCSS('transform', 'none');
    await page.screenshot({ path: `/private/tmp/vintage-reportes-cierre-${width}.png`, animations: 'disabled' });
    await checkClose();
    await page.locator('.reports-wrap table tbody tr', { hasText: 'Reporte Sin historial' }).getByRole('button', { name: 'Ver mobiliario' }).click();
    await checkClose();
  }
});
