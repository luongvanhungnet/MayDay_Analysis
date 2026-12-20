import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DIST_DIR = path.join(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function maskPhone(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  return `••••${digits.slice(-4)}`;
}

function sendJson(res, payload, status = 200) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function createFixtureStore() {
  const initialPatients = () => [
    {
      patient_id: 9001,
      is_real_db_id: false,
      full_name: 'Nguyễn Mẫu An',
      phone: '0900000123',
      gender: 'female',
      year_of_birth: 1994,
      note: 'Bệnh nhân chính ca HS-01 (fixture ánh xạ sang ID thật khi chạy DB test)',
    },
    {
      patient_id: 9002,
      is_real_db_id: false,
      full_name: 'Nguyễn Mẫu An',
      phone: '0900000456',
      gender: 'male',
      year_of_birth: 1994,
      note: 'Bệnh nhân trùng tên kiểm thử phân biệt số điện thoại che',
    },
    {
      patient_id: 9003,
      is_real_db_id: false,
      full_name: 'Trần Mẫu Bình',
      phone: '0900000789',
      gender: 'male',
      year_of_birth: 1988,
      note: 'Bệnh nhân mẫu phụ',
    },
  ];

  const store = {
    patients: initialPatients(),
    nextFixturePatientId: 9100,
    prescriptions: new Map(), // String(recordId) -> { prescription_id, medical_record_id, doctor_name, note, items, created_at }
    reset() {
      this.patients = initialPatients();
      this.nextFixturePatientId = 9100;
      this.prescriptions.clear();
    },
  };
  return store;
}

async function fetchUpstreamJson(apiUrl, apiPath, authHeader) {
  const target = new URL(apiPath, apiUrl);
  const headers = { accept: 'application/json' };
  if (authHeader) headers.authorization = authHeader;
  try {
    const res = await fetch(target, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    try {
      return { ok: true, status: res.status, json: JSON.parse(text) };
    } catch {
      return { ok: false, status: res.status, json: null };
    }
  } catch {
    return { ok: false, status: 502, json: null };
  }
}

function parsePinnedApiOrigin(apiUrl) {
  const parsed = new URL(apiUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('API_URL must use http or https protocol');
  }
  return parsed;
}

function safeEqualKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function proxyToApi(req, res, pinnedOrigin, safePathname, safeSearch) {
  // Strictly pin to configured API origin using parsed pathname + search only.
  // Reject any authority override, double-slash injection, or path traversal.
  if (
    !safePathname.startsWith('/api') ||
    safePathname.startsWith('//') ||
    safePathname.includes('//') ||
    safePathname.includes('\\') ||
    safePathname.includes('..')
  ) {
    return sendJson(res, { code: '1004', message: 'Invalid API path', data: {} }, 400);
  }
  const upstreamUrl = new URL(safePathname + safeSearch, pinnedOrigin.origin);
  if (upstreamUrl.origin !== pinnedOrigin.origin) {
    return sendJson(res, { code: '1009', message: 'Upstream origin mismatch rejected', data: {} }, 403);
  }
  const client = upstreamUrl.protocol === 'https:' ? https : http;

  const browserAuth = new Set(['/api/auth/browser-session', '/api/auth/login', '/api/auth/refresh-token', '/api/auth/logout']).has(safePathname)
    && req.headers['x-mayday-web-session'] === '1';
  const forwardHeaders = {};
  // Strict allowlist: never forward internal test headers (x-mayday-test-key) or cookies by default
  for (const key of ['authorization', 'content-type', 'content-length', 'accept', 'idempotency-key']) {
    if (req.headers[key] !== undefined) {
      forwardHeaders[key] = req.headers[key];
    }
  }
  if (browserAuth) {
    forwardHeaders['x-mayday-web-session'] = '1';
    if (req.headers['sec-fetch-site']) forwardHeaders['sec-fetch-site'] = req.headers['sec-fetch-site'];
    const cookies = (req.headers.cookie || '').split(';').map(v => v.trim()).filter(v => v.startsWith('mayday_web_refresh='));
    if (cookies.length === 1 && /^mayday_web_refresh=[a-f0-9]{64}$/.test(cookies[0])) forwardHeaders.cookie = cookies[0];
  }
  forwardHeaders.host = pinnedOrigin.host;

  const proxyReq = client.request(
    {
      protocol: pinnedOrigin.protocol,
      hostname: pinnedOrigin.hostname,
      port: pinnedOrigin.port || (pinnedOrigin.protocol === 'https:' ? 443 : 80),
      path: upstreamUrl.pathname + upstreamUrl.search,
      method: req.method,
      headers: forwardHeaders,
    },
    (proxyRes) => {
      const respHeaders = {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Frame-Options': 'DENY',
      };
      if (proxyRes.headers['content-type']) {
        respHeaders['Content-Type'] = proxyRes.headers['content-type'];
      }
      if (proxyRes.headers['content-length']) {
        respHeaders['Content-Length'] = proxyRes.headers['content-length'];
      }
      const sessionCookies = browserAuth
        ? (proxyRes.headers['set-cookie'] || []).filter(v => /^mayday_web_refresh=/.test(v))
        : [];
      if (sessionCookies.length) respHeaders['Set-Cookie'] = sessionCookies;
      res.writeHead(proxyRes.statusCode || 200, respHeaders);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      sendJson(res, {
        code: '9999',
        message: 'Không thể kết nối máy chủ API (kiểm tra API_URL và dịch vụ backend)',
        data: {},
      }, 502);
    }
  });

  req.pipe(proxyReq);
}

export function createWebServer(options = {}) {
  const apiUrl = options.apiUrl || process.env.API_URL || 'http://127.0.0.1:3000';
  const pinnedOrigin = parsePinnedApiOrigin(apiUrl);
  const isProd = process.env.NODE_ENV === 'production';
  // Production ALWAYS disables fixture mode even if WEB_FIXTURE_MODE=1 is misconfigured.
  // Outside production, fixture mode is strictly opt-in via options.fixtureMode or WEB_FIXTURE_MODE=1.
  const fixtureMode = isProd
    ? false
    : options.fixtureMode !== undefined
      ? Boolean(options.fixtureMode)
      : process.env.WEB_FIXTURE_MODE === '1';
  const fixtureAdminKey =
    options.fixtureAdminKey || process.env.WEB_FIXTURE_ADMIN_KEY || randomBytes(24).toString('hex');
  const staticRoot = path.resolve(
    options.staticRoot ||
    (process.env.WEB_SERVE_DIST === '1' && fs.existsSync(path.join(DIST_DIR, 'index.html')) ? DIST_DIR : PUBLIC_DIR),
  );
  const fixtures = createFixtureStore();

  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    // Reject absolute-form proxy requests or protocol-relative paths
    if (!rawUrl.startsWith('/') || rawUrl.startsWith('//') || rawUrl.includes('\\')) {
      return sendJson(res, { code: '1004', message: 'Invalid request path', data: {} }, 400);
    }
    let reqUrl;
    try {
      reqUrl = new URL(rawUrl, 'http://127.0.0.1');
    } catch {
      return sendJson(res, { code: '1004', message: 'Invalid request URL', data: {} }, 400);
    }
    const pathname = reqUrl.pathname;

    // 1. Isolated Fixture Bridge (strictly under /api/web-fixtures/*; always disabled in production)
    if (pathname.startsWith('/api/web-fixtures/')) {
      if (!fixtureMode) {
        if (pathname === '/api/web-fixtures/config' && req.method === 'GET') {
          return sendJson(res, {
            code: '1000',
            message: 'OK',
            data: {
              fixtureMode: false,
              patientSearchFixture: false,
              prescriptionReadbackFixture: false,
            },
          });
        }
        return sendJson(res, { code: '9992', message: 'Fixture endpoints are disabled', data: {} }, 404);
      }

      if (pathname === '/api/web-fixtures/config' && req.method === 'GET') {
        return sendJson(res, {
          code: '1000',
          message: 'OK',
          data: {
            fixtureMode: true,
            patientSearchFixture: true,
            prescriptionReadbackFixture: true,
          },
        });
      }

      // Admin/test-runner-only fixture mutation endpoints require X-Web-Fixture-Admin-Key
      if (pathname === '/api/web-fixtures/reset' && req.method === 'POST') {
        if (!safeEqualKey(req.headers['x-web-fixture-admin-key'], fixtureAdminKey)) {
          return sendJson(res, { code: '1009', message: 'Not access', data: {} }, 403);
        }
        fixtures.reset();
        return sendJson(res, { code: '1000', message: 'OK', data: { reset: true } });
      }

      if (pathname === '/api/web-fixtures/sync-patients' && req.method === 'POST') {
        if (!safeEqualKey(req.headers['x-web-fixture-admin-key'], fixtureAdminKey)) {
          return sendJson(res, { code: '1009', message: 'Not access', data: {} }, 403);
        }
        try {
          const body = await readJsonBody(req);
          if (Array.isArray(body.patients)) {
            for (const p of body.patients) {
              if (!p?.phone || !p?.patient_id) continue;
              const existing = fixtures.patients.find((x) => x.phone === p.phone);
              if (existing) {
                existing.patient_id = Number(p.patient_id);
                existing.is_real_db_id = true;
                if (p.full_name) existing.full_name = p.full_name;
                if (p.gender) existing.gender = p.gender;
                if (p.year_of_birth) existing.year_of_birth = Number(p.year_of_birth);
              } else {
                fixtures.patients.push({
                  patient_id: Number(p.patient_id),
                  is_real_db_id: true,
                  full_name: p.full_name || 'Bệnh nhân mẫu',
                  phone: p.phone,
                  gender: p.gender || 'female',
                  year_of_birth: Number(p.year_of_birth) || 1994,
                  note: 'Ánh xạ từ DB test cục bộ',
                });
              }
            }
          }
          return sendJson(res, { code: '1000', message: 'OK', data: { count: fixtures.patients.length } });
        } catch {
          return sendJson(res, { code: '1003', message: 'Parameter type is invalid', data: {} });
        }
      }

      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return sendJson(res, { code: '9998', message: 'Token is invalid', data: {} });
      }

      // Doctor Patient Search Fixture (POST body so sensitive keyword never enters URL)
      if (pathname === '/api/web-fixtures/doctor/patients/search' && req.method === 'POST') {
        const profile = await fetchUpstreamJson(apiUrl, '/api/profile', authHeader);
        if (!profile.ok || String(profile.json?.code) !== '1000') {
          return sendJson(res, profile.json || { code: '9998', message: 'Token is invalid', data: {} });
        }
        if (Number(profile.json.data?.role_id) !== 2) {
          return sendJson(res, { code: '1009', message: 'Not access', data: {} });
        }

        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, { code: '1003', message: 'Parameter type is invalid', data: {} });
        }

        const sort = body.sort??'newest';
        if (sort !== undefined && !['name_asc','name_desc','newest','oldest'].includes(sort)) {
          return sendJson(res, {code:'1004',message:'Sắp xếp không hợp lệ',data:{}});
        }
        const normalize = v => String(v??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLowerCase().trim();
        const raw = String(body.keyword??'').trim();
        const keyword = normalize(raw);
        const terms = keyword.split(/\s+/).filter(Boolean);
        const digits = /^[0-9 +().-]+$/.test(raw) ? raw.replace(/[^0-9]/g,'') : '';
        const gender = body.gender && body.gender !== 'all' ? String(body.gender) : null;
        const minYear = body.min_year != null && body.min_year !== '' ? Number(body.min_year) : null;
        const maxYear = body.max_year != null && body.max_year !== '' ? Number(body.max_year) : null;
        const page = Math.max(1, Number(body.page) || 1);
        const limit = Math.min(50, Math.max(1, Number(body.limit) || 10));

        if (minYear != null && maxYear != null && minYear > maxYear) {
          return sendJson(res, { code: '1004', message: 'Năm sinh bắt đầu không được lớn hơn năm sinh kết thúc', data: {} });
        }

        const filtered = fixtures.patients.filter((p) => {
          if (keyword) {
            const matchName = terms.every(term=>normalize(p.full_name).includes(term) || normalize(p.his_id).includes(term));
            const matchPhone = digits && p.phone.includes(digits);
            const matchId = String(p.patient_id)===keyword.replace(/^(bn[- #]*|#)/,'').replace(/^0+/,'');
            if (!matchName && !matchPhone && !matchId) return false;
          }
          if (gender && p.gender !== gender) return false;
          if (minYear != null && maxYear == null && p.year_of_birth !== minYear) return false;
          if (minYear != null && maxYear != null && (p.year_of_birth < minYear || p.year_of_birth > maxYear)) return false;
          return true;
        });

        // Synthetic patients don't carry registration timestamps; IDs follow creation order.
        const byId = (a,b) => Number(a.patient_id)-Number(b.patient_id);
        const byName = (a,b) => a.full_name.localeCompare(b.full_name,'vi') || byId(a,b);
        filtered.sort(sort==='newest' ? (a,b)=>byId(b,a) : sort==='oldest' ? byId
          : sort==='name_desc' ? (a,b)=>byName(b,a) : byName);
        const total = filtered.length;
        const start = (page - 1) * limit;
        const items = filtered.slice(start, start + limit).map((p) => ({
          patient_id: p.patient_id,
          is_real_db_id: p.is_real_db_id,
          full_name: p.full_name,
          gender: p.gender,
          year_of_birth: p.year_of_birth,
          phone_masked: maskPhone(p.phone),
          source: 'fixture',
        }));

        return sendJson(res, {
          code: '1000',
          message: 'OK',
          data: {
            items,
            total,
            page,
            limit,
            total_pages: Math.max(1, Math.ceil(total / limit)),
            sort_applied:sort,
            source: 'fixture',
          },
        });
      }

      // Doctor Create Patient Fixture
      if (pathname === '/api/web-fixtures/doctor/patients' && req.method === 'POST') {
        const profile = await fetchUpstreamJson(apiUrl, '/api/profile', authHeader);
        if (!profile.ok || String(profile.json?.code) !== '1000') {
          return sendJson(res, profile.json || { code: '9998', message: 'Token is invalid', data: {} });
        }
        if (Number(profile.json.data?.role_id) !== 2) {
          return sendJson(res, { code: '1009', message: 'Not access', data: {} });
        }

        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, { code: '1003', message: 'Parameter type is invalid', data: {} });
        }

        const fullName = String(body.full_name || '').trim();
        const phone = String(body.phone || '').trim();
        const gender = ['male', 'female', 'other'].includes(body.gender) ? body.gender : 'female';
        const yearOfBirth = Number(body.year_of_birth) || 1994;

        if (!fullName || !phone) {
          return sendJson(res, { code: '1002', message: 'Thiếu họ tên hoặc số điện thoại', data: {} });
        }
        if (!/^0[35789]\d{8}$/.test(phone)) {
          return sendJson(res, { code: '1004', message: 'Số điện thoại không đúng định dạng 10 chữ số', data: {} });
        }
        if (fixtures.patients.some((p) => p.phone === phone)) {
          return sendJson(res, {
            code: '9996',
            message: 'Số điện thoại đã tồn tại trong danh sách bệnh nhân mẫu (9996)',
            data: {},
          });
        }

        const created = {
          patient_id: fixtures.nextFixturePatientId++,
          is_real_db_id: false,
          full_name: fullName,
          phone,
          gender,
          year_of_birth: yearOfBirth,
          note: 'Tạo qua fixture mô phỏng POST /api/doctor/patients',
        };
        fixtures.patients.unshift(created);
        return sendJson(res, {
          code: '1000',
          message: 'OK',
          data: {
            patient_id: created.patient_id,
            is_real_db_id: false,
            full_name: created.full_name,
            gender: created.gender,
            year_of_birth: created.year_of_birth,
            phone_masked: maskPhone(created.phone),
            source: 'fixture',
          },
        });
      }

      // Prescription Readback Fixture (ONLY caches payload confirmed by real POST /api/prescriptions)
      if (pathname === '/api/web-fixtures/prescriptions/record' && req.method === 'POST') {
        const profile = await fetchUpstreamJson(apiUrl, '/api/profile', authHeader);
        if (!profile.ok || String(profile.json?.code) !== '1000') {
          return sendJson(res, profile.json || { code: '9998', message: 'Token is invalid', data: {} });
        }
        if (Number(profile.json.data?.role_id) !== 2) {
          return sendJson(res, { code: '1009', message: 'Not access', data: {} });
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, { code: '1003', message: 'Parameter type is invalid', data: {} });
        }
        const recId = String(body.medical_record_id || '');
        if (!/^\d+$/.test(recId) || !body.prescription_id || !Array.isArray(body.items)) {
          return sendJson(res, { code: '1002', message: 'Parameter is not enough', data: {} });
        }
        // Verify doctor really has access to this medical record on the real backend
        const recCheck = await fetchUpstreamJson(apiUrl, `/api/medical_records/${recId}`, authHeader);
        if (!recCheck.ok || String(recCheck.json?.code) !== '1000') {
          return sendJson(res, recCheck.json || { code: '1009', message: 'Not access', data: {} });
        }
        const entry = {
          prescription_id: body.prescription_id,
          medical_record_id: Number(recId),
          doctor_name: profile.json.data.full_name || 'Bác sĩ',
          note: body.note || '',
          items: body.items,
          created_at: new Date().toISOString(),
          source: 'fixture_readback',
        };
        fixtures.prescriptions.set(recId, entry);
        return sendJson(res, { code: '1000', message: 'OK', data: entry });
      }

      const rxMatch = pathname.match(/^\/api\/web-fixtures\/prescriptions\/(\d+)$/);
      if (rxMatch && req.method === 'GET') {
        const recId = rxMatch[1];
        // Gate readback behind real backend record access check so cross-patient access is denied
        const recCheck = await fetchUpstreamJson(apiUrl, `/api/medical_records/${recId}`, authHeader);
        if (!recCheck.ok || String(recCheck.json?.code) !== '1000') {
          return sendJson(res, recCheck.json || { code: '1009', message: 'Not access', data: {} });
        }
        const entry = fixtures.prescriptions.get(recId) || null;
        return sendJson(res, { code: '1000', message: 'OK', data: entry });
      }

      return sendJson(res, { code: '9992', message: 'Fixture route not found', data: {} });
    }

    // 2. Same-origin reverse proxy to real NestJS API (/api/*)
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return proxyToApi(req, res, pinnedOrigin, pathname, reqUrl.search);
    }

    // 3. Static assets & SPA History API fallback
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let safeRel = pathname === '/' ? '/index.html' : pathname;
    try {
      safeRel = decodeURIComponent(safeRel);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const candidate = path.resolve(staticRoot, '.' + safeRel);
    const insideRoot = candidate === staticRoot || candidate.startsWith(staticRoot + path.sep);
    let fileToServe = path.join(staticRoot, 'index.html');

    if (insideRoot && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      fileToServe = candidate;
    } else if (path.extname(safeRel)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(fileToServe).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Cache-Control': ext === '.html' ? 'no-store'
        : /^\/mayday-assets\/[0-9a-f]{20}\//.test(safeRel) ? 'public, max-age=31536000, immutable' : 'no-cache',
    };

    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(fileToServe).pipe(res);
  });

  server.fixtureStore = fixtures;
  server.fixtureAdminKey = fixtureAdminKey;
  server.fixtureMode = fixtureMode;
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const host = process.env.WEB_HOST || process.env.HOST || '127.0.0.1';
  const port = Number(process.env.WEB_PORT || process.env.PORT || 4173);
  const apiUrl = process.env.API_URL || 'http://127.0.0.1:3000';
  const server = createWebServer({ apiUrl });
  server.listen(port, host, () => {
    console.log(`DrMayDay Web running at http://${host}:${port} (API proxy -> ${apiUrl})`);
  });
}
