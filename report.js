chrome.storage.local.get('printBlocks').then(d => {
  const B = d.printBlocks || [], e = s => String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let h = '';
  for (const b of B) {
    if (b.t === 'h1') h += `<h1>${e(b.text)}</h1>`; else if (b.t === 'h2') h += `<h2>${e(b.text)}</h2>`;
    else if (b.t === 'p') h += `<p>${e(b.text)}</p>`; else if (b.t === 'note') h += `<p class="note">${e(b.text)}</p>`;
    else if (b.t === 'ul') h += '<ul>' + b.items.map(x => `<li>${e(x)}</li>`).join('') + '</ul>';
    else if (b.t === 'table') {
      const sum = (b.w || b.head.map(() => 1)).reduce((a, c) => a + c, 0), w = (b.w || b.head.map(() => 1)).map(x => (100 * x / sum).toFixed(1) + '%');
      h += '<table><tr>' + b.head.map((x, i) => `<th style="width:${w[i]}">${e(x)}</th>`).join('') + '</tr>' + b.rows.map(r => '<tr>' + r.map(c => `<td>${/^https?:\/\//.test(c) ? `<a href="${e(c)}">link</a>` : e(c)}</td>`).join('') + '</tr>').join('') + '</table>';
    }
  }
  document.getElementById('root').innerHTML = h;
  setTimeout(() => window.print(), 600);
});
