/* Núcleo: lê o relatório de jornada (linhas cruas) e calcula os dias da folha de tickets.
   Funciona no navegador (window.TicketCore) e no Node (module.exports). */
(function (root) {
  const MIN = 1 / 1440;
  const EPS = 0.5 * MIN;

  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // Cabeçalhos do bloco de eventos (procurados pelo nome, não pela posição)
  const EV_COLS = {
    s: ['DATA HORA INICIO'],
    locI: ['LOCALIZACAO INICIAL'],
    e: ['DATA HORA FIM'],
    locF: ['LOCALIZACAO FINAL'],
    placa: ['PLACA'],
    func: ['FUNCAO'],
    macro: ['MACRO MENSAGEM'],
    dist: ['DIST PERCORRIDA'],
  };

  function mapHeader(row) {
    const m = {};
    row.forEach((v, i) => {
      const n = norm(v);
      for (const k in EV_COLS) if (m[k] == null && EV_COLS[k].includes(n)) m[k] = i;
    });
    return m.s != null && m.e != null && m.func != null ? m : null;
  }

  function firstText(row) {
    for (const v of row) if (typeof v === 'string' && v.trim()) return v.trim();
    return null;
  }

  /* rows: array de arrays (valores crus; datas como número serial do Excel).
     Retorna [{nome, eventos:[...]}] — cadastros com o mesmo nome são somados. */
  function parseReport(rows) {
    const drivers = [];
    let cur = null, hdr = null;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || [];
      const h = mapHeader(row);
      if (h) {
        // a linha de resumo com o nome do motorista é a última linha com texto antes do cabeçalho
        let name = null;
        for (let k = i - 1; k >= 0 && k >= i - 3; k--) {
          const r = rows[k] || [];
          const t = r[0] != null && String(r[0]).trim() ? String(r[0]).trim() : null;
          if (t && norm(t) !== 'MOTORISTA' && norm(t) !== 'PLACA') { name = t; break; }
        }
        cur = { nome: name || ('SEM NOME ' + (drivers.length + 1)), eventos: [] };
        drivers.push(cur);
        hdr = h;
        continue;
      }
      if (!hdr || !cur) continue;
      const s = row[hdr.s], e = row[hdr.e];
      if (typeof s === 'number' && typeof e === 'number') {
        cur.eventos.push({
          s, e,
          locI: hdr.locI != null ? (row[hdr.locI] || '') : '',
          locF: hdr.locF != null ? (row[hdr.locF] || '') : '',
          placa: hdr.placa != null ? String(row[hdr.placa] || '').trim() : '',
          func: String(row[hdr.func] || '').trim(),
          macro: hdr.macro != null ? String(row[hdr.macro] || '').trim() : '',
          dist: hdr.dist != null ? Number(row[hdr.dist]) || 0 : 0,
        });
      } else {
        hdr = null; // rodapé por placa / tempo não trabalhado: fim do bloco
      }
    }
    // junta cadastros duplicados (mesmo nome normalizado)
    const byName = new Map();
    for (const d of drivers) {
      const k = norm(d.nome);
      if (!byName.has(k)) byName.set(k, { nome: d.nome.trim(), eventos: [], cadastros: 0 });
      const t = byName.get(k);
      t.eventos.push(...d.eventos); t.cadastros++;
    }
    const out = [...byName.values()];
    for (const d of out) {
      d.eventos.sort((a, b) => a.s - b.s);
      let last = '';
      for (const ev of d.eventos) {
        if (!ev.locI) ev.locI = last || ev.locF;
        if (!ev.locF) ev.locF = ev.locI;
        last = ev.locF;
      }
    }
    return out;
  }

  // "MG - NOVA SERRANA - Próx. Rua Oito" -> "MG - NOVA SERRANA"
  function cidade(loc) {
    if (!loc) return '';
    const p = String(loc).split(' - ');
    return (p.length >= 2 ? p[0].trim() + ' - ' + p[1].trim() : String(loc).trim()).toUpperCase();
  }

  const DEFAULTS = {
    descanso: ['INTERJORNADA', 'DESCANSO SEMANAL'],   // funções que NÃO são trabalho
    descansoEmCasa: ['DESCANSO SEMANAL'],             // folga semanal: nunca conta como pernoite fora
    bases: ['ES - CACHOEIRO DE ITAPEMIRIM'],
    horaJanta: 20 * 60,          // JT quando hora final >= 20:00
    macroEsquecidaHoras: 12,     // evento de trabalho com 12h ou mais = macro esquecida
    textoFolga: 'DSR',
    textoBase: 'PERNOITOU NA BASE',
  };

  function fmtHM(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  // minutos do dia, truncado (a planilha usa hora:minuto sem arredondar)
  function minOfDay(serial, day) { return Math.min(1439, Math.max(0, Math.floor((serial - day) * 1440 + 1e-6))); }

  /* Calcula os dias de um motorista entre diaIni e diaFim (seriais inteiros, inclusive).
     opt.inicioFora: true se o dia anterior ao período terminou 23:59 (vem da folha anterior). */
  function computeDays(evs, diaIni, diaFim, opt) {
    opt = Object.assign({}, DEFAULTS, opt || {});
    const rest = new Set(opt.descanso.map(norm));
    const casa = new Set(opt.descansoEmCasa.map(norm));
    const bases = opt.bases.map(norm);
    const isBase = loc => { const c = norm(cidade(loc)); return !!c && bases.some(b => c === b || c.includes(b)); };

    for (const ev of evs) {
      ev.rest = rest.has(norm(ev.func));
      ev.casa = casa.has(norm(ev.func));
      ev.presa = !ev.rest && (ev.e - ev.s) * 24 >= opt.macroEsquecidaHoras;
    }
    const work = evs.filter(ev => !ev.rest && ev.e - ev.s > EPS);
    const fmtEv = ev => '"' + (ev.macro || ev.func) + '" de ' + fmtHM(minOfDay(ev.s, Math.floor(ev.s))) + ' por ' + Math.round((ev.e - ev.s) * 24) + 'h';

    // situação na meia-noite T: o motorista dormiu fora da base?
    function pernoite(T) {
      const ativos = evs.filter(ev => ev.s < T - EPS && ev.e > T - 1.5 * MIN);
      const ativo = ativos.length ? ativos[ativos.length - 1] : null;
      const r = { loc: null, fora: false, presa: null, conhecido: true };
      if (!ativo) {
        const ant = evs.filter(ev => ev.e <= T + EPS);
        if (!ant.length) { r.conhecido = false; return r; }
        r.loc = ant[ant.length - 1].locF;
        r.fora = !isBase(r.loc);
        return r;
      }
      if (ativo.presa) { r.presa = ativo; r.loc = ativo.locI; return r; } // não dá para saber: presume base
      if (ativo.rest) {
        r.loc = ativo.locI || ativo.locF;
        r.fora = !ativo.casa && !isBase(r.loc);
        return r;
      }
      // trabalhando na virada: pernoite é onde ele parar para descansar
      const prox = evs.find(ev => ev.rest && ev.s >= ativo.e - EPS);
      r.loc = prox && prox.s - T < 0.75 ? prox.locI : ativo.locF;
      r.fora = prox && prox.casa ? false : !isBase(r.loc);
      if (!r.fora) r.trabalhandoNaBase = true;
      return r;
    }

    const dias = [];
    let prevFora = !!opt.inicioFora;
    for (let d = diaIni; d <= diaFim; d++) {
      const noDia = work.filter(ev => ev.s < d + 1 - EPS && ev.e > d + EPS);
      const normais = noDia.filter(ev => !ev.presa);
      const presasIniciadas = noDia.filter(ev => ev.presa && ev.s >= d - EPS);
      const presasCobrindo = noDia.filter(ev => ev.presa);
      const pn = pernoite(d + 1);
      const temEventos = evs.some(ev => ev.s < d + 1 && ev.e > d);
      const temDepois = evs.some(ev => ev.e > d + 1 + EPS);
      const dia = { serial: d, C: null, D: null, E: '', continua: prevFora, AL: false, JT: false, PE: false, placa: '', alertas: [] };
      const trabalhou = normais.length > 0 || presasIniciadas.length > 0 || prevFora;
      for (const ev of presasCobrindo) dia.alertas.push('macro esquecida: ' + fmtEv(ev) + ' — confira hora inicial/final');
      if (!temEventos) dia.alertas.push('sem eventos no relatório neste dia');
      if (!trabalhou) {
        dia.E = temEventos ? opt.textoFolga : '';
      } else {
        const inicios = normais.map(ev => ev.s).concat(presasIniciadas.map(ev => ev.s));
        dia.C = prevFora ? 0 : minOfDay(Math.max(Math.min(...inicios), d), d);
        if (pn.fora && pn.conhecido && (temDepois || !pn.presa)) {
          dia.D = 1439; dia.E = cidade(pn.loc);
        } else {
          const fins = normais.map(ev => Math.min(ev.e, d + 1)).concat(presasIniciadas.map(ev => ev.s));
          const fim = fins.length ? Math.max(...fins) : d;
          dia.D = minOfDay(fim, d);
          dia.E = opt.textoBase;
          if (pn.trabalhandoNaBase && dia.D >= 1439) dia.alertas.push('trabalho atravessa a meia-noite na base');
          if (!temDepois && !pn.conhecido) dia.alertas.push('último dia do relatório: pernoite não confirmado');
        }
        if (dia.C != null && dia.D != null && dia.D < dia.C && !prevFora) dia.D = dia.C;
        // relatório exportado antes de o dia acabar: 23:59 aqui é suposição, não fato
        if (!temDepois && dia.D === 1439) dia.alertas.push('o relatório termina neste dia: janta e pernoite não confirmados');
        dia.AL = true;
        dia.JT = dia.D >= opt.horaJanta;
        dia.PE = dia.D === 1439;
        const pl = noDia.find(ev => ev.placa && ev.placa !== '**Ponto');
        dia.placa = pl ? pl.placa : '';
      }
      prevFora = dia.D === 1439;
      dias.push(dia);
    }
    return { dias };
  }

  const api = { norm, parseReport, computeDays, cidade, fmtHM, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TicketCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
