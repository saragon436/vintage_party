import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('Clientes muestra el conflicto por documento y permite corregirlo sin perder el formulario', async ({ page }) => {
    await login(page);
    await page.getByRole('link', { name: 'Cliente', exact: true }).click();
    await page.getByRole('button', { name: 'Agregar Cliente', exact: true }).click();
    const name = page.getByPlaceholder('Nombre y Apellido');
    const document = page.getByRole('textbox', { name: 'DNI/RUC/CE' });
    await name.fill('Cliente prueba de documento');
    await document.fill('99999999');
    await page.getByPlaceholder('Direccion').fill('Av. de prueba');
    await page.getByPlaceholder('Celular').fill('987654321');

    const conflict = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/customer'));
    const submit = page.getByRole('button', { name: 'Agregar', exact: true });
    await submit.click();
    const response = await conflict;
    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({ message: 'Ya existe un cliente con este número de documento.' });
    await expect(page.getByRole('alert')).toContainText('Ya existe un cliente con este número de documento.');
    await expect(document).toHaveAttribute('aria-invalid', 'true');
    await expect(name).toHaveValue('Cliente prueba de documento');
    await expect(submit).toBeEnabled();

    await document.fill('78909877');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await submit.click();
    await expect(page.getByRole('cell', { name: 'Cliente prueba de documento', exact: true })).toBeVisible();
});
