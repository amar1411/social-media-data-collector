'use strict';
const C = DataClassify, SC = DataSC;
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const S = { raw: [], kept: [], acct: null, gaps: [], removed: 0, tabId: null, stop: false, running: false, cfg: null };

function log(m) { const l = $('log'); l.textContent += `[${C.fmtIST(Date.now()).slice(11)}] ${m}\n`; l.scrollTop = l.scrollHeight; }
function status(m) { $('status').textContent = m; }
function gap(m) { S.gaps.push(m); log('GAP: ' + m); }

/* ---------- settings ---------- */
const IDS = ['from', 'to', 'terms', 'subject', 'maxRounds', 'maxOpen'], CHK = ['pX', 'pYT', 'pFB', 'pIG', 'pNews'];
async function loadSettings() {
  const d = await chrome.storage.local.get('settings'); const s = d.settings || {};
  IDS.forEach(i => { if (s[i] !== undefined) $(i).value = s[i]; });
  CHK.forEach(i => { if (s[i] !== undefined) $(i).checked = s[i]; });
  if (!$('from').value) setDay(0);
}
function saveSettings() { const s = {}; IDS.forEach(i => s[i] = $(i).value); CHK.forEach(i => s[i] = $(i).checked); chrome.storage.local.set({ settings: s }); }
function setDay(offset, half) {
  const d = new Date(Date.now() + C.IST + offset * 86400000), day = C.istDay(Date.now() + offset * 86400000);
  $('from').value = day + 'T00:00'; $('to').value = half ? day + 'T12:00' : day + 'T23:59'; saveSettings();
}
$('today').onclick = () => setDay(0); $('yday').onclick = () => setDay(-1); $('half').onclick = () => setDay(0, true);
document.querySelectorAll('input,textarea').forEach(e => e.addEventListener('change', saveSettings));

/* ---------- tab helpers ---------- */
async function waitTab(id, timeout = 40000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const t = await chrome.tabs.get(id); if (t.status === 'complete') return t; await sleep(400); }
  return chrome.tabs.get(id);
}
async function nav(url) {
  if (S.tabId) { try { await chrome.tabs.get(S.tabId); } catch (e) { S.tabId = null; } }
  if (!S.tabId) { const t = await chrome.tabs.create({ url, active: true }); S.tabId = t.id; }
  else await chrome.tabs.update(S.tabId, { url, active: true });
  const t = await waitTab(S.tabId); await sleep(2200); return (await chrome.tabs.get(S.tabId)).url || t.url;
}
async function inPage(func, arg) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId: S.tabId }, func, args: arg === undefined ? [] : [arg] });
  return r && r.result;
}
async function closeTab() { if (S.tabId) { try { await chrome.tabs.remove(S.tabId); } catch (e) { } S.tabId = null; } }
const enc = encodeURIComponent;

/* ---------- platform collectors ---------- */
const isOp = t => /(^|\s)(from|to|since|until):/i.test(t);
const plain = t => t.replace(/^#/, '');

async function collectX(terms, o) {
  const s = Math.floor(o.start / 1000), e = Math.ceil(o.end / 1000);
  for (const term of terms.slice(0, 14)) {
    if (S.stop) break;
    status('X: ' + term);
    const q = `${term} -filter:nativeretweets since_time:${s} until_time:${e}`;
    const url = await nav('https://x.com/search?q=' + enc(q) + '&src=typed_query&f=live');
    if (/login|i\/flow/.test(url)) { gap('X: not logged in - log in to X in this Chrome and run again.'); return; }
    try {
      const r = await inPage(SC.x, { maxRounds: o.maxRounds, idleLimit: 5 });
      if (r && r.error === 'LOGIN') { gap('X: not logged in.'); return; }
      const items = (r && r.items) || []; items.forEach(i => { i.keyword = term; S.raw.push(i); });
      log(`X "${term}": ${items.length} posts`);
    } catch (err) { gap(`X "${term}" failed: ${err.message}`); }
  }
}

async function collectYTPage(terms, o) {
  const cand = new Map(), nowMs = Date.now();
  const minAge = (nowMs - o.end) / 3600000, maxAge = (nowMs - o.start) / 3600000;
  for (const term of terms.filter(t => !isOp(t)).slice(0, 8)) {
    if (S.stop) break; status('YouTube search: ' + term);
    await nav('https://www.youtube.com/results?search_query=' + enc(plain(term)) + '&sp=CAI%253D');
    const r = await inPage(SC.ytSearch, { maxRounds: Math.min(o.maxRounds, 25), idleLimit: 3, maxAgeHours: maxAge });
    let add = 0;
    ((r && r.items) || []).forEach(i => {
      if (cand.has(i.id)) return;
      if (i.ageHours !== null && (i.ageHours + i.tol < minAge || i.ageHours - i.tol > maxAge)) return;
      cand.set(i.id, term); add++;
    });
    log(`YouTube "${term}": ${add} candidates in range`);
  }
  let n = 0; const ids = [...cand.keys()].slice(0, o.maxOpen);
  if (cand.size > ids.length) gap(`YouTube: ${cand.size} candidates found, only first ${ids.length} opened (raise "Max videos/posts to open").`);
  let noTime = 0;
  for (const id of ids) {
    if (S.stop) break; status(`YouTube video ${++n}/${ids.length}`);
    await nav('https://www.youtube.com/watch?v=' + id);
    try {
      const m = await inPage(SC.ytMeta);
      if (!m || (!m.published && !m.dateOnly)) { noTime++; continue; }
      S.raw.push({ platform: 'YouTube', author_name: m.channel, author_profile_url: m.channelUrl, published: m.published, dateOnly: m.dateOnly, post_type: /shorts/.test(m.url) ? 'Short' : 'Video', text: m.title + '\n' + m.desc, link: 'https://www.youtube.com/watch?v=' + id, likes: m.likes, views: m.views, keyword: cand.get(id) });
    } catch (e) { }
  }
  if (noTime) gap(`YouTube: ${noTime} videos had no readable publish time and were skipped (time is never guessed).`);
}

function fbUrl(term, day) {
  const [y, m] = day.split('-');
  const args = JSON.stringify({ start_year: y, start_month: `${y}-${m}`, end_year: y, end_month: `${y}-${m}`, start_day: day, end_day: day });
  const f = JSON.stringify({ 'rp_creation_time:0': JSON.stringify({ name: 'creation_time', args }) });
  return 'https://www.facebook.com/search/posts?q=' + enc(plain(term)) + '&filters=' + btoa(f);
}
async function collectFB(terms, o) {
  const days = C.istDaysBetween(o.start, o.end).slice(0, 7);
  if (C.istDaysBetween(o.start, o.end).length > 7) gap('Facebook: window longer than 7 days, only first 7 days searched.');
  gap('Facebook: posts are matched by Facebook\'s own day filter, so rows carry the date only (flagged DATE_ONLY), not a clock time.');
  for (const term of terms.filter(t => !isOp(t)).slice(0, 5)) {
    for (const day of days) {
      if (S.stop) return; status(`Facebook: ${term} (${day})`);
      const url = await nav(fbUrl(term, day));
      if (/login|checkpoint/.test(url)) { gap('Facebook: not logged in (or checkpoint). Log in and run again.'); return; }
      try {
        const r = await inPage(SC.fb, { maxRounds: Math.min(o.maxRounds, 25) });
        if (r && r.error === 'LOGIN') { gap('Facebook: not logged in.'); return; }
        const items = (r && r.items) || []; items.forEach(i => { i.dateOnly = day; i.keyword = term; S.raw.push(i); });
        log(`Facebook "${term}" ${day}: ${items.length} posts`);
      } catch (e) { gap(`Facebook "${term}" ${day} failed: ${e.message}`); }
    }
  }
}

async function collectIG(terms, o) {
  const tags = Array.from(new Set(terms.filter(t => !isOp(t)).map(t => plain(t).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(t => t.length > 5))).slice(0, 4);
  const links = new Map();
  for (const tag of tags) {
    if (S.stop) break; status('Instagram #' + tag);
    const url = await nav('https://www.instagram.com/explore/tags/' + enc(tag) + '/');
    if (/accounts\/login/.test(url)) { gap('Instagram: not logged in.'); return; }
    const r = await inPage(SC.igTag, { maxRounds: Math.min(o.maxRounds, 15) });
    if (r && r.error === 'LOGIN') { gap('Instagram: not logged in.'); return; }
    ((r && r.items) || []).forEach(l => links.set(l, '#' + tag)); log(`Instagram #${tag}: ${(r && r.items || []).length} post links`);
  }
  let n = 0; const list = [...links.keys()].slice(0, o.maxOpen);
  for (const l of list) {
    if (S.stop) break; status(`Instagram post ${++n}/${list.length}`);
    await nav(l);
    try {
      const p = await inPage(SC.igPost); if (!p || !p.published) continue;
      S.raw.push({ platform: 'Instagram', author_name: p.author_name, author_handle: p.handle ? '@' + p.handle : '', author_profile_url: p.handle ? 'https://www.instagram.com/' + p.handle + '/' : '', published: p.published, post_type: /\/reel\//.test(l) ? 'Reel' : 'Post', text: p.text, link: l, likes: p.likes, comments: p.comments, keyword: links.get(l) });
    } catch (e) { }
  }
  gap('Instagram has no date search; only hashtag pages were read, so thin results are normal in a short window.');
}

async function collectNews(terms, o) {
  const a = C.istDay(o.start - 86400000), b = C.istDay(o.end + 86400000 * 2);
  const feeds = [['en-IN', 'hl=en-IN&gl=IN&ceid=IN:en'], ['hi-IN', 'hl=hi&gl=IN&ceid=IN:hi']];
  for (const term of terms.filter(t => !isOp(t)).slice(0, 14)) {
    for (const [nm, qs] of feeds) {
      if (S.stop) return; status(`News (${nm}): ${term}`);
      try {
        const res = await fetch(`https://news.google.com/rss/search?q=${enc(plain(term) + ' after:' + a + ' before:' + b)}&${qs}`);
        const xml = new DOMParser().parseFromString(await res.text(), 'text/xml');
        let n = 0;
        xml.querySelectorAll('item').forEach(it => {
          const g = t => (it.querySelector(t) || {}).textContent || '';
          const desc = g('description').replace(/<[^>]+>/g, ' ');
          S.raw.push({ platform: 'Google News', author_name: g('source'), publisher: g('source'), published: Date.parse(g('pubDate')), post_type: 'Article', text: g('title') + (desc && !desc.includes(g('title')) ? '\n' + desc : ''), link: g('link'), keyword: term, lang: nm }); n++;
        });
        log(`News ${nm} "${term}": ${n}`);
      } catch (e) { gap(`News "${term}" (${nm}) failed: ${e.message}`); }
    }
  }
}

/* ---------- run ---------- */
async function start() {
  const start = C.parseIST($('from').value), end = C.parseIST($('to').value);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return alert('Please set a valid From / To window (IST).');
  const terms = $('terms').value.split('\n').map(s => s.trim()).filter(Boolean);
  if (!terms.length) return alert('Add at least one search term.');
  Object.assign(S, { raw: [], kept: [], acct: null, gaps: [], removed: 0, stop: false, running: true });
  S.cfg = { start, end, subject: $('subject').value, from: $('from').value.replace('T', ' '), to: $('to').value.replace('T', ' ') };
  $('log').textContent = ''; $('start').disabled = true; $('stop').disabled = false; $('results').hidden = true;
  const o = { start, end, maxRounds: +$('maxRounds').value || 40, maxOpen: +$('maxOpen').value || 40 };
  log(`Window IST ${$('from').value} -> ${$('to').value}  (UTC ${new Date(start).toISOString()} -> ${new Date(end).toISOString()})`);
  const plats = [];
  try {
    if ($('pNews').checked) { plats.push('Google News'); await collectNews(terms, o); }
    if ($('pX').checked && !S.stop) { plats.push('X'); await collectX(terms, o); }
    if ($('pYT').checked && !S.stop) { plats.push('YouTube'); await collectYTPage(terms, o); }
    if ($('pFB').checked && !S.stop) { plats.push('Facebook'); await collectFB(terms, o); }
    if ($('pIG').checked && !S.stop) { plats.push('Instagram'); await collectIG(terms, o); }
  } catch (e) { gap('Run stopped by an error: ' + e.message); }
  await closeTab();
  S.cfg.platforms = plats.join(', ');
  const zero = plats.filter(p => !S.raw.some(r => r.platform === p || (p === 'Google News' && r.platform === 'Google News')));
  zero.forEach(p => gap(`${p}: zero raw rows collected - may mean the platform was blocked or not logged in, not that nothing was posted.`));
  if (S.stop) gap('Run was stopped manually - results are partial.');
  process(); S.running = false; $('start').disabled = false; $('stop').disabled = true;
  status(`Done. ${S.kept.length} rows kept from ${S.raw.length} collected.`);
  if (!S.kept.length) alert('No links found');
}
function process() {
  const { kept, acct } = C.run(S.raw, S.cfg); S.kept = kept; S.acct = acct; S.removed = 0; render();
}
$('start').onclick = start;
$('stop').onclick = async () => { S.stop = true; status('Stopping...'); if (S.tabId) try { await inPage(SC.stop); } catch (e) { } };
$('rerun').onclick = () => { if (S.raw.length) { S.cfg.subject = $('subject').value; process(); } };

/* ---------- results ---------- */
function render() {
  $('results').hidden = false;
  const plats = Array.from(new Set(S.kept.map(r => r.platform))), sel = $('fPlat'), cur = sel.value;
  sel.innerHTML = '<option value="">All platforms</option>' + plats.map(p => `<option>${p}</option>`).join(''); sel.value = plats.includes(cur) ? cur : '';
  const fs = $('fSent').value, fp = sel.value, ft = $('fText').value.toLowerCase();
  const rows = S.kept.filter(r => (!fs || r.sentiment === fs) && (!fp || r.platform === fp) && (!ft || r.full_content.toLowerCase().includes(ft)));
  const t = DataReport.tally(S.kept);
  $('count').textContent = `- ${S.kept.length} kept (+${t.Positive} / -${t.Negative} / ${t.Neutral} neutral)`;
  const box = $('table'); box.innerHTML = '';
  rows.slice(0, 250).forEach(r => {
    const d = document.createElement('div'); d.className = 'r';
    const x = document.createElement('button'); x.className = 'x'; x.textContent = '×'; x.title = 'Remove this row';
    x.onclick = () => { S.kept.splice(S.kept.indexOf(r), 1); S.removed++; render(); };
    const m = document.createElement('div'); m.className = 'm'; m.textContent = `${r.published_ist} · ${r.platform} · ${r.author_name} · ${r.topic.split(' ')[0]} · ${r.mention_type}`;
    const tx = document.createElement('div'); tx.className = 't'; tx.textContent = r.headline_or_post_text;
    const s = document.createElement('select'); ['Positive', 'Negative', 'Neutral'].forEach(v => { const o = document.createElement('option'); o.textContent = v; if (v === r.sentiment) o.selected = true; s.appendChild(o); });
    s.className = r.sentiment; s.style.width = 'auto'; s.onchange = () => { r.sentiment = s.value; s.className = s.value; $('count').textContent = ''; };
    const a = document.createElement('a'); a.href = r.post_link; a.target = '_blank'; a.textContent = ' open link';
    d.append(x, m, tx, s, a); box.appendChild(d);
  });
  if (rows.length > 250) box.insertAdjacentHTML('beforeend', `<p class="m">Showing first 250 of ${rows.length}. Exports contain all rows.</p>`);
  if (!rows.length) box.textContent = 'No rows match.';
}
['fSent', 'fPlat'].forEach(i => $(i).onchange = render); $('fText').oninput = render;

/* ---------- exports ---------- */
function download(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
const stamp = () => `${S.cfg.from.slice(0, 10)}_to_${S.cfg.to.slice(0, 10)}`;
const meta = () => ({ from: S.cfg.from + ' IST', to: S.cfg.to + ' IST', platforms: S.cfg.platforms || '', subject: String(S.cfg.subject || '').split(/[,\n]/)[0].trim() });
$('xlsx').onclick = () => download(`Social_Data_${stamp()}.xlsx`, DataFiles.xlsx(DataReport.sheets(S.kept, S.acct, S.gaps, S.removed)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
$('docx').onclick = () => download(`Social_Report_${stamp()}.docx`, DataFiles.docx(DataReport.blocks(S.kept, S.acct, S.gaps, meta(), S.removed)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
$('csv').onclick = () => { const q = v => '"' + String(v).replace(/"/g, '""') + '"'; download(`Social_Data_${stamp()}.csv`, '\ufeff' + [C.COLS.map(q).join(',')].concat(S.kept.map(r => C.COLS.map(c => q(r[c])).join(','))).join('\r\n'), 'text/csv;charset=utf-8'); };
$('pdf').onclick = async () => { await chrome.storage.local.set({ printBlocks: DataReport.blocks(S.kept, S.acct, S.gaps, meta(), S.removed) }); chrome.tabs.create({ url: chrome.runtime.getURL('report.html') }); };

loadSettings();
