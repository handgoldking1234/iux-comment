import { readJson, json, bearer } from '../lib/http.js';
import { dbConfigured } from '../lib/db.js';
import { adminAction, adminConfigured, makeToken, checkToken } from '../lib/admin.js';
import { timingSafeEqual } from 'node:crypto';

// POST /api/admin  { action, ... }  (관리 화면 전용)
export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST만 지원합니다.' });
  if (!adminConfigured()) return json(res, 503, { error: 'ADMIN_PASSWORD(8자 이상)가 설정되지 않았습니다.' });
  const input = await readJson(req);
  if (!input) return json(res, 400, { error: 'JSON 형식이 아닙니다.' });

  if (input.action === 'login') {
    const a = Buffer.from(String(input.password || ''));
    const b = Buffer.from(process.env.ADMIN_PASSWORD);
    const good = a.length === b.length && timingSafeEqual(a, b);
    if (!good) {
      await new Promise((r) => setTimeout(r, 700)); // 무작위 대입을 늦춘다
      return json(res, 401, { error: '비밀번호가 맞지 않습니다.' });
    }
    return json(res, 200, { token: makeToken() });
  }

  if (!checkToken(bearer(req))) return json(res, 401, { error: '다시 로그인해 주세요.' });
  if (!dbConfigured() && input.action !== 'status') return json(res, 503, { error: 'DB 환경변수가 설정되지 않았습니다.' });
  try {
    const out = await adminAction(String(input.action || ''), input);
    return json(res, out.status, out.body);
  } catch (e) {
    console.error('admin', input.action, e.message, e.detail || '');
    return json(res, e.status === 409 ? 409 : 500, { error: '처리 중 오류가 났습니다.' });
  }
}
