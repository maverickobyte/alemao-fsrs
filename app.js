/* Alemão FSRS — app de flashcards pessoal. Sem servidor: tudo fica no aparelho. */
(() => {
'use strict';
const F = window.FSRS;
const KEY = 'fsrs-de-v1';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const dkey = d => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- dados ---------- */
const defaults = () => ({ v: 1, cards: [], logs: [], seeded: false,
  settings: { retention: 0.9, newPerDay: 10, reviewsPerDay: 200, autoAudio: true, sprint: 10, fuzz: true } });
function revive(c) { c.fsrs.due = new Date(c.fsrs.due); if (c.fsrs.last_review) c.fsrs.last_review = new Date(c.fsrs.last_review); return c; }
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (!d || !Array.isArray(d.cards)) return defaults();
    d.settings = { ...defaults().settings, ...d.settings }; d.logs = d.logs || [];
    d.cards.forEach(revive); return d;
  } catch (e) { return defaults(); }
}
let db = load();
let storageOk = true;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { if (storageOk) { storageOk = false; toast('⚠️ Não consegui salvar. Faça um backup.'); } }
}
let sched;
function mkSched() { sched = F.fsrs(F.generatorParameters({ request_retention: +db.settings.retention, enable_fuzz: !!db.settings.fuzz })); }
mkSched();
const byId = id => db.cards.find(c => c.id === id);

function newCard(data) {
  return { id: uid(), deck: 'Geral', type: 'basic', suspended: false, created: Date.now(), ...data, fsrs: F.createEmptyCard(new Date()) };
}
function seedDeck() {
  const S = window.SEED; let n = 0;
  S.nouns.forEach(([article, word, tr, ex, deck]) => { db.cards.push(newCard({ type: 'noun', article, word, tr, ex, deck })); n++; });
  S.clozes.forEach(([text, extra]) => { db.cards.push(newCard({ type: 'cloze', text, extra, deck: 'sein & haben' })); n++; });
  S.basics.forEach(([front, back, deck]) => { db.cards.push(newCard({ type: 'basic', front, back, deck })); n++; });
  db.seeded = true; save(); return n;
}

/* ---------- sinais de artigo (os 3 feitiços) ---------- */
const SIGNALS = {
  der: ['ismus', 'ling', 'ig', 'or', 'er'],
  das: ['chen', 'lein', 'ment', 'tum', 'nis', 'um', 'ma'],
  die: ['schaft', 'heit', 'keit', 'ung', 'tät', 'ion', 'ik', 'ur', 'ei', 'ie', 'e']
};
function suggestArticle(word) {
  const w = (word || '').trim().toLowerCase(); if (!w) return null; let best = null;
  for (const [art, ends] of Object.entries(SIGNALS)) for (const e of ends) if (w.endsWith(e) && (!best || e.length > best.e.length)) best = { art, e };
  return best;
}

/* ---------- áudio ---------- */
let deVoice = null;
function pickVoice() { const v = speechSynthesis.getVoices(); deVoice = v.find(x => /^de(-|_)DE/i.test(x.lang)) || v.find(x => /^de/i.test(x.lang)) || null; }
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'de-DE'; if (deVoice) u.voice = deVoice; u.rate = 0.9;
  speechSynthesis.speak(u);
}

/* ---------- agenda / filas ---------- */
const endOfDay = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
function newDoneToday() { const t = dkey(new Date()); return db.logs.filter(l => l.d === t && l.st === 0).length; }
function newLeft() { return Math.max(0, db.settings.newPerDay - newDoneToday()); }
function buckets(deck) {
  const now = Date.now(), soon = now + 20 * 60000, eod = endOfDay().getTime();
  const learn = [], rev = [], nw = [];
  for (const c of db.cards) {
    if (c.suspended || (deck && c.deck !== deck)) continue;
    const s = c.fsrs.state, due = c.fsrs.due.getTime();
    if (s === 0) nw.push(c);
    else if (s === 1 || s === 3) { if (due <= soon) learn.push(c); }
    else if (due <= eod) rev.push(c);
  }
  return { learn, rev, nw: nw.slice(0, newLeft()), newTotal: nw.length };
}
function buildQueue(deck, sprint) {
  const b = buckets(deck);
  let q = [...shuffle(b.learn), ...shuffle(b.rev).slice(0, db.settings.reviewsPerDay), ...b.nw].map(c => c.id);
  if (sprint) q = q.slice(0, db.settings.sprint);
  return q;
}
function fmtIv(ms) {
  const m = ms / 60000;
  if (m < 1) return '<1min'; if (m < 60) return Math.round(m) + 'min';
  const h = m / 60; if (h < 24) return Math.round(h) + 'h';
  const d = h / 24; if (d < 30) return Math.round(d) + 'd';
  const mo = d / 30; if (mo < 12) return (mo < 10 ? mo.toFixed(1).replace('.0', '') : Math.round(mo)) + 'mês';
  return (d / 365).toFixed(1) + 'a';
}

/* ---------- renderização de cartas ---------- */
const artHtml = a => `<span class="${esc(a)}">${esc(a)}</span>`;
const CLOZE = /\{\{(?:c\d+::)?(.+?)(?:::(.+?))?\}\}/g;
const clozeAnswers = t => [...t.matchAll(CLOZE)].map(m => m[1]);
function sideHtml(c, shown) {
  if (c.type === 'noun') {
    if (!shown) return `<div class="q">${esc(c.tr)}</div><div class="hint">Qual é o artigo e a palavra?</div>`;
    const ex = c.ex ? `<div class="ex">${esc(c.ex)}</div>` : '';
    const sig = suggestArticle(c.word); const sigTxt = sig ? `<div class="hint">Sinal: -${esc(sig.e)} → ${esc(sig.art)}${sig.art !== c.article ? ' (exceção!)' : ''}</div>` : '';
    return `<div class="q muted" style="font-size:1.1rem">${esc(c.tr)}</div><div class="a">${artHtml(c.article)} ${esc(c.word)}</div>${sigTxt}${ex}`;
  }
  if (c.type === 'cloze') {
    const front = esc(c.text).replace(CLOZE, (m, a, h) => `<span class="cloze">${h ? esc(h) : '…'}</span>`);
    const back = esc(c.text).replace(CLOZE, (m, a) => `<span class="cloze-ans">${a}</span>`);
    const extra = c.extra ? `<div class="hint">${esc(c.extra)}</div>` : '';
    return `<div class="q">${shown ? back : front}</div>${shown ? extra : ''}`;
  }
  return `<div class="q">${esc(c.front)}</div>${shown ? `<div class="a" style="font-size:1.5rem;margin-top:6px">${esc(c.back)}</div>` : ''}`;
}
function speakText(c) {
  if (c.type === 'noun') return `${c.article} ${c.word}. ${c.ex || ''}`;
  if (c.type === 'cloze') return c.text.replace(CLOZE, (m, a) => a);
  return '';
}
function cardLabel(c) {
  if (c.type === 'noun') return `${c.article} ${c.word}`;
  if (c.type === 'cloze') return c.text.replace(CLOZE, (m, a) => `[${a}]`);
  return c.front;
}

/* ---------- navegação ---------- */
let view = 'home', S = null, undoSnap = null, filter = '';
const app = $('#app');
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2200); }
function go(v) { view = v; render(); window.scrollTo(0, 0); }
function render() {
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  document.body.classList.toggle('studying', !!S);
  if (S) return renderStudy();
  ({ home: renderHome, cards: renderCards, stats: renderStats, settings: renderSettings })[view]();
}
$('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.view); });

/* ---------- Hoje ---------- */
function streak() {
  const days = new Set(db.logs.map(l => l.d)); let n = 0; const d = new Date();
  if (!days.has(dkey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dkey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function renderHome() {
  const all = buckets(null);
  const deckNames = [...new Set(db.cards.map(c => c.deck))].sort((a, b) => a.localeCompare(b));
  const today = dkey(new Date()); const doneToday = db.logs.filter(l => l.d === today).length;
  const dueTotal = all.learn.length + all.rev.length + all.nw.length;
  const decks = deckNames.map(n => {
    const b = buckets(n); const total = db.cards.filter(c => c.deck === n).length;
    return `<div class="card deck" data-deck="${esc(n)}"><div><div class="name">${esc(n)}</div><div class="muted small">${total} cartas</div></div>
      <div class="counts"><span class="c-new">${b.nw.length}</span><span class="c-learn">${b.learn.length}</span><span class="c-due">${b.rev.length}</span></div></div>`;
  }).join('');
  app.innerHTML = `<h1>Hoje 🇩🇪</h1>
    <div class="hero"><div><b>${dueTotal}</b><span class="muted small">para hoje</span></div><div><b>${doneToday}</b><span class="muted small">feitas</span></div><div><b>🔥${streak()}</b><span class="muted small">dias</span></div></div>
    <div class="row"><button class="btn primary" id="go-all">Estudar tudo</button><button class="btn" id="go-sprint">⚡ Sprint (${db.settings.sprint})</button></div>
    <h2>Baralhos <span class="small" style="text-transform:none;letter-spacing:0">· <span class="c-new">novas</span> <span class="c-learn">aprendendo</span> <span class="c-due">revisar</span></span></h2>
    ${decks || `<div class="card empty"><p>Nenhuma carta ainda.</p><button class="btn primary" id="seed">Carregar ${window.SEED.nouns.length + window.SEED.clozes.length + window.SEED.basics.length} cartas iniciais</button></div>`}
    ${db.cards.length && !db.seeded ? `<button class="btn block" id="seed" style="margin-top:8px">Adicionar cartas iniciais</button>` : ''}`;
  $('#go-all')?.addEventListener('click', () => startStudy(null, false));
  $('#go-sprint')?.addEventListener('click', () => startStudy(null, true));
  $('#seed')?.addEventListener('click', () => { toast(seedDeck() + ' cartas adicionadas'); render(); });
  $$('.deck[data-deck]').forEach(el => el.addEventListener('click', () => startStudy(el.dataset.deck, false)));
}

/* ---------- Estudo ---------- */
function startStudy(deck, sprint) {
  const q = buildQueue(deck, sprint);
  if (!q.length) return toast('Nada para estudar agora 🎉');
  S = { q, i: 0, shown: false, n: 0, again: 0, t0: Date.now(), total: q.length, deck, sprint };
  undoSnap = null; render();
}
function renderStudy() {
  if (S.i >= S.q.length) return renderDone();
  const c = byId(S.q[S.i]);
  const pct = Math.round(S.i / S.total * 100);
  let rates = '';
  if (S.shown) {
    const r = sched.repeat(c.fsrs, new Date()); const now = Date.now();
    const lab = k => fmtIv(r[k].card.due.getTime() - now);
    rates = `<div class="rates"><button class="r1" data-r="1">Errei<small>${lab(1)}</small></button><button class="r2" data-r="2">Difícil<small>${lab(2)}</small></button>
      <button class="r3" data-r="3">Bom<small>${lab(3)}</small></button><button class="r4" data-r="4">Fácil<small>${lab(4)}</small></button></div>`;
  }
  app.innerHTML = `<div class="study"><div class="top"><button class="iconbtn" id="x" aria-label="Sair">✕</button>
    <div class="bar"><i style="width:${pct}%"></i></div><span class="muted small">${S.i + 1}/${S.total}</span>
    <button class="iconbtn" id="snd" aria-label="Ouvir">🔊</button></div>
    <div class="stage" id="stage">${sideHtml(c, S.shown)}</div>
    ${S.shown ? rates : `<button class="btn primary show block" id="show">Mostrar resposta</button>`}
    <div class="row" style="margin-top:8px"><button class="btn small" id="undo" ${undoSnap ? '' : 'disabled'}>↩︎ Desfazer</button><button class="btn small" id="susp">⏸ Suspender</button></div></div>`;
  $('#x').onclick = () => { S = null; render(); };
  $('#snd').onclick = () => speak(speakText(c) || c.back || c.front);
  $('#show')?.addEventListener('click', reveal);
  $$('.rates button').forEach(b => b.onclick = () => rate(+b.dataset.r));
  $('#undo').onclick = undo;
  $('#susp').onclick = () => { c.suspended = true; save(); toast('Carta suspensa'); S.q.splice(S.i, 1); S.total--; S.shown = false; renderStudy(); };
}
function reveal() {
  if (!S || S.shown) return; S.shown = true; renderStudy();
  const c = byId(S.q[S.i]); if (db.settings.autoAudio && c.type !== 'basic') speak(speakText(c));
}
function rate(r) {
  const c = byId(S.q[S.i]); const now = new Date();
  undoSnap = { id: c.id, fsrs: JSON.parse(JSON.stringify(c.fsrs)), logLen: db.logs.length, i: S.i, again: r === 1 };
  const res = sched.next(c.fsrs, now, r);
  db.logs.push({ id: c.id, r, t: now.toISOString(), d: dkey(now), st: c.fsrs.state });
  c.fsrs = res.card; save();
  S.n++; if (r === 1) S.again++;
  if (res.card.due.getTime() - now.getTime() < 10 * 60000) S.q.push(c.id), S.total++;
  S.i++; S.shown = false; renderStudy();
}
function undo() {
  if (!undoSnap) return; const c = byId(undoSnap.id);
  c.fsrs = revive({ fsrs: undoSnap.fsrs }).fsrs; db.logs.length = undoSnap.logLen; save();
  S.n--; if (undoSnap.again) S.again--;
  S.i = undoSnap.i; S.shown = true; undoSnap = null; renderStudy();
}
function renderDone() {
  const mins = Math.max(1, Math.round((Date.now() - S.t0) / 60000));
  const acc = S.n ? Math.round((S.n - S.again) / S.n * 100) : 0;
  app.innerHTML = `<div class="study"><div class="stage"><div style="font-size:3rem">🎉</div><div class="q">Sessão concluída!</div>
    <div class="muted">${S.n} respostas · ${acc}% de acerto · ${mins} min</div><div>🔥 Sequência: ${streak()} dia(s)</div></div>
    <button class="btn primary block" id="ok">Voltar</button></div>`;
  $('#ok').onclick = () => { S = null; go('home'); };
}
document.addEventListener('keydown', e => {
  if (!S || S.i >= S.q.length || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); S.shown ? rate(3) : reveal(); }
  else if (S.shown && '1234'.includes(e.key)) rate(+e.key);
});

/* ---------- Cartas ---------- */
function renderCards() {
  const f = filter.toLowerCase();
  const list = db.cards.filter(c => !f || (cardLabel(c) + ' ' + (c.tr || c.back || c.extra || '') + ' ' + c.deck).toLowerCase().includes(f))
    .sort((a, b) => b.created - a.created).slice(0, 300);
  const items = list.map(c => {
    const st = ['nova', 'aprendendo', 'revisão', 'reaprendendo'][c.fsrs.state];
    const when = c.fsrs.state === 0 ? 'nova' : 'em ' + fmtIv(c.fsrs.due.getTime() - Date.now());
    return `<div class="item" data-id="${c.id}"><div><b>${c.type === 'noun' ? artHtml(c.article) + ' ' + esc(c.word) : esc(cardLabel(c))}</b>
      <div class="muted small">${esc(c.tr || c.back || c.extra || '')}</div></div>
      <div style="text-align:right"><span class="pill">${esc(c.deck)}</span><div class="muted small">${c.suspended ? '⏸ suspensa' : st + ' · ' + when}</div></div></div>`;
  }).join('');
  app.innerHTML = `<h1>Cartas <span class="muted small">(${db.cards.length})</span></h1>
    <div class="row"><button class="btn primary" id="add">＋ Nova carta</button><button class="btn" id="bulk">📋 Em massa</button></div>
    <input class="search" id="q" type="search" placeholder="Buscar…" value="${esc(filter)}" style="margin-top:12px">
    <div class="list">${items || '<p class="muted empty">Nada encontrado.</p>'}</div>`;
  $('#add').onclick = () => editor(null); $('#bulk').onclick = bulkSheet;
  $('#q').oninput = e => { filter = e.target.value; const pos = e.target.selectionStart; renderCards(); const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); };
  $$('.item').forEach(el => el.onclick = () => editor(byId(el.dataset.id)));
}
function sheet(html) {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="sheet">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) m.remove(); }); document.body.appendChild(m); return m;
}
function editor(c) {
  const isNew = !c; const cur = c || { type: 'noun', deck: lastDeck(), article: 'der' };
  const decks = [...new Set(db.cards.map(x => x.deck))];
  const fields = t => t === 'noun' ? `
      <label>Artigo</label><select id="f-art">${['der', 'die', 'das'].map(a => `<option ${cur.article === a ? 'selected' : ''}>${a}</option>`).join('')}</select>
      <label>Palavra (sem artigo)</label><input id="f-word" value="${esc(cur.word)}" autocapitalize="sentences"><div class="tag-sig" id="sig"></div>
      <label>Tradução</label><input id="f-tr" value="${esc(cur.tr)}">
      <label>Frase de exemplo</label><input id="f-ex" value="${esc(cur.ex)}">`
    : t === 'cloze' ? `
      <label>Frase com lacuna — use {{resposta}}</label><textarea id="f-text">${esc(cur.text)}</textarea>
      <label>Tradução / dica (opcional)</label><input id="f-extra" value="${esc(cur.extra)}">`
    : `<label>Frente</label><textarea id="f-front">${esc(cur.front)}</textarea><label>Verso</label><textarea id="f-back">${esc(cur.back)}</textarea>`;
  const m = sheet(`<h1>${isNew ? 'Nova carta' : 'Editar carta'}</h1>
    <label>Tipo</label><select id="f-type" ${isNew ? '' : 'disabled'}><option value="noun" ${cur.type === 'noun' ? 'selected' : ''}>Substantivo (artigo + palavra)</option>
      <option value="cloze" ${cur.type === 'cloze' ? 'selected' : ''}>Lacuna (cloze)</option><option value="basic" ${cur.type === 'basic' ? 'selected' : ''}>Frente e verso</option></select>
    <div id="fields">${fields(cur.type)}</div>
    <label>Baralho</label><input id="f-deck" list="decks" value="${esc(cur.deck)}"><datalist id="decks">${decks.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="ok">Salvar</button><button class="btn" id="cancel">Cancelar</button></div>
    ${isNew ? '' : `<div class="row" style="margin-top:10px"><button class="btn" id="susp">${c.suspended ? '▶︎ Reativar' : '⏸ Suspender'}</button><button class="btn danger" id="del">🗑 Apagar</button></div>`}`);
  const wire = () => {
    const w = $('#f-word', m); if (w) { const upd = () => { const s = suggestArticle(w.value); $('#sig', m).innerHTML = s ? `Sinal: <b>-${esc(s.e)}</b> → <span class="${s.art}">${s.art}</span>${(s.e === 'e' || s.e === 'er') ? ' (tendência, não regra)' : ''}` : ''; }; w.oninput = upd; upd(); }
  };
  wire();
  $('#f-type', m).onchange = e => { cur.type = e.target.value; $('#fields', m).innerHTML = fields(cur.type); wire(); };
  $('#cancel', m).onclick = () => m.remove();
  $('#ok', m).onclick = () => {
    const v = id => ($('#' + id, m)?.value || '').trim(); const t = $('#f-type', m).value; const data = { type: t, deck: v('f-deck') || 'Geral' };
    if (t === 'noun') { Object.assign(data, { article: v('f-art'), word: v('f-word'), tr: v('f-tr'), ex: v('f-ex') }); if (!data.word) return toast('Falta a palavra'); }
    else if (t === 'cloze') { Object.assign(data, { text: v('f-text'), extra: v('f-extra') }); if (!clozeAnswers(data.text).length) return toast('Use {{resposta}} na frase'); }
    else { Object.assign(data, { front: v('f-front'), back: v('f-back') }); if (!data.front || !data.back) return toast('Preencha frente e verso'); }
    if (isNew) db.cards.push(newCard(data)); else Object.assign(c, data);
    save(); m.remove(); localStorage.setItem('lastDeck', data.deck); toast(isNew ? 'Carta criada' : 'Salva'); render();
  };
  $('#susp', m)?.addEventListener('click', () => { c.suspended = !c.suspended; save(); m.remove(); render(); });
  $('#del', m)?.addEventListener('click', () => { if (confirm('Apagar esta carta?')) { db.cards = db.cards.filter(x => x !== c); save(); m.remove(); render(); } });
}
const lastDeck = () => localStorage.getItem('lastDeck') || 'Geral';
function bulkSheet() {
  const m = sheet(`<h1>Adicionar em massa</h1>
    <p class="muted small">Uma carta por linha. Formatos:<br>• <b>der Zug ; trem · train</b> (substantivo)<br>• <b>Ich {{bin}} müde ; Eu estou cansado</b> (lacuna)<br>• <b>frente ; verso</b> (comum)</p>
    <textarea id="bt" style="min-height:180px" placeholder="der Bahnhof ; estação&#10;die Reise ; viagem"></textarea>
    <label>Baralho</label><input id="bd" value="${esc(lastDeck())}">
    <div class="row" style="margin-top:14px"><button class="btn primary" id="ok">Adicionar</button><button class="btn" id="cancel">Cancelar</button></div>`);
  $('#cancel', m).onclick = () => m.remove();
  $('#ok', m).onclick = () => {
    const deck = $('#bd', m).value.trim() || 'Geral'; let n = 0;
    for (const line of $('#bt', m).value.split('\n')) {
      const [a, ...rest] = line.split(/\s*;\s*|\t/); const b = rest.join(' ; '); if (!a.trim()) continue;
      const nm = a.trim().match(/^(der|die|das)\s+(\S.*)$/i);
      if (a.includes('{{')) db.cards.push(newCard({ type: 'cloze', text: a.trim(), extra: b, deck }));
      else if (nm && b) db.cards.push(newCard({ type: 'noun', article: nm[1].toLowerCase(), word: nm[2], tr: b, ex: '', deck }));
      else if (b) db.cards.push(newCard({ type: 'basic', front: a.trim(), back: b, deck }));
      else continue; n++;
    }
    save(); m.remove(); toast(n + ' cartas adicionadas'); localStorage.setItem('lastDeck', deck); render();
  };
}

/* ---------- Stats ---------- */
function renderStats() {
  const now = Date.now(); const total = db.cards.length;
  const cnt = [0, 0, 0, 0]; let mature = 0; db.cards.forEach(c => { cnt[c.fsrs.state]++; if (c.fsrs.state === 2 && c.fsrs.stability >= 21) mature++; });
  const since = dkey(new Date(now - 29 * 86400000)); const recent = db.logs.filter(l => l.d >= since && l.st !== 0);
  const ret = recent.length ? Math.round(recent.filter(l => l.r > 1).length / recent.length * 100) : null;
  const days = []; for (let i = 6; i >= 0; i--) { const d = new Date(now - i * 86400000); days.push({ k: dkey(d), l: ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][d.getDay()] }); }
  const vals = days.map(d => db.logs.filter(l => l.d === d.k).length); const max = Math.max(1, ...vals);
  const fut = []; for (let i = 0; i < 7; i++) { const a = new Date(); a.setDate(a.getDate() + i); a.setHours(23, 59, 59, 999); const b = new Date(a); b.setDate(b.getDate() - 1);
    fut.push(db.cards.filter(c => !c.suspended && c.fsrs.state !== 0 && (i === 0 ? c.fsrs.due <= a : (c.fsrs.due > b && c.fsrs.due <= a))).length); }
  const fmax = Math.max(1, ...fut);
  app.innerHTML = `<h1>Estatísticas</h1>
    <div class="hero"><div><b>${total}</b><span class="muted small">cartas</span></div><div><b>${ret === null ? '–' : ret + '%'}</b><span class="muted small">retenção 30d</span></div><div><b>${mature}</b><span class="muted small">maduras</span></div></div>
    <h2>Revisões nos últimos 7 dias</h2><div class="card"><div class="chart" style="margin-bottom:22px">${vals.map((v, i) => `<div style="height:${Math.max(4, v / max * 100)}%"><span>${days[i].l}</span></div>`).join('')}</div></div>
    <h2>Previsão para os próximos 7 dias</h2><div class="card"><div class="chart" style="margin-bottom:22px">${fut.map((v, i) => `<div style="height:${Math.max(4, v / fmax * 100)}%;background:var(--good)"><span>${i === 0 ? 'hoje' : '+' + i}</span></div>`).join('')}</div></div>
    <h2>Estados</h2><div class="card small">Novas: <b>${cnt[0]}</b> · Aprendendo: <b>${cnt[1]}</b> · Revisão: <b>${cnt[2]}</b> · Reaprendendo: <b>${cnt[3]}</b><br>Total de respostas: <b>${db.logs.length}</b> · Sequência: <b>${streak()}</b> dia(s)</div>`;
}

/* ---------- Ajustes ---------- */
function renderSettings() {
  const s = db.settings;
  app.innerHTML = `<h1>Ajustes</h1>
    <div class="card"><label style="margin-top:0">Retenção desejada: <b id="rv">${Math.round(s.retention * 100)}%</b></label>
      <input type="range" id="ret" min="0.7" max="0.97" step="0.01" value="${s.retention}"><div class="muted small">Maior = revisa mais vezes e esquece menos. 90% é o padrão do FSRS.</div>
      <label>Cartas novas por dia</label><input type="number" id="npd" min="0" max="200" value="${s.newPerDay}">
      <label>Máximo de revisões por dia</label><input type="number" id="rpd" min="10" max="2000" value="${s.reviewsPerDay}">
      <label>Tamanho do sprint (cartas)</label><input type="number" id="spr" min="3" max="100" value="${s.sprint}">
      <label>Áudio automático ao mostrar a resposta</label><select id="aa"><option value="1" ${s.autoAudio ? 'selected' : ''}>Ligado</option><option value="0" ${s.autoAudio ? '' : 'selected'}>Desligado</option></select>
      <label>Variação aleatória nos intervalos (fuzz)</label><select id="fz"><option value="1" ${s.fuzz ? 'selected' : ''}>Ligada</option><option value="0" ${s.fuzz ? '' : 'selected'}>Desligada</option></select></div>
    <h2>Backup</h2><div class="card"><p class="muted small" style="margin-top:0">Seus dados ficam só neste aparelho. Exporte de vez em quando e guarde o arquivo no iCloud ou Arquivos.</p>
      <div class="row"><button class="btn primary" id="exp">⬆︎ Exportar</button><button class="btn" id="imp">⬇︎ Importar</button></div><input type="file" id="file" accept="application/json,.json" hidden></div>
    <h2>Áudio</h2><div class="card"><button class="btn block" id="test">🔊 Testar voz alemã</button><div class="muted small" id="vinfo" style="margin-top:6px">${deVoice ? 'Voz: ' + esc(deVoice.name) : 'Nenhuma voz alemã encontrada. Instale em Ajustes do iPhone → Acessibilidade → Conteúdo Falado → Vozes.'}</div></div>
    <h2>Perigo</h2><div class="card"><button class="btn danger block" id="reset">Apagar todos os dados</button></div>
    <p class="muted small" style="text-align:center">Algoritmo FSRS via ts-fsrs (MIT)</p>`;
  const bind = (id, key, fn) => $('#' + id).onchange = e => { s[key] = fn(e.target.value); save(); mkSched(); };
  $('#ret').oninput = e => { $('#rv').textContent = Math.round(e.target.value * 100) + '%'; };
  bind('ret', 'retention', Number); bind('npd', 'newPerDay', v => Math.max(0, +v | 0)); bind('rpd', 'reviewsPerDay', v => Math.max(10, +v | 0));
  bind('spr', 'sprint', v => Math.max(3, +v | 0)); bind('aa', 'autoAudio', v => v === '1'); bind('fz', 'fuzz', v => v === '1');
  $('#test').onclick = () => speak('Guten Tag! Ich lerne Deutsch.');
  $('#exp').onclick = exportData; $('#imp').onclick = () => $('#file').click();
  $('#file').onchange = e => importData(e.target.files[0]);
  $('#reset').onclick = () => { if (confirm('Apagar TODAS as cartas e o histórico? Isso não dá para desfazer.') && confirm('Tem certeza? Exporte um backup antes se quiser.')) { db = defaults(); save(); mkSched(); toast('Dados apagados'); go('home'); } };
}
async function exportData() {
  const name = `alemao-fsrs-${dkey(new Date())}.json`; const blob = new Blob([JSON.stringify(db)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return toast('Backup pronto'); } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Backup baixado');
}
async function importData(file) {
  if (!file) return;
  try {
    const d = JSON.parse(await file.text()); if (!Array.isArray(d.cards)) throw new Error('formato');
    const merge = confirm(`Arquivo com ${d.cards.length} cartas.\n\nOK = MESCLAR com o que você já tem\nCancelar = escolher outra opção`);
    if (merge) { const have = new Set(db.cards.map(c => c.id)); const add = d.cards.filter(c => !have.has(c.id)).map(revive); db.cards.push(...add); const hl = new Set(db.logs.map(l => l.id + l.t)); db.logs.push(...(d.logs || []).filter(l => !hl.has(l.id + l.t))); save(); toast(add.length + ' cartas novas'); }
    else if (confirm('SUBSTITUIR tudo pelo conteúdo do arquivo?')) { db = { ...defaults(), ...d, settings: { ...defaults().settings, ...d.settings } }; db.cards.forEach(revive); save(); mkSched(); toast('Dados restaurados'); }
    render();
  } catch (e) { toast('Arquivo inválido'); }
}

/* ---------- início ---------- */
render();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
window.__app = { get db() { return db; }, sched: () => sched };
})();
