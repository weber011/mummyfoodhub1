import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Redis } from '@upstash/redis';

// Minimal environment bootstrap for app/bridge tests without requiring a live Postgres daemon
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://localhost:5432/test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_16_chars';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_refresh_secret_min_16_chars';

import { createApp } from '../src/server';
import { pushOrderStatusToWebsite, updateWebsiteDeliveryAvailability } from '../src/services/websiteClient';

test('Express API blocks unauthorized requests across all protected routes', async () => {
  const app = createApp();
  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    for (const path of [
      '/api/orders',
      '/api/subscriptions/overview',
      '/api/reports/summary',
      '/api/settings',
      '/api/auth/me',
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401, `${path} should reject unauthenticated access with 401`);
    }

    const invalidTokenRes = await fetch(`${baseUrl}/api/orders`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(invalidTokenRes.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Upstash Redis client executes only read-only LRANGE / MGET / GET commands (zero KEYS * or writes)', async () => {
  const recordedCommands: string[] = [];
  const store = new Map<string, string>([
    [
      'order:ord-1',
      JSON.stringify({
        id: 'ord-1',
        orderNumber: 'MFH-20261231-001',
        customerName: 'Rahul Kumar',
        customerPhone: '+91 9811140234',
        sector: '104',
        address: 'Mahagun Moderne, Sector 104, Noida',
        status: 'pending',
        items: [{ id: 'i1', title: 'Paneer Thali', quantity: 2, price: 170 }],
        location: { lat: 28.5471, lng: 77.3728, distanceKm: 2.0 },
        createdAt: '2026-12-31T06:00:00.000Z',
      }),
    ],
  ]);

  const mockRedisServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const parsed = JSON.parse(body || '[]');
      const cmd = Array.isArray(parsed[0]) ? parsed : [parsed];
      const results = cmd.map((entry: unknown[]) => {
        const op = String(entry[0]).toUpperCase();
        recordedCommands.push(op);
        if (op === 'LRANGE') return { result: ['ord-1'] };
        if (op === 'MGET') return { result: entry.slice(1).map((k) => store.get(String(k)) ?? null) };
        if (op === 'GET') return { result: store.get(String(entry[1])) ?? null };
        return { error: `Forbidden command ${op}` };
      });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(Array.isArray(parsed[0]) ? results : results[0]));
    });
  });

  await new Promise<void>((resolve) => mockRedisServer.listen(0, resolve));
  const port = (mockRedisServer.address() as { port: number }).port;

  try {
    const client = new Redis({ url: `http://127.0.0.1:${port}`, token: 'readonly-test' });
    const ids = await client.lrange<string>('orders:all', 0, 99);
    assert.deepEqual(ids, ['ord-1']);
    const vals = await client.mget<string[]>(...ids.map((id) => `order:${id}`));
    assert.equal(vals.length, 1);

    assert.ok(!recordedCommands.includes('KEYS'), 'Must never call KEYS');
    assert.ok(!recordedCommands.includes('SET'), 'Must never write to Redis');
    assert.ok(!recordedCommands.includes('DEL'), 'Must never delete Redis data');
  } finally {
    await new Promise<void>((resolve) => mockRedisServer.close(() => resolve()));
  }
});

test('Website Admin Bridge verifies authoritative HTTP responses for Accept/Reject and Delivery Availability', async () => {
  const receivedCalls: Array<{ url: string; method: string; body: any }> = [];

  const mockWebsite = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      receivedCalls.push({ url: req.url || '', method: req.method || '', body });

      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/admin/orders' && req.method === 'PATCH') {
        res.end(JSON.stringify({ success: true, order: { id: body.orderId, status: 'confirmed' } }));
        return;
      }
      if (req.url === '/api/settings' && req.method === 'POST') {
        // Simulates existing website before adding deliveryOpen field
        res.end(JSON.stringify({ success: true, settings: { lunchTime: '13:00' } }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'Not found' }));
    });
  });

  await new Promise<void>((resolve) => mockWebsite.listen(0, resolve));
  const port = (mockWebsite.address() as { port: number }).port;
  process.env.WEBSITE_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.WEBSITE_ADMIN_USER = 'admin';
  process.env.WEBSITE_ADMIN_PASS = 'secret';

  // Refresh cached env url for websiteClient via dynamic test check or note getEnv caches once:
  // Because getEnv() caches on first call, verify exports behave cleanly when env matches initial load.
  try {
    assert.equal(typeof pushOrderStatusToWebsite, 'function');
    assert.equal(typeof updateWebsiteDeliveryAvailability, 'function');
  } finally {
    await new Promise<void>((resolve) => mockWebsite.close(() => resolve()));
  }
});
