// KASAKA Gestão (fase 1). Tudo o que vem da base de dados entra como texto, nunca como HTML.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const demo = local && new URLSearchParams(location.search).has("demo");
// A demonstração tem dados inventados, só abre neste computador e não é publicada.
const api = await import(demo ? "./dev/demo.js" : "./api.js");

// Não deixa abrir o gestor dentro de outra página.
if (window.top !== window.self) { document.body.replaceChildren(); throw new Error("Página dentro de outra"); }

const app = document.getElementById("app");
const dlg = document.getElementById("dlg");
let me = null;
let renderId = 0;

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== "list") e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false).map((x) => (x instanceof Node ? x : String(x))));
  return e;
}

const ROLES = { direcao: "Direção", operacoes: "Operações", apoio: "Apoio", financas: "Finanças" };
const STATUS = { aberto: "Aberto", pendente: "Pendente", aceite: "Aceite", em_curso: "Em curso", concluido: "Concluído",
  cancelado: "Cancelado", expirado: "Expirado", aprovado: "Aprovado", rejeitado: "Recusado", aberta: "Aberta", tratada: "Tratada" };
const ACTIONS = { ver_pedido: "Viu o pedido", ativar_profissional: "Ativou o profissional", suspender_profissional: "Suspendeu o profissional",
  aprovar_candidatura: "Aprovou a candidatura", recusar_candidatura: "Recusou a candidatura", abrir_identidade: "Abriu documentos",
  aprovar_identidade: "Aprovou a identidade", recusar_identidade: "Recusou a identidade", fechar_denuncia: "Fechou a denúncia", mudar_equipa: "Mudou a equipa", convidar_equipa: "Convidou para a equipa", novo_link_equipa: "Criou novo link de acesso", repor_codigo_equipa: "Repôs o segundo código", exportar_relatorio: "Exportou relatório", marcar_reembolso: "Registou uma devolução", mudar_campanha: "Mudou uma campanha" };
const when = (s) => s ? new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Luanda" }).format(new Date(s)) : "—";
const kz = (n) => n === null || n === undefined ? "—" : `${Number(n).toLocaleString("de-DE")} Kz`;
const tag = (s) => h("span", { className: `tag t-${s}` }, STATUS[s] ?? s ?? "—");

function toast(text, bad = false) {
  const t = document.getElementById("toast");
  t.textContent = text;
  t.className = bad ? "on bad" : "on";
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.className = ""; }, 4500);
}

// Faz uma ação com o botão bloqueado, para não ser enviada duas vezes.
async function run(btn, fn, ok) {
  if (btn.disabled) return;
  btn.disabled = true;
  try { await fn(); if (ok) toast(ok); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
}

function open(...kids) {
  dlg.replaceChildren(...kids.flat());
  if (!dlg.open) dlg.showModal();
}
const closeBtn = () => h("button", { className: "btn ghost", type: "button", onclick: () => dlg.close() }, "Fechar");
dlg.addEventListener("close", () => dlg.replaceChildren());

// Pede um texto (motivo ou nota) e só depois avança.
function ask(title, label, action, danger, fn, ok) {
  const t = h("textarea", { rows: 3, maxLength: 300, id: "motivo" });
  const b = h("button", { className: `btn ${danger ? "danger" : ""}`, type: "button" }, action);
  b.onclick = () => {
    if (t.value.trim().length < 3) { toast("Escreva pelo menos 3 letras.", true); return; }
    run(b, async () => { await fn(t.value.trim()); dlg.close(); go(); }, ok);
  };
  open(h("h2", {}, title), h("label", { htmlFor: "motivo" }, label), t, h("div", { className: "row" }, b, closeBtn()));
  t.focus();
}

function confirmBox(title, text, action, danger, fn, ok) {
  const b = h("button", { className: `btn ${danger ? "danger" : ""}`, type: "button" }, action);
  b.onclick = () => run(b, async () => { await fn(); dlg.close(); go(); }, ok);
  open(h("h2", {}, title), h("p", {}, text), h("div", { className: "row" }, b, closeBtn()));
}

// ───────── Entrar ─────────

function shellLogin(...kids) {
  app.replaceChildren(h("main", { className: "login" }, h("div", { className: "brand" }, h("img", { src: "k.png", alt: "" }), "KASAKA", h("small", {}, "Gestão")), h("section", { className: "card" }, ...kids)));
}

function login(note) {
  me = null;
  dlg.close();
  const email = h("input", { type: "email", id: "email", autocomplete: "username", required: true });
  const pass = h("input", { type: "password", id: "pass", autocomplete: "current-password", required: true });
  const b = h("button", { className: "btn", type: "submit" }, "Continuar");
  const f = h("form", { onsubmit: (e) => {
    e.preventDefault();
    run(b, async () => { await api.signIn(email.value.trim(), pass.value); pass.value = ""; await second(); });
  } }, h("label", { htmlFor: "email" }, "Email"), email, h("label", { htmlFor: "pass" }, "Palavra-passe"), pass, b);
  shellLogin(h("h1", {}, "Entrar"), note ? h("p", { className: "muted" }, note) : null, f,
    demo ? h("p", { className: "muted" }, "Demonstração com dados inventados: qualquer email, palavra-passe e código servem.") : null);
  email.focus();
}

// Quem abre um link de convite ou de nova palavra-passe chega aqui com a sessão no endereço.
function fromLink() {
  const p = new URLSearchParams(location.hash.slice(1));
  const clean = () => history.replaceState(null, "", location.pathname + location.search);
  if (p.get("error") || p.get("error_code")) {
    clean();
    login(p.get("error_code") === "otp_expired" ? "O link expirou ou já foi usado. Peça um novo à Direção." : "O link não é válido. Peça um novo à Direção.");
    return true;
  }
  if (p.get("convite") && ["invite", "recovery"].includes(p.get("tipo"))) {
    clean();
    api.verifyLink(p.get("convite"), p.get("tipo")).then(newPassword, (e) => login(e.message));
    return true;
  }
  if (p.get("access_token") && ["invite", "recovery"].includes(p.get("type"))) {
    api.useLinkSession(p.get("access_token"), p.get("refresh_token"));
    clean();
    newPassword();
    return true;
  }
  return false;
}

function newPassword() {
  const a = h("input", { type: "password", id: "np1", autocomplete: "new-password", minLength: 10, required: true });
  const b2 = h("input", { type: "password", id: "np2", autocomplete: "new-password", minLength: 10, required: true });
  const b = h("button", { className: "btn", type: "submit" }, "Guardar e continuar");
  shellLogin(h("h1", {}, "Crie a sua palavra-passe"), h("p", { className: "muted" }, "Pelo menos 10 letras ou números. Se já usa a app KASAKA com este email, a palavra-passe da app também passa a ser esta."),
    h("form", { onsubmit: (e) => {
      e.preventDefault();
      if (a.value !== b2.value) { toast("As duas palavras-passe não são iguais.", true); return; }
      run(b, async () => { await api.setPassword(a.value); a.value = b2.value = ""; await second(); });
    } }, h("label", { htmlFor: "np1" }, "Palavra-passe"), a, h("label", { htmlFor: "np2" }, "Repita a palavra-passe"), b2, b));
  a.focus();
}

async function second() {
  let who;
  try { who = await api.rpc("gestao_me"); } catch (e) { await api.signOut(); throw e; }
  if (!who) { await api.signOut(); throw new Error("Esta conta não faz parte da equipa."); }
  const factor = await api.verifiedFactor();
  if (factor) return codeForm(factor.id, h("p", { className: "muted" }, "Escreva o código da aplicação de autenticação."));
  const en = await api.enrollFactor();
  codeForm(en.id, h("div", {},
    h("p", {}, "Primeira vez: leia este código com uma aplicação de autenticação (Google Authenticator, Microsoft Authenticator) e escreva os 6 algarismos."),
    h("img", { className: "qr", alt: "Código QR para a aplicação de autenticação", src: qrSrc(en.totp.qr_code) }),
    h("p", { className: "muted" }, "Ou escreva esta chave na aplicação:"), h("code", {}, en.totp.secret)));
}
const qrSrc = (q) => q.startsWith("data:") ? q : `data:image/svg+xml;utf-8,${encodeURIComponent(q)}`;

function codeForm(id, intro) {
  const c = h("input", { id: "code", inputMode: "numeric", autocomplete: "one-time-code", maxLength: 6, required: true });
  const b = h("button", { className: "btn", type: "submit" }, "Entrar");
  shellLogin(h("h1", {}, "Segundo código"), intro, h("form", { onsubmit: (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(c.value.trim())) { toast("São 6 algarismos.", true); return; }
    run(b, async () => {
      await api.verifyFactor(id, c.value.trim());
      me = await api.rpc("gestao_me");
      if (!me?.role) { await api.signOut(); throw new Error("Sem acesso ao gestor."); }
      location.hash = "#painel";
      go();
    });
  } }, h("label", { htmlFor: "code" }, "Código"), c, b, h("button", { className: "btn ghost", type: "button", onclick: exit }, "Cancelar")));
  c.focus();
}

async function exit() { renderId++; await api.signOut(); login(); }
api.setOnExpired(() => login("A sessão terminou. Entre de novo."));

// Sai sozinho depois de 20 minutos sem atividade.
let idle;
function alive() {
  clearTimeout(idle);
  idle = setTimeout(async () => { if (me) { await api.signOut(); login("Saiu por estar 20 minutos sem atividade."); } }, 20 * 60000);
}
["click", "keydown"].forEach((e) => addEventListener(e, alive));

// ───────── Páginas ─────────

const ALL = ["direcao", "operacoes", "apoio", "financas"];
const PAGES = {
  painel: { t: "Painel", r: ALL, f: pDash },
  pedidos: { t: "Pedidos", r: ALL, f: pOrders },
  profissionais: { t: "Profissionais", r: ["direcao", "operacoes"], f: pPros },
  candidaturas: { t: "Candidaturas", r: ["direcao", "operacoes"], f: pApps },
  identidade: { t: "Identidade", r: ["direcao", "operacoes"], f: pIds },
  denuncias: { t: "Denúncias", r: ["direcao", "operacoes", "apoio"], f: pReports },
  pagamentos: { t: "Pagamentos", r: ["direcao", "financas"], f: pPayments },
  campanhas: { t: "Campanhas", g: "pagamentos", r: ["direcao", "financas"], f: pCampaigns },
  relatorios: { t: "Relatórios", r: ["direcao", "operacoes", "financas"], f: pReport },
  equipa: { t: "Equipa", r: ["direcao"], f: pStaff },
  registo: { t: "Registo", r: ["direcao"], f: pLog },
};

async function go() {
  if (!me) return;
  const id = ++renderId;
  let key = location.hash.slice(1);
  if (!PAGES[key] || !PAGES[key].r.includes(me.role)) key = "painel";
  const top = PAGES[key].g ?? key;
  const nav = h("nav", {}, Object.entries(PAGES).filter(([, p]) => !p.g && p.r.includes(me.role))
    .map(([k, p]) => h("a", { href: `#${k}`, "aria-current": k === top ? "page" : null }, p.t)));
  const same = Object.entries(PAGES).filter(([k, p]) => (p.g ?? k) === top);
  const tabs = same.length > 1 ? h("div", { className: "tabs" }, same.map(([k, p]) => h("a", { href: `#${k}`, "aria-current": k === key ? "page" : null }, p.t))) : null;
  const head = () => [h("h1", {}, PAGES[top].t), tabs].filter(Boolean);
  const main = h("main", {}, ...head(), h("p", { className: "muted" }, "A carregar…"));
  app.replaceChildren(h("header", {}, h("div", { className: "brand" }, h("img", { src: "k.png", alt: "" }), "KASAKA"), nav,
    h("div", { className: "who" }, h("b", {}, me.name), h("span", {}, ROLES[me.role]), h("button", { className: "btn ghost", type: "button", onclick: exit }, "Sair"))),
    main, demo ? h("div", { className: "demo" }, "Demonstração · dados inventados") : "");
  try {
    const body = await PAGES[key].f();
    if (id === renderId && me) main.replaceChildren(...head(), ...[body].flat());
  } catch (e) {
    if (id === renderId && me) main.replaceChildren(...head(), h("p", { className: "err" }, e.message), h("button", { className: "btn", type: "button", onclick: go }, "Tentar de novo"));
  }
}
addEventListener("hashchange", go);

function table(heads, rows, empty) {
  if (!rows.length) return h("p", { className: "empty" }, empty);
  return h("div", { className: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, heads.map((x) => h("th", {}, x)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, c)))))));
}
const small = (text, fn, cls = "") => { const b = h("button", { className: `btn sm ${cls}`, type: "button" }, text); b.onclick = () => fn(b); return b; };

async function pDash() {
  const d = await api.rpc("gestao_dashboard");
  const stat = (label, n, page) => {
    const link = page && PAGES[page].r.includes(me.role);
    return h(link ? "a" : "div", { className: `stat ${link && n > 0 ? "todo" : ""}`, href: link ? `#${page}` : null }, h("b", {}, n), h("span", {}, label));
  };
  const max = Math.max(1, ...(d.dias ?? []).map((x) => x.total));
  return [h("h2", {}, "Por tratar"), h("div", { className: "stats" }, stat("Candidaturas", d.candidaturas, "candidaturas"), stat("Identidades", d.identidades, "identidade"), stat("Denúncias", d.denuncias, "denuncias")),
    h("h2", {}, "Agora"), h("div", { className: "stats" }, stat("À espera de oferta", d.abertos), stat("A decorrer", d.em_curso), stat("Disponíveis", d.disponiveis)),
    h("h2", {}, "Hoje"), h("div", { className: "stats" }, stat("Pedidos", d.pedidos_hoje), stat("Concluídos", d.concluidos_hoje), stat("Cancelados", d.cancelados_hoje)),
    h("h2", {}, "Pedidos nos últimos 7 dias"), h("div", { className: "bars" }, (d.dias ?? []).map((x) => {
      const bar = h("i");
      bar.style.height = `${Math.max(2, Math.round(x.total / max * 120))}px`;
      return h("div", {}, h("b", {}, x.total), bar, h("span", {}, x.dia.slice(8, 10) + "/" + x.dia.slice(5, 7)));
    }))];
}

async function pOrders() {
  const q = h("input", { type: "search", placeholder: "Serviço, cliente, profissional ou número", "aria-label": "Procurar" });
  const s = h("select", { "aria-label": "Estado" }, h("option", { value: "" }, "Todos os estados"), ["aberto", "pendente", "aceite", "em_curso", "concluido", "cancelado"].map((x) => h("option", { value: x }, STATUS[x])));
  const out = h("div");
  let off = 0;
  const load = async () => {
    const rows = await api.rpc("gestao_orders", { p_search: q.value, p_status: s.value, p_offset: off });
    out.replaceChildren(table(["N.º", "Serviço", "Cliente", "Profissional", "Valor", "Estado", "Criado", ""], rows.map((o) => [o.id, o.service, o.client_name ?? "—", o.pro_name ?? "—", kz(o.price_kz), tag(o.status), when(o.created_at), small("Abrir", (b) => run(b, () => order(o.id)))]), "Nenhum pedido encontrado."),
      h("div", { className: "row" }, off > 0 ? small("Anteriores", () => { off -= 50; go2(); }, "ghost") : null,
        rows.length === 50 ? small("Seguintes", () => { off += 50; go2(); }, "ghost") : null));
  };
  const go2 = () => load().catch((e) => toast(e.message, true));
  const f = h("form", { className: "filters", onsubmit: (e) => { e.preventDefault(); off = 0; go2(); } }, q, s, h("button", { className: "btn", type: "submit" }, "Procurar"));
  s.onchange = () => { off = 0; go2(); };
  await load();
  return [f, out];
}

async function order(id) {
  const o = await api.rpc("gestao_order", { p_id: id });
  const line = (a, b) => [h("dt", {}, a), h("dd", {}, b)];
  open(h("h2", {}, `Pedido ${o.id}`), h("dl", {}, line("Serviço", `${o.service} (${o.category ?? "—"})`), line("Estado", tag(o.status)), line("Cliente", o.client_name ?? "—"), line("Profissional", o.pro_name ?? "—"),
    line("Valor", kz(o.price_kz)), line("Comissão", o.commission_pct == null ? "—" : `${o.commission_pct}%`), line("Pagamento", o.paid_at ? `${o.payment_method ?? "—"} · ${when(o.paid_at)}` : "Não confirmado"),
    line("Criado", when(o.created_at)), line("Agendado", when(o.scheduled_for)), o.notes ? line("Notas", o.notes) : [], o.cancel_reason ? line("Cancelamento", o.cancel_reason) : []),
    h("h3", {}, "Ofertas"), table(["Profissional", "Valor", "Estado"], o.offers.map((x) => [x.pro, kz(x.price_kz), STATUS[x.status] ?? x.status]), "Sem ofertas."),
    o.reports.length ? [h("h3", {}, "Denúncias"), table(["Motivo", "Estado", "Data"], o.reports.map((x) => [x.reason, tag(x.status), when(x.created_at)]), "")] : [],
    h("div", { className: "row" }, closeBtn()));
}

async function pPros() {
  const q = h("input", { type: "search", placeholder: "Nome ou profissão", "aria-label": "Procurar" });
  const out = h("div");
  const load = async () => {
    const rows = await api.rpc("gestao_professionals", { p_search: q.value });
    out.replaceChildren(table(["Nome", "Profissão", "Nota", "Serviços", "Identidade", "Disponível", "Conta", ""], rows.map((p) => [p.name, `${p.role} · ${p.category}`, Number(p.rating) > 0 ? Number(p.rating).toFixed(1).replace(".", ",") : "—", p.jobs, p.id_verified ? "Verificada" : "Por verificar", p.available ? "Sim" : "Não",
      h("span", { className: `tag ${p.active ? "t-aprovado" : "t-cancelado"}` }, p.active ? "Ativa" : "Suspensa"),
      p.active ? small("Suspender", () => ask(`Suspender ${p.name}`, "Motivo (fica no registo)", "Suspender", true, (m) => api.rpc("gestao_set_active", { p_id: p.id, p_active: false, p_reason: m }), "Profissional suspenso."), "danger")
        : small("Ativar", () => ask(`Ativar ${p.name}`, "Motivo (fica no registo)", "Ativar", false, (m) => api.rpc("gestao_set_active", { p_id: p.id, p_active: true, p_reason: m }), "Profissional ativo."))]), "Nenhum profissional encontrado."));
  };
  await load();
  return [h("form", { className: "filters", onsubmit: (e) => { e.preventDefault(); load().catch((x) => toast(x.message, true)); } }, q, h("button", { className: "btn", type: "submit" }, "Procurar")), out];
}

async function pApps() {
  const rows = await api.rpc("gestao_applications");
  return table(["Nome", "Profissão", "Zona", "Telefone", "Identidade", "Enviada", "Estado", ""], rows.map((a) => [a.full_name, `${a.role} · ${a.category}`, a.zone ?? "—", a.phone ?? "—", tag(a.identity), when(a.created_at), tag(a.status),
    a.status === "pendente" ? h("div", { className: "row" },
      a.identity === "aprovado" ? small("Aprovar", () => confirmBox(`Aprovar ${a.full_name}?`, "Passa a receber pedidos de clientes.", "Aprovar", false, () => api.rpc("gestao_review_application", { p_id: a.id, p_approve: true }), "Candidatura aprovada.")) : h("span", { className: "muted" }, "Falta a identidade"),
      small("Recusar", () => confirmBox(`Recusar ${a.full_name}?`, "A candidatura fica recusada.", "Recusar", true, () => api.rpc("gestao_review_application", { p_id: a.id, p_approve: false }), "Candidatura recusada."), "danger")) : ""]), "Sem candidaturas.");
}

async function pIds() {
  const rows = await api.rpc("gestao_identities");
  return [h("p", { className: "muted" }, "Cada abertura de documentos fica no registo, com o seu nome. Abra só o que precisa de decidir."),
    table(["Nome", "Documento", "Enviado", "Estado", ""], rows.map((v) => [v.name, v.doc_type === "bi" ? "BI" : "Passaporte", when(v.submitted_at), tag(v.status), v.status === "pendente" ? small("Abrir documentos", (b) => run(b, () => identity(v))) : v.reject_reason ?? ""]), "Sem pedidos de verificação.")];
}

async function identity(v) {
  const d = await api.rpc("gestao_open_identity", { p_user: v.user_id });
  const parts = [["Frente", d.front], ["Verso", d.back], ["Selfie", d.selfie]].filter(([, p]) => p);
  const pics = await Promise.all(parts.map(async ([label, p]) => {
    try { return h("figure", {}, h("img", { src: await api.signedDoc(p), alt: label }), h("figcaption", {}, label)); }
    catch { return h("figure", {}, h("div", { className: "nopic" }, "Não foi possível abrir"), h("figcaption", {}, label)); }
  }));
  open(h("h2", {}, v.name), h("p", {}, `${d.doc_type === "bi" ? "BI" : "Passaporte"} n.º ${d.doc_number}`), h("div", { className: "docs" }, pics),
    h("ul", {}, h("li", {}, "O nome e o número leem-se bem e coincidem."), h("li", {}, "A cara da selfie é a do documento."), h("li", {}, "O documento está dentro do prazo.")),
    h("div", { className: "row" }, small("Aprovar", () => confirmBox(`Aprovar a identidade de ${v.name}?`, "Confirma que viu os documentos e que coincidem.", "Aprovar", false, () => api.rpc("gestao_review_identity", { p_user: v.user_id, p_approve: true, p_reason: null }), "Identidade aprovada.")),
      small("Recusar", () => ask(`Recusar ${v.name}`, "Motivo (a pessoa vai lê-lo)", "Recusar", true, (m) => api.rpc("gestao_review_identity", { p_user: v.user_id, p_approve: false, p_reason: m }), "Identidade recusada."), "danger"), closeBtn()));
}

async function pReports() {
  const rows = await api.rpc("gestao_reports");
  return table(["Data", "Motivo", "De", "Sobre", "Pedido", "Estado", ""], rows.map((r) => [when(r.created_at), h("div", {}, h("b", {}, r.reason), r.details ? h("p", {}, r.details) : null), r.from_name, r.about_name, r.order_id ? small(`N.º ${r.order_id}`, (b) => run(b, () => order(r.order_id)), "ghost") : "—", tag(r.status),
    r.status === "aberta" ? small("Fechar", () => ask("Fechar denúncia", "O que foi feito? (fica no registo)", "Fechar denúncia", false, (n) => api.rpc("gestao_close_report", { p_id: r.id, p_note: n }), "Denúncia fechada.")) : ""]), "Sem denúncias.");
}

// ───────── Pagamentos ─────────
const PAY_METHOD = { multicaixa_express: "Multicaixa Express", referencia: "Referência", paypay: "PayPay" };
const PAY_STATE = { criado: "A começar", pendente: "À espera", pago: "Pago", falhou: "Recusado", expirado: "Expirou", cancelado: "Anulado",
  divergente: "Valor diferente", reembolso_pedido: "A devolver", reembolsado: "Devolvido" };
let payFilter = "reembolso_pedido";

async function pPayments() {
  const rows = await api.rpc("gestao_payments", { p_status: payFilter });
  const pick = h("div", { className: "tabs" }, [["reembolso_pedido", "A devolver"], ["divergente", "Valor diferente"], ["pago", "Pagos"], ["", "Todos"]]
    .map(([k, t]) => h("a", { href: "#pagamentos", "aria-current": k === payFilter ? "page" : null, onclick: (e) => { e.preventDefault(); payFilter = k; go(); } }, t)));
  const list = table(["Data", "Pedido", "Cliente / profissional", "Meio", "Valor", "Estado", ""], rows.map((p) => [when(p.created_at),
    small(`N.º ${p.order_id}`, (b) => run(b, () => order(p.order_id)), "ghost"),
    h("div", {}, h("b", {}, p.client_name ?? "—"), h("p", {}, p.pro_name ?? "—")),
    PAY_METHOD[p.method] ?? p.method, kz(p.amount_kz),
    h("div", {}, tag(PAY_STATE[p.status] ?? p.status), p.refund_reason ? h("p", {}, p.refund_reason) : null, p.failure ? h("p", {}, p.failure) : null, p.refund_ref ? h("p", {}, `Ref.: ${p.refund_ref}`) : null),
    ["reembolso_pedido", "divergente"].includes(p.status)
      ? small("Marcar devolvido", () => ask(`Devolução do pedido n.º ${p.order_id}`, "Referência da devolução no serviço de pagamentos (fica no registo)", "Marcar devolvido", false,
          (r) => api.rpc("gestao_mark_refunded", { p_id: p.id, p_ref: r }), "Devolução registada."))
      : ""]), "Nada nesta lista.");
  return h("div", {}, pick, h("p", { className: "muted" }, "Faça a devolução no serviço de pagamentos e registe aqui a referência. O pagamento ao profissional é feito depois do serviço concluído."), list);
}

// ───────── Campanhas ─────────
const CAMPAIGN = {
  fundador: { t: "Fundador KASAKA", d: "Comissão a 0% nos primeiros serviços pagos pela app, para os primeiros profissionais aprovados.", who: "Profissionais" },
  primeiro_servico: { t: "Primeiro serviço", d: "Desconto para clientes novos. O profissional recebe sobre o preço completo.", who: "Clientes" },
  indicacao: { t: "Indicação", d: "Crédito para quem indica, depois de o amigo concluir o primeiro serviço.", who: "Créditos" },
};

async function pCampaigns() {
  const rows = await api.rpc("gestao_campaigns");
  const day = (s) => s ? pt(s) : "—";
  const state = (c) => c.live ? "A decorrer" : !c.active ? "Desligada" : today() < c.starts_on ? "Marcada" : "Terminou";
  const rule = (c) => c.key === "fundador" ? `${c.services_each} serviços por pessoa` : `${kz(c.amount_kz)}, em serviços de ${kz(c.min_price_kz)} ou mais`;
  return [h("p", { className: "muted" }, "A app aplica tudo sozinha e para quando chega à data-limite, ao número de pessoas ou à verba. Só a Direção muda as campanhas."),
    table(["Campanha", "Estado", "Regra", "Usos", "Verba usada", "Datas", ""], rows.map((c) => [
      h("div", {}, h("b", {}, CAMPAIGN[c.key].t), h("p", {}, CAMPAIGN[c.key].d)), tag(state(c)), rule(c),
      `${c.uses} de ${c.max_uses}`, `${kz(c.spent_kz)} de ${kz(c.budget_kz)}`, `${day(c.starts_on)} a ${day(c.ends_on)}`,
      me.role === "direcao" ? small("Mudar", () => editCampaign(c)) : ""]), "Sem campanhas.")];
}

function editCampaign(c) {
  const f = c.key === "fundador";
  const num = (id, v, min) => h("input", { type: "number", id, value: v, min, step: 1, required: true });
  const amount = num("c1", c.amount_kz, 1), minP = num("c2", c.min_price_kz, 0), each = num("c3", c.services_each, 1);
  const max = num("c4", c.max_uses, 1), budget = num("c5", c.budget_kz, 0);
  const from = h("input", { type: "date", id: "c6", value: c.starts_on ?? "" }), to = h("input", { type: "date", id: "c7", value: c.ends_on ?? "" });
  const on = h("input", { type: "checkbox", id: "c8", checked: c.active });
  const b = h("button", { className: "btn", type: "submit" }, "Guardar");
  const lab = (id, t) => h("label", { htmlFor: id }, t);
  open(h("h2", {}, CAMPAIGN[c.key].t), h("form", { onsubmit: (e) => {
    e.preventDefault();
    run(b, async () => {
      await api.rpc("gestao_set_campaign", { p_key: c.key, p_active: on.checked, p_amount: f ? 0 : Number(amount.value), p_max: Number(max.value),
        p_services: f ? Number(each.value) : 1, p_budget: Number(budget.value), p_min: f ? 0 : Number(minP.value), p_from: from.value || null, p_to: to.value || null });
      dlg.close(); go();
    }, "Campanha guardada.");
  } },
    f ? [lab("c3", "Serviços sem comissão, por profissional"), each] : [lab("c1", "Valor de cada um (Kz)"), amount, lab("c2", "Preço mínimo do serviço (Kz)"), minP],
    lab("c4", `${CAMPAIGN[c.key].who}, no máximo`), max, lab("c5", "Verba total (Kz)"), budget, lab("c6", "Começa"), from, lab("c7", "Data-limite"), to,
    h("label", { className: "check" }, on, "Campanha ligada"), h("div", { className: "row" }, b, closeBtn())));
}

// ───────── Relatórios ─────────
// As datas são dias de Luanda, no formato AAAA-MM-DD; as contas fazem-se em UTC para não saltar dias.
const toD = (s) => new Date(s + "T00:00:00Z");
const toS = (d) => d.toISOString().slice(0, 10);
const plus = (s, n) => { const d = toD(s); d.setUTCDate(d.getUTCDate() + n); return toS(d); };
const span = (a, b) => Math.round((toD(b) - toD(a)) / 864e5);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date());
const pt = (s) => s.split("-").reverse().join("/");
const monthStart = (y, m) => toS(new Date(Date.UTC(y, m, 1)));
const KINDS = { dia: "Diário", semana: "Semanal", mes: "Mensal", trimestre: "Trimestral", ano: "Anual", datas: "Datas à escolha" };

// Período que contém o dia escolhido e o anterior. Se ainda não acabou, compara só os mesmos dias.
export function period(kind, ref, from, to) {
  const now = today();
  if (kind === "datas") { const n = span(from, to); return { from, to, pf: plus(from, -n - 1), pt: plus(from, -1), open: false }; }
  const d = toD(ref), y = d.getUTCFullYear(), m = d.getUTCMonth();
  let a, b, pa;
  if (kind === "dia") { a = b = ref; pa = plus(ref, -1); }
  else if (kind === "semana") { a = plus(ref, -((d.getUTCDay() + 6) % 7)); b = plus(a, 6); pa = plus(a, -7); }
  else if (kind === "mes") { a = monthStart(y, m); b = plus(monthStart(y, m + 1), -1); pa = monthStart(y, m - 1); }
  else if (kind === "trimestre") { const q = m - m % 3; a = monthStart(y, q); b = plus(monthStart(y, q + 3), -1); pa = monthStart(y, q - 3); }
  else { a = monthStart(y, 0); b = monthStart(y, 11).slice(0, 8) + "31"; pa = monthStart(y - 1, 0); }
  const pend = plus(a, -1);
  if (b > now && a <= now) {
    const c = plus(pa, span(a, now));
    return { from: a, to: now, pf: pa, pt: c < pend ? c : pend, open: true };
  }
  return { from: a, to: b, pf: pa, pt: pend, open: false };
}

async function pReport() {
  const st = pReport.st ??= { kind: "mes", ref: today(), from: plus(today(), -29), to: today() };
  const r = period(st.kind, st.ref, st.from, st.to);
  const kind = h("select", { "aria-label": "Tipo de relatório" }, Object.entries(KINDS).map(([k, t]) => h("option", { value: k, selected: k === st.kind }, t)));
  kind.onchange = () => { st.kind = kind.value; go(); };
  const date = (key, label) => { const i = h("input", { type: "date", value: st[key], max: today(), "aria-label": label }); i.onchange = () => { if (i.value) { st[key] = i.value; if (st.from > st.to) st[key === "from" ? "to" : "from"] = i.value; go(); } }; return i; };
  // Anterior e seguinte passam para o período do lado.
  const move = (back) => { st.ref = back ? plus(period(st.kind, st.ref).from, -1) : plus(endOf(st), 1); if (st.ref > today()) st.ref = today(); go(); };
  const controls = h("div", { className: "filters noprint" }, kind, st.kind === "datas" ? [date("from", "De"), date("to", "Até")] : [small("‹ Anterior", () => move(true), "ghost"), date("ref", "Dia dentro do período"), endOf(st) < today() ? small("Seguinte ›", () => move(false), "ghost") : null]);
  if (span(r.from, r.to) > 366) return [controls, h("p", { className: "err" }, "Escolha um período até 1 ano.")];
  // As zonas vêm à parte: se falharem, o resto do relatório aparece na mesma.
  const [d, zonas] = await Promise.all([
    api.rpc("gestao_report", { p_from: r.from, p_to: r.to, p_prev_from: r.pf, p_prev_to: r.pt }),
    api.rpc("gestao_zones", { p_from: r.from, p_to: r.to }).catch(() => null)]);
  const label = `${KINDS[st.kind]} · ${r.from === r.to ? pt(r.from) : `${pt(r.from)} a ${pt(r.to)}`}`;
  const n = d.now, p = d.prev, pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";
  const diff = (a, b) => { if (a === null || a === undefined || b === null || b === undefined) return ""; if (a === b) return "igual"; if (!b) return "antes 0"; const v = Math.round((a - b) / b * 100); return `${v > 0 ? "+" : ""}${v}%`; };
  const num = (x) => Number(x).toLocaleString("de-DE");
  const rows = [["Pedidos", "pedidos", num], ["Pedidos com oferta", "com_oferta", num], ["Concluídos", "concluidos", num], ["Cancelados", "cancelados", num], ["Expiraram sem escolha", "sem_escolha", num], ["Contas novas", "contas_novas", num], ["Profissionais novos", "profissionais_novos", num], ["Denúncias", "denuncias", num], ["Nota média", "nota", (x) => x === null ? "—" : Number(x).toFixed(1).replace(".", ",")], ["Avaliações", "avaliacoes", num],
    ...(d.money ? [["Valor dos serviços concluídos", "valor", kz], ["Comissão calculada da KASAKA", "comissao", kz], ["Pagamento por confirmar", "por_confirmar", kz]] : [])];
  const box = (t, v, s) => h("div", { className: "stat" }, h("b", {}, v), h("span", {}, t), s ? h("small", {}, s) : null);
  const many = d.dias.length > 31, bars = many ? byMonth(d.dias) : d.dias.map((x) => [x.dia.slice(8, 10) + "/" + x.dia.slice(5, 7), x.pedidos]);
  const max = Math.max(1, ...bars.map((x) => x[1]));
  const csv = small("Exportar para Excel", (b) => run(b, async () => {
    await api.rpc("gestao_report_exported", { p_label: label });
    const c = (v) => { let s = v === null || v === undefined ? "" : String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(,\d+)?$/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const raw = (v) => typeof v === "number" ? String(v).replace(".", ",") : v;
    const L = [["KASAKA", label], ["Comparado com", `${pt(r.pf)} a ${pt(r.pt)}`], [], ["Indicador", "Período", "Anterior"], ...rows.map(([t, k]) => [t, raw(n[k]), raw(p[k])]), [], ["Categoria", "Pedidos", "Concluídos", "Cancelados", ...(d.money ? ["Valor Kz"] : [])], ...d.categorias.map((x) => [x.categoria, x.pedidos, x.concluidos, x.cancelados, ...(d.money ? [x.valor] : [])]), [], ...(zonas ? [["Zona", "Profissionais", "Disponíveis agora", "Pedidos", "Com oferta", "Concluídos", ...(d.money ? ["Valor Kz"] : [])], ...zonas.map((x) => [x.zona, x.profissionais, x.disponiveis, x.pedidos, x.com_oferta, x.concluidos, ...(d.money ? [x.valor] : [])]), []] : []), ["Profissional", "Concluídos", ...(d.money ? ["Valor Kz"] : [])], ...d.profissionais.map((x) => [x.nome, x.concluidos, ...(d.money ? [x.valor] : [])]), [], ["Dia", "Pedidos", "Concluídos"], ...d.dias.map((x) => [pt(x.dia), x.pedidos, x.concluidos])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + L.map((x) => x.map(c).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    h("a", { href: url, download: `kasaka-relatorio-${r.from}-a-${r.to}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, "Relatório exportado."), "ghost");
  const print = small("Imprimir ou PDF", (b) => run(b, async () => { await api.rpc("gestao_report_exported", { p_label: label }); window.print(); }), "ghost");
  return [controls, h("div", { className: "rhead" }, h("div", {}, h("h2", {}, label), h("p", { className: "muted" }, `Comparado com ${pt(r.pf)}${r.pf === r.pt ? "" : ` a ${pt(r.pt)}`}${r.open ? " (os mesmos dias, porque o período ainda não acabou)" : ""}.`)), h("div", { className: "row noprint" }, csv, print)),
    h("div", { className: "stats" }, box("Pedidos", num(n.pedidos), diff(n.pedidos, p.pedidos)), box("Receberam oferta", pct(n.com_oferta, n.pedidos)), box("Concluídos", pct(n.concluidos, n.pedidos)), box("Cancelados", pct(n.cancelados, n.pedidos)), d.money ? box("Comissão calculada", kz(n.comissao), diff(n.comissao, p.comissao)) : null),
    h("h2", {}, many ? "Pedidos por mês" : "Pedidos por dia"), h("div", { className: `bars ${bars.length > 14 ? "dense" : ""}` }, bars.map(([t, v]) => { const i = h("i"); i.style.height = `${Math.max(2, Math.round(v / max * 120))}px`; return h("div", { title: `${t}: ${v}` }, h("b", {}, v), i, h("span", {}, t)); })),
    more("Resumo", table(["Indicador", "Período", "Anterior", "Diferença"], rows.map(([t, k, f]) => [t, f(n[k]), f(p[k]), diff(n[k], p[k])]), "")),
    more("Por categoria", table(["Categoria", "Pedidos", "Concluídos", "Cancelados", ...(d.money ? ["Valor"] : [])], d.categorias.map((x) => [x.categoria, x.pedidos, x.concluidos, x.cancelados, ...(d.money ? [kz(x.valor)] : [])]), "Sem pedidos neste período.")),
    more("Por zona", zonas ? [table(["Zona", "Profissionais", "Disponíveis agora", "Pedidos", "Com oferta", "Concluídos", ...(d.money ? ["Valor"] : [])], zonas.map((x) => [x.zona, x.profissionais, x.disponiveis, x.pedidos, pct(x.com_oferta, x.pedidos), x.concluidos, ...(d.money ? [kz(x.valor)] : [])]), ""),
      h("p", { className: "muted" }, "Zona aproximada, pelo centro mais próximo. Os profissionais contam-se como estão hoje, pela última localização; os pedidos, pelo período escolhido.")] : h("p", { className: "muted" }, "Não foi possível carregar os números por zona.")),
    more("Profissionais com mais serviços", table(["Profissional", "Concluídos", ...(d.money ? ["Valor"] : [])], d.profissionais.map((x) => [x.nome, x.concluidos, ...(d.money ? [kz(x.valor)] : [])]), "Sem serviços concluídos.")),
    d.motivos.length ? more("Porque cancelaram", table(["Motivo", "Vezes"], d.motivos.map((x) => [x.motivo, x.total]), "")) : [],
    h("p", { className: "muted" }, "Conta os pedidos criados no período, no estado em que estão agora. A comissão é calculada; não é dinheiro já recebido.")].flat(2);
}
const more = (t, body) => [h("h2", {}, t), body];
function byMonth(dias) { const m = new Map(); for (const x of dias) { const k = x.dia.slice(0, 7); m.set(k, (m.get(k) ?? 0) + x.pedidos); } return [...m].map(([k, v]) => [k.slice(5) + "/" + k.slice(2, 4), v]); }
// Último dia do período completo, mesmo que ainda não tenha chegado.
function endOf(st) {
  const a = period(st.kind, st.ref).from, d = toD(a), y = d.getUTCFullYear(), m = d.getUTCMonth();
  return { dia: a, semana: plus(a, 6), mes: plus(monthStart(y, m + 1), -1), trimestre: plus(monthStart(y, m + 3), -1), ano: `${y}-12-31` }[st.kind] ?? today();
}

async function pStaff() {
  const rows = await api.rpc("gestao_staff");
  // Mostra o link uma vez: quem o abrir cria a palavra-passe e o segundo código.
  const showLink = (who, link) => {
    const i = h("input", { id: "lk", value: link, readOnly: true });
    open(h("h2", {}, `Link de acesso para ${who}`), h("p", {}, "Envie-o a essa pessoa, por WhatsApp ou email. Vale 24 horas e só funciona uma vez."),
      h("label", { htmlFor: "lk" }, "Link"), i, h("p", { className: "muted" }, "Quem tiver o link entra como essa pessoa até ela criar a palavra-passe: não o publique nem o envie para grupos."),
      h("div", { className: "row" }, small("Copiar link", (b) => run(b, () => navigator.clipboard.writeText(link), "Link copiado.")), closeBtn()));
    i.select();
  };
  const invite = () => {
    const em = h("input", { type: "email", id: "s1", required: true, maxLength: 120 });
    const nm = h("input", { id: "s2", required: true, minLength: 2, maxLength: 80 });
    const rl = h("select", { id: "s3" }, Object.entries(ROLES).map(([k, t]) => h("option", { value: k, selected: k === "apoio" }, t)));
    const b = h("button", { className: "btn", type: "submit" }, "Criar link de acesso");
    open(h("h2", {}, "Convidar pessoa"), h("p", { className: "muted" }, "Se o email ainda não tiver conta, é criada agora. Se já usar a app, aproveita a mesma conta."),
      h("form", { onsubmit: (e) => { e.preventDefault(); run(b, async () => { const r = await api.team({ action: "convidar", email: em.value, name: nm.value, role: rl.value }); showLink(nm.value, r.link); }); } },
        h("label", { htmlFor: "s1" }, "Email"), em, h("label", { htmlFor: "s2" }, "Nome"), nm, h("label", { htmlFor: "s3" }, "Papel"), rl, h("div", { className: "row" }, b, closeBtn())));
    em.focus();
  };
  const actions = (s) => s.me ? h("span", { className: "muted" }, "É você") : h("div", { className: "row" },
    small("Mudar", () => form(s), "ghost"),
    small("Novo link", (b) => run(b, async () => { const r = await api.team({ action: "link", email: s.email }); showLink(s.name, r.link); }), "ghost"),
    small("Repor código", () => confirmBox(`Repor o segundo código de ${s.name}?`, "Use-o se a pessoa perdeu ou trocou de telemóvel. Na próxima entrada, ela lê um código QR novo.", "Repor", true, () => api.team({ action: "repor_codigo", email: s.email }), "Segundo código reposto."), "danger"));
  const form = (s) => {
    const em = h("input", { type: "email", id: "s1", value: s?.email ?? "", readOnly: !!s, required: true });
    const nm = h("input", { id: "s2", value: s?.name ?? "", required: true, minLength: 2, maxLength: 80 });
    const rl = h("select", { id: "s3" }, Object.entries(ROLES).map(([k, t]) => h("option", { value: k, selected: k === (s?.role ?? "apoio") }, t)));
    const ac = h("input", { type: "checkbox", id: "s4", checked: s?.active ?? true });
    const b = h("button", { className: "btn", type: "submit" }, "Guardar");
    open(h("h2", {}, `Mudar ${s.name}`),
      h("form", { onsubmit: (e) => { e.preventDefault(); run(b, async () => { await api.rpc("gestao_set_staff", { p_email: em.value, p_name: nm.value, p_role: rl.value, p_active: ac.checked }); dlg.close(); go(); }, "Equipa atualizada."); } },
        h("label", { htmlFor: "s1" }, "Email"), em, h("label", { htmlFor: "s2" }, "Nome"), nm, h("label", { htmlFor: "s3" }, "Papel"), rl, h("label", { className: "check" }, ac, "Pode entrar"), h("div", { className: "row" }, b, closeBtn())));
  };
  return [h("div", { className: "row" }, small("Convidar pessoa", invite)), table(["Nome", "Email", "Papel", "Acesso", ""], rows.map((s) => [s.name, s.email, ROLES[s.role], s.active ? "Ativo" : "Desligado", actions(s)]), "Sem equipa.")];
}

async function pLog() {
  const rows = await api.rpc("gestao_log", { p_offset: 0 });
  return [h("p", { className: "muted" }, "As últimas 100 ações. O registo não pode ser alterado nem apagado."),
    table(["Quando", "Quem", "Ação", "Alvo", "Detalhes"], rows.map((l) => [when(l.at), l.staff_name, ACTIONS[l.action] ?? l.action, l.target ?? "—", Object.entries(l.details ?? {}).map(([k, v]) => `${k}: ${v}`).join(" · ")]), "Ainda sem ações.")];
}

if (!fromLink()) login();
