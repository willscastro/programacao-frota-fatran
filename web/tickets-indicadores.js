// RH > Tickets > Histórico e indicadores: evolução mês a mês, no total ou de um motorista.
// Usa só as contagens gravadas em cada folha. Depende de app.js, rh.js e tickets.js.
const TK_TIPOS = [["Almoço", "#1D9AD5", "al"], ["Janta", "#eb6834", "jt"], ["Pernoite", "#4a3aa7", "pe"]]; // cores conferidas para daltonismo
const TK_MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const tkRotMes = (iso) => TK_MESES[Number(iso.slice(5, 7)) - 1] + "/" + iso.slice(2, 4); // o mês leva o nome de quando fecha

async function telaIndicadoresTickets() {
  S.tela = "tickets-ind";
  const corpo = h("div", {}, h("p", { class: "hint" }, "Carregando…"));
  cascaRH("m_painel", "Histórico e indicadores", "Como os tickets evoluem de um mês para o outro.", { nome: "Tickets", ir: telaTickets }, corpo);
  const fe = await sb.from("rh_ticket_fechamentos").select("*").order("inicio", { ascending: false }).limit(240);
  if (fe.error) { corpo.replaceChildren(h("div", { class: "err" }, traduzErro(fe.error))); return; }
  if (!fe.data.length) { corpo.replaceChildren(h("p", { class: "tk-info" }, "Os gráficos aparecem depois que o primeiro mês for salvo.")); return; }
  const folhas = [];
  for (let de = 0; ; de += 1000) { // o servidor entrega no máximo 1000 linhas por consulta
    const r = await sb.from("rh_ticket_folhas").select("fechamento_id,motorista,qtd_al,qtd_jt,qtd_pe,dias_antecipados,dias_antecipar").in("fechamento_id", fe.data.map((m) => m.id)).order("id").range(de, de + 999);
    if (r.error) { corpo.replaceChildren(h("div", { class: "err" }, traduzErro(r.error))); return; }
    folhas.push(...r.data); if (r.data.length < 1000) break;
  }
  const chave = (n) => nz(n).replace(/\s+/g, " ").trim();
  const nomes = new Map(folhas.map((f) => [chave(f.motorista), f.motorista]));
  const base = fe.data.slice().reverse();
  const selM = h("select", { "aria-label": "Motorista", onchange: desenhar }, h("option", { value: "" }, "Todos os motoristas"), [...nomes].sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => h("option", { value: k }, n)));
  const selP = h("select", { "aria-label": "Período", onchange: desenhar }, [[6, "Últimos 6 meses"], [12, "Últimos 12 meses"], [24, "Últimos 24 meses"], [240, "Todo o histórico"]].map(([v, t]) => h("option", { value: v, selected: v === 12 }, t)));
  const area = h("div");
  corpo.replaceChildren(h("div", { class: "ed-barra tk-filtros" }, selM, selP), area);

  function resumir(m, quem) {
    const v = { al: Number(m.valor_al), jt: Number(m.valor_jt), pe: Number(m.valor_pe) }, dia = v.al + v.jt + v.pe;
    const fs = folhas.filter((f) => f.fechamento_id === m.id && (!quem || chave(f.motorista) === quem));
    const s = (k) => fs.reduce((t, f) => t + f[k], 0), al = s("qtd_al") * v.al, jt = s("qtd_jt") * v.jt, pe = s("qtd_pe") * v.pe, usado = al + jt + pe;
    const falta = !fs.length || fs.some((f) => f.dias_antecipados == null);
    return { m, rot: tkRotMes(m.fim), n: fs.length, qal: s("qtd_al"), qjt: s("qtd_jt"), qpe: s("qtd_pe"), al, jt, pe, usado, total: falta ? null : (s("dias_antecipar") - s("dias_antecipados")) * dia + usado, aberto: m.situacao !== "fechado" };
  }
  function desenhar() {
    const quem = selM.value, meses = base.slice(-Number(selP.value)).map((m) => resumir(m, quem)), ult = meses[meses.length - 1], ant = meses[meses.length - 2];
    const kpi = (t, v, sub) => h("div", { class: "pn-kpi" }, h("div", { class: "hint" }, t), h("div", { class: "pn-n" }, v), sub ? h("div", { class: "hint" }, sub) : null);
    const varia = (k) => { if (!ant || ant[k] == null || ult[k] == null || !(ant[k] > 0)) return null; const p = Math.round((ult[k] / ant[k] - 1) * 100); return (p > 0 ? "+" : "") + p + "% em relação a " + ant.rot; };
    const r0 = (n) => BRL(n).replace(/,\d\d$/, "");
    const rank = new Map(), vistos = new Set(meses.map((x) => x.m.id));
    if (!quem) for (const f of folhas) if (vistos.has(f.fechamento_id)) { const m = fe.data.find((x) => x.id === f.fechamento_id), k = chave(f.motorista); const o = rank.get(k) || { n: nomes.get(k), v: 0, q: 0 }; o.v += f.qtd_al * m.valor_al + f.qtd_jt * m.valor_jt + f.qtd_pe * m.valor_pe; o.q++; rank.set(k, o); }
    const top = [...rank.values()].sort((a, b) => b.v - a.v).slice(0, 10).map((x) => ({ n: x.n, v: x.v, extra: x.q + (x.q === 1 ? " mês" : " meses") }));
    const dinh = (v) => (v == null ? "—" : BRL(v));
    area.replaceChildren(
      h("div", { class: "pn-kpis tk-res", style: "margin:0 0 14px" },
        kpi("Utilizado em " + ult.rot, r0(ult.usado), varia("usado")), kpi("Total a pagar em " + ult.rot, ult.total == null ? "—" : r0(ult.total), ult.total == null ? "faltam dias antecipados" : varia("total")),
        quem ? kpi("Pernoites em " + ult.rot, ult.qpe, varia("qpe")) : kpi("Média por motorista", ult.n ? r0(ult.usado / ult.n) : "—", ult.n + " motoristas em " + ult.rot),
        kpi("Utilizado no período", r0(meses.reduce((t, x) => t + x.usado, 0)), meses.length + (meses.length === 1 ? " mês" : " meses"))),
      h("div", { class: "tk-graf" + (meses.length > 24 ? " longo" : "") },
        colunas("Valor utilizado por mês", meses.map((x) => ({ rot: x.rot, partes: TK_TIPOS.map(([n, c, k]) => ({ n, c, v: x[k] })) })), true),
        colunas("Total a pagar por mês", meses.map((x) => ({ rot: x.rot, partes: [{ n: "Total a pagar", c: "#0A74AA", v: x.total }] })), false)),
      ...(top.length ? [h("div", { class: "tk-rank" }, barras("Motoristas com maior valor utilizado no período", top, r0))] : []),
      h("h2", { style: "font-size:16px;margin:20px 0 8px" }, "Mês a mês"),
      h("div", { class: "tk-res" }, h("div", { class: "mn-tabela" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Período"), h("th", {}, "Situação"), ["Motoristas", "Almoços", "Jantas", "Pernoites", "Utilizado", "Total a pagar"].map((t) => h("th", { class: "n" }, t)))),
        h("tbody", {}, meses.slice().reverse().map((x) => h("tr", {}, h("th", { scope: "row" }, h("button", { type: "button", class: "tk-abre", onclick: () => abrirMesTicket(x.m) }, dataBR(x.m.inicio) + " a " + dataBR(x.m.fim))),
          h("td", {}, h("span", { class: "ed-chip " + (x.aberto ? "falta" : "ok") }, x.aberto ? "Em aberto" : "Fechado")), [x.n, x.qal, x.qjt, x.qpe, BRL(x.usado), dinh(x.total)].map((v) => h("td", { class: "n" }, v)))))))),
      h("p", { class: "tk-info" }, "Cada mês leva o nome de quando fecha: 15/11 a 14/12 é dez. Meses em aberto entram nos gráficos e ainda podem mudar."));
  }
  // Colunas simples ou empilhadas, com dica ao passar o mouse ou focar. dados: [{rot, partes:[{n,c,v}]}]
  function colunas(titulo, dados, legenda) {
    const tot = (d) => d.partes.reduce((t, p) => t + (p.v || 0), 0), min = Math.min(0, ...dados.map(tot)), max = Math.max(1, ...dados.map(tot));
    const bruto = (max - min) / 4, pot = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map((x) => x * pot).find((x) => x >= bruto);
    const lo = Math.floor(min / passo) * passo, hi = Math.ceil(max / passo) * passo, alt = 180, y = (v) => ((v - lo) / (hi - lo)) * alt;
    const eixo = []; for (let v = lo; v <= hi + passo / 2; v += passo) eixo.push(v);
    const curto = (v) => (hi >= 10000 ? (v / 1000).toLocaleString("pt-BR") + (v ? " mil" : "") : v.toLocaleString("pt-BR"));
    const dica = h("div", { class: "tk-dica", hidden: true });
    const ver = (e, d) => { dica.replaceChildren(h("b", {}, d.rot), ...(d.partes[0].v == null ? [h("div", {}, "Sem dados")] : d.partes.map((p) => h("div", {}, legenda ? h("i", { style: "background:" + p.c }) : null, p.n + ": " + BRL(p.v)))), legenda ? h("div", {}, "Total: " + BRL(tot(d))) : "");
      dica.hidden = false; const c = e.currentTarget, w = c.parentElement.clientWidth; dica.style.left = Math.max(0, Math.min(w - dica.offsetWidth, c.offsetLeft + c.offsetWidth / 2 - dica.offsetWidth / 2)) + "px"; };
    const some = () => { dica.hidden = true; };
    const ultimo = dados.length - 1;
    return h("section", { class: "pn-card tk-col" }, h("h3", {}, titulo, h("span", { class: "hint" }, " R$")),
      legenda ? h("div", { class: "tk-leg" }, TK_TIPOS.map(([n, c]) => h("span", {}, h("i", { style: "background:" + c }), n))) : null,
      h("div", { class: "tk-plot" },
        h("div", { class: "tk-eixo", style: "height:" + alt + "px" }, eixo.map((v) => h("span", { style: "bottom:" + y(v) + "px" }, curto(v)))),
        h("div", { class: "tk-area" }, eixo.map((v) => h("div", { class: "tk-gr" + (v === 0 ? " zero" : ""), style: "top:" + (alt - y(v)) + "px" })),
          dados.map((d, i) => { const neg = tot(d) < 0, cheias = d.partes.filter((p) => p.v); return h("button", { type: "button", class: "tk-c", "aria-label": d.rot + ": " + (d.partes[0].v == null ? "sem dados" : d.partes.map((p) => p.n + " " + BRL(p.v)).join(", ")),
            onmouseenter: (e) => ver(e, d), onfocus: (e) => ver(e, d), onclick: (e) => ver(e, d), onmouseleave: some, onblur: some },
            h("span", { class: "tk-pilha" + (neg ? " neg" : ""), style: "height:" + alt + "px;" + (neg ? "padding-top:" + (alt - y(0)) : "padding-bottom:" + y(0)) + "px" },
              i === ultimo && tot(d) ? h("em", {}, curto(hi >= 10000 ? Math.round(tot(d) / 100) * 100 : Math.round(tot(d)))) : null,
              cheias.slice().reverse().map((p) => h("s", { style: "background:" + p.c + ";height:" + Math.max(1, (Math.abs(p.v) / (hi - lo)) * alt - (cheias.length > 1 ? 2 : 0)) + "px" }))),
            h("small", { class: dados.length > 8 && (ultimo - i) % Math.ceil(dados.length / 6) ? "pula" : "" }, d.rot)); }), dica)));
  }
  desenhar();
}
