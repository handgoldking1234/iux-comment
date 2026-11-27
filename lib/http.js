// Vercel 함수 공통 도우미
export async function readJson(req) {
  let b = req.body;
  if (b === undefined) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    b = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') {
    if (!b.trim()) return {};
    try { return JSON.parse(b); } catch { return null; }
  }
  return b && typeof b === 'object' ? b : {};
}

export function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// 위젯은 다른 사이트에서 부르므로 CORS가 필요하다.
export function cors(req, res, { origin } = {}) {
  const o = origin === undefined ? req.headers.origin || '*' : origin;
  res.setHeader('Access-Control-Allow-Origin', o || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '600');
}

export function preflight(req, res) {
  if (req.method !== 'OPTIONS') return false;
  cors(req, res);
  res.statusCode = 204;
  res.end();
  return true;
}

export function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

export function notReady(res) {
  return json(res, 503, { error: '서버 설정이 아직 끝나지 않았습니다. (환경변수 미설정)' });
}
