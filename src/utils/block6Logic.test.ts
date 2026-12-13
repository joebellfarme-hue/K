import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarIcsContent,
  buildNightlyExecutiveSummaryText,
  buildPayrollWhatsappText,
  canBypassSupervisorPin,
  computeCapitalSummary,
  computeEmployeePayrollBalances,
  computeEmployeeVoucherLine,
  computePartnerProfitSplit,
  encodePartnersData,
  encodeSecurityCameras,
  getRoleLabel,
  isSafeCameraLaunchUrl,
  parsePartnersData,
  parseSecurityCameras,
  verifySupervisorPin,
} from './block6Logic';
import { CapitalMovement, EmployeeLedgerEntry, StaffMember } from '../types';

const sampleStaff: StaffMember[] = [
  {
    id: 'owner_1',
    ownerId: 'biz_1',
    name: 'Carlos Dueño',
    pin: '9999',
    role: 'admin',
    isOwner: true,
    baseSalaryUsd: 0,
  },
  {
    id: 'mgr_1',
    ownerId: 'biz_1',
    name: 'Elena Encargada',
    pin: '4444',
    role: 'encargado',
    isOwner: false,
    baseSalaryUsd: 240,
    creditLimitUsd: 60,
  },
  {
    id: 'emp_1',
    ownerId: 'biz_1',
    name: 'Luis Cajero',
    pin: '1111',
    role: 'cajero',
    isOwner: false,
    baseSalaryUsd: 160,
    creditLimitUsd: 40,
  },
];

test('3-tier role labels and supervisor PIN authorization work correctly', () => {
  assert.equal(getRoleLabel('admin', true), 'Dueño');
  assert.equal(getRoleLabel('encargado', false), 'Encargado');
  assert.equal(getRoleLabel('cajero', false), 'Empleado');

  assert.equal(canBypassSupervisorPin(sampleStaff[0]), true);
  assert.equal(canBypassSupervisorPin(sampleStaff[1]), true);
  assert.equal(canBypassSupervisorPin(sampleStaff[2]), false);

  // Employee PIN must NOT authorize supervisor actions
  assert.equal(verifySupervisorPin('1111', sampleStaff, '8888'), null);

  // Encargado PIN authorizes
  const mgrAuth = verifySupervisorPin('4444', sampleStaff, '8888');
  assert.ok(mgrAuth);
  assert.equal(mgrAuth.authorizedBy, 'Elena Encargada');
  assert.equal(mgrAuth.role, 'encargado');

  // Master PIN authorizes as Owner
  const masterAuth = verifySupervisorPin('8888', sampleStaff, '8888');
  assert.ok(masterAuth);
  assert.equal(masterAuth.role, 'admin');
});

test('computeEmployeeVoucherLine prices at Cost + 5% and blocks missing cost', () => {
  const valid = computeEmployeeVoucherLine({ costPrice: 2, quantity: 3 });
  assert.equal(valid.ok, true);
  assert.equal(valid.voucherUnitPriceUsd, 2.1);
  assert.equal(valid.subtotalUsd, 6.3);

  const missingCost = computeEmployeeVoucherLine({ costPrice: 0, quantity: 2 });
  assert.equal(missingCost.ok, false);
  assert.ok(missingCost.reason);
});

test('computeEmployeePayrollBalances computes Base + Bonuses - Vouchers - Advances - Paid', () => {
  const ledger: EmployeeLedgerEntry[] = [
    {
      id: 'l1',
      ownerId: 'biz_1',
      staffId: 'emp_1',
      staffName: 'Luis Cajero',
      entryType: 'voucher',
      amountUsd: 15,
      description: 'Vale mercancía',
      dateStr: '12/12/2026',
      timeStr: '10:00',
      ts: 1,
    },
    {
      id: 'l2',
      ownerId: 'biz_1',
      staffId: 'emp_1',
      staffName: 'Luis Cajero',
      entryType: 'advance',
      amountUsd: 10,
      description: 'Adelanto efectivo',
      dateStr: '12/12/2026',
      timeStr: '12:00',
      ts: 2,
    },
    {
      id: 'l3',
      ownerId: 'biz_1',
      staffId: 'emp_1',
      staffName: 'Luis Cajero',
      entryType: 'bonus',
      amountUsd: 20,
      description: 'Bono puntualidad',
      dateStr: '12/12/2026',
      timeStr: '13:00',
      ts: 3,
    },
    {
      id: 'l4',
      ownerId: 'biz_1',
      staffId: 'emp_1',
      staffName: 'Luis Cajero',
      entryType: 'payroll_payment',
      amountUsd: 50,
      description: 'Abono quincena',
      dateStr: '12/12/2026',
      timeStr: '18:00',
      ts: 4,
    },
  ];

  const balances = computeEmployeePayrollBalances(sampleStaff, ledger);
  const empBal = balances.find((b) => b.staff.id === 'emp_1');
  assert.ok(empBal);
  // 160 + 20 - 15 - 10 - 50 = 105
  assert.equal(empBal.netOwedUsd, 105);
  // Credit limit 40 - (15 + 10) = 15
  assert.equal(empBal.remainingCreditUsd, 15);
});

test('computeCapitalSummary and computePartnerProfitSplit track owner capital and expenses', () => {
  const movements: CapitalMovement[] = [
    {
      id: 'c1',
      ownerId: 'biz_1',
      movementType: 'owner_injection',
      amountUsd: 300,
      description: 'Aporte apertura',
      staffName: 'Carlos Dueño',
      dateStr: '12/12/2026',
      timeStr: '08:00',
      ts: 1,
    },
    {
      id: 'c2',
      ownerId: 'biz_1',
      movementType: 'inventory_owner_funded',
      amountUsd: 120,
      description: 'Compra quesos',
      staffName: 'Carlos Dueño',
      dateStr: '12/12/2026',
      timeStr: '09:00',
      ts: 2,
    },
    {
      id: 'c3',
      ownerId: 'biz_1',
      movementType: 'owner_withdrawal',
      amountUsd: 100,
      description: 'Retiro capital',
      staffName: 'Carlos Dueño',
      dateStr: '12/12/2026',
      timeStr: '17:00',
      ts: 3,
    },
    {
      id: 'c4',
      ownerId: 'biz_1',
      movementType: 'generator_fuel',
      amountUsd: 18.5,
      description: 'Gasolina planta eléctrica',
      staffName: 'Elena Encargada',
      dateStr: '12/12/2026',
      timeStr: '19:00',
      ts: 4,
    },
    {
      id: 'c5',
      ownerId: 'biz_1',
      movementType: 'petty_cash',
      amountUsd: 4.5,
      description: 'Bolsas y hielo',
      staffName: 'Luis Cajero',
      dateStr: '12/12/2026',
      timeStr: '19:30',
      ts: 5,
    },
  ];

  const cap = computeCapitalSummary(movements);
  assert.equal(cap.netOwnerCapitalOwedUsd, 320);
  assert.equal(cap.generatorFuelUsd, 18.5);
  assert.equal(cap.pettyCashUsd, 4.5);
  assert.equal(cap.totalSpecialExpensesUsd, 23);

  const split = computePartnerProfitSplit(500, [
    { id: 'p1', name: 'Socio A', sharePercent: 60 },
    { id: 'p2', name: 'Socio B', sharePercent: 40 },
  ]);
  assert.equal(split.totalPercent, 100);
  assert.equal(split.rows[0].profitShareUsd, 300);
  assert.equal(split.rows[1].profitShareUsd, 200);
});

test('security cameras serialization and safe URL checks work', () => {
  const encoded = encodeSecurityCameras([
    { id: 'cam1', name: 'Entrada', platform: 'hik_connect', url: 'https://www.hik-connect.com/' },
  ]);
  const parsed = parseSecurityCameras(encoded);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].platform, 'hik_connect');
  assert.equal(isSafeCameraLaunchUrl('https://www.hik-connect.com/'), true);
  assert.equal(isSafeCameraLaunchUrl('javascript:alert(1)'), false);

  const ptrEncoded = encodePartnersData([{ id: 'p1', name: 'Ana', sharePercent: 50 }]);
  assert.equal(parsePartnersData(ptrEncoded)[0].name, 'Ana');
});

test('buildCalendarIcsContent outputs valid VCALENDAR and WhatsApp helpers include totals', () => {
  const ics = buildCalendarIcsContent({
    title: 'Pagar factura Polar',
    description: 'Monto $120',
    dateStr: '2026-12-20',
    location: 'Bodega Centro',
  });
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VEVENT'));
  assert.ok(ics.includes('SUMMARY:Pagar factura Polar'));
  assert.ok(ics.includes('END:VCALENDAR'));

  const payrollText = buildPayrollWhatsappText({
    businessName: 'Abasto Sol',
    balance: computeEmployeePayrollBalances(sampleStaff, [])[2],
    rate: 60,
  });
  assert.ok(payrollText.includes('Luis Cajero'));
  assert.ok(payrollText.includes('160'));

  const nightly = buildNightlyExecutiveSummaryText({
    business: {
      ownerId: 'biz_1',
      name: 'Abasto Sol',
      rate: 60,
      masterPin: '8888',
    },
    transactions: [],
    staffList: sampleStaff,
    drawerSessions: [],
    capitalMovements: [],
    employeeLedger: [],
    rate: 60,
    lowStockCount: 3,
    fiadosTotalUsd: 45,
  });
  assert.ok(nightly.includes('RESUMEN EJECUTIVO NOCTURNO'));
  assert.ok(nightly.includes('Abasto Sol'));
});
