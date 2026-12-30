(function (root) {
  const norm = (root.TicketCore || require('./core.js')).norm;
  const STOP = new Set(['DA', 'DE', 'DO', 'DOS', 'DAS', 'E']);
  const toks = s => norm(s).split(' ').filter(t => t && !STOP.has(t));
  function tokEq(a, b) { return a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))); }
  /* pontuação 0..1 entre dois nomes */
  function score(a, b) {
    const A = toks(a), B = toks(b);
    if (!A.length || !B.length) return 0;
    let hit = 0; const used = new Set();
    for (const x of A) { const j = B.findIndex((y, k) => !used.has(k) && tokEq(x, y)); if (j >= 0) { used.add(j); hit++; } }
    return hit / Math.max(A.length, B.length);
  }
  /* nomes: [{chave, nomes:[...]}] ; retorna melhor chave para o motorista */
  function best(nome, candidatos) {
    let bestC = null, bs = 0;
    for (const c of candidatos) {
      const s = Math.max(...c.nomes.map(n => score(nome, n)));
      if (s > bs) { bs = s; bestC = c; }
    }
    return bs >= 0.6 ? { cand: bestC, score: bs } : { cand: null, score: bs, sugestao: bestC };
  }
  const api = { score, best };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TicketMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
