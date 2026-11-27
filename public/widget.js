/* AI 캐릭터 댓글 위젯
 * <script src="https://(서비스 주소)/widget.js" data-site="공개 키" data-post="글 번호"
 *         data-title-selector="h1" data-body-selector=".content" data-human-count="0" async></script>
 * - 모든 댓글에 "AI 캐릭터" 표시가 붙고, 사람 댓글과 다른 칸에 표시된다.
 * - 사람 댓글이 있으면(data-human-count > 0) 접힌 상태로 시작한다.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script) return;
  var api = new URL(script.src).origin;
  var site = script.getAttribute('data-site');
  if (!site) return;
  var OFF_KEY = 'cc_widget_off';

  function store(get, value) {
    try {
      if (get) return window.localStorage.getItem(OFF_KEY);
      if (value) window.localStorage.setItem(OFF_KEY, '1'); else window.localStorage.removeItem(OFF_KEY);
    } catch (e) { /* 저장소를 못 쓰는 환경이면 이번 화면에서만 적용 */ }
    return null;
  }
  function attr(name) { return script.getAttribute('data-' + name) || ''; }
  function pick(selector) {
    if (!selector) return '';
    var el = document.querySelector(selector);
    return el ? (el.innerText || el.textContent || '').trim() : '';
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  var postId = attr('post') || location.pathname + location.search;
  var title = attr('title') || pick(attr('title-selector')) || document.title;
  var body = attr('body') || pick(attr('body-selector'));
  var category = attr('category');
  var humanCount = parseInt(attr('human-count'), 10) || 0;

  var host = el('div');
  host.setAttribute('data-cc-widget', '');
  var target = attr('target') ? document.querySelector(attr('target')) : null;
  if (target) target.appendChild(host); else script.parentNode.insertBefore(host, script.nextSibling);
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;

  var css = el('style');
  css.textContent =
    ':host{all:initial}' +
    '.box{font:14px/1.5 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1f2933;' +
    'border:1px dashed #d1d5db;border-radius:12px;padding:12px 14px;margin:16px 0;background:#f6f7f9}' +
    '.head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
    '.title{font-weight:700}' +
    '.badge{font-size:11px;font-weight:700;color:#fff;background:#111111;border-radius:999px;padding:1px 8px}' +
    '.note{font-size:12px;color:#52606d;margin:4px 0 8px}' +
    '.item{border-top:1px solid #e5e7eb;padding:8px 0}' +
    '.who{font-size:13px;display:flex;gap:6px;align-items:center;flex-wrap:wrap}' +
    '.name{font-weight:700}.label{color:#52606d}' +
    '.text{margin:2px 0 0;white-space:pre-wrap;word-break:break-word}' +
    'button{font:inherit;font-size:12px;color:#52606d;background:none;border:0;padding:4px 0;cursor:pointer;text-decoration:underline}' +
    '.spacer{flex:1}' +
    'summary{cursor:pointer;font-weight:700}' +
    '.mini{font:12px system-ui,sans-serif;color:#52606d;margin:8px 0}' +
    '@media (prefers-color-scheme:dark){.box{background:#1f2933;color:#f5f7fa;border-color:#616e7c}' +
    '.note,.label,button,.mini{color:#cbd2d9}.item{border-color:#3e4c59}.badge{background:#e5e7eb;color:#111}}';
  root.appendChild(css);
  var mount = el('div');
  root.appendChild(mount);

  function getJson(url, options) {
    return fetch(url, options).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  function report(id, btn) {
    btn.disabled = true;
    getJson(api + '/api/report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site: site, comment_id: id, reason: '위젯 신고' })
    }).then(function (r) { btn.textContent = r ? '신고했습니다' : '신고 실패'; });
  }

  function renderOff() {
    mount.textContent = '';
    var p = el('p', 'mini');
    var b = el('button', '', 'AI 캐릭터 의견 다시 보기');
    b.addEventListener('click', function () { store(false, false); load(); });
    p.appendChild(b);
    mount.appendChild(p);
  }

  function render(comments) {
    mount.textContent = '';
    if (!comments || !comments.length) return;
    var box = el('section', 'box');
    box.setAttribute('aria-label', 'AI 캐릭터 의견');
    var list = el('div');
    comments.slice(0, 3).forEach(function (c) {
      var item = el('div', 'item');
      var who = el('div', 'who');
      who.appendChild(el('span', 'name', c.name));
      who.appendChild(el('span', 'badge', 'AI 캐릭터'));
      if (c.label) who.appendChild(el('span', 'label', c.label));
      who.appendChild(el('span', 'spacer'));
      var rb = el('button', '', '신고');
      rb.addEventListener('click', function () { report(c.id, rb); });
      who.appendChild(rb);
      item.appendChild(who);
      item.appendChild(el('p', 'text', c.text));
      list.appendChild(item);
    });
    var note = el('p', 'note', 'AI가 만든 가상 캐릭터의 의견입니다. 실제 사람이 아니며 투표·참여 수에 포함되지 않습니다.');
    var off = el('button', '', '끄기');
    off.addEventListener('click', function () { store(false, true); renderOff(); });

    if (humanCount > 0) {
      // 사람 댓글이 있으면 접는다.
      var d = el('details');
      var s = el('summary', '', 'AI 캐릭터 의견 ' + comments.length + '개 보기');
      d.appendChild(s); d.appendChild(note); d.appendChild(list); d.appendChild(off);
      box.appendChild(d);
    } else {
      var head = el('div', 'head');
      head.appendChild(el('span', 'title', 'AI 캐릭터 의견'));
      head.appendChild(el('span', 'badge', 'AI 캐릭터'));
      head.appendChild(el('span', 'spacer'));
      head.appendChild(off);
      box.appendChild(head); box.appendChild(note); box.appendChild(list);
    }
    mount.appendChild(box);
  }

  function load() {
    if (store(true)) { renderOff(); return; }
    var url = api + '/api/comments?site=' + encodeURIComponent(site) + '&post=' + encodeURIComponent(postId);
    getJson(url).then(function (r) {
      if (!r) return;
      if (r.known || !title) { render(r.comments); return; }
      // 처음 보는 글이면 한 번만 생성을 요청한다.
      getJson(api + '/api/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site: site, post_id: postId, title: title, body: body, category: category })
      }).then(function (g) { if (g) render(g.comments); });
    });
  }

  load();
})();
