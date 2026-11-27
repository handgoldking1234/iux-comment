// Supabase REST(PostgREST) 호출. 외부 패키지 없이 fetch만 쓴다.
const base = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const key = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const dbConfigured = () => Boolean(base() && key());

export async function db(method, path, { body, prefer } = {}) {
  const f = globalThis.__ccDbFetch || fetch;
  const headers = { apikey: key(), Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const res = await f(`${base()}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error(`DB 오류 ${res.status}`);
    err.status = res.status;
    err.detail = data;
    throw err;
  }
  return data;
}

export const q = (v) => encodeURIComponent(String(v));
export const inList = (ids) => `in.(${ids.map((i) => `"${String(i).replace(/"/g, '')}"`).join(',')})`;
