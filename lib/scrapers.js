/* Functions injected into the page with chrome.scripting.executeScript.
   Each one must be self-contained (no outside variables). Read-only: no like/follow/comment/message. */
(function (g) {
  'use strict';
  const SC = {};

  SC.stop = function () { window.__DC_STOP = true; };

  /* ---------- X (Twitter) search page ---------- */
  SC.x = async function (opt) {
    window.__DC_STOP = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    if (/\/i\/flow\/login|\/login/.test(location.href)) return { error: 'LOGIN', items: [] };
    const num = s => { if (!s) return null; const m = String(s).replace(/,/g, '').match(/([\d.]+)\s*([KMB])?/i); if (!m) return null; let n = parseFloat(m[1]); const u = (m[2] || '').toUpperCase(); if (u === 'K') n *= 1e3; if (u === 'M') n *= 1e6; if (u === 'B') n *= 1e9; return Math.round(n); };
    for (let i = 0; i < 24; i++) { if (document.querySelector('article[data-testid="tweet"]') || /No results|didn.t find|Nothing to see/i.test(document.body.innerText)) break; await sleep(700); }
    const seen = new Map(); let idle = 0;
    for (let r = 0; r < opt.maxRounds && idle < opt.idleLimit && !window.__DC_STOP; r++) {
      const before = seen.size;
      document.querySelectorAll('article[data-testid="tweet"]').forEach(a => {
        try {
          const t = a.querySelector('time'); if (!t) return;
          const link = t.closest('a'); if (!link) return;
          const m = (link.getAttribute('href') || '').match(/^\/([^\/]+)\/status\/(\d+)/); if (!m || seen.has(m[2])) return;
          const sc = a.querySelector('[data-testid="socialContext"]'); if (sc && /repost|retweet/i.test(sc.innerText)) return;
          const te = a.querySelector('[data-testid="tweetText"]');
          const un = a.querySelector('[data-testid="User-Name"]');
          const name = un ? un.innerText.split('\n')[0] : '';
          const gv = id => { const e = a.querySelector('[data-testid="' + id + '"]'); return e ? num(e.innerText) || 0 : null; };
          const views = a.querySelector('a[href*="/analytics"]');
          seen.set(m[2], {
            platform: 'X', author_name: name, author_handle: '@' + m[1], author_profile_url: 'https://x.com/' + m[1],
            published: Date.parse(t.getAttribute('datetime')), post_type: /Replying to/i.test(a.innerText.slice(0, 300)) ? 'Reply' : 'Post',
            text: te ? te.innerText : '', link: 'https://x.com/' + m[1] + '/status/' + m[2], lang: te ? te.getAttribute('lang') : '',
            comments: gv('reply'), shares: gv('retweet'), likes: gv('like'), views: views ? num(views.innerText) : null
          });
        } catch (e) { }
      });
      idle = seen.size === before ? idle + 1 : 0;
      const retry = [...document.querySelectorAll('button,div[role="button"]')].find(b => /^(retry|try again)$/i.test((b.innerText || '').trim()));
      if (retry) { retry.click(); await sleep(1500); }
      window.scrollBy(0, Math.round(window.innerHeight * 1.6)); await sleep(1500);
    }
    return { items: [...seen.values()] };
  };

  /* ---------- YouTube search results (sorted by upload date) ---------- */
  SC.ytSearch = async function (opt) {
    window.__DC_STOP = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const age = s => { const m = String(s || '').match(/(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i); if (!m) return null; const n = +m[1], u = m[2].toLowerCase(); const h = { second: 1 / 3600, minute: 1 / 60, hour: 1, day: 24, week: 168, month: 720, year: 8760 }[u]; return { hours: n * h, tol: h }; };
    for (let i = 0; i < 20; i++) { if (document.querySelector('ytd-video-renderer')) break; await sleep(600); }
    const seen = new Map(); let idle = 0, tooOld = 0;
    for (let r = 0; r < opt.maxRounds && idle < opt.idleLimit && tooOld < 4 && !window.__DC_STOP; r++) {
      const before = seen.size;
      document.querySelectorAll('ytd-video-renderer').forEach(v => {
        const a = v.querySelector('a#video-title'); if (!a) return;
        const m = (a.href || '').match(/[?&]v=([\w-]{11})|\/shorts\/([\w-]{11})/); if (!m) return; const id = m[1] || m[2]; if (seen.has(id)) return;
        const spans = [...v.querySelectorAll('#metadata-line span')].map(s => s.innerText);
        const ag = age(spans.find(s => /ago/i.test(s)));
        seen.set(id, { id, title: a.title || a.innerText, ageHours: ag ? ag.hours : null, tol: ag ? ag.tol : null });
        if (ag && ag.hours - ag.tol > opt.maxAgeHours) tooOld++;
      });
      idle = seen.size === before ? idle + 1 : 0;
      window.scrollBy(0, Math.round(window.innerHeight * 2)); await sleep(1300);
    }
    return { items: [...seen.values()] };
  };

  /* ---------- YouTube watch page: exact publish time ---------- */
  SC.ytMeta = async function () {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 16; i++) { if (document.querySelector('meta[itemprop="datePublished"]')) break; await sleep(500); }
    const mt = n => { const e = document.querySelector('meta[itemprop="' + n + '"]'); return e ? e.getAttribute('content') : ''; };
    const dp = mt('datePublished') || mt('uploadDate');
    const au = document.querySelector('span[itemprop="author"]');
    const likeBtn = document.querySelector('like-button-view-model button[aria-label]');
    const lk = likeBtn ? (likeBtn.getAttribute('aria-label') || '').replace(/,/g, '').match(/(\d+)/) : null;
    const hasTime = /T\d\d:\d\d/.test(dp || '');
    return {
      published: hasTime ? Date.parse(dp) : null, dateOnly: !hasTime && dp ? dp.slice(0, 10) : null,
      title: mt('name') || document.title.replace(/ - YouTube$/, ''), desc: mt('description'),
      channel: au && au.querySelector('link[itemprop="name"]') ? au.querySelector('link[itemprop="name"]').getAttribute('content') : '',
      channelUrl: au && au.querySelector('link[itemprop="url"]') ? au.querySelector('link[itemprop="url"]').getAttribute('href') : '',
      views: mt('interactionCount') ? parseInt(mt('interactionCount'), 10) : null, likes: lk ? parseInt(lk[1], 10) : null, url: location.href
    };
  };

  /* ---------- Instagram hashtag page -> post links ---------- */
  SC.igTag = async function (opt) {
    window.__DC_STOP = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    if (/accounts\/login/.test(location.href)) return { error: 'LOGIN', items: [] };
    await sleep(2500);
    const seen = new Set(); let idle = 0;
    for (let r = 0; r < opt.maxRounds && idle < 3 && !window.__DC_STOP; r++) {
      const b = seen.size;
      document.querySelectorAll('a[href*="/p/"],a[href*="/reel/"]').forEach(a => { const m = a.getAttribute('href').match(/\/(p|reel)\/([\w-]+)/); if (m) seen.add('https://www.instagram.com/' + m[1] + '/' + m[2] + '/'); });
      idle = seen.size === b ? idle + 1 : 0;
      window.scrollBy(0, Math.round(window.innerHeight * 1.8)); await sleep(1500);
    }
    return { items: [...seen] };
  };

  /* ---------- Instagram single post ---------- */
  SC.igPost = async function () {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 14; i++) { if (document.querySelector('time[datetime]')) break; await sleep(500); }
    const t = document.querySelector('time[datetime]');
    const og = n => { const e = document.querySelector('meta[property="og:' + n + '"]'); return e ? e.getAttribute('content') : ''; };
    const d = og('description'), title = og('title');
    const lk = d.match(/([\d.,KMB]+)\s+likes?/i), cm = d.match(/([\d.,KMB]+)\s+comments?/i);
    const pn = s => { if (!s) return null; const m = s.replace(/,/g, '').match(/([\d.]+)([KMB])?/i); if (!m) return null; let n = parseFloat(m[1]); const u = (m[2] || '').toUpperCase(); return Math.round(n * (u === 'K' ? 1e3 : u === 'M' ? 1e6 : u === 'B' ? 1e9 : 1)); };
    const cap = (d.match(/:\s*[\u201C"](.*)[\u201D"]\.?\s*$/s) || [])[1] || (document.querySelector('h1') ? document.querySelector('h1').innerText : '') || title;
    const au = (title.match(/^(.*?)\s+on Instagram/i) || [])[1] || '';
    const hl = document.querySelector('header a[href^="/"]');
    return { published: t ? Date.parse(t.getAttribute('datetime')) : null, text: cap, author_name: au, handle: hl ? hl.getAttribute('href').replace(/\//g, '') : '', likes: lk ? pn(lk[1]) : null, comments: cm ? pn(cm[1]) : null, url: location.href };
  };

  /* ---------- Facebook post search (date filter applied in URL) ---------- */
  SC.fb = async function (opt) {
    window.__DC_STOP = false;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    if (/\/login|checkpoint/.test(location.href)) return { error: 'LOGIN', items: [] };
    await sleep(3000);
    const seen = new Map(); let idle = 0;
    for (let r = 0; r < opt.maxRounds && idle < 4 && !window.__DC_STOP; r++) {
      const b = seen.size;
      document.querySelectorAll('[role="article"]').forEach(a => {
        try {
          const links = [...a.querySelectorAll('a[href]')].map(x => x.href).filter(h => /\/posts\/|\/videos\/|\/reel\/|permalink\.php|story_fbid|\/watch\/?\?v=|pfbid/.test(h));
          if (!links.length) return;
          const u = new URL(links[0]); if (!/story_fbid|[?&]v=|fbid=/.test(u.search)) u.search = '';
          const link = u.toString(); if (seen.has(link)) return;
          const msg = a.querySelector('[data-ad-preview="message"],[data-ad-comet-preview="message"]');
          const text = (msg ? msg.innerText : a.innerText).replace(/\s+/g, ' ').trim().slice(0, 1500);
          const au = a.querySelector('h2 a, h3 a, strong a, a[role="link"] strong');
          const auA = au ? (au.closest('a') || au) : null;
          seen.set(link, { platform: 'Facebook', author_name: au ? au.innerText : '', author_profile_url: auA && auA.href ? auA.href.split('?')[0] : '', text, link, post_type: /\/videos\/|\/reel\/|\/watch/.test(link) ? 'Video' : 'Post' });
        } catch (e) { }
      });
      idle = seen.size === b ? idle + 1 : 0;
      window.scrollBy(0, Math.round(window.innerHeight * 1.8)); await sleep(1700);
    }
    return { items: [...seen.values()] };
  };

  g.DataSC = SC;
})(typeof window !== 'undefined' ? window : globalThis);
