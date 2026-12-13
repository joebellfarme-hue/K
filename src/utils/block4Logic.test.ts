import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFifoLot,
  computeReturnablesSummary,
  deductFifoLots,
  findDeadStockItems,
  getDaysUntilIsoDate,
  sortLotsFifo,
} from './block4Logic';
import { InventoryItem, ReturnableLoan, Transaction } from '../types';

test('FIFO lots sort oldest expiration first and deduct oldest batch first', () => {
  const { nextLots: lotsAfterAdd1 } = addFifoLot([], {
    id: 'l2',
    qty: 10,
    expirationDate: '2026-12-25',
    addedDateStr: '10/12/2026',
  });
  const { nextLots: lotsAfterAdd2, earliestExpirationDate } = addFifoLot(lotsAfterAdd1, {
    id: 'l1',
    qty: 5,
    expirationDate: '2026-12-15',
    addedDateStr: '11/12/2026',
  });

  assert.equal(earliestExpirationDate, '2026-12-15');
  assert.equal(sortLotsFifo(lotsAfterAdd2)[0].id, 'l1');

  // Deduct 7 units -> consumes all 5 of l1 and 2 of l2
  const { nextLots, earliestExpirationDate: nextExp, consumedFromLots } = deductFifoLots(
    lotsAfterAdd2,
    7
  );
  assert.equal(consumedFromLots, 7);
  assert.equal(nextLots.length, 1);
  assert.equal(nextLots[0].id, 'l2');
  assert.equal(nextLots[0].qty, 8);
  assert.equal(nextExp, '2026-12-25');
});

test('Dead stock radar flags items with 0 sales in 30+ days and skips newly added items', () => {
  const nowMs = new Date('2026-12-13T12:00:00Z').getTime();
  const fortyDaysAgo = nowMs - 40 * 86400000;
  const fiveDaysAgo = nowMs - 5 * 86400000;

  const inventory: InventoryItem[] = [
    {
      id: 'p_dead',
      ownerId: 'u1',
      category: 'Víveres',
      name: 'Sardina en Lata',
      quantity: 12,
      unit: 'Unid.',
      salePrice: 2,
      costPrice: 1.2,
      createdAtTs: fortyDaysAgo,
      lastSoldTs: fortyDaysAgo,
    },
    {
      id: 'p_fresh',
      ownerId: 'u1',
      category: 'Víveres',
      name: 'Harina PAN',
      quantity: 20,
      unit: 'Unid.',
      salePrice: 1.5,
      costPrice: 1.1,
      createdAtTs: fortyDaysAgo,
      lastSoldTs: fiveDaysAgo,
    },
    {
      id: 'p_new',
      ownerId: 'u1',
      category: 'Confitería',
      name: 'Chocolate Nuevo',
      quantity: 10,
      unit: 'Unid.',
      salePrice: 1,
      costPrice: 0.6,
      createdAtTs: fiveDaysAgo,
    },
  ];

  const txs: Transaction[] = [
    {
      id: 'tx1',
      ownerId: 'u1',
      ts: fiveDaysAgo,
      dateStr: '08/12/2026',
      timeStr: '10:00',
      description: 'Harina PAN (2 Unid. x $1,50)',
      amountUsd: 3,
      amountBs: 150,
      profitUsd: 0.8,
      rate: 50,
      type: 'income',
      staffName: 'Admin',
      clientName: '',
    },
  ];

  const dead = findDeadStockItems(inventory, txs, nowMs, 30);
  assert.equal(dead.length, 1);
  assert.equal(dead[0].item.id, 'p_dead');
  assert.equal(dead[0].daysWithoutSale, 40);
  assert.equal(dead[0].lockedCapitalUsd, 14.4);
});

test('Returnables summary aggregates client and supplier pending units', () => {
  const loans: ReturnableLoan[] = [
    {
      id: 'r1',
      ownerId: 'u1',
      partyType: 'client',
      partyName: 'Carlos',
      itemType: 'Envase Vidrio',
      qtyLoaned: 12,
      qtyReturned: 4,
      depositUsd: 5,
      dateStr: '10/12/2026',
      status: 'pending',
      ts: 1000,
    },
    {
      id: 'r2',
      ownerId: 'u1',
      partyType: 'supplier',
      partyName: 'Polar',
      itemType: 'Cesta Plástica',
      qtyLoaned: 3,
      qtyReturned: 3,
      dateStr: '09/12/2026',
      status: 'returned',
      ts: 900,
    },
  ];

  const sum = computeReturnablesSummary(loans);
  assert.equal(sum.pendingClientUnits, 8);
  assert.equal(sum.pendingSupplierUnits, 0);
  assert.equal(sum.pendingRecordsCount, 1);
  assert.equal(sum.totalDepositsUsd, 5);
});

test('getDaysUntilIsoDate calculates exact day offsets', () => {
  const nowMs = new Date(2026, 11, 13, 14, 0, 0).getTime();
  assert.equal(getDaysUntilIsoDate('2026-12-13', nowMs), 0);
  assert.equal(getDaysUntilIsoDate('2026-12-15', nowMs), 2);
  assert.equal(getDaysUntilIsoDate('2026-12-10', nowMs), -3);
});
