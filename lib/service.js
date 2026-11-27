// 댓글 생성·조회·신고의 본체. api/*.js 는 이 함수들을 부르기만 한다.
import { db, q, inList } from './db.js';
import { callClaude } from './anthropic.js';
import {
  isPolitical, pickCharacters, buildPrompt, parseModelJson, cleanComment,
  scheduleTimes, costUsd, characterLabel,
} from './core.js';

const ok = (body) => ({ status: 200, body });
const fail = (status, error) => ({ status, body: { error } });
const str = (v, n) => String(v === undefined || v === null ? '' : v).trim().slice(0, n);

export async function findSite({ publicKey, secretKey }) {
  const filter = secretKey ? `secret_key=eq.${q(secretKey)}` : `public_key=eq.${q(publicKey)}`;
  const rows = await db('GET', `cc_sites?${filter}&select=*&limit=1`);
  return rows && rows[0] ? rows[0] : null;
}

export async function visibleComments(postId, now = new Date()) {
  const rows = await db('GET',
    `cc_comments?post_id=eq.${q(postId)}&is_hidden=eq.false&visible_at=lte.${q(now.toISOString())}` +
    '&select=id,character_name,character_label,body,visible_at&order=visible_at.asc&limit=3');
  return (rows || []).map((r) => ({
    id: r.id, name: r.character_name, label: r.character_label, text: r.body, at: r.visible_at, ai: true,
  }));
}

async function findPost(siteId, externalId) {
  const rows = await db('GET', `cc_posts?site_id=eq.${q(siteId)}&external_id=eq.${q(externalId)}&select=*&limit=1`);
  return rows && rows[0] ? rows[0] : null;
}

// 글 하나당 한 번만 생성해서 저장한다.
export async function generateForPost(input, { origin, secretKey, now = new Date(), rng = Math.random } = {}) {
  const publicKey = str(input.site, 100);
  if (!secretKey && !publicKey) return fail(400, '사이트 키가 없습니다.');
  const site = await findSite({ publicKey, secretKey });
  if (!site || !site.is_active) return fail(404, '등록되지 않았거나 꺼진 사이트입니다.');
  if (!secretKey) {
    // 공개 키는 등록한 주소에서 온 요청만 받는다.
    if (!origin || !(site.allowed_origins || []).includes(origin)) return fail(403, '허용되지 않은 주소입니다.');
  }

  const externalId = str(input.post_id, 200);
  const title = str(input.title, 300);
  const body = str(input.body, 4000);
  const category = str(input.category, 50);
  if (!externalId) return fail(400, 'post_id가 필요합니다.');
  if (!title) return fail(400, 'title이 필요합니다.');

  const existing = await findPost(site.id, externalId);
  if (existing) {
    return ok({ comments: await visibleComments(existing.id, now), status: existing.status, created: false });
  }

  const blocked = (site.blocked_categories || []).some((c) => c && category && category.includes(c));
  if (blocked || isPolitical(`${title}\n${body}`, category)) {
    await db('POST', 'cc_posts?on_conflict=site_id,external_id', {
      body: { site_id: site.id, external_id: externalId, title, category, status: 'skipped_political' },
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
    return ok({ comments: [], status: 'skipped_political', created: false });
  }

  // 하루 생성 한도 (비용 보호)
  const since = new Date(now.getTime() - 24 * 3600000).toISOString();
  const limit = Number(site.daily_post_limit) || 0;
  const recent = await db('GET',
    `cc_posts?site_id=eq.${q(site.id)}&status=eq.generated&created_at=gte.${q(since)}&select=id&limit=${limit + 1}`);
  if ((recent || []).length >= limit) return ok({ comments: [], status: 'skipped_limit', created: false });

  // 먼저 자리를 잡는다. 동시에 두 요청이 와도 한 번만 생성된다.
  const claimed = await db('POST', 'cc_posts?on_conflict=site_id,external_id', {
    body: { site_id: site.id, external_id: externalId, title, category, status: 'pending' },
    prefer: 'resolution=ignore-duplicates,return=representation',
  });
  const post = claimed && claimed[0];
  if (!post) return ok({ comments: [], status: 'pending', created: false });

  let all = await db('GET', 'cc_characters?is_active=eq.true&select=*&limit=500');
  if (Array.isArray(site.character_ids) && site.character_ids.length) {
    const allow = new Set(site.character_ids);
    all = (all || []).filter((c) => allow.has(c.id));
  }
  const picked = pickCharacters(all || [], site.max_comments || 3, rng);
  if (!picked.length) {
    await db('DELETE', `cc_posts?id=eq.${q(post.id)}`);
    return fail(409, '쓸 수 있는 캐릭터가 없습니다.');
  }

  let ai;
  try {
    ai = await callClaude(buildPrompt({ title, body, category }, picked));
  } catch (e) {
    // 호출 자체가 실패하면 비용이 없으므로 다음에 다시 시도할 수 있게 지운다.
    await db('DELETE', `cc_posts?id=eq.${q(post.id)}`);
    return fail(502, 'AI 호출에 실패했습니다.');
  }

  const usage = { input_tokens: ai.input_tokens, output_tokens: ai.output_tokens, cost_usd: costUsd(ai.input_tokens, ai.output_tokens) };
  const parsed = parseModelJson(ai.text);
  if (!parsed) {
    await db('PATCH', `cc_posts?id=eq.${q(post.id)}`, { body: { ...usage, status: 'error' } });
    return ok({ comments: [], status: 'error', created: false });
  }
  if (parsed.political) {
    await db('PATCH', `cc_posts?id=eq.${q(post.id)}`, { body: { ...usage, status: 'skipped_political' } });
    return ok({ comments: [], status: 'skipped_political', created: false });
  }

  const texts = [];
  picked.forEach((c, i) => {
    const item = parsed.comments.find((x) => Number(x && x.n) === i + 1) || parsed.comments[i];
    const text = cleanComment(item && item.text);
    if (text) texts.push({ c, text });
  });
  const kept = texts.slice(0, Math.min(3, site.max_comments || 3)); // 글 하나에 최대 3개
  const times = scheduleTimes(now, site.delays_minutes, kept.length, site.active_hour_start, site.active_hour_end, rng);
  if (kept.length) {
    await db('POST', 'cc_comments', {
      body: kept.map((k, i) => ({
        post_id: post.id, site_id: site.id, character_id: k.c.id,
        character_name: k.c.name, character_label: characterLabel(k.c),
        body: k.text, visible_at: times[i],
      })),
      prefer: 'return=minimal',
    });
  }
  await db('PATCH', `cc_posts?id=eq.${q(post.id)}`, { body: { ...usage, status: kept.length ? 'generated' : 'error' } });
  return ok({ comments: await visibleComments(post.id, now), status: 'generated', created: true, scheduled: kept.length });
}

export async function listForPost({ site: publicKey, post: externalId }, { now = new Date() } = {}) {
  const site = await findSite({ publicKey: str(publicKey, 100) });
  if (!site || !site.is_active) return fail(404, '등록되지 않았거나 꺼진 사이트입니다.');
  const post = await findPost(site.id, str(externalId, 200));
  if (!post) return ok({ comments: [], known: false });
  return ok({ comments: await visibleComments(post.id, now), known: true, status: post.status });
}

const REPORT_HIDE_AT = 3; // 신고가 이만큼 쌓이면 자동으로 숨긴다

export async function reportComment({ site: publicKey, comment_id, reason }) {
  const site = await findSite({ publicKey: str(publicKey, 100) });
  if (!site) return fail(404, '등록되지 않은 사이트입니다.');
  const id = str(comment_id, 60);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, '댓글 번호가 올바르지 않습니다.');
  const rows = await db('GET', `cc_comments?id=eq.${q(id)}&site_id=eq.${q(site.id)}&select=id&limit=1`);
  if (!rows || !rows[0]) return fail(404, '댓글을 찾을 수 없습니다.');
  await db('POST', 'cc_reports', { body: { comment_id: id, reason: str(reason, 300) }, prefer: 'return=minimal' });
  const reports = await db('GET', `cc_reports?comment_id=eq.${q(id)}&select=id&limit=${REPORT_HIDE_AT}`);
  if ((reports || []).length >= REPORT_HIDE_AT) {
    await db('PATCH', `cc_comments?id=eq.${q(id)}`, { body: { is_hidden: true } });
  }
  return ok({ ok: true });
}

export { inList };
