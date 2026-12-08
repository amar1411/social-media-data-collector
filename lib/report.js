/* Builds Excel sheets and Word/PDF blocks. */
(function (g) {
  'use strict';
  const C = g.DataClassify;
    const SENT = ['Positive', 'Negative', 'Neutral'];
  const countBy = (rows, f) => { const m = {}; rows.forEach(r => { const k = f(r); m[k] = (m[k] || 0) + 1; }); return m; };
  const numv = v => typeof v === 'number' ? v : 0;
  const score = r => numv(r.likes) + numv(r.views) / 100;
  const top = (rows, n) => rows.slice().sort((a, b) => score(b) - score(a)).slice(0, n);
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const asRow = r => C.COLS.map(c => r[c]);

  function tally(rows) { const o = { Positive: 0, Negative: 0, Neutral: 0, Total: rows.length }; rows.forEach(r => o[r.sentiment]++); return o; }

  function topicSummary(kept) {
    const out = [['topic', 'Positive', 'Negative', 'Neutral', 'Total']];
    C.TOPIC_ORDER.forEach(t => { const x = tally(kept.filter(r => r.topic === t)); out.push([t, x.Positive, x.Negative, x.Neutral, x.Total]); });
    return out;
  }
  function platformSummary(kept) {
    const out = [['platform', 'Total', 'Positive', 'Negative', 'Neutral', 'Direct', 'Indirect', 'Sum of likes', 'Sum of views']];
    Array.from(new Set(kept.map(r => r.platform))).forEach(p => {
      const r = kept.filter(x => x.platform === p), t = tally(r), mt = countBy(r, x => x.mention_type);
      out.push([p, r.length, t.Positive, t.Negative, t.Neutral, mt.Direct || 0, mt.Indirect || 0, r.reduce((a, x) => a + numv(x.likes), 0), r.reduce((a, x) => a + numv(x.views), 0)]);
    });
    return out;
  }
  function keywordSheet(kept) {
    const h = {}, k = {}, w = {};
    const words = ['allegation', 'controversy', 'resign', 'protest', 'support', 'viral', 'meme', 'fake', 'probe', 'आरोप', 'विरोध', 'सवाल'];
    kept.forEach(r => {
      if (r.hashtags !== 'n.a.') r.hashtags.split(/\s+/).forEach(t => { t = t.toLowerCase(); h[t] = (h[t] || 0) + 1; });
      String(r.matched_keyword).split(/[;|]/).map(s => s.trim()).filter(s => s && s !== 'n.a.').forEach(t => k[t] = (k[t] || 0) + 1);
      words.forEach(x => { if (r.full_content.toLowerCase().includes(x.toLowerCase())) w[x] = (w[x] || 0) + 1; });
    });
    const sorted = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
    const A = sorted(h), B = sorted(k), D = sorted(w), n = Math.max(A.length, B.length, D.length);
    const out = [['hashtag', 'count', 'matched_keyword', 'count', 'topic word in text', 'rows containing']];
    for (let i = 0; i < n; i++) out.push([A[i] ? A[i][0] : '', A[i] ? A[i][1] : '', B[i] ? B[i][0] : '', B[i] ? B[i][1] : '', D[i] ? D[i][0] : '', D[i] ? D[i][1] : '']);
    return out;
  }
  function accountingSheet(acct, removed) {
    const out = [['item', 'count']];
    out.push(['Collected (raw rows)', acct.collected]);
    C.REASONS.forEach(r => out.push(['Dropped: ' + r, acct.dropped[r]]));
    if (removed) out.push(['Removed manually (X button)', removed]);
    out.push(['Kept', acct.kept - (removed || 0)]);
    out.push(['', '']);
    out.push(['platform', 'collected', 'kept', 'dropped (by reason)']);
    Object.entries(acct.bySource).forEach(([s, o]) => out.push([s, o.collected, o.kept, Object.entries(o.dropped).map(([k, v]) => k + ': ' + v).join(' | ')]));
    return out;
  }
  function gapsSheet(gaps) { return [['data gap / note']].concat((gaps.length ? gaps : ['No platform errors were logged during this run.']).concat(['Coverage is not complete anywhere access was restricted. Absence of a row does not mean absence of a post.']).map(x => [x])); }

  function sheets(kept, acct, gaps, removed) {
    const H = C.COLS, f = fn => [H].concat(kept.filter(fn).map(asRow));
    return [
      { name: 'All Raw Data', rows: [H].concat(kept.map(asRow)) },
      { name: 'Positive', rows: f(r => r.sentiment === 'Positive') },
      { name: 'Negative', rows: f(r => r.sentiment === 'Negative') },
      { name: 'Neutral', rows: f(r => r.sentiment === 'Neutral') },
      { name: 'Indirect Mentions', rows: f(r => r.mention_type === 'Indirect') },
      { name: 'Topic-Wise Summary', rows: topicSummary(kept) },
      { name: 'Platform-Wise Summary', rows: platformSummary(kept) },
      { name: 'Keywords & Hashtags', rows: keywordSheet(kept) },
      { name: 'Unverified Claims', rows: f(r => r.claim_type === 'Attributed allegation' || r.claim_type === 'Social-media claim') },
      { name: 'Data Accounting', rows: accountingSheet(acct, removed) },
      { name: 'Data Gaps', rows: gapsSheet(gaps) }
    ];
  }

  function blocks(kept, acct, gaps, meta, removed) {
    const B = [], sample = (rows, n) => ({ t: 'table', head: ['IST time', 'Platform', 'Author', 'Sentiment', 'Text', 'Link'], w: [1.4, 1, 1.3, 1, 4, 3], rows: top(rows, n).map(r => [r.published_ist, r.platform, clip(r.author_name, 30), r.sentiment, clip(r.headline_or_post_text, 170), r.post_link]) });
    const cnt = (o) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(', ') || '-';
    B.push({ t: 'h1', text: `${meta.subject || 'Social Media'} - Data Report` });
    B.push({ t: 'p', text: `Window (IST): ${meta.from} to ${meta.to}. Platforms searched: ${meta.platforms}. Generated ${C.fmtIST(Date.now())} IST.` });
    B.push({ t: 'note', text: 'Reading guide: attributed statements are allegations or opinions unless a row is marked Verified fact. Topic, sentiment and claim labels come from keyword rules (not a trained model) and are approximate - read a row before you publish it. Negative includes allegations, not proven facts.' });
    B.push({ t: 'h1', text: '1. Executive summary' });
    const fin = acct.kept - (removed || 0);
    B.push({ t: 'ul', items: [
      `Rows kept: ${fin} (collected ${acct.collected}, dropped ${acct.collected - acct.kept}${removed ? ', removed manually ' + removed : ''}).`,
      `By platform - ${cnt(countBy(kept, r => r.platform))}.`,
      `By sentiment - ${cnt(countBy(kept, r => r.sentiment))}.`,
      `Mention type - ${cnt(countBy(kept, r => r.mention_type))}.`,
      'Only posts published inside the IST window are kept. Older events count only if the post or article itself was published inside the window.'] });
    B.push({ t: 'h1', text: '2. Topics' });
    C.TOPIC_ORDER.forEach(t => { const rows = kept.filter(r => r.topic === t), x = tally(rows); B.push({ t: 'h2', text: t }); B.push({ t: 'p', text: `Total ${x.Total} | Positive ${x.Positive} | Negative ${x.Negative} | Neutral ${x.Neutral}` }); if (rows.length) B.push(sample(rows, 5)); else B.push({ t: 'note', text: 'No rows for this topic in the window. Nothing was invented to fill the gap.' }); });
    B.push({ t: 'h1', text: '3. Sentiment' });
    SENT.forEach(s => { const rows = kept.filter(r => r.sentiment === s); B.push({ t: 'h2', text: `${s} (${rows.length} rows)` }); if (rows.length) B.push(sample(rows, 12)); else B.push({ t: 'note', text: 'No rows.' }); });
    B.push({ t: 'h1', text: '4. Platform breakdown' });
    const ps = platformSummary(kept); B.push({ t: 'table', head: ps[0], rows: ps.slice(1) });
    B.push({ t: 'h1', text: '5. Keywords and hashtags' });
    const ks = keywordSheet(kept); B.push({ t: 'table', head: ks[0], rows: ks.slice(1, 26) });
    B.push({ t: 'h1', text: '6. Sources and accounting' });
    const pubs = Object.entries(countBy(kept, r => r.publisher_source)).sort((a, b) => b[1] - a[1]).slice(0, 15);
    B.push({ t: 'table', head: ['Publisher / source', 'Rows'], rows: pubs });
    const ac = accountingSheet(acct, removed); B.push({ t: 'table', head: ['Item', 'Count'], rows: ac.slice(1, 1 + C.REASONS.length + 3).filter(r => r[0] !== '') });
    B.push({ t: 'h1', text: '7. Unverified claims' });
    const un = kept.filter(r => r.claim_type === 'Attributed allegation' || r.claim_type === 'Social-media claim');
    B.push({ t: 'p', text: `${un.length} rows are attributed allegations or social-media claims. Use for caution, not for a headline.` });
    if (un.length) B.push(sample(un, 12));
    B.push({ t: 'h1', text: '8. Data gaps' });
    B.push({ t: 'ul', items: gaps.concat(['Coverage is not complete anywhere access was restricted. Absence of a row does not mean absence of a post.']) });
    return B;
  }

  g.DataReport = { sheets, blocks, tally, countBy };
})(typeof window !== 'undefined' ? window : globalThis);
