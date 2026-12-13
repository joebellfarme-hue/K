import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFiadoDueReminderWhatsappText,
  buildOrderCode,
  buildOrderQrToken,
  buildUnifiedFinancialRadar,
  classifyDueDateTrafficLight,
  computeCourierReconciliation,
  computeVipCustomerRanking,
  validateOrderQrScan,
} from './block5Logic';
import { FiadoAccount, StorefrontOrder, SupplierPayable, Transaction } from '../types';

test('Single-use QR pickup lock allows first delivery scan and flags duplicate scan as already_delivered', () => {
  const baseOrder: StorefrontOrder = {
    id: 'ord_1',
    ownerId: 'u1',
    orderCode: buildOrderCode(104),
    qrToken: buildOrderQrToken('PED-104', 'ord_abc104'),
    qrLocked: false,
    status: 'listo',
    paymentStatus: 'pago_al_retirar',
    fulfillmentType: 'pickup',
    customerName: 'María Pérez',
    customerPhone: '04141234567',
    deliveryFeeUsd: 0,
    items: [
      {
        productId: 'p1',
        name: 'Harina PAN',
        category: 'Víveres',
        unit: 'Unid.',
        qty: 2,
        unitPrice: 1.5,
        subtotal: 3,
      },
    ],
    subtotalUsd: 3,
    totalUsd: 3,
    rateSnapshot: 50,
    createdAtTs: 1000,
    dateStr: '13/12/2026',
    timeStr: '10:00',
  };

  const firstCheck = validateOrderQrScan(baseOrder.qrToken, [baseOrder]);
  assert.equal(firstCheck.status, 'valid');

  const deliveredOrder: StorefrontOrder = {
    ...baseOrder,
    qrLocked: true,
    status: 'entregado',
    deliveredAtTs: 2000,
    deliveredBy: 'Cajero 1',
  };

  const duplicateCheck = validateOrderQrScan('PED-104', [deliveredOrder]);
  assert.equal(duplicateCheck.status, 'already_delivered');
});

test('Financial radar classifies Red overdue, Amber 2-3 days, Green on time, and unifies Receivables + Payables', () => {
  const nowMs = new Date(2026, 11, 13, 12, 0, 0).getTime(); // 2026-12-13

  assert.equal(classifyDueDateTrafficLight('2026-12-10', undefined, nowMs).light, 'red');
  assert.equal(classifyDueDateTrafficLight('2026-12-15', undefined, nowMs).light, 'amber');
  assert.equal(classifyDueDateTrafficLight('2026-12-22', undefined, nowMs).light, 'green');

  const fiados: FiadoAccount[] = [
    {
      id: 'f1',
      ownerId: 'u1',
      dateStr: '01/12/2026',
      dueDate: '2026-12-15',
      clientName: 'Juan',
      description: 'Queso 1Kg ($5,00)',
      amountUsd: 3,
      initialAmountUsd: 5,
      paidUsd: 2,
      profitUsd: 1,
    },
  ];
  const payables: SupplierPayable[] = [
    {
      id: 'p1',
      ownerId: 'u1',
      kind: 'fixed_expense',
      supplierName: 'Alquiler Local',
      description: 'Mes diciembre',
      amountUsd: 120,
      paidUsd: 20,
      dueDate: '2026-12-10',
      status: 'partial',
      createdDateStr: '01/12/2026',
    },
  ];

  const radar = buildUnifiedFinancialRadar({ fiados, payables, nowMs });
  assert.equal(radar.red.length, 1);
  assert.equal(radar.amber.length, 1);
  assert.equal(radar.totalReceivablesUsd, 3);
  assert.equal(radar.totalPayablesUsd, 100);
  assert.equal(radar.netBalanceUsd, -97);
});

test('WhatsApp due-date reminder lists products, total, paid, and remaining balance', () => {
  const msg = buildFiadoDueReminderWhatsappText({
    businessName: 'Bodega El Sol',
    fiado: {
      id: 'f1',
      ownerId: 'u1',
      dateStr: '05/12/2026',
      dueDate: '2026-12-15',
      clientName: 'Carlos',
      description: '2 Harina PAN, 1 Aceite',
      amountUsd: 4.5,
      initialAmountUsd: 6.5,
      paidUsd: 2,
      profitUsd: 1.5,
    },
    rate: 50,
    daysLeft: 2,
  });

  assert.match(msg, /2 Harina PAN, 1 Aceite/);
  assert.match(msg, /\$6,50/);
  assert.match(msg, /\$2,00/);
  assert.match(msg, /\$4,50/);
  assert.match(msg, /Vence en 2 día/);
});

test('VIP customer ranking and courier reconciliation compute accurate totals', () => {
  const txs: Transaction[] = [
    {
      id: 't1',
      ownerId: 'u1',
      ts: 5000,
      dateStr: '13/12/2026',
      timeStr: '09:00',
      description: 'Compra',
      amountUsd: 110,
      amountBs: 5500,
      profitUsd: 30,
      rate: 50,
      type: 'income',
      staffName: 'Admin',
      clientName: 'Ana VIP',
      satisfactionRating: 5,
    },
  ];
  const vip = computeVipCustomerRanking({ customers: [], transactions: txs, fiados: [] });
  assert.equal(vip[0].name, 'Ana VIP');
  assert.equal(vip[0].tier, 'oro');
  assert.equal(vip[0].avgRating, 5);

  const orders: StorefrontOrder[] = [
    {
      id: 'o1',
      ownerId: 'u1',
      orderCode: 'PED-101',
      qrToken: 'MN-PED:PED-101:A1',
      qrLocked: false,
      status: 'en_camino',
      paymentStatus: 'pago_al_retirar',
      fulfillmentType: 'delivery',
      customerName: 'Luis',
      customerPhone: '0414',
      deliveryFeeUsd: 2,
      courierId: 'c1',
      courierName: 'Pedro Moto',
      courierPhone: '0412',
      items: [],
      subtotalUsd: 10,
      totalUsd: 12,
      rateSnapshot: 50,
      createdAtTs: 1000,
      dateStr: '13/12/2026',
      timeStr: '11:00',
    },
  ];
  const rec = computeCourierReconciliation(orders, [
    { id: 'c1', name: 'Pedro Moto', phone: '0412', active: true },
  ]);
  assert.equal(rec.length, 1);
  assert.equal(rec[0].totalCashToCollectUsd, 12);
  assert.equal(rec[0].totalDeliveryFeesUsd, 2);
});
