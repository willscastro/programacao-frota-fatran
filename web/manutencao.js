// Tela própria de "Manutenção": revisões feitas em cada veículo (óleo, filtros, diferencial, caixa...)
// com o km vindo do hodômetro da planilha "Odometro". Depende de app.js e inicio.js (h, ic, modal, toast, S, sb, can...).

const kmFmt = (n) => (n == null ? "-" : Number(n).toLocaleString("pt-BR"));
let mnDados = { veic: [], resumo: [], itens: [] };

async function telaManutencao() {
  S.tela = "manutencao";
  Object.assign(ICONES, ICONES_INICIO, {
    busca: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', ok: '<path d="M20 6 9 17l-5-5"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
  });
  const busca = h("input", { type: "search", placeholder: "Buscar placa…", autocomplete: "off", "aria-label": "Buscar placa", oninput: desenhar });
  const lista = h("div", { class: "mn-wrap" }, h("p", { class: "hint" }, "Carregando…"));
  const contagem = h("span", { class: "ed-cont" });
  const edita = can("programacao.editar");
  const bOdm = edita ? h("button", { type: "button", title: "Trazer o hodômetro mais recente da planilha Odometro", onclick: () => modalAtualizarOdometro(carregarDados) }, ic("anexo"), " Atualizar hodômetro") : null;
  const bTipos = edita ? h("button", { type: "button", title: "Itens de revisão e intervalo padrão em km", onclick: () => modalTiposRevisao(carregarDados) }, ic("chave"), " Itens e intervalos") : null;
  const bAtu = h("button", { type: "button", title: "Buscar os dados de novo", onclick: () => carregarDados(true) }, ic("atualizar"));
  $app.replaceChildren(h("div", { class: "ed" },
    h("div", { class: "hub-topo" },
      h("div", { class: "ed-esq" }, h("img", { src: "logo-fatran.png", alt: "Fatran" }), h("button", { type: "button", class: "btn-inicio", onclick: voltarInicio }, ic("casa"), " Início")),
      h("div", { class: "hub-quem" }, botaoTema(), h("span", {}, S.perfil.nome + " (" + S.perfil.papel + ")"), h("button", { type: "button", onclick: async () => { await sb.auth.signOut(); location.reload(); } }, "Sair"))),
    h("main", { class: "ed-corpo" },
      h("div", { class: "ed-titulo" }, h("span", { class: "ed-sel" }, ic("m_manut")),
        h("div", {}, h("h1", {}, "Manutenção"), h("p", {}, "Revisões feitas em cada veículo e quantos km rodou desde a última, pelo hodômetro da planilha."))),
      h("div", { class: "ed-barra" }, h("label", { class: "ed-busca" }, ic("busca"), busca), contagem, bAtu, bTipos, bOdm),
      lista),
    rodapeFatran()));

  function chipKm(r) {
    if (r.registro_id == null) return h("span", { class: "ed-chip falta" }, "Sem registro");
    if (r.km_restante == null) return null;
    const lim = r.intervalo_km ? r.intervalo_km * 0.1 : 0;
    if (r.km_restante < 0) return h("span", { class: "ed-chip venc" }, ic("alerta"), " Vencida há " + kmFmt(-r.km_restante) + " km");
    if (r.km_restante <= lim) return h("span", { class: "ed-chip falta" }, ic("alerta"), " Faltam " + kmFmt(r.km_restante) + " km");
    return h("span", { class: "ed-chip ok" }, ic("ok"), " Faltam " + kmFmt(r.km_restante) + " km");
  }
  async function editarCelula(v, nome, r) {
    if (r && r.registro_id != null) {
      const { data, error } = await sb.from("prog_manutencao_registros").select("*").eq("id", r.registro_id).single();
      if (error) { toast(traduzErro(error)); return; }
      modalRegistrar(v, null, carregarDados, data);
    } else modalRegistrar(v, nome, carregarDados);
  }
  function celula(v, nome, r) {
    const ed = edita ? { class: "mn-edit", tabindex: "0", role: "button", title: r && r.registro_id != null ? "Clique para editar esta revisão" : "Clique para registrar",
      onclick: () => editarCelula(v, nome, r), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); editarCelula(v, nome, r); } } } : {};
    const cls = (x) => ({ ...ed, class: x + (ed.class ? " " + ed.class : "") });
    if (!r || r.registro_id == null) return h("td", cls("mn-c mn-vazio"), h("span", { class: "mn-sem" }, edita ? "+ Registrar" : "Sem registro"));
    return h("td", cls("mn-c"),
      chipKm(r),
      r.feito_interno ? h("span", { class: "mn-int", title: "Feito internamente" }, ic("ok"), " Interno") : null,
      h("div", { class: "mn-c-d" }, dataBR(r.data_servico) + " · " + (r.km_servico != null ? kmFmt(r.km_servico) + " km" : "km n/i")),
      r.km_desde != null ? h("div", { class: "mn-c-d" }, "rodou " + kmFmt(r.km_desde) + " km") : null,
      r.km_proxima != null ? h("div", { class: "mn-c-d" }, "próxima " + kmFmt(r.km_proxima) + " km") : null);
  }
  function linhaVeic(v) {
    const k = v.km || {};
    const zerou = k.km_atual != null && k.km_max != null && k.km_atual < k.km_max * 0.9;
    const dias = k.km_em ? Math.floor((new Date(hojeISO()) - new Date(k.km_em)) / 86400000) : null;
    const por = new Map(mnDados.resumo.filter((r) => r.conjunto_id === v.id).map((r) => [r.item, r]));
    return h("tr", {},
      h("th", { scope: "row", class: "mn-v" },
        h("b", {}, v.placa_cavalo), v.placa_implemento ? h("span", {}, " / " + v.placa_implemento) : null),
      h("td", { class: "mn-c mn-odm" },
        k.km_atual != null ? h("div", {}, h("b", {}, kmFmt(k.km_atual) + " km"), h("div", { class: "mn-c-d" }, "em " + dataBR(k.km_em))) : h("span", { class: "mn-sem" }, "Sem leitura"),
        k.ajuste_km != null ? h("div", { class: "mn-c-d", title: "O km do rastreador foi corrigido com o km real informado" }, "ajustado pelo km real") : null,
        edita ? h("button", { type: "button", class: "mn-lnk", onclick: () => modalKmReal(v, k, carregarDados) }, "Informar km real") : null,
        zerou ? h("span", { class: "ed-chip venc", title: "O km do rastreador caiu em relação ao maior já visto. Informe o km real ao registrar." }, ic("alerta"), " Zerado") : null,
        dias != null && dias > 7 ? h("span", { class: "ed-chip falta" }, ic("alerta"), " " + dias + " dias sem leitura") : null),
      ...mnDados.itens.map((it) => celula(v, it.nome, por.get(it.nome))),
      h("td", { class: "mn-c mn-acoes" },
        edita ? h("button", { type: "button", class: "ed-enviar", onclick: () => modalRegistrar(v, null, carregarDados) }, ic("mais"), " Registrar") : null,
        h("button", { type: "button", onclick: () => modalHistoricoRevisoes(v, carregarDados) }, ic("historico"), " Histórico")));
  }
  function desenhar() {
    const q = (busca.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const vis = mnDados.veic.filter((v) => !q || (v.placa_cavalo + (v.placa_implemento || "")).toUpperCase().includes(q));
    contagem.textContent = vis.length + (vis.length === 1 ? " veículo" : " veículos");
    if (!vis.length) { lista.replaceChildren(h("p", { class: "hint" }, "Nenhum veículo encontrado.")); return; }
    lista.replaceChildren(h("div", { class: "mn-tabela" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Veículo"), h("th", {}, "Hodômetro"), ...mnDados.itens.map((it) => h("th", {}, it.nome)), h("th", {}, "Ações"))),
      h("tbody", {}, ...vis.map(linhaVeic)))));
  }
  async function carregarDados(aviso) {
    const [ve, km, re, it] = await Promise.all([
      sb.from("prog_conjuntos").select("id,placa_cavalo,placa_implemento,tipo").eq("ativo", true).order("placa_cavalo"),
      sb.from("prog_km_atual_v").select("*"),
      sb.from("prog_manutencao_resumo_v").select("*"),
      sb.from("prog_manutencao_itens").select("*").eq("ativo", true).order("ordem").order("nome"),
    ]);
    const err = ve.error || km.error || re.error || it.error;
    if (err) { lista.replaceChildren(h("div", { class: "err" }, traduzErro(err))); return; }
    const kmPor = new Map((km.data || []).map((x) => [x.conjunto_id, x]));
    const ordem = new Map((it.data || []).map((x, i) => [x.nome, i]));
    mnDados = {
      itens: it.data || [],
      veic: (ve.data || []).map((v) => ({ ...v, km: kmPor.get(v.id) })),
      resumo: (re.data || []).slice().sort((a, b) => (ordem.get(a.item) ?? 99) - (ordem.get(b.item) ?? 99)),
    };
    desenhar();
    if (aviso) toast("Dados atualizados.");
  }
  await carregarDados(false);
  busca.focus();
}

// ---------- registrar uma revisão ----------
function modalRegistrar(v, item, depois, reg) {
  const itens = mnDados.itens.length ? mnDados.itens : [{ nome: "Outros" }];
  const f = {
    item: h("select", {}, ...itens.map((i) => h("option", { value: i.nome }, i.nome))),
    data: h("input", { type: "date", value: hojeISO(), max: hojeISO() }),
    km: h("input", { type: "number", inputmode: "numeric", min: "0", step: "1", placeholder: "Automático (planilha)" }),
    intervalo: h("input", { type: "number", inputmode: "numeric", min: "1", step: "1", placeholder: "Opcional, ex.: 30000" }),
    interno: h("input", { type: "checkbox", id: "mn-interno" }),
    obs: h("textarea", { rows: 2, maxlength: 600, placeholder: "Oficina, peças, observações…" }),
  };
  if (item) f.item.value = item;
  if (reg) { f.item.value = reg.item; f.data.value = reg.data_servico; f.km.value = reg.km == null ? "" : reg.km; f.intervalo.value = reg.intervalo_km == null ? "" : reg.intervalo_km; f.obs.value = reg.obs || ""; f.interno.checked = !!reg.feito_interno; }
  const sug = h("p", { class: "hint", style: "margin:4px 0 0" });
  const erro = h("div", { class: "err" });
  async function sugerir() {
    if (!f.data.value) { sug.textContent = ""; return; }
    const { data } = await sb.from("prog_odometro").select("dia,km").eq("placa", v.placa_cavalo).lte("dia", f.data.value).order("dia", { ascending: false }).limit(1);
    const o = data && data[0];
    sug.textContent = o ? "Hodômetro da planilha em " + dataBR(o.dia) + ": " + kmFmt(o.km) + " km. Deixe o km em branco para usar esse valor."
      : "Não há hodômetro dessa placa até essa data na planilha. Informe o km à mão.";
  }
  function padrao() { const i = itens.find((x) => x.nome === f.item.value); if (i && i.intervalo_km && !f.intervalo.value) f.intervalo.placeholder = "Padrão: " + kmFmt(i.intervalo_km) + " km"; else f.intervalo.placeholder = "Opcional, ex.: 30000"; }
  f.data.onchange = sugerir; f.item.onchange = padrao;
  const mo = modal(reg ? "Editar revisão" : "Registrar revisão", h("div", {},
    h("p", { class: "hint", style: "margin:8px 0 0" }, v.placa_cavalo + (v.tipo ? " · " + v.tipo : "")),
    h("label", {}, "O que foi feito"), f.item,
    h("label", {}, "Data do serviço"), f.data,
    h("label", {}, "Km do veículo no serviço"), f.km, sug,
    h("label", {}, "Próxima revisão a cada (km)"), f.intervalo,
    h("label", { for: "mn-interno", class: "mn-check" }, f.interno, h("span", {}, "Feito internamente (na oficina da Fatran)")),
    h("label", {}, "Observações"), f.obs, erro,
    h("div", { class: "row", style: "margin-top:12px;justify-content:flex-end" },
      h("button", { onclick: () => mo.fechar() }, "Cancelar"),
      h("button", { class: "pri", onclick: async (e) => {
        if (!f.data.value) { erro.textContent = "Informe a data do serviço."; return; }
        e.target.disabled = true;
        const dados = { conjunto_id: v.id, item: f.item.value, data_servico: f.data.value,
          km: f.km.value !== "" ? parseInt(f.km.value, 10) : null,
          intervalo_km: f.intervalo.value !== "" ? parseInt(f.intervalo.value, 10) : null,
          feito_interno: f.interno.checked, obs: f.obs.value.trim() || null, criado_por: S.perfil.id, atualizado_por: S.perfil.id };
        if (reg) { delete dados.criado_por; delete dados.conjunto_id; }
        const { error } = reg ? await sb.from("prog_manutencao_registros").update(dados).eq("id", reg.id) : await sb.from("prog_manutencao_registros").insert(dados);
        if (error) { erro.textContent = traduzErro(error); e.target.disabled = false; return; }
        mo.fechar(); toast(reg ? "Revisão alterada." : "Revisão registrada."); depois && depois();
      } }, "Salvar"))));
  sugerir(); padrao();
}

// ---------- histórico de revisões de um veículo ----------
async function modalHistoricoRevisoes(v, depois) {
  const corpo = h("div", {}, h("p", { class: "hint" }, "Carregando…"));
  const mo = modal("Revisões de " + v.placa_cavalo, corpo);
  async function desenhar() {
    const { data, error } = await sb.from("prog_manutencao_registros").select("*").eq("conjunto_id", v.id).order("data_servico", { ascending: false }).order("id", { ascending: false });
    if (error) { corpo.replaceChildren(h("div", { class: "err" }, traduzErro(error))); return; }
    if (!data.length) { corpo.replaceChildren(h("p", { class: "hint" }, "Nenhuma revisão registrada para este veículo.")); return; }
    corpo.replaceChildren(...data.map((r) => {
      const ap = h("button", { type: "button" }, "Apagar");
      ap.onclick = async () => {
        if (!ap.dataset.ok) { ap.dataset.ok = "1"; ap.textContent = "Confirmar"; return; }
        const { error: e } = await sb.from("prog_manutencao_registros").delete().eq("id", r.id);
        if (e) { toast(traduzErro(e)); return; }
        toast("Registro apagado."); await desenhar(); depois && depois();
      };
      return h("div", { class: "mn-hist" },
        h("div", {}, h("b", {}, r.item), " · " + dataBR(r.data_servico), r.feito_interno ? h("span", { class: "mn-int" }, ic("ok"), " Interno") : null),
        h("div", { class: "hint", style: "margin:2px 0" }, (r.km != null ? kmFmt(r.km) + " km (" + (r.km_origem === "manual" ? "digitado" : "da planilha") + ")" : "km não informado")
          + (r.intervalo_km ? " · a cada " + kmFmt(r.intervalo_km) + " km" : "")),
        r.obs ? h("div", { class: "hint", style: "margin:2px 0" }, r.obs) : null,
        can("programacao.editar") ? h("div", { class: "row", style: "margin-top:4px;gap:6px" }, h("button", { type: "button", onclick: () => modalRegistrar(v, null, async () => { await desenhar(); depois && depois(); }, r) }, "Editar"), ap) : null);
    }));
  }
  await desenhar();
  return mo;
}

// ---------- itens de revisão e intervalo padrão ----------
async function modalTiposRevisao(depois) {
  const corpo = h("div");
  const mo = modal("Itens de revisão", corpo);
  const erro = h("div", { class: "err" });
  async function desenhar() {
    const { data, error } = await sb.from("prog_manutencao_itens").select("*").order("ordem").order("nome");
    if (error) { corpo.replaceChildren(h("div", { class: "err" }, traduzErro(error))); return; }
    const linhas = data.map((i) => {
      const inp = h("input", { type: "number", min: "1", step: "1", value: i.intervalo_km == null ? "" : i.intervalo_km, placeholder: "km", style: "width:110px" });
      const salvar = async () => {
        const v = inp.value === "" ? null : parseInt(inp.value, 10);
        const { error: e } = await sb.from("prog_manutencao_itens").update({ intervalo_km: v }).eq("nome", i.nome);
        toast(e ? traduzErro(e) : "Intervalo salvo."); if (!e) depois && depois();
      };
      return h("div", { class: "row", style: "align-items:center;margin:6px 0" }, h("span", { style: "flex:1" }, i.nome + (i.ativo ? "" : " (oculto)")), inp, h("button", { onclick: salvar }, "Salvar"));
    });
    const novo = h("input", { type: "text", maxlength: 60, placeholder: "Novo item, ex.: Freios" });
    corpo.replaceChildren(h("p", { class: "hint" }, "O intervalo padrão é usado para calcular a próxima revisão. Cada registro pode ter o seu."), ...linhas,
      h("label", {}, "Adicionar item"), h("div", { class: "row" }, novo, h("button", { class: "pri", onclick: async () => {
        const n = novo.value.trim(); if (!n) return;
        const { error: e } = await sb.from("prog_manutencao_itens").insert({ nome: n, ordem: 50 });
        if (e) { erro.textContent = traduzErro(e); return; }
        erro.textContent = ""; toast("Item adicionado."); await desenhar(); depois && depois();
      } }, "Adicionar")), erro);
  }
  await desenhar();
}

// ---------- atualizar o hodômetro com o arquivo baixado da planilha "Odometro" ----------
function numKm(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Math.round(v);
  let s = String(v).replace(/[\s ]/g, "");
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  s = s.replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.round(n) : null;
}
function diaISO(v) {
  if (typeof v === "number" && v > 20000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const m = String(v == null ? "" : v).match(/(\d{4})[\/-](\d{2})[\/-](\d{2})/);
  return m ? m[1] + "-" + m[2] + "-" + m[3] : null;
}
function lerOdometro(entrada, ehTexto) {
  const wb = XLSX.read(entrada, { type: ehTexto ? "string" : "array" });
  for (const nome of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
    let hi = -1, cp = -1, cd = -1, ck = -1;
    for (let i = 0; i < Math.min(8, rows.length) && hi < 0; i++) {
      const cab = (rows[i] || []).map((c) => semAcento(c));
      const p = cab.indexOf("placa"), d = cab.findIndex((c) => c === "datafiltro" || c === "data hora final"), k = cab.findIndex((c) => /^hod.{0,3}metro final$/.test(c));
      if (p >= 0 && d >= 0 && k >= 0) { hi = i; cp = p; cd = d; ck = k; }
    }
    if (hi < 0) continue;
    const out = [];
    for (const r of rows.slice(hi + 1)) {
      const placa = String((r || [])[cp] || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const dia = diaISO((r || [])[cd]), km = numKm((r || [])[ck]);
      if (placa.length === 7 && dia && km && km > 0) out.push([placa, dia, km]);
    }
    return out;
  }
  return null;
}
function modalAtualizarOdometro(depois) {
  const corpo = h("div");
  const mo = modal("Atualizar hodômetro", corpo);
  const entrada = h("input", { type: "file", accept: ".xlsx,.xlsm,.csv", onchange: ler });
  const area = h("div", { style: "margin-top:12px" });
  let linhas = null;
  corpo.append(
    h("p", { class: "hint" }, "Na planilha Odometro: Arquivo > Fazer download > Microsoft Excel (.xlsx) ou CSV. Escolha o arquivo abaixo."),
    h("p", { class: "hint" }, "Vale a coluna Hodômetro Final de cada dia. Só entram as placas cadastradas no sistema, e o km de um dia já existente é atualizado."),
    entrada, area);
  async function ler() {
    const f = entrada.files && entrada.files[0]; if (!f) return;
    area.replaceChildren(h("p", { class: "hint" }, "Lendo o arquivo…"));
    try { await carregarScript(URL_XLSX); linhas = /\.csv$/i.test(f.name) ? lerOdometro(await f.text(), true) : lerOdometro(new Uint8Array(await f.arrayBuffer())); }
    catch (e) { area.replaceChildren(h("div", { class: "err" }, "Não consegui ler esse arquivo.")); return; }
    if (!linhas) { area.replaceChildren(h("div", { class: "err" }, "Não achei as colunas Placa, DataFiltro e Hodômetro Final.")); return; }
    if (!linhas.length) { area.replaceChildren(h("div", { class: "err" }, "O arquivo não tem nenhuma leitura de hodômetro.")); return; }
    const ult = new Map();
    for (const [p, d, k] of linhas) { const a = ult.get(p); if (!a || d > a.d) ult.set(p, { d, k }); }
    const dias = linhas.map((l) => l[1]).sort();
    area.replaceChildren(
      h("p", {}, h("b", {}, linhas.length + " leituras"), " de " + ult.size + " placas, de " + dataBR(dias[0]) + " a " + dataBR(dias[dias.length - 1]) + "."),
      h("div", { class: "mn-prev" }, ...[...ult.entries()].sort().map(([p, o]) => h("div", {}, h("b", {}, p), " " + kmFmt(o.k) + " km em " + dataBR(o.d)))),
      h("div", { class: "row", style: "margin-top:12px;justify-content:flex-end" },
        h("button", { onclick: () => mo.fechar() }, "Cancelar"),
        h("button", { class: "pri", onclick: gravar }, "Importar")));
  }
  async function gravar(e) {
    e.target.disabled = true;
    let n = 0;
    for (let i = 0; i < linhas.length; i += 1500) {
      area.append(h("p", { class: "hint" }, "Enviando " + Math.min(i + 1500, linhas.length) + " de " + linhas.length + "…"));
      const { data, error } = await sb.rpc("prog_importar_odometro", { p_linhas: linhas.slice(i, i + 1500) });
      if (error) { area.append(h("div", { class: "err" }, traduzErro(error))); e.target.disabled = false; return; }
      n += (data && data.gravadas) || 0;
    }
    mo.fechar(); toast(n + " leituras gravadas."); depois && depois();
  }
}


// ---------- informar o km real (corrige o hodômetro do rastreador quando ele zera) ----------
function modalKmReal(v, k, depois) {
  const km = h("input", { type: "number", inputmode: "numeric", min: "1", step: "1", placeholder: "Ex.: 282562" });
  const erro = h("div", { class: "err" });
  const mo = modal("Km real de " + v.placa_cavalo, h("div", {},
    h("p", { class: "hint", style: "margin:8px 0" }, "Hoje o sistema mostra " + kmFmt(k.km_atual) + " km (leitura de " + dataBR(k.km_em) + "). Se o rastreador zerou, informe o km do painel do caminhão. As próximas leituras da planilha passam a somar sobre esse valor."),
    h("label", {}, "Km real no painel"), km, erro,
    h("div", { class: "row", style: "margin-top:12px;justify-content:flex-end" },
      h("button", { onclick: () => mo.fechar() }, "Cancelar"),
      h("button", { class: "pri", onclick: async (e) => {
        const n = parseInt(km.value, 10);
        if (!(n > 0)) { erro.textContent = "Informe o km."; return; }
        e.target.disabled = true;
        const { error } = await sb.rpc("prog_definir_km_real", { p_placa: v.placa_cavalo, p_km: n, p_obs: "Km real informado na tela em " + hojeISO() });
        if (error) { erro.textContent = traduzErro(error); e.target.disabled = false; return; }
        mo.fechar(); toast("Km real atualizado."); depois && depois();
      } }, "Salvar"))));
  setTimeout(() => km.focus(), 50);
}
