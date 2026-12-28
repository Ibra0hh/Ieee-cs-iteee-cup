/* Turns pasted text into questions. Accepts, per question:
 *   question | answer                         also straight from Excel (tab-separated)
 *   question | answer | wrong | wrong ...     the answer is shuffled in among the choices
 *   question | choice | *choice | choice      * marks the right one, order is kept
 *   س: ... / ج: ...  or  Q: ... / A: ...      on two lines, as in a Word file
 */
(function (root) {
  const MAX_CHOICES = 6;

  // tab-separated rows, honouring Excel's "quoted cells" with line breaks inside
  function rows(text) {
    const out = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"' && cell === '') q = true;
      else if (ch === '\t') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    row.push(cell); out.push(row);
    return out;
  }

  const Q = /^\s*(?:س|سؤال|السؤال|Q|Question)\s*\d*\s*[:：.)\-–]\s*/i;
  const A = /^\s*(?:ج|جواب|الجواب|الإجابة|الاجابة|A|Answer)\s*\d*\s*[:：]\s*/i;
  const NUM = /^\s*\d{1,3}[.)\-–]\s+/; // "3. question", but not "5 - 3 = ?"
  const HEAD = /^(ال)?(سؤال|أسئلة|اسئلة)$|^questions?$/i; // a header row copied along with the sheet

  function make(cells, rand) {
    const [q, ...rest] = cells.map((c) => c.trim());
    const vals = rest.filter(Boolean).slice(0, MAX_CHOICES);
    if (!q || HEAD.test(q)) return null;
    if (vals.length < 2) return { q, a: (vals[0] || '').replace(/^\*\s*/, '') };
    const star = vals.findIndex((v) => /^\*|\*$/.test(v));
    let c = vals.map((v) => v.replace(/^\*\s*|\s*\*$/g, '')), i = star;
    if (star < 0) { i = Math.floor(rand() * c.length); const [right] = c.splice(0, 1); c.splice(i, 0, right); }
    return { q, a: c[i], c, i };
  }

  function parseQuestions(text, rand = Math.random) {
    text = String(text).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
    if (text.includes('\t')) return rows(text).map((r) => make([r[0].replace(NUM, ''), ...r.slice(1)], rand)).filter(Boolean);
    const out = [];
    let open = false; // the last question is still waiting for its answer line
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      if (line.includes('|')) { const m = make(line.replace(Q, '').replace(NUM, '').split('|'), rand); if (m) out.push(m); open = false; }
      else if (A.test(line) && out.length && open) { out[out.length - 1].a = line.replace(A, '').trim(); open = false; }
      else { out.push({ q: line.replace(Q, '').replace(NUM, '').trim(), a: '' }); open = true; }
    }
    return out.filter((x) => x.q);
  }

  if (typeof module === 'object') module.exports = { parseQuestions };
  else root.parseQuestions = parseQuestions;
})(this);
