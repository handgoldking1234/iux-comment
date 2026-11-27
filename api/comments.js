import { json, cors, preflight, notReady } from '../lib/http.js';
import { dbConfigured } from '../lib/db.js';
import { listForPost } from '../lib/service.js';

// GET /api/comments?site=<공개 키>&post=<글 번호>
export default async function handler(req, res) {
  if (preflight(req, res)) return;
  cors(req, res, { origin: '*' });
  if (req.method !== 'GET') return json(res, 405, { error: 'GET만 지원합니다.' });
  if (!dbConfigured()) return notReady(res);
  const u = new URL(req.url, 'http://x');
  try {
    const out = await listForPost({ site: u.searchParams.get('site'), post: u.searchParams.get('post') });
    return json(res, out.status, out.body);
  } catch (e) {
    console.error('comments', e.message, e.detail || '');
    return json(res, 500, { error: '처리 중 오류가 났습니다.' });
  }
}
