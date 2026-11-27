import { readJson, json, cors, preflight, bearer, notReady } from '../lib/http.js';
import { dbConfigured } from '../lib/db.js';
import { aiConfigured } from '../lib/anthropic.js';
import { generateForPost } from '../lib/service.js';

// POST /api/generate  { site, post_id, title, body?, category? }
// 서버에서 부를 때는 Authorization: Bearer <비밀 키> 를 쓰고 site는 생략한다.
export default async function handler(req, res) {
  if (preflight(req, res)) return;
  cors(req, res);
  if (req.method !== 'POST') return json(res, 405, { error: 'POST만 지원합니다.' });
  if (!dbConfigured() || !aiConfigured()) return notReady(res);
  const input = await readJson(req);
  if (!input) return json(res, 400, { error: 'JSON 형식이 아닙니다.' });
  try {
    const out = await generateForPost(input, { origin: req.headers.origin, secretKey: bearer(req) });
    return json(res, out.status, out.body);
  } catch (e) {
    console.error('generate', e.message, e.detail || '');
    return json(res, 500, { error: '처리 중 오류가 났습니다.' });
  }
}
