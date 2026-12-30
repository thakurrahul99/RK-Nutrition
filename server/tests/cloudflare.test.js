import assert from 'assert';
import http from 'http';
import {
  isAllowedCorsOrigin,
  isAllowedCloudflareOrigin,
  resolveClientBaseOrigin
} from '../utils/origins.js';
import { onRequest as proxyApiRequest } from '../../client/functions/api/[[path]].js';

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  ✔ [PASS] ${name}`);
  };

  console.log('\n==============================================================');
  console.log('  RK NUTRITION — CLOUDFLARE DEPLOYMENT & CORS TEST SUITE');
  console.log('==============================================================\n');

  await check('Cloudflare Pages production & branch preview HTTPS origins are allowed', () => {
    assert.strictEqual(isAllowedCloudflareOrigin('https://rk-nutrition.pages.dev'), true);
    assert.strictEqual(isAllowedCloudflareOrigin('https://main.rk-nutrition.pages.dev'), true);
    assert.strictEqual(isAllowedCloudflareOrigin('https://feature-cf-123.rk-nutrition.pages.dev'), true);
    assert.strictEqual(isAllowedCorsOrigin('https://rk-nutrition.pages.dev'), true);
    assert.strictEqual(isAllowedCorsOrigin('https://rknutritions.com'), true);
    assert.strictEqual(isAllowedCorsOrigin('https://www.rknutritions.com'), true);
  });

  await check('Untrusted or spoofed third-party *.pages.dev origins are rejected', () => {
    assert.strictEqual(isAllowedCloudflareOrigin('http://rk-nutrition.pages.dev'), false);
    assert.strictEqual(isAllowedCloudflareOrigin('https://evil-app.pages.dev'), false);
    assert.strictEqual(isAllowedCloudflareOrigin('https://rk-nutrition.pages.dev.evil.com'), false);
    assert.strictEqual(isAllowedCloudflareOrigin('https://a.b.rk-nutrition.pages.dev'), false);
    assert.strictEqual(isAllowedCorsOrigin('https://evil-app.pages.dev'), false);
  });

  await check('resolveClientBaseOrigin uses verified Cloudflare origin or canonical fallback', () => {
    assert.strictEqual(
      resolveClientBaseOrigin({ headers: { origin: 'https://rk-nutrition.pages.dev/' } }),
      'https://rk-nutrition.pages.dev'
    );
    assert.strictEqual(
      resolveClientBaseOrigin({ headers: { origin: 'https://attacker.pages.dev' } }),
      'https://www.rknutritions.com'
    );
  });

  await check('CLIENT_ORIGIN normalizes custom domain with path/whitespace and apex/www sibling safely', () => {
    const prevOrigin = process.env.CLIENT_ORIGIN;
    process.env.CLIENT_ORIGIN = 'https://rk-store.in/admin , myshop.example/';
    try {
      assert.strictEqual(isAllowedCorsOrigin('https://rk-store.in'), true);
      assert.strictEqual(isAllowedCorsOrigin('https://www.rk-store.in'), true);
      assert.strictEqual(isAllowedCorsOrigin('https://myshop.example'), true);
      assert.strictEqual(isAllowedCorsOrigin('https://www.myshop.example'), true);
      assert.strictEqual(isAllowedCorsOrigin('https://evil.pages.dev'), false);
    } finally {
      if (prevOrigin === undefined) delete process.env.CLIENT_ORIGIN;
      else process.env.CLIENT_ORIGIN = prevOrigin;
    }
  });

  await check('Cloudflare Pages Function forwards API method/headers while stripping cf-* & cdn-loop', async () => {
    const mockServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          method: req.method,
          url: req.url,
          auth: req.headers.authorization || '',
          idemp: req.headers['idempotency-key'] || '',
          forwardedHost: req.headers['x-forwarded-host'] || '',
          hasCfHeader: Object.keys(req.headers).some((h) => h.startsWith('cf-') || h === 'cdn-loop'),
          body: body ? JSON.parse(body) : null
        }));
      });
    });

    await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const { port } = mockServer.address();

    try {
      const request = new Request('https://custom.example.com/api/orders?limit=5', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer test-jwt-token',
          'Idempotency-Key': 'rk_cf_123',
          'cf-connecting-ip': '203.0.113.10',
          'cf-ray': 'abc123-DEL',
          'cdn-loop': 'cloudflare'
        },
        body: JSON.stringify({ paymentMethod: 'COD' })
      });

      const response = await proxyApiRequest({
        request,
        env: { BACKEND_URL: `http://127.0.0.1:${port}` }
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.headers.get('Cache-Control'), 'no-store');
      const payload = await response.json();
      assert.strictEqual(payload.method, 'POST');
      assert.strictEqual(payload.url, '/api/orders?limit=5');
      assert.strictEqual(payload.auth, 'Bearer test-jwt-token');
      assert.strictEqual(payload.idemp, 'rk_cf_123');
      assert.strictEqual(payload.forwardedHost, 'custom.example.com');
      assert.strictEqual(payload.hasCfHeader, false);
      assert.deepStrictEqual(payload.body, { paymentMethod: 'COD' });
    } finally {
      await new Promise((resolve) => mockServer.close(resolve));
    }
  });

  await check('Cloudflare Pages Function normalizes plain-text Render 429 hibernate response to JSON', async () => {
    const mockServer = http.createServer((req, res) => {
      res.writeHead(429, {
        'Content-Type': 'text/plain; charset=utf-8',
        'x-render-routing': 'hibernate-rate-limited'
      });
      res.end('Too Many Requests');
    });

    await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const { port } = mockServer.address();

    try {
      const request = new Request('https://custom.example.com/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'storeowner@rknutrition.com', password: 'x' })
      });

      const response = await proxyApiRequest({
        request,
        env: { BACKEND_URL: `http://127.0.0.1:${port}` }
      });

      assert.strictEqual(response.status, 429);
      const payload = await response.json();
      assert.strictEqual(payload.success, false);
      assert.strictEqual(payload.code, 'UPSTREAM_HIBERNATING');
    } finally {
      await new Promise((resolve) => mockServer.close(resolve));
    }
  });

  await check('Cloudflare Pages Function returns clean 502 JSON when backend is unreachable', async () => {
    const request = new Request('https://rk-nutrition.pages.dev/api/health', { method: 'GET' });
    const response = await proxyApiRequest({
      request,
      env: { BACKEND_URL: 'http://127.0.0.1:1' }
    });

    assert.strictEqual(response.status, 502);
    assert.strictEqual(response.headers.get('Cache-Control'), 'no-store');
    const payload = await response.json();
    assert.strictEqual(payload.success, false);
    assert.strictEqual(payload.code, 'BAD_GATEWAY');
  });

  console.log('\n--------------------------------------------------------------');
  console.log(`CLOUDFLARE TEST RESULTS: ${passed} TOTAL | ${passed} PASSED | 0 FAILED`);
  console.log('--------------------------------------------------------------\n');
}

runTests().catch((err) => {
  console.error('Fatal Cloudflare test error:', err);
  process.exit(1);
});
