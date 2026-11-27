import { readJson, json, cors, preflight, notReady } from '../lib/http.js';
import { dbConfigured } from '../lib/db.js';
import { reportComment } from '../lib/service.js';

// POST /api/report  { site, comment_id, reason? }
export default async function handler(req, res) {
  if (preflight(req, res)) return;
  cors(req, res, { origin: '*' });
  if (req.method !== 'POST') return json(res, 405, { error: 'POST만 지원합니다.' });
  if (!dbConfigured()) return notReady(res);
  const input = await readJson(req);
  if (!input) return json(res, 400, { error: 'JSON 형식이 아닙니다.' });
  try {
    const out = await reportComment(input);
    return json(res, out.status, out.body);
  } catch (e) {
    console.error('report', e.message, e.detail || '');
    return json(res, 500, { error: '처리 중 오류가 났습니다.' });
  }
}
