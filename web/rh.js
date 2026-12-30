// Módulo RH: porta de entrada das funções do RH. Função nova = mais uma linha em FUNCOES_RH.
// Depende de app.js, inicio.js e tickets.js.
const FUNCOES_RH = [
  { nome: "Tickets dos motoristas", icone: "m_ticket", perm: "rh.tickets", desc: "Almoço, janta e pernoite calculados do relatório de jornada, com fechamento do mês e folha para assinar.", abrir: () => telaTickets() },
];
function cascaRH(icone, titulo, desc, voltar, ...conteudo) {
  Object.assign(ICONES, ICONES_INICIO);
  const sair = async () => { if (!podeSairTickets()) return; await sb.auth.signOut(); location.reload(); };
  $app.replaceChildren(h("div", { class: "ed" },
    h("div", { class: "hub-topo" },
      h("div", { class: "ed-esq" }, h("img", { src: "logo-fatran.png", alt: "Fatran" }),
        h("button", { type: "button", class: "btn-inicio", onclick: () => { if (podeSairTickets()) voltarInicio(); } }, ic("casa"), " Início"),
        voltar ? h("button", { type: "button", class: "btn-inicio", onclick: () => { if (podeSairTickets()) voltar.ir(); } }, ic("esq"), " " + voltar.nome) : null),
      h("div", { class: "hub-quem" }, h("span", {}, S.perfil.nome + " (" + S.perfil.papel + ")"), h("button", { type: "button", onclick: sair }, "Sair"))),
    h("main", { class: "ed-corpo" },
      h("div", { class: "ed-titulo" }, h("span", { class: "ed-sel" }, ic(icone)), h("div", {}, h("h1", {}, titulo), h("p", {}, desc))),
      ...conteudo),
    rodapeFatran()));
  scrollTo(0, 0);
}
function telaRH() {
  S.tela = "rh";
  cascaRH("m_rh", "RH", "Escolha a função.", null,
    h("div", { class: "ed-lista" }, FUNCOES_RH.filter((f) => can(f.perm)).map((f) => {
      Object.assign(ICONES, ICONES_INICIO);
      return h("button", { type: "button", class: "ed-card rh-card", onclick: f.abrir }, h("span", { class: "rh-ic" }, ic(f.icone)), h("b", {}, f.nome), h("span", {}, f.desc));
    })));
}
