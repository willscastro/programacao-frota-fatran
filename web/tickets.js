// RH > Tickets dos motoristas: lê o relatório de jornada, calcula almoço/janta/pernoite, deixa corrigir os dias,
// calcula o pagamento, guarda o mês no banco e imprime a folha para assinar.
// Os arquivos são lidos no navegador e não são enviados; o que vai para o banco é o resultado, ao clicar em Salvar.
// Regras de cálculo: tickets/core.js, match.js e writer.js (vieram da extensão "Fatran · Preencher tickets").
// Quem tem só rh.consultar vê tudo e imprime, mas não lança nem altera (o banco também recusa).
// Depende de app.js, inicio.js, docs.js e rh.js.

const TK_XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const TK_ATIVIDADES = ["PERNOITOU NA BASE", "DSR", "FÉRIAS", "FALTA", "ATESTADO", "AGUARDANDO PROGRAMAÇÃO"];
const TK_SEM_TICKET = /^(DSR|DSE|DESCANSO SEMANAL|F[ÉE]RIAS|FALTA|ATESTADO)\b/i;
const TK_AVISO = "Essa é sua folha de controle de trabalhos executados, o correto preenchimento é indispensável para o pagamento de seus ticket´s. Lembrando que o Almoço é pago sempre que o colaborador estiver a trabalho, a janta é paga sempre que estiver a trabalho após as 20:00 hrs e o pernoite sempre que estiver a trabalho após as 00:00 hrs.";

async function carregarTickets(comPlanilha) {
  if (!window.XLSX) await carregarScript(URL_XLSX);
  if (!window.TicketCore) await carregarScript("tickets/core.js");
  if (!window.TicketMatch) await carregarScript("tickets/match.js");
  if (!window.TicketWriter) await carregarScript("tickets/writer.js");
  if (comPlanilha && !window.ExcelJS) await carregarScript("tickets/exceljs.min.js"); // versão corrigida: não trocar pela original
}
const podeLancarTickets = () => can("rh.tickets");
function podeSairTickets() {
  if (S.semSalvar && !confirm("Há alterações que não foram salvas. Sair mesmo assim?")) return false;
  S.semSalvar = false; return true;
}
window.addEventListener("beforeunload", (e) => { if (S.semSalvar) e.preventDefault(); });

// ---------- contas ----------
const tkSerial = (iso) => Math.round(Date.parse(iso + "T00:00:00Z") / 864e5) + 25569;
const tkIso = (s) => new Date((s - 25569) * 864e5).toISOString().slice(0, 10);
const tkData = (s) => dataBR(tkIso(s));
const tkHora = (m) => (m == null ? "" : String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"));
const tkConta = (f, k) => f.dias.filter((d) => d[k]).length;
const tkConferir = (f) => f.dias.filter((d) => d.alertas.length && !d.conferido).length;
// valores do mês em centavos, para o total não acumular erro de arredondamento
function tkPagamento(f, v) {
  const c = (n) => Math.round(n * 100), dia = c(v.al) + c(v.jt) + c(v.pe);
  const usado = tkConta(f, "AL") * c(v.al) + tkConta(f, "JT") * c(v.jt) + tkConta(f, "PE") * c(v.pe);
  const antecipado = f.antecipados == null ? null : f.antecipados * dia, antecipar = f.antecipar * dia;
  const r = (n) => (n == null ? null : n / 100);
  return { usado: r(usado), antecipado: r(antecipado), antecipar: r(antecipar), diferenca: antecipado == null ? null : r(antecipado - usado), total: antecipado == null ? null : r(antecipar - (antecipado - usado)) };
}

// ---------- lista dos meses ----------
async function telaTickets() {
  S.tela = "tickets"; S.semSalvar = false;
  const corpo = h("div", {}, h("p", { class: "hint" }, "Carregando…"));
  cascaRH("m_ticket", "Tickets dos motoristas", "Um lançamento por mês, do dia 15 ao dia 14.", { nome: "RH", ir: telaRH },
    h("div", { class: "ed-barra" }, h("h2", { style: "flex:1;margin:0;font-size:18px" }, "Meses lançados"), h("button", { type: "button", onclick: () => telaIndicadoresTickets() }, ic("m_painel"), " Histórico e indicadores"), podeLancarTickets() ? h("button", { type: "button", class: "tk-pri", onclick: () => telaNovoTicket() }, "Lançar mês") : null), corpo);
  const { data, error } = await sb.from("rh_ticket_fechamentos").select("*").order("inicio", { ascending: false }).limit(60);
  if (error) { corpo.replaceChildren(h("div", { class: "err" }, traduzErro(error))); return; }
  if (!data.length) { corpo.replaceChildren(h("p", { class: "tk-info" }, "Nenhum mês lançado ainda." + (podeLancarTickets() ? " Clique em Lançar mês e anexe o relatório de jornada." : ""))); return; }
  corpo.replaceChildren(h("div", { class: "tk-meses" }, data.map((m) => h("button", { type: "button", class: "tk-mes", onclick: () => abrirMesTicket(m) },
    h("b", {}, dataBR(m.inicio) + " a " + dataBR(m.fim)),
    h("span", { class: "ed-chip " + (m.situacao === "fechado" ? "ok" : "falta") }, m.situacao === "fechado" ? "Fechado" : "Em aberto"),
    h("span", { class: "tk-quando" }, "Salvo em " + dtCurta(m.atualizado_em))))));
}
async function folhasDoMes(id) {
  const { data, error } = await sb.from("rh_ticket_folhas").select("motorista,dias,dias_antecipados,dias_antecipar").eq("fechamento_id", id).order("motorista");
  if (error) throw error;
  return data.map((f) => ({ motorista: f.motorista, dias: f.dias, antecipados: f.dias_antecipados, antecipar: f.dias_antecipar }));
}
async function abrirMesTicket(m) {
  try {
    const folhas = await folhasDoMes(m.id);
    telaMesTicket({ id: m.id, versao: m.versao, situacao: m.situacao, ini: tkSerial(m.inicio), fim: tkSerial(m.fim), valores: { al: Number(m.valor_al), jt: Number(m.valor_jt), pe: Number(m.valor_pe) }, folhas });
  } catch (e) { toast(traduzErro(e)); }
}

// ---------- lançar mês ----------
function tkSolta(texto, aceita, aoEscolher) {
  const inp = h("input", { type: "file", accept: aceita, style: "display:none", onchange: () => { const a = inp.files[0]; inp.value = ""; if (a) aoEscolher(a, b); } });
  const b = h("button", { type: "button", class: "tk-solta", onclick: () => inp.click() }, ic("upload"), h("span", {}, texto));
  b.addEventListener("dragover", (e) => { e.preventDefault(); b.classList.add("sobre"); });
  b.addEventListener("dragleave", () => b.classList.remove("sobre"));
  b.addEventListener("drop", (e) => { e.preventDefault(); b.classList.remove("sobre"); const a = e.dataTransfer.files[0]; if (a) aoEscolher(a, b); });
  return h("div", {}, b, inp);
}
function tkMarcar(b, nome, ok) { Object.assign(ICONES, { ok: '<path d="M20 6 9 17l-5-5"/>' }); b.classList.toggle("ok", ok); b.replaceChildren(ic(ok ? "ok" : "upload"), h("span", {}, nome)); }
async function lerPlanilhaTickets(arq) {
  const buf = await arq.arrayBuffer(), u = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (u[0] !== 0x50 || u[1] !== 0x4b) throw new Error("Esse arquivo não é .xlsx. No Google: Arquivo > Fazer download > Microsoft Excel.");
  return buf;
}
function telaNovoTicket() {
  S.tela = "tickets-novo"; S.semSalvar = false;
  let motoristas = null, planilha = null;
  const f = { ini: h("input", { type: "date" }), fim: h("input", { type: "date" }) };
  const n = (v, extra) => h("input", { type: "number", min: "0", step: "0.01", value: v, ...extra });
  Object.assign(f, { al: n("33"), jt: n("33"), pe: n("37"), antecipar: n("20", { step: "1", max: "31" }) });
  const infoRel = h("div", { class: "tk-info", role: "status" }), infoPla = h("div", { class: "tk-info", role: "status" }), st = h("span", { class: "ed-cont", role: "status" });
  const btn = h("button", { type: "button", class: "tk-pri", disabled: true, onclick: calcular }, "Calcular tickets");
  const campo = (rotulo, el) => h("div", {}, h("label", {}, rotulo, el));
  cascaRH("m_ticket", "Lançar mês", "Anexe o relatório de jornada. Depois você confere e corrige os dias antes de salvar.", { nome: "Tickets", ir: telaTickets },
    h("div", { class: "tk-dois" },
      h("section", { class: "tk-passo" }, h("h2", {}, "Relatório de jornada"), h("p", { class: "hint" }, "O arquivo ControleJornada (.xls) do rastreador. Exporte depois que o período terminar."),
        tkSolta("Escolher ou soltar o relatório", ".xls,.xlsx", lerRel), infoRel),
      h("section", { class: "tk-passo" }, h("h2", {}, "Planilha atual (opcional)"), h("p", { class: "hint" }, "Só para o primeiro mês: traz da planilha do DP (.xlsx) os dias já antecipados de cada motorista. Depois o sistema lembra sozinho."),
        tkSolta("Escolher ou soltar a planilha", ".xlsx", lerPla), infoPla)),
    h("section", { class: "tk-passo" }, h("h2", {}, "Período e valores"),
      h("div", { class: "tk-campos" }, campo("Início", f.ini), campo("Fim", f.fim), campo("Almoço (R$)", f.al), campo("Janta (R$)", f.jt), campo("Pernoite (R$)", f.pe), campo("Dias a antecipar", f.antecipar)),
      h("div", { class: "tk-acao" }, btn, st)));

  async function lerRel(arq, b) {
    motoristas = null; btn.disabled = true; infoRel.replaceChildren("Lendo…");
    try {
      await carregarTickets(false);
      const wb = XLSX.read(await arq.arrayBuffer(), { type: "array", raw: true });
      const mot = TicketCore.parseReport(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }));
      let min = Infinity, max = -Infinity, q = 0;
      for (const m of mot) for (const e of m.eventos) { q++; if (e.s < min) min = e.s; if (e.e > max) max = e.e; }
      if (!q) throw new Error("vazio");
      const d1 = Math.floor(min), d2 = Math.floor(max - 1e-6);
      let ini = d1 - 2; while (TicketWriter.serialToDate(ini).getUTCDate() !== 15) ini++; // fechamento: do dia 15 ao dia 14
      const fim = TicketWriter.addMonths(ini, 1) - 1;
      f.ini.value = tkIso(ini); f.fim.value = tkIso(fim);
      const dup = mot.filter((m) => m.cadastros > 1).map((m) => m.nome);
      motoristas = mot; tkMarcar(b, arq.name, true);
      infoRel.replaceChildren(mot.length + " motoristas, " + q.toLocaleString("pt-BR") + " eventos, de " + tkData(d1) + " a " + tkData(d2) + ".",
        ...(max <= fim + 1 ? [h("span", { class: "av" }, "O relatório termina antes do fim do período. Os últimos dias podem sair errados: prefira exportar de novo a partir do dia 15.")] : []),
        ...(dup.length ? [h("span", { class: "av" }, "Cadastro repetido, eventos somados: " + dup.join(", ") + ".")] : []));
    } catch (e) { tkMarcar(b, "Escolher ou soltar o relatório", false); infoRel.replaceChildren(h("div", { class: "err" }, "Não consegui ler esse arquivo. Use o relatório de jornada exportado do rastreador.")); }
    btn.disabled = !motoristas;
  }
  async function lerPla(arq, b) {
    planilha = null;
    try { planilha = await lerPlanilhaTickets(arq); tkMarcar(b, arq.name, true); infoPla.replaceChildren("A planilha não é alterada."); }
    catch (e) { tkMarcar(b, "Escolher ou soltar a planilha", false); infoPla.replaceChildren(h("div", { class: "err" }, e.message)); }
  }
  async function calcular() {
    const num = (el) => { const v = el.value === "" ? NaN : Number(el.value); return Number.isFinite(v) && v >= 0 ? v : null; };
    const valores = { al: num(f.al), jt: num(f.jt), pe: num(f.pe) }, antecipar = num(f.antecipar);
    if (!f.ini.value || !f.fim.value || f.fim.value < f.ini.value) return toast("Confira as datas do período.");
    const ini = tkSerial(f.ini.value), fim = tkSerial(f.fim.value);
    if (fim - ini > 31) return toast("O período pode ter no máximo 32 dias.");
    if (Object.values(valores).some((v) => v == null) || !Number.isInteger(antecipar) || antecipar > 31) return toast("Confira os valores e os dias a antecipar.");
    btn.disabled = true; st.textContent = "Calculando…";
    await new Promise((r) => setTimeout(r, 40)); // deixa a mensagem aparecer antes do trabalho pesado
    try {
      await carregarTickets(!!planilha);
      // o que já está no sistema: este mesmo mês (para não perder correções) e o mês anterior (dias antecipados e última noite)
      const q = await sb.from("rh_ticket_fechamentos").select("*").in("inicio", [tkIso(ini), tkIso(TicketWriter.addMonths(ini, -1))]);
      if (q.error) throw q.error;
      const salvo = q.data.find((x) => x.inicio === tkIso(ini)), ant = q.data.find((x) => x.inicio !== tkIso(ini));
      if (salvo && salvo.situacao === "fechado") throw new Error("Este mês já está fechado. Abra o mês e clique em Reabrir antes de lançar de novo.");
      if (salvo && !confirm("Este mês já foi lançado. Recalcular com o novo relatório? Os dias corrigidos à mão são mantidos.")) return;
      const fSalvo = salvo ? await folhasDoMes(salvo.id) : [], fAnt = ant ? await folhasDoMes(ant.id) : [];
      const achar = (lista, nome) => { const m = TicketMatch.best(nome, lista.map((x) => ({ chave: x, nomes: [x.motorista] }))); return m.cand ? m.cand.chave : null; };
      let wb = null;
      if (planilha) { wb = new ExcelJS.Workbook(); await wb.xlsx.load(planilha.slice(0)); }
      const folhas = motoristas.map((m) => {
        const pl = wb ? TicketWriter.mesAnterior(wb, m.nome, ini) : null, a = achar(fAnt, m.nome), s = achar(fSalvo, m.nome);
        const ult = a && a.dias.find((d) => d.serial === ini - 1);
        const inicioFora = ult ? ult.D === 1439 : !!(pl && pl.inicioFora);
        const manuais = new Map((s ? s.dias : []).filter((d) => d.manual || d.conferido).map((d) => [d.serial, d]));
        const dias = TicketCore.computeDays(m.eventos.map((e) => ({ ...e })), ini, fim, { inicioFora }).dias.map((d) => manuais.get(d.serial) || d);
        // sem mês anterior nem planilha não dá para saber: fica em branco para alguém informar
        const antecipados = s && s.antecipados != null ? s.antecipados : a ? a.antecipar : wb ? (pl ? pl.antecipados : 0) : fAnt.length ? 0 : null;
        return { motorista: m.nome, dias, antecipados, antecipar: s ? s.antecipar : antecipar };
      });
      const fora = fSalvo.filter((x) => !folhas.some((y) => achar([x], y.motorista))); // estavam no mês salvo e não vieram agora
      S.semSalvar = true;
      telaMesTicket({ id: salvo ? salvo.id : null, versao: salvo ? salvo.versao : null, situacao: "rascunho", ini, fim, valores, folhas: [...folhas, ...fora].sort((x, y) => x.motorista.localeCompare(y.motorista)) });
    } catch (e) { console.error(e); toast(traduzErro(e)); }
    finally { st.textContent = ""; btn.disabled = !motoristas; }
  }
}

// ---------- mês: conferir, corrigir, salvar, imprimir ----------
function telaMesTicket(mes) {
  S.tela = "tickets-mes";
  Object.assign(ICONES, { ok: '<path d="M20 6 9 17l-5-5"/>', imprimir: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/>' });
  const periodo = tkData(mes.ini) + " a " + tkData(mes.fim);
  const corpo = h("div", { class: "tk-res" });
  cascaRH("m_ticket", periodo, podeLancarTickets() ? "Clique no motorista para conferir e corrigir os dias." : "Somente consulta. Clique no motorista para ver os dias.", { nome: "Tickets", ir: telaTickets }, corpo);
  const travado = () => mes.situacao === "fechado", soVer = () => travado() || !podeLancarTickets();
  function mudou() { S.semSalvar = true; desenhar(); }

  function desenhar() {
    const soma = (k) => mes.folhas.reduce((t, f) => t + tkConta(f, k), 0);
    const pg = mes.folhas.map((f) => tkPagamento(f, mes.valores)), faltam = pg.filter((p) => p.total == null).length;
    const kpi = (t, v) => h("div", { class: "pn-kpi" }, h("div", { class: "hint" }, t), h("div", { class: "pn-n" }, v));
    const nDias = (f, k, rot) => h("input", { type: "number", min: "0", max: "31", step: "1", class: "tk-n", disabled: soVer(), value: f[k] == null ? "" : String(f[k]), "aria-label": rot + " de " + f.motorista,
      onchange: (e) => { const v = e.target.value === "" ? null : Number(e.target.value); if ((v == null && k === "antecipar") || (v != null && (!Number.isInteger(v) || v < 0 || v > 31))) { toast("Use um número de 0 a 31."); e.target.value = f[k] == null ? "" : f[k]; return; } f[k] = v; mudou(); } });
    const b = (rot, icone, fn, cls) => h("button", { type: "button", class: cls || "", onclick: fn }, icone ? ic(icone) : null, (icone ? " " : "") + rot);
    corpo.replaceChildren(
      h("div", { class: "ed-barra" }, h("span", { class: "ed-chip " + (travado() ? "ok" : "falta") }, travado() ? "Fechado" : S.semSalvar ? "Não salvo" : "Em aberto"), h("span", { style: "flex:1" }),
        mes.id ? b("Histórico", "historico", verHistorico) : null, b("Imprimir folhas", "imprimir", () => imprimirTickets(mes, mes.folhas)), podeLancarTickets() ? b("Preencher planilha do DP", "planilha", preencherPlanilha) : null,
        !podeLancarTickets() ? null : travado() ? b("Reabrir", null, () => situacao("rascunho")) : mes.id && !S.semSalvar ? b("Fechar mês", null, () => situacao("fechado")) : null,
        soVer() ? null : b("Salvar", null, salvar, "tk-pri")),
      h("div", { class: "pn-kpis", style: "margin:0 0 14px" }, kpi("Almoços", soma("AL")), kpi("Jantas", soma("JT")), kpi("Pernoites", soma("PE")),
        kpi("Valor utilizado", BRL(pg.reduce((t, p) => t + p.usado, 0))), kpi("Total a pagar", faltam ? "—" : BRL(pg.reduce((t, p) => t + p.total, 0))), kpi("Dias a conferir", mes.folhas.reduce((t, f) => t + tkConferir(f), 0))),
      faltam ? h("p", { class: "tk-info" }, h("span", { class: "av" }, (podeLancarTickets() ? "Informe os" : "O RH ainda não informou os") + " dias antecipados no mês passado de " + faltam + (faltam === 1 ? " motorista" : " motoristas") + (podeLancarTickets() ? " para calcular o total a pagar." : ". Sem isso não há total a pagar."))) : "",
      h("div", { class: "mn-tabela" }, h("table", {},
        h("thead", {}, h("tr", {}, ["Motorista", "Conferir"].map((t) => h("th", {}, t)), ["Almoço", "Janta", "Pernoite", "Utilizado", "Dias antecipados", "Dias a antecipar", "Total a pagar"].map((t) => h("th", { class: "n" }, t)))),
        h("tbody", {}, mes.folhas.map((f, i) => { const n = tkConferir(f); return h("tr", {},
          h("th", { scope: "row" }, h("button", { type: "button", class: "tk-abre", onclick: () => editarFolha(f) }, f.motorista)),
          h("td", {}, n ? h("span", { class: "ed-chip falta" }, ic("alerta"), " " + n + (n === 1 ? " dia" : " dias")) : h("span", { class: "ed-chip ok" }, ic("ok"), " Sem avisos")),
          ["AL", "JT", "PE"].map((k) => h("td", { class: "n" }, tkConta(f, k))), h("td", { class: "n" }, BRL(pg[i].usado)),
          h("td", { class: "n" }, nDias(f, "antecipados", "Dias antecipados")), h("td", { class: "n" }, nDias(f, "antecipar", "Dias a antecipar")),
          h("td", { class: "n" }, h("b", {}, pg[i].total == null ? "—" : BRL(pg[i].total)))); })))),
      h("p", { class: "tk-info" }, "Total a pagar = dias a antecipar − (dias antecipados − utilizado), com o dia valendo " + BRL(mes.valores.al + mes.valores.jt + mes.valores.pe) + ". " + (podeLancarTickets() ? "Férias, faltas e atestados não vêm no relatório: corrija clicando no motorista." : "")));
  }

  function editarFolha(f) {
    const tb = h("tbody"), tot = h("p", { class: "tk-info" }), ro = soVer();
    function linha(d) {
      const tr = h("tr", { class: d.E === "PERNOITOU NA BASE" ? "base" : /^(DSR|DSE)$/.test(d.E) ? "dsr" : /^F[ÉE]RIAS/.test(d.E) ? "ferias" : "" });
      const refaz = () => { d.manual = true; d.conferido = true; S.semSalvar = true; const nova = linha(d); tr.replaceWith(nova); total(); };
      const min = (v) => { const m = /^(\d\d):(\d\d)/.exec(v); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
      const regra = () => { d.AL = d.C != null || d.D != null; d.JT = d.D != null && d.D >= 1200; d.PE = d.D === 1439; }; // mesmas regras da folha
      const hora = (k, rot) => h("td", {}, h("input", { type: "time", disabled: ro, value: tkHora(d[k]), "aria-label": rot + " de " + tkData(d.serial), onchange: (e) => { d[k] = min(e.target.value); regra(); refaz(); } }));
      const cx = (k, rot) => { const c = h("input", { type: "checkbox", disabled: ro, checked: d[k], "aria-label": rot + " de " + tkData(d.serial), onchange: (e) => { d[k] = e.target.checked; refaz(); } }); return h("td", { class: "c" }, c); };
      const atv = h("input", { type: "text", maxlength: 80, disabled: ro, value: d.E || "", list: "tk-atividades", "aria-label": "Atividade de " + tkData(d.serial),
        onchange: (e) => { d.E = e.target.value.trim().toUpperCase(); if (TK_SEM_TICKET.test(d.E)) { d.C = d.D = null; d.AL = d.JT = d.PE = false; } refaz(); } });
      tr.append(h("td", {}, tkData(d.serial).slice(0, 5)), hora("C", "Início"), hora("D", "Fim"),
        h("td", { class: "at" }, atv, d.alertas.length && !d.conferido ? h("div", { class: "cf" }, "Conferir: " + d.alertas.join("; ") + " ", ro ? null : h("button", { type: "button", class: "tk-abre", onclick: () => { d.conferido = true; S.semSalvar = true; tr.replaceWith(linha(d)); total(); } }, "Está certo")) : null),
        cx("AL", "Almoço"), cx("JT", "Janta"), cx("PE", "Pernoite"));
      return tr;
    }
    function total() { const p = tkPagamento(f, mes.valores); tot.textContent = tkConta(f, "AL") + " almoços, " + tkConta(f, "JT") + " jantas, " + tkConta(f, "PE") + " pernoites. Utilizado: " + BRL(p.usado) + (p.total == null ? "." : ". Total a pagar: " + BRL(p.total) + "."); desenhar(); }
    tb.append(...f.dias.map(linha));
    const m = modal(f.motorista, h("div", {}, tot, h("datalist", { id: "tk-atividades" }, TK_ATIVIDADES.map((a) => h("option", { value: a }))),
      h("div", { style: "overflow:auto" }, h("table", { class: "tk-dias" }, h("thead", {}, h("tr", {}, ["Dia", "Início", "Fim", "Atividade"].map((t) => h("th", {}, t)), ["AL", "JT", "PE"].map((t) => h("th", { class: "c" }, t)))), tb)),
      h("div", { class: "row", style: "margin-top:12px" }, h("button", { type: "button", onclick: () => imprimirTickets(mes, [f]) }, "Imprimir folha"))));
    m.el.querySelector(".box").classList.add("tk-larga"); total();
  }

  async function verHistorico() {
    const { data, error } = await sb.rpc("rh_historico_tickets", { p_id: mes.id });
    if (error) return toast(traduzErro(error));
    modal("Histórico de " + periodo, h("table", { class: "tk-dias" }, h("thead", {}, h("tr", {}, ["Quando", "O que", "Quem"].map((t) => h("th", {}, t)))),
      h("tbody", {}, (data || []).map((x) => h("tr", {}, h("td", {}, dtCurta(x.em)), h("td", {}, x.o_que), h("td", {}, x.quem))))));
  }

  let ocupadoSalvando = false;
  async function salvar() {
    if (ocupadoSalvando) return; ocupadoSalvando = true;
    const { data, error } = await sb.rpc("rh_salvar_tickets", { p_inicio: tkIso(mes.ini), p_fim: tkIso(mes.fim), p_al: mes.valores.al, p_jt: mes.valores.jt, p_pe: mes.valores.pe, p_versao: mes.versao,
      p_folhas: mes.folhas.map((f) => ({ motorista: f.motorista, dias: f.dias, dias_antecipados: f.antecipados, dias_antecipar: f.antecipar })) });
    ocupadoSalvando = false;
    if (error) return toast(traduzErro(error));
    mes.id = data.id; mes.versao = data.versao; S.semSalvar = false; toast("Mês salvo."); desenhar();
  }
  async function situacao(nova) {
    const n = mes.folhas.reduce((t, f) => t + tkConferir(f), 0);
    if (nova === "fechado" && !confirm((n ? "Ainda há " + n + (n === 1 ? " dia" : " dias") + " a conferir. " : "") + "Fechar este mês? Ele fica travado até alguém reabrir.")) return;
    const { data, error } = await sb.rpc("rh_situacao_tickets", { p_id: mes.id, p_situacao: nova, p_versao: mes.versao });
    if (error) return toast(traduzErro(error));
    mes.situacao = data.situacao; mes.versao = data.versao; toast(nova === "fechado" ? "Mês fechado." : "Mês reaberto."); desenhar();
  }

  // Gera a planilha no formato antigo do DP, com os dias já corrigidos aqui
  function preencherPlanilha() {
    const info = h("div", { class: "tk-info", role: "status" });
    modal("Preencher planilha do DP", h("div", { class: "ed", style: "min-height:0;background:none" }, h("p", { class: "tk-info" }, "Escolha a planilha atual (.xlsx). O sistema gera um arquivo novo com este mês; a original não é alterada."),
      tkSolta("Escolher ou soltar a planilha", ".xlsx", async (arq, b) => {
        try {
          const buf = await lerPlanilhaTickets(arq); tkMarcar(b, arq.name, true); info.textContent = "Preenchendo… pode levar uns 15 segundos."; await new Promise((r) => setTimeout(r, 40));
          await carregarTickets(true);
          const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf.slice(0));
          TicketWriter.restaurarNotas(wb, XLSX.read(new Uint8Array(buf), { type: "array" })); // sem isso, notas antigas sairiam vazias
          const por = new Map(mes.folhas.map((f) => [f.motorista, f]));
          const r = TicketWriter.preencher(wb, mes.folhas.map((f) => ({ nome: f.motorista, eventos: [], cadastros: 1 })), { ini: mes.ini, fim: mes.fim, valores: mes.valores, placa: false,
            folhaDe: (nome) => { const f = por.get(nome); return { dias: f.dias.map((d) => ({ ...d, alertas: d.conferido ? [] : d.alertas })), antecipados: f.antecipados, antecipar: f.antecipar }; } });
          if (!r.resumo.some((x) => x.linhas)) throw new Error("A planilha não tem nenhuma folha CONTROLE DE TICKET para usar de modelo.");
          const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: TK_XLSX_MIME }));
          const a = h("a", { href: url, download: arq.name.replace(/\.xlsx$/i, "") + " - preenchido " + periodo.replace(/\//g, "-") + ".xlsx" });
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
          const lista = (t, l) => (l.length ? h("span", { class: "av" }, t + l.join(", ") + ".") : "");
          info.replaceChildren("Planilha baixada.",
            lista("Ficaram fora da planilha: ", r.resumo.filter((x) => !x.linhas).map((x) => x.motorista)),
            lista("Já tinham dias lançados neste período, substituídos no arquivo novo: ", r.resumo.filter((x) => x.alertas.some((y) => /foram substituídos/.test(y))).map((x) => x.motorista)),
            lista("Ganharam uma aba nova: ", r.resumo.filter((x) => /^ABA NOVA/.test(x.acao)).map((x) => x.motorista)),
            lista("Têm folha recente, mas não estão neste mês: ", r.faltando));
        } catch (e) { console.error(e); info.replaceChildren(h("div", { class: "err" }, e.message || String(e))); }
      }), info));
  }
  desenhar();
}

// ---------- folha para assinar (uma página A4 por motorista) ----------
function imprimirTickets(mes, folhas) {
  document.querySelectorAll(".tk-print").forEach((x) => x.remove());
  const cel = (t, c) => h("td", { class: c || "" }, t);
  const area = h("div", { class: "tk-print" }, folhas.map((f) => {
    const p = tkPagamento(f, mes.valores), lin = (r, d, v) => h("tr", {}, cel(r), cel(d, "c"), cel(v == null ? "—" : BRL(v), "n"));
    return h("section", {}, h("h1", {}, "Controle de ticket"), h("p", {}, h("b", {}, f.motorista), h("br"), "Período: " + tkData(mes.ini) + " a " + tkData(mes.fim)), h("p", { class: "av" }, TK_AVISO),
      h("table", {}, h("thead", {}, h("tr", {}, ["Data", "Início", "Fim", "Atividade", "AL", "JT", "PE"].map((t) => h("th", {}, t)))),
        h("tbody", {}, f.dias.map((d) => h("tr", {}, cel(tkData(d.serial)), cel(tkHora(d.C), "c"), cel(tkHora(d.D), "c"), cel(d.E || ""), ["AL", "JT", "PE"].map((k) => cel(d[k] ? "X" : "", "c"))))),
        h("tfoot", {}, h("tr", {}, h("td", { colspan: "4" }, "Total"), ["AL", "JT", "PE"].map((k) => cel(tkConta(f, k), "c"))))),
      h("table", { class: "pg" }, h("tbody", {}, h("tr", {}, ["Cálculo para pagamento", "Dias", "Valor"].map((t) => h("th", {}, t))),
        lin("Valor antecipado no mês passado", f.antecipados ?? "—", p.antecipado), lin("Valor utilizado", "", p.usado), lin("Diferença", "", p.diferenca), lin("Valor a antecipar", f.antecipar, p.antecipar),
        h("tr", { class: "t" }, cel("Total a pagar"), cel(""), cel(p.total == null ? "—" : BRL(p.total), "n")))),
      h("div", { class: "as" }, h("span", {}, "Assinatura do motorista"), h("span", {}, "Data")));
  }));
  document.body.append(area); document.body.classList.add("tk-imprimindo");
  window.addEventListener("afterprint", () => { area.remove(); document.body.classList.remove("tk-imprimindo"); }, { once: true });
  window.print();
}
