import { expect, test } from '@playwright/test';
import { E2E_USER } from './fixtures';
import { login, quotationDatesFor } from './helpers';

const backend = 'http://localhost:3001';
const auditor = { userName: 'e2e_auditor', password: E2E_USER.password };

test('Auditoría muestra una referencia por alta o edición y conserva las respuestas de la API', async ({ page, request }) => {
    const session = await request.post(backend + '/auth', { data: auditor });
    expect(session.ok()).toBeTruthy();
    const headers = { Authorization: 'Bearer ' + (await session.json()).token };

    const customerData = { name: 'María Auditoría', documentNumber: '78909876', address: 'Av. de prueba', status: true };
    const customerResponse = await request.post(backend + '/customer', { headers, data: customerData });
    expect(customerResponse.status()).toBe(201);
    const customer = await customerResponse.json();
    const newName = 'María Auditoría Editado';
    const customerEdit = await request.put(backend + '/customer', {
        headers, data: { _id: customer._id, ...customerData, name: newName },
    });
    expect(customerEdit.status()).toBe(204);

    const productData = {
        description: 'Silla Auditoría', color: 'Blanco', design: 'Liso', large: '2',
        bottom: '1', high: '1', width: '1', diameter: '1', stock: 20, price: 15, warehouse: 1, items: [],
    };
    const productResponse = await request.post(backend + '/accessory', { headers, data: productData });
    expect(productResponse.status()).toBe(201);
    expect(await productResponse.text()).toBe('');
    const productSearch = await request.get(backend + '/accessory', { headers, params: { search: productData.description } });
    const [product] = await productSearch.json();
    const productEdit = await request.put(backend + '/accessory', {
        headers, data: { _id: product._id, ...productData, description: 'Silla Auditoría Editado' },
    });
    expect(productEdit.status()).toBe(204);

    const quoteData = {
        ...quotationDatesFor(130),
        createDate: new Date().toISOString(), address: 'Av. de prueba', district: 'Miraflores',
        hourIni: '09:00', hourFin: '10:00', hourIniPickup: '18:00', hourFinPickup: '19:00',
        amount: 15, customer: { id: customer._id, name: newName, documentNumber: customer.documentNumber },
        listAccessories: [{ id: product._id, description: 'Silla Auditoría Editado', amount: 1, price: 15 }],
    };
    const quoteResponse = await request.post(backend + '/quotation', { headers, data: quoteData });
    expect(quoteResponse.status(), await quoteResponse.text()).toBe(201);
    const quotation = await quoteResponse.json();
    const quoteEdit = await request.put(backend + '/quotation/' + quotation._id, {
        headers, data: { ...quoteData, comment: 'Comentario de prueba' },
    });
    expect(quoteEdit.status(), await quoteEdit.text()).toBe(200);
    expect((await quoteEdit.json()).codQuotation).toBe(quotation.codQuotation);

    const convertedResponse = await request.post(backend + '/contract/from-quotation', {
        headers, data: { quotationId: quotation._id },
    });
    expect(convertedResponse.status(), await convertedResponse.text()).toBe(201);
    const converted = await convertedResponse.json();
    const directData = { ...quoteData, ...quotationDatesFor(135), onAccount: [] };
    const contractResponse = await request.post(backend + '/contract', { headers, data: directData });
    expect(contractResponse.status(), await contractResponse.text()).toBe(201);
    const contract = await contractResponse.json();
    const contractEdit = await request.put(backend + '/contract', {
        headers, data: { _id: contract._id, comment: 'Comentario editado' },
    });
    expect(contractEdit.status(), await contractEdit.text()).toBe(204);
    const rejected = await request.put(backend + '/contract', {
        headers, data: { _id: contract._id, listAccessories: [{ ...quoteData.listAccessories[0], amount: 99 }] },
    });
    expect(rejected.status(), await rejected.text()).toBe(424);

    const expected = [
        ['customers', 'create', customer._id, 'Cliente María Auditoría creado'],
        ['customers', 'update', customer._id, 'Cliente María Auditoría Editado actualizado'],
        ['inventory', 'create', product._id, 'Producto Silla Auditoría creado'],
        ['inventory', 'update', product._id, 'Producto Silla Auditoría Editado actualizado'],
        ['quotations', 'create', quotation._id, `Cotización ${quotation.codQuotation} creada`],
        ['quotations', 'update', quotation._id, `Cotización ${quotation.codQuotation} actualizada`],
        ['contracts', 'create', converted._id, `Contrato ${converted.codContract} creado`],
        ['contracts', 'create', contract._id, `Contrato ${contract.codContract} creado`],
        ['contracts', 'update', contract._id, `Contrato ${contract.codContract} actualizado`],
    ];
    await expect.poll(async () => {
        const response = await request.get(backend + '/audit-logs', { headers, params: { userName: auditor.userName } });
        expect(response.ok()).toBeTruthy();
        const { items } = await response.json();
        return items.filter(item => ['contracts', 'quotations', 'inventory', 'customers'].includes(item.module))
            .map(item => [item.module, item.action, item.entityId, item.detail]).sort();
    }).toEqual(expected.sort());

    await login(page, auditor);
    await page.getByRole('link', { name: 'Auditoría', exact: true }).click();
    for (const [,,, detail] of expected) {
        await expect(page.getByRole('cell', { name: detail, exact: true })).toHaveCount(1);
    }
});
