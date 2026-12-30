/* Escreve a folha do período em cada aba de motorista (ExcelJS). Navegador: window.TicketWriter. */
(function (root) {
  const core = root.TicketCore || require('./core.js');
  const match = root.TicketMatch || require('./match.js');
  const norm = core.norm;

  // ---------- utilidades ----------
  const serialToDate = s => new Date(Math.round((s - 25569) * 864e5));          // data UTC
  const dateToSerial = d => Math.round(d.getTime() / 864e5) + 25569;
  const fmtDate = s => { const d = serialToDate(s); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(); };
  const txt = v => {
    if (v == null) return '';
    if (typeof v === 'object' && v.richText) return v.richText.map(t => t.text).join('');
    if (typeof v === 'object' && 'result' in v) return v.result == null ? '' : String(v.result);
    return String(v);
  };
  function cellSerial(v) {
    if (v instanceof Date) return dateToSerial(v);
    if (typeof v === 'number') return Math.floor(v);
    if (v && typeof v === 'object' && v.result instanceof Date) return dateToSerial(v.result);
    return null;
  }
  function cellMinutes(v) {
    if (v && typeof v === 'object' && !(v instanceof Date) && 'result' in v) v = v.result;
    if (v instanceof Date) return v.getUTCHours() * 60 + v.getUTCMinutes();
    if (typeof v === 'number') return Math.round((v - Math.floor(v)) * 1440);
    return null;
  }

  // desloca referências A1 (sem $) em uma fórmula, ignorando textos entre aspas
  function shiftFormula(f, off) {
    let out = '', i = 0;
    while (i < f.length) {
      if (f[i] === '"') { const j = f.indexOf('"', i + 1); const k = j < 0 ? f.length : j + 1; out += f.slice(i, k); i = k; continue; }
      const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/.exec(f.slice(i));
      const prev = i > 0 ? f[i - 1] : '';
      if (m && !/[A-Za-z0-9_.]/.test(prev)) {
        const row = m[3] ? +m[4] : +m[4] + off; // pode ficar <= 0 (tratado por quem chama)
        out += m[1] + m[2] + m[3] + row; i += m[0].length; continue;
      }
      out += f[i]; i++;
    }
    return out;
  }

  // ---------- leitura dos blocos ----------
  function findBlocks(ws) {
    const blocks = [];
    const last = ws.rowCount;
    for (let r = 1; r <= last; r++) {
      if (norm(txt(ws.getCell(r, 2).value)) !== 'CONTROLE DE TICKET') continue;
      const b = { start: r, end: null, header: null, cols: {}, h: {} };
      for (let k = r; k <= Math.min(last, r + 8); k++) {
        const row = ws.getRow(k);
        row.eachCell({ includeEmpty: false }, (c, col) => {
          const t = norm(txt(c.value));
          if (t === 'MOTORISTA') b.h.nome = [k, firstValCol(ws, k, col)];
          if (t === 'DATA INICIO FECHAMENTO') b.h.ini = [k, firstValCol(ws, k, col)];
          if (t === 'DATA FINAL FECHAMENTO') b.h.fim = [k, firstValCol(ws, k, col)];
          if (t === 'VALOR ALMOCO') b.h.al = [k, firstValCol(ws, k, col)];
          if (t === 'VALOR JANTA') b.h.jt = [k, firstValCol(ws, k, col)];
          if (t === 'VALOR PERNOITE') b.h.pe = [k, firstValCol(ws, k, col)];
          if (t === 'DATA' && col <= 3 && !b.header) b.header = k;
        });
      }
      if (!b.header) continue;
      ws.getRow(b.header).eachCell((c, col) => {
        const t = norm(txt(c.value));
        const map = { DATA: 'data', 'HORA INICIAL': 'ini', 'HORA FINAL': 'fim', ATIVIDADE: 'ativ', PLACA: 'placa', AL: 'AL', JT: 'JT', PE: 'PE' };
        if (map[t] && !b.cols[map[t]]) b.cols[map[t]] = col;
      });
      for (let k = b.header + 1; k <= Math.min(last, b.header + 80); k++) {
        if (norm(txt(ws.getCell(k, 2).value)) === 'ASSINATURA DO MOTORISTA') { b.end = k; break; }
        if (norm(txt(ws.getCell(k, 2).value)) === 'CONTROLE DE TICKET') break;
      }
      // linhas de dados: até a linha com o rótulo "AL" na coluna AL
      b.dataFirst = b.header + 1; b.dataLast = b.header + 32;
      if (b.cols.AL) for (let k = b.header + 1; k <= b.header + 40; k++) if (norm(txt(ws.getCell(k, b.cols.AL).value)) === 'AL') { b.dataLast = k - 1; break; }
      if (!b.end) b.end = b.dataLast + 12;
      b.iniSerial = b.h.ini ? cellSerial(ws.getCell(b.h.ini[0], b.h.ini[1]).value) : null;
      b.firstDay = cellSerial(ws.getCell(b.dataFirst, 2).value);
      b.nome = b.h.nome ? txt(ws.getCell(b.h.nome[0], b.h.nome[1]).value).trim() : '';
      blocks.push(b);
    }
    return blocks;
  }
  function firstValCol(ws, row, labelCol) {
    // célula de valor = primeira célula à direita fora do merge do rótulo
    const lab = ws.getCell(row, labelCol);
    let c = labelCol + 1;
    while (c < labelCol + 6 && ws.getCell(row, c).isMerged && ws.getCell(row, c).master.address === lab.address) c++;
    return c;
  }

  // ---------- cópia de bloco ----------
  // linha de separação (faixa roxa) logo acima de "CONTROLE DE TICKET": procura até 3 linhas acima do bloco
  const ehFaixa = row => { for (let c = 1; c <= 4; c++) { const f = row.getCell(c).fill; if (f && f.fgColor && /7030A0$/i.test(f.fgColor.argb || '')) return true; } return false; };
  function acharFaixa(ws, start) { for (let r = start - 1; r >= Math.max(1, start - 3); r--) if (ehFaixa(ws.getRow(r))) return r; return null; }

  // copia o bloco b (formato, mesclagens, fórmulas) e põe a faixa roxa na linha logo acima do bloco novo
  function copyBlock(src, b, dst, off) {
    for (let r = b.start; r <= b.end; r++) {
      const sr = src.getRow(r), dr = dst.getRow(r + off);
      if (sr.height) dr.height = sr.height;
      const maxC = Math.max(sr.cellCount, 26);
      for (let c = 1; c <= maxC; c++) {
        const sc = sr.getCell(c), dc = dr.getCell(c);
        dc.style = JSON.parse(JSON.stringify(sc.style || {}));
        if (sc.isMerged && sc.master.address !== sc.address) continue;
        if (sc.type === 6 /* Formula */) {
          const f = sc.formula ? shiftFormula(sc.formula, off) : null;
          dc.value = f && !/(^|[^A-Za-z0-9_$])\$?[A-Z]{1,3}\$?(-\d+|0)(?!\d)/.test(f) ? { formula: f } : null; // referência antes da linha 1: descarta
        } else dc.value = sc.value && typeof sc.value === 'object' && !(sc.value instanceof Date) ? JSON.parse(JSON.stringify(sc.value)) : sc.value;
      }
    }
    const merges = (src.model.merges || []);
    for (const m of merges) {
      const [a, z] = m.split(':');
      const ra = +a.replace(/[A-Z]+/, ''), rz = +z.replace(/[A-Z]+/, '');
      if (ra >= b.start && rz <= b.end) {
        try { dst.mergeCells(a.replace(/\d+/, ra + off) + ':' + z.replace(/\d+/, rz + off)); } catch (e) { /* já mesclado */ }
      }
    }
    // faixa: a do próprio bloco ou, se ele não tiver, a de qualquer bloco anterior da aba
    const alvo = b.start + off - 1;
    if (alvo >= 1 && !ehFaixa(dst.getRow(alvo))) {
      let fr = acharFaixa(src, b.start);
      if (!fr) for (const x of findBlocks(src).reverse()) { if (x.start < b.start && (fr = acharFaixa(src, x.start))) break; }
      if (fr) {
        const sr = src.getRow(fr), dr = dst.getRow(alvo);
        if (sr.height) dr.height = sr.height;
        for (let c = 1; c <= Math.max(sr.cellCount, 26); c++) dr.getCell(c).style = JSON.parse(JSON.stringify(sr.getCell(c).style || {}));
      }
    }
  }

  // ---------- escrita de um período ----------
  function setTime(cell, min) {
    cell.value = min == null ? null : new Date(Date.UTC(1899, 11, 30, Math.floor(min / 60), min % 60));
    if (min != null && (!cell.numFmt || cell.numFmt === 'General')) cell.numFmt = 'hh:mm';
  }

  function fillBlock(ws, b, dias, opt) {
    const C = b.cols;
    if (b.h.ini) ws.getCell(b.h.ini[0], b.h.ini[1]).value = serialToDate(opt.ini);
    if (b.h.fim) ws.getCell(b.h.fim[0], b.h.fim[1]).value = serialToDate(opt.fim);
    if (opt.nome && b.h.nome) {
      const nc = ws.getCell(b.h.nome[0], b.h.nome[1]);
      if (match.score(opt.nome, txt(nc.value)) < 0.6) nc.value = opt.nome; // cabeçalho vazio ou copiado de outro motorista
    }
    if (opt.valores) {
      if (opt.valores.al != null && b.h.al) ws.getCell(b.h.al[0], b.h.al[1]).value = opt.valores.al;
      if (opt.valores.jt != null && b.h.jt) ws.getCell(b.h.jt[0], b.h.jt[1]).value = opt.valores.jt;
      if (opt.valores.pe != null && b.h.pe) ws.getCell(b.h.pe[0], b.h.pe[1]).value = opt.valores.pe;
    }
    const cols = [C.data, C.ini, C.fim, C.ativ, C.placa, C.AL, C.JT, C.PE].filter(Boolean);
    const lastDataCol = Math.max(...cols);
    let k = 0;
    for (let r = b.dataFirst; r <= b.dataLast; r++, k++) {
      const dia = dias[k];
      for (let c = 2; c <= lastDataCol; c++) { const cell = ws.getCell(r, c); if (!(cell.isMerged && cell.master.address !== cell.address)) { cell.value = null; if (cell._comment) cell._comment = undefined; } }
      if (!dia) continue;
      ws.getCell(r, C.data || 2).value = serialToDate(dia.serial);
      if (C.ini) setTime(ws.getCell(r, C.ini), dia.C);
      if (C.fim) setTime(ws.getCell(r, C.fim), dia.D);
      if (C.ativ) ws.getCell(r, C.ativ).value = dia.E || null;
      if (C.placa && opt.placa) ws.getCell(r, C.placa).value = dia.placa || null;
      if (C.AL) ws.getCell(r, C.AL).value = dia.AL ? 'X' : null;
      if (C.JT) ws.getCell(r, C.JT).value = dia.JT ? 'X' : null;
      if (C.PE) ws.getCell(r, C.PE).value = dia.PE ? 'X' : null;
      if (dia.alertas.length && C.ativ) ws.getCell(r, C.ativ).note = 'CONFERIR: ' + dia.alertas.join(' | ');
    }
    // texto do período seguinte em "Valor a antecipar"
    for (let r = b.start; r <= b.end; r++) {
      const row = ws.getRow(r);
      row.eachCell((cell, col) => {
        if (norm(txt(cell.value)).startsWith('VALOR A ANTECIPAR')) {
          const nIni = addMonths(opt.ini, 1), nFim = addMonths(opt.fim, 1);
          const t = ws.getCell(r, col + 1);
          if (typeof t.value === 'string' || t.value == null) t.value = fmtDate(nIni) + ' a ' + fmtDate(nFim);
          for (let c2 = col + 2; c2 <= col + 8; c2++) { const x = ws.getCell(r, c2); if (typeof x.value === 'string' && x.value.length > 25) x.value = null; }
        }
      });
    }
  }
  function addMonths(serial, n) { const d = serialToDate(serial); return dateToSerial(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate()))); }

  // linha e coluna "DIAS" do cálculo para pagamento
  function pagamento(ws, b) {
    const o = {};
    for (let r = b.start; r <= b.end; r++) ws.getRow(r).eachCell((cell, col) => {
      const t = norm(txt(cell.value));
      if (t === 'DIAS') o.colDias = col;
      if (t.startsWith('VALOR ANTECIPADO')) o.antecipado = r;
      if (t.startsWith('VALOR A ANTECIPAR')) o.aAntecipar = r;
      if (t.startsWith('VALOR UTILIZADO')) o.utilizado = r;
    });
    return o;
  }

  function lastDayFora(ws, b) {
    for (let r = b.dataLast; r >= b.dataFirst; r--) {
      if (cellSerial(ws.getCell(r, 2).value) == null) continue;
      return cellMinutes(ws.getCell(r, b.cols.fim || 4).value) === 1439;
    }
    return false;
  }

  /* Processo principal.
     wb: ExcelJS.Workbook da planilha de tickets; drivers: saída de core.parseReport.
     opt: { ini, fim (seriais), valores:{al,jt,pe}|null, placa:bool, regras:{...} } */
  /* Cores por tipo de dia (formatação condicional, como as regras que já existem nas folhas antigas):
     a cor acompanha o texto da coluna ATIVIDADE, inclusive se ele for digitado ou mudado à mão depois.
     PERNOITOU NA BASE = amarelo; DSR / DSE / DESCANSO SEMANAL = verde; FÉRIAS = roxo. Pinta a linha do dia (DATA até PE). */
  const CORES = [
    { nome: 'base', cor: 'FFFFFF00', f: e => 'AND(ISNUMBER(SEARCH("PERNOIT",' + e + ')),ISNUMBER(SEARCH("BASE",' + e + ')))' },
    { nome: 'dsr', cor: 'FF92D050', f: e => 'OR(TRIM(' + e + ')="DSR",TRIM(' + e + ')="DSE",LEFT(TRIM(' + e + '),16)="DESCANSO SEMANAL")' },
    { nome: 'ferias', cor: 'FFB4A7D6', f: e => 'OR(LEFT(TRIM(' + e + '),6)="FÉRIAS",LEFT(TRIM(' + e + '),6)="FERIAS")' },
  ];
  function colorirDias(ws, b) {
    const C = b.cols;
    if (!C.ativ) return;
    const last = Math.max(...[C.data, C.ini, C.fim, C.ativ, C.placa, C.AL, C.JT, C.PE].filter(Boolean));
    const col = n => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
    const ref = 'B' + b.dataFirst + ':' + col(last) + b.dataLast;
    const e = '$' + col(C.ativ) + b.dataFirst;
    // prioridade própria e única (o ExcelJS repetiria a maior prioridade que já existe na aba)
    let p = 0;
    for (const cf of ws.conditionalFormattings || []) for (const r of cf.rules || []) p = Math.max(p, r.priority || 0);
    ws.addConditionalFormatting({
      ref,
      rules: CORES.map(x => ({ type: 'expression', priority: ++p, formulae: [x.f(e)],
        style: { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: x.cor }, bgColor: { argb: x.cor } } } })),
    });
  }

  function preencher(wb, drivers, opt) {
    const resumo = [];
    const sheets = wb.worksheets.map(ws => {
      const blocks = findBlocks(ws);
      const lastB = blocks[blocks.length - 1];
      const recente = lastB && lastB.iniSerial ? lastB.iniSerial : 0;
      return { ws, blocks, nomes: [ws.name].concat(blocks.slice(-2).map(b => b.nome).filter(Boolean)), recente };
    });
    const usados = new Map();
    // modelo para motoristas novos: aba com bloco mais recente
    const modelo = sheets.filter(s => s.blocks.length).sort((a, b) => b.recente - a.recente)[0];

    for (const d of drivers) {
      const r = { motorista: d.nome, cadastros: d.cadastros, aba: null, acao: '', dias: 0, AL: 0, JT: 0, PE: 0, alertas: [] };
      // pontuação: nome da aba vale mais que o nome do cabeçalho (cabeçalhos às vezes foram copiados de outra aba)
      let best = null, bs = 0;
      for (const s of sheets) {
        const st = match.score(d.nome, s.ws.name) + 0.01;
        const sh = Math.max(0, ...s.nomes.slice(1).map(n => match.score(d.nome, n)));
        let sc = Math.max(st, sh) + (s.recente > opt.ini - 400 ? 0.005 : 0);
        if (sc > bs) { bs = sc; best = s; }
      }
      let s = bs >= 0.6 ? best : null;
      if (s && usados.has(s.ws.name)) { r.alertas.push('aba já usada por ' + usados.get(s.ws.name)); s = null; }
      let ws, b;
      if (!s) {
        if (!modelo) { r.acao = 'sem aba e sem modelo'; resumo.push(r); continue; }
        let nome = d.nome.replace(/[\\/?*\[\]:]/g, ' ').trim().slice(0, 31);
        while (wb.getWorksheet(nome)) nome = nome.slice(0, 28) + ' ' + Math.floor(Math.random() * 90 + 10);
        ws = wb.addWorksheet(nome);
        const mb = modelo.blocks[modelo.blocks.length - 1];
        modelo.ws.columns.forEach((col, i) => { if (col && col.width) ws.getColumn(i + 1).width = col.width; });
        copyBlock(modelo.ws, mb, ws, 2 - mb.start);
        b = findBlocks(ws)[0];
        const nc = ws.getCell(b.h.nome[0], b.h.nome[1]); nc.value = d.nome;
        const nv = pagamento(ws, b);
        if (nv.colDias && nv.antecipado) ws.getCell(nv.antecipado, nv.colDias).value = 0;
        if (nv.colDias && nv.aAntecipar) ws.getCell(nv.aAntecipar, nv.colDias).value = opt.diasAntecipar != null ? opt.diasAntecipar : 20;
        r.acao = 'ABA NOVA criada (copiada do modelo de ' + modelo.ws.name + ')';
        r.alertas.push('motorista sem aba na planilha' + (best ? ' (mais parecido: ' + best.ws.name + ')' : ''));
        // pagamento antecipado do mês passado não existe para aba nova
      } else {
        ws = s.ws;
        b = s.blocks.find(x => x.iniSerial === opt.ini || x.firstDay === opt.ini);
        if (b) {
          r.acao = 'preencheu a folha que já existia';
          const preenchidas = [];
          for (let rr = b.dataFirst; rr <= b.dataLast; rr++) if (ws.getCell(rr, b.cols.fim || 4).value != null || (b.cols.ativ && ws.getCell(rr, b.cols.ativ).value != null)) preenchidas.push(rr);
          if (preenchidas.length) r.alertas.push(preenchidas.length + ' dia(s) já tinham dados e foram substituídos');
        } else {
          const last = s.blocks[s.blocks.length - 1];
          if (!last) { r.acao = 'aba sem bloco modelo'; resumo.push(r); continue; }
          const prev = s.blocks[s.blocks.length - 2];
          const gap = prev ? Math.max(2, Math.min(6, last.start - prev.end)) : 3;
          const off = last.end + gap - last.start;
          copyBlock(ws, last, ws, off);
          b = findBlocks(ws).find(x => x.start === last.start + off);
          const pv = pagamento(ws, last), nv = pagamento(ws, b);
          if (pv.colDias && nv.colDias && pv.aAntecipar && nv.antecipado) {
            ws.getCell(nv.antecipado, nv.colDias).value = ws.getCell(pv.aAntecipar, pv.colDias).value;
            // período do adiantamento = folha anterior (a fórmula antiga apontava para o rótulo "DATA:")
            let ultimo = last.dataFirst;
            for (let rr = last.dataFirst; rr <= last.dataLast; rr++) if (cellSerial(ws.getCell(rr, 2).value) != null) ultimo = rr;
            if (nv.colDias > 2) {
              ws.getCell(nv.antecipado, nv.colDias - 2).value = { formula: 'B' + last.dataFirst };
              ws.getCell(nv.antecipado, nv.colDias - 1).value = { formula: 'B' + ultimo };
            }
            if (nv.aAntecipar) ws.getCell(nv.aAntecipar, nv.colDias).value = opt.diasAntecipar != null ? opt.diasAntecipar : 20;
          }
          r.acao = 'nova folha adicionada abaixo da última (linha ' + b.start + ')';
        }
        usados.set(ws.name, d.nome);
      }
      r.aba = ws.name;
      // o dia anterior ao período terminou 23:59?
      const blocksNow = findBlocks(ws);
      const idx = blocksNow.findIndex(x => x.start === b.start);
      const anterior = idx > 0 ? blocksNow[idx - 1] : null;
      const inicioFora = anterior ? lastDayFora(ws, anterior) : false;
      // o hub manda os dias já conferidos (com as correções da tela); sem isso, calcula do relatório
      const prontos = opt.folhaDe ? opt.folhaDe(d.nome) : null;
      const dias = prontos ? prontos.dias : core.computeDays(d.eventos, opt.ini, opt.fim, Object.assign({ inicioFora }, opt.regras || {})).dias;
      fillBlock(ws, b, dias, { ini: opt.ini, fim: opt.fim, valores: opt.valores, placa: opt.placa, nome: d.nome });
      colorirDias(ws, b);
      // "Valor utilizado": período = 1º e último dia desta folha (a fórmula copiada pulava o último dia)
      const pg = pagamento(ws, b);
      if (prontos && pg.colDias) {
        if (pg.antecipado && prontos.antecipados != null) ws.getCell(pg.antecipado, pg.colDias).value = prontos.antecipados;
        if (pg.aAntecipar) ws.getCell(pg.aAntecipar, pg.colDias).value = prontos.antecipar;
      }
      if (pg.utilizado && pg.colDias > 2 && dias.length) {
        ws.getCell(pg.utilizado, pg.colDias - 2).value = { formula: 'B' + b.dataFirst };
        ws.getCell(pg.utilizado, pg.colDias - 1).value = { formula: 'B' + (b.dataFirst + Math.min(dias.length, b.dataLast - b.dataFirst + 1) - 1) };
      }
      r.dias = dias.filter(x => x.AL).length; r.AL = r.dias;
      r.JT = dias.filter(x => x.JT).length; r.PE = dias.filter(x => x.PE).length;
      r.linhas = dias;
      for (const x of dias) for (const a of x.alertas) r.alertas.push(fmtDate(x.serial) + ': ' + a);
      if (d.cadastros > 1) r.alertas.unshift('motorista com ' + d.cadastros + ' cadastros no relatório: eventos somados');
      resumo.push(r);
    }
    // motoristas com aba recente que não vieram no relatório
    const faltando = sheets.filter(s => s.recente >= addMonths(opt.ini, -1) && !usados.has(s.ws.name)).map(s => s.ws.name);
    if (wb.calcProperties) wb.calcProperties.fullCalcOnLoad = true;
    limparResultados(wb);
    return { resumo, faltando };
  }

  /* O ExcelJS grava "NaN" como resultado guardado de fórmulas cujo resultado era texto numa célula com formato de data
     (ex.: =B1872 que mostra "DATA:"). O Excel acusa "conteúdo ilegível". Apaga só esse resultado guardado:
     a planilha recalcula ao abrir (fullCalcOnLoad). Vale para todas as abas, novas e antigas. */
  function limparResultados(wb) {
    let n = 0;
    for (const ws of wb.worksheets) {
      ws.eachRow({ includeEmpty: false }, row => {
        row.eachCell({ includeEmpty: false }, cell => {
          const v = cell.value;
          if (!v || typeof v !== 'object' || !('result' in v)) return;
          const r = v.result;
          const ruim = (r instanceof Date && isNaN(r.getTime())) || (typeof r === 'number' && !isFinite(r));
          if (!ruim) return;
          const nv = Object.assign({}, v); delete nv.result;
          cell.value = nv; n++;
        });
      });
    }
    return n;
  }


  /* ExcelJS perde o texto das notas gravadas sem formatação (<text><t>..</t></text>, como o Google exporta) e as salva vazias.
     sjs = a mesma planilha lida pelo SheetJS (que lê essas notas): devolve o texto às notas que ficaram vazias. */
  function restaurarNotas(wb, sjs) {
    let n = 0;
    for (const ws of wb.worksheets) {
      const s = sjs && sjs.Sheets && sjs.Sheets[ws.name];
      if (!s) continue;
      for (const k in s) {
        if (k[0] === '!') continue;
        const c = s[k];
        if (!c || !c.c || !c.c.length) continue;
        const t = c.c.map(x => x.t || '').join('\n').trim();
        if (!t) continue;
        const cell = ws.getCell(k);
        const nt = cell.note;
        const atual = !nt ? '' : typeof nt === 'string' ? nt : (nt.texts || []).map(x => x.text || '').join('');
        if (atual.trim()) continue;
        cell.note = nt && typeof nt === 'object' ? Object.assign({}, nt, { texts: [{ text: t }] }) : t;
        n++;
      }
    }
    return n;
  }

  /* Lê da planilha o que o mês novo precisa saber do mês anterior de um motorista:
     dias já antecipados e se o último dia terminou 23:59. null = motorista sem aba. */
  function mesAnterior(wb, nome, ini) {
    let best = null, bs = 0;
    for (const ws of wb.worksheets) {
      const blocks = findBlocks(ws); if (!blocks.length) continue;
      const rec = blocks[blocks.length - 1].iniSerial || 0;
      const sc = Math.max(match.score(nome, ws.name) + 0.01, ...blocks.slice(-2).map(b => match.score(nome, b.nome))) + (rec > ini - 400 ? 0.005 : 0);
      if (sc > bs) { bs = sc; best = { ws, blocks }; }
    }
    if (!best || bs < 0.6) return null;
    const num = v => { if (v && typeof v === 'object' && 'result' in v) v = v.result; return typeof v === 'number' && isFinite(v) ? Math.round(v) : null; };
    const { ws, blocks } = best;
    const ler = (b, linha) => { const p = pagamento(ws, b); return p.colDias && p[linha] ? num(ws.getCell(p[linha], p.colDias).value) : null; };
    const i = blocks.findIndex(b => b.iniSerial === ini || b.firstDay === ini);
    const ant = i >= 0 ? blocks[i - 1] : blocks.filter(b => (b.iniSerial || 0) < ini).pop();
    // só vale a folha imediatamente anterior (o fechamento começa no máximo 32 dias antes)
    const vizinha = ant && ini - (ant.iniSerial || 0) <= 32 ? ant : null;
    let antecipados = i >= 0 ? ler(blocks[i], 'antecipado') : null;
    if (antecipados == null && vizinha) antecipados = ler(vizinha, 'aAntecipar');
    return { antecipados, inicioFora: vizinha ? lastDayFora(ws, vizinha) : false };
  }

  const api = { preencher, mesAnterior, colorirDias, CORES, restaurarNotas, limparResultados, findBlocks, shiftFormula, fmtDate, dateToSerial, serialToDate, addMonths };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TicketWriter = api;
})(typeof window !== 'undefined' ? window : globalThis);
