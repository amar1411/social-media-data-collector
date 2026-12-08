/* Social Media Data Collector - keyword rules applied in a fixed order.
   Not a trained model: topic, sentiment and claim labels are approximate. */
(function (g) {
  'use strict';
  const IST = 19800000; // 5h30m in ms

  const pad = n => String(n).padStart(2, '0');
  const fmtIST = ms => { const d = new Date(ms + IST); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
  const parseIST = s => { const m = String(s).match(/(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) - IST : NaN; };
  const dayStartIST = day => { const m = day.match(/(\d{4})-(\d\d)-(\d\d)/); return Date.UTC(+m[1], m[2] - 1, +m[3]) - IST; };
  const istDay = ms => fmtIST(ms).slice(0, 10);
  const istDaysBetween = (a, b) => { const out = []; let t = dayStartIST(istDay(a)); const last = dayStartIST(istDay(b)); while (t <= last) { out.push(istDay(t)); t += 86400000; } return out; };

  const TOPIC = {
    ALLEG: 'T1 Allegation / Controversy',
    SUPPORT: 'T2 Support / Opposition / Image',
    VIRAL: 'T3 Social Media Viral / Memes / Reactions',
    NEWS: 'T4 News / Announcement',
    ENG: 'T5 Other / Public Engagement'
  };
  const TOPIC_ORDER = [TOPIC.ALLEG, TOPIC.SUPPORT, TOPIC.VIRAL, TOPIC.NEWS, TOPIC.ENG];

  const RX = {
    alleg: /allegation|alleged|accus|scam|corrupt|resign|इस्तीफ|istifa|controvers|probe|investigat|\bfir\b|arrest|lawsuit|fraud|आरोप|घोटाल|विवाद|ਅਸਤੀਫ/i,
    support: /support|oppos|opposition|protest|slam|attack|criticis|welcome|praise|defend|demand|boycott|backlash|समर्थन|विरोध|सवाल|बधाई|ਵਿਰੋਧ/i,
    meme: /meme|viral|troll|trend|मीम|वायरल|ट्रोल|#/i,
    neg: /resign|इस्तीफ|attack|slam|shame|शर्म|corrupt|भ्रष्ट|scam|allegation|आरोप|accus|protest|troll|meme|hypocri|liar|झूठ|traitor|गद्दार|expose|defam|mock|ridicule|backlash|boycott|outrage|criticis|ਵਿਰੋਧ/gi,
    pos: /congratulat|बधाई|support|proud|गर्व|welcome|स्वागत|thank|धन्यवाद|salute|सलाम|respect|zindabad|जिंदाबाद|defend|clean chit|false|fake|baseless|blessing|आशीर्वाद/gi,
    media: /news|tv\b|times|today|\btak\b|abp|zee|ndtv|bhaskar|jagran|ptc|tribune|express|hindu|samachar|khabar|patrika|ani\b|pti\b|pib|amar ujala|channel|live/i
  };

  const cnt = (re, s) => { re.lastIndex = 0; const m = s.match(re); return m ? m.length : 0; };
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Builds one regex from the user's "subject names" (comma or new-line separated). Empty = no subject filter.
  function buildSubject(str) {
    const names = String(str || '').split(/[,\n]/).map(s => s.trim().replace(/^[@#]/, '')).filter(Boolean);
    if (!names.length) return null;
    return new RegExp('(^|[^\\p{L}\\p{N}_])(' + names.map(escRe).join('|') + ')(?=$|[^\\p{L}\\p{N}_])', 'iu');
  }

  // Returns 'Direct' | 'Indirect' | null
  function mention(row, subj) {
    if (!subj) return 'Direct';
    const t = ((row.text || '') + ' ' + (row.author_handle || '')).replace(/\s+/g, ' ');
    if (subj.test(t)) return 'Direct';
    if (row.parentNamesSubject && RX.alleg.test(t)) return 'Indirect';   // comment under a post that names the subject
    return null;
  }

  const isMedia = (row) => row.platform === 'Google News' || row.platform === 'Web/News' || RX.media.test((row.author_name || '') + ' ' + (row.publisher || ''));

  function topicOf(row, t) {
    if (RX.alleg.test(t)) return TOPIC.ALLEG;
    if (RX.meme.test(t)) return TOPIC.VIRAL;
    if (RX.support.test(t)) return TOPIC.SUPPORT;
    if (isMedia(row)) return TOPIC.NEWS;
    return TOPIC.ENG;
  }

  function sentimentOf(row, t) {
    const n = cnt(RX.neg, t), p = cnt(RX.pos, t);
    if (p > n && p >= 1) return 'Positive';
    if (n >= 1 && n >= p) return 'Negative';
    return 'Neutral';
  }

  function langOf(text, hint) {
    const dev = /[\u0900-\u097F]/.test(text), gur = /[\u0A00-\u0A7F]/.test(text), lat = /[A-Za-z]{3,}/.test(text);
    if (gur) return dev || lat ? 'Mixed' : 'Punjabi';
    if (dev) return lat ? 'Hinglish' : 'Hindi';
    if (lat) return 'English';
    const h = (hint || '').toLowerCase();
    if (h.startsWith('hi')) return 'Hindi'; if (h.startsWith('pa')) return 'Punjabi'; if (h.startsWith('en')) return 'English';
    return 'n.a.';
  }

  const num = v => (v === null || v === undefined || v === '' || Number.isNaN(v)) ? 'n.a.' : v;

  const COLS = ['topic', 'sentiment', 'platform', 'author_name', 'author_handle', 'author_profile_url', 'author_type', 'published_ist', 'post_type', 'language', 'headline_or_post_text', 'full_content', 'post_link', 'likes', 'shares', 'comments', 'views', 'hashtags', 'matched_keyword', 'publisher_source', 'mention_type', 'claim_type', 'verification_status', 'captured_ist', 'notes'];

  const REASONS = ['no/invalid date', 'outside the window', 'no URL', 'not about the subject', 'exact duplicate (same URL + same text)'];

  /* raw item: {platform, author_name, author_handle, author_profile_url, published(ms)|null, dateOnly('YYYY-MM-DD')|null,
     post_type, text, link, likes, shares, comments, views, publisher, keyword, notes, lang, parentNamesSubject} */
  function run(raw, cfg) {
    const subj = buildSubject(cfg.subject);
    const acct = { collected: raw.length, dropped: {}, kept: 0, bySource: {} };
    REASONS.forEach(r => acct.dropped[r] = 0);
    const bump = (src, key) => { const o = acct.bySource[src] || (acct.bySource[src] = { collected: 0, kept: 0, dropped: {} }); if (key === 'c') o.collected++; else if (key === 'k') o.kept++; else o.dropped[key] = (o.dropped[key] || 0) + 1; };
    const seen = new Set(); const kept = []; const capNow = Date.now();
    for (const r of raw) {
      const src = r.platform || 'Other'; bump(src, 'c');
      const drop = reason => { acct.dropped[reason]++; bump(src, reason); };
      const text = String(r.text || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
      let ts = null, dateOnlyNote = '';
      if (r.published && !Number.isNaN(r.published)) ts = r.published;
      else if (r.dateOnly) {
        const ds = dayStartIST(r.dateOnly);
        if (ds <= cfg.end && ds + 86400000 > cfg.start) { ts = ds; dateOnlyNote = 'DATE_ONLY'; }
        else { drop('outside the window'); continue; }
      } else { drop('no/invalid date'); continue; }
      if (!dateOnlyNote && (ts < cfg.start || ts > cfg.end)) { drop('outside the window'); continue; }
      if (!/^https?:\/\//i.test(r.link || '')) { drop('no URL'); continue; }
      const m = mention({ ...r, text }, subj);
      if (!m) { drop('not about the subject'); continue; }
      const key = String(r.link).replace(/\/+$/, '').toLowerCase() + '|' + text.replace(/\s+/g, ' ').toLowerCase();
      if (seen.has(key)) { drop('exact duplicate (same URL + same text)'); continue; }
      seen.add(key);

      const topic = topicOf(r, text), sentiment = sentimentOf(r, text);
      const handle = r.author_handle || '', name = r.author_name || '';
      const atype = isMedia({ ...r, author_name: name }) ? 'media' : 'citizen';
      let claim;
      if (sentiment === 'Negative' && topic === TOPIC.ALLEG) claim = 'Attributed allegation';
      else if (sentiment === 'Negative') claim = 'Social-media claim';
      else claim = 'Opinion';
      const ver = atype === 'media' ? 'Reported by ' + (r.publisher || name || 'media') : 'Unverified';
      const notes = [r.notes, dateOnlyNote, r.platform === 'Google News' ? 'Google News redirect link; time is Google pubDate' : ''].filter(Boolean).join('; ');
      const tags = Array.from(new Set((text.match(/#[\p{L}\p{N}_]+/gu) || []).map(x => x))).join(' ');
      kept.push({
        _ts: ts, _src: src,
        topic, sentiment, platform: src, author_name: name || 'n.a.', author_handle: handle || 'n.a.', author_profile_url: r.author_profile_url || 'n.a.', author_type: atype,
        published_ist: dateOnlyNote ? istDay(ts) + ' (date only)' : fmtIST(ts), post_type: r.post_type || 'Post', language: langOf(text, r.lang),
        headline_or_post_text: text.length > 280 ? text.slice(0, 277) + '...' : text, full_content: text, post_link: r.link,
        likes: num(r.likes), shares: num(r.shares), comments: num(r.comments), views: num(r.views),
        hashtags: tags || 'n.a.', matched_keyword: r.keyword || 'n.a.', publisher_source: r.publisher || src, mention_type: m,
        claim_type: claim, verification_status: ver, captured_ist: fmtIST(capNow), notes: notes || ''
      });
      bump(src, 'k'); acct.kept++;
    }
    kept.sort((a, b) => a._ts - b._ts || a.platform.localeCompare(b.platform));
    return { kept, acct };
  }

  g.DataClassify = { IST, fmtIST, parseIST, dayStartIST, istDay, istDaysBetween, TOPIC, TOPIC_ORDER, COLS, REASONS, RX, buildSubject, mention, run };
})(typeof window !== 'undefined' ? window : globalThis);
