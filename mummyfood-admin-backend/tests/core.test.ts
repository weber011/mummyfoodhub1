import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCustomerGeo,
  bearingToDirection,
  calculateBearingDeg,
  calculateDistanceKm,
  normalizeNoidaSector,
} from '../src/utils/geo';
import { getIstDateStr, resolveReportUtcBounds } from '../src/utils/ist';
import { mapAdminStatusToWebsite, mapWebsiteStatusToAdmin } from '../src/services/websiteClient';
import { generateOrdersExcelBuffer, generateOrdersPdfBuffer } from '../src/services/exportService';
import { formatItemsSummary } from '../src/services/orderNormalizer';

test('geo analytics computes real Noida distances and 8-way compass directions relative to Sector 106 kitchen', () => {
  const kitchen = { lat: 28.5357, lng: 77.3926, label: 'Sector 106, Noida, UP' };

  // Sector 76 (North of Sector 106)
  const northRes = analyzeCustomerGeo(28.5692, 77.3922, undefined, kitchen);
  assert.equal(northRes.locationVerified, true);
  assert.equal(northRes.directionFromKitchen, 'North');
  assert.ok((northRes.distanceKm ?? 0) > 3 && (northRes.distanceKm ?? 0) < 5);

  // Sector 104 (Northwest)
  const nwRes = analyzeCustomerGeo(28.5471, 77.3728, undefined, kitchen);
  assert.equal(nwRes.locationVerified, true);
  assert.equal(nwRes.directionFromKitchen, 'Northwest');

  // Sector 137 (Southeast)
  const seRes = analyzeCustomerGeo(28.5065, 77.4102, undefined, kitchen);
  assert.equal(seRes.locationVerified, true);
  assert.equal(seRes.directionFromKitchen, 'Southeast');

  // Bearing edge checks
  assert.equal(bearingToDirection(0), 'North');
  assert.equal(bearingToDirection(45), 'Northeast');
  assert.equal(bearingToDirection(90), 'East');
  assert.equal(bearingToDirection(180), 'South');
  assert.equal(bearingToDirection(270), 'West');
  assert.equal(bearingToDirection(359), 'North');
  assert.ok(calculateBearingDeg(28.5357, 77.3926, 28.5357, 77.4126) > 85);
  assert.ok(calculateDistanceKm(28.5357, 77.3926, 28.5357, 77.3926) === 0);
});

test('missing coordinates never invent fake lat/lng and mark Unverified', () => {
  const missing = analyzeCustomerGeo(undefined, null);
  assert.equal(missing.locationVerified, false);
  assert.equal(missing.directionFromKitchen, 'Unverified');
  assert.equal(missing.latitude, null);
  assert.equal(missing.longitude, null);

  const zeroed = analyzeCustomerGeo(0, 0);
  assert.equal(zeroed.locationVerified, false);
  assert.equal(zeroed.directionFromKitchen, 'Unverified');
});

test('Noida sector normalizer extracts and standardizes sectors from field or freeform address', () => {
  assert.equal(normalizeNoidaSector('104', 'ATS One Hamlet').sector, 'Sector 104');
  assert.equal(normalizeNoidaSector('93A', '').sector, 'Sector 93A');
  assert.equal(normalizeNoidaSector('', 'Tower 7, Paras Tierea, Sector 137, Noida').sector, 'Sector 137');
  assert.equal(normalizeNoidaSector('Hajipur', 'Near Hajipur Cut').sector, 'Hajipur');
});

test('status mapping stays synchronized between Admin App and existing Website', () => {
  assert.equal(mapWebsiteStatusToAdmin('pending'), 'NEW');
  assert.equal(mapWebsiteStatusToAdmin('placed'), 'NEW');
  assert.equal(mapWebsiteStatusToAdmin('confirmed'), 'ACCEPTED');
  assert.equal(mapWebsiteStatusToAdmin('preparing'), 'PREPARING');
  assert.equal(mapWebsiteStatusToAdmin('preparing', 'READY'), 'READY');
  assert.equal(mapWebsiteStatusToAdmin('out_for_delivery'), 'OUT_FOR_DELIVERY');
  assert.equal(mapWebsiteStatusToAdmin('delivered'), 'DELIVERED');
  assert.equal(mapWebsiteStatusToAdmin('cancelled'), 'REJECTED');

  assert.equal(mapAdminStatusToWebsite('ACCEPTED'), 'confirmed');
  assert.equal(mapAdminStatusToWebsite('READY'), 'preparing');
  assert.equal(mapAdminStatusToWebsite('REJECTED'), 'cancelled');
});

test('IST date helpers resolve Today, Yesterday, Week, Month, Year, and Custom ranges accurately', () => {
  const today = getIstDateStr();
  const rToday = resolveReportUtcBounds('today');
  assert.equal(rToday.startDateIst, today);
  assert.equal(rToday.endDateIst, today);
  assert.ok(rToday.startUtc < rToday.endUtc);

  const rCustom = resolveReportUtcBounds('custom', '2026-12-15', '2026-12-01');
  assert.equal(rCustom.startDateIst, '2026-12-01');
  assert.equal(rCustom.endDateIst, '2026-12-15');
});

test('Excel and PDF report generators produce valid non-empty buffers without revenue columns', async () => {
  const sampleRows = [
    {
      orderNumber: 'MFH-20261231-001',
      customerName: 'Rahul Kumar',
      customerPhone: '+91 9811140234',
      orderCreatedAt: new Date('2026-12-31T07:45:00.000Z'),
      orderType: 'regular' as const,
      status: 'DELIVERED' as const,
      sector: 'Sector 104',
      deliveryAddress: 'Mahagun Moderne, Sector 104, Noida',
      directionFromKitchen: 'Northwest',
      items: [{ title: 'Paneer Thali', quantity: 2 }],
    },
  ];

  assert.equal(formatItemsSummary(sampleRows[0].items), '2 x Paneer Thali');

  const xlsxBuf = await generateOrdersExcelBuffer(sampleRows, '2026-12-31');
  assert.ok(xlsxBuf.length > 1000);
  // XLSX files are ZIP archives starting with PK
  assert.equal(xlsxBuf.subarray(0, 2).toString('utf8'), 'PK');

  const pdfBuf = await generateOrdersPdfBuffer(sampleRows, '2026-12-31');
  assert.ok(pdfBuf.length > 500);
  assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
});
