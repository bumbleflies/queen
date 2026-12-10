import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../../app';
import { createLimiter } from '../rateLimit';

describe('createLimiter', () => {
  it('answers 429 once the budget in the window is spent', async () => {
    const app = express();
    app.use(createLimiter({ windowMs: 60_000, limit: 2 }));
    app.get('/ping', (_req, res) => {
      res.json({ ok: true });
    });

    const first = await request(app).get('/ping');
    const second = await request(app).get('/ping');
    const third = await request(app).get('/ping');

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(third.status).toBe(429);
    expect(third.headers['ratelimit-policy']).toContain('2');
  });
});

describe('rate-limited routes', () => {
  const app = createApp();

  it('guards the auth router', async () => {
    const res = await request(app).get('/auth/me');
    expect(res.status).toBe(401);
    expect(res.headers['ratelimit']).toBeDefined();
  });

  it('guards the invoice export before authentication', async () => {
    const res = await request(app).get('/api/export/invoices.csv');
    expect(res.status).toBe(401);
    expect(res.headers['ratelimit']).toBeDefined();
  });
});
