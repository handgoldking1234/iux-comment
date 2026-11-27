// 관리 화면용 기능. 비밀번호(ADMIN_PASSWORD)로 로그인하면 12시간짜리 토큰을 준다.
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { db, q, dbConfigured } from './db.js';
import { callClaude, aiConfigured, modelName } from './anthropic.js';
import { SEED_CHARACTERS } from './seed-data.js';
import {
  AGE_GROUPS, TONE_TYPES, MBTI, findForbiddenAttr, USERNAME_RE, EMAIL_RE, CHARACTER_EMAIL_DOMAIN, generateCharacters, pickCharacters,
  buildPrompt, parseModelJson, cleanComment, costUsd, isPolitical, characterLabel,
} from './core.js';

const ok = (body) => ({ status: 200, body });
const fail = (status, error) => ({ status, body: { error } });
const str = (v, n) => String(v === undefined || v === null ? '' : v).trim().slice(0, n);
const TOKEN_HOURS = 12;

const pw = () => process.env.ADMIN_PASSWORD || '';
export const adminConfigured = () => pw().length >= 8;
const sign = (exp) => createHmac('sha256', `${pw()}|cc-admin`).update(String(exp)).digest('hex');
const same = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export function makeToken(now = Date.now()) {
  const exp = now + TOKEN_HOURS * 3600000;
  return `${exp}.${sign(exp)}`;
}
export function checkToken(token, now = Date.now()) {
  if (!adminConfigured()) return false;
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return same(sig, sign(exp));
}

function cleanCharacter(input) {
  const c = {
    name: str(input.name, 20), age_group: str(input.age_group, 5), gender: str(input.gender, 2),
    nationality: str(input.nationality, 20) || '한국', region: str(input.region, 30), job: str(input.job, 40),
    family: str(input.family, 60), mbti: str(input.mbti, 4).toUpperCase(), blood_type: str(input.blood_type, 2).toUpperCase(),
    tone_type: str(input.tone_type, 10), speech_rules: str(input.speech_rules, 500), sample: str(input.sample, 200),
    is_active: input.is_active !== false, is_locked: input.is_locked === true,
    username: str(input.username, 20).toLowerCase(), nickname: str(input.nickname, 10), email: str(input.email, 80).toLowerCase(),
    hometown: str(input.hometown, 30), tagline: str(input.tagline, 30), intro: str(input.intro, 120),
  };
  if (!c.name) return { error: '이름을 넣어 주세요.' };
  if (!USERNAME_RE.test(c.username)) return { error: '아이디는 영문 소문자로 시작하는 4~20자(영문·숫자·_)로 넣어 주세요.' };
  if (c.nickname.length < 2) return { error: '닉네임은 2~10자로 넣어 주세요.' };
  if (!c.email) c.email = `${c.username}@${CHARACTER_EMAIL_DOMAIN}`;
  if (!EMAIL_RE.test(c.email)) return { error: '이메일 형식이 올바르지 않습니다.' };
  if (!AGE_GROUPS.includes(c.age_group)) return { error: '나이대는 20대~60대 중에서 골라 주세요.' };
  if (!['남', '여'].includes(c.gender)) return { error: '성별을 골라 주세요.' };
  if (!TONE_TYPES.includes(c.tone_type)) return { error: '말투 유형을 골라 주세요.' };
  if (c.mbti && !MBTI.includes(c.mbti)) return { error: 'MBTI가 올바르지 않습니다.' };
  if (c.blood_type && !['A', 'B', 'O', 'AB'].includes(c.blood_type)) return { error: '혈액형이 올바르지 않습니다.' };
  const bad = findForbiddenAttr(c);
  if (bad) return { error: `"${bad.word}"은(는) 캐릭터 속성에 넣을 수 없습니다. (키·몸무게·건강·종교·정치 성향 제외)` };
  return { character: c };
}

function cleanSite(input) {
  const origins = (Array.isArray(input.allowed_origins) ? input.allowed_origins : String(input.allowed_origins || '').split(/[\s,]+/))
    .map((o) => String(o).trim().replace(/\/+$/, '')).filter(Boolean);
  for (const o of origins) if (!/^https?:\/\/[^/\s]+$/.test(o)) return { error: `주소 형식이 올바르지 않습니다: ${o} (예: https://neaniyo.iux.kr)` };
  const delays = (Array.isArray(input.delays_minutes) ? input.delays_minutes : String(input.delays_minutes || '').split(/[\s,]+/))
    .map((d) => Number(d)).filter((d) => Number.isFinite(d) && d >= 0 && d <= 10080).map(Math.round).slice(0, 3);
  const int = (v, d, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  const s = {
    name: str(input.name, 40),
    allowed_origins: origins.slice(0, 10),
    is_active: input.is_active !== false,
    max_comments: int(input.max_comments, 3, 1, 3),
    delays_minutes: delays.length ? delays : [10, 60, 180],
    active_hour_start: int(input.active_hour_start, 8, 0, 23),
    active_hour_end: int(input.active_hour_end, 23, 1, 24),
    daily_post_limit: int(input.daily_post_limit, 200, 0, 5000),
    blocked_categories: (Array.isArray(input.blocked_categories) ? input.blocked_categories : String(input.blocked_categories || '').split(','))
      .map((c) => str(c, 30)).filter(Boolean).slice(0, 20),
    character_ids: Array.isArray(input.character_ids) && input.character_ids.length
      ? input.character_ids.filter((i) => /^[0-9a-f-]{36}$/i.test(String(i))).slice(0, 200) : null,
  };
  if (!s.name) return { error: '사이트 이름을 넣어 주세요.' };
  return { site: s };
}

const uuid = (v) => (/^[0-9a-f-]{36}$/i.test(String(v || '')) ? String(v) : '');

export async function adminAction(action, p = {}) {
  switch (action) {
    case 'status':
      return ok({ db: dbConfigured(), ai: aiConfigured(), model: modelName() });

    case 'characters.list':
      return ok({ characters: await db('GET', 'cc_characters?select=*&order=age_group.asc,gender.asc,name.asc&limit=500') });

    case 'characters.save': {
      const { character, error } = cleanCharacter(p.character || {});
      if (error) return fail(400, error);
      const id = uuid(p.character.id);
      const rows = await (id
        ? db('PATCH', `cc_characters?id=eq.${q(id)}`, { body: { ...character, updated_at: new Date().toISOString() }, prefer: 'return=representation' })
        : db('POST', 'cc_characters', { body: character, prefer: 'return=representation' })
      ).catch((e) => { if (e.status === 409) return null; throw e; });
      if (rows === null) return fail(409, '아이디·닉네임·이메일 중 이미 쓰이고 있는 것이 있습니다.');
      return ok({ character: rows && rows[0] });
    }

    case 'characters.delete': {
      const id = uuid(p.id);
      if (!id) return fail(400, '캐릭터 번호가 없습니다.');
      await db('DELETE', `cc_characters?id=eq.${q(id)}`);
      return ok({ ok: true });
    }

    // 인원수만 넣으면 고르게 뽑는다. reroll이면 잠그지 않은 캐릭터를 지우고 다시 뽑는다.
    case 'characters.generate': {
      const count = Math.round(Number(p.count));
      if (!(count >= 1 && count <= 100)) return fail(400, '인원수는 1~100 사이로 넣어 주세요.');
      if (p.reroll === true) await db('DELETE', 'cc_characters?is_locked=eq.false');
      const existing = (await db('GET', 'cc_characters?select=name,username,nickname&limit=1000')) || [];
      const made = generateCharacters(count, existing.map((c) => c.name), Math.random, {
        usernames: existing.map((c) => c.username).filter(Boolean),
        nicknames: existing.map((c) => c.nickname).filter(Boolean),
      });
      const rows = await db('POST', 'cc_characters', { body: made, prefer: 'return=representation' });
      return ok({ created: (rows || []).length });
    }

    // 기본 캐릭터 100명 넣기. 이름이 같은 캐릭터는 건너뛴다.
    case 'characters.seed': {
      const existing = await db('GET', 'cc_characters?select=name&limit=1000');
      const have = new Set((existing || []).map((c) => c.name));
      const add = SEED_CHARACTERS.filter((c) => !have.has(c.name));
      if (add.length) await db('POST', 'cc_characters', { body: add, prefer: 'return=minimal' });
      return ok({ created: add.length });
    }

    case 'sites.list':
      return ok({ sites: await db('GET', 'cc_sites?select=*&order=created_at.asc&limit=200') });

    case 'sites.save': {
      const { site, error } = cleanSite(p.site || {});
      if (error) return fail(400, error);
      const id = uuid(p.site.id);
      const rows = id
        ? await db('PATCH', `cc_sites?id=eq.${q(id)}`, { body: site, prefer: 'return=representation' })
        : await db('POST', 'cc_sites', {
          body: { ...site, public_key: `pk_${randomBytes(12).toString('hex')}`, secret_key: `sk_${randomBytes(24).toString('hex')}` },
          prefer: 'return=representation',
        });
      return ok({ site: rows && rows[0] });
    }

    case 'comments.list': {
      const site = uuid(p.site_id);
      const limit = Math.max(1, Math.min(200, Math.round(Number(p.limit) || 50)));
      const rows = await db('GET',
        `cc_comments?select=id,site_id,character_name,character_label,body,visible_at,is_hidden,created_at,cc_posts(title,external_id)` +
        `${site ? `&site_id=eq.${q(site)}` : ''}&order=created_at.desc&limit=${limit}`);
      const reports = await db('GET', 'cc_reports?select=comment_id,reason,created_at&order=created_at.desc&limit=500');
      return ok({ comments: rows || [], reports: reports || [] });
    }

    case 'comments.hide': {
      const id = uuid(p.id);
      if (!id) return fail(400, '댓글 번호가 없습니다.');
      await db('PATCH', `cc_comments?id=eq.${q(id)}`, { body: { is_hidden: p.hidden !== false } });
      return ok({ ok: true });
    }

    case 'usage': {
      const days = Math.max(1, Math.min(90, Math.round(Number(p.days) || 30)));
      const since = new Date(Date.now() - days * 86400000).toISOString();
      const rows = await db('GET',
        `cc_posts?created_at=gte.${q(since)}&select=created_at,status,input_tokens,output_tokens,cost_usd,site_id&order=created_at.desc&limit=20000`);
      const byDay = {};
      const total = { posts: 0, generated: 0, skipped_political: 0, error: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0 };
      for (const r of rows || []) {
        const day = new Date(new Date(r.created_at).getTime() + 9 * 3600000).toISOString().slice(0, 10); // KST 날짜
        const d = (byDay[day] ||= { day, posts: 0, generated: 0, skipped_political: 0, cost_usd: 0 });
        d.posts++; total.posts++;
        if (r.status === 'generated') { d.generated++; total.generated++; }
        if (r.status === 'skipped_political') { d.skipped_political++; total.skipped_political++; }
        if (r.status === 'error') total.error++;
        total.input_tokens += r.input_tokens || 0; total.output_tokens += r.output_tokens || 0;
        d.cost_usd += Number(r.cost_usd) || 0; total.cost_usd += Number(r.cost_usd) || 0;
      }
      total.cost_usd = Number(total.cost_usd.toFixed(6));
      const daysList = Object.values(byDay).map((d) => ({ ...d, cost_usd: Number(d.cost_usd.toFixed(6)) }));
      return ok({ days, total, by_day: daysList, model: modelName() });
    }

    // 저장하지 않고 댓글을 뽑아 본다 (비용은 든다).
    case 'preview': {
      if (!aiConfigured()) return fail(503, 'ANTHROPIC_API_KEY가 설정되지 않았습니다.');
      const title = str(p.title, 300); const body = str(p.body, 4000);
      if (!title) return fail(400, '제목을 넣어 주세요.');
      if (isPolitical(`${title}\n${body}`)) return ok({ political: true, comments: [] });
      let chars = await db('GET', 'cc_characters?is_active=eq.true&select=*&limit=500');
      const ids = Array.isArray(p.character_ids) ? p.character_ids.map(uuid).filter(Boolean) : [];
      if (ids.length) chars = (chars || []).filter((c) => ids.includes(c.id));
      const picked = ids.length ? (chars || []).slice(0, 3) : pickCharacters(chars || [], 3);
      if (!picked.length) return fail(409, '쓸 수 있는 캐릭터가 없습니다.');
      const ai = await callClaude(buildPrompt({ title, body }, picked));
      const parsed = parseModelJson(ai.text);
      const comments = !parsed || parsed.political ? [] : picked.map((c, i) => {
        const item = parsed.comments.find((x) => Number(x && x.n) === i + 1) || parsed.comments[i];
        return { name: c.name, label: characterLabel(c), tone: c.tone_type, text: cleanComment(item && item.text) };
      }).filter((c) => c.text);
      return ok({ political: Boolean(parsed && parsed.political), comments, cost_usd: costUsd(ai.input_tokens, ai.output_tokens) });
    }

    default:
      return fail(400, '알 수 없는 요청입니다.');
  }
}
