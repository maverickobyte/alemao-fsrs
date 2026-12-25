/* Alemão FSRS — app de flashcards pessoal. Sem servidor: tudo fica no aparelho. */
(() => {
'use strict';
const F = window.FSRS;
const KEY = 'fsrs-de-v1';
const DAY = 86400000;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const dkey = d => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const RECOVERY_N = 15, BACKLOG_AT = 25;

/* ---------- dados ---------- */
const defaults = () => ({ v: 2, cards: [], logs: [], seeded: false,
  settings: { retention: 0.9, newPerDay: 10, reviewsPerDay: 200, autoAudio: true, sprint: 10, fuzz: true, typeMode: true, minGoal: 5, theme: 'auto', lang: 'en', nounMode: 'auto' } });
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
  catch (e) { if (storageOk) { storageOk = false; toast('Não consegui salvar. Faça um backup.'); } }
}
let sched;
function mkSched() { sched = F.fsrs(F.generatorParameters({ request_retention: +db.settings.retention, enable_fuzz: !!db.settings.fuzz })); }
mkSched();
function applyTheme() { const t = db.settings.theme || 'auto'; const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }
/* traduções: "inglês | português" no mesmo campo; o ajuste escolhe qual mostrar */
function tl(s) { const p = String(s ?? '').split(' | '); if (p.length < 2) return s ?? ''; const l = db.settings.lang; return l === 'pt' ? p[1] : l === 'both' ? p[0] + ' · ' + p[1] : p[0]; }
/* nunca mostra a resposta da lacuna dentro da dica */
function maskLeak(text, answers) {
  let t = String(text ?? '');
  try { for (const a of answers) t = t.replace(new RegExp('(?<![\\p{L}])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}])', 'giu'), '…'); } catch (e) {}
  return t.replace(/\s*\(\s*[…\s]*\)/g, '').trim();
}
const TYPE_LABEL = { noun: 'Substantivo', cloze: 'Lacuna', audio: 'Áudio', basic: 'Carta' };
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
function speak(text, rate = 0.9) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'de-DE'; if (deVoice) u.voice = deVoice; u.rate = rate;
  speechSynthesis.speak(u);
}

/* ---------- correção das respostas digitadas ---------- */
const norm = s => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ');
const translit = s => s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss');
const strip = s => s.replace(/[.,!?;:"'„“”()\-–—]/g, '').replace(/\s+/g, ' ').trim();
function grade(typed, expected, loose) {
  let t = norm(typed), e = norm(expected);
  if (loose) { t = strip(t); e = strip(e); }
  if (t === e) return 'exact';
  if (t.toLowerCase() === e.toLowerCase() || translit(t).toLowerCase() === translit(e).toLowerCase()) return 'near';
  return 'wrong';
}
function gradeNoun(typed, c) {
  const t = norm(typed), exp = `${c.article} ${c.word}`;
  if (t === exp) return { g: 'exact' };
  const m = t.match(/^(der|die|das)\s+(.+)$/i);
  if (m) {
    const art = m[1].toLowerCase(), wr = grade(m[2], c.word);
    if (art !== c.article) return { g: 'wrong', msg: `Artigo errado: é “${c.article}”` };
    if (wr === 'exact') return { g: 'exact' };
    if (wr === 'near') return { g: 'near', msg: 'Quase: confira maiúscula e tremas (ä ö ü ß)' };
    return { g: 'wrong' };
  }
  const wr = grade(t, c.word);
  return wr === 'wrong' ? { g: 'wrong' } : { g: 'near', msg: 'Faltou o artigo!' };
}
const worst = gs => gs.includes('wrong') ? 'wrong' : gs.includes('near') ? 'near' : 'exact';
// marca em verde/vermelho os caracteres digitados (maior subsequência comum com o esperado)
function markTyped(t, e) {
  const n = t.length, m = e.length, dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = t[i] === e[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ok = new Set(); let i = 0, j = 0;
  while (i < n && j < m) { if (t[i] === e[j]) { ok.add(i); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return [...t].map((ch, k) => `<span class="${ok.has(k) ? 'tok' : 'tbad'}">${esc(ch)}</span>`).join('') || '<span class="muted">(vazio)</span>';
}

/* ---------- agenda / filas ---------- */
const endOfDay = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
const logsOn = k => db.logs.filter(l => l.d === k);
function newDoneToday() { return logsOn(dkey(new Date())).filter(l => l.st === 0).length; }
function newLeft() { return Math.max(0, db.settings.newPerDay - newDoneToday()); }
function buckets(deck) {
  const now = Date.now(), soon = now + 20 * 60000, eod = endOfDay().getTime();
  const learn = [], rev = [], nw = [];
  for (const c of db.cards) {
    if (c.suspended || c.todo || (deck && c.deck !== deck)) continue;
    const s = c.fsrs.state, due = c.fsrs.due.getTime();
    if (s === 0) nw.push(c);
    else if (s === 1 || s === 3) { if (due <= soon) learn.push(c); }
    else if (due <= eod) rev.push(c);
  }
  return { learn, rev, nw: nw.slice(0, newLeft()), newTotal: nw.length };
}
function buildQueue(deck, mode) {
  const b = buckets(deck);
  if (mode === 'recovery') {
    const rev = [...b.rev].sort((x, y) => x.fsrs.due - y.fsrs.due).slice(0, RECOVERY_N);
    return [...shuffle(b.learn), ...shuffle(rev)].map(c => c.id);
  }
  if (mode === 'extra') {
    const extraNew = db.cards.filter(c => !c.suspended && !c.todo && c.fsrs.state === 0).slice(0, 5);
    const ahead = db.cards.filter(c => !c.suspended && !c.todo && c.fsrs.state === 2 && c.fsrs.due.getTime() > endOfDay().getTime())
      .sort((x, y) => x.fsrs.due - y.fsrs.due).slice(0, 5);
    return shuffle([...extraNew, ...ahead]).map(c => c.id);
  }
  let q = [...shuffle(b.learn), ...shuffle(b.rev).slice(0, db.settings.reviewsPerDay), ...b.nw].map(c => c.id);
  if (mode === 'sprint') q = q.slice(0, db.settings.sprint);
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
const artHtml = a => a ? `<span class="${esc(a)}">${esc(a)}</span>` : '<span class="muted">?</span>';
const CLOZE = /\{\{(?:c\d+::)?(.+?)(?:::(.+?))?\}\}/g;
const clozeAnswers = t => [...t.matchAll(CLOZE)].map(m => m[1]);
function sideHtml(c, shown) {
  if (c.type === 'noun') {
    if (!shown) return nounChoose(c) ? `<div class="a">${esc(c.word)}</div><div class="hint">${esc(tl(c.tr))}</div><div class="hint">Qual é o artigo?</div>` : `<div class="q">${esc(tl(c.tr))}</div><div class="hint">Qual é o artigo e a palavra?</div>`;
    const ex = c.ex ? `<div class="ex">${esc(c.ex)}</div>` : '';
    const sig = suggestArticle(c.word); const sigTxt = sig ? `<div class="hint">Sinal: -${esc(sig.e)} → ${esc(sig.art)}${sig.art !== c.article ? ' (exceção!)' : ''}</div>` : '';
    return `<div class="q muted" style="font-size:1.1rem">${esc(tl(c.tr))}</div><div class="a">${artHtml(c.article)} ${esc(c.word)}</div>${sigTxt}${ex}`;
  }
  if (c.type === 'cloze') {
    const front = esc(c.text).replace(CLOZE, (m, a, h) => `<span class="cloze">${h ? esc(h) : '…'}</span>`);
    const back = esc(c.text).replace(CLOZE, (m, a) => `<span class="cloze-ans">${a}</span>`);
    const ex0 = c.extra ? (shown ? c.extra : maskLeak(c.extra, clozeAnswers(c.text))) : ''; const extra = ex0 ? `<div class="hint">${esc(tl(ex0))}</div>` : '';
    return `<div class="q">${shown ? back : front}</div>${extra}`;
  }
  if (c.type === 'audio') {
    return shown ? `<div class="a" style="font-size:1.6rem">${esc(c.text)}</div>${c.tr ? `<div class="hint">${esc(tl(c.tr))}</div>` : ''}`
      : `<div class="q">Ouça a frase</div><div class="hint">Depois escreva o que ouviu</div>`;
  }
  return `<div class="q">${esc(c.front)}</div>${shown ? `<div class="a" style="font-size:1.5rem;margin-top:6px">${esc(c.back)}</div>` : ''}`;
}
function speakText(c) {
  if (c.type === 'noun') return `${c.article} ${c.word}. ${c.ex || ''}`;
  if (c.type === 'cloze') return c.text.replace(CLOZE, (m, a) => a);
  if (c.type === 'audio') return c.text;
  return '';
}
function cardLabel(c) {
  if (c.type === 'noun') return `${c.article || '?'} ${c.word}`;
  if (c.type === 'cloze') return c.text.replace(CLOZE, (m, a) => `[${a}]`);
  if (c.type === 'audio') return 'Áudio: ' + c.text;
  return c.front;
}

/* ---------- navegação ---------- */
let view = 'home', S = null, undoSnap = null, filter = '';
const app = $('#app');
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400); }
function go(v) { view = v; render(); window.scrollTo(0, 0); }
function render() {
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  document.body.classList.toggle('studying', !!S);
  fab();
  if (S) return renderStudy();
  ({ home: renderHome, cards: renderCards, stats: renderStats, settings: renderSettings })[view]();
}
function fab() {
  let b = $('#fab');
  if (!b) { b = document.createElement('button'); b.id = 'fab'; b.setAttribute('aria-label', 'Anotar rápido'); b.textContent = '+'; b.onclick = quickAdd; document.body.appendChild(b); }
  b.style.display = (!S && (view === 'home' || view === 'cards')) ? 'block' : 'none';
}
$('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.view); });

/* ---------- sequência com folga ---------- */
function dayDone(k) { return logsOn(k).length >= db.settings.minGoal; }
function streak() {
  const d = new Date(); let n = 0, sinceFreeze = 7, freezes = 0;
  if (!dayDone(dkey(d))) d.setDate(d.getDate() - 1); // hoje ainda pode ser cumprido
  for (let guard = 0; guard < 3650; guard++) {
    const k = dkey(d);
    if (dayDone(k)) { n++; sinceFreeze++; }
    else {
      const prev = new Date(d); prev.setDate(prev.getDate() - 1);
      if (sinceFreeze >= 7 && dayDone(dkey(prev))) { freezes++; sinceFreeze = 0; } else break;
    }
    d.setDate(d.getDate() - 1);
  }
  return { n, freezes };
}

/* ---------- Hoje ---------- */
function renderHome() {
  const all = buckets(null); const goal = db.settings.minGoal;
  const deckNames = [...new Set(db.cards.filter(c => !c.todo).map(c => c.deck))].sort((a, b) => a.localeCompare(b));
  const today = dkey(new Date()); const doneToday = logsOn(today).length;
  const dueTotal = all.learn.length + all.rev.length + all.nw.length;
  const st = streak(); const todo = db.cards.filter(c => c.todo);
  const lastLog = db.logs.length ? db.logs[db.logs.length - 1].d : null;
  const away = lastLog ? Math.round((new Date(today) - new Date(lastLog)) / DAY) : 0;
  const backlog = all.rev.length > BACKLOG_AT;
  const z = v => v ? '' : ' z';
  const decks = deckNames.map(n => {
    const b = buckets(n); const total = db.cards.filter(c => c.deck === n && !c.todo).length;
    return `<div class="deck" data-deck="${esc(n)}"><div><div class="name">${esc(n)}</div><div class="sub">${total} cartas</div></div><span class="c-new${z(b.nw.length)}">${b.nw.length}</span><span class="c-learn${z(b.learn.length)}">${b.learn.length}</span><span class="c-due${z(b.rev.length)}">${b.rev.length}</span></div>`;
  }).join('');
  const pct = Math.min(100, Math.round(doneToday / goal * 100));
  const mainLabel = dueTotal === 0 ? 'Nada pendente' : backlog ? `Recuperar (${RECOVERY_N} cartas)` : `Começar (${Math.min(db.settings.sprint, dueTotal)} cartas)`;
  app.innerHTML = `<h1>Hoje <small>Heute</small></h1>
    <div class="card goal"><div class="goal-top"><div class="txt">${doneToday >= goal ? '<span class="stamp">PÜNKTLICH</span> <span class="muted small">Meta cumprida. O resto é bônus.</span>' : `<b>${doneToday}</b> de ${goal} cartas para a meta de hoje`}</div>
      <div class="serie">Série <span class="flap">${st.n}</span>${st.freezes ? ` <span>pausa ${st.freezes}</span>` : ''}</div></div>
      <div class="bar"><i style="width:${pct}%"></i></div></div>
    ${backlog ? `<div class="card banner">${away >= 2 ? 'Bem-vindo de volta! ' : ''}Você tem <b>${all.rev.length}</b> revisões acumuladas. Sem pressa: comece pelas <b>${RECOVERY_N} mais urgentes</b>.
      <div class="row" style="margin-top:10px"><button class="btn small" id="spread">Espalhar o resto (7 dias)</button></div></div>` : ''}
    <button class="btn primary block big" id="go-main" ${dueTotal === 0 ? 'disabled' : ''}>${mainLabel}</button>
    <div class="row" style="margin-top:8px"><button class="btn" id="go-all">Estudar tudo (${dueTotal})</button>${dueTotal === 0 && doneToday < goal ? '<button class="btn" id="go-extra">Estudo extra (5)</button>' : ''}</div>
    ${todo.length ? `<div class="card todo" id="todo"><b>${todo.length}</b> ${todo.length === 1 ? 'carta' : 'cartas'} para completar <span class="muted small">(toque para abrir)</span></div>` : ''}
    <h2>Baralhos <small>Abfahrt</small></h2>
    ${decks ? `<div class="board"><div class="board-head"><span>Baralho</span><span>Novas</span><span>Apr.</span><span>Rev.</span></div>${decks}</div>` : `<div class="card empty"><p>Nenhuma carta ainda.</p><button class="btn primary" id="seed">Carregar ${window.SEED.nouns.length + window.SEED.clozes.length + window.SEED.basics.length} cartas iniciais</button></div>`}
    ${db.cards.length && !db.seeded ? `<button class="btn block" id="seed" style="margin-top:8px">Adicionar cartas iniciais</button>` : ''}`;
  $('#go-main')?.addEventListener('click', () => startStudy(null, backlog ? 'recovery' : 'sprint'));
  $('#go-all')?.addEventListener('click', () => startStudy(null, 'all'));
  $('#go-extra')?.addEventListener('click', () => startStudy(null, 'extra'));
  $('#spread')?.addEventListener('click', spreadBacklog);
  $('#todo')?.addEventListener('click', () => editor(todo[0]));
  $('#seed')?.addEventListener('click', () => { toast(seedDeck() + ' cartas adicionadas'); render(); });
  $$('.deck[data-deck]').forEach(el => el.addEventListener('click', () => startStudy(el.dataset.deck, 'all')));
}
function spreadBacklog() {
  const rev = buckets(null).rev.sort((x, y) => x.fsrs.due - y.fsrs.due).slice(RECOVERY_N);
  if (!rev.length) return;
  if (!confirm(`Adiar ${rev.length} revisões para os próximos 7 dias? O FSRS leva em conta o atraso, então nada se perde.`)) return;
  rev.forEach(c => { c.fsrs.due = new Date(Date.now() + (1 + Math.random() * 6) * DAY); }); save(); toast('Fila aliviada'); render();
}

/* ---------- Estudo ---------- */
function startStudy(deck, mode) {
  const q = buildQueue(deck, mode);
  if (!q.length) return toast('Nada para estudar agora');
  S = { q, i: 0, shown: false, result: null, n: 0, again: 0, t0: Date.now(), total: q.length, deck, mode };
  undoSnap = null; render();
}
/* substantivo: palavras novas = ver a palavra alemã e escolher o artigo; quando já está firme, produzir (traduzir → alemão) */
function nounChoose(c) {
  if (c.type !== 'noun' || !c.article) return false;
  const m = db.settings.nounMode || 'auto'; if (m === 'choose') return true; if (m === 'type') return false;
  return !(c.fsrs.state === 2 && c.fsrs.stability >= 10);
}
const needsTyping = c => db.settings.typeMode && !nounChoose(c) && (c.type === 'noun' || c.type === 'cloze' || c.type === 'audio');
function typingHtml(c) {
  const n = c.type === 'cloze' ? clozeAnswers(c.text).length : 1;
  const ph = c.type === 'noun' ? 'ex.: der Zug' : c.type === 'audio' ? 'o que você ouviu…' : 'lacuna';
  const inputs = Array.from({ length: n }, (_, i) => `<input class="ti" id="ti${i}" placeholder="${n > 1 ? ph + ' ' + (i + 1) : ph}" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="done">`).join('');
  return `<div class="typing">${inputs}<div class="keys">${['ä', 'ö', 'ü', 'ß'].map(k => `<button type="button" class="key" data-ch="${k}">${k}</button>`).join('')}</div></div>`;
}
function feedbackHtml(c) {
  const r = S.result; if (!r) return '';
  const head = { exact: 'Certo', near: 'Quase', wrong: 'Ainda não' }[r.g];
  const rows = (r.rows || []).map(x => `<div class="fb-row"><div class="muted small">você escreveu</div><div class="mono">${markTyped(x.typed, x.expected)}</div>${x.typed === x.expected ? '' : `<div class="muted small">esperado</div><div class="mono tok">${esc(x.expected)}</div>`}</div>`).join('');
  return `<div class="fb ${r.g}"><b>${head}</b>${r.msg ? ' · ' + esc(r.msg) : ''}${rows}</div>`;
}
function renderStudy() {
  if (S.i >= S.q.length) return renderDone();
  const c = byId(S.q[S.i]); const typing = needsTyping(c);
  const pct = Math.round(S.i / S.total * 100);
  const sug = S.result ? { exact: 3, near: 2, wrong: 1 }[S.result.g] : 0;
  let bottom;
  if (S.shown) {
    const r = sched.repeat(c.fsrs, new Date()); const now = Date.now();
    const lab = k => fmtIv(r[k].card.due.getTime() - now);
    bottom = `<div class="rates"><button class="r1 ${sug === 1 ? 'sug' : ''}" data-r="1">Errei<small>${lab(1)}</small></button><button class="r2 ${sug === 2 ? 'sug' : ''}" data-r="2">Difícil<small>${lab(2)}</small></button>
      <button class="r3 ${sug === 3 ? 'sug' : ''}" data-r="3">Bom<small>${lab(3)}</small></button><button class="r4" data-r="4">Fácil<small>${lab(4)}</small></button></div>`;
  } else if (nounChoose(c)) bottom = `<div class="artbtns"><button class="artbtn der" data-a="der">der</button><button class="artbtn die" data-a="die">die</button><button class="artbtn das" data-a="das">das</button></div>`;
  else if (typing) bottom = `<div class="row"><button class="btn primary show" id="chk">Verificar</button><button class="btn show" id="giveup" style="flex:.6">Não sei</button></div>`;
  else bottom = `<button class="btn primary show block" id="show">Mostrar resposta</button>`;
  const sndOff = !S.shown && c.type !== 'audio' && !nounChoose(c);
  const audioBtns = c.type === 'audio' && !S.shown ? `<div class="row"><button class="btn" id="play">Ouvir</button><button class="btn" id="slow">Devagar</button></div>` : '';
  app.innerHTML = `<div class="study"><div class="top"><button class="iconbtn" id="x" aria-label="Sair"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    <div class="bar"><i style="width:${pct}%"></i></div><span class="muted small">${S.i + 1}/${S.total}</span>
    <button class="iconbtn${sndOff ? ' off' : ''}" id="snd" aria-label="Ouvir"><svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 8c1.5 1.2 1.5 6.8 0 8M20 5c3 3 3 11 0 14"/></svg></button></div>
    <div class="stage" id="stage"><div class="tk-head"><span>${TYPE_LABEL[c.type]}</span><span>${esc(c.deck)}</span></div>${sideHtml(c, S.shown)}${audioBtns}${typing && !S.shown ? typingHtml(c) : ''}${S.shown ? feedbackHtml(c) : ''}</div>
    ${bottom}
    <div class="row" style="margin-top:8px"><button class="btn small" id="undo" ${undoSnap ? '' : 'disabled'}>Desfazer</button><button class="btn small" id="susp">Suspender</button></div></div>`;
  $('#x').onclick = () => { S = null; render(); };
  $('#snd').onclick = () => { if (sndOff) return toast('O áudio toca depois de responder'); if (!S.shown && nounChoose(c)) return speak(c.word); speak(speakText(c) || c.back || c.front); };
  $('#play')?.addEventListener('click', () => speak(c.text)); $('#slow')?.addEventListener('click', () => speak(c.text, 0.55));
  $('#show')?.addEventListener('click', reveal);
  $$('.artbtn').forEach(b => b.addEventListener('click', () => chooseArt(b.dataset.a)));
  $('#chk')?.addEventListener('click', () => check(false)); $('#giveup')?.addEventListener('click', () => check(true));
  $$('.ti').forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(false); } }));
  let last = $('#ti0'); $$('.ti').forEach(i => i.addEventListener('focus', () => { last = i; }));
  $$('.key').forEach(k => k.addEventListener('mousedown', e => e.preventDefault()));
  $$('.key').forEach(k => k.addEventListener('click', () => { const t = last || $('#ti0'); if (!t) return; const p = t.selectionStart ?? t.value.length; t.value = t.value.slice(0, p) + k.dataset.ch + t.value.slice(t.selectionEnd ?? p); t.focus(); t.setSelectionRange(p + 1, p + 1); }));
  $$('.rates button').forEach(b => b.onclick = () => rate(+b.dataset.r));
  $('#undo').onclick = undo;
  $('#susp').onclick = () => { c.suspended = true; save(); toast('Carta suspensa'); S.q.splice(S.i, 1); S.total--; S.shown = false; S.result = null; renderStudy(); };
  if (!S.shown && c.type === 'audio' && S.auto !== S.i + ':' + c.id) { S.auto = S.i + ':' + c.id; setTimeout(() => speak(c.text), 250); }
  if (!S.shown && typing && c.type !== 'audio') $('#ti0')?.focus();
}
function reveal() {
  if (!S || S.shown) return; S.shown = true; renderStudy();
  const c = byId(S.q[S.i]); if (db.settings.autoAudio && c.type !== 'basic') speak(speakText(c));
}
function check(giveUp) {
  const c = byId(S.q[S.i]); const typed = $$('.ti').map(i => norm(i.value)); let rows, g, msg = '';
  if (giveUp) { rows = []; g = 'wrong'; msg = 'Sem problema — veja a resposta e ela volta logo'; }
  else if (c.type === 'noun') { const r = gradeNoun(typed[0], c); g = r.g; msg = r.msg || ''; rows = [{ typed: typed[0], expected: `${c.article} ${c.word}` }]; }
  else if (c.type === 'cloze') { const ans = clozeAnswers(c.text); const gs = ans.map((a, i) => grade(typed[i], a)); g = worst(gs); rows = ans.map((a, i) => ({ typed: typed[i] || '', expected: a })); if (g === 'near') msg = 'Confira maiúscula e tremas'; }
  else { g = grade(typed[0], c.text, true); rows = [{ typed: typed[0], expected: c.text }]; if (g === 'near') msg = 'Confira maiúscula e tremas'; }
  S.result = { g, msg, rows }; S.shown = true; renderStudy();
  if (db.settings.autoAudio && c.type !== 'audio') speak(speakText(c));
}
function chooseArt(a) {
  const c = byId(S.q[S.i]); const ok = a === c.article;
  S.result = { g: ok ? 'exact' : 'wrong', msg: ok ? '' : `Era “${c.article}”, você escolheu “${a}”`, rows: [] }; S.shown = true; renderStudy();
  if (db.settings.autoAudio) speak(speakText(c));
}
function rate(r) {
  const c = byId(S.q[S.i]); const now = new Date();
  undoSnap = { id: c.id, fsrs: JSON.parse(JSON.stringify(c.fsrs)), logLen: db.logs.length, i: S.i, again: r === 1 };
  const res = sched.next(c.fsrs, now, r);
  db.logs.push({ id: c.id, r, t: now.toISOString(), d: dkey(now), st: c.fsrs.state });
  c.fsrs = res.card; save();
  S.n++; if (r === 1) S.again++;
  if (res.card.due.getTime() - now.getTime() < 10 * 60000) { S.q.push(c.id); S.total++; }
  S.i++; S.shown = false; S.result = null; renderStudy();
}
function undo() {
  if (!undoSnap) return; const c = byId(undoSnap.id);
  c.fsrs = revive({ fsrs: undoSnap.fsrs }).fsrs; db.logs.length = undoSnap.logLen; save();
  S.n--; if (undoSnap.again) S.again--;
  S.i = undoSnap.i; S.shown = true; S.result = null; undoSnap = null; renderStudy();
}
function renderDone() {
  const mins = Math.max(1, Math.round((Date.now() - S.t0) / 60000));
  const acc = S.n ? Math.round((S.n - S.again) / S.n * 100) : 0;
  const goal = db.settings.minGoal, done = logsOn(dkey(new Date())).length, st = streak();
  const more = buildQueue(null, 'sprint').length;
  app.innerHTML = `<div class="study"><div class="stage end"><div class="tk-head"><span>Fim da viagem</span><span>${S.n} respostas</span></div>
    <div class="plate">Endstation<small>Alle aussteigen</small></div>
    <div class="muted">${S.n} respostas · ${acc}% de acerto · ${mins} min</div><hr class="hr">
    <div>${done >= goal ? '<span class="stamp">PÜNKTLICH</span> Meta do dia cumprida' : `Faltam ${goal - done} para a meta de hoje`}</div><div class="muted small">Série: ${st.n} dia(s)</div></div>
    ${more ? '<button class="btn primary block" id="more">Mais um sprint</button><div style="height:8px"></div>' : ''}
    <button class="btn block" id="ok">Voltar</button></div>`;
  $('#ok').onclick = () => { S = null; go('home'); };
  $('#more')?.addEventListener('click', () => { S = null; startStudy(null, 'sprint'); });
}
document.addEventListener('keydown', e => {
  if (!S || S.i >= S.q.length || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (S.shown) rate(S.result ? { exact: 3, near: 2, wrong: 1 }[S.result.g] : 3); else if (needsTyping(byId(S.q[S.i]))) check(false); else if (nounChoose(byId(S.q[S.i]))) { /* escolha o artigo */ } else reveal(); }
  else if (S.shown && '1234'.includes(e.key)) rate(+e.key);
});

/* ---------- Anotar rápido (botão ＋) ---------- */
function quickAdd() {
  const m = sheet(`<h1>Anotar rápido <small>Notiz</small></h1>
    <label>Palavra (com ou sem artigo) ou uma frase</label>
    <input id="qa" placeholder="ex.: Zug, die Reise ou uma frase inteira" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false">
    <div class="tag-sig" id="qprev"></div><div id="chips" class="chips"></div>
    <label>Tradução (pode deixar para depois)</label><input id="qt" placeholder="opcional" autocorrect="off">
    <div class="row" style="margin-top:14px"><button class="btn primary" id="qs">Salvar</button><button class="btn" id="qc">Fechar</button></div>
    <div class="muted small" id="qlog" style="margin-top:8px"></div>`);
  let pick = -1; let count = 0;
  const parse = () => {
    const t = norm($('#qa', m).value); const w = t.split(' ').filter(Boolean);
    if (!w.length) return { kind: 'none' };
    if (w.length === 1 || (w.length === 2 && /^(der|die|das)$/i.test(w[0]))) {
      const given = w.length === 2 ? w[0].toLowerCase() : ''; const word = w[w.length - 1].replace(/[.,!?;:]/g, '');
      const sg = suggestArticle(word); return { kind: 'noun', word, article: given || (sg ? sg.art : ''), sig: !given && sg ? sg : null };
    }
    return { kind: 'sentence', t, words: w };
  };
  const refresh = () => {
    const p = parse(); const chips = $('#chips', m); chips.innerHTML = '';
    if (p.kind === 'noun') $('#qprev', m).innerHTML = p.article ? `Vai virar: ${artHtml(p.article)} <b>${esc(p.word)}</b>${p.sig ? ` <span class="muted">(sinal -${esc(p.sig.e)})</span>` : ''}` : `Sem sinal de artigo — fica em “para completar”.`;
    else if (p.kind === 'sentence') {
      $('#qprev', m).textContent = pick >= 0 ? 'Palavra da lacuna marcada. Toque de novo para desmarcar.' : 'Toque na palavra que vira lacuna (ou salve sem marcar para virar carta de áudio).';
      chips.innerHTML = p.words.map((x, i) => `<button type="button" class="chip ${i === pick ? 'on' : ''}" data-i="${i}">${esc(x)}</button>`).join('');
      $$('.chip', chips).forEach(b => b.onclick = () => { pick = pick === +b.dataset.i ? -1 : +b.dataset.i; refresh(); });
    } else $('#qprev', m).textContent = '';
  };
  $('#qa', m).addEventListener('input', () => { pick = -1; refresh(); });
  $('#qc', m).onclick = () => { m.remove(); render(); };
  $('#qs', m).onclick = () => {
    const p = parse(); const tr = norm($('#qt', m).value); const deck = lastDeck(); if (p.kind === 'none') return toast('Digite algo');
    if (p.kind === 'noun') db.cards.push(newCard({ type: 'noun', article: p.article, word: p.word, tr, ex: '', deck, todo: !(p.article && tr) }));
    else if (pick >= 0) { const w = p.words.slice(); const raw = w[pick]; const core = raw.replace(/^[^\wäöüßÄÖÜ]+|[^\wäöüßÄÖÜ]+$/g, ''); w[pick] = raw.replace(core, `{{${core}}}`); db.cards.push(newCard({ type: 'cloze', text: w.join(' '), extra: tr, deck })); }
    else db.cards.push(newCard({ type: 'audio', text: p.t, tr, deck }));
    save(); count++; $('#qa', m).value = ''; $('#qt', m).value = ''; pick = -1; refresh(); $('#qlog', m).textContent = `✓ ${count} salva(s) nesta sessão`; $('#qa', m).focus();
  };
  refresh(); setTimeout(() => $('#qa', m).focus(), 100);
}

/* ---------- Cartas ---------- */
function renderCards() {
  const f = filter.toLowerCase();
  const list = db.cards.filter(c => !f || (cardLabel(c) + ' ' + (c.tr || c.back || c.extra || '') + ' ' + c.deck).toLowerCase().includes(f))
    .sort((a, b) => (b.todo ? 1 : 0) - (a.todo ? 1 : 0) || b.created - a.created).slice(0, 300);
  const items = list.map(c => {
    const st = ['nova', 'aprendendo', 'revisão', 'reaprendendo'][c.fsrs.state];
    const when = c.fsrs.state === 0 ? 'nova' : 'em ' + fmtIv(c.fsrs.due.getTime() - Date.now());
    const icon = c.type === 'audio' ? '' : '';
    return `<div class="item" data-id="${c.id}"><div><b>${icon}${c.type === 'noun' ? artHtml(c.article) + ' ' + esc(c.word) : esc(cardLabel(c))}</b>
      <div class="muted small">${esc(tl(c.tr || c.back || c.extra || ''))}</div></div>
      <div style="text-align:right"><span class="pill">${esc(c.deck)}</span><div class="muted small">${c.todo ? 'completar' : c.suspended ? 'suspensa' : st + ' · ' + when}</div></div></div>`;
  }).join('');
  app.innerHTML = `<h1>Cartas <small>Karten · ${db.cards.length}</small></h1>
    <div class="row"><button class="btn primary" id="add">Nova carta</button><button class="btn" id="bulk">Em massa</button></div>
    <input class="search" id="q" type="search" placeholder="Buscar…" value="${esc(filter)}" style="margin-top:12px">
    <div class="list">${items || '<p class="muted empty">Nada encontrado.</p>'}</div>`;
  $('#add').onclick = () => editor(null); $('#bulk').onclick = bulkSheet;
  $('#q').oninput = e => { filter = e.target.value; const pos = e.target.selectionStart; renderCards(); const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); };
  $$('.item').forEach(el => el.onclick = () => editor(byId(el.dataset.id)));
}
function sheet(html) {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="sheet">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) { m.remove(); render(); } }); document.body.appendChild(m); return m;
}
function editor(c) {
  const isNew = !c; const cur = c || { type: 'noun', deck: lastDeck(), article: 'der' };
  const decks = [...new Set(db.cards.map(x => x.deck))];
  const fields = t => t === 'noun' ? `
      <label>Artigo</label><select id="f-art">${['', 'der', 'die', 'das'].map(a => `<option value="${a}" ${(cur.article || '') === a ? 'selected' : ''}>${a || '(ainda não sei)'}</option>`).join('')}</select>
      <label>Palavra (sem artigo)</label><input id="f-word" value="${esc(cur.word)}" autocapitalize="sentences"><div class="tag-sig" id="sig"></div>
      <label>Tradução</label><input id="f-tr" value="${esc(cur.tr)}">
      <label>Frase de exemplo</label><input id="f-ex" value="${esc(cur.ex)}">
      ${isNew ? '<label class="chk"><input type="checkbox" id="x-audio"> Também criar carta de áudio (ouvir e escrever)</label>' : ''}`
    : t === 'cloze' ? `
      <label>Frase com lacuna — use {{resposta}}</label><textarea id="f-text">${esc(cur.text)}</textarea>
      <label>Tradução / dica (opcional)</label><input id="f-extra" value="${esc(cur.extra)}">
      ${isNew ? '<label class="chk"><input type="checkbox" id="x-audio"> Também criar carta de áudio (ouvir e escrever)</label>' : ''}`
    : t === 'audio' ? `
      <label>Frase em alemão (será falada)</label><textarea id="f-atext">${esc(cur.text)}</textarea>
      <label>Tradução (opcional)</label><input id="f-atr" value="${esc(cur.tr)}">`
    : `<label>Frente</label><textarea id="f-front">${esc(cur.front)}</textarea><label>Verso</label><textarea id="f-back">${esc(cur.back)}</textarea>
      ${isNew ? '<label class="chk"><input type="checkbox" id="x-rev"> Também criar a carta inversa (verso → frente)</label>' : ''}`;
  const m = sheet(`<h1>${isNew ? 'Nova carta' : 'Editar carta'}</h1>
    <label>Tipo</label><select id="f-type" ${isNew ? '' : 'disabled'}><option value="noun" ${cur.type === 'noun' ? 'selected' : ''}>Substantivo (artigo + palavra)</option>
      <option value="cloze" ${cur.type === 'cloze' ? 'selected' : ''}>Lacuna (cloze)</option><option value="audio" ${cur.type === 'audio' ? 'selected' : ''}>Áudio (ouvir e escrever)</option><option value="basic" ${cur.type === 'basic' ? 'selected' : ''}>Frente e verso</option></select>
    <div id="fields">${fields(cur.type)}</div>
    <label>Baralho</label><input id="f-deck" list="decks" value="${esc(cur.deck)}"><datalist id="decks">${decks.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="ok">Salvar</button><button class="btn" id="cancel">Cancelar</button></div>
    ${isNew ? '' : `<div class="row" style="margin-top:10px"><button class="btn" id="susp">${c.suspended ? 'Reativar' : 'Suspender'}</button><button class="btn danger" id="del">Apagar</button></div>`}`);
  const wire = () => {
    const w = $('#f-word', m); if (w) { const upd = () => { const s = suggestArticle(w.value); $('#sig', m).innerHTML = s ? `Sinal: <b>-${esc(s.e)}</b> → <span class="${s.art}">${s.art}</span>${(s.e === 'e' || s.e === 'er') ? ' (tendência, não regra)' : ''}` : ''; }; w.oninput = upd; upd(); }
  };
  wire();
  $('#f-type', m).onchange = e => { cur.type = e.target.value; $('#fields', m).innerHTML = fields(cur.type); wire(); };
  $('#cancel', m).onclick = () => { m.remove(); render(); };
  $('#ok', m).onclick = () => {
    const v = id => ($('#' + id, m)?.value || '').trim(); const t = $('#f-type', m).value; const data = { type: t, deck: v('f-deck') || 'Geral' };
    const extras = [];
    if (t === 'noun') {
      Object.assign(data, { article: v('f-art'), word: v('f-word'), tr: v('f-tr'), ex: v('f-ex') }); if (!data.word) return toast('Falta a palavra');
      data.todo = !(data.article && data.tr);
      if ($('#x-audio', m)?.checked && !data.todo) extras.push({ type: 'audio', text: data.ex || `${data.article} ${data.word}`, tr: data.tr, deck: data.deck });
    } else if (t === 'cloze') {
      Object.assign(data, { text: v('f-text'), extra: v('f-extra') }); if (!clozeAnswers(data.text).length) return toast('Use {{resposta}} na frase');
      if ($('#x-audio', m)?.checked) extras.push({ type: 'audio', text: data.text.replace(CLOZE, (x, a) => a), tr: data.extra, deck: data.deck });
    } else if (t === 'audio') { Object.assign(data, { text: v('f-atext'), tr: v('f-atr') }); if (!data.text) return toast('Escreva a frase'); }
    else {
      Object.assign(data, { front: v('f-front'), back: v('f-back') }); if (!data.front || !data.back) return toast('Preencha frente e verso');
      if ($('#x-rev', m)?.checked) extras.push({ type: 'basic', front: data.back, back: data.front, deck: data.deck });
    }
    if (isNew) { db.cards.push(newCard(data)); extras.forEach(x => db.cards.push(newCard(x))); } else Object.assign(c, data);
    save(); m.remove(); localStorage.setItem('lastDeck', data.deck);
    toast(isNew ? (extras.length ? 'Cartas criadas' : data.todo ? 'Salva em “para completar”' : 'Carta criada') : data.todo ? 'Ainda falta artigo ou tradução' : 'Salva'); render();
  };
  $('#susp', m)?.addEventListener('click', () => { c.suspended = !c.suspended; save(); m.remove(); render(); });
  $('#del', m)?.addEventListener('click', () => { if (confirm('Apagar esta carta?')) { db.cards = db.cards.filter(x => x !== c); save(); m.remove(); render(); } });
}
const lastDeck = () => localStorage.getItem('lastDeck') || 'Geral';
function bulkSheet() {
  const m = sheet(`<h1>Adicionar em massa</h1>
    <p class="muted small">Uma carta por linha. Formatos:<br>• <b>der Zug ; trem ; Plural: die Züge</b> (substantivo; o 3º campo aparece só na resposta)<br>• <b>Ich {{bin}} müde ; Eu estou cansado</b> (lacuna)<br>• <b>frente ; verso</b> (comum)</p>
    <textarea id="bt" style="min-height:180px" placeholder="der Bahnhof ; estação&#10;die Reise ; viagem"></textarea>
    <label>Baralho</label><input id="bd" value="${esc(lastDeck())}">
    <div class="row" style="margin-top:14px"><button class="btn primary" id="ok">Adicionar</button><button class="btn" id="cancel">Cancelar</button></div>`);
  $('#cancel', m).onclick = () => { m.remove(); render(); };
  $('#ok', m).onclick = () => {
    const deck = $('#bd', m).value.trim() || 'Geral'; let n = 0, skipped = 0;
    const haveNoun = new Map(db.cards.filter(c => c.type === 'noun').map(c => [(c.article + ' ' + c.word).toLowerCase(), c]));
    const haveCloze = new Map(db.cards.filter(c => c.type === 'cloze').map(c => [c.text.toLowerCase(), c]));
    let upd = 0;
    for (const line of $('#bt', m).value.split('\n')) {
      const [a, ...rest] = line.split(/\s*;\s*|\t/); const b = rest.join(' ; '); if (!a.trim()) continue;
      const nm = a.trim().match(/^(der|die|das)\s+(\S.*)$/i);
      if (a.includes('{{')) {
        const old = haveCloze.get(a.trim().toLowerCase());
        if (old) { if (b.includes(' | ') && old.extra !== b) { old.extra = b; upd++; } else skipped++; continue; }
        const card = newCard({ type: 'cloze', text: a.trim(), extra: b, deck }); haveCloze.set(a.trim().toLowerCase(), card); db.cards.push(card);
      } else if (nm && b) {
        const k = (nm[1] + ' ' + nm[2]).toLowerCase(); const old = haveNoun.get(k);
        if (old) { if (rest[0].includes(' | ') && old.tr !== rest[0]) { old.tr = rest[0]; old.ex = rest.slice(1).join(' ; '); upd++; } else skipped++; continue; }
        const card = newCard({ type: 'noun', article: nm[1].toLowerCase(), word: nm[2], tr: rest[0], ex: rest.slice(1).join(' ; '), deck }); haveNoun.set(k, card); db.cards.push(card);
      }
      else if (b) db.cards.push(newCard({ type: 'basic', front: a.trim(), back: b, deck }));
      else continue; n++;
    }
    save(); m.remove(); toast(n + ' cartas adicionadas' + (upd ? ' · ' + upd + ' atualizadas' : '') + (skipped ? ' · ' + skipped + ' repetidas ignoradas' : '')); localStorage.setItem('lastDeck', deck); render();
  };
}

/* ---------- Stats ---------- */
function renderStats() {
  const now = Date.now(); const total = db.cards.length;
  const cnt = [0, 0, 0, 0]; let mature = 0; db.cards.forEach(c => { cnt[c.fsrs.state]++; if (c.fsrs.state === 2 && c.fsrs.stability >= 21) mature++; });
  const since = dkey(new Date(now - 29 * DAY)); const recent = db.logs.filter(l => l.d >= since && l.st !== 0);
  const ret = recent.length ? Math.round(recent.filter(l => l.r > 1).length / recent.length * 100) : null;
  const days = []; for (let i = 6; i >= 0; i--) { const d = new Date(now - i * DAY); days.push({ k: dkey(d), l: ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][d.getDay()] }); }
  const vals = days.map(d => logsOn(d.k).length); const max = Math.max(1, ...vals);
  const fut = []; for (let i = 0; i < 7; i++) { const a = new Date(); a.setDate(a.getDate() + i); a.setHours(23, 59, 59, 999); const b = new Date(a); b.setDate(b.getDate() - 1);
    fut.push(db.cards.filter(c => !c.suspended && !c.todo && c.fsrs.state !== 0 && (i === 0 ? c.fsrs.due <= a : (c.fsrs.due > b && c.fsrs.due <= a))).length); }
  const fmax = Math.max(1, ...fut); const st = streak();
  app.innerHTML = `<h1>Estatísticas <small>Statistik</small></h1>
    <div class="hero"><div><b>${total}</b><span class="muted small">cartas</span></div><div><b>${ret === null ? '–' : ret + '%'}</b><span class="muted small">retenção 30d</span></div><div><b>${mature}</b><span class="muted small">maduras</span></div></div>
    <h2>Revisões nos últimos 7 dias</h2><div class="card"><div class="chart" style="margin-bottom:22px">${vals.map((v, i) => `<div style="height:${Math.max(4, v / max * 100)}%"><span>${days[i].l}</span></div>`).join('')}</div></div>
    <h2>Previsão para os próximos 7 dias</h2><div class="card"><div class="chart" style="margin-bottom:22px">${fut.map((v, i) => `<div style="height:${Math.max(4, v / fmax * 100)}%;background:var(--good)"><span>${i === 0 ? 'hoje' : '+' + i}</span></div>`).join('')}</div></div>
    <h2>Estados</h2><div class="card small">Novas: <b>${cnt[0]}</b> · Aprendendo: <b>${cnt[1]}</b> · Revisão: <b>${cnt[2]}</b> · Reaprendendo: <b>${cnt[3]}</b><br>Total de respostas: <b>${db.logs.length}</b> · Sequência: <b>${st.n}</b> dia(s)${st.freezes ? ` (com ${st.freezes} folga${st.freezes > 1 ? 's' : ''})` : ''}</div>`;
}

/* ---------- Ajustes ---------- */
function renderSettings() {
  const s = db.settings;
  app.innerHTML = `<h1>Ajustes <small>Einstellungen</small></h1>
    <div class="card"><label style="margin-top:0">Tema</label><select id="th"><option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>Automático (segue o iPhone)</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Claro (esmalte e papel)</option><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Escuro (painel noturno)</option></select>
      <label>Idioma das traduções</label><select id="lg"><option value="en" ${s.lang === 'en' ? 'selected' : ''}>Inglês</option><option value="pt" ${s.lang === 'pt' ? 'selected' : ''}>Português</option><option value="both" ${s.lang === 'both' ? 'selected' : ''}>Inglês e português</option></select>
      <label>Substantivos</label><select id="nm"><option value="auto" ${s.nounMode === 'auto' ? 'selected' : ''}>Automático: palavras novas pedem só o artigo</option><option value="choose" ${s.nounMode === 'choose' ? 'selected' : ''}>Sempre escolher o artigo</option><option value="type" ${s.nounMode === 'type' ? 'selected' : ''}>Sempre digitar a palavra</option></select>
      <label>Responder digitando (substantivos, lacunas e áudio)</label><select id="tm"><option value="1" ${s.typeMode ? 'selected' : ''}>Ligado (mais eficaz)</option><option value="0" ${s.typeMode ? '' : 'selected'}>Desligado (virar a carta)</option></select>
      <label>Meta mínima por dia (conta como dia cumprido)</label><input type="number" id="mg" min="1" max="100" value="${s.minGoal}">
      <label>Cartas novas por dia</label><input type="number" id="npd" min="0" max="200" value="${s.newPerDay}">
      <label>Tamanho do sprint (cartas)</label><input type="number" id="spr" min="3" max="100" value="${s.sprint}">
      <label>Máximo de revisões por dia</label><input type="number" id="rpd" min="10" max="2000" value="${s.reviewsPerDay}">
      <label>Retenção desejada: <b id="rv">${Math.round(s.retention * 100)}%</b></label>
      <input type="range" id="ret" min="0.7" max="0.97" step="0.01" value="${s.retention}"><div class="muted small">Maior = revisa mais vezes e esquece menos. 90% é o padrão do FSRS.</div>
      <label>Áudio automático ao mostrar a resposta</label><select id="aa"><option value="1" ${s.autoAudio ? 'selected' : ''}>Ligado</option><option value="0" ${s.autoAudio ? '' : 'selected'}>Desligado</option></select>
      <label>Variação aleatória nos intervalos (fuzz)</label><select id="fz"><option value="1" ${s.fuzz ? 'selected' : ''}>Ligada</option><option value="0" ${s.fuzz ? '' : 'selected'}>Desligada</option></select></div>
    <h2>Backup</h2><div class="card"><p class="muted small" style="margin-top:0">Seus dados ficam só neste aparelho. Exporte de vez em quando e guarde o arquivo no iCloud ou Arquivos.</p>
      <div class="row"><button class="btn primary" id="exp">Exportar</button><button class="btn" id="imp">Importar</button></div><input type="file" id="file" accept="application/json,.json" hidden></div>
    <h2>Áudio</h2><div class="card"><button class="btn block" id="test">Testar voz alemã</button><div class="muted small" id="vinfo" style="margin-top:6px">${deVoice ? 'Voz: ' + esc(deVoice.name) : 'Nenhuma voz alemã encontrada. Instale em Ajustes do iPhone → Acessibilidade → Conteúdo Falado → Vozes.'}</div></div>
    <h2>Perigo</h2><div class="card"><button class="btn danger block" id="reset">Apagar todos os dados</button></div>
    <p class="muted small" style="text-align:center">Algoritmo FSRS via ts-fsrs (MIT)</p>`;
  const bind = (id, key, fn) => $('#' + id).onchange = e => { s[key] = fn(e.target.value); save(); mkSched(); };
  $('#ret').oninput = e => { $('#rv').textContent = Math.round(e.target.value * 100) + '%'; };
  bind('ret', 'retention', Number); bind('npd', 'newPerDay', v => Math.max(0, +v | 0)); bind('rpd', 'reviewsPerDay', v => Math.max(10, +v | 0));
  bind('spr', 'sprint', v => Math.max(3, +v | 0)); bind('aa', 'autoAudio', v => v === '1'); bind('fz', 'fuzz', v => v === '1');
  bind('tm', 'typeMode', v => v === '1'); $('#th').onchange = e => { s.theme = e.target.value; save(); applyTheme(); }; $('#lg').onchange = e => { s.lang = e.target.value; save(); }; $('#nm').onchange = e => { s.nounMode = e.target.value; save(); }; bind('mg', 'minGoal', v => Math.max(1, +v | 0));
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
applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
render();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
window.__app = { get db() { return db; }, set db(v) { db = v; }, sched: () => sched, streak, grade, gradeNoun, buckets, buildQueue };
})();
