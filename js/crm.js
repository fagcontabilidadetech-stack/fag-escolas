// ===================== CRM FAG Escolas =====================
import { getApi } from "./api.js?v=20261210c";
import { $, $$, esc, r2, arred, brl, fmtDate, fmtKey, newKey, toast, modal, ST, chip, VERBAS, FORMAS, MESES, compLabel, today, onlyDig, fmtRg, fmtRgDigitando } from "./util.js?v=20261210c";
import { Board, kanban, battery, popover, closePop } from "./board.js?v=20261210c";
import { abrirImportador } from "./importador.js?v=20261210c";
import * as ATA from "./ata.js?v=20261210c";

const S = { api: null, me: null, cfg: null, escolas: [], esc: {}, team: [], page: "painel", cache: {} };
const isMaster = () => S.me?.papel === "master";
// abas que ganharam permissão própria herdam a do módulo de onde saíram, se ainda não foram definidas
const HERDA = { vacancia: "atas", pendencias: "tarefas", duvidas: "tarefas" };
const perm = m => { const p = S.me?.permissoes || {}; if (m in p) return p[m] || null; if (HERDA[m] && HERDA[m] in p) return p[HERDA[m]] || null;
  return (S.me?.modulos || []).includes(HERDA[m] || m) ? "editar" : null; };
const tem = m => isMaster() || ["ver", "editar"].includes(perm(m));      // pode ver
const edita = m => isMaster() || perm(m) === "editar";                   // pode alterar
const PAPEIS = { master: "Gestor geral", lider: "Líder", assistente: "Assistente", colaborador: "Colaborador", gestor: "Líder" };
const pinOk = p => /^\d{6}$/.test(p);
const DICT_FORMA = Object.fromEntries(FORMAS.map((f, i) => [f, { label: f, color: ["#3560b5","#63b231","#f46e16","#7f5347"][i] }]));
const PORTAL = () => location.href.replace(/crm\.html.*$/, "index.html").replace(/#.*$/, "");
const linkEscola = k => `${PORTAL()}?k=${fmtKey(k)}`;

/* =============== LOGIN =============== */
function showForm(id){ ["fLogin","fSignup","fReset","fNewPin","fWait"].forEach(f => $("#" + f).classList.toggle("hidden", f !== id)); }
$$(".goLogin").forEach(a => a.onclick = e => { e.preventDefault(); showForm("fLogin"); });
$("#goSignup").onclick = e => { e.preventDefault(); showForm("fSignup"); };
$("#goReset").onclick = e => { e.preventDefault(); $("#rEmail").value = $("#lEmail").value; showForm("fReset"); };
$$(".pin").forEach(i => i.addEventListener("input", () => i.value = i.value.replace(/\D/g, "").slice(0, 6)));
$("#lPin").addEventListener("keydown", e => { if (e.key === "Enter") $("#btLogin").click(); });
$("#btLogin").onclick = async () => {
  $("#lErr").textContent = ""; const em = $("#lEmail").value, pin = $("#lPin").value;
  if (!pinOk(pin)) return $("#lErr").textContent = "O PIN tem 6 números.";
  try { await S.api.auth.login(em, pin); } catch (e){ $("#lErr").textContent = /confirm/i.test(e.message) ? "Seu cadastro ainda não foi confirmado. Avise o gestor para liberar o acesso." : "E-mail ou PIN incorretos."; }
};
$("#btSignup").onclick = async () => {
  const nome = $("#sNome").value.trim(), em = $("#sEmail").value.trim().toLowerCase(), p = $("#sPin").value;
  $("#sErr").textContent = "";
  if (nome.length < 3) return $("#sErr").textContent = "Informe seu nome.";
  if (!em.endsWith("@fagcontabilidade.com.br")) return $("#sErr").textContent = "Use seu e-mail @fagcontabilidade.com.br.";
  if (!pinOk(p)) return $("#sErr").textContent = "O PIN precisa ter 6 números.";
  if (p !== $("#sPin2").value) return $("#sErr").textContent = "Os PINs não conferem.";
  try { await S.api.auth.signup(nome, em, p); showForm("fLogin"); $("#lEmail").value = em;
    $("#lErr").innerHTML = `<span style="color:var(--ok)">Acesso criado! Agora é só aguardar o gestor liberar o seu usuário. Depois entre com este e-mail e o PIN que você criou.</span>`; }
  catch (e){ const m = e.message || "";
    $("#sErr").textContent = m.includes("@fagcontabilidade") ? m
      : /rate limit|too many|seconds/i.test(m) ? "Muitos cadastros em pouco tempo. Aguarde alguns minutos e tente de novo, ou avise o gestor."
      : /already registered|already been registered|exists/i.test(m) ? "Este e-mail já tem cadastro. Volte e entre com o seu PIN (ou use Esqueci meu PIN)."
      : "Não foi possível criar: " + m; }
};
$("#btReset").onclick = async () => {
  const em = $("#rEmail").value.trim(); if (!em.endsWith("@fagcontabilidade.com.br")) return $("#rErr").textContent = "Use seu e-mail @fagcontabilidade.com.br.";
  try { await S.api.auth.resetPin(em); $("#rErr").innerHTML = `<span style="color:var(--ok)">Pronto! Se o e-mail estiver cadastrado, o link chega em instantes.</span>`; }
  catch (e){ $("#rErr").textContent = e.message; }
};
$("#btNewPin").onclick = async () => {
  const p = $("#nPin").value; if (!pinOk(p)) return $("#nErr").textContent = "O PIN precisa ter 6 números.";
  if (p !== $("#nPin2").value) return $("#nErr").textContent = "Os PINs não conferem.";
  try { await S.api.auth.setPin(p); history.replaceState(null, "", location.pathname); toast("PIN alterado!"); location.reload(); } catch (e){ $("#nErr").textContent = e.message; }
};
$("#btWaitOut").onclick = () => S.api.auth.logout();

/* =============== INICIALIZAÇÃO =============== */
(async () => {
  S.api = await getApi();
  if (S.api.demo){ $("#demoTag").classList.remove("hidden"); S.api.seedDemo(); }
  let recovery = /type=recovery|novo-pin/.test(location.hash);
  S.api.auth.onChange(async (perfil, ev) => {
    if (ev === "PASSWORD_RECOVERY" || (recovery && perfil)){ recovery = false; $("#vApp").classList.add("hidden"); $("#vLogin").classList.remove("hidden"); return showForm("fNewPin"); }
    if (!perfil){ S.me = null; S.booted = false; $("#vApp").classList.add("hidden"); $("#vLogin").classList.remove("hidden"); return showForm("fLogin"); }
    if (!perfil.ativo){ $("#vApp").classList.add("hidden"); $("#vLogin").classList.remove("hidden"); return showForm("fWait"); }
    marcarUso(true);   // entrou/recarregou: conta como uso (em todas as abas)
    const jaAberto = S.booted && S.me && S.me.id === perfil.id;
    S.me = perfil; $("#vLogin").classList.add("hidden"); $("#vApp").classList.remove("hidden");
    if (jaAberto) return;   // mesma pessoa: não refaz a tela
    S.booted = true; await boot();
  });
})();

// cliques delegados (sem JavaScript embutido no HTML)
document.addEventListener("click", e => {
  if (e.target.closest("[data-menu]")) return $("#side").classList.toggle("open");
  if ($("#side").classList.contains("open") && !e.target.closest("#side")) $("#side").classList.remove("open");
  const h = e.target.closest("[data-href]"); if (h) location.hash = h.dataset.href;
});

// segurança: encerra a sessão depois de 45 minutos sem uso.
// O "último uso" é compartilhado entre as abas abertas do CRM (localStorage): uma aba esquecida
// não derruba a sessão de quem está usando outra aba.
const INATIVO_MIN = 45, CH_USO = "fag_crm_ultimo_uso";
let ultimoUso = Date.now(), gravadoEm = 0;
const usoGlobal = () => { try { return +localStorage.getItem(CH_USO) || 0; } catch { return 0; } };
function marcarUso(forcar){
  ultimoUso = Date.now();
  if (forcar || ultimoUso - gravadoEm > 10000){ gravadoEm = ultimoUso; try { localStorage.setItem(CH_USO, String(ultimoUso)); } catch {} }
}
["click", "keydown", "touchstart", "scroll", "mousemove", "wheel", "input"].forEach(ev => addEventListener(ev, () => marcarUso(), { passive: true, capture: true }));
async function checarInatividade(){
  if (!S.me) return;
  const ult = Math.max(ultimoUso, usoGlobal());
  if (Date.now() - ult < INATIVO_MIN * 60000) return;
  await S.api.auth.logout().catch(() => {});
  $("#lErr").textContent = `Por segurança, a sessão foi encerrada após ${INATIVO_MIN} minutos sem uso. Entre novamente.`;
}
setInterval(checarInatividade, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checarInatividade(); });

/* cadeados de colunas por módulo (config: travas_<módulo>) */
async function carregarTravasMod(mod){
  const set = new Set((await S.api.select("config", { eq: { chave: "travas_" + mod } }).catch(() => []))[0]?.valor || []);
  (S.travasMod ||= {})[mod] = set; if (mod === "escolas") S.travas = set;
  return set;
}
const salvarTravasMod = async (mod, lista) => { await S.api.upsert("config", [{ chave: "travas_" + mod, valor: lista }], "chave"); (S.travasMod ||= {})[mod] = new Set(lista); if (mod === "escolas") S.travas = new Set(lista); audit("travas_colunas", "config", null, { modulo: mod, colunas: lista }); };
const travadoMod = (mod, k) => !!S.travasMod?.[mod]?.has(k);
const carregarTravas = () => carregarTravasMod("escolas");
const travado = k => !!S.travas?.has(k);
const LBL_TRAVA = " 🔒";

async function boot(){
  const [cfg, escolas, perfis] = await Promise.all([S.api.select("config", { eq: { chave: "campanha" } }), S.api.select("escolas", { order: ["nome"] }), S.api.select("perfis").catch(() => [])]);
  S.cfg = cfg[0]?.valor || { ano: 2027, valorGuia: 6, vigencia: "", aberto: true };
  await carregarTravas();
  // colunas que o gestor escolheu para todos, em cada quadro
  try { const cp = await S.api.select("config", { eq: { chave: "colunas_padrao" } }); Board.padroes = cp[0]?.valor || {}; } catch { Board.padroes = {}; }
  Board.salvarPadrao = isMaster() ? async (id, ocultas) => { const cp = await S.api.select("config", { eq: { chave: "colunas_padrao" } }); const v = { ...(cp[0]?.valor || {}), [id]: ocultas };
    await S.api.upsert("config", [{ chave: "colunas_padrao", valor: v }], "chave"); audit("colunas_padrao", "config", null, { quadro: id, ocultas }); } : null;
  setEscolas(escolas);
  await carregarVigentes();
  S.perfis = perfis;
  const names = new Set(perfis.filter(p => p.ativo).map(p => p.nome));
  escolas.forEach(e => (e.responsaveis || []).forEach(n => names.add(n)));
  S.team = [...names].filter(Boolean).sort();
  renderNav(); window.onhashchange = route; route();
  iniciarNotificacoes();
  avisoBackup();
  iniciarUso();
  setTimeout(() => mostrarAvisos(), 1500);
}
/* total do mês = mensalidade + cartório + outros extras lançados no mês */
const totMes = m => r2((+m.valor || 0) + (+m.cartorio || 0) + (+m.extras || 0));
const somaMes = lista => r2(lista.reduce((a, m) => a + totMes(m), 0));
const detalheMes = m => { const p = []; if (+m.cartorio) p.push(`cartório ${brl(m.cartorio)}`); if (+m.extras) p.push(`${m.extras_desc || "extras"} ${brl(m.extras)}`); return p.length ? ` (mensalidade ${brl(m.valor)} + ${p.join(" + ")})` : ""; };

/* lembrete de cópia de segurança a cada 10 dias — aparece só para o gestor geral */
const BKP_DIAS = 10;
async function ultimoBackup(){ return (await S.api.select("config", { eq: { chave: "ultimo_backup" } }).catch(() => []))[0]?.valor || null; }
async function avisoBackup(){
  document.getElementById("bkpAviso")?.remove();
  if (!isMaster()) return;
  const u = await ultimoBackup();
  const dias = u?.em ? Math.floor((Date.now() - new Date(u.em).getTime()) / 864e5) : null;
  if (dias !== null && dias < BKP_DIAS) return;
  const el = document.createElement("div"); el.id = "bkpAviso"; el.className = "notice warn";
  el.style.cssText = "margin:12px 16px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap";
  el.innerHTML = `<span>💾 <b>Hora da cópia de segurança.</b> ${dias === null ? "Nenhuma cópia foi feita ainda." : `A última foi há ${dias} dias (${fmtDate(u.em)}).`}</span><a class="btn sm" href="#/config" data-bkp>Fazer agora</a>`;
  const ct = document.getElementById("content"); ct.parentNode.insertBefore(el, ct);
  el.querySelector("[data-bkp]").onclick = () => setTimeout(() => document.getElementById("btBkp")?.scrollIntoView({ block: "center" }), 600);
}
function setEscolas(list){ S.escolas = list; S.esc = Object.fromEntries(list.map(e => [e.id, e])); }
/* mensalidade vigente = contrato do ano corrente (base + pacote). Vira sozinha em janeiro para o contrato do novo ano.
   Sem contrato do ano, usa o valor guardado na escola. */
async function carregarVigentes(){
  const cs = await S.api.select("contratos", { eq: { ano: thisYear() } }).catch(() => []);
  S.vig = Object.fromEntries(cs.filter(x => x.honorario != null && (x.ano < S.cfg?.ano || x.proposta_status === "aprovada" || x.monday_id)).map(x => [x.escola_id, r2(+x.honorario + (+x.pacotes || 0))]));
}
// mensalidade atual: a do cadastro da escola (do ano honorario_ano). Enquanto o cadastro não tem o ano corrente, usa o contrato do ano.
const vigente = e => e.honorario != null && +e.honorario_ano >= thisYear() ? +e.honorario : (S.vig?.[e.id] ?? (e.honorario != null ? +e.honorario : null));
const anoAtual = e => +e.honorario_ano || thisYear();
const anterior = e => e.honorario_anterior != null ? +e.honorario_anterior : null;
const proxMes = d => { const [y, m] = d.split("-").map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`; };
const mes1 = d => d ? String(d).slice(0, 7) + "-01" : null;
const naVigencia = (e, comp) => (!e.contrato_inicio || comp >= mes1(e.contrato_inicio)) && (!e.contrato_fim || comp <= mes1(e.contrato_fim));
const escNome = id => S.esc[id]?.nome || (id ? "?" : "—");

/* =============== NAVEGAÇÃO =============== */
const PAGES = [
  ["painel", "Painel", "#ef3a20", "◎", null],
  ["escolas", "Escolas", "#3560b5", "▦", "escolas"],
  ["renovacao", "Renovação", "#fabb17", "↻", "contratos"],
  ["mensalidades", "Mensalidades", "#63b231", "$", "mensalidades"],
  ["prestacoes", "Prestações", "#f46e16", "✓", "prestacoes"],
  ["contabil", "Contábil", "#66c8f0", "Σ", "contabil"],
  ["atas", "ATA Bienal", "#9d50dd", "✎", "atas"],
  ["vacancia", "ATA Vacância", "#c2185b", "⊘", "vacancia"],
  ["pendencias", "Pendências APM", "#f46e16", "✉", "pendencias"],
  ["tarefas", "Tarefas internas", "#ef3a20", "☰", "tarefas"],
  ["duvidas", "Dúvidas (FAQ)", "#66c8f0", "?", "duvidas"],
  ["diretoria", "Painel diretoria", "#22305e", "▤", "diretoria"],
  ["automacoes", "Automações", "#9d50dd", "⟳", "_master"],
  ["avisos", "Avisos", "#fabb17", "!", "_master"],
  ["equipe", "Equipe", "#22305e", "☺", "_master"],
  ["config", "Configurações", "#7f5347", "⚙", "_master"],
];
const pode = m => m === null || (m === "_master" ? isMaster() : tem(m));
function renderNav(){
  $("#nav").innerHTML = PAGES.filter(p => pode(p[4])).map(([k, l, c, ic]) => `<a href="#/${k}" data-p="${k}"><span class="ic" style="background:${c}">${ic}</span>${l}<span class="badge hidden" id="bdg-${k}"></span></a>`).join("");
  $("#me").innerHTML = `<b>${esc(S.me.nome)}</b><div class="muted small">${PAPEIS[S.me.papel] || S.me.papel}${S.api.demo ? " · demonstração" : ""}</div>
    <div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm sec" id="btPin">Trocar PIN</button><button class="btn sm sec" id="btOut">Sair</button></div>`;
  $("#btOut").onclick = () => S.api.auth.logout();
  $("#btPin").onclick = trocarPin;
  atualizarBadges();
}
/* =============== NOTIFICAÇÕES DE TAREFAS (sino) =============== */
const N = { novas: [], pend: [], vistas: new Set(), desde: "", timer: null };
const normNome = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const ehMeu = t => (t.responsaveis || []).some(n => { const a = normNome(n), b = normNome(S.me?.nome); return a && (a === b || b.startsWith(a + " ")); });
function sinoHTML(){
  if (!S.me || !(tem("tarefas") || tem("pendencias"))) return "";
  const n = N.novas.length, p = N.pend.length;
  return `<button class="sino ${n ? "tem" : ""}" data-sino="novas" title="Tarefas novas para você">🔔${n ? `<b>${n}</b>` : ""}</button>
    <button class="sino" data-sino="pend" title="Suas tarefas sem concluir">📋${p ? `<b class="p">${p}</b>` : ""}</button>`;
}
function pintarSino(){ $$(".pg-h").forEach(h => { h.querySelectorAll("[data-sino]").forEach(b => b.remove()); h.insertAdjacentHTML("beforeend", sinoHTML()); }); }
async function carregarNotificacoes(){
  if (!S.me || !(tem("tarefas") || tem("pendencias"))) return;
  const [ts, vs, cf] = await Promise.all([
    S.api.select("tarefas").catch(() => []),
    S.api.select("tarefa_vistas", { eq: { usuario: S.me.id } }).catch(() => []),
    N.desde ? [] : S.api.select("config", { eq: { chave: "notif_desde" } }).catch(() => [])]);
  if (!N.desde) N.desde = cf[0]?.valor || "1970-01-01";
  N.vistas = new Set(vs.map(v => v.tarefa_id));
  const minhas = ts.filter(t => t.status !== "concluida" && ehMeu(t)).map(t => ({ ...t, _escola: t.escola_id ? escNome(t.escola_id) : "FAG / geral" }));
  N.pend = minhas.sort((a, b) => (a.prazo || "9999").localeCompare(b.prazo || "9999"));
  N.novas = minhas.filter(t => !N.vistas.has(t.id) && t.criado_por !== S.me.nome && String(t.criado_em) >= String(N.desde))
    .sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
  pintarSino(); avisarNovas();
}
async function marcarVista(ids){
  ids = [].concat(ids).filter(id => id && !N.vistas.has(id)); if (!ids.length) return;
  ids.forEach(id => N.vistas.add(id));
  await S.api.upsert("tarefa_vistas", ids.map(id => ({ tarefa_id: id, usuario: S.me.id })), "tarefa_id,usuario", { ignoreDuplicates: true }).catch(() => {});
  N.novas = N.novas.filter(t => !ids.includes(t.id)); pintarSino();
}
const itemTarefa = t => { const venc = t.prazo && t.prazo < today();
  return `<button class="nt-it" data-nt="${t.id}"><b>${esc(t.titulo)}</b><span>${esc(t._escola)}${t.prazo ? ` · <span style="${venc ? "color:var(--bad);font-weight:700" : ""}">prazo ${fmtDate(t.prazo)}${venc ? " (vencido)" : ""}</span>` : ""}</span>
    <span>${chip(ST.tarefa, t.status, { cls: "mini" })}${t.origem === "escola" ? ` <span class="small muted">📩 da escola</span>` : ""}${t.criado_por ? ` <span class="small muted">· por ${esc(t.criado_por)}</span>` : ""}</span></button>`; };
function abrirSino(anchor, aba){
  const lista = aba === "novas" ? N.novas : N.pend;
  const pop = popover(anchor, `<div class="nt-pop"><div class="nt-tabs"><button data-ab="novas" class="${aba === "novas" ? "on" : ""}">🔔 Novas (${N.novas.length})</button><button data-ab="pend" class="${aba === "pend" ? "on" : ""}">📋 Sem concluir (${N.pend.length})</button></div>
    <div class="nt-lista">${lista.map(itemTarefa).join("") || `<div class="muted small" style="padding:14px">${aba === "novas" ? "Nenhuma tarefa nova. 👍" : "Nenhuma tarefa pendente para você. 🎉"}</div>`}</div>
    <div class="nt-pe">${aba === "novas" && N.novas.length ? `<button class="btn sm sec" id="ntVis">Marcar todas como vistas</button>` : ""}
      <button class="btn sm sec" id="ntTodas">Ver minhas tarefas</button>
      ${"Notification" in window && Notification.permission === "default" ? `<button class="btn sm sec" id="ntPerm">🔔 Avisar também no navegador</button>` : ""}</div></div>`);
  pop.querySelectorAll("[data-ab]").forEach(b => b.onclick = () => { closePop(); abrirSino(anchor, b.dataset.ab); });
  pop.querySelectorAll("[data-nt]").forEach(b => b.onclick = () => { closePop(); const t = lista.find(x => x.id === b.dataset.nt); abrirTarefa(t, () => { carregarNotificacoes(); if (location.hash.includes("tarefas")) route(); }); });
  pop.querySelector("#ntVis")?.addEventListener("click", async () => { closePop(); await marcarVista(N.novas.map(t => t.id)); toast("Tarefas marcadas como vistas"); });
  pop.querySelector("#ntTodas").onclick = () => { closePop(); (pgTarefas.f ||= { origem: "", resp: "" }).resp = S.team.find(n => ehMeu({ responsaveis: [n] })) || S.me.nome; location.hash = "#/tarefas"; if (location.hash === "#/tarefas") route(); };
  pop.querySelector("#ntPerm")?.addEventListener("click", async () => { closePop(); const r = await Notification.requestPermission(); toast(r === "granted" ? "Pronto: o navegador também vai avisar" : "Avisos do navegador não foram permitidos"); });
}
/* aviso na tela (e no navegador, se a aba estiver em segundo plano) para tarefas novas ainda não avisadas nesta sessão */
function avisarNovas(){
  let avisadas; try { avisadas = new Set(JSON.parse(sessionStorage.getItem("fag_avisadas_" + S.me.id) || "[]")); } catch { avisadas = new Set(); }
  const inedit = N.novas.filter(t => !avisadas.has(t.id)); if (!inedit.length) return;
  inedit.forEach(t => avisadas.add(t.id)); try { sessionStorage.setItem("fag_avisadas_" + S.me.id, JSON.stringify([...avisadas])); } catch {}
  const txt = inedit.length === 1 ? `Nova tarefa para você: ${inedit[0].titulo}` : `Você tem ${inedit.length} tarefas novas`;
  document.querySelector(".nt-aviso")?.remove();
  const el = document.createElement("div"); el.className = "nt-aviso"; el.setAttribute("role", "alert");
  el.innerHTML = `<div class="nt-av-h">🔔 ${esc(txt)}</div><div class="nt-av-l">${inedit.slice(0, 3).map(t => `<div>• ${esc(t.titulo)} <span class="muted">— ${esc(t._escola)}${t.criado_por ? ", por " + esc(t.criado_por) : ""}</span></div>`).join("")}${inedit.length > 3 ? `<div class="muted">e mais ${inedit.length - 3}…</div>` : ""}</div>
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" data-av="ver">Ver tarefas</button><button class="btn sm sec" data-av="x">Depois</button></div>`;
  document.body.append(el);
  el.querySelector('[data-av="x"]').onclick = () => el.remove();
  el.querySelector('[data-av="ver"]').onclick = () => { el.remove(); const s = document.querySelector('[data-sino="novas"]'); if (s) abrirSino(s, "novas"); };
  if (document.hidden && "Notification" in window && Notification.permission === "granted"){
    try { const n = new Notification("CRM FAG Escolas", { body: txt, icon: "assets/icon-192.png", tag: "fag-tarefas" }); n.onclick = () => { focus(); n.close(); }; } catch {}
  }
}
function iniciarNotificacoes(){
  if (!(tem("tarefas") || tem("pendencias"))) return;
  carregarNotificacoes();
  clearInterval(N.timer); N.timer = setInterval(carregarNotificacoes, 60000);   // confere a cada minuto
}
document.addEventListener("click", e => { const b = e.target.closest("[data-sino]"); if (b){ e.stopPropagation(); abrirSino(b, b.dataset.sino); } }, true);
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.me) carregarNotificacoes(); });

async function atualizarBadges(){
  if (!tem("pendencias")) return;
  const t = await S.api.select("tarefas", { eq: { origem: "escola", status: "a_fazer" } }).catch(() => []);
  const b = $("#bdg-pendencias"); if (b){ b.textContent = t.length; b.classList.toggle("hidden", !t.length); }
}
function route(){
  const p = (location.hash.match(/^#\/(\w+)/) || [])[1] || "painel";
  const def = PAGES.find(x => x[0] === p);
  S.page = def && pode(def[4]) ? p : "painel";
  $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.p === S.page));
  $("#side").classList.remove("open");
  const c = $("#content"); c.innerHTML = `<div class="muted">Carregando…</div>`;
  ({ painel: pgPainel, escolas: pgEscolas, renovacao: pgRenovacao, mensalidades: pgMensalidades, prestacoes: pgPrestacoes,
     contabil: pgContabil, atas: pgAtas, vacancia: pgVacancia, pendencias: pgPendencias, tarefas: pgTarefas, duvidas: pgDuvidas, diretoria: pgDiretoria, automacoes: pgAutomacoes, avisos: pgAvisos, equipe: pgEquipe, config: pgConfig })[S.page](c)
    .catch(e => { console.error(e); c.innerHTML = `<div class="notice bad">Erro ao carregar: ${esc(e.message)}</div>`; });
}
const header = (titulo, extra = "") => `<div class="pg-h"><button class="btn sec sm mtoggle" data-menu>☰</button><h1>${titulo}</h1><div class="sp"></div>${extra}${sinoHTML()}</div>`;
const anoSel = (id, anos, sel) => `<select class="in" id="${id}" style="width:auto">${[...new Set(anos)].sort().reverse().map(a => `<option ${a == sel ? "selected" : ""}>${a}</option>`).join("")}</select>`;
const thisYear = () => new Date().getFullYear();
async function audit(acao, tabela, registro, detalhe){ try { await S.api.insert("auditoria", { acao, tabela, registro, detalhe, quem: S.me.id }); } catch {} }

async function trocarPin(){
  const m = modal(`<h2>Trocar PIN</h2><div class="grid2"><div class="field"><label class="f">Novo PIN</label><input class="in pin" id="p1" type="password" inputmode="numeric" maxlength="6"></div>
    <div class="field"><label class="f">Repita</label><input class="in pin" id="p2" type="password" inputmode="numeric" maxlength="6"></div></div>
    <div style="display:flex;gap:8px"><button class="btn" id="ok">Salvar</button><button class="btn sec" id="cx">Cancelar</button></div><div class="err" id="er"></div>`);
  m.q("#cx").onclick = m.close;
  m.q("#ok").onclick = async () => { const a = m.q("#p1").value, b = m.q("#p2").value;
    if (!pinOk(a)) return m.q("#er").textContent = "O PIN tem 6 números."; if (a !== b) return m.q("#er").textContent = "Os PINs não conferem.";
    try { await S.api.auth.setPin(a); m.close(); toast("PIN alterado"); } catch (e){ m.q("#er").textContent = e.message; } };
}

/* em atraso = tudo que não está pago (inclui Vacância e Sem verba), só de meses que já passaram (o mês atual nunca conta) */
const emAtraso = (m, mesAtual) => m.status !== "pago" && m.competencia < mesAtual;

/* =============== PAINEL =============== */
async function pgPainel(c){
  const hoje = today(), mesAtual = hoje.slice(0, 7) + "-01", ano = +hoje.slice(0, 4);
  const [mens, prest, tar, contr] = await Promise.all([
    tem("mensalidades") ? S.api.select("mensalidades", { gte: { competencia: `${ano - 1}-01-01` } }) : [],
    tem("prestacoes") ? S.api.select("prestacoes", { eq: { ano } }) : [],
    tem("tarefas") ? S.api.select("tarefas") : [],
    tem("contratos") ? S.api.select("contratos", { eq: { ano: S.cfg.ano } }) : [],
  ]);
  const ativas = S.escolas.filter(e => e.situacao === "ativa");
  const doMes = mens.filter(m => m.competencia === mesAtual);
  const fimMes = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7), 1).toISOString().slice(0, 10);
  const baixas = mens.filter(m => m.status === "pago" && m.data && m.data >= mesAtual && m.data < fimMes);
  const recebido = somaMes(baixas);
  const previsto = somaMes(doMes);
  const atraso = mens.filter(m => emAtraso(m, mesAtual));
  const atrasoTot = somaMes(atraso);
  const porEscola = {}; atraso.forEach(m => { porEscola[m.escola_id] ??= { v: 0, n: 0 }; porEscola[m.escola_id].v += totMes(m); porEscola[m.escola_id].n++; });
  const abertas = tar.filter(t => t.status !== "concluida");
  const vencidas = abertas.filter(t => t.prazo && t.prazo < hoje);
  const novasSol = tar.filter(t => t.origem === "escola" && t.status === "a_fazer");
  const problemas = prest.filter(p => ["Parado","Com erro"].includes(p.status));
  const lim = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
  const proc = ativas.filter(e => e.procuracao_validade && e.procuracao_validade <= lim).sort((a, b) => a.procuracao_validade.localeCompare(b.procuracao_validade));
  const resp = contr.filter(x => x.proposta_status !== "pendente").length, apr = contr.filter(x => x.proposta_status === "aprovada").length;
  const k = (l, v, s, href) => `<div class="kpi ${href ? "click" : ""}" ${href ? `data-href="${esc(href)}"` : ""}><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  c.innerHTML = header(`Olá, ${esc(S.me.nome.split(" ")[0])}!`, `<span class="muted small">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>`) + `
    <div class="kpis">
      ${k("Escolas ativas", ativas.length, `Grupo A ${ativas.filter(e => e.grupo === "A").length} · Grupo B ${ativas.filter(e => e.grupo === "B").length}`, "#/escolas")}
      ${tem("mensalidades") ? k(`Recebido em ${compLabel(mesAtual).split("/")[0].toLowerCase()}`, brl(recebido), `${baixas.length} baixa(s) com data no mês · competência do mês prevista: ${brl(previsto)}`, "#/mensalidades") : ""}
      ${tem("mensalidades") ? k("Em atraso", brl(atrasoTot), `${atraso.length} mensalidade(s) · ${Object.keys(porEscola).length} escola(s)`, "#/mensalidades") : ""}
      ${tem("tarefas") ? k("Tarefas abertas", abertas.length, `${vencidas.length} com prazo vencido · ${novasSol.length} solicitação(ões) nova(s)`, novasSol.length ? "#/pendencias" : "#/tarefas") : ""}
      ${tem("prestacoes") ? k(`PTRF ${ano} com problema`, problemas.filter(p => p.programa === "PTRF").length, "Parado ou com erro", "#/prestacoes") : ""}
      ${tem("prestacoes") ? k(`PDDE ${ano} com problema`, problemas.filter(p => p.programa === "PDDE").length, `Parado ou com erro · Básico ${problemas.filter(p => p.programa === "PDDE" && p.referencia === "Básico").length} · Estrutura ${problemas.filter(p => p.programa === "PDDE" && p.referencia === "Estrutura").length} · Qualidade ${problemas.filter(p => p.programa === "PDDE" && p.referencia === "Qualidade").length}`, "#/prestacoes") : ""}
      ${tem("contratos") ? k(`Renovação ${S.cfg.ano}`, `${resp}/${contr.length}`, `responderam · ${apr} aprovada(s)`, "#/renovacao") : ""}
    </div>
    <div class="cols2">
      ${tem("mensalidades") ? `<div class="card"><h3>Maiores atrasos</h3><ul class="list">${Object.entries(porEscola).sort((a, b) => b[1].v - a[1].v).slice(0, 8)
          .map(([id, x]) => `<li><a href="#" data-esc="${id}">${esc(escNome(id))}</a><span>${x.n}× · <b>${brl(x.v)}</b></span></li>`).join("") || "<li class='muted'>Nenhum atraso 🎉</li>"}</ul></div>` : ""}
      ${tem("tarefas") ? `<div class="card"><h3>Solicitações das escolas</h3><ul class="list">${novasSol.slice(0, 8).map(t => `<li><span><a href="#" data-tar="${t.id}">${esc(t.titulo)}</a><div class="small muted">${esc(escNome(t.escola_id))}</div></span><span class="small muted">${fmtDate(t.criado_em)}</span></li>`).join("") || "<li class='muted'>Nenhuma solicitação nova.</li>"}</ul></div>` : ""}
      ${tem("tarefas") ? `<div class="card"><h3>Prazos vencidos</h3><ul class="list">${vencidas.sort((a, b) => a.prazo.localeCompare(b.prazo)).slice(0, 8).map(t => `<li><span><a href="#" data-tar="${t.id}">${esc(t.titulo)}</a><div class="small muted">${esc(escNome(t.escola_id))} · ${(t.responsaveis || []).join(", ")}</div></span><span class="small" style="color:var(--bad)">${fmtDate(t.prazo)}</span></li>`).join("") || "<li class='muted'>Nada vencido.</li>"}</ul></div>` : ""}
      <div class="card"><h3>Procurações vencendo (90 dias)</h3><ul class="list">${proc.slice(0, 8).map(e => `<li><a href="#" data-esc="${e.id}">${esc(e.nome)}</a><span class="small ${e.procuracao_validade < hoje ? "" : "muted"}" style="${e.procuracao_validade < hoje ? "color:var(--bad)" : ""}">${fmtDate(e.procuracao_validade)}</span></li>`).join("") || "<li class='muted'>Nenhuma nos próximos 90 dias.</li>"}</ul></div>
    </div>`;
  $$("[data-esc]", c).forEach(a => a.onclick = e => { e.preventDefault(); fichaEscola(a.dataset.esc); });
  $$("[data-tar]", c).forEach(a => a.onclick = e => { e.preventDefault(); abrirTarefa(tar.find(t => t.id === a.dataset.tar)); });
}

/* exclusão em lote nos quadros (o banco só deixa o gestor geral excluir) */
const excluirLote = t => isMaster() ? async rs => { const ok = new Set((await S.api.removeMany(t, rs.map(r => r.id))).map(x => x.id)); return rs.filter(r => ok.has(r.id)); } : undefined;

/* =============== ESCOLAS =============== */
async function pgEscolas(c){
  const E = edita("escolas");
  // login do SIG (só gestor geral); a senha só aparece ao clicar e fica registrada
  const acc = tem("acessos") ? Object.fromEntries((await S.api.select("escolas_acessos", { cols: "escola_id,sig_login" }).catch(() => [])).map(a => [a.escola_id, a])) : {};
  c.innerHTML = header("Escolas", E ? `<button class="btn" id="btNova">+ Nova escola</button>` : "") + `<div id="bd"></div>`;
  const travas = await carregarTravas();
  const b = new Board($("#bd"), {
    travas, podeTravar: isMaster(), onTravar: lista => salvarTravasMod("escolas", lista),
    rows: S.escolas, team: S.team, groupBy: e => e.situacao === "ativa" ? "Ativas" : "Ex-clientes", groupColor: k => k === "Ativas" ? "#3560b5" : "#a9a9a9",
    searchText: e => [e.nome, e.cnpj, e.codigo, e.dre, ...(e.aliases || [])].join(" "),
    columns: [
      { key: "nome", label: "Escola", type: "name", width: 280, travavel: true, sub: e => `${esc(e.cnpj || "")}` },
      { key: "codigo", label: "ID", type: "text", width: 70, editable: E },
      { key: "dre", label: "DRE", type: "text", width: 60, editable: E },
      { key: "grupo", label: "Grupo", type: "status", dict: ST.grupo, width: 80, editable: E, battery: true },
      { key: "situacao", label: "Situação", type: "status", dict: { ativa: { label: "Ativa", color: "#63b231" }, "ex-cliente": { label: "Ex-cliente", color: "#a9a9a9" } }, width: 100, editable: E, battery: false },
      { key: "_ant", label: "Mensalidade anterior", type: "custom", travavel: true, trava: "honorario_anterior", width: 120, fget: e => anterior(e) ?? "", render: e => anterior(e) != null ? brl(anterior(e)) : `<span class="muted small">–</span>` },
      { key: "_vig", label: "Mensalidade atual", type: "custom", travavel: true, trava: "honorario", width: 120, fget: e => vigente(e) ?? "", render: e => vigente(e) != null ? brl(vigente(e)) : `<span class="muted small">–</span>` },
      { key: "_vigc", label: "Vigência do contrato", type: "custom", travavel: true, trava: "contrato_inicio", width: 150, fget: e => [e.contrato_inicio, e.contrato_fim].filter(Boolean).join(" a "), render: e => e.contrato_inicio || e.contrato_fim ? `<span class="small">${fmtDate(e.contrato_inicio) || "…"} a ${fmtDate(e.contrato_fim) || "indeterminado"}</span>` : `<span class="muted small">–</span>` },
      { key: "responsaveis", label: "Responsáveis", type: "people", width: 120, editable: E },
      ...(tem("acessos") ? [
        { key: "sig_login", label: "SIG – login", type: "custom", width: 150, travavel: true, fget: e => acc[e.id]?.sig_login || "", render: e => acc[e.id]?.sig_login ? `<span class="mono">${esc(acc[e.id].sig_login)}</span> <button class="btn ghost sm" data-cpl="${e.id}" title="Copiar login">⧉</button>` : `<span class="muted small">–</span>` },
        { key: "sig_senha", label: "SIG – senha", type: "custom", width: 150, travavel: true, render: e => acc[e.id] ? `<span class="mono" data-pw="${e.id}">••••••</span> <button class="btn ghost sm" data-ver="${e.id}" title="Mostrar senha">👁</button>` : `<span class="muted small">–</span>` },
      ] : []),
      { key: "procuracao_validade", label: "Procuração", type: "date", width: 100, editable: E },
      { key: "cartorio", label: "Cartório (RCPJ)", type: "status", dict: ST.cartorio, width: 120, editable: E, clearable: true, battery: false },
      { key: "chave", label: "Chave do portal", type: "custom", width: 150, fget: e => e.chave || "", render: e => e.chave ? `<span class="mono">${fmtKey(e.chave)}</span> <button class="btn ghost sm" data-cp="${e.id}" title="Copiar mensagem com link">⧉</button>` : `<span class="muted small">sem chave</span>` },
    ],
    onOpen: e => fichaEscola(e.id),
    onEdit: async (e, key, v) => { await S.api.update("escolas", { id: e.id }, { [key]: v }); },
    afterRender: el => {
      $$("[data-cp]", el).forEach(btn => btn.onclick = () => copiarLink(S.esc[btn.dataset.cp]));
      $$("[data-cpl]", el).forEach(btn => btn.onclick = async () => { try { await navigator.clipboard.writeText(acc[btn.dataset.cpl].sig_login); toast("Login copiado"); } catch {} });
      $$("[data-ver]", el).forEach(btn => btn.onclick = async () => {
        const span = el.querySelector(`[data-pw="${btn.dataset.ver}"]`);
        if (btn.dataset.on){ span.textContent = "••••••"; btn.textContent = "👁"; delete btn.dataset.on; return; }
        const a = await S.api.rpc("ver_acessos", { p_escola: btn.dataset.ver }) || {};
        span.textContent = a.sig_senha || "(sem senha)"; btn.textContent = "🙈"; btn.dataset.on = 1;
        try { if (a.sig_senha) { await navigator.clipboard.writeText(a.sig_senha); toast("Senha copiada"); } } catch {}
      });
    },
  });
  if ($("#btNova")) $("#btNova").onclick = () => editarEscola(null, () => { b.rows = S.escolas; });
}
/* =============== MENSAGENS PRONTAS PARA WHATSAPP (envio manual) =============== */
const ASS = "\n\n_FAG Serviços Contábeis_";
const acessoTxt = e => e.chave ? `\n\n👉 Acesse o Portal da Escola:\n${linkEscola(e.chave)}\nChave de acesso: *${fmtKey(e.chave)}*` : "";
async function contratoDoAno(escolaId, ano = S.cfg.ano){ return (await S.api.select("contratos", { eq: { escola_id: escolaId, ano } }).catch(() => []))[0] || null; }
function foneWhats(t){ const d = onlyDig(t || ""); if (d.length === 10 || d.length === 11) return d.length === 11 && d[2] === "9" ? "55" + d : ""; if (/^55\d{11}$/.test(d)) return d; return ""; }

// janela com a mensagem: dá para editar, copiar ou abrir direto no WhatsApp
async function mensagemWhats(titulo, texto, escolaId){
  const ct = escolaId ? await contratoDoAno(escolaId) : null;
  const tel = foneWhats(ct?.resp_tel);
  const md = modal(`<h2>💬 ${esc(titulo)}</h2>
    <p class="small muted" style="margin-top:-4px">Confira, ajuste se quiser e envie pelo WhatsApp da equipe.${tel ? ` Celular do responsável (renovação): <b>${esc(ct.resp_tel)}</b>${ct.resp_nome ? " · " + esc(ct.resp_nome) : ""}.` : ""}</p>
    <textarea class="in" id="wmsg" rows="13" style="font-size:14px;line-height:1.45">${esc(texto)}</textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      <button class="btn" id="wcp">📋 Copiar mensagem</button>
      ${tel ? `<button class="btn ok" id="wab">Abrir no WhatsApp do responsável</button>` : ""}
      <button class="btn sec" id="wab2">Abrir no WhatsApp (escolher contato)</button>
      <button class="btn sec" id="wcx">Fechar</button></div>`, { wide: true });
  const txt = () => md.q("#wmsg").value;
  md.q("#wcx").onclick = md.close;
  md.q("#wcp").onclick = async () => { try { await navigator.clipboard.writeText(txt()); toast("Mensagem copiada — é só colar no WhatsApp"); } catch { md.q("#wmsg").select(); document.execCommand("copy"); toast("Mensagem copiada"); } };
  md.q("#wab")?.addEventListener("click", () => window.open(`https://wa.me/${tel}?text=${encodeURIComponent(txt())}`, "_blank", "noopener"));
  md.q("#wab2").onclick = () => window.open(`https://wa.me/?text=${encodeURIComponent(txt())}`, "_blank", "noopener");
}

// renovação disponível (escola ainda não respondeu)
async function msgRenovacao(e){
  const ct = await contratoDoAno(e.id);
  const t = `Olá! Aqui é a FAG Serviços Contábeis. 😊\n\nA *Renovação do Contrato ${S.cfg.ano}* da *${e.nome}* já está disponível no Portal da Escola.\n\n${ct?.honorario ? `Mensalidade ${S.cfg.ano}: *${brl(ct.honorario)}* (antes da personalização).\n\n` : ""}É só acessar, conferir o valor, escolher os serviços do *Pacote Plus* (opcional), preencher os dados do responsável pela APM e enviar a proposta.${acessoTxt(e)}\n\nQualquer dúvida, estamos à disposição!${ASS}`;
  return mensagemWhats("Renovação disponível", t, e.id);
}
// contrato disponível para assinatura da APM
async function msgContrato(e, ct){
  ct ||= await contratoDoAno(e.id);
  const base = +ct?.honorario || 0, pac = +(ct?.pacotes ?? ct?.valores?.adicional ?? 0) || 0, tot = r2(base + pac);
  const valor = ct ? `\n\nMensalidade ${ct.ano}: *${brl(tot)}*${pac ? ` (base ${brl(base)} + Pacote Plus ${brl(pac)})` : ""}.` : "";
  const t = `Olá! Aqui é a FAG Serviços Contábeis. 😊\n\nO *Contrato ${ct?.ano || S.cfg.ano}* da *APM ${e.nome}* está disponível para assinatura.${valor}\n\nNo portal, abra a aba *Contrato ${ct?.ano || S.cfg.ano}*, baixe o contrato, assine e devolva por lá mesmo (botão *Enviar contrato assinado*) — ou, se preferir, por e-mail ou WhatsApp.${acessoTxt(e)}\n\nObrigado pela parceria!${ASS}`;
  return mensagemWhats("Contrato disponível", t, e.id);
}
// pendência lançada pela FAG
function msgPendencia(e, t){
  const anx = (t.arquivos || []).length;
  const txt = `Olá! Aqui é a FAG Serviços Contábeis. 😊\n\nLançamos uma pendência para a *${e.nome}* no Portal da Escola:\n\n📌 *${t.titulo}*${t.descricao ? `\n${t.descricao}` : ""}${t.prazo ? `\n⏰ Prazo: *${fmtDate(t.prazo)}*` : ""}${anx ? `\n📎 ${anx === 1 ? "Tem 1 arquivo anexado" : `Tem ${anx} arquivos anexados`} para baixar.` : ""}\n\nPelo portal você pode responder e enviar os arquivos (fotos, PDF etc.).${acessoTxt(e)}${ASS}`;
  return mensagemWhats("Aviso de pendência", txt, e.id);
}
// mensalidades em atraso (sem link)
async function msgCobranca(e){
  const hojeComp = today().slice(0, 7) + "-01";
  const ms = (await S.api.select("mensalidades", { eq: { escola_id: e.id }, order: ["competencia"] })).filter(m => emAtraso(m, hojeComp));
  if (!ms.length) return toast("Esta escola não tem mensalidade em atraso.");
  const tot = somaMes(ms);
  const t = `Olá! Aqui é a FAG Serviços Contábeis.\n\n${ms.length === 1 ? "Consta em aberto a mensalidade" : "Constam em aberto as mensalidades"} da *${e.nome}*:\n\n${ms.map(m => `• ${compLabel(m.competencia)} — ${brl(totMes(m))}${detalheMes(m)}`).join("\n")}\n\n*Total: ${brl(tot)}*\n\nSe já foi pago, por favor nos envie o comprovante para darmos baixa. Se precisar do boleto ou de outra forma de pagamento, é só avisar.\n\nObrigado!${ASS}`;
  return mensagemWhats("Aviso de mensalidade em atraso", t, e.id);
}

async function copiarLink(e){
  const txt = `Olá! Este é o acesso da ${e.nome} ao portal da FAG Escolas (renovação de contrato, mensalidades, pendências e solicitações):\n${linkEscola(e.chave)}\nChave de acesso: ${fmtKey(e.chave)}`;
  try { await navigator.clipboard.writeText(txt); toast("Mensagem com link copiada"); } catch { prompt("Copie:", txt); }
}
function editarEscola(e, done){
  const n = !e; e = e || { situacao: "ativa", grupo: "A", responsaveis: [] };
  const tv = k => !n && travado(k);
  const val = k => k === "honorario" && !n ? (vigente(e) ?? "") : (e[k] ?? "");
  const f = (k, l, t = "text") => `<div class="field"><label class="f">${l}${tv(k) ? LBL_TRAVA : ""}</label><input class="in" data-k="${k}" type="${t}" value="${esc(val(k))}" ${t === "number" ? 'step="0.01"' : ""} ${tv(k) ? 'disabled title="Coluna travada pelo gestor"' : ""}></div>`;
  const m = modal(`<h2>${n ? "Nova escola" : "Editar dados"}</h2>
    ${f("nome", "Nome")}<div class="grid3">${f("cnpj", "CNPJ")}${f("codigo", "ID interno")}${f("dre", "DRE")}</div>
    <div class="grid3">${f("ccm", "CCM")}${f("telefone", "Telefone")}${f("procuracao_validade", "Validade da procuração", "date")}</div>
    ${f("email", "E-mail", "email")}
    <div class="grid3"><div class="field"><label class="f">Grupo${tv("grupo") ? LBL_TRAVA : ""}</label><select class="in" data-k="grupo" ${tv("grupo") ? "disabled" : ""}><option ${e.grupo === "A" ? "selected" : ""}>A</option><option ${e.grupo === "B" ? "selected" : ""}>B</option></select></div>
      <div class="field"><label class="f">Situação${tv("situacao") ? LBL_TRAVA : ""}</label><select class="in" data-k="situacao" ${tv("situacao") ? "disabled" : ""}><option value="ativa">Ativa</option><option value="ex-cliente" ${e.situacao === "ex-cliente" ? "selected" : ""}>Ex-cliente</option></select></div></div>
    <div class="grid2">${f("honorario_anterior", "Mensalidade anterior (R$)", "number")}${f("honorario", "Mensalidade atual (R$)", "number")}</div>
    <div class="grid2">${f("contrato_inicio", "Início da vigência do contrato", "date")}${f("contrato_fim", "Fim da vigência (deixe vazio se indeterminado)", "date")}</div>
    <p class="small muted" style="margin:-4px 0 10px">A mensalidade atual e a vigência alimentam o módulo Mensalidades: os meses dentro da vigência são criados com este valor. Na virada do ano a atual passa a ser a anterior e a nova vem da Renovação.</p>
    <div class="field"><label class="f">Responsáveis FAG${tv("responsaveis") ? LBL_TRAVA : ""}</label><div style="display:flex;flex-wrap:wrap;gap:6px 14px">${S.team.map(p => `<label class="small" style="display:flex;gap:4px;align-items:center"><input type="checkbox" data-resp="${esc(p)}" ${(e.responsaveis || []).includes(p) ? "checked" : ""} ${tv("responsaveis") ? "disabled" : ""}>${esc(p)}</label>`).join("")}</div></div>
    ${f("nome_estatuto", "Nome conforme o Estatuto (para cartório)")}
    <div class="field"><label class="f">Cartório de registro da APM (Oficial de Registro Civil de Pessoa Jurídica da Capital)${tv("cartorio") ? LBL_TRAVA : ""}</label><select class="in" data-k="cartorio" ${tv("cartorio") ? "disabled" : ""}><option value="">— não informado —</option>${Object.entries(ST.cartorio).map(([k, d]) => `<option value="${k}" ${e.cartorio === k ? "selected" : ""}>${d.label}${k === "8º" ? " (modelos próprios)" : ""}</option>`).join("")}</select></div>
    <div class="field"><label class="f">Outros nomes (como aparece no monday, separados por ;)</label><input class="in" data-k="aliases" value="${esc((e.aliases || []).join("; "))}"></div>
    <div class="field"><label class="f">Observações</label><textarea class="in" data-k="obs" rows="2">${esc(e.obs || "")}</textarea></div>
    <div style="display:flex;gap:8px"><button class="btn" id="ok">Salvar</button><button class="btn sec" id="cx">Cancelar</button></div><div class="err" id="er"></div>`, { wide: true });
  m.q("#cx").onclick = m.close;
  m.q("#ok").onclick = async () => {
    const d = {}; m.querySelectorAll("[data-k]").forEach(i => { if (i.disabled) return; let v = i.value.trim(); d[i.dataset.k] = v === "" ? null : v; });
    if (!n && travado("nome")) d.nome = e.nome;
    d.aliases = (d.aliases || "").split(";").map(s => s.trim()).filter(Boolean);
    if (!(n ? false : tv("responsaveis"))) d.responsaveis = [...m.querySelectorAll("[data-resp]:checked")].map(i => i.dataset.resp);
    for (const k of ["honorario", "honorario_anterior"]) if (d[k] != null) d[k] = arred(+String(d[k]).replace(",", "."));
    if ("honorario" in d && (n || +d.honorario !== +e.honorario)) d.honorario_ano = thisYear();
    if (d.contrato_inicio && d.contrato_fim && d.contrato_fim < d.contrato_inicio) return m.q("#er").textContent = "O fim da vigência é antes do início.";
    const antes = n ? null : { ...e };
    if (!d.nome) return m.q("#er").textContent = "Informe o nome.";
    if (d.cnpj && onlyDig(d.cnpj).length !== 14) return m.q("#er").textContent = "CNPJ inválido.";
    try {
      let alvo;
      if (n){ d.chave = newKey(); const [x] = await S.api.insert("escolas", d); S.escolas.push(x); alvo = x; }
      else { const [x] = await S.api.update("escolas", { id: e.id }, d); Object.assign(e, x); alvo = e; }
      setEscolas(S.escolas.sort((a, b) => a.nome.localeCompare(b.nome))); m.close(); toast("Salvo");
      if (tem("mensalidades") && edita("mensalidades")) await sincronizarMensalidades(alvo, antes).catch(err => toast("Mensalidades: " + err.message));
      done?.();
    } catch (err){ m.q("#er").textContent = err.message; }
  };
}

/* cadastro → módulo Mensalidades: cria os meses da vigência, atualiza o valor das que estão em aberto e tira as que ficaram fora da vigência */
async function sincronizarMensalidades(e, antes){
  const hoje = mes1(today()), ano = thisYear(), ms = await S.api.select("mensalidades", { eq: { escola_id: e.id } });
  const tem = new Set(ms.map(m => m.competencia)), valor = vigente(e) ?? (e.honorario != null ? +e.honorario : null);
  const mudouVig = !antes || antes.contrato_inicio !== e.contrato_inicio || antes.contrato_fim !== e.contrato_fim || antes.situacao !== e.situacao;
  // 1) meses que faltam dentro da vigência (do início — ou deste ano — até o fim da vigência ou dezembro)
  const criar = [];
  if (e.situacao === "ativa" && valor != null && mudouVig && (e.contrato_inicio || !antes)){
    const ini = mes1(e.contrato_inicio) || hoje, anoFim = Math.max(ano, +ini.slice(0, 4));
    let dt = ini < `${ano}-01-01` ? `${ano}-01-01` : ini; const teto = e.contrato_fim ? `${anoFim + 1}-12-01` : `${anoFim}-12-01`, lim = e.contrato_fim && mes1(e.contrato_fim) < teto ? mes1(e.contrato_fim) : teto;
    for (; dt <= lim; dt = proxMes(dt)) if (!tem.has(dt)) criar.push(dt);
  }
  // 2) valor da mensalidade atual mudou: atualizar as que estão a receber, deste mês em diante, que estavam com o valor antigo
  const mudarValor = antes && antes.honorario != null && valor != null && +antes.honorario !== +e.honorario
    ? ms.filter(m => m.competencia >= hoje && m.status === "a_receber" && +m.valor === +antes.honorario && naVigencia(e, m.competencia)) : [];
  // 3) a receber fora da vigência (ou ex-cliente: deste mês em diante)
  const tirar = mudouVig && antes ? ms.filter(m => m.status === "a_receber" && (e.situacao !== "ativa" ? m.competencia >= hoje : !naVigencia(e, m.competencia))) : [];
  if (!criar.length && !mudarValor.length && !tirar.length) return;
  const lista = l => l.slice(0, 14).map(compLabel).join(", ") + (l.length > 14 ? "…" : "");
  const md = modal(`<h2>Atualizar Mensalidades – ${esc(e.nome)}</h2><p class="small muted">O cadastro mudou. Confirme o que levar para o módulo Mensalidades:</p>
    ${criar.length ? `<label class="small" style="display:flex;gap:8px;margin:8px 0"><input type="checkbox" id="sC" checked><span><b>Criar ${criar.length} mês(es)</b> com ${brl(valor)}: ${lista(criar)}</span></label>` : ""}
    ${mudarValor.length ? `<label class="small" style="display:flex;gap:8px;margin:8px 0"><input type="checkbox" id="sV" checked><span><b>Mudar o valor de ${mudarValor.length} mensalidade(s) a receber</b> de ${brl(antes.honorario)} para ${brl(valor)}: ${lista(mudarValor.map(m => m.competencia))}</span></label>` : ""}
    ${tirar.length ? `<label class="small" style="display:flex;gap:8px;margin:8px 0"><input type="checkbox" id="sT"><span><b>Excluir ${tirar.length} mensalidade(s) a receber</b> fora da vigência${e.situacao !== "ativa" ? " (escola virou ex-cliente)" : ""}: ${lista(tirar.map(m => m.competencia))}</span></label>` : ""}
    <p class="small muted">Mensalidades pagas, cobradas ou em atraso nunca são alteradas aqui.</p>
    <div style="display:flex;gap:8px"><button class="btn" id="ok">Aplicar</button><button class="btn sec" id="cx">Agora não</button></div>`);
  await new Promise(res => {
    md.q("#cx").onclick = () => { md.close(); res(); };
    md.q("#ok").onclick = async () => { md.q("#ok").disabled = true;
      try {
        let n = 0;
        if (md.q("#sC")?.checked){ await S.api.upsert("mensalidades", criar.map(c => ({ escola_id: e.id, competencia: c, valor, status: "a_receber", responsaveis: e.responsaveis || [] })), "escola_id,competencia", { ignoreDuplicates: true }); n += criar.length; }
        if (md.q("#sV")?.checked) for (const m of mudarValor){ await S.api.update("mensalidades", { id: m.id }, { valor }); n++; }
        if (md.q("#sT")?.checked){ await S.api.removeMany("mensalidades", tirar.map(m => m.id)); n += tirar.length; }
        audit("cadastro_mensalidades", "escolas", e.id, { criadas: md.q("#sC")?.checked ? criar.length : 0, valor: md.q("#sV")?.checked ? mudarValor.length : 0, excluidas: md.q("#sT")?.checked ? tirar.length : 0 });
        toast(`Mensalidades atualizadas (${n})`); md.close(); res();
      } catch (err){ toast("Erro: " + err.message); md.q("#ok").disabled = false; }
    };
  });
}

/* =============== FICHA 360° DA ESCOLA =============== */
async function fichaEscola(id, tab = "resumo"){
  const e = S.esc[id]; if (!e) return;
  document.querySelector(".drawer-bg")?.remove(); document.querySelector(".drawer")?.remove();
  const bg = document.createElement("div"); bg.className = "drawer-bg"; const d = document.createElement("div"); d.className = "drawer";
  document.body.append(bg, d); const close = () => { bg.remove(); d.remove(); }; bg.onclick = close;
  const tabs = [["resumo","Resumo"],["dados","Dados e acessos"],tem("contratos") && ["contratos","Contratos"],tem("mensalidades") && ["mensalidades","Mensalidades"],
    tem("prestacoes") && ["prestacoes","Prestações"],(tem("contabil") || tem("atas")) && ["contabil","Contábil e ATA"],tem("tarefas") && ["tarefas","Tarefas"],(tem("escolas") || tem("contabil") || tem("atas")) && ["arquivos","Arquivos"]].filter(Boolean);
  d.innerHTML = `<div class="drawer-h"><div style="display:flex;gap:10px;align-items:flex-start"><div style="flex:1"><h2 style="margin:0">${esc(e.nome)}</h2>
      <div class="small muted">CNPJ ${esc(e.cnpj || "–")} · ID ${esc(e.codigo || "–")} · DRE ${esc(e.dre || "–")} · ${chip(ST.grupo, e.grupo, { cls: "mini" })} ${e.situacao !== "ativa" ? '<span class="tag">Ex-cliente</span>' : ""}</div></div>
      <button class="btn sec sm" id="fx">✕</button></div>
      <div class="tabs" style="margin-top:12px">${tabs.map(([k, l]) => `<button class="tab ${k === tab ? "on" : ""}" data-t="${k}">${l}</button>`).join("")}</div></div><div class="drawer-b" id="fb"></div>`;
  d.querySelector("#fx").onclick = close;
  $$(".tab", d).forEach(t => t.onclick = () => { $$(".tab", d).forEach(x => x.classList.toggle("on", x === t)); show(t.dataset.t); });
  const fb = d.querySelector("#fb");
  async function show(t){
    fb.innerHTML = `<div class="muted">Carregando…</div>`;
    try { await ({ resumo: fResumo, dados: fDados, contratos: fContratos, mensalidades: fMens, prestacoes: fPrest, contabil: fContabil, tarefas: fTarefas, arquivos: fArquivos })[t](fb, e, () => show(t)); }
    catch (err){ fb.innerHTML = `<div class="notice bad">${esc(err.message)}</div>`; }
  }
  show(tab);
}
async function fResumo(fb, e, again){
  const ano = thisYear(); const hoje = today(); const mesAtual = hoje.slice(0, 7) + "-01";
  const [mens, tar, prest] = await Promise.all([tem("mensalidades") ? S.api.select("mensalidades", { eq: { escola_id: e.id } }) : [], tem("tarefas") ? S.api.select("tarefas", { eq: { escola_id: e.id } }) : [], tem("prestacoes") ? S.api.select("prestacoes", { eq: { escola_id: e.id, ano } }) : []]);
  const atr = mens.filter(m => emAtraso(m, mesAtual));
  fb.innerHTML = `
    <div class="card"><h3>Portal da escola</h3>
      ${e.chave ? `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="mono" style="font-size:22px;letter-spacing:3px">${fmtKey(e.chave)}</span>
        <button class="btn sm" id="cpL">Copiar mensagem com link</button><a class="btn sm sec" href="${linkEscola(e.chave)}" target="_blank" rel="noopener">Abrir portal</a>
        ${edita("escolas") ? `<button class="btn sm sec" id="novaK">Gerar nova chave</button>` : ""}</div>
        <div class="small muted" style="margin-top:6px">${esc(linkEscola(e.chave))}</div>`
      : `<p class="muted">Esta escola ainda não tem chave.</p>${edita("escolas") ? `<button class="btn" id="novaK">Gerar chave e link</button>` : ""}`}
    </div>
    <div class="kpis">
      <div class="kpi"><div class="l">Mensalidade atual</div><div class="v">${brl(vigente(e))}</div><div class="s">${anterior(e) != null ? `anterior: ${brl(anterior(e))} · ` : ""}Grupo ${e.grupo || "–"}</div></div>
      ${tem("mensalidades") ? `<div class="kpi"><div class="l">Em atraso</div><div class="v" style="${atr.length ? "color:var(--bad)" : ""}">${brl(somaMes(atr))}</div><div class="s">${atr.map(m => compLabel(m.competencia)).join(", ") || "Em dia"}</div></div>` : ""}
      ${tem("tarefas") ? `<div class="kpi"><div class="l">Tarefas abertas</div><div class="v">${tar.filter(t => t.status !== "concluida").length}</div><div class="s">${tar.filter(t => t.origem === "escola" && t.status !== "concluida").length} solicitação(ões) da escola</div></div>` : ""}
      ${tem("prestacoes") ? `<div class="kpi"><div class="l">Prestações ${ano}</div><div class="v">${prest.filter(p => p.status === "Entregue").length}/${prest.filter(p => p.status !== "Não tem").length}</div><div class="s">entregues</div></div>` : ""}
    </div>
    <div class="card"><h3>Contato</h3><div class="small">${esc(e.email || "–")} · ${esc(e.telefone || "–")}<br>Procuração válida até ${fmtDate(e.procuracao_validade) || "–"} · Responsáveis FAG: ${esc((e.responsaveis || []).join(", ") || "–")}</div>${e.obs ? `<div class="notice info small">${esc(e.obs)}</div>` : ""}</div>`;
  fb.querySelector("#cpL")?.addEventListener("click", () => copiarLink(e));
  fb.querySelector("#novaK")?.addEventListener("click", async () => {
    if (e.chave && !confirm("Gerar uma nova chave? O link antigo para de funcionar.")) return;
    const k = newKey(); await S.api.update("escolas", { id: e.id }, { chave: k }); e.chave = k; audit("nova_chave", "escolas", e.id); toast("Nova chave gerada"); again();
  });
}
async function fDados(fb, e, again){
  fb.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between"><h3>Cadastro</h3>${edita("escolas") ? `<button class="btn sm" id="ed">Editar</button>` : ""}</div>
    <table class="summary" style="width:100%">${[["Nome", e.nome], ["CNPJ", e.cnpj], ["CCM", e.ccm], ["ID interno", e.codigo], ["DRE", e.dre], ["E-mail", e.email], ["Telefone", e.telefone],
      ["Procuração até", fmtDate(e.procuracao_validade)], ["Cartório (RCPJ)", ST.cartorio[e.cartorio]?.label], ["Grupo", e.grupo], ["Mensalidade anterior", anterior(e) != null ? brl(anterior(e)) : ""], ["Mensalidade atual", brl(vigente(e))],
      ["Vigência do contrato", e.contrato_inicio || e.contrato_fim ? `${fmtDate(e.contrato_inicio) || "…"} a ${fmtDate(e.contrato_fim) || "indeterminado"}` : ""], ["Situação", e.situacao === "ativa" ? "Ativa" : "Ex-cliente"],
      ["Responsáveis FAG", (e.responsaveis || []).join(", ")], ["Nome conforme Estatuto", e.nome_estatuto], ["Outros nomes", (e.aliases || []).join("; ")]]
      .map(([l, v]) => `<tr><td class="muted" style="width:180px;padding:5px 0">${l}</td><td>${esc(v || "–")}</td></tr>`).join("")}</table></div>
    ${tem("acessos") ? `<div class="card"><h3>Acessos (SIG / Senha Web)</h3><p class="small muted">${edita("acessos") ? "Você pode ver e alterar." : "Você pode ver."} Cada consulta fica registrada.</p>
      <div id="acc"><button class="btn sm sec" id="verAcc">Mostrar acessos</button></div></div>` : ""}`;
  fb.querySelector("#ed")?.addEventListener("click", async () => { await carregarTravas(); editarEscola(e, again); });
  fb.querySelector("#verAcc")?.addEventListener("click", async () => {
    const a = await S.api.rpc("ver_acessos", { p_escola: e.id }) || {};
    const box = fb.querySelector("#acc"); const ro = edita("acessos") ? "" : "readonly";
    await carregarTravas(); const r1 = travado("sig_login") ? "readonly" : ro, r2_ = travado("sig_senha") ? "readonly" : ro;
    box.innerHTML = `<div class="grid3"><div class="field"><label class="f">SIG – login${travado("sig_login") ? LBL_TRAVA : ""}</label><input class="in" id="a1" ${r1} value="${esc(a.sig_login || "")}"></div>
      <div class="field"><label class="f">SIG – senha${travado("sig_senha") ? LBL_TRAVA : ""}</label><input class="in" id="a2" ${r2_} value="${esc(a.sig_senha || "")}"></div>
      <div class="field"><label class="f">Senha Web</label><input class="in" id="a3" ${ro} value="${esc(a.senha_web || "")}"></div></div>
      ${edita("acessos") ? `<button class="btn sm" id="svA">Salvar acessos</button>` : ""}`;
    box.querySelector("#svA")?.addEventListener("click", async () => {
      try { await S.api.rpc("salvar_acessos", { p: { escola_id: e.id, sig_login: box.querySelector("#a1").value.trim(), sig_senha: box.querySelector("#a2").value, senha_web: box.querySelector("#a3").value } });
        toast("Acessos salvos (criptografados)"); } catch (err){ toast("Erro: " + err.message); } });
  });
}
async function fContratos(fb, e, again){
  const E = edita("contratos");
  const cs = await S.api.select("contratos", { eq: { escola_id: e.id }, order: ["ano", "desc"] });
  const priv = isMaster() ? Object.fromEntries((await S.api.select("contratos_privado", { in: { contrato_id: cs.map(x => x.id) } })).map(p => [p.contrato_id, p])) : {};
  fb.innerHTML = (E && cs.length ? `<p class="small muted" style="margin-top:0">Toque no status do contrato para alterar.</p>` : "") +
    (cs.map(x => `<div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h3>Contrato ${x.ano}</h3><div><span data-cst="${x.id}">${chip(ST.contrato, x.status, { cls: E ? "click" : "" })}</span> ${x.ano === S.cfg.ano ? chip(ST.proposta, x.proposta_status) : ""}</div></div>
    <div class="small">Mensalidade base: <b>${brl(x.honorario)}</b>${x.pacotes ? ` · Pacote: <b>${brl(x.pacotes)}</b> · Total: <b>${brl(r2(+x.honorario + +x.pacotes))}</b>` : ""}
    ${priv[x.id]?.honorario_ant ? ` · <span class="muted">Ano anterior: ${brl(priv[x.id].honorario_ant)}</span>` : ""}</div>
    ${x.resp_nome ? `<div class="small muted">Responsável: ${esc(x.resp_nome)} · CPF ${esc(x.resp_cpf || "")} · ${esc(x.resp_email || "")} · ${esc(x.resp_tel || "")}</div>` : ""}
    ${E && (x.ano >= S.cfg.ano - 1 || (x.arquivos || []).some(a => a.path)) ? `<div style="margin-top:8px"><label class="btn sec sm" style="cursor:pointer">⬆ Enviar contrato assinado (PDF)<input type="file" accept="application/pdf,.pdf" data-assin="${x.id}" hidden></label> <span class="small muted">substitui o PDF anterior</span>${x.proposta_status === "aprovada" ? ` <button class="btn sec sm" data-wct="${x.id}">💬 Mensagem: contrato disponível</button>` : ""}</div>` : ""}
    ${(x.arquivos || []).length ? `<div class="small" style="margin-top:6px">${x.arquivos.map(a => a.path ? `<a href="#" data-cpath="${esc(a.path)}">📎 ${esc(a.nome)}</a>` : `<a href="${esc(a.url || "#")}" target="_blank" rel="noopener">📎 ${esc(a.nome)}</a>`).join(" · ")}</div>` : ""}</div>`).join("") || `<div class="card muted">Nenhum contrato.</div>`);
  $$("[data-cpath]", fb).forEach(a => a.onclick = async ev => { ev.preventDefault(); window.open(await S.api.files.url(a.dataset.cpath), "_blank"); });
  $$("[data-wct]", fb).forEach(b => b.onclick = () => msgContrato(e, cs.find(x => x.id === b.dataset.wct)));
  $$("[data-assin]", fb).forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; inp.value = ""; if (!f) return;
    const c = cs.find(x => x.id === inp.dataset.assin);
    try { toast("Enviando…"); const m = await enviarContratoAssinado(c, f, e); toast(m.status ? "Contrato assinado salvo · status: Assinado FAG" : "Contrato assinado salvo"); again();
      if (c.proposta_status === "aprovada") msgContrato(e, { ...c, ...m }); }
    catch (er){ toast("Não foi possível: " + er.message); }
  });
  if (E) $$("[data-cst]", fb).forEach(el => el.onclick = () => escolherStatus(el, ST.contrato, async v => {
    await S.api.update("contratos", { id: el.dataset.cst }, { status: v }); audit("status_contrato", "contratos", el.dataset.cst, { status: v }); toast("Contrato atualizado"); again(); }));
}

/* escolha rápida de status (mesmo visual dos quadros) */
function escolherStatus(anchor, dict, onPick, { limpar = false } = {}){
  const p = popover(anchor, `<div class="pop-st">${Object.entries(dict).map(([k, d]) => `<button data-v="${esc(k)}" style="background:${d.color}">${esc(d.label)}</button>`).join("")}
    ${limpar ? `<button data-v="" style="background:#eee;color:#555">Limpar</button>` : ""}</div>`);
  p.querySelectorAll("button").forEach(b => b.onclick = async () => { closePop(); try { await onPick(b.dataset.v || null); } catch (err){ toast("Erro: " + err.message); } });
}

async function fMens(fb, e, again){
  const E = edita("mensalidades");
  const ms = await S.api.select("mensalidades", { eq: { escola_id: e.id }, order: ["competencia"] });
  const anos = [...new Set([...ms.map(m => m.competencia.slice(0, 4)), ...(E ? [String(thisYear())] : [])])].sort().reverse();
  const hojeComp = today().slice(0, 7) + "-01";
  const atrasadas = ms.filter(m => emAtraso(m, hojeComp));
  fb.innerHTML = (atrasadas.length ? `<div class="notice warn small" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>${atrasadas.length} mensalidade(s) em atraso · <b>${brl(somaMes(atrasadas))}</b></span><button class="btn sm" id="waCob">💬 Mensagem de cobrança</button></div>` : "") +
    (E ? `<p class="small muted" style="margin-top:0">Toque no mês para <b>dar baixa</b> ou alterar. Mês sem lançamento: toque em <b>+</b> para criar.</p>` : "") +
    (anos.map(a => { const doAno = ms.filter(m => m.competencia.startsWith(a));
      const pago = somaMes(doAno.filter(m => m.status === "pago"));
      const aberto = somaMes(doAno.filter(m => emAtraso(m, hojeComp)));
      return `<div class="card"><h3>${a}</h3><div class="mgrid">${MESES.map((mm, i) => { const comp = `${a}-${String(i + 1).padStart(2, "0")}-01`; const m = doAno.find(x => x.competencia === comp);
        if (m) return `<div class="mcel ${E ? "ed" : ""}" ${E ? `data-m="${m.id}" role="button" tabindex="0"` : ""}><div class="muted">${mm}</div>${chip(ST.mensalidade, m.status, { cls: "mini" })}<div>${m.valor != null ? totMes(m).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : ""}</div>${+m.cartorio || +m.extras ? `<div class="muted" style="font-size:10px" title="${esc(detalheMes(m).trim())}">+ ${+m.cartorio ? "cart." : ""}${+m.cartorio && +m.extras ? "/" : ""}${+m.extras ? "extra" : ""}</div>` : ""}${m.status === "pago" && m.data ? `<div class="muted" style="font-size:10.5px">${fmtDate(m.data).slice(0, 5)}${m.forma ? " · " + esc(m.forma) : ""}</div>` : ""}</div>`;
        return `<div class="mcel"><div class="muted">${mm}</div>${E ? `<button class="btn sm ghost" data-novo="${comp}" title="Lançar ${mm}/${a}">+</button>` : "–"}</div>`; }).join("")}</div>
        <div class="small muted" style="margin-top:8px">Pago no ano: <b>${brl(pago)}</b>${aberto ? ` · Em atraso: <b style="color:var(--bad)">${brl(aberto)}</b>` : ""}</div></div>`; }).join("") || `<div class="card muted">Sem mensalidades lançadas.</div>`);
  await carregarTravasMod("mensalidades");
  fb.querySelector("#waCob")?.addEventListener("click", () => msgCobranca(e));
  $$("[data-m]", fb).forEach(el => { const abrir = () => editarMensalidade(ms.find(m => m.id === el.dataset.m), e, again); el.onclick = abrir; el.onkeydown = ev => { if (ev.key === "Enter") abrir(); }; });
  $$("[data-novo]", fb).forEach(el => el.onclick = () => editarMensalidade({ escola_id: e.id, competencia: el.dataset.novo, valor: vigente(e), status: "a_receber" }, e, again));
}

function editarMensalidade(m, e, done){
  const novo = !m.id;
  const tv = k => !novo && travadoMod("mensalidades", k), dis = k => tv(k) ? "disabled title=\"Coluna travada pelo gestor\"" : "", lb = k => tv(k) ? LBL_TRAVA : "";
  const opt = (dict, v, vazio) => (vazio ? `<option value="">—</option>` : "") + Object.entries(dict).map(([k, d]) => `<option value="${esc(k)}" ${k === v ? "selected" : ""}>${esc(d.label)}</option>`).join("");
  const md = modal(`<h2>${novo ? "Lançar" : "Mensalidade"} ${compLabel(m.competencia)}</h2><div class="small muted" style="margin:-4px 0 12px">${esc(e.nome)}</div>
    ${!novo && m.status !== "pago" && !tv("status") ? `<button class="btn" id="bxHoje" style="width:100%;margin-bottom:14px;background:#00c875">✓ Dar baixa hoje (${fmtDate(today())})</button>` : ""}
    <div class="grid2"><div class="field"><label class="f">Status${lb("status")}</label><select class="in" id="mSt" data-k="status" ${dis("status")}>${opt(ST.mensalidade, m.status)}</select></div>
      <div class="field"><label class="f">Valor (R$)${lb("valor")}</label><input class="in" id="mVl" data-k="valor" ${dis("valor")} type="number" step="0.01" inputmode="decimal" value="${m.valor ?? ""}"></div>
      <div class="field"><label class="f">Data da baixa${lb("data")}</label><input class="in" id="mDt" data-k="data" ${dis("data")} type="date" value="${m.data || ""}"></div>
      <div class="field"><label class="f">Forma de pagamento${lb("forma")}</label><select class="in" id="mFm" data-k="forma" ${dis("forma")}>${opt(DICT_FORMA, m.forma, true)}</select></div>
      <div class="field"><label class="f">Cartório (R$)${lb("cartorio")}</label><input class="in" id="mCt" data-k="cartorio" ${dis("cartorio")} type="number" step="0.01" inputmode="decimal" value="${m.cartorio ?? ""}"></div>
      <div class="field"><label class="f">Outros extras no mês (R$)${lb("extras")}</label><input class="in" id="mEx" data-k="extras" ${dis("extras")} type="number" step="0.01" inputmode="decimal" value="${m.extras ?? ""}"></div>
      <div class="field"><label class="f">Qual serviço extra?${lb("extras_desc")}</label><input class="in" id="mExD" data-k="extras_desc" ${dis("extras_desc")} maxlength="80" placeholder="Ex.: 2ª via de documento, taxa…" value="${esc(m.extras_desc || "")}"></div>
      <div class="field"><label class="f">Pacotes no mês</label><div style="display:flex;gap:14px;padding-top:8px">${[["ata","ATA"],["esc","Escan."],["guia","Guias"]].map(([k, l]) => `<label class="small"><input type="checkbox" id="mP_${k}" data-k="${k}" ${m[k] ? "checked" : ""} ${dis(k)}> ${l}${lb(k)}</label>`).join("")}</div></div></div>
    <div class="notice small" id="mTot" style="background:#eef3fc;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"></div>
    <div class="field"><label class="f">Observação${lb("obs")}</label><input class="in" id="mOb" data-k="obs" ${dis("obs")} value="${esc(m.obs || "")}"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="ok">Salvar</button><button class="btn sec" id="cx">Cancelar</button></div><div class="err" id="er"></div>`);
  md.q("#cx").onclick = md.close;
  md.q("#mSt").onchange = () => { if (md.q("#mSt").value === "pago" && !md.q("#mDt").value && !tv("data")) md.q("#mDt").value = today(); };
  const num = s => s === "" ? null : +s;
  const salvar = async () => {
    const p = { status: md.q("#mSt").value, valor: num(md.q("#mVl").value), data: md.q("#mDt").value || null, forma: md.q("#mFm").value || null,
      cartorio: num(md.q("#mCt").value), extras: num(md.q("#mEx").value), extras_desc: md.q("#mExD").value.trim() || null, obs: md.q("#mOb").value.trim() || null, ata: md.q("#mP_ata").checked, esc: md.q("#mP_esc").checked, guia: md.q("#mP_guia").checked };
    if (p.status === "pago" && !p.data && !tv("data")) p.data = today();
    if (!novo) Object.keys(p).forEach(k => { if (tv(k)) delete p[k]; });   // colunas travadas não são alteradas
    md.q("#ok").disabled = true;
    try {
      if (novo) await S.api.insert("mensalidades", { escola_id: e.id, competencia: m.competencia, responsaveis: e.responsaveis || [], ...p });
      else await S.api.update("mensalidades", { id: m.id }, p);
      md.close(); toast(p.status === "pago" ? "Baixa registrada" : "Mensalidade salva"); done();
    } catch (err){ md.q("#er").textContent = "Não foi possível salvar: " + err.message; md.q("#ok").disabled = false; }
  };
  const pintarTot = () => { const t = { valor: num(md.q("#mVl").value), cartorio: num(md.q("#mCt").value), extras: num(md.q("#mEx").value), extras_desc: md.q("#mExD").value.trim() };
    md.q("#mTot").innerHTML = `<span>Total do mês${detalheMes(t) ? `<span class="muted">${esc(detalheMes(t))}</span>` : ""}</span><b>${brl(totMes(t))}</b>`; };
  ["#mVl", "#mCt", "#mEx", "#mExD"].forEach(s => md.q(s).addEventListener("input", pintarTot)); pintarTot();
  md.q("#ok").onclick = salvar;
  md.q("#bxHoje")?.addEventListener("click", () => { md.q("#mSt").value = "pago"; md.q("#mDt").value = today(); salvar(); });
}

async function fPrest(fb, e){
  const E = edita("prestacoes");
  const ps = await S.api.select("prestacoes", { eq: { escola_id: e.id }, order: ["ano", "desc"] });
  const progs = ["PTRF", "PDDE"].filter(p => ps.some(x => x.programa === p));
  if (!progs.length) return fb.innerHTML = `<div class="card muted">Sem prestações.</div>`;
  fb.innerHTML = (E ? `<p class="small muted" style="margin-top:0">Toque no status ou na data para alterar, como nos quadros.</p>` : "") + progs.map(p => `<div id="fp_${p}" style="margin-bottom:14px"></div>`).join("");
  for (const p of progs) new Board(fb.querySelector("#fp_" + p), { semFerramentas: true, id: "ficha_prest_" + p,
    rows: ps.filter(x => x.programa === p).map(x => ({ ...x, _ref: x.referencia })), groupBy: r => r.ano, groupOrder: (a, b) => b - a, groupLabel: k => `${p} ${k}`,
    columns: [{ key: "_ref", label: "Referência", type: "text", width: 150 }, ...colsPrest(p, E)], onEdit: salvarPrest, afterRender: p === "PDDE" ? pddeMini : undefined });
}
async function fContabil(fb, e, again){
  const [bs, as] = await Promise.all([tem("contabil") ? S.api.select("balancetes", { eq: { escola_id: e.id }, order: ["ano", "desc"] }) : [], tem("atas") ? S.api.select("atas", { eq: { escola_id: e.id }, order: ["ano", "desc"] }) : []]);
  fb.innerHTML = (podeAnexar() ? `<div style="margin-bottom:10px"><button class="btn sm sec" id="anx">📎 Anexar arquivo (balancete, recibo…)</button></div>` : "")
    + (tem("contabil") ? `<h3 style="margin:6px 0">Balancetes e obrigações</h3>${bs.length ? `<div id="fBal"></div>` : `<div class="card muted">Sem balancetes.</div>`}` : "")
    + (tem("atas") ? `<h3 style="margin:16px 0 6px">ATA Bienal</h3>${as.length ? `<div id="fAta"></div>` : `<div class="card muted">Sem registros de ATA.</div>`}` : "");
  fb.querySelector("#anx")?.addEventListener("click", () => anexarArquivo(e.id, {}, () => toast("Arquivo salvo na aba Arquivos")));
  const ano = { key: "ano", label: "Ano", type: "num", width: 60 };
  if (bs.length) new Board(fb.querySelector("#fBal"), { semFerramentas: true, id: "ficha_bal", rows: bs, columns: [ano, ...colsBal(edita("contabil"))],
    onEdit: (r, k, v) => S.api.update("balancetes", { id: r.id }, { [k]: v }) });
  if (as.length) new Board(fb.querySelector("#fAta"), { semFerramentas: true, id: "ficha_ata", rows: as, columns: [ano, ...colsAta(edita("atas"))],
    onEdit: (r, k, v) => S.api.update("atas", { id: r.id }, { [k]: v }) });
}
async function fTarefas(fb, e, again){
  const ts = await S.api.select("tarefas", { eq: { escola_id: e.id }, order: ["criado_em", "desc"] });
  fb.innerHTML = (edita("tarefas") ? `<div style="margin-bottom:10px"><button class="btn sm" id="nt">+ Nova tarefa para esta escola</button></div>` : "") +
    (ts.map(t => `<div class="card" style="padding:12px 16px;cursor:pointer" data-t="${t.id}"><div style="display:flex;justify-content:space-between;gap:10px"><b>${esc(t.titulo)}</b>${chip(ST.tarefa, t.status, { cls: "mini" })}</div>
      <div class="small muted">${t.origem === "escola" ? "📩 Solicitação da escola · " : ""}${esc((t.responsaveis || []).join(", "))} ${t.prazo ? "· prazo " + fmtDate(t.prazo) : ""} ${t.visivel_escola ? "· visível no portal" : ""}</div></div>`).join("") || `<div class="card muted">Nenhuma tarefa.</div>`);
  fb.querySelector("#nt")?.addEventListener("click", () => abrirTarefa({ escola_id: e.id }, again));
  $$("[data-t]", fb).forEach(x => x.onclick = () => abrirTarefa(ts.find(t => t.id === x.dataset.t), again));
}

/* =============== CONTRATO A PARTIR DO MODELO WORD =============== */
const ctrMod = () => import("./contrato.js?v=20261210c");
async function infoModelo(){ return (await S.api.select("config", { eq: { chave: "modelo_contrato" } }).catch(() => []))[0]?.valor || null; }
async function bufModelo(){
  const info = await infoModelo(); if (!info?.path) throw new Error("Nenhum modelo de contrato enviado. Envie em Configurações → Modelo do contrato.");
  const r = await fetch(await S.api.files.url(info.path)); if (!r.ok) throw new Error("não foi possível baixar o modelo");
  return r.arrayBuffer();
}
const baixarBlob = (blob, nome) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); };
// apaga um arquivo do contrato (arquivo guardado + registro em Arquivos da escola)
async function apagarArquivoContrato(path){
  try { await S.api.files.remove(path); } catch {}
  try { await S.api.remove("escola_arquivos", { path }); } catch {}
}
const ehGerado = a => a.path && /\/contrato_\d{4}_\d+\.(pdf|docx)$/.test(a.path);

// sobe o contrato assinado: substitui o PDF anterior (gerado ou assinado antes); o Word gerado fica guardado
async function enviarContratoAssinado(c, f, e){
  if (!/\.pdf$/i.test(f.name)) throw new Error("Envie o contrato assinado em PDF.");
  const ts = Date.now(), nome = `Contrato ${c.ano} assinado - ${e.nome}.pdf`, path = `${c.escola_id}/contrato_${c.ano}_assinado_${ts}.pdf`;
  await S.api.files.upload(path, new File([f], nome, { type: "application/pdf" }));
  await S.api.insert("escola_arquivos", { escola_id: c.escola_id, categoria: "Contrato", ano: c.ano, descricao: `Contrato ${c.ano} assinado`, nome, path, tipo: "application/pdf", tamanho: f.size, enviado_por: S.me.nome }).catch(() => {});
  const antigos = (c.arquivos || []).filter(a => a.path && /\.pdf$/i.test(a.path));
  const ficam = (c.arquivos || []).filter(a => !antigos.includes(a));
  const mud = { arquivos: [{ nome, path }, ...ficam] };
  if (["elaboracao", "aceito", null, undefined, ""].includes(c.status)) mud.status = "assinado_fag";
  await S.api.update("contratos", { id: c.id }, mud);
  for (const a of antigos) await apagarArquivoContrato(a.path);
  audit("contrato_assinado", "contratos", c.id, { arquivo: nome, substituiu: antigos.map(a => a.nome) });
  return mud;
}

async function gerarContratoEscola(c){
  const e = S.esc[c.escola_id]; if (!e) throw new Error("escola não encontrada");
  toast("Gerando o contrato…");
  const { gerarContrato, faltando } = await ctrMod();
  const g = await gerarContrato(await bufModelo(), c, e, S.cfg);
  const falta = faltando(g.dados);
  const ts = Date.now(), arqs = [];
  for (const [blob, ext, tipo] of [[g.pdf, "pdf", "application/pdf"], [g.docx, "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]]){
    const nome = `${g.base}.${ext}`, path = `${c.escola_id}/contrato_${c.ano}_${ts}.${ext}`;
    await S.api.files.upload(path, new File([blob], nome, { type: tipo }));
    await S.api.insert("escola_arquivos", { escola_id: c.escola_id, categoria: "Contrato", ano: c.ano, descricao: `Contrato ${c.ano} gerado na aprovação da proposta (${ext.toUpperCase()})`, nome, path, tipo, tamanho: blob.size, enviado_por: S.me.nome }).catch(() => {});
    arqs.push({ nome, path });
  }
  const velhos = (c.arquivos || []).filter(ehGerado);
  await S.api.update("contratos", { id: c.id }, { arquivos: [...arqs, ...(c.arquivos || []).filter(a => !ehGerado(a))] });
  for (const a of velhos) await apagarArquivoContrato(a.path);   // contrato gerado de novo substitui o anterior
  c.arquivos = [...arqs, ...(c.arquivos || []).filter(a => !ehGerado(a))];
  audit("gerar_contrato", "contratos", c.id, { arquivos: arqs.map(a => a.nome) });
  baixarBlob(g.pdf, `${g.base}.pdf`);
  toast(falta.length ? `Contrato gerado, mas sem: ${falta.map(k => ({ NOME_DOS_RESPONSAVEL: "nome do responsável", NUMERO_RG: "RG", NUMERO_CPF: "CPF", CNPJ: "CNPJ" })[k]).join(", ")}` : "Contrato gerado e salvo nos Arquivos da escola");
}
async function ligarModeloContrato(){
  const pinta = async () => { const i = await infoModelo(); const el = $("#modeloInfo"); if (!el) return;
    el.innerHTML = i?.path ? `✅ Modelo em uso: <b>${esc(i.nome)}</b> · enviado em ${fmtDate(i.enviado_em)} por ${esc(i.enviado_por || "")}` : `⚠️ Nenhum modelo enviado ainda.`; };
  pinta();
  $("#modeloUp").onchange = async ev => {
    const f = ev.target.files[0]; ev.target.value = ""; if (!f) return;
    if (!/\.docx$/i.test(f.name)) return toast("Envie um arquivo Word (.docx).");
    try {
      const path = `modelos/contrato_apm_${Date.now()}.docx`;
      await S.api.files.upload(path, f);
      await S.api.upsert("config", [{ chave: "modelo_contrato", valor: { path, nome: f.name, enviado_em: new Date().toISOString(), enviado_por: S.me.nome } }], "chave");
      audit("modelo_contrato", "config", null, { nome: f.name }); toast("Modelo do contrato salvo"); pinta();
    } catch (e){ toast("Erro ao enviar: " + e.message); }
  };
  $("#modeloDown").onclick = async () => { const i = await infoModelo(); if (!i?.path) return toast("Nenhum modelo enviado ainda."); window.open(await S.api.files.url(i.path, i.nome), "_blank"); };
  $("#modeloTeste").onclick = async () => {
    const b = $("#modeloTeste"); b.disabled = true; b.textContent = "Gerando…";
    try { const { gerarContrato } = await ctrMod();
      const g = await gerarContrato(await bufModelo(), { ano: S.cfg.ano, honorario: 435, pacotes: 78.5, resp_nome: "Maria Aparecida da Silva", resp_rg: "12.345.678-9", resp_cpf: "123.456.789-09" },
        { nome: "EMEF ESCOLA EXEMPLO (TESTE)", cnpj: "00.000.000/0001-00" }, S.cfg);
      baixarBlob(g.pdf, "Contrato EXEMPLO.pdf"); baixarBlob(g.docx, "Contrato EXEMPLO.docx"); toast("Exemplo gerado (PDF e Word)");
    } catch (e){ toast("Erro: " + e.message); }
    b.disabled = false; b.textContent = "🧪 Gerar exemplo (dados fictícios)";
  };
}

/* =============== HISTÓRICO DE ALTERAÇÕES (com desfazer) =============== */
const ROTULO_CAMPO = { status: "Status", valor: "Valor", data: "Data da baixa", forma: "Forma", cartorio: "Cartório", extras: "Extras", extras_desc: "Descrição do extra", ata: "ATA", esc: "Escaneamento", guia: "Guias",
  obs: "Observação", responsaveis: "Responsável", competencia: "Competência", arquivos: "Arquivos", sig_login: "SIG – login", sig_senha_cripto: "SIG – senha", senha_web_cripto: "Senha Web" };
function valorCampo(k, v){
  if (k.endsWith("_cripto")) return v ? "•••• (preenchida)" : "(vazia)";
  if (v === null || v === undefined || v === "") return "—";
  if (k === "status") return ST.mensalidade[v]?.label || v;
  if (k === "valor" || k === "cartorio" || k === "extras") return brl(v);
  if (k === "data") return fmtDate(v);
  if (k === "competencia") return compLabel(v);
  if (typeof v === "boolean") return v ? "✓ sim" : "não";
  if (Array.isArray(v)) return v.length ? v.map(x => typeof x === "object" ? (x.nome || "arquivo") : x).join(", ") : "—";
  return String(v);
}
function descreverHistorico(h){
  const reg = h.depois || h.antes || {};
  const ref = h.tabela === "mensalidades" ? `Mensalidade ${compLabel(reg.competencia)}` : "Acessos";
  if (h.acao === "alterou" || (h.acao === "desfez" && h.campos.length))
    return `${ref}: ` + h.campos.filter(k => ROTULO_CAMPO[k]).map(k => `<b>${ROTULO_CAMPO[k]}</b> ${esc(valorCampo(k, h.antes?.[k]))} → ${esc(valorCampo(k, h.depois?.[k]))}`).join(" · ");
  if (h.acao === "criou") return h.tabela === "mensalidades" ? `Lançou ${ref.toLowerCase()} · ${esc(valorCampo("valor", reg.valor))} · ${esc(valorCampo("status", reg.status))}` : `Cadastrou acessos (login ${esc(reg.sig_login || "—")})`;
  if (h.acao === "apagou") return h.tabela === "mensalidades" ? `Apagou ${ref.toLowerCase()} (${esc(valorCampo("valor", reg.valor))} · ${esc(valorCampo("status", reg.status))})` : "Apagou os acessos";
  return `${ref}: desfeito`;
}
async function abrirHistorico(tabela, depois){
  const titulo = tabela === "mensalidades" ? "Histórico das mensalidades" : "Histórico dos acessos SIG / Senha Web";
  const md = modal(`<h2>${titulo}</h2>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <input class="in" id="hBusca" placeholder="Buscar escola…" style="flex:1;min-width:160px">
      <select class="in" id="hDias" style="width:auto"><option value="1">Hoje</option><option value="7" selected>Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="3650">Tudo</option></select>
      <select class="in" id="hQuem" style="width:auto"><option value="">Todas as pessoas</option></select></div>
    <div id="hLista" class="hist-lista"><div class="muted small">Carregando…</div></div>
    <div style="margin-top:12px"><button class="btn sec" id="hFechar">Fechar</button></div>`, { wide: true });
  md.q("#hFechar").onclick = () => { md.close(); if (md.mudou) depois?.(); };
  let regs = [];
  const carregar = async () => {
    const desde = new Date(Date.now() - (+md.q("#hDias").value) * 864e5); if (md.q("#hDias").value === "1") desde.setHours(0, 0, 0, 0);
    try { regs = await S.api.select("historico", { eq: { tabela }, gte: { quando: desde.toISOString() }, order: ["quando", "desc"] }); }
    catch (e){ md.q("#hLista").innerHTML = `<div class="err">Não foi possível carregar: ${esc(e.message)}</div>`; return; }
    const pessoas = [...new Set(regs.map(r => r.usuario_nome).filter(Boolean))].sort(), atual = md.q("#hQuem").value;
    md.q("#hQuem").innerHTML = `<option value="">Todas as pessoas</option>` + pessoas.map(p => `<option ${p === atual ? "selected" : ""}>${esc(p)}</option>`).join("");
    pintar();
  };
  const pintar = () => {
    const b = normNome(md.q("#hBusca").value), q = md.q("#hQuem").value;
    const lista = regs.filter(r => (!q || r.usuario_nome === q) && (!b || normNome(escNome(r.escola_id)).includes(b)));
    let dia = "";
    md.q("#hLista").innerHTML = lista.map(h => { const d = new Date(h.quando), dd = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
      const cab = dd !== dia ? `<div class="hist-dia">${(dia = dd)}</div>` : "";
      const pode = isMaster() && !h.desfeito_em && h.acao !== "desfez";
      const temSenha = h.tabela === "escolas_acessos" && (h.campos.some(k => k.endsWith("_cripto")) || h.acao !== "alterou");
      return cab + `<div class="hist-it ${h.desfeito_em ? "desf" : ""}">
        <div class="hist-h"><b>${esc(escNome(h.escola_id) || "—")}</b><span class="muted small">${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${esc(h.usuario_nome || "sistema")}</span>
          ${h.acao === "desfez" ? `<span class="chip mini" style="background:#7c5cff">desfazer</span>` : ""}${h.desfeito_em ? `<span class="chip mini" style="background:#999">desfeito por ${esc(h.desfeito_por || "")}</span>` : ""}</div>
        <div class="small">${descreverHistorico(h)}</div>
        <div class="hist-acoes">${temSenha && (isMaster() || tem("acessos")) ? `<button class="btn sm sec" data-hs="${h.id}">👁 Ver senhas antes/depois</button>` : ""}
          ${pode ? `<button class="btn sm sec" data-hd="${h.id}">↩ Desfazer</button>` : ""}</div><div class="hist-sen" id="hs${h.id}"></div></div>`; }).join("")
      || `<div class="muted small" style="padding:12px">Nenhuma alteração registrada neste período.</div>`;
    md.querySelectorAll("[data-hd]").forEach(bt => bt.onclick = async () => {
      const h = regs.find(r => String(r.id) === bt.dataset.hd);
      if (!confirm(`Desfazer esta alteração?\n\n${escNome(h.escola_id)}\n${descreverHistorico(h).replace(/<[^>]+>/g, "")}\n\nO registro volta a ficar como estava antes.`)) return;
      bt.disabled = true;
      try { await S.api.rpc("desfazer_historico", { p_id: h.id }); md.mudou = true; toast("Alteração desfeita"); await carregar(); }
      catch (e){ toast("Não foi possível desfazer: " + e.message); bt.disabled = false; }
    });
    md.querySelectorAll("[data-hs]").forEach(bt => bt.onclick = async () => {
      const box = md.q("#hs" + bt.dataset.hs);
      try { const r = await S.api.rpc("ver_senhas_historico", { p_id: +bt.dataset.hs });
        const lin = (l, o) => `<div><b>${l}:</b> SIG <code>${esc(o?.sig_senha ?? "(vazia)")}</code> · Web <code>${esc(o?.senha_web ?? "(vazia)")}</code></div>`;
        box.innerHTML = lin("Antes", r.antes) + lin("Depois", r.depois) + `<div class="muted">Consulta registrada.</div>`; bt.remove();
      } catch (e){ toast("Erro: " + e.message); }
    });
  };
  md.q("#hDias").onchange = carregar; md.q("#hQuem").onchange = pintar; md.q("#hBusca").oninput = pintar;
  carregar();
}

/* =============== GALERIA DO MONDAY → ARQUIVOS =============== */
function copiarGaleriaMonday(){
  const md = modal(`<h2>Copiar arquivos da galeria do monday</h2>
    <p class="small">Cole o seu <b>token pessoal do monday</b> (o mesmo do importador: monday → foto do perfil → Desenvolvedores → Meus tokens). Ele é usado só agora e não fica salvo.</p>
    <div class="field"><label class="f">Token do monday</label><input class="in" id="gTk" type="password" autocomplete="off"></div>
    <div style="display:flex;gap:8px"><button class="btn" id="gOk">Copiar arquivos</button><button class="btn sec" id="gCx">Fechar</button></div>
    <div id="gLog" class="small" style="margin-top:12px;max-height:260px;overflow:auto;white-space:pre-wrap"></div>`);
  const log = t => { const el = md.q("#gLog"); el.textContent += t + "\n"; el.scrollTop = el.scrollHeight; };
  md.q("#gCx").onclick = md.close;
  md.q("#gOk").onclick = async () => {
    const token = md.q("#gTk").value.trim(); if (!token) return log("Cole o token do monday.");
    md.q("#gOk").disabled = true;
    try {
      const bs = (await S.api.select("balancetes", { eq: { ano: 2025 } })).filter(b => b.monday_id && S.esc[b.escola_id]);   // 2026 no monday era cópia de 2025
      const itens = bs.map(b => ({ monday_id: b.monday_id, escola_id: b.escola_id, ano: b.ano, categoria: "Balancete" }));
      log(`${itens.length} escolas/anos para verificar…`);
      let feitos = 0, pulados = 0, erros = [];
      for (let i = 0; i < itens.length; i += 8){
        const r = await S.api.fn("importar-galeria-monday", { token, itens: itens.slice(i, i + 8) });
        feitos += r.feitos; pulados += r.pulados; erros.push(...r.erros);
        log(`${Math.min(i + 8, itens.length)}/${itens.length} · ${feitos} copiados · ${pulados} já existiam${r.erros.length ? " · " + r.erros.length + " erro(s)" : ""}`);
      }
      log(`\nConcluído: ${feitos} arquivo(s) copiado(s), ${pulados} já existiam.` + (erros.length ? `\nErros:\n- ${erros.join("\n- ")}` : ""));
      audit("copiar_galeria_monday", "escola_arquivos", null, { feitos, pulados, erros: erros.length });
    } catch (err){ log("Erro: " + err.message); }
    md.q("#gOk").disabled = false;
  };
}

/* =============== ARQUIVOS DA ESCOLA =============== */
const CATEGORIAS = ["Recibo de cartório", "Recibo ECD/ECF", "ATA", "Estatuto", "Contrato", "Enviado pela escola", "Pendências APM", "Balancete", "Prestação de contas", "Extrato bancário", "Nota fiscal", "Documento da escola", "Outros"];
const podeAnexar = () => edita("escolas") || edita("contabil") || edita("atas");
const icone = n => /\.pdf$/i.test(n || "") ? "📕" : /\.(docx?|odt|rtf)$/i.test(n || "") ? "📘" : /\.(xlsx?|ods|csv)$/i.test(n || "") ? "📗" : /\.(jpe?g|png|gif|webp|heic|bmp)$/i.test(n || "") ? "🖼️" : "📄";
const tamanho = b => !b ? "" : b > 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
function anexarArquivo(escolaId, pre = {}, done){
  const e = S.esc[escolaId];
  const md = modal(`<h2>Anexar arquivo</h2><div class="small muted" style="margin:-4px 0 12px">${esc(e?.nome || "")}</div>
    <div class="field"><label class="f">Arquivo (PDF, Word, Excel ou foto)</label><input class="in" id="af" type="file" accept=".pdf,.doc,.docx,.odt,.rtf,.xls,.xlsx,.ods,.csv,.jpg,.jpeg,.png,.webp,.heic,.gif,image/*"></div>
    <div class="grid2"><div class="field"><label class="f">Tipo</label><select class="in" id="ac">${CATEGORIAS.map(c => `<option ${c === (pre.categoria || "Recibo de cartório") ? "selected" : ""}>${c}</option>`).join("")}</select></div>
      <div class="field"><label class="f">Ano de referência</label><input class="in" id="aa" type="number" value="${pre.ano || thisYear()}"></div></div>
    <div class="field"><label class="f">O que é este arquivo? *</label><input class="in" id="ad" maxlength="200" placeholder="Ex.: Recibo do cartório – registro da ATA de eleição 2025" value="${esc(pre.descricao || "")}"></div>
    <div style="display:flex;gap:8px"><button class="btn" id="ok">Salvar arquivo</button><button class="btn sec" id="cx">Cancelar</button></div><div class="err" id="er"></div>`);
  md.q("#cx").onclick = md.close;
  md.q("#af").onchange = () => { const f = md.q("#af").files[0]; if (f && !md.q("#ad").value) md.q("#ad").value = f.name.replace(/\.[^.]+$/, ""); };
  md.q("#ok").onclick = async () => {
    const f = md.q("#af").files[0], desc = md.q("#ad").value.trim();
    if (!f) return md.q("#er").textContent = "Escolha o arquivo.";
    if (!desc) return md.q("#er").textContent = "Escreva o que é o arquivo.";
    if (f.size > 45 * 1048576) return md.q("#er").textContent = "Arquivo muito grande (máximo 45 MB).";
    md.q("#ok").disabled = true; md.q("#ok").textContent = "Enviando…";
    try {
      const path = `${escolaId}/${Date.now()}_${f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]/g, "_")}`;
      await S.api.files.upload(path, f);
      await S.api.insert("escola_arquivos", { escola_id: escolaId, categoria: md.q("#ac").value, ano: +md.q("#aa").value || null, descricao: desc,
        nome: f.name, path, tipo: f.type || null, tamanho: f.size, enviado_por: S.me.nome });
      md.close(); toast("Arquivo salvo"); done?.();
    } catch (err){ md.q("#er").textContent = "Não foi possível salvar: " + err.message; md.q("#ok").disabled = false; md.q("#ok").textContent = "Salvar arquivo"; }
  };
}
async function abrirArquivo(a, baixar){
  if (a.url) return window.open(a.url, "_blank", "noopener");
  try { const u = await S.api.files.url(a.path, baixar ? a.nome : undefined); window.open(u, "_blank", "noopener"); } catch (err){ toast("Erro ao abrir: " + err.message); }
}
async function fArquivos(fb, e, again){
  const arqs = await S.api.select("escola_arquivos", { eq: { escola_id: e.id }, order: ["criado_em", "desc"] });
  const cats = [...new Set(arqs.map(a => a.categoria))].sort((a, b) => CATEGORIAS.indexOf(a) - CATEGORIAS.indexOf(b));
  fb.innerHTML = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">${podeAnexar() ? `<button class="btn" id="nArq">📎 Anexar arquivo</button>` : ""}
      <input class="in" id="fq" placeholder="Buscar nos arquivos…" style="max-width:260px"><span class="small muted">${arqs.length} arquivo(s)</span></div>
    <div id="lst">${cats.map(c => `<div class="card" style="padding:14px 18px" data-cat="${esc(c)}"><h3>${esc(c)} <span class="small muted">(${arqs.filter(a => a.categoria === c).length})</span></h3>
      <ul class="list">${arqs.filter(a => a.categoria === c).map(a => `<li data-txt="${esc((a.descricao + " " + (a.nome || "") + " " + (a.ano || "")).toLowerCase())}"><span style="display:flex;gap:10px;align-items:flex-start">
        <span style="font-size:20px">${a.url ? "🔗" : icone(a.nome)}</span><span><b>${esc(a.descricao)}</b><div class="small muted">${a.ano ? a.ano + " · " : ""}${esc(a.nome || "link externo")}${a.tamanho ? " · " + tamanho(a.tamanho) : ""} · ${esc(a.enviado_por || "")} · ${fmtDate(a.criado_em)}</div></span></span>
        <span style="white-space:nowrap"><button class="btn sm sec" data-ab="${a.id}">Abrir</button>${a.path ? ` <button class="btn sm sec" data-dl="${a.id}">Baixar</button>` : ""}${podeAnexar() ? ` <button class="btn sm ghost" data-rm="${a.id}" title="Excluir">🗑</button>` : ""}</span></li>`).join("")}</ul></div>`).join("")
      || `<div class="card muted">Nenhum arquivo ainda.${podeAnexar() ? " Clique em <b>Anexar arquivo</b> para salvar recibos, ATAs, contratos, fotos…" : ""}</div>`}</div>`;
  fb.querySelector("#nArq")?.addEventListener("click", () => anexarArquivo(e.id, {}, again));
  fb.querySelector("#fq").oninput = ev => { const q = ev.target.value.toLowerCase();
    $$("#lst li", fb).forEach(li => li.style.display = li.dataset.txt.includes(q) ? "" : "none");
    $$("#lst [data-cat]", fb).forEach(cd => cd.style.display = [...cd.querySelectorAll("li")].some(li => li.style.display !== "none") ? "" : "none"); };
  $$("[data-ab]", fb).forEach(b => b.onclick = () => abrirArquivo(arqs.find(a => a.id === b.dataset.ab)));
  $$("[data-dl]", fb).forEach(b => b.onclick = () => abrirArquivo(arqs.find(a => a.id === b.dataset.dl), true));
  $$("[data-rm]", fb).forEach(b => b.onclick = async () => { const a = arqs.find(x => x.id === b.dataset.rm);
    if (!confirm(`Excluir "${a.descricao}"? Esta ação não pode ser desfeita.`)) return;
    try { if (a.path) await S.api.files.remove(a.path); await S.api.remove("escola_arquivos", { id: a.id });
      if (a.path){   // tira o link do contrato que apontava para este arquivo (senão fica um link quebrado no CRM e no portal)
        for (const ct of await S.api.select("contratos", { eq: { escola_id: e.id } }).catch(() => []))
          if ((ct.arquivos || []).some(x => x.path === a.path)) await S.api.update("contratos", { id: ct.id }, { arquivos: ct.arquivos.filter(x => x.path !== a.path) });
      } audit("excluir_arquivo", "escola_arquivos", e.id, { descricao: a.descricao, nome: a.nome }); toast("Arquivo excluído"); again(); }
    catch (err){ toast("Erro: " + err.message); } });
}
async function contarArquivos(){ try { const r = await S.api.select("escola_arquivos", { cols: "escola_id,ano" }); const m = {}; r.forEach(x => { const k = x.escola_id + "|" + x.ano; m[k] = (m[k] || 0) + 1; }); return m; } catch { return {}; } }   // por escola e ano
const subAnexo = (nArq, ano, cat) => r => `${podeAnexar() ? `<button class="btn ghost sm" style="padding:0 4px" data-anx="${r.escola_id}" data-ano="${ano}" data-cat="${cat}">📎 Anexar</button>` : ""}${nArq[r.escola_id + "|" + ano] ? ` <a href="#" class="small" data-varq="${r.escola_id}">${nArq[r.escola_id + "|" + ano]} arquivo(s) de ${ano}</a>` : ""}`;
function ligarAnexos(el, recarregar){
  $$("[data-anx]", el).forEach(b => b.onclick = ev => { ev.stopPropagation(); anexarArquivo(b.dataset.anx, { ano: +b.dataset.ano, categoria: b.dataset.cat }, recarregar); });
  $$("[data-varq]", el).forEach(a => a.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); fichaEscola(a.dataset.varq, "arquivos"); });
}

/* =============== RENOVAÇÃO (proposta + contrato) =============== */
async function pgRenovacao(c){
  const E = edita("contratos");
  const ano = S.cfg.ano;
  const [cs, priv] = await Promise.all([S.api.select("contratos", { eq: { ano } }), isMaster() ? S.api.select("contratos_privado") : []]);
  const pv = Object.fromEntries(priv.map(p => [p.contrato_id, p]));
  const calc = x => { const e = S.esc[x.escola_id] || {}; const m = arred((+x.honorario || 0) / 12);
    const ad = r2((x.ata ? m : 0) + (e.grupo === "B" && x.scan ? m : 0) + (x.guia ? arred(+S.cfg.valorGuia) : 0)); return { m, ad, total: r2((+x.honorario || 0) + ad) }; };
  const rows = cs.filter(x => S.esc[x.escola_id]).map(x => ({ ...x, _nome: escNome(x.escola_id), _grupo: S.esc[x.escola_id].grupo, _ant: pv[x.id]?.honorario_ant ?? null, _total: x.proposta_status === "pendente" ? null : calc(x).total }));
  const n = rows.length, cnt = s => rows.filter(r => r.proposta_status === s).length;
  c.innerHTML = header(`Renovação ${ano}`, `${isMaster() ? `<button class="btn sec" id="btExp">Exportar aprovadas (.xlsx)</button>` : ""}<button class="btn sec" id="btKeys">Exportar chaves e links</button>`) + `
    <div class="kpis"><div class="kpi"><div class="l">Escolas</div><div class="v">${n}</div><div class="s">A ${rows.filter(r => r._grupo === "A").length} · B ${rows.filter(r => r._grupo === "B").length}</div></div>
      <div class="kpi"><div class="l">Responderam</div><div class="v">${n - cnt("pendente")}</div><div class="s">${n ? Math.round((n - cnt("pendente")) / n * 100) : 0}%</div></div>
      <div class="kpi"><div class="l">Aguardando aprovação</div><div class="v">${cnt("enviada")}</div><div class="s">Ajuste: ${cnt("ajuste")}</div></div>
      <div class="kpi"><div class="l">Aprovadas</div><div class="v">${cnt("aprovada")}</div><div class="s">Recusadas: ${cnt("recusada")}</div></div>
      ${isMaster() ? `<div class="kpi"><div class="l">Base ${ano} × ano anterior</div><div class="v">${brl(rows.reduce((a, r) => a + (+r.honorario || 0), 0))}</div><div class="s">antes: ${brl(rows.reduce((a, r) => a + (+r._ant || 0), 0))}</div></div>` : ""}
      <div class="kpi"><div class="l">Adicional com pacotes</div><div class="v">${brl(rows.filter(r => r.proposta_status === "aprovada").reduce((a, r) => a + calc(r).ad, 0))}</div><div class="s">por mês (aprovadas)</div></div></div>
    <div id="bd"></div>`;
  const order = ["enviada","ajuste","pendente","aprovada","recusada"];
  new Board($("#bd"), {
    rows, team: S.team, groupBy: r => r.proposta_status, groupOrder: (a, b) => order.indexOf(a) - order.indexOf(b), groupLabel: k => ST.proposta[k]?.label || k, groupColor: k => ST.proposta[k]?.color,
    searchText: r => r._nome,
    columns: [
      { key: "_nome", label: "Escola", type: "name", width: 260 },
      { key: "_grupo", label: "Grupo", type: "status", dict: ST.grupo, width: 70 },
      ...(isMaster() ? [{ key: "_ant", label: "Ano anterior", type: "money", width: 110 }] : []),
      { key: "honorario", label: `Base ${ano}`, type: "money", width: 110, editable: isMaster() },
      { key: "pacote", label: "Pacote escolhido", type: "custom", width: 150, fget: r => r.proposta_status === "pendente" ? "" : ["ata","scan","guia"].filter(k => r[k] && (k !== "scan" || r._grupo === "B")).map(k => ({ ata: "ATA", scan: "Escaneamento", guia: "Guias" })[k]).join(", "), render: r => r.proposta_status === "pendente" ? "" : ["ata","scan","guia"].filter(k => r[k] && (k !== "scan" || r._grupo === "B")).map(k => `<span class="tag">${{ ata: "ATA", scan: "Escan.", guia: "Guias" }[k]}</span>`).join("") || `<span class="muted small">nenhum</span>` },
      { key: "_total", label: "Total c/ pacote", type: "money", width: 120 },
      { key: "status", label: "Contrato", type: "status", dict: ST.contrato, width: 130, editable: E },
      { key: "acoes", label: "", type: "custom", width: 160, render: r => `${r.proposta_status !== "pendente" ? `<button class="btn sm" data-an="${r.id}">${isMaster() && r.proposta_status === "enviada" ? "Analisar" : "Ver"}</button>` : ""} ${S.esc[r.escola_id]?.chave ? `<a class="btn sm sec" href="${linkEscola(S.esc[r.escola_id].chave)}" target="_blank" rel="noopener">Preencher</a>` : ""} ${r.proposta_status === "pendente" || r.proposta_status === "aprovada" ? `<button class="btn sm sec" data-wa="${r.id}" title="${r.proposta_status === "aprovada" ? "Mensagem: contrato disponível" : "Mensagem: renovação disponível"}">💬</button>` : ""}` },
    ],
    onOpen: r => fichaEscola(r.escola_id, "contratos"),
    onEdit: async (r, key, v) => { if (key === "honorario" && v != null && v !== "") { v = arred(+v); r.honorario = v; } await S.api.update("contratos", { id: r.id }, { [key]: v }); if (key === "honorario" && r._total != null) r._total = calc(r).total; },
    afterRender: el => {
      $$("[data-an]", el).forEach(b => b.onclick = () => analisarProposta(rows.find(r => r.id === b.dataset.an), calc, () => pgRenovacao(c)));
      $$("[data-wa]", el).forEach(b => b.onclick = ev => { ev.stopPropagation(); const r = rows.find(x => x.id === b.dataset.wa), e = S.esc[r.escola_id];
        r.proposta_status === "aprovada" ? msgContrato(e, r) : msgRenovacao(e); });
    },
  });
  $("#btKeys").onclick = async () => { const X = await xlsx(); writeX(X, S.escolas.filter(e => e.situacao === "ativa").map(e => ({ Escola: e.nome, CNPJ: e.cnpj, Grupo: e.grupo, Chave: fmtKey(e.chave), Link: e.chave ? linkEscola(e.chave) : "" })), "Chaves", `chaves_escolas.xlsx`); };
  if ($("#btExp")) $("#btExp").onclick = async () => {
    const ap = rows.filter(r => r.proposta_status === "aprovada"); if (!ap.length) return toast("Nenhuma aprovada ainda.");
    const X = await xlsx(); writeX(X, ap.map(r => { const v = r.valores || calc(r); return { "Nome da escola": r._nome, CNPJ: S.esc[r.escola_id].cnpj, "Responsável": r.resp_nome, CPF: r.resp_cpf, Cargo: r.resp_cargo || "",
      "Valor da mensalidade": +r.honorario, "Valor pacote adicional": v.adicional ?? v.ad, "Mensalidade total": v.total, "Serviços": ["ata","scan","guia"].filter(k => r[k] && (k !== "scan" || r._grupo === "B")).map(k => ({ ata: "ATA", scan: "Escaneamento", guia: "Recálculo de guias" })[k]).join("; "),
      "Vigência": S.cfg.vigencia, "E-mail": r.resp_email, Telefone: r.resp_tel }; }), "Contratos", `contratos_aprovados_${ano}.xlsx`); };
}
function analisarProposta(r, calc, done){
  const e = S.esc[r.escola_id]; const v = calc(r); const m = isMaster();
  const linhas = [["Mensalidade base", +r.honorario], r.ata && ["Alteração de ATAs, Estatuto e DBE", v.m], (e.grupo === "B" && r.scan) && ["Notas escaneadas para o SEI", v.m], r.guia && ["Recálculo de guias e TFE", arred(+S.cfg.valorGuia)]].filter(Boolean);
  const md = modal(`<div style="display:flex;justify-content:space-between;gap:10px"><h2>${esc(e.nome)}</h2>${chip(ST.proposta, r.proposta_status)}</div>
    ${m && r._ant ? `<div class="notice info small">Ano anterior ${brl(r._ant)} → base ${brl(r.honorario)} (${((r.honorario / r._ant - 1) * 100).toFixed(1).replace(".", ",")}%) · total com pacote ${brl(v.total)} (${((v.total / r._ant - 1) * 100).toFixed(1).replace(".", ",")}%)</div>` : ""}
    <table class="list" style="width:100%">${linhas.map(([l, x]) => `<tr><td style="padding:6px 0">${l}</td><td style="text-align:right"><b>${brl(x)}</b></td></tr>`).join("")}<tr><td style="padding:8px 0;font-size:16px"><b>Total</b></td><td style="text-align:right;font-size:18px"><b>${brl(v.total)}</b></td></tr></table>
    <div class="small"><b>${esc(r.resp_nome || "")}</b> · CPF ${esc(r.resp_cpf || "")} · RG ${esc(r.resp_rg || "—")} ${r.resp_cargo ? "· " + esc(r.resp_cargo) : ""}<br>${esc(r.resp_tel || "")} · ${esc(r.resp_email || "")}</div>
    ${m && r.proposta_status !== "aprovada" && !r.resp_rg ? `<div class="field" style="margin-top:10px"><label class="f">RG do responsável (vai no contrato) — a escola não informou</label><input class="in" id="rgResp" maxlength="20" placeholder="00.000.000-0"></div>` : ""}
    ${r.proposta_status === "aprovada" && m ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sec sm" id="gerCtr">📄 Gerar contrato (PDF e Word)</button><button class="btn sec sm" id="waCtr">💬 Mensagem: contrato disponível</button>${(r.arquivos || []).filter(a => a.path).map(a => `<button class="btn sec sm" data-cpath="${esc(a.path)}">⬇ ${esc(a.nome)}</button>`).join("")}</div>` : ""}
    ${r.obs_escola ? `<div class="notice info small"><b>Observação da escola:</b> ${esc(r.obs_escola)}</div>` : ""}
    <div class="small muted">Enviada em ${fmtDate(r.enviada_em)} por ${esc(r.enviada_por || "escola")}${r.decidido_em ? ` · decisão em ${fmtDate(r.decidido_em)} por ${esc(r.decidido_por || "")}` : ""}</div>
    ${m && r.proposta_status !== "aprovada" ? `<div class="field" style="margin-top:12px"><label class="f">Mensagem para a escola (obrigatória para ajuste ou recusa)</label><textarea class="in" id="ob" rows="2">${esc(r.obs_fag || "")}</textarea></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ok" data-d="aprovada">Aprovar</button><button class="btn warn" data-d="ajuste">Pedir ajuste</button><button class="btn bad" data-d="recusada">Recusar</button><button class="btn sec" id="zerar" title="Apaga o que a escola preencheu e a decisão; a escola volta a poder enviar do zero">↺ Voltar p/ Não respondeu</button><span style="flex:1"></span><button class="btn sec" id="cx">Fechar</button></div>`
      : `<div style="display:flex;gap:8px;margin-top:12px">${m && r.proposta_status === "aprovada" ? `<button class="btn sec" id="reab">Reabrir para a escola</button>` : ""}${m ? `<button class="btn sec" id="zerar" title="Apaga o que a escola preencheu e a decisão; a escola volta a poder enviar do zero">↺ Voltar p/ Não respondeu</button>` : ""}<span style="flex:1"></span><button class="btn sec" id="cx">Fechar</button></div>`}`);
  md.q("#cx").onclick = md.close;
  const rgIn = md.q("#rgResp"); if (rgIn){ rgIn.oninput = () => rgIn.value = fmtRgDigitando(rgIn.value); rgIn.onblur = () => rgIn.value = fmtRg(rgIn.value); }
  md.querySelectorAll("[data-d]").forEach(b => b.onclick = async () => {
    const st = b.dataset.d, ob = md.q("#ob").value.trim(); if (st !== "aprovada" && !ob) return toast("Escreva a mensagem para a escola.");
    const patch = { proposta_status: st, obs_fag: ob, decidido_em: new Date().toISOString(), decidido_por: S.me.nome };
    if (st === "aprovada") Object.assign(patch, { pacotes: v.ad, status: r.status === "elaboracao" ? "aceito" : r.status, valores: { base: +r.honorario, adicional: v.ad, total: v.total, ata: r.ata, scan: e.grupo === "B" && r.scan, guia: r.guia, vigencia: S.cfg.vigencia } });
    if (st === "recusada") patch.status = "recusado";
    const rgNovo = fmtRg(md.q("#rgResp")?.value || ""); if (rgNovo) patch.resp_rg = rgNovo;
    if (st === "aprovada" && !(r.resp_rg || rgNovo) && !confirm("O RG do responsável não foi informado e vai ficar em branco no contrato. Aprovar mesmo assim?")) return;
    await S.api.update("contratos", { id: r.id }, patch); audit("proposta_" + st, "contratos", r.id); md.close(); toast("Proposta " + ST.proposta[st].label.toLowerCase());
    if (st === "aprovada") await gerarContratoEscola({ ...r, ...patch }).catch(err => toast("Proposta aprovada, mas o contrato não foi gerado: " + err.message));
    done(); });
  md.q("#waCtr")?.addEventListener("click", () => msgContrato(e, r));
  md.q("#gerCtr")?.addEventListener("click", async () => { md.close(); await gerarContratoEscola(r).catch(err => toast("Erro ao gerar: " + err.message)); done(); });
  md.querySelectorAll("[data-cpath]").forEach(b => b.onclick = async () => window.open(await S.api.files.url(b.dataset.cpath), "_blank"));
  md.q("#zerar")?.addEventListener("click", async () => {
    if (!confirm("Voltar esta escola para \"Não respondeu\"?\n\nApaga o que a escola preencheu (pacotes, responsável, CPF, RG) e a decisão da FAG. A escola poderá enviar a proposta de novo pelo portal.")) return;
    try {
      await S.api.update("contratos", { id: r.id }, { proposta_status: "pendente", status: "elaboracao", pacotes: null, ata: false, scan: false, guia: false,
        resp_nome: null, resp_cpf: null, resp_rg: null, resp_cargo: null, resp_email: null, resp_tel: null, obs_escola: null, obs_fag: null,
        enviada_em: null, enviada_por: null, decidido_em: null, decidido_por: null, valores: null });
      toast("Proposta zerada: voltou para Não respondeu."); md.close(); done();
    } catch (er){ toast("Não foi possível: " + (er.message || er)); }
  });
  md.q("#reab")?.addEventListener("click", async () => { await S.api.update("contratos", { id: r.id }, { proposta_status: "enviada" }); md.close(); done(); });
}
async function xlsx(){ return window._X ||= await import("https://cdn.sheetjs.com/xlsx-0.20.2/package/xlsx.mjs"); }
function writeX(X, rows, sheet, fname){ const ws = X.utils.json_to_sheet(rows); ws["!cols"] = Object.keys(rows[0] || {}).map(k => ({ wch: Math.min(60, Math.max(k.length, ...rows.map(r => String(r[k] ?? "").length)) + 2) }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, sheet); X.writeFile(wb, fname); }

/* =============== MENSALIDADES =============== */
async function pgMensalidades(c, ano){
  const E = edita("mensalidades");
  ano = ano || +($("#selAno")?.value) || thisYear();
  const ms = await S.api.select("mensalidades", { gte: { competencia: `${ano}-01-01` }, lte: { competencia: `${ano}-12-01` } });
  const rows = ms.filter(m => S.esc[m.escola_id]).map(m => ({ ...m, _nome: escNome(m.escola_id) })).sort((a, b) => a._nome.localeCompare(b._nome));
  const anos = [thisYear() - 1, thisYear(), thisYear() + 1, S.cfg.ano];
  const pago = somaMes(rows.filter(r => r.status === "pago")), tot = somaMes(rows);
  const hojeComp = today().slice(0, 7) + "-01";
  const atr = rows.filter(r => emAtraso(r, hojeComp));
  c.innerHTML = header("Mensalidades", `${anoSel("selAno", anos, ano)} ${isMaster() ? `<button class="btn sec" id="btHist">🕑 Histórico</button>` : ""} ${E ? `<button class="btn" id="btGerar">Gerar mensalidades</button>` : ""}`) + `
    <div class="kpis"><div class="kpi"><div class="l">Previsto ${ano}</div><div class="v">${brl(tot)}</div><div class="s">${rows.length} lançamentos</div></div>
      <div class="kpi"><div class="l">Recebido</div><div class="v">${brl(pago)}</div><div class="s">${tot ? Math.round(pago / tot * 100) : 0}% do previsto</div></div>
      <div class="kpi"><div class="l">Em atraso</div><div class="v" style="color:var(--bad)">${brl(somaMes(atr))}</div><div class="s">${atr.length} mensalidade(s)</div></div>
      <div class="kpi"><div class="l">Pacotes no ano</div><div class="v">${rows.filter(r => r.ata).length} · ${rows.filter(r => r.esc).length} · ${rows.filter(r => r.guia).length}</div><div class="s">ATA · Escaneamento · Guias</div></div></div>
    <div id="bd"></div>`;
  $("#selAno").onchange = () => pgMensalidades(c, +$("#selAno").value);
  const travas = await carregarTravasMod("mensalidades");
  new Board($("#bd"), {
    travas, podeTravar: isMaster(), onTravar: lista => salvarTravasMod("mensalidades", lista),
    rows, team: S.team, groupBy: r => r.competencia, groupOrder: (a, b) => a.localeCompare(b),
    groupLabel: k => "Mensalidades – " + compLabel(k), lembrarGrupos: true, id: "mensalidades" + ano,
    searchText: r => r._nome,
    columns: [
      { key: "_nome", label: "Escola", type: "name", width: 260 },
      { key: "responsaveis", label: "Responsável", type: "people", width: 100, editable: E },
      ...colsMens(E),
    ],
    onOpen: r => fichaEscola(r.escola_id, "mensalidades"),
    onEdit: salvarMens, onBulkDelete: excluirLote("mensalidades"), afterBulk: () => pgMensalidades(c, ano),
  });
  if ($("#btGerar")) $("#btGerar").onclick = () => gerarMensalidades(ano, () => pgMensalidades(c, ano));
  $("#btHist")?.addEventListener("click", () => abrirHistorico("mensalidades", () => pgMensalidades(c, ano)));
}
function gerarMensalidades(anoAtual, done){
  const md = modal(`<h2>Gerar mensalidades</h2><p class="small muted">Cria os 12 meses de cada escola ativa. Mensalidades que já existem não são alteradas.</p>
    <div class="grid2"><div class="field"><label class="f">Ano</label><input class="in" id="ga" type="number" value="${S.cfg.ano}"></div>
    <div class="field"><label class="f">Valor de quem não teve proposta aprovada</label><select class="in" id="gv"><option value="base">Base do contrato do ano</option><option value="vig">Mensalidade atual do cadastro da escola</option><option value="nao">Não gerar</option></select></div></div>
    <div class="notice info small">Quem teve a proposta <b>aprovada</b> entra com base + pacote, já marcando ATA / Escaneamento / Guia.</div>
    <div style="display:flex;gap:8px"><button class="btn" id="ok">Gerar</button><button class="btn sec" id="cx">Cancelar</button></div><div class="err" id="er"></div>`);
  md.q("#cx").onclick = md.close;
  md.q("#ok").onclick = async () => {
    const ano = +md.q("#ga").value, modo = md.q("#gv").value;
    const cs = Object.fromEntries((await S.api.select("contratos", { eq: { ano } })).map(x => [x.escola_id, x]));
    const novos = [];
    for (const e of S.escolas.filter(x => x.situacao === "ativa")){
      const ct = cs[e.id]; let valor, ata = false, es = false, guia = false;
      if (ct?.proposta_status === "aprovada"){ valor = r2(+ct.honorario + (+ct.pacotes || 0)); ata = ct.ata; es = e.grupo === "B" && ct.scan; guia = ct.guia; }
      else if (modo === "base" && ct?.honorario) valor = +ct.honorario; else if (modo === "vig" && (+e.honorario_ano === ano ? e.honorario : vigente(e))) valor = +e.honorario_ano === ano ? +e.honorario : vigente(e); else continue;
      for (let m = 1; m <= 12; m++) if (naVigencia(e, `${ano}-${String(m).padStart(2, "0")}-01`)) novos.push({ escola_id: e.id, competencia: `${ano}-${String(m).padStart(2, "0")}-01`, valor, ata, esc: es, guia, status: "a_receber", responsaveis: e.responsaveis || [] });
    }
    try { const r = await S.api.upsert("mensalidades", novos, "escola_id,competencia", { ignoreDuplicates: true }); md.close(); toast(`${new Set(novos.map(x => x.escola_id)).size} escolas · ${novos.length} meses processados (respeitando a vigência do contrato)`); done(); }
    catch (err){ md.q("#er").textContent = err.message; }
  };
}

/* =============== COLUNAS COMPARTILHADAS (página do módulo e ficha da escola) =============== */
const colsMens = E => [
  { key: "ata", label: "ATA", type: "check", width: 50, editable: E }, { key: "esc", label: "Esc", type: "check", width: 50, editable: E }, { key: "guia", label: "Guia", type: "check", width: 50, editable: E },
  { key: "cartorio", label: "Cartório", type: "money", width: 90, editable: E },
  { key: "extras", label: "Extras", type: "money", width: 90, editable: E },
  { key: "forma", label: "Forma", type: "status", dict: DICT_FORMA, width: 100, editable: E, clearable: true, battery: false },
  { key: "valor", label: "Mensalidade", type: "money", width: 100, editable: E },
  { key: "_tot", label: "Total do mês", type: "custom", width: 110, fget: r => totMes(r), render: r => `<b>${brl(totMes(r))}</b>` },
  { key: "status", label: "Status", type: "status", dict: ST.mensalidade, width: 120, editable: E },
  { key: "data", label: "Data", type: "date", width: 100, editable: E },
  { key: "obs", label: "Obs.", type: "text", width: 160, editable: E }];
const salvarMens = async (r, key, v) => { const p = { [key]: v }; if (key === "status" && v === "pago" && !r.data){ p.data = today(); r.data = p.data; } await S.api.update("mensalidades", { id: r.id }, p); };
const colsPrest = (prog, E) => prog === "PTRF" ? [
    { key: "quem_presta", label: "Prestação", type: "status", dict: ST.quem, width: 110, editable: E, clearable: true },
    { key: "status", label: "Status", type: "status", dict: ST.prestacao, width: 130, editable: E },
    { key: "prioridade", label: "Prioridade", type: "text", width: 90, editable: E },
    { key: "inicio", label: "Início", type: "date", width: 100, editable: E }, { key: "prazo", label: "Prazo", type: "date", width: 100, editable: E },
    { key: "entregue_em", label: "Entregue em", type: "date", width: 100, editable: E }, { key: "obs", label: "Obs.", type: "text", width: 160, editable: E }]
  : [{ key: "status", label: "Status", type: "status", dict: ST.prestacao, width: 130, editable: E },
    ...MESES.map(mm => ({ key: "m_" + mm, label: mm, type: "status", dict: ST.mes, width: 46, editable: E, clearable: true, battery: false,
      get: r => r.meses?.[mm] || null, set: (r, v) => { r.meses = { ...(r.meses || {}) }; if (v) r.meses[mm] = v; else delete r.meses[mm]; } })),
    { key: "obs", label: "Obs.", type: "text", width: 160, editable: E }];
const salvarPrest = async (r, key, v) => { const p = key.startsWith("m_") ? { meses: r.meses } : { [key]: v }; if (key === "status" && v === "Entregue" && !r.entregue_em){ p.entregue_em = today(); r.entregue_em = p.entregue_em; } await S.api.update("prestacoes", { id: r.id }, p); };
const pddeMini = el => el.querySelectorAll("table.bd .chip").forEach(ch => { if (ch.textContent.length > 12) ch.classList.add("mini"); });
const colsBal = E => { const st = (k, l, d) => ({ key: k, label: l, type: "status", dict: d, width: 120, editable: E, clearable: true });
  return [st("rep1", "1º Repasse", ST.balancete), st("rep2", "2º Repasse", ST.balancete), st("rep3", "3º Repasse", ST.balancete), st("pdde", "PDDE", ST.balancete),
    st("ecd", "ECD", ST.obrigacao), st("ecf", "ECF", ST.obrigacao), { key: "obs", label: "Obs.", type: "text", width: 150, editable: E }]; };
const colsAta = E => { const quem = { FAG: ST.quem.FAG, ESCOLA: ST.quem.ESCOLA };
  return [{ key: "elaboracao", label: "Elaboração", type: "status", dict: quem, width: 100, editable: E, clearable: true },
    { key: "arquivo_status", label: "Arquivo ATA", type: "status", dict: ST.ataArquivo, width: 130, editable: E, clearable: true },
    { key: "documentos_status", label: "Documentos", type: "status", dict: ST.ataDocs, width: 100, editable: E, clearable: true },
    { key: "data_envio", label: "Envio p/ escola", type: "date", width: 110, editable: E },
    { key: "pagamento", label: "Pagamento", type: "status", dict: ST.ataPag, width: 130, editable: E, clearable: true },
    { key: "data_entrada_ata", label: "Entrada ATA", type: "date", width: 105, editable: E }, { key: "data_entrada_termo", label: "Entrada termo", type: "date", width: 105, editable: E },
    { key: "valor_cartorio", label: "Cartório", type: "money", width: 100, editable: E }]; };

/* =============== PRESTAÇÕES =============== */
async function pgPrestacoes(c, prog, ano){
  const E = edita("prestacoes");
  prog = prog || "PTRF"; ano = ano || thisYear();
  const ps = await S.api.select("prestacoes", { eq: { programa: prog, ano } });
  const rows = ps.filter(p => S.esc[p.escola_id]).map(p => ({ ...p, _nome: escNome(p.escola_id) })).sort((a, b) => a._nome.localeCompare(b._nome));
  c.innerHTML = header("Prestações de contas", `<div class="tabs">${["PTRF","PDDE"].map(p => `<button class="tab ${p === prog ? "on" : ""}" data-pg="${p}">${p}</button>`).join("")}</div>
    ${anoSel("selAno", [thisYear() - 1, thisYear(), thisYear() + 1, ano], ano)} ${E ? `<button class="btn" id="btNovo">+ Criar para todas as escolas</button>` : ""}`) + `<div id="bd"></div>`;
  $$("[data-pg]", c).forEach(b => b.onclick = () => pgPrestacoes(c, b.dataset.pg, ano));
  $("#selAno").onchange = () => pgPrestacoes(c, prog, +$("#selAno").value);
  const base = [{ key: "_nome", label: "Escola", type: "name", width: 250 }, { key: "responsaveis", label: "Responsável", type: "people", width: 100, editable: E }];
  const cols = [...base, ...colsPrest(prog, E)];
  new Board($("#bd"), {
    rows, team: S.team, groupBy: r => r.referencia, groupLabel: k => `${prog} ${ano} – ${k}`, searchText: r => r._nome, columns: cols,
    onOpen: r => fichaEscola(r.escola_id, "prestacoes"),
    onEdit: salvarPrest, onBulkDelete: excluirLote("prestacoes"),
    afterRender: el => { if (prog === "PDDE") pddeMini(el); },
  });
  if ($("#btNovo")) $("#btNovo").onclick = () => criarParaTodas("prestacoes", { programa: prog, ano }, prog === "PTRF" ? "Referência (ex.: 3º Repasse)" : "Referência (Básico, Estrutura, Qualidade…)", ref => ({ referencia: ref, status: "Não iniciado" }), "escola_id,ano,programa,referencia", () => pgPrestacoes(c, prog, ano));
}
function criarParaTodas(tabela, fixos, pergunta, extra, conflict, done){
  const md = modal(`<h2>Criar para todas as escolas ativas</h2>${pergunta ? `<div class="field"><label class="f">${pergunta}</label><input class="in" id="ref"></div>` : ""}
    <div class="field"><label class="f">Ano</label><input class="in" id="ano" type="number" value="${fixos.ano}"></div>
    <div style="display:flex;gap:8px"><button class="btn" id="ok">Criar</button><button class="btn sec" id="cx">Cancelar</button></div>`);
  md.q("#cx").onclick = md.close;
  md.q("#ok").onclick = async () => { const ref = md.q("#ref")?.value.trim(); if (pergunta && !ref) return;
    const rows = S.escolas.filter(e => e.situacao === "ativa").map(e => ({ ...fixos, ano: +md.q("#ano").value, escola_id: e.id, responsaveis: e.responsaveis || [], ...extra(ref) }));
    await S.api.upsert(tabela, rows, conflict, { ignoreDuplicates: true }); md.close(); toast("Criado"); done(); };
}

/* =============== CONTÁBIL / ATA =============== */
async function pgContabil(c, ano){
  const E = edita("contabil");
  ano = ano || thisYear();
  const bs = await S.api.select("balancetes", { eq: { ano } });
  const rows = bs.filter(b => S.esc[b.escola_id]).map(b => ({ ...b, _nome: escNome(b.escola_id) })).sort((a, b) => a._nome.localeCompare(b._nome));
  const nArq = await contarArquivos();
  c.innerHTML = header("Contábil — balancetes e obrigações", `${anoSel("selAno", [thisYear() - 1, thisYear(), thisYear() + 1, ano], ano)} ${E ? `<button class="btn" id="btNovo">+ Criar ano para todas</button>` : ""}`) + `<div id="bd"></div>`;
  $("#selAno").onchange = () => pgContabil(c, +$("#selAno").value);
  new Board($("#bd"), { rows, team: S.team, groupLabel: () => `Balancete ${ano}`, groupBy: () => ano, searchText: r => r._nome,
    columns: [{ key: "_nome", label: "Escola", type: "name", width: 250, sub: subAnexo(nArq, ano, "Balancete") }, { key: "responsaveis", label: "Responsável", type: "people", width: 100, editable: E }, ...colsBal(E)],
    onOpen: r => fichaEscola(r.escola_id, "contabil"), onEdit: (r, k, v) => S.api.update("balancetes", { id: r.id }, { [k]: v }), onBulkDelete: excluirLote("balancetes"),
    afterRender: el => ligarAnexos(el, () => pgContabil(c, ano)) });
  if ($("#btNovo")) $("#btNovo").onclick = () => criarParaTodas("balancetes", { ano }, null, () => ({ rep1: "Não iniciado", rep2: "Não iniciado", rep3: "Não iniciado", pdde: "Não iniciado" }), "escola_id,ano", () => pgContabil(c, ano));
}
/* =============== ATA BIENAL: formulários do portal + controle anual =============== */
let abaAtas = "form";
async function pgAtas(c, ano){
  const abas = `<div class="tabs"><button class="tab ${abaAtas === "form" ? "on" : ""}" data-ab="form">Formulários do portal</button><button class="tab ${abaAtas === "ctrl" ? "on" : ""}" data-ab="ctrl">Controle por ano</button></div>`;
  if (abaAtas === "form") await pgAtasForm(c, abas); else await pgAtasCtrl(c, ano, abas);
  $$("[data-ab]", c).forEach(b => b.onclick = () => { abaAtas = b.dataset.ab; pgAtas(c); });
}
async function pgAtasCtrl(c, ano, abas = ""){
  const E = edita("atas");
  const all = await S.api.select("atas");
  const anos = [...new Set(all.map(a => a.ano))]; ano = ano || Math.max(...anos, thisYear() - 1);
  const rows = all.filter(a => a.ano === ano && S.esc[a.escola_id]).map(a => ({ ...a, _nome: escNome(a.escola_id) })).sort((a, b) => a._nome.localeCompare(b._nome));
  const nArq = await contarArquivos();
  c.innerHTML = header("ATA Bienal", `${abas} ${anoSel("selAno", [...anos, thisYear(), thisYear() + 1], ano)} ${E ? `<button class="btn" id="btNovo">+ Criar ano para todas</button>` : ""}`) + `<div id="bd"></div>`;
  $("#selAno").onchange = () => pgAtas(c, +$("#selAno").value);
  new Board($("#bd"), { rows, groupBy: () => ano, groupLabel: () => `Escolas – ${ano}`, searchText: r => r._nome,
    columns: [{ key: "_nome", label: "Escola", type: "name", width: 250, sub: subAnexo(nArq, ano, "Recibo de cartório") }, ...colsAta(E)],
    onOpen: r => fichaEscola(r.escola_id, "contabil"), onEdit: (r, k, v) => S.api.update("atas", { id: r.id }, { [k]: v }), onBulkDelete: excluirLote("atas"),
    afterRender: el => ligarAnexos(el, () => pgAtas(c, ano)) });
  if ($("#btNovo")) $("#btNovo").onclick = () => criarParaTodas("atas", { ano: thisYear() + 1 }, null, () => ({ arquivo_status: "Não recebido", documentos_status: "Não feito" }), "escola_id,ano", () => pgAtas(c));
}

/* ---------- formulários da ATA Bienal que as APMs preenchem no portal ---------- */
async function campanhaAta(){ return (await S.api.select("config", { eq: { chave: "campanha_ata" } }).catch(() => []))[0]?.valor || { ciclo: "2027-2029", gestao: "2027/2029", inicio: "2027-05-01", fim: "2029-04-30", posse: "2027-05-01", aberto: true }; }
async function modelosAta(){ return (await S.api.select("config", { eq: { chave: "modelos_ata" } }).catch(() => []))[0]?.valor || {}; }
async function pgAtasForm(c, abas){
  const E = edita("atas"), camp = await campanhaAta();
  const xs = await S.api.select("ata_eleicoes", { eq: { tipo: "bienal", ciclo: camp.ciclo } }).catch(() => []);
  const por = Object.fromEntries(xs.map(x => [x.escola_id, x]));
  const rows = S.escolas.filter(e => e.situacao === "ativa").map(e => { const x = por[e.id];
    return { id: e.id, _x: x, _nome: e.nome, cartorio: e.cartorio || null, status: x?.status || "pendente", rascunho_em: x?.rascunho_em?.slice(0, 10) || null, enviada_em: x?.enviada_em?.slice(0, 10) || null, decidido_em: x?.decidido_em?.slice(0, 10) || null }; });
  const n = s => rows.filter(r => r.status === s).length, semCart = rows.filter(r => !r.cartorio).length;
  const mods = await modelosAta(), faltaMod = ATA.DOCS.flatMap(([k]) => ["Normal", "8Cartorio"].map(cj => `${cj}_${k}`)).filter(k => !mods[k]).length;
  c.innerHTML = header("ATA Bienal", abas) + `
    <div class="kpis"><div class="kpi"><div class="l">Gestão</div><div class="v">${esc(camp.gestao)}</div><div class="s">posse em ${fmtDate(camp.posse)} · ${camp.aberto ? "portal recebendo" : "portal fechado"}</div></div>
      <div class="kpi"><div class="l">Aguardando revisão</div><div class="v" style="color:var(--warn)">${n("enviada")}</div><div class="s">ajuste pedido: ${n("ajuste")}</div></div>
      <div class="kpi"><div class="l">Aprovadas</div><div class="v" style="color:var(--ok)">${n("aprovada")}</div><div class="s">de ${rows.length} escolas ativas</div></div>
      <div class="kpi"><div class="l">Não enviaram</div><div class="v">${n("pendente")}</div><div class="s">${rows.filter(r => r.status === "pendente" && r.rascunho_em).length} com rascunho em andamento</div><div class="s">${semCart ? `<b style="color:var(--bad)">${semCart} sem cartório cadastrado</b>` : "todas com cartório"}</div></div></div>
    ${semCart ? `<div class="notice warn small">As escolas sem <b>Cartório (RCPJ)</b> não conseguem preencher a ATA no portal. Preencha a coluna Cartório aqui ou em Escolas.</div>` : ""}
    ${faltaMod ? `<div class="notice warn small">Faltam <b>${faltaMod} de 12 modelos</b> da ATA. Envie em <a href="#/config">Configurações → Modelos da ATA Bienal</a> para poder gerar os documentos.</div>` : ""}
    <div id="bd"></div>`;
  const order = ["enviada", "ajuste", "pendente", "aprovada", "recusada"];
  new Board($("#bd"), { rows, id: "ata_form", team: S.team, groupBy: r => r.status, groupOrder: (a, b) => order.indexOf(a) - order.indexOf(b), groupLabel: k => ST.ataForm[k]?.label || k, groupColor: k => ST.ataForm[k]?.color,
    searchText: r => r._nome,
    columns: [
      { key: "_nome", label: "Escola", type: "name", width: 270 },
      { key: "cartorio", label: "Cartório (RCPJ)", type: "status", dict: ST.cartorio, width: 120, editable: edita("escolas"), clearable: true, battery: false },
      { key: "status", label: "Formulário", type: "status", dict: ST.ataForm, width: 140 },
      { key: "rascunho_em", label: "Rascunho salvo", type: "date", width: 110 },
      { key: "enviada_em", label: "Enviada em", type: "date", width: 100 },
      { key: "decidido_em", label: "Decisão", type: "date", width: 100 },
      { key: "acoes", label: "", type: "custom", width: 190, render: r => `${r._x && r.status !== "pendente" ? `<button class="btn sm" data-ana="${r.id}">${r.status === "enviada" && E ? "Revisar" : "Ver"}</button>` : ""} <button class="btn sm sec" data-waata="${r.id}" title="Mensagem pronta para WhatsApp">💬</button>` },
    ],
    onOpen: r => fichaEscola(r.id, "contabil"),
    onEdit: async (r, k, v) => { await S.api.update("escolas", { id: r.id }, { cartorio: v }); S.esc[r.id].cartorio = v; },
    afterRender: el => {
      $$("[data-ana]", el).forEach(b => b.onclick = () => { const r = rows.find(x => x.id === b.dataset.ana); analisarAta(r._x, () => pgAtas(c)); });
      $$("[data-waata]", el).forEach(b => b.onclick = ev => { ev.stopPropagation(); const r = rows.find(x => x.id === b.dataset.waata); msgAta(S.esc[r.id], r._x, camp); });
    } });
}
function msgAta(e, x, camp){
  if (!e.chave) return toast("Esta escola ainda não tem chave do portal (gere na ficha da escola).");
  const st = x?.status || "pendente";
  const t = st === "aprovada"
    ? `Olá! Aqui é a FAG Serviços Contábeis. 😊\n\nA *ATA Bienal ${camp.gestao}* da *APM ${e.nome}* foi *aprovada* e os documentos já estão prontos no Portal da Escola, com os dados preenchidos:\n\n• Edital de Convocação\n• Lista de Presença\n• Ata da Assembleia\n• Termo de Posse\n• Requerimentos ao Cartório\n\nNo portal, abra a aba *ATA*, baixe os documentos e veja as orientações do seu cartório antes de levar para registro.${acessoTxt(e)}${ASS}`
    : st === "ajuste"
    ? `Olá! Aqui é a FAG Serviços Contábeis.\n\nConferimos a *ATA Bienal ${camp.gestao}* da *APM ${e.nome}* e precisamos de um ajuste:\n\n📌 ${x.obs_fag || ""}\n\nÉ só abrir a aba *ATA* no portal, corrigir e enviar de novo.${acessoTxt(e)}${ASS}`
    : `Olá! Aqui é a FAG Serviços Contábeis. 😊\n\nJá está disponível no Portal da Escola o formulário da *ATA Bienal – gestão ${camp.gestao}* da *APM ${e.nome}*.\n\nPreencha os dados da assembleia e dos membros eleitos (Diretoria Executiva e Conselho Fiscal). O CPF de cada membro é conferido na Receita Federal e o endereço pelo CEP. Depois que a FAG revisar, os documentos (Edital, Lista de Presença, Ata, Termo de Posse e Requerimentos ao Cartório) aparecem prontos para baixar.\n\n⚠️ O nome da escola deve ser *igual ao Estatuto*, sem abreviar.${acessoTxt(e)}${ASS}`;
  return mensagemWhats(st === "aprovada" ? "ATA aprovada – documentos prontos" : st === "ajuste" ? "ATA – ajuste pedido" : "ATA Bienal disponível", t, e.id);
}
const SIT_CPF = r => !r ? `<span class="muted small">–</span>` : r.situacao === "regular" ? (r.nascConfere === false ? `<span class="tag" style="background:#fdebe7">regular, nasc. não confere</span>` : `<span class="tag" style="background:#e9f6e2">regular</span>`)
  : r.situacao === "nao_verificado" ? `<span class="tag" style="background:#fff4dc">não consultado</span>` : r.situacao === "indisponivel" ? `<span class="tag" style="background:#fff4dc">Receita fora do ar no envio</span>` : `<span class="tag" style="background:#fdebe7">${esc(r.descricao || r.situacao)}</span>`;
async function analisarAta(x, done){
  const e = S.esc[x.escola_id], camp = await campanhaAta(), d = x.dados || {}, m = edita("atas");
  const cart = x.cartorio || e.cartorio, CS = [...ATA.cargos(cart), "PANT"];
  const nomeCrm = e.nome, nomeEst = d.nome_estatuto || "";
  const ea = d.endereco || {}, chk = x.checagens || {};
  const linha = c => { const p = d.membros?.[c] || {}, cep = chk.cep?.[c];
    return `<tr><td><b>${esc(ATA.ROTULO[c])}</b></td><td>${esc(p.nome || "")}<div class="small muted">${esc(p.email || "")}</div></td><td class="mono" style="white-space:nowrap">${esc(p.cpf || "")}<div>${SIT_CPF(chk.cpf?.[c])}</div></td>
      <td class="small">${p.doc_tipo === "cin" ? "CIN (RG-CPF)" : esc(`RG ${p.rg || ""} ${p.orgao_rg || ""}`)}<br>nasc. ${fmtDate(p.nascimento)}${p.estrangeiro ? `<br><b>Estrangeiro: ${esc(p.nacionalidade || "")}</b>` : ""}</td>
      <td class="small">${esc((ATA.ESTADOS.find(([k]) => k === p.estado_civil) || ["", ""])[1])}${c !== "PANT" ? `<br>${esc((ATA.VINCULOS.find(([k]) => k === p.vinculo) || ["", ""])[1])}` : ""}</td>
      <td class="small">${esc(ATA.enderecoTxt(p))} – ${esc(p.bairro || "")}<br>${esc(p.cep || "")} ${esc(p.cidade || "")}/${esc(p.uf || "")} ${cep ? (cep.ok ? "✔" : `<b style="color:var(--bad)">${esc(cep.erro || "")}</b>`) : ""}</td></tr>`; };
  const anexos = (x.anexos || []).map(a => `<button class="btn sec sm" data-apath="${esc(a.path)}">📎 ${esc(a.nome)}</button>`).join(" ");
  const md = modal(`<div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><h2>ATA Bienal ${esc(camp.gestao)} – ${esc(e.nome)}</h2>${chip(ST.ataForm, x.status)}</div>
    ${!cart ? `<div class="notice bad small">Escola sem cartório cadastrado: preencha antes de aprovar.</div>` : x.cartorio && e.cartorio && x.cartorio !== e.cartorio ? `<div class="notice warn small">O cartório mudou depois do envio (enviado como ${esc(x.cartorio)}, agora ${esc(e.cartorio)}). Os documentos usam o <b>${esc(e.cartorio)}</b>.</div>` : ""}
    ${chk.receita === false ? `<div class="notice warn small">A consulta de CPF na Receita ainda não está ligada: os CPFs foram conferidos só pelos dígitos. Confira a situação cadastral antes de aprovar.</div>` : ""}
    <table class="summary" style="width:100%;margin-bottom:8px">
      <tr><td class="muted" style="width:210px">Nome conforme Estatuto</td><td><b style="font-size:15px">${esc(nomeEst)}</b>${nomeEst && nomeEst.toUpperCase() !== nomeCrm.toUpperCase() ? `<div class="small muted">no CRM: ${esc(nomeCrm)}</div>` : ""}</td></tr>
      <tr><td class="muted">Cartório · DRE</td><td>${esc(cart || "–")} Oficial · DRE ${esc(d.dre || "–")}</td></tr>
      <tr><td class="muted">Sede da APM</td><td>${esc(ATA.enderecoTxt(ea))} – ${esc(ea.bairro || "")} – CEP ${esc(ea.cep || "")} ${esc(ea.cidade || "")}/${esc(ea.uf || "")} ${chk.cep?.APM ? (chk.cep.APM.ok ? "✔" : `<b style="color:var(--bad)">${esc(chk.cep.APM.erro || "")}</b>`) : ""}</td></tr>
      <tr><td class="muted">Edital · Assembleia</td><td>${fmtDate(d.data_edital)} · ${fmtDate(d.data_assembleia)} às ${esc(d.hora1 || "")} (2ª chamada ${esc(d.hora2 || "")})</td></tr>
      <tr><td class="muted">Secretário(a) atual</td><td>${esc(d.SANT_NOME || "")}</td></tr>
      <tr><td class="muted">Enviada</td><td>${fmtDate(x.enviada_em)} por ${esc(x.enviada_por || "escola")} · ${x.envios || 1} envio(s)</td></tr></table>
    <div style="overflow:auto;max-height:46vh;border:1px solid var(--line);border-radius:10px"><table class="bd" style="font-size:12.5px"><thead><tr><th>Cargo</th><th>Nome</th><th>CPF / Receita</th><th>Documento</th><th>Estado civil · vínculo</th><th>Endereço / CEP</th></tr></thead>
      <tbody>${CS.map(linha).join("")}</tbody></table></div>
    ${anexos ? `<div style="margin-top:8px"><b class="small">Anexos da escola:</b> ${anexos}</div>` : ""}
    <div id="docsAta"></div>
    ${x.obs_fag && x.status !== "aprovada" ? `<div class="notice info small"><b>Última mensagem da FAG:</b> ${esc(x.obs_fag)}</div>` : ""}
    ${m && x.status !== "aprovada" ? `<div class="field" style="margin-top:12px"><label class="f">Mensagem para a escola (obrigatória para ajuste ou recusa)</label><textarea class="in" id="ob" rows="2">${esc(x.obs_fag || "")}</textarea></div>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      ${m && x.status !== "aprovada" ? `<button class="btn ok" data-d="aprovada">✅ Aprovar e liberar para a escola</button><button class="btn warn" data-d="ajuste">Pedir ajuste</button><button class="btn bad" data-d="recusada">Recusar</button>` : ""}
      ${m && x.status === "aprovada" ? `<button class="btn sec" id="reab">Reabrir para a escola</button>` : ""}
      <button class="btn sec" id="wa">💬 Mensagem</button><span style="flex:1"></span><button class="btn sec" id="cx">Fechar</button></div>`, { wide: true });
  md.q("#cx").onclick = md.close;
  ligarDocsAta(md, x, false, camp, m && !!x.dados);
  md.q("#wa").onclick = () => msgAta(e, x, camp);
  md.querySelectorAll("[data-apath]").forEach(b => b.onclick = async () => window.open(await S.api.files.url(b.dataset.apath), "_blank"));
  md.querySelectorAll("[data-d]").forEach(b => b.onclick = async () => {
    const st = b.dataset.d, ob = md.q("#ob")?.value.trim() || "";
    if (st !== "aprovada" && !ob) return toast("Escreva a mensagem para a escola.");
    if (st === "aprovada" && !cart) return toast("Cadastre o cartório da escola antes de aprovar.");
    const ruins = CS.filter(c => ["irregular", "invalido"].includes(chk.cpf?.[c]?.situacao));
    if (st === "aprovada" && ruins.length && !confirm(`Há CPF com problema (${ruins.map(c => ATA.ROTULO[c]).join(", ")}). Aprovar mesmo assim?`)) return;
    if (st === "aprovada" && !podeAprovarDocs(x)) return;
    b.disabled = true;
    try {
      if (st === "aprovada") await aposAprovarAta(x, false, camp);
      await pendenciaAtaDecidida(x, st);
      await S.api.update("ata_eleicoes", { id: x.id }, { status: st, obs_fag: ob || null, decidido_em: new Date().toISOString(), decidido_por: S.me.nome });
      x.status = st; x.obs_fag = ob;
      audit("ata_" + st, "ata_eleicoes", x.id);
      md.close(); toast(st === "aprovada" ? "ATA aprovada: documentos liberados para a escola" : "Decisão registrada"); done?.();
      if (st !== "recusada" && confirm("Abrir a mensagem pronta para avisar a escola pelo WhatsApp?")) msgAta(e, x, camp);
    } catch (err){ toast("Erro: " + err.message); b.disabled = false; }
  });
  md.q("#reab")?.addEventListener("click", async () => { if (!confirm("Reabrir a ATA para a escola corrigir e enviar de novo? Os documentos gerados ficam guardados nos Arquivos.")) return;
    await S.api.update("ata_eleicoes", { id: x.id }, { status: "ajuste", obs_fag: "A FAG reabriu a ATA para correção." }); md.close(); done?.(); });
}
// gera os 6 documentos (Word) com o modelo do cartório da escola e guarda nos Arquivos da escola
async function gerarDocsAta(x, camp){
  const e = S.esc[x.escola_id], cart = e.cartorio || x.cartorio; if (!cart) throw new Error("escola sem cartório cadastrado");
  const mods = await modelosAta(), conj = ATA.conjuntoModelos(cart);
  const faltam = ATA.DOCS.filter(([k]) => !mods[`${conj}_${k}`]).map(([, l]) => l);
  if (faltam.length) throw new Error(`faltam modelos (${conj === "8Cartorio" ? "8º Cartório" : "cartórios normais"}): ${faltam.join(", ")}. Envie em Configurações.`);
  toast("Gerando os documentos…");
  const docs = await montarDocs(ATA.DOCS, k => mods[`${conj}_${k}`], ATA.dadosAta(x.dados || {}, { escola: e, campanha: camp, cartorio: cart }), (k, rot) => `${k.slice(0, 1)} - ${rot} - ${e.nome}.docx`);
  const ts = Date.now(), arqs = [], tipo = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  for (const { k, rot, nome, blob } of docs){
    const path = `${e.id}/atas/${camp.ciclo}/doc_${k}_${ts}.docx`;
    await S.api.files.upload(path, new File([blob], nome, { type: tipo }));
    await S.api.insert("escola_arquivos", { escola_id: e.id, categoria: "ATA", ano: +String(camp.ciclo).slice(0, 4) || null, descricao: `ATA Bienal ${camp.gestao} – ${rot}`, nome, path, tipo, tamanho: blob.size, enviado_por: S.me.nome }).catch(() => {});
    arqs.push({ nome, path, em: new Date().toISOString() });
  }
  for (const a of x.arquivos || []){ try { await S.api.files.remove(a.path); } catch {} try { await S.api.remove("escola_arquivos", { path: a.path }); } catch {} }
  await S.api.update("ata_eleicoes", { id: x.id }, { arquivos: arqs, cartorio: cart }); x.arquivos = arqs;
  audit("ata_documentos", "ata_eleicoes", x.id, { arquivos: arqs.map(a => a.nome) });
}
async function ligarModelosAta(){
  const box = $("#ataMods"); if (!box) return;
  const pinta = async () => {
    const mods = await modelosAta(), camp = await campanhaAta();
    box.innerHTML = `<div class="grid4" style="margin-bottom:10px">
        <div class="field"><label class="f">Gestão</label><input class="in" id="aGest" value="${esc(camp.gestao)}"></div>
        <div class="field"><label class="f">Posse / início do mandato</label><input class="in" type="date" id="aIni" value="${esc(camp.inicio)}"></div>
        <div class="field"><label class="f">Fim do mandato</label><input class="in" type="date" id="aFim" value="${esc(camp.fim)}"></div>
        <div class="field"><label class="f">Portal recebendo ATAs</label><select class="in" id="aAb"><option value="1">Sim</option><option value="0" ${camp.aberto ? "" : "selected"}>Não (encerrado)</option></select></div></div>
      ${isMaster() ? `<button class="btn sm" id="aSv">Salvar campanha da ATA</button>` : ""}
      ${[["ATA Bienal", ATA.DOCS, ""], ["ATA de Vacância", ATA.DOCS_VAC, "Vac_"]].map(([tit, DOCS, pre]) => `
      <table class="bd" style="margin-top:12px;font-size:13px"><thead><tr><th>${tit}</th><th>Cartórios normais</th><th>8º Cartório</th></tr></thead><tbody>
      ${DOCS.map(([k, l]) => `<tr><td>${esc(l)}</td>${["Normal", "8Cartorio"].map(cj => { const m = mods[`${pre}${cj}_${k}`]; return `<td>${m ? `✅ <a href="#" data-mpath="${esc(m.path)}">${esc(m.nome)}</a><div class="small muted">${fmtDate(m.enviado_em)} · ${esc(m.enviado_por || "")}</div>` : `<span style="color:var(--bad)">falta</span>`}</td>`; }).join("")}</tr>`).join("")}</tbody></table>`).join("")}`;
    box.querySelectorAll("[data-mpath]").forEach(a => a.onclick = async ev => { ev.preventDefault(); window.open(await S.api.files.url(a.dataset.mpath), "_blank"); });
    box.querySelector("#aSv")?.addEventListener("click", async () => {
      const ini = $("#aIni").value, fim = $("#aFim").value;
      if (!ini || !fim || fim <= ini) return toast("Confira as datas do mandato.");
      const v = { ...camp, gestao: $("#aGest").value.trim(), inicio: ini, posse: ini, fim, ciclo: `${ini.slice(0, 4)}-${fim.slice(0, 4)}`, aberto: $("#aAb").value === "1" };
      await S.api.upsert("config", [{ chave: "campanha_ata", valor: v }], "chave"); toast("Campanha da ATA salva"); pinta(); });
  };
  pinta();
  const up = $("#ataModUp"); if (up) up.onchange = async ev => {
    const fs = [...ev.target.files]; ev.target.value = ""; if (!fs.length) return;
    if (!ATA.DOCS_VAC) return toast("O CRM foi atualizado: recarregue a página (Ctrl+Shift+R) e envie de novo.");
    toast(`Enviando ${fs.length} modelo(s)…`);
    try {
    const mods = await modelosAta(); const ok = [], ruins = [];
    for (const f of fs){
      const mt = f.name.match(/ATA_(Bienal|Vacancia)_(Normal|8Cartorio)_(\d)_/i), vac = mt && /^vac/i.test(mt[1]), doc = mt && (vac ? ATA.DOCS_VAC : ATA.DOCS)[+mt[3] - 1];
      if (!/\.docx$/i.test(f.name) || !doc){ ruins.push(f.name); continue; }
      const conj = /^8/i.test(mt[2]) ? "8Cartorio" : "Normal", chave = `${vac ? "Vac_" : ""}${conj}_${doc[0]}`, path = `modelos/ata/${chave}_${Date.now()}.docx`;
      await S.api.files.upload(path, f);
      if (mods[chave]?.path) try { await S.api.files.remove(mods[chave].path); } catch {}
      mods[chave] = { path, nome: f.name, enviado_em: new Date().toISOString(), enviado_por: S.me.nome }; ok.push(f.name);
    }
    if (ok.length){ await S.api.upsert("config", [{ chave: "modelos_ata", valor: mods }], "chave"); audit("modelos_ata", "config", null, { arquivos: ok }); }
    toast(`${ok.length} modelo(s) salvo(s)` + (ruins.length ? ` · não reconhecidos: ${ruins.join(", ")}` : "")); pinta();
    } catch (err){ console.error(err); toast("Erro ao enviar os modelos: " + (err?.message || err)); pinta(); }
  };
}

/* =============== ATA DE VACÂNCIA: a FAG libera para a escola quando um cargo fica vago =============== */
async function pgVacancia(c){
  const E = edita("vacancia");
  const xs = (await S.api.select("ata_eleicoes", { eq: { tipo: "vacancia" } }).catch(() => [])).filter(x => S.esc[x.escola_id]);
  const rows = xs.map(x => { const e = S.esc[x.escola_id], d = x.dados || x.rascunho || {};
    return { id: x.id, _x: x, escola_id: x.escola_id, _nome: e.nome, cartorio: e.cartorio || null, status: x.status, criado_em: String(x.criado_em || "").slice(0, 10) || null,
      _cargos: (d.saidas || []).map(s => ATA.CARGO_ATA[s.cargo]).filter(Boolean).join(", "), rascunho_em: x.rascunho_em?.slice(0, 10) || null, enviada_em: x.enviada_em?.slice(0, 10) || null, decidido_em: x.decidido_em?.slice(0, 10) || null }; })
    .sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
  const n = s => rows.filter(r => r.status === s).length;
  const mods = await modelosAta(), faltaMod = ATA.DOCS_VAC.flatMap(([k]) => ["Normal", "8Cartorio"].map(cj => `Vac_${cj}_${k}`)).filter(k => !mods[k]).length;
  c.innerHTML = header("ATA de Vacância", E ? `<button class="btn" id="btLib">+ Liberar ATA de Vacância</button>` : "") + `
    <p class="small muted" style="margin-top:-6px">Quando um membro da Diretoria ou do Conselho Fiscal sai antes do fim do mandato (renúncia, mudança, destituição), libere a ATA de Vacância para a escola. Ela aparece no portal, a escola informa quem saiu e quem foi eleito (CPF na Receita e CEP conferidos), a FAG revisa e os documentos saem prontos.</p>
    <div class="kpis"><div class="kpi"><div class="l">Aguardando revisão</div><div class="v" style="color:var(--warn)">${n("enviada")}</div><div class="s">ajuste pedido: ${n("ajuste")}</div></div>
      <div class="kpi"><div class="l">Liberadas, sem envio</div><div class="v">${n("pendente")}</div><div class="s">${rows.filter(r => r.status === "pendente" && r.rascunho_em).length} com rascunho em andamento</div></div>
      <div class="kpi"><div class="l">Aprovadas</div><div class="v" style="color:var(--ok)">${n("aprovada")}</div><div class="s">${rows.length} no total</div></div></div>
    ${faltaMod ? `<div class="notice warn small">Faltam <b>${faltaMod} de 10 modelos</b> da ATA de Vacância. Envie em <a href="#/config">Configurações → Modelos da ATA</a> para poder gerar os documentos.</div>` : ""}
    <div id="bd"></div>`;
  const order = ["enviada", "ajuste", "pendente", "aprovada", "recusada"];
  new Board($("#bd"), { rows, id: "ata_vac", team: S.team, groupBy: r => r.status, groupOrder: (a, b) => order.indexOf(a) - order.indexOf(b), groupLabel: k => ST.ataForm[k]?.label || k, groupColor: k => ST.ataForm[k]?.color,
    searchText: r => r._nome + " " + r._cargos,
    columns: [
      { key: "_nome", label: "Escola", type: "name", width: 250 },
      { key: "cartorio", label: "Cartório (RCPJ)", type: "status", dict: ST.cartorio, width: 120, editable: edita("escolas"), clearable: true, battery: false },
      { key: "status", label: "Formulário", type: "status", dict: ST.ataForm, width: 140 },
      { key: "_cargos", label: "Cargos vagos", type: "text", width: 200 },
      { key: "criado_em", label: "Liberada em", type: "date", width: 100 },
      { key: "rascunho_em", label: "Rascunho", type: "date", width: 100 },
      { key: "enviada_em", label: "Enviada em", type: "date", width: 100 },
      { key: "decidido_em", label: "Decisão", type: "date", width: 100 },
      { key: "acoes", label: "", type: "custom", width: 170, render: r => `${r.status !== "pendente" ? `<button class="btn sm" data-ana="${r.id}">${r.status === "enviada" && E ? "Revisar" : "Ver"}</button>` : ""} <button class="btn sm sec" data-wa="${r.id}" title="Mensagem pronta para WhatsApp">💬</button>` },
    ],
    onOpen: r => fichaEscola(r.escola_id, "contabil"),
    onEdit: async (r, k, v) => { await S.api.update("escolas", { id: r.escola_id }, { cartorio: v }); S.esc[r.escola_id].cartorio = v; },
    onBulkDelete: excluirLote("ata_eleicoes"),
    afterRender: el => {
      $$("[data-ana]", el).forEach(b => b.onclick = () => analisarVac(rows.find(x => x.id === b.dataset.ana)._x, () => pgVacancia(c)));
      $$("[data-wa]", el).forEach(b => b.onclick = ev => { ev.stopPropagation(); const r = rows.find(x => x.id === b.dataset.wa); msgVac(S.esc[r.escola_id], r._x); });
    } });
  $("#btLib")?.addEventListener("click", () => liberarVac(() => pgVacancia(c)));
}
function liberarVac(done){
  const ativas = S.escolas.filter(e => e.situacao === "ativa").sort((a, b) => a.nome.localeCompare(b.nome));
  const md = modal(`<h2>Liberar ATA de Vacância</h2><p class="small muted">A escola passa a ver a aba <b>ATA Vacância</b> no portal para preencher.</p>
    <div class="field"><label class="f">Escola</label><input class="in" id="vEsc" list="vEscL" placeholder="Digite o nome da escola"><datalist id="vEscL">${ativas.map(e => `<option value="${esc(e.nome)}">`).join("")}</datalist></div>
    <div id="vInfo" class="small"></div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn ok" id="vOk">Liberar</button><span style="flex:1"></span><button class="btn sec" id="vCx">Cancelar</button></div>`);
  md.q("#vCx").onclick = md.close;
  const achar = () => ativas.find(e => e.nome === md.q("#vEsc").value.trim());
  md.q("#vEsc").oninput = () => { const e = achar(); md.q("#vInfo").innerHTML = !e ? "" : !e.chave ? `<span style="color:var(--bad)">Esta escola não tem chave do portal: gere na ficha da escola.</span>` : !e.cartorio ? `<span style="color:var(--warn)">Escola sem cartório cadastrado: a escola só consegue preencher depois que o cartório for informado.</span>` : `Cartório: <b>${esc(e.cartorio)}</b>`; };
  md.q("#vOk").onclick = async () => {
    const e = achar(); if (!e) return toast("Escolha a escola da lista.");
    const ab = (await S.api.select("ata_eleicoes", { eq: { escola_id: e.id, tipo: "vacancia" } }).catch(() => [])).filter(x => ["pendente", "enviada", "ajuste"].includes(x.status));
    if (ab.length && !confirm("Esta escola já tem uma ATA de Vacância em aberto. Liberar outra mesmo assim?")) return;
    const hoje = new Date().toISOString().slice(0, 10), ciclo = `VAC-${hoje}-${Math.random().toString(36).slice(2, 6)}`;
    const [x] = await S.api.insert("ata_eleicoes", { escola_id: e.id, tipo: "vacancia", ciclo, status: "pendente", cartorio: e.cartorio || null, criado_em: new Date().toISOString(), envios: 0, anexos: [], arquivos: [] });
    audit("ata_vacancia_liberada", "ata_eleicoes", x?.id || null);
    md.close(); toast("ATA de Vacância liberada no portal"); done?.();
    if (confirm("Abrir a mensagem pronta para avisar a escola pelo WhatsApp?")) msgVac(e, { status: "pendente" });
  };
}
function msgVac(e, x){
  if (!e.chave) return toast("Esta escola ainda não tem chave do portal (gere na ficha da escola).");
  const st = x?.status || "pendente";
  const t = st === "aprovada"
    ? `Olá! Aqui é a FAG Serviços Contábeis. 😊\n\nA *ATA de Vacância* da *APM ${e.nome}* foi *aprovada* e os documentos já estão prontos no Portal da Escola, com os dados preenchidos:\n\n• Edital de Convocação\n• Lista de Presença\n• Ata da Assembleia\n• Termo de Posse\n• Requerimento ao Cartório\n\nNo portal, abra a aba *ATA Vacância*, baixe os documentos e veja as orientações do seu cartório antes de levar para registro.${acessoTxt(e)}${ASS}`
    : st === "ajuste"
    ? `Olá! Aqui é a FAG Serviços Contábeis.\n\nConferimos a *ATA de Vacância* da *APM ${e.nome}* e precisamos de um ajuste:\n\n📌 ${x.obs_fag || ""}\n\nÉ só abrir a aba *ATA Vacância* no portal, corrigir e enviar de novo.${acessoTxt(e)}${ASS}`
    : `Olá! Aqui é a FAG Serviços Contábeis. 😊\n\nLiberamos no Portal da Escola o formulário da *ATA de Vacância* da *APM ${e.nome}*.\n\nNa aba *ATA Vacância*, informe os cargos que ficaram vagos (renúncia, mudança ou destituição), quem foi eleito para cada um e a composição da APM depois da eleição. O CPF dos eleitos é conferido na Receita Federal e o endereço pelo CEP. Depois que a FAG revisar, os documentos aparecem prontos para baixar.\n\n⚠️ O nome da escola deve ser *igual ao Estatuto*, sem abreviar.${acessoTxt(e)}${ASS}`;
  return mensagemWhats(st === "aprovada" ? "ATA de Vacância aprovada" : st === "ajuste" ? "ATA de Vacância – ajuste" : "ATA de Vacância liberada", t, e.id);
}
async function analisarVac(x, done){
  const e = S.esc[x.escola_id], d = x.dados || {}, m = edita("vacancia"), cart = e.cartorio || x.cartorio;
  const saidas = d.saidas || [], vagos = saidas.map(s => s.cargo), chk = x.checagens || {}, ea = d.endereco || {};
  const g = ATA.gestaoDe(d.data_assembleia);
  const linha = c => { const p = d.membros?.[c] || {}, cep = chk.cep?.[c];
    return `<tr><td><b>${esc(c === "PANT" ? "Presidente (conduz)" : ATA.CARGO_ATA[c])}</b></td><td>${esc(p.nome || "")}<div class="small muted">${esc(p.email || "")}</div></td><td class="mono" style="white-space:nowrap">${esc(p.cpf || "")}<div>${SIT_CPF(chk.cpf?.[c])}</div></td>
      <td class="small">${p.doc_tipo === "cin" ? "CIN (RG-CPF)" : esc(`RG ${p.rg || ""} ${p.orgao_rg || ""}`)}<br>nasc. ${fmtDate(p.nascimento)}${p.estrangeiro ? `<br><b>Estrangeiro: ${esc(p.nacionalidade || "")}</b>` : ""}</td>
      <td class="small">${esc((ATA.ESTADOS.find(([k]) => k === p.estado_civil) || ["", ""])[1])}${c !== "PANT" ? `<br>${esc((ATA.VINCULOS.find(([k]) => k === p.vinculo) || ["", ""])[1])}` : ""}</td>
      <td class="small">${esc(ATA.enderecoTxt(p))} – ${esc(p.bairro || "")}<br>${esc(p.cep || "")} ${esc(p.cidade || "")}/${esc(p.uf || "")} ${cep ? (cep.ok ? "✔" : `<b style="color:var(--bad)">${esc(cep.erro || "")}</b>`) : ""}</td></tr>`; };
  const motivo = s => s.tipo === "destituicao" ? `Destituição: ${s.motivo_txt || ""}` : s.motivo === "outro" ? s.motivo_txt || "" : (ATA.MOTIVOS.find(([k]) => k === s.motivo) || ["", ""])[1];
  const anexos = (x.anexos || []).map(a => `<button class="btn sec sm" data-apath="${esc(a.path)}">📎 ${esc(a.nome)}</button>`).join(" ");
  const pronto = x.status !== "pendente" && x.dados;
  const md = modal(`<div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><h2>ATA de Vacância – ${esc(e.nome)}</h2>${chip(ST.ataForm, x.status)}</div>
    ${!cart ? `<div class="notice bad small">Escola sem cartório cadastrado: preencha antes de aprovar.</div>` : ""}
    ${chk.receita === false ? `<div class="notice warn small">A consulta de CPF na Receita não estava ligada no envio: confira a situação cadastral antes de aprovar.</div>` : ""}
    ${!pronto ? `<p class="muted">A escola ainda não enviou o formulário.</p>` : `
    <table class="summary" style="width:100%;margin-bottom:8px">
      <tr><td class="muted" style="width:210px">Nome conforme Estatuto</td><td><b style="font-size:15px">${esc(d.nome_estatuto || "")}</b>${d.nome_estatuto && d.nome_estatuto.toUpperCase() !== e.nome.toUpperCase() ? `<div class="small muted">no CRM: ${esc(e.nome)}</div>` : ""}</td></tr>
      <tr><td class="muted">Cartório · DRE · Gestão</td><td>${esc(cart || "–")} Oficial · DRE ${esc(d.dre || "–")} · gestão ${esc(g?.gestao || "–")} (mandato até ${fmtDate(g?.fim)})</td></tr>
      <tr><td class="muted">Sede da APM</td><td>${esc(ATA.enderecoTxt(ea))} – ${esc(ea.bairro || "")} – CEP ${esc(ea.cep || "")} ${esc(ea.cidade || "")}/${esc(ea.uf || "")} ${chk.cep?.APM ? (chk.cep.APM.ok ? "✔" : `<b style="color:var(--bad)">${esc(chk.cep.APM.erro || "")}</b>`) : ""}</td></tr>
      <tr><td class="muted">Edital · Assembleia</td><td>${fmtDate(d.data_edital)} · ${fmtDate(d.data_assembleia)} – 1ª chamada ${esc(d.hora1 || "")}, 2ª ${esc(d.hora2 || "")} (começou na ${d.chamada === "primeira" ? "1ª" : "2ª"})</td></tr>
      <tr><td class="muted">Secretário(a)</td><td>${esc(d.SANT_NOME || "")}</td></tr>
      <tr><td class="muted">Enviada</td><td>${fmtDate(x.enviada_em)} por ${esc(x.enviada_por || "escola")} · ${x.envios || 1} envio(s)</td></tr></table>
    <h3 style="margin:10px 0 4px">Quem saiu</h3><table class="bd" style="font-size:12.5px"><thead><tr><th>Cargo</th><th>Nome</th><th>Motivo</th></tr></thead>
      <tbody>${saidas.map(s => `<tr><td><b>${esc(ATA.CARGO_ATA[s.cargo] || s.cargo)}</b></td><td>${esc(s.nome || "")}</td><td>${esc(motivo(s))}</td></tr>`).join("")}</tbody></table>
    <h3 style="margin:12px 0 4px">Eleitos e presidente que conduz</h3>
    <div style="overflow:auto;max-height:40vh;border:1px solid var(--line);border-radius:10px"><table class="bd" style="font-size:12.5px"><thead><tr><th>Cargo</th><th>Nome</th><th>CPF / Receita</th><th>Documento</th><th>Estado civil · vínculo</th><th>Endereço / CEP</th></tr></thead>
      <tbody>${[...ATA.cargosVac(cart, d.conselho).filter(c => vagos.includes(c)), "PANT"].map(linha).join("")}</tbody></table></div>
    <h3 style="margin:12px 0 4px">Composição depois da eleição</h3>
    <div class="small muted">Conselho Fiscal: ${esc((ATA.CONSELHO_OPCOES.find(([k]) => k === (d.conselho || ATA.conselhoPadrao(cart))) || ["", ""])[1])}</div>
    <div class="small" style="columns:2;line-height:1.7">${ATA.cargosVac(cart, d.conselho).map(c => `<div><span class="muted">${esc(ATA.CARGO_ATA[c])}:</span> <b>${esc(vagos.includes(c) ? (d.membros?.[c]?.nome || "") + " (eleito)" : d.composicao?.[c] || "—")}</b></div>`).join("")}</div>`}
    ${anexos ? `<div style="margin-top:8px"><b class="small">Anexos da escola:</b> ${anexos}</div>` : ""}
    <div id="docsAta"></div>
    ${x.obs_fag && x.status !== "aprovada" ? `<div class="notice info small"><b>Última mensagem da FAG:</b> ${esc(x.obs_fag)}</div>` : ""}
    ${m && pronto && x.status !== "aprovada" ? `<div class="field" style="margin-top:12px"><label class="f">Mensagem para a escola (obrigatória para ajuste ou recusa)</label><textarea class="in" id="ob" rows="2">${esc(x.obs_fag || "")}</textarea></div>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      ${m && pronto && x.status !== "aprovada" ? `<button class="btn ok" data-d="aprovada">✅ Aprovar e liberar para a escola</button><button class="btn warn" data-d="ajuste">Pedir ajuste</button><button class="btn bad" data-d="recusada">Recusar</button>` : ""}
      ${m && x.status === "aprovada" ? `<button class="btn sec" id="reab">Reabrir para a escola</button>` : ""}
      <button class="btn sec" id="wa">💬 Mensagem</button><span style="flex:1"></span><button class="btn sec" id="cx">Fechar</button></div>`, { wide: true });
  md.q("#cx").onclick = md.close;
  ligarDocsAta(md, x, true, null, m && pronto);
  md.q("#wa").onclick = () => msgVac(e, x);
  md.querySelectorAll("[data-apath]").forEach(b => b.onclick = async () => window.open(await S.api.files.url(b.dataset.apath), "_blank"));
  md.querySelectorAll("[data-d]").forEach(b => b.onclick = async () => {
    const st = b.dataset.d, ob = md.q("#ob")?.value.trim() || "";
    if (st !== "aprovada" && !ob) return toast("Escreva a mensagem para a escola.");
    if (st === "aprovada" && !cart) return toast("Cadastre o cartório da escola antes de aprovar.");
    const ruins = [...vagos, "PANT"].filter(c => ["irregular", "invalido"].includes(chk.cpf?.[c]?.situacao));
    if (st === "aprovada" && ruins.length && !confirm(`Há CPF com problema (${ruins.map(c => c === "PANT" ? "Presidente" : ATA.CARGO_ATA[c]).join(", ")}). Aprovar mesmo assim?`)) return;
    if (st === "aprovada" && !podeAprovarDocs(x)) return;
    b.disabled = true;
    try {
      if (st === "aprovada") await aposAprovarAta(x, true);
      await pendenciaAtaDecidida(x, st);
      await S.api.update("ata_eleicoes", { id: x.id }, { status: st, obs_fag: ob || null, decidido_em: new Date().toISOString(), decidido_por: S.me.nome });
      x.status = st; x.obs_fag = ob; audit("ata_vac_" + st, "ata_eleicoes", x.id);
      md.close(); toast(st === "aprovada" ? "ATA de Vacância aprovada: documentos liberados para a escola" : "Decisão registrada"); done?.();
      if (st !== "recusada" && confirm("Abrir a mensagem pronta para avisar a escola pelo WhatsApp?")) msgVac(e, x);
    } catch (err){ toast("Erro: " + err.message); b.disabled = false; }
  });
  md.q("#reab")?.addEventListener("click", async () => { if (!confirm("Reabrir a ATA de Vacância para a escola corrigir e enviar de novo?")) return;
    await S.api.update("ata_eleicoes", { id: x.id }, { status: "ajuste", obs_fag: "A FAG reabriu a ATA para correção." }); md.close(); done?.(); });
}
// preenche os modelos e devolve os documentos (sem gravar nada)
async function montarDocs(DOCS, modelo, dados, nomeDe){
  const { preencherModelo } = await ctrMod(), out = [];
  for (const [k, rot] of DOCS){
    const mod = modelo(k); if (!mod) throw new Error("falta o modelo " + rot);
    const r = await fetch(await S.api.files.url(mod.path)); if (!r.ok) throw new Error("não foi possível baixar o modelo " + rot);
    out.push({ k, rot, nome: nomeDe(k, rot).replace(/[\\/:*?"<>|]+/g, " "), blob: await preencherModelo(await r.arrayBuffer(), dados) });
  }
  return out;
}
const docsVac = (x, mods, conj, cart) => montarDocs(ATA.DOCS_VAC, k => mods[`Vac_${conj}_${k}`], ATA.dadosVacancia(x.dados || {}, { escola: S.esc[x.escola_id], cartorio: cart }), (k, rot) => `${k.slice(0, 1)} - Vacância - ${rot} - ${S.esc[x.escola_id].nome}.docx`);
// "Baixar todos": os documentos já gerados, ou uma prévia montada na hora (antes de aprovar)
async function baixarTodosAta(x, vac, camp){
  const e = S.esc[x.escola_id], cart = e.cartorio || x.cartorio, { zipar, salvarBlob } = await ctrMod();
  const base = `${vac ? "ATA Vacância" : "ATA Bienal"} - ${e.nome}`.replace(/[\\/:*?"<>|]+/g, " ");
  try {
    let arqs;
    if ((x.arquivos || []).length){
      toast("Juntando os documentos…");
      arqs = await Promise.all(x.arquivos.map(async a => { const r = await fetch(await S.api.files.url(a.path)); if (!r.ok) throw new Error("não foi possível baixar " + a.nome); return { nome: a.nome, blob: await r.blob() }; }));
      salvarBlob(await zipar(arqs), base + ".zip");
    } else {
      if (!cart) return toast("Cadastre o cartório da escola para montar os documentos.");
      if (!x.dados) return toast("A escola ainda não enviou o formulário.");
      const mods = await modelosAta(), conj = ATA.conjuntoModelos(cart);
      toast("Montando a prévia dos documentos…");
      arqs = vac ? await docsVac(x, mods, conj, cart)
        : await montarDocs(ATA.DOCS, k => mods[`${conj}_${k}`], ATA.dadosAta(x.dados, { escola: e, campanha: camp || await campanhaAta(), cartorio: cart }), (k, rot) => `${k.slice(0, 1)} - ${rot} - ${e.nome}.docx`);
      salvarBlob(await zipar(arqs), `PRÉVIA - ${base}.zip`);
    }
    toast(`${arqs.length} documentos baixados`);
  } catch (err){ toast("Erro: " + err.message); }
}
/* ---------- documentos da ATA: a FAG gera, confere (baixa, substitui ou apaga) e só então aprova e libera para a escola ---------- */
const docsDesatualizados = x => (x.arquivos || []).length > 0 && !!x.enviada_em && String(x.arquivos[0].em || "") < String(x.enviada_em);
function podeAprovarDocs(x){
  if (!(x.arquivos || []).length){ toast("Primeiro gere os documentos para conferência, baixe e confira. Depois aprove."); return false; }
  if (docsDesatualizados(x) && !confirm("A escola reenviou a ATA depois que os documentos foram gerados. Aprovar e liberar mesmo assim, com os documentos atuais?")) return false;
  return true;
}
// guarda o nome e o endereço do Estatuto na escola (as próximas atas já vêm preenchidas) e marca o controle anual
async function aposAprovarAta(x, vac, camp){
  const e = S.esc[x.escola_id], d = x.dados || {};
  await S.api.update("escolas", { id: e.id }, { nome_estatuto: d.nome_estatuto || null, endereco_estatuto: d.endereco || null }).then(() => { e.nome_estatuto = d.nome_estatuto; e.endereco_estatuto = d.endereco; }).catch(() => {});
  if (!vac && camp) await S.api.upsert("atas", [{ escola_id: e.id, ano: +String(camp.ciclo).slice(0, 4), documentos_status: "Feito" }], "escola_id,ano").catch(() => {});
}
// a pendência APM criada quando a escola enviou acompanha a decisão
async function pendenciaAtaDecidida(x, st){
  try {
    const ts = await S.api.select("tarefas", { eq: { auto_chave: "ata:" + x.id } });
    for (const t of ts) await S.api.update("tarefas", { id: t.id }, st === "ajuste" ? { status: "pendente" } : { status: "concluida", concluido_em: new Date().toISOString() });
  } catch {}
}
const pastaAta = x => `${x.escola_id}/atas/${x.tipo === "vacancia" ? "vacancia/" + x.id : x.ciclo}`;
async function subirArquivoAta(x, f, nome){
  const e = S.esc[x.escola_id], ext = (f.name.split(".").pop() || "").toLowerCase();
  const path = `${pastaAta(x)}/doc_manual_${Date.now()}.${ext}`;
  await S.api.files.upload(path, f);
  await S.api.insert("escola_arquivos", { escola_id: e.id, categoria: "ATA", ano: new Date().getFullYear(), descricao: `${x.tipo === "vacancia" ? "ATA de Vacância" : "ATA Bienal"} – ${nome} (ajustado pela FAG)`, nome, path, tipo: f.type || null, tamanho: f.size, enviado_por: S.me.nome }).catch(() => {});
  return { nome, path, em: new Date().toISOString(), manual: true };
}
async function apagarArquivoAta(a){ try { await S.api.files.remove(a.path); } catch {} try { await S.api.remove("escola_arquivos", { path: a.path }); } catch {} }
function docsAtaHTML(x, m){
  const arqs = x.arquivos || [], aprov = x.status === "aprovada";
  return `<div style="margin-top:12px;padding:12px;border:1px solid var(--line);border-radius:10px;background:#fbfaf6">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><b>📄 Documentos ${aprov ? "<span class='tag' style='background:#e9f6e2'>liberados para a escola</span>" : "para conferência <span class='tag' style='background:#fff4dc'>a escola ainda não vê</span>"}</b>
      <span style="display:flex;gap:6px;flex-wrap:wrap">${arqs.length ? `<button class="btn sec sm" id="zipall">⬇ Baixar todos (ZIP)</button>` : ""}
        ${m ? `<button class="btn sm ${arqs.length ? "sec" : ""}" id="gerDocs">${arqs.length ? "🔄 Gerar de novo" : "📄 Gerar documentos para conferência"}</button><label class="btn sec sm" style="cursor:pointer">➕ Adicionar arquivo<input type="file" id="addDoc" accept=".docx,.doc,.pdf" hidden></label>` : ""}</span></div>
    ${docsDesatualizados(x) ? `<div class="notice warn small" style="margin:8px 0 0">A escola reenviou a ATA depois que estes documentos foram gerados. Gere de novo para usar os dados novos.</div>` : ""}
    ${arqs.length ? `<table class="bd" style="font-size:12.5px;margin-top:8px"><tbody>${arqs.map((a, i) => `<tr><td>${esc(a.nome)}${a.manual ? ` <span class="tag" style="background:#eef2fb">ajustado pela FAG</span>` : ""}<div class="small muted">${a.em ? fmtDate(a.em) : ""}</div></td>
        <td style="white-space:nowrap;text-align:right"><button class="btn sec sm" data-apath="${esc(a.path)}">⬇ Baixar</button>
        ${m ? `<label class="btn sec sm" style="cursor:pointer" title="Trocar por um arquivo corrigido (Word ou PDF)">🔁 Substituir<input type="file" data-sub="${i}" accept=".docx,.doc,.pdf" hidden></label> <button class="btn sec sm" data-del="${i}" title="Apagar">🗑</button>` : ""}</td></tr>`).join("")}</tbody></table>`
      : `<p class="small muted" style="margin:8px 0 0">${x.dados ? "Gere os documentos, baixe e confira. Se precisar, substitua ou apague algum. Quando estiver tudo certo, clique em <b>Aprovar e liberar para a escola</b>." : "A escola ainda não enviou o formulário."}</p>`}</div>`;
}
function ligarDocsAta(md, x, vac, camp, m){
  const box = md.q("#docsAta"); if (!box) return;
  const pinta = () => { box.innerHTML = docsAtaHTML(x, m); liga(); };
  const ocupado = async (el, fn) => { el && (el.disabled = true); try { await fn(); } catch (err){ toast("Erro: " + err.message); } finally { pinta(); } };
  const liga = () => {
    box.querySelectorAll("[data-apath]").forEach(b => b.onclick = async () => window.open(await S.api.files.url(b.dataset.apath), "_blank"));
    box.querySelector("#zipall")?.addEventListener("click", ev => ocupado(ev.target, () => baixarTodosAta(x, vac, camp)));
    box.querySelector("#gerDocs")?.addEventListener("click", ev => {
      if ((x.arquivos || []).length && !confirm("Gerar todos os documentos de novo com os dados da escola? Os arquivos atuais (inclusive os substituídos à mão) serão trocados.")) return;
      ocupado(ev.target, async () => { vac ? await gerarDocsVac(x) : await gerarDocsAta(x, camp || await campanhaAta()); toast("Documentos gerados. Baixe e confira."); });
    });
    box.querySelector("#addDoc")?.addEventListener("change", ev => { const f = ev.target.files[0]; if (!f) return;
      ocupado(null, async () => { const a = await subirArquivoAta(x, f, f.name); const arqs = [...(x.arquivos || []), a];
        await S.api.update("ata_eleicoes", { id: x.id }, { arquivos: arqs }); x.arquivos = arqs; audit("ata_doc_add", "ata_eleicoes", x.id, { arquivo: f.name }); toast("Arquivo adicionado"); }); });
    box.querySelectorAll("[data-sub]").forEach(inp => inp.onchange = () => { const f = inp.files[0], i = +inp.dataset.sub; if (!f) return;
      ocupado(null, async () => { const old = x.arquivos[i], ext = (f.name.split(".").pop() || "docx").toLowerCase();
        const a = await subirArquivoAta(x, f, old.nome.replace(/\.\w+$/, "") + "." + ext); const arqs = [...x.arquivos]; arqs[i] = a;
        await S.api.update("ata_eleicoes", { id: x.id }, { arquivos: arqs }); x.arquivos = arqs; await apagarArquivoAta(old);
        audit("ata_doc_substituido", "ata_eleicoes", x.id, { arquivo: old.nome }); toast("Arquivo substituído"); }); });
    box.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { const i = +b.dataset.del, old = x.arquivos[i];
      if (!confirm(`Apagar "${old.nome}"?${x.status === "aprovada" ? " A escola deixa de ver este arquivo." : ""}`)) return;
      ocupado(b, async () => { const arqs = x.arquivos.filter((_, j) => j !== i); await S.api.update("ata_eleicoes", { id: x.id }, { arquivos: arqs }); x.arquivos = arqs; await apagarArquivoAta(old);
        audit("ata_doc_apagado", "ata_eleicoes", x.id, { arquivo: old.nome }); toast("Arquivo apagado"); }); });
  };
  pinta();
}
async function gerarDocsVac(x){
  const e = S.esc[x.escola_id], cart = e.cartorio || x.cartorio; if (!cart) throw new Error("escola sem cartório cadastrado");
  const mods = await modelosAta(), conj = ATA.conjuntoModelos(cart);
  const faltam = ATA.DOCS_VAC.filter(([k]) => !mods[`Vac_${conj}_${k}`]).map(([, l]) => l);
  if (faltam.length) throw new Error(`faltam modelos da Vacância (${conj === "8Cartorio" ? "8º Cartório" : "cartórios normais"}): ${faltam.join(", ")}. Envie em Configurações.`);
  toast("Gerando os documentos…");
  const d = x.dados || {};
  const docs = await docsVac(x, mods, conj, cart);
  const ts = Date.now(), arqs = [], tipo = "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ano = +String(d.data_assembleia || "").slice(0, 4) || thisYear();
  for (const { k, rot, nome, blob } of docs){
    const path = `${e.id}/atas/vacancia/${x.id}/doc_${k}_${ts}.docx`;
    await S.api.files.upload(path, new File([blob], nome, { type: tipo }));
    await S.api.insert("escola_arquivos", { escola_id: e.id, categoria: "ATA", ano, descricao: `ATA de Vacância ${fmtDate(d.data_assembleia)} – ${rot}`, nome, path, tipo, tamanho: blob.size, enviado_por: S.me.nome }).catch(() => {});
    arqs.push({ nome, path, em: new Date().toISOString() });
  }
  for (const a of x.arquivos || []){ try { await S.api.files.remove(a.path); } catch {} try { await S.api.remove("escola_arquivos", { path: a.path }); } catch {} }
  await S.api.update("ata_eleicoes", { id: x.id }, { arquivos: arqs, cartorio: cart }); x.arquivos = arqs;
  audit("ata_vac_documentos", "ata_eleicoes", x.id, { arquivos: arqs.map(a => a.nome) });
}

/* =============== TAREFAS E SOLICITAÇÕES =============== */
let vistaTarefas = "tabela";
/* =============== PENDÊNCIAS APM (FAG ↔ escola) e TAREFAS INTERNAS (só FAG) ===============
   Mesma tabela "tarefas": é pendência APM quando a escola vê (visivel_escola) ou quando veio da escola (origem = escola). */
const ehApm = t => !!t.escola_id && (t.visivel_escola || t.origem === "escola");
const pgPendencias = c => pgTarefas(c, "apm");
async function pgTarefas(c, modo = "int"){
  const apm = modo === "apm", E = edita(apm ? "pendencias" : "tarefas"), self = () => pgTarefas(c, modo);
  const ts = (await S.api.select("tarefas", { order: ["criado_em", "desc"] })).filter(t => apm ? ehApm(t) : !ehApm(t));
  const rows = ts.map(t => ({ ...t, _escola: t.escola_id ? escNome(t.escola_id) : "FAG / geral", _origem: t.origem === "escola" ? "Escola pediu" : "FAG pediu", _anx: (t.arquivos || []).length }));
  const chaveF = apm ? "fApm" : "f"; const f = pgTarefas[chaveF] ||= { origem: "", resp: "" };
  const fil = rows.filter(r => (!f.origem || r.origem === f.origem) && (!f.resp || (r.responsaveis || []).includes(f.resp)));
  c.innerHTML = header(apm ? "Pendências APM" : "Tarefas internas", `<div class="tabs"><button class="tab ${vistaTarefas === "tabela" ? "on" : ""}" data-v="tabela">Tabela</button><button class="tab ${vistaTarefas === "kanban" ? "on" : ""}" data-v="kanban">Kanban</button></div>
    ${apm ? `<select class="in" id="fO" style="width:auto"><option value="">Todas</option><option value="escola" ${f.origem === "escola" ? "selected" : ""}>Escola pediu (solicitações)</option><option value="interna" ${f.origem === "interna" ? "selected" : ""}>FAG pediu (pendências)</option></select>` : ""}
    <select class="in" id="fR" style="width:auto"><option value="">Todos os responsáveis</option>${S.team.map(n => `<option ${f.resp === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
    ${E ? `<button class="btn" id="btNova">${apm ? "+ Lançar pendência APM" : "+ Nova tarefa"}</button>` : ""}`) +
    `<p class="small muted" style="margin:-6px 0 12px">${apm ? "Tudo entre a FAG e as APMs: o que a FAG pede para a escola e o que a escola pede para a FAG. A escola vê estes itens, os anexos e a conversa no portal." : "Só entre a equipe da FAG — a escola não vê nada daqui. Para falar com a escola, use <a href='#/pendencias'>Pendências APM</a>."}</p><div id="bd"></div>`;
  $$("[data-v]", c).forEach(b => b.onclick = () => { vistaTarefas = b.dataset.v; self(); });
  if ($("#fO")) $("#fO").onchange = e => { f.origem = e.target.value; self(); };
  $("#fR").onchange = e => { f.resp = e.target.value; self(); };
  if ($("#btNova")) $("#btNova").onclick = () => abrirTarefa({}, self, modo);
  const order = Object.keys(ST.tarefa);
  if (vistaTarefas === "kanban"){
    kanban($("#bd"), { rows: fil, dict: ST.tarefa, card: t => `<b>${esc(t.titulo)}</b><div class="small muted">${t.origem === "escola" ? "📩 " : ""}${esc(t._escola)}${t._anx ? ` · 📎${t._anx}` : ""}</div><div class="small">${(t.responsaveis || []).map(esc).join(", ")} ${t.prazo ? `<span style="${t.prazo < today() && t.status !== "concluida" ? "color:var(--bad)" : ""}">· ${fmtDate(t.prazo)}</span>` : ""}</div>`,
      onMove: async (t, st) => { if (!E) return toast("Você tem acesso só para ver."); await S.api.update("tarefas", { id: t.id }, { status: st, concluido_em: st === "concluida" ? new Date().toISOString() : null }); self(); atualizarBadges(); },
      onOpen: t => abrirTarefa(t, self, modo) });
    return;
  }
  new Board($("#bd"), { rows: fil, team: S.team, groupBy: r => r.status, groupOrder: (a, b) => order.indexOf(a) - order.indexOf(b), groupLabel: k => ST.tarefa[k]?.label, groupColor: k => ST.tarefa[k]?.color,
    collapsed: new Set(["concluida"]), searchText: r => r.titulo + " " + r._escola,
    columns: [{ key: "titulo", label: apm ? "Pendência / solicitação" : "Tarefa", type: "name", width: 280, sub: r => r.origem === "escola" ? `<span class="tag" style="background:#fff3cf">📩 Escola pediu</span>` : apm ? `<span class="tag" style="background:#e4ecfb">FAG pediu</span>` : "" },
      { key: "_escola", label: "Escola", type: "text", width: 200 }, { key: "verba", label: "Verba", type: "text", width: 110, editable: E },
      { key: "responsaveis", label: "Responsável", type: "people", width: 100, editable: E },
      { key: "status", label: "Status", type: "status", dict: ST.tarefa, width: 120, editable: E },
      { key: "prazo", label: "Prazo", type: "date", width: 100, editable: E },
      ...(apm ? [{ key: "_anx", label: "Anexos", type: "custom", width: 70, fget: r => r._anx, render: r => r._anx ? `📎 ${r._anx}` : `<span class="muted small">–</span>` }] : [])],
    onOpen: r => abrirTarefa(r, self, modo),
    onEdit: async (r, k, v) => { const p = { [k]: v }; if (k === "status") p.concluido_em = v === "concluida" ? new Date().toISOString() : null; await S.api.update("tarefas", { id: r.id }, p); if (k === "status") atualizarBadges(); },
    onBulkDelete: excluirLote("tarefas"), afterBulk: () => atualizarBadges() });
}

// sobe anexos da FAG (pendência ou mensagem); nas pendências APM também ficam nos Arquivos da escola
async function subirAnexos(files, escolaId, tarefaId, apm){
  const out = [];
  for (const file of files){
    if (file.size > 25 * 1048576) throw new Error(`"${file.name}" passa de 25 MB.`);
    const path = `${escolaId || "geral"}/${apm ? `apm/${tarefaId}/` : ""}${Date.now()}_${file.name.replace(/[^\w.\-]/g, "_")}`;
    await S.api.files.upload(path, file);
    if (apm && escolaId) await S.api.insert("escola_arquivos", { escola_id: escolaId, categoria: "Pendências APM", ano: thisYear(), descricao: "Enviado pela FAG na pendência APM", nome: file.name, path, tipo: file.type || null, tamanho: file.size, enviado_por: S.me.nome }).catch(() => {});
    out.push({ nome: file.name, path, tamanho: file.size });
  }
  return out;
}
const linksAnexos = (lista = []) => lista.length ? `<div class="small" style="margin-top:4px;display:flex;flex-wrap:wrap;gap:8px">${lista.map(a => `<a href="${esc(a.url || "#")}" target="_blank" rel="noopener" data-path="${esc(a.path || "")}">📎 ${esc(a.nome)}</a>`).join("")}</div>` : "";

async function abrirTarefa(t, done, modo){
  const nova = !t.id; if (!nova) marcarVista(t.id);
  const apm = modo ? modo === "apm" : ehApm(t);
  t = { status: "a_fazer", responsaveis: [S.me.nome], visivel_escola: apm, ...t };
  const coms = nova ? [] : await S.api.select("comentarios", { eq: { tarefa_id: t.id }, order: ["criado_em"] }).catch(() => []);
  const doEscola = t.origem === "escola", podeEd = edita(apm ? "pendencias" : "tarefas");
  const md = modal(`<h2>${apm ? (nova ? "Lançar pendência APM" : doEscola ? "Solicitação da escola" : "Pendência APM") : (nova ? "Nova tarefa interna" : "Tarefa interna")}</h2>
    ${doEscola ? `<div class="notice warn small">📩 Enviada pela escola pelo portal em ${fmtDate(t.criado_em)}.</div>` : ""}
    ${apm && !doEscola ? `<div class="notice info small">A escola vê esta pendência no portal (título, descrição, prazo, anexos e a conversa) e pode responder e anexar arquivos.</div>` : ""}
    ${!apm ? `<div class="notice small" style="background:#f4f1e6">🔒 Tarefa interna: a escola não vê.</div>` : ""}
    <div class="field"><label class="f">Título</label><input class="in" id="tt" value="${esc(t.titulo || "")}"></div>
    <div class="field"><label class="f">Descrição${apm ? " <span class='muted small'>(a escola lê)</span>" : ""}</label><textarea class="in" id="td" rows="3">${esc(t.descricao || "")}</textarea></div>
    <div class="grid2"><div class="field"><label class="f">Escola${apm ? " *" : ""}</label><select class="in" id="te">${apm ? `<option value="">— escolha a escola —</option>` : `<option value="">FAG / geral</option>`}${S.escolas.filter(e => !apm || e.situacao !== "ex-cliente" || e.id === t.escola_id).map(e => `<option value="${e.id}" ${e.id === t.escola_id ? "selected" : ""}>${esc(e.nome)}</option>`).join("")}</select></div>
      <div class="field"><label class="f">Verba</label><input class="in" id="tv" list="verbas" value="${esc(t.verba || "")}"><datalist id="verbas">${VERBAS.map(v => `<option>${v}</option>`).join("")}</datalist></div></div>
    <div class="grid2"><div class="field"><label class="f">Status</label><select class="in" id="ts">${Object.entries(ST.tarefa).map(([k, d]) => `<option value="${k}" ${k === t.status ? "selected" : ""}>${d.label}</option>`).join("")}</select></div>
      <div class="field"><label class="f">Prazo</label><input class="in" id="tp" type="date" value="${t.prazo || ""}"></div>
</div>
    ${(() => { const sel = new Set(t.responsaveis || []); const equipe = [...new Set((S.perfis || []).filter(p => p.ativo && p.nome).map(p => p.nome))].sort();
      const outros = [...new Set([...S.team, ...sel])].filter(n => n && !equipe.includes(n)).sort();
      const pill = n => `<label class="pess ${sel.has(n) ? "on" : ""}"><input type="checkbox" value="${esc(n)}" ${sel.has(n) ? "checked" : ""}>${esc(n)}</label>`;
      return `<div class="field"><label class="f">Responsáveis na FAG <span class="muted small">(marque uma ou mais pessoas — todas recebem o aviso)</span></label>
        <div class="pessoas" id="tr">${equipe.map(pill).join("")}${outros.filter(n => sel.has(n)).map(pill).join("")}</div>
        ${outros.some(n => !sel.has(n)) ? `<details class="small" style="margin-top:6px"><summary class="muted" style="cursor:pointer">Outros nomes (vindos do monday)</summary><div class="pessoas" style="margin-top:6px">${outros.filter(n => !sel.has(n)).map(pill).join("")}</div></details>` : ""}</div>`; })()}
    ${(t.arquivos || []).length ? `<div class="field"><label class="f">Anexos</label>${linksAnexos(t.arquivos)}</div>` : ""}
    ${podeEd ? `<div class="field"><label class="f">${(t.arquivos || []).length ? "Anexar mais arquivos" : "Anexar arquivos"}${apm ? " <span class='muted small'>(a escola consegue baixar)</span>" : ""}</label><input type="file" id="tf" class="in" multiple></div>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${podeEd ? `<button class="btn" id="ok">Salvar</button>` : `<span class="small muted">Você tem acesso só para ver.</span>`}<button class="btn sec" id="cx">Fechar</button>${apm && !nova && t.escola_id && !doEscola ? `<button class="btn sec" id="waP">💬 Mensagem para a escola</button>` : ""}${!nova && isMaster() ? `<span style="flex:1"></span><button class="btn bad sm" id="del">Excluir</button>` : ""}</div><div class="err" id="er"></div>
    ${!nova ? `<hr style="border:0;border-top:1px solid var(--line);margin:16px 0"><h3>Conversa ${apm ? "<span class='small muted'>(a escola vê)</span>" : "<span class='small muted'>(interna)</span>"}</h3>
      <div class="thread">${coms.map(k => `<div class="msg ${k.autor_tipo}"><div class="h">${esc(k.autor_nome || (k.autor_tipo === "escola" ? "Escola" : "FAG"))} · ${fmtDate(k.criado_em)}</div>${esc(k.texto)}${linksAnexos(k.arquivos || [])}</div>`).join("") || "<span class='muted small'>Sem mensagens.</span>"}</div>
      ${podeEd ? `<div style="display:flex;gap:6px;align-items:center"><input class="in" id="cm" placeholder="${apm ? "Responder à escola…" : "Escreva uma mensagem…"}"><label class="btn sec sm" style="white-space:nowrap;cursor:pointer" title="Anexar arquivos"><input type="file" id="cmf" multiple hidden><span id="cmfl">📎</span></label><button class="btn sm" id="cmOk">Enviar</button></div>` : ""}` : ""}`, { wide: true });
  md.q("#cx").onclick = md.close;
  md.querySelectorAll(".pessoas input").forEach(c => c.onchange = () => c.closest(".pess").classList.toggle("on", c.checked));
  md.querySelectorAll("[data-path]").forEach(a => { if (a.dataset.path) a.onclick = async ev => { ev.preventDefault(); window.open(await S.api.files.url(a.dataset.path), "_blank"); }; });
  md.q("#waP")?.addEventListener("click", () => msgPendencia(S.esc[t.escola_id], t));
  md.q("#cmf")?.addEventListener("change", e => md.q("#cmfl").textContent = e.target.files.length ? `📎 ${e.target.files.length}` : "📎");
  if (md.q("#ok")) md.q("#ok").onclick = async () => {
    const d = { titulo: md.q("#tt").value.trim(), descricao: md.q("#td").value.trim() || null, escola_id: md.q("#te").value || null, verba: md.q("#tv").value.trim() || null,
      status: md.q("#ts").value, prazo: md.q("#tp").value || null, responsaveis: [...md.querySelectorAll(".pessoas input:checked")].map(o => o.value) };
    if (apm) d.visivel_escola = true;
    if (d.titulo.length < 3) return md.q("#er").textContent = "Informe o título.";
    if (apm && !d.escola_id) return md.q("#er").textContent = "Escolha a escola.";
    if (d.status === "concluida" && t.status !== "concluida") d.concluido_em = new Date().toISOString();
    md.q("#ok").disabled = true;
    try {
      let id = t.id;
      if (nova){ d.criado_por = S.me.nome; d.origem = "interna"; id = (await S.api.insert("tarefas", d))[0].id; } else await S.api.update("tarefas", { id }, d);
      const files = [...(md.q("#tf")?.files || [])];
      if (files.length){ toast("Enviando arquivos…"); const novos = await subirAnexos(files, d.escola_id, id, apm);
        await S.api.update("tarefas", { id }, { arquivos: [...(t.arquivos || []), ...novos] }); }
      md.close(); toast(apm ? "Pendência salva — a escola já vê no portal" : "Tarefa salva"); atualizarBadges(); carregarNotificacoes(); done?.();
      if (apm && nova && S.esc[d.escola_id]){ const fs = [...(md.q("#tf")?.files || [])]; msgPendencia(S.esc[d.escola_id], { ...d, arquivos: fs }); }
    } catch (err){ md.q("#er").textContent = err.message; md.q("#ok").disabled = false; }
  };
  md.q("#del")?.addEventListener("click", async () => { if (!confirm("Excluir?")) return; await S.api.remove("tarefas", { id: t.id }); md.close(); done?.(); });
  md.q("#cmOk")?.addEventListener("click", async () => {
    const tx = md.q("#cm").value.trim(), files = [...(md.q("#cmf")?.files || [])]; if (!tx && !files.length) return;
    md.q("#cmOk").disabled = true;
    try {
      const arquivos = files.length ? await subirAnexos(files, t.escola_id, t.id, apm) : [];
      await S.api.insert("comentarios", { tarefa_id: t.id, autor_tipo: "fag", autor_nome: S.me.nome, texto: tx || `📎 ${files.length} arquivo(s)`, arquivos });
      md.close(); abrirTarefa(t, done, modo);
    } catch (err){ toast("Não foi possível: " + err.message); md.q("#cmOk").disabled = false; }
  });
}

/* =============== AUTOMAÇÕES (pendências que se repetem sozinhas) =============== */
const TIPO_AUT = { mensal: "Todo mês", anual: "Todo ano", antes_data: "Antes de um prazo" };
const quandoAut = a => a.tipo === "mensal" ? `todo dia ${a.dia}` : a.tipo === "anual" ? (a.data ? `todo ano em ${fmtDate(a.data).slice(0, 5)}` : "data não definida") : (a.data ? `${a.dias_antes} dias antes de ${fmtDate(a.data)} (lança em ${fmtDate(new Date(new Date(a.data + "T12:00").getTime() - a.dias_antes * 864e5).toISOString().slice(0, 10))})` : "⚠ falta a data do prazo");
const escolasDaRegra = a => S.escolas.filter(e => e.situacao === "ativa"
  && (!(a.escolas_filtro?.grupos || []).length || a.escolas_filtro.grupos.includes(e.grupo))
  && (!(a.escolas_filtro?.dres || []).length || a.escolas_filtro.dres.includes(e.dre))
  && (!(a.escolas_filtro?.escolas || []).length || a.escolas_filtro.escolas.includes(e.id)));

async function pgAutomacoes(c){
  const regs = await S.api.select("automacoes", { order: ["criado_em"] }).catch(() => []);
  c.innerHTML = header("Automações", `<button class="btn" id="btNovaA">+ Nova automação</button>`) +
    `<p class="small muted" style="margin:-6px 0 12px">O CRM lança as pendências sozinho, todo dia às 6h, para as escolas escolhidas — com o 💬 pronto para avisar pelo WhatsApp. Também cria, 30 dias antes, uma tarefa interna "Renovar procuração" para os responsáveis da escola.</p>
    <div class="card" style="padding:0;overflow:auto"><table class="bd"><thead><tr><th>Ligada</th><th>Automação</th><th>Quando</th><th>Escolas</th><th>Escola vê?</th><th>Última vez</th><th></th></tr></thead><tbody>
    ${regs.map(a => `<tr><td><label class="switch"><input type="checkbox" data-on="${a.id}" ${a.ativo ? "checked" : ""}><span></span></label></td>
      <td><b>${esc(a.nome)}</b><div class="small muted">${esc(a.titulo)}</div></td><td class="small">${esc(quandoAut(a))}</td>
      <td class="small">${escolasDaRegra(a).length}</td><td class="small">${a.visivel_escola ? "Sim (Pendência APM)" : "Não (interna)"}</td>
      <td class="small">${a.ultima_execucao ? `${fmtDate(a.ultima_execucao)} · ${a.ultimo_total ?? 0} lançada(s)` : "–"}</td>
      <td style="white-space:nowrap"><button class="btn sm sec" data-ed="${a.id}">Editar</button> <button class="btn sm sec" data-run="${a.id}">▶ Lançar agora</button> <button class="btn sm sec" data-lote="${a.id}" title="Escolas do último lançamento, com 💬">💬 Lote</button></td></tr>`).join("")
      || `<tr><td colspan="7" class="muted">Nenhuma automação.</td></tr>`}</tbody></table></div>`;
  const regra = id => regs.find(a => a.id === id);
  $("#btNovaA").onclick = () => editarAutomacao({}, () => pgAutomacoes(c));
  $$("[data-ed]", c).forEach(b => b.onclick = () => editarAutomacao(regra(b.dataset.ed), () => pgAutomacoes(c)));
  $$("[data-on]", c).forEach(i => i.onchange = async () => {
    const a = regra(i.dataset.on);
    if (i.checked && a.tipo === "antes_data" && !a.data){ i.checked = false; return toast("Defina a data do prazo antes de ligar."); }
    await S.api.update("automacoes", { id: a.id }, { ativo: i.checked }); toast(i.checked ? "Automação ligada" : "Automação desligada"); });
  $$("[data-run]", c).forEach(b => b.onclick = async () => {
    const a = regra(b.dataset.run), n = escolasDaRegra(a).length;
    if (!confirm(`Lançar agora "${a.titulo}" para ${n} escola(s)?${a.visivel_escola ? "\n\nAs escolas já veem no portal." : ""}\nQuem já recebeu neste período não recebe de novo.`)) return;
    b.disabled = true;
    try { const r = await S.api.rpc("rodar_automacoes", { p_regra: a.id }); toast(`${r.pendencias} pendência(s) lançada(s)`); await pgAutomacoes(c); if (r.pendencias) loteAutomacao(a); }
    catch (e){ toast("Não foi possível: " + e.message); b.disabled = false; }
  });
  $$("[data-lote]", c).forEach(b => b.onclick = () => loteAutomacao(regra(b.dataset.lote)));
}

async function loteAutomacao(a){
  const ts = (await S.api.select("tarefas", { order: ["criado_em", "desc"] })).filter(t => (t.auto_chave || "").startsWith(`auto:${a.id}:`));
  if (!ts.length) return toast("Esta automação ainda não lançou pendências.");
  const per = ts[0].auto_chave.split(":")[2], lote = ts.filter(t => t.auto_chave.split(":")[2] === per);
  const md = modal(`<h2>💬 ${esc(a.nome)}</h2><p class="small muted" style="margin-top:-4px">Lançamento ${esc(per)} · ${lote.length} escola(s). Clique em 💬 para abrir a mensagem de cada escola.</p>
    <div style="max-height:60vh;overflow:auto"><table class="bd"><tbody>${lote.map(t => `<tr><td>${esc(escNome(t.escola_id))}</td><td>${chip(ST.tarefa, t.status, { cls: "mini" })}</td><td style="text-align:right"><button class="btn sm sec" data-w="${t.id}">💬</button></td></tr>`).join("")}</tbody></table></div>
    <div style="margin-top:12px"><button class="btn sec" id="cx">Fechar</button></div>`, { wide: true });
  md.q("#cx").onclick = md.close;
  md.querySelectorAll("[data-w]").forEach(b => b.onclick = () => { const t = lote.find(x => x.id === b.dataset.w); b.closest("tr").style.opacity = .5; msgPendencia(S.esc[t.escola_id], t); });
}

function editarAutomacao(a, done){
  const nova = !a.id; a = { tipo: "mensal", dia: 1, dias_antes: 60, prazo_dias: 10, visivel_escola: true, escolas_filtro: {}, responsaveis: [], ...a };
  const grupos = [...new Set(S.escolas.map(e => e.grupo).filter(Boolean))].sort(), dres = [...new Set(S.escolas.map(e => e.dre).filter(Boolean))].sort();
  const ck = (nome, v, lista) => `<label class="pess ${lista.includes(v) ? "on" : ""}"><input type="checkbox" name="${nome}" value="${esc(v)}" ${lista.includes(v) ? "checked" : ""}>${esc(v)}</label>`;
  const md = modal(`<h2>${nova ? "Nova automação" : "Editar automação"}</h2>
    <div class="field"><label class="f">Nome (para a equipe)</label><input class="in" id="aN" value="${esc(a.nome || "")}" placeholder="Ex.: Extratos bancários do mês"></div>
    <div class="grid3"><div class="field"><label class="f">Repetir</label><select class="in" id="aT">${Object.entries(TIPO_AUT).map(([k, l]) => `<option value="${k}" ${a.tipo === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="field" id="fDia"><label class="f">Dia do mês</label><input class="in" id="aD" type="number" min="1" max="31" value="${a.dia || 1}"></div>
      <div class="field" id="fData"><label class="f" id="lData">Data</label><input class="in" id="aDt" type="date" value="${a.data || ""}"></div>
      <div class="field" id="fAntes"><label class="f">Quantos dias antes</label><input class="in" id="aA" type="number" min="0" value="${a.dias_antes}"></div>
      <div class="field" id="fPrazo"><label class="f">Prazo da pendência (dias)</label><input class="in" id="aP" type="number" min="0" value="${a.prazo_dias}"></div></div>
    <div class="field"><label class="f">Título da pendência <span class="muted small">— use {mes_anterior}, {mes}, {ano}</span></label><input class="in" id="aTi" value="${esc(a.titulo || "")}" placeholder="Ex.: Extratos bancários de {mes_anterior}"></div>
    <div class="field"><label class="f">Descrição <span class="muted small">— também aceita {prazo}</span></label><textarea class="in" id="aDe" rows="3">${esc(a.descricao || "")}</textarea></div>
    <div class="field"><label class="f">Para quais escolas <span class="muted small">(nada marcado = todas as ativas)</span></label>
      <div class="small muted" style="margin:2px 0">Grupo</div><div class="pessoas">${grupos.map(g => ck("g", g, a.escolas_filtro.grupos || [])).join("")}</div>
      <div class="small muted" style="margin:6px 0 2px">DRE</div><div class="pessoas">${dres.map(d => ck("d", d, a.escolas_filtro.dres || [])).join("")}</div>
      <div class="small" id="aCnt" style="margin-top:6px"></div></div>
    <div class="field"><label class="f">Responsáveis na FAG <span class="muted small">(nada marcado = os responsáveis de cada escola)</span></label><div class="pessoas">${S.team.map(n => ck("r", n, a.responsaveis)).join("")}</div></div>
    <label class="small" style="display:flex;gap:6px;align-items:center;margin:6px 0 12px"><input type="checkbox" id="aV" ${a.visivel_escola ? "checked" : ""}> A escola vê (vira Pendência APM no portal). Desmarcado = tarefa interna da equipe.</label>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="ok">Salvar</button><button class="btn sec" id="cx">Cancelar</button>${!nova ? `<span style="flex:1"></span><button class="btn bad sm" id="del">Excluir</button>` : ""}</div><div class="err" id="er"></div>`, { wide: true });
  const marcados = n => [...md.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
  const pintar = () => { const t = md.q("#aT").value;
    md.q("#fDia").style.display = t === "mensal" ? "" : "none"; md.q("#fData").style.display = t === "mensal" ? "none" : "";
    md.q("#fAntes").style.display = t === "antes_data" ? "" : "none"; md.q("#fPrazo").style.display = t === "antes_data" ? "none" : "";
    md.q("#lData").textContent = t === "anual" ? "Dia/mês que repete" : "Data do prazo (ex.: prazo da SME)";
    md.q("#aCnt").innerHTML = `Vai para <b>${escolasDaRegra({ escolas_filtro: { grupos: marcados("g"), dres: marcados("d") } }).length}</b> escola(s) ativa(s).`; };
  md.querySelectorAll(".pessoas input").forEach(i => i.onchange = () => { i.closest(".pess").classList.toggle("on", i.checked); pintar(); });
  md.q("#aT").onchange = pintar; pintar();
  md.q("#cx").onclick = md.close;
  md.q("#del")?.addEventListener("click", async () => { if (!confirm("Excluir esta automação? As pendências já lançadas continuam.")) return; await S.api.remove("automacoes", { id: a.id }); md.close(); done(); });
  md.q("#ok").onclick = async () => {
    const t = md.q("#aT").value;
    const d = { nome: md.q("#aN").value.trim(), tipo: t, dia: t === "mensal" ? +md.q("#aD").value || 1 : null, data: t === "mensal" ? null : md.q("#aDt").value || null,
      dias_antes: +md.q("#aA").value || 0, prazo_dias: +md.q("#aP").value || 0, titulo: md.q("#aTi").value.trim(), descricao: md.q("#aDe").value.trim() || null,
      escolas_filtro: { grupos: marcados("g"), dres: marcados("d") }, responsaveis: marcados("r"), visivel_escola: md.q("#aV").checked };
    if (!d.nome || d.titulo.length < 3) return md.q("#er").textContent = "Preencha o nome e o título.";
    if (t !== "mensal" && !d.data && a.ativo) return md.q("#er").textContent = "Informe a data.";
    try { if (nova){ d.criado_por = S.me.nome; d.ativo = false; await S.api.insert("automacoes", d); } else await S.api.update("automacoes", { id: a.id }, d); md.close(); toast("Automação salva"); done(); }
    catch (e){ md.q("#er").textContent = e.message; }
  };
}

/* =============== AVISOS (popups para a equipe) =============== */
const hojeISO = () => today();
function avisoValeHoje(a, dia = hojeISO()){
  if (!a.ativo) return false;
  const d = +dia.slice(8, 10);
  if (a.modo === "periodo") return (!a.inicio || a.inicio <= dia) && (!a.fim || dia <= a.fim);
  if (a.modo === "datas") return (a.datas || []).includes(dia);
  if (a.modo === "mensal") return (a.dias_mes || []).includes(d);
  return false;
}
const avisoParaMim = a => a.para_todos || (a.pessoas || []).some(n => normNome(n) === normNome(S.me.nome)) || (a.papeis || []).includes(S.me.papel);
const quandoAviso = a => a.modo === "periodo" ? `${a.inicio ? fmtDate(a.inicio) : "sempre"} até ${a.fim ? fmtDate(a.fim) : "sem fim"}` : a.modo === "datas" ? (a.datas || []).map(x => fmtDate(x).slice(0, 5)).join(", ") : `todo mês, dia(s) ${(a.dias_mes || []).join(", ")}`;

async function mostrarAvisos(forcar){
  if (!S.me) return;
  const [avs, disp] = await Promise.all([S.api.select("avisos").catch(() => []), S.api.select("aviso_dispensas", { eq: { user_id: S.me.id } }).catch(() => [])]);
  const fora = new Set(disp.map(x => x.aviso_id)), dia = hojeISO();
  let lista = avs.filter(a => avisoValeHoje(a) && avisoParaMim(a) && !fora.has(a.id));
  if (!forcar) lista = lista.filter(a => { try { return !sessionStorage.getItem(`aviso_${a.id}_${dia}`); } catch { return true; } });
  if (!lista.length) return;
  lista.forEach(a => { try { sessionStorage.setItem(`aviso_${a.id}_${dia}`, "1"); } catch {} });
  const md = modal(`<h2>📢 ${lista.length === 1 ? "Aviso" : "Avisos"}</h2>
    ${lista.map(a => `<div class="notice ${a.cor === "warn" ? "warn" : "info"}" style="margin-bottom:10px"><b>${esc(a.titulo)}</b><div style="white-space:pre-wrap;margin-top:4px">${esc(a.texto)}</div>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" data-nao="${a.id}"> Não mostrar novamente</label></div>`).join("")}
    <button class="btn" id="okA">Entendi</button>`);
  md.q("#okA").onclick = async () => {
    const ids = [...md.querySelectorAll("[data-nao]:checked")].map(i => i.dataset.nao);
    if (ids.length) await S.api.insert("aviso_dispensas", ids.map(aviso_id => ({ aviso_id, user_id: S.me.id }))).catch(() => {});
    md.close();
  };
}

async function pgAvisos(c){
  const avs = await S.api.select("avisos", { order: ["criado_em", "desc"] }).catch(() => []);
  c.innerHTML = header("Avisos", `<button class="btn sec" id="btVer">Ver como popup</button> <button class="btn" id="btNovoAv">+ Novo aviso</button>`) +
    `<p class="small muted" style="margin:-6px 0 12px">Os avisos aparecem em janela quando a pessoa entra no CRM, nos dias configurados (uma vez por dia). Quem marcar "Não mostrar novamente" não vê mais aquele aviso.</p>
    <div class="card" style="padding:0;overflow:auto"><table class="bd"><thead><tr><th>Ativo</th><th>Aviso</th><th>Quando</th><th>Para quem</th><th></th></tr></thead><tbody>
    ${avs.map(a => `<tr><td><label class="switch"><input type="checkbox" data-on="${a.id}" ${a.ativo ? "checked" : ""}><span></span></label></td>
      <td><b>${esc(a.titulo)}</b>${avisoValeHoje(a) ? ` <span class="tag" style="background:#e3f6e8">aparece hoje</span>` : ""}<div class="small muted" style="max-width:520px">${esc(a.texto.slice(0, 140))}${a.texto.length > 140 ? "…" : ""}</div></td>
      <td class="small">${esc(quandoAviso(a))}</td><td class="small">${a.para_todos ? "Todos" : esc([...(a.papeis || []).map(p => PAPEIS[p] || p), ...(a.pessoas || [])].join(", ") || "Ninguém")}</td>
      <td><button class="btn sm sec" data-ed="${a.id}">Editar</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nenhum aviso.</td></tr>`}</tbody></table></div>`;
  $("#btNovoAv").onclick = () => editarAviso({}, () => pgAvisos(c));
  $("#btVer").onclick = () => mostrarAvisos(true).then(() => { if (!$(".modal")) toast("Nenhum aviso para você hoje."); });
  $$("[data-ed]", c).forEach(b => b.onclick = () => editarAviso(avs.find(a => a.id === b.dataset.ed), () => pgAvisos(c)));
  $$("[data-on]", c).forEach(i => i.onchange = async () => { await S.api.update("avisos", { id: i.dataset.on }, { ativo: i.checked }); toast(i.checked ? "Aviso ativado" : "Aviso desativado"); });
}

function editarAviso(a, done){
  const novo = !a.id; a = { para_todos: true, pessoas: [], papeis: [], modo: "periodo", inicio: today(), fim: "", datas: [], dias_mes: [], ativo: true, cor: "info", ...a };
  const equipe = [...new Set((S.perfis || []).filter(p => p.ativo && p.nome).map(p => p.nome))].sort();
  const ck = (nome, v, rot, lista) => `<label class="pess ${lista.includes(v) ? "on" : ""}"><input type="checkbox" name="${nome}" value="${esc(v)}" ${lista.includes(v) ? "checked" : ""}>${esc(rot)}</label>`;
  const md = modal(`<h2>${novo ? "Novo aviso" : "Editar aviso"}</h2>
    <div class="field"><label class="f">Título</label><input class="in" id="vT" value="${esc(a.titulo || "")}"></div>
    <div class="field"><label class="f">Mensagem</label><textarea class="in" id="vX" rows="4">${esc(a.texto || "")}</textarea></div>
    <div class="grid2"><div class="field"><label class="f">Quando aparece</label><select class="in" id="vM"><option value="periodo" ${a.modo === "periodo" ? "selected" : ""}>Por um período (de… até…)</option><option value="datas" ${a.modo === "datas" ? "selected" : ""}>Em datas específicas</option><option value="mensal" ${a.modo === "mensal" ? "selected" : ""}>Todo mês, em certos dias</option></select></div>
      <div class="field"><label class="f">Cor</label><select class="in" id="vC"><option value="info" ${a.cor !== "warn" ? "selected" : ""}>Azul (informação)</option><option value="warn" ${a.cor === "warn" ? "selected" : ""}>Amarelo (atenção)</option></select></div></div>
    <div class="grid2" id="mP"><div class="field"><label class="f">De</label><input class="in" type="date" id="vI" value="${a.inicio || ""}"></div><div class="field"><label class="f">Até <span class="muted small">(vazio = sem fim)</span></label><input class="in" type="date" id="vF" value="${a.fim || ""}"></div></div>
    <div class="field" id="mD"><label class="f">Datas <span class="muted small">(uma por linha, dd/mm/aaaa)</span></label><textarea class="in" id="vDs" rows="3">${(a.datas || []).map(x => fmtDate(x)).join("\n")}</textarea></div>
    <div class="field" id="mM"><label class="f">Dias do mês <span class="muted small">(ex.: 1, 2, 3 ou 10-12)</span></label><input class="in" id="vDm" value="${(a.dias_mes || []).join(", ")}"></div>
    <div class="field"><label class="f">Para quem</label><label class="small" style="display:flex;gap:6px;align-items:center;margin-bottom:6px"><input type="checkbox" id="vTodos" ${a.para_todos ? "checked" : ""}> Toda a equipe</label>
      <div id="vQuem"><div class="small muted">Por papel</div><div class="pessoas">${Object.entries({ master: "Gestor geral", lider: "Líder", assistente: "Assistente", colaborador: "Colaborador" }).map(([k, l]) => ck("p", k, l, a.papeis)).join("")}</div>
      <div class="small muted" style="margin-top:6px">Pessoas</div><div class="pessoas">${equipe.map(n => ck("n", n, n, a.pessoas)).join("")}</div></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" id="ok">Salvar</button><button class="btn sec" id="cx">Cancelar</button>${!novo ? `<button class="btn sec" id="zer" title="Volta a aparecer para quem marcou 'não mostrar novamente'">Mostrar de novo para todos</button><span style="flex:1"></span><button class="btn bad sm" id="del">Excluir</button>` : ""}</div><div class="err" id="er"></div>`, { wide: true });
  const pintar = () => { const m = md.q("#vM").value; md.q("#mP").style.display = m === "periodo" ? "" : "none"; md.q("#mD").style.display = m === "datas" ? "" : "none"; md.q("#mM").style.display = m === "mensal" ? "" : "none"; md.q("#vQuem").style.display = md.q("#vTodos").checked ? "none" : ""; };
  md.q("#vM").onchange = pintar; md.q("#vTodos").onchange = pintar; pintar();
  md.querySelectorAll(".pessoas input").forEach(i => i.onchange = () => i.closest(".pess").classList.toggle("on", i.checked));
  md.q("#cx").onclick = md.close;
  md.q("#del")?.addEventListener("click", async () => { if (!confirm("Excluir este aviso?")) return; await S.api.remove("avisos", { id: a.id }); md.close(); done(); });
  md.q("#zer")?.addEventListener("click", async () => { await S.api.remove("aviso_dispensas", { aviso_id: a.id }).catch(() => {}); toast("Pronto: o aviso volta a aparecer para todos"); });
  md.q("#ok").onclick = async () => {
    const datas = md.q("#vDs").value.split(/\n|,|;/).map(s => s.trim()).filter(Boolean).map(s => { const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null); });
    if (datas.includes(null)) return md.q("#er").textContent = "Confira as datas (formato dd/mm/aaaa).";
    const dias = []; md.q("#vDm").value.split(/[,; ]+/).filter(Boolean).forEach(p => { const [x, y] = p.split("-").map(Number); for (let i = x; i <= (y || x); i++) if (i >= 1 && i <= 31) dias.push(i); });
    const d = { titulo: md.q("#vT").value.trim(), texto: md.q("#vX").value.trim(), modo: md.q("#vM").value, cor: md.q("#vC").value,
      inicio: md.q("#vI").value || null, fim: md.q("#vF").value || null, datas, dias_mes: [...new Set(dias)].sort((p, q) => p - q),
      para_todos: md.q("#vTodos").checked, papeis: [...md.querySelectorAll("input[name=p]:checked")].map(i => i.value), pessoas: [...md.querySelectorAll("input[name=n]:checked")].map(i => i.value) };
    if (!d.titulo || !d.texto) return md.q("#er").textContent = "Preencha título e mensagem.";
    if (d.modo === "datas" && !d.datas.length) return md.q("#er").textContent = "Informe pelo menos uma data.";
    if (d.modo === "mensal" && !d.dias_mes.length) return md.q("#er").textContent = "Informe os dias do mês.";
    try { if (novo){ d.criado_por = S.me.nome; d.ativo = true; await S.api.insert("avisos", d); } else await S.api.update("avisos", { id: a.id }, d); md.close(); toast("Aviso salvo"); done(); }
    catch (e){ md.q("#er").textContent = e.message; }
  };
}

/* =============== DÚVIDAS (FAQ do portal) =============== */
async function pgDuvidas(c){
  const E = edita("duvidas");
  const fs = (await S.api.select("faq").catch(() => [])).sort((a, b) => a.categoria.localeCompare(b.categoria) || a.ordem - b.ordem);
  const cats = [...new Set(fs.map(f => f.categoria))];
  c.innerHTML = header("Dúvidas (FAQ)", E ? `<button class="btn" id="btNovaF">+ Nova pergunta</button>` : "") +
    `<p class="small muted" style="margin:-6px 0 12px">As perguntas <b>publicadas</b> aparecem para as escolas na aba <b>Dúvidas</b> do portal. Rascunhos ficam só aqui.</p>` +
    (cats.map(cat => `<div class="card"><h3 style="margin-top:0">${esc(cat)}</h3>${fs.filter(f => f.categoria === cat).map(f => `<details style="border-top:1px solid var(--line);padding:8px 0"><summary style="cursor:pointer;display:flex;justify-content:space-between;gap:8px"><span><b>${esc(f.pergunta)}</b> ${f.publicado ? "" : `<span class="tag" style="background:#fff3cf">rascunho</span>`}</span>${E ? `<button class="btn sm sec" data-ed="${f.id}">Editar</button>` : ""}</summary><div class="small" style="white-space:pre-wrap;margin-top:6px">${esc(f.resposta)}</div><div class="small muted" style="margin-top:4px">${f.atualizado_por ? "Atualizado por " + esc(f.atualizado_por) + " · " : ""}${fmtDate(f.atualizado_em)}</div></details>`).join("")}</div>`).join("") || `<div class="card muted">Nenhuma pergunta ainda.</div>`);
  const abrir = f => {
    const nova = !f.id; f = { categoria: cats[0] || "Geral", ordem: 100, publicado: true, ...f };
    const md = modal(`<h2>${nova ? "Nova pergunta" : "Editar pergunta"}</h2>
      <div class="grid2"><div class="field"><label class="f">Categoria</label><input class="in" id="fC" list="fCats" value="${esc(f.categoria)}"><datalist id="fCats">${cats.map(x => `<option>${esc(x)}</option>`).join("")}</datalist></div>
        <div class="field"><label class="f">Ordem <span class="muted small">(menor aparece antes)</span></label><input class="in" id="fO" type="number" value="${f.ordem}"></div></div>
      <div class="field"><label class="f">Pergunta</label><input class="in" id="fP" value="${esc(f.pergunta || "")}"></div>
      <div class="field"><label class="f">Resposta</label><textarea class="in" id="fR" rows="6">${esc(f.resposta || "")}</textarea></div>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-bottom:12px"><input type="checkbox" id="fPub" ${f.publicado ? "checked" : ""}> Publicada (as escolas veem)</label>
      <div style="display:flex;gap:8px"><button class="btn" id="ok">Salvar</button><button class="btn sec" id="cx">Cancelar</button>${!nova && isMaster() ? `<span style="flex:1"></span><button class="btn bad sm" id="del">Excluir</button>` : ""}</div><div class="err" id="er"></div>`, { wide: true });
    md.q("#cx").onclick = md.close;
    md.q("#del")?.addEventListener("click", async () => { if (!confirm("Excluir esta pergunta?")) return; await S.api.remove("faq", { id: f.id }); md.close(); pgDuvidas(c); });
    md.q("#ok").onclick = async () => {
      const d = { categoria: md.q("#fC").value.trim() || "Geral", ordem: +md.q("#fO").value || 100, pergunta: md.q("#fP").value.trim(), resposta: md.q("#fR").value.trim(), publicado: md.q("#fPub").checked, atualizado_por: S.me.nome, atualizado_em: new Date().toISOString() };
      if (d.pergunta.length < 5 || d.resposta.length < 5) return md.q("#er").textContent = "Preencha a pergunta e a resposta.";
      try { nova ? await S.api.insert("faq", d) : await S.api.update("faq", { id: f.id }, d); md.close(); toast("Salvo"); pgDuvidas(c); } catch (e){ md.q("#er").textContent = e.message; }
    };
  };
  $("#btNovaF")?.addEventListener("click", () => abrir({}));
  $$("[data-ed]", c).forEach(b => b.onclick = ev => { ev.preventDefault(); abrir(fs.find(f => f.id === b.dataset.ed)); });
}

/* =============== PAINEL DA DIRETORIA =============== */
// registra uso do CRM (a cada ~5 min de atividade) para a análise por colaborador
let _pingEm = 0;
function iniciarUso(){
  const ping = () => { if (!S.me || S.api.demo) return; if (Date.now() - ultimoUso > 5 * 60000) return; if (Date.now() - _pingEm < 4.5 * 60000) return; _pingEm = Date.now(); S.api.rpc("registrar_uso", {}).catch(() => {}); };
  setTimeout(ping, 3000); setInterval(ping, 60000);
}
const horasEntre = (a, b) => (new Date(b) - new Date(a)) / 36e5;
const fmtHoras = h => h == null || isNaN(h) ? "–" : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1).replace(".", ",")} h` : `${(h / 24).toFixed(1).replace(".", ",")} dias`;
const mediana = v => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

async function dadosDiretoria(mesRef){
  const ini = mesRef + "-01", fimD = new Date(+mesRef.slice(0, 4), +mesRef.slice(5, 7), 0), fim = `${mesRef}-${String(fimD.getDate()).padStart(2, "0")}`;
  const [ms, ts, cs, hs, uso] = await Promise.all([
    S.api.select("mensalidades"), S.api.select("tarefas"),
    S.api.select("comentarios", { order: ["criado_em"] }).catch(() => []),
    S.api.select("historico", { gte: { quando: ini } }).catch(() => []),
    S.api.select("uso_diario", { gte: { dia: ini }, lte: { dia: fim } }).catch(() => [])]);
  const hojeComp = today().slice(0, 7) + "-01";
  const ativos = new Set(S.escolas.filter(e => e.situacao === "ativa").map(e => e.id));
  const atr = ms.filter(m => ativos.has(m.escola_id) && emAtraso(m, hojeComp));
  const agrupa = chave => { const o = {}; atr.forEach(m => { const k = S.esc[m.escola_id]?.[chave] || "—"; o[k] ??= { v: 0, n: 0, esc: new Set() }; o[k].v += totMes(m); o[k].n++; o[k].esc.add(m.escola_id); });
    return Object.entries(o).map(([k, x]) => ({ k, v: r2(x.v), n: x.n, e: x.esc.size })).sort((a, b) => b.v - a.v); };
  const doMes = ms.filter(m => ativos.has(m.escola_id) && m.competencia === ini);
  const prev = { previsto: somaMes(doMes), recebido: somaMes(doMes.filter(m => m.status === "pago")), aberto: somaMes(doMes.filter(m => m.status !== "pago")),
    atrasoTotal: somaMes(atr), escolasAtraso: new Set(atr.map(m => m.escola_id)).size,
    recebidoNoMes: somaMes(ms.filter(m => m.status === "pago" && m.data >= ini && m.data <= fim)) };
  // solicitações das escolas: tempo até a 1ª resposta da FAG
  const porTarefa = {}; cs.forEach(k => (porTarefa[k.tarefa_id] ||= []).push(k));
  const sols = ts.filter(t => t.origem === "escola" && t.criado_em >= ini && t.criado_em <= fim + "T23:59:59");
  const resp = sols.map(t => { const r = (porTarefa[t.id] || []).find(k => k.autor_tipo === "fag"); return { t, quem: r?.autor_nome, h: r ? horasEntre(t.criado_em, r.criado_em) : null }; });
  const tempos = resp.filter(x => x.h != null).map(x => x.h);
  const solic = { total: sols.length, respondidas: tempos.length, semResposta: resp.filter(x => x.h == null && x.t.status !== "concluida").length,
    media: tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null, mediana: mediana(tempos), em24: tempos.filter(h => h <= 24).length };
  // por pessoa
  const equipe = (S.perfis || []).filter(p => p.ativo && p.nome);
  const hojeD = today();
  const pessoas = equipe.map(p => {
    const nome = p.nome, n = normNome(nome);
    const minhas = ts.filter(t => (t.responsaveis || []).some(x => normNome(x) === n || n.startsWith(normNome(x) + " ")));
    const abertas = minhas.filter(t => t.status !== "concluida"), vencidas = abertas.filter(t => t.prazo && t.prazo < hojeD);
    const concl = minhas.filter(t => t.concluido_em && t.concluido_em >= ini && t.concluido_em <= fim + "T23:59:59");
    const conclPrazo = concl.filter(t => !t.prazo || t.concluido_em.slice(0, 10) <= t.prazo).length;
    const msgs = cs.filter(k => k.autor_tipo === "fag" && normNome(k.autor_nome) === n && k.criado_em >= ini && k.criado_em <= fim + "T23:59:59").length;
    const criadas = ts.filter(t => normNome(t.criado_por) === n && t.criado_em >= ini && t.criado_em <= fim + "T23:59:59").length;
    const alteracoes = hs.filter(h => normNome(h.usuario_nome) === n && h.quando <= fim + "T23:59:59").length;
    const baixas = hs.filter(h => normNome(h.usuario_nome) === n && h.tabela === "mensalidades" && h.depois?.status === "pago" && h.antes?.status !== "pago").length;
    const u = uso.filter(x => x.user_id === p.id), dias = u.length, horas = u.reduce((a, x) => a + x.pings, 0) * 5 / 60;
    const meusTempos = resp.filter(x => x.h != null && normNome(x.quem) === n).map(x => x.h);
    // nota de uso (0 a 100): presença, cumprimento de prazo, uso das ferramentas e pendências em dia
    const diasUteis = Math.max(1, [...Array(+fim.slice(8))].map((_, i) => new Date(+mesRef.slice(0, 4), +mesRef.slice(5, 7) - 1, i + 1)).filter(d => d.getDay() % 6 && d <= new Date()).length);
    const pPres = Math.min(1, dias / diasUteis), pPrazo = concl.length ? conclPrazo / concl.length : (abertas.length ? 0.5 : 1);
    const pFerr = Math.min(1, (msgs + criadas + alteracoes + concl.length) / 40), pDia = abertas.length ? 1 - vencidas.length / abertas.length : 1;
    const nota = Math.round(100 * (0.25 * pPres + 0.25 * pPrazo + 0.3 * pFerr + 0.2 * pDia));
    return { nome, papel: p.papel, abertas: abertas.length, vencidas: vencidas.length, concl: concl.length, conclPrazo, msgs, criadas, alteracoes, baixas, dias, horas, diasUteis,
      ultima: u.length ? u.map(x => x.ultima).sort().pop() : null, tempoResp: meusTempos.length ? mediana(meusTempos) : null, nota };
  }).sort((a, b) => b.nota - a.nota);
  return { mesRef, ini, fim, porGrupo: agrupa("grupo"), porDre: agrupa("dre"), prev, solic, pessoas };
}

async function pgDiretoria(c){
  const mesRef = pgDiretoria.mes ||= today().slice(0, 7);
  c.innerHTML = header("Painel da diretoria", `<input class="in" type="month" id="dMes" value="${mesRef}" style="width:auto"> <button class="btn" id="btPdf">📄 Relatório do mês (PDF)</button>`) + `<div class="muted">Carregando…</div>`;
  const D = await dadosDiretoria(mesRef);
  const barra = (v, max, cor = "var(--blue)") => `<div style="background:#eef1f6;border-radius:6px;height:8px;min-width:80px"><div style="width:${max ? Math.min(100, v / max * 100) : 0}%;height:8px;border-radius:6px;background:${cor}"></div></div>`;
  const tabAtr = (lista, rot) => { const max = Math.max(...lista.map(x => x.v), 0); return `<table class="bd"><thead><tr><th>${rot}</th><th style="text-align:right">Em atraso</th><th>Escolas</th><th></th></tr></thead><tbody>${lista.map(x => `<tr><td><b>${esc(x.k)}</b></td><td style="text-align:right">${brl(x.v)}</td><td class="small">${x.e}</td><td style="width:30%">${barra(x.v, max, "var(--bad)")}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Nada em atraso.</td></tr>`}</tbody></table>`; };
  const corNota = n => n >= 75 ? "#00c875" : n >= 50 ? "#fdab3d" : "#df2f4a";
  c.innerHTML = header("Painel da diretoria", `<input class="in" type="month" id="dMes" value="${mesRef}" style="width:auto"> <button class="btn" id="btPdf">📄 Relatório do mês (PDF)</button>`) + `
    <div class="kpis">
      <div class="kpi"><div class="l">Previsto ${compLabel(D.ini)}</div><div class="v">${brl(D.prev.previsto)}</div><div class="s">recebido ${brl(D.prev.recebido)} · falta ${brl(D.prev.aberto)}</div></div>
      <div class="kpi"><div class="l">Recebido no mês (todas as competências)</div><div class="v">${brl(D.prev.recebidoNoMes)}</div><div class="s">pela data da baixa</div></div>
      <div class="kpi"><div class="l">Inadimplência total</div><div class="v" style="color:var(--bad)">${brl(D.prev.atrasoTotal)}</div><div class="s">${D.prev.escolasAtraso} escola(s) com atraso</div></div>
      <div class="kpi"><div class="l">Resposta às escolas</div><div class="v">${fmtHoras(D.solic.mediana)}</div><div class="s">mediana · ${D.solic.respondidas}/${D.solic.total} respondidas · ${D.solic.em24} em até 24h${D.solic.semResposta ? ` · <b style="color:var(--bad)">${D.solic.semResposta} sem resposta</b>` : ""}</div></div></div>
    <div class="grid2"><div class="card"><h3 style="margin-top:0">Inadimplência por grupo</h3>${tabAtr(D.porGrupo, "Grupo")}</div><div class="card"><h3 style="margin-top:0">Inadimplência por DRE</h3>${tabAtr(D.porDre, "DRE")}</div></div>
    <div class="card"><h3 style="margin-top:0">Pendências por pessoa</h3><table class="bd"><thead><tr><th>Pessoa</th><th>Abertas</th><th>Vencidas</th><th>Concluídas no mês</th><th>No prazo</th></tr></thead><tbody>
      ${D.pessoas.map(p => `<tr><td><b>${esc(p.nome)}</b></td><td>${p.abertas}</td><td style="${p.vencidas ? "color:var(--bad);font-weight:700" : ""}">${p.vencidas}</td><td>${p.concl}</td><td>${p.concl ? Math.round(p.conclPrazo / p.concl * 100) + "%" : "–"}</td></tr>`).join("")}</tbody></table></div>
    <div class="card"><h3 style="margin-top:0">Uso do CRM por colaborador</h3>
      <p class="small muted" style="margin-top:-4px">Nota de 0 a 100: presença no CRM (25%), tarefas concluídas no prazo (25%), uso das ferramentas — mensagens, lançamentos, baixas e alterações (30%) — e pendências em dia (20%). A presença começou a ser medida em 03/12/2026.</p>
      <div style="overflow:auto"><table class="bd"><thead><tr><th>Pessoa</th><th>Nota</th><th>Dias no CRM</th><th>Tempo de uso</th><th>Mensagens</th><th>Lançou</th><th>Baixas</th><th>Alterações</th><th>Resp. às escolas</th><th>Última atividade</th></tr></thead><tbody>
      ${D.pessoas.map(p => `<tr><td><b>${esc(p.nome)}</b><div class="small muted">${esc(PAPEIS[p.papel] || p.papel)}</div></td>
        <td style="min-width:110px"><b style="color:${corNota(p.nota)}">${p.nota}</b>${barra(p.nota, 100, corNota(p.nota))}</td>
        <td>${p.dias}/${p.diasUteis}</td><td>${fmtHoras(p.horas)}</td><td>${p.msgs}</td><td>${p.criadas}</td><td>${p.baixas}</td><td>${p.alteracoes}</td><td>${fmtHoras(p.tempoResp)}</td><td class="small">${p.ultima ? fmtDate(p.ultima) : "–"}</td></tr>`).join("")}</tbody></table></div></div>`;
  $("#dMes").onchange = e => { pgDiretoria.mes = e.target.value || today().slice(0, 7); pgDiretoria(c); };
  $("#btPdf").onclick = async () => { const b = $("#btPdf"); b.disabled = true; b.textContent = "Gerando…";
    try { const { relatorioPdf } = await ctrMod(); baixarBlob(await relatorioPdf(D, { brl, fmtHoras, compLabel, PAPEIS, gerado: `${fmtDate(new Date().toISOString())} por ${S.me.nome}` }), `Relatorio_FAG_Escolas_${D.mesRef}.pdf`); }
    catch (e){ toast("Erro: " + e.message); }
    b.disabled = false; b.textContent = "📄 Relatório do mês (PDF)"; };
}

/* =============== EQUIPE (só gestor geral) =============== */
// uma coluna por aba do menu (Automações, Avisos, Equipe e Configurações são só do gestor geral)
const MODULOS = [["escolas","Escolas"],["acessos","Acessos SIG / Web"],["contratos","Renovação"],["mensalidades","Mensalidades"],["prestacoes","Prestações"],["contabil","Contábil"],["atas","ATA Bienal"],["vacancia","ATA Vacância"],["pendencias","Pendências APM"],["tarefas","Tarefas internas"],["duvidas","Dúvidas (FAQ)"],["diretoria","Painel diretoria"]];
const PRESET = {
  lider: Object.fromEntries(MODULOS.filter(([k]) => k !== "diretoria").map(([k]) => [k, "editar"])),
  assistente: Object.fromEntries(MODULOS.filter(([k]) => k !== "diretoria").map(([k]) => [k, "editar"])),
  colaborador: Object.fromEntries(MODULOS.filter(([k]) => k !== "diretoria").map(([k]) => [k, "ver"])),
};
async function pgEquipe(c){
  const ps = await S.api.select("perfis", { order: ["nome"] });
  const NIV = [["", "—", "#e9e4d2"], ["ver", "Ver", "#66c8f0"], ["editar", "Editar", "#63b231"]];
  c.innerHTML = header("Equipe") + `<div class="notice info small">Cada pessoa cria o próprio acesso em <b>Primeiro acesso</b> (só e-mails @fagcontabilidade.com.br). Aqui você libera, escolhe o <b>papel</b> e personaliza o que cada um <b>vê</b> ou pode <b>editar</b> em cada módulo.
      Ao trocar o papel, as permissões voltam ao padrão dele (Líder e Assistente: editar tudo · Colaborador: só ver) e depois podem ser ajustadas uma a uma.
      O valor do ano anterior e a aprovação de propostas continuam só com o gestor geral. <b>Automações, Avisos, Equipe e Configurações</b> são sempre só do gestor geral.</div>
    <div class="card" style="padding:0;overflow:auto"><table class="bd"><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Ativo</th>${MODULOS.map(([, l]) => `<th class="c">${l}</th>`).join("")}</tr></thead><tbody>
    ${ps.map(p => { const pm = p.permissoes || {}; const eu = p.id === S.me.id;
      return `<tr data-id="${p.id}"><td><input class="in cell-in" data-k="nome" value="${esc(p.nome)}"></td><td class="small">${esc(p.email)}</td>
      <td><select class="in cell-in" data-k="papel" ${eu ? "disabled" : ""}>${["master","lider","assistente","colaborador"].map(x => `<option value="${x}" ${(p.papel === x || (p.papel === "gestor" && x === "lider")) ? "selected" : ""}>${PAPEIS[x]}</option>`).join("")}</select></td>
      <td class="c"><input type="checkbox" data-k="ativo" ${p.ativo ? "checked" : ""} ${eu ? "disabled" : ""}></td>
      ${MODULOS.map(([k]) => p.papel === "master" ? `<td class="c small muted">Editar</td>` : `<td class="c"><select class="in cell-in" data-m="${k}" style="min-width:90px">${NIV.map(([v, l]) => `<option value="${v}" ${(pm[k] || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></td>`).join("")}</tr>`; }).join("")}
    </tbody></table></div>`;
  $$("tr[data-id]", c).forEach(tr => {
    const id = tr.dataset.id; const p = ps.find(x => x.id === id);
    const save = async patch => { try { await S.api.update("perfis", { id }, patch); Object.assign(p, patch); toast("Salvo"); } catch (e){ toast("Erro: " + e.message); } };
    tr.querySelector("[data-k=nome]").onchange = e => save({ nome: e.target.value.trim() });
    tr.querySelector("[data-k=papel]").onchange = async e => { const papel = e.target.value;
      await save(papel === "master" ? { papel } : { papel, permissoes: { ...PRESET[papel] } }); pgEquipe(c); };
    tr.querySelector("[data-k=ativo]").onchange = e => save({ ativo: e.target.checked });
    const paint = sl => { const n = NIV.find(x => x[0] === sl.value); sl.style.background = n[2]; sl.style.color = sl.value ? "#fff" : "#555"; sl.style.fontWeight = 600; };
    $$("[data-m]", tr).forEach(sl => { paint(sl); sl.onchange = () => { paint(sl); const pm = { ...(p.permissoes || {}) }; if (sl.value) pm[sl.dataset.m] = sl.value; else delete pm[sl.dataset.m]; save({ permissoes: pm }); }; });
  });
}

/* =============== CONFIGURAÇÕES (só gestor geral) =============== */
async function pgConfig(c){
  const cfg = S.cfg;
  const aud = await S.api.select("auditoria", { order: ["quando", "desc"] }).catch(() => []);
  const pn = Object.fromEntries((S.perfis || []).map(p => [p.id, p.nome]));
  c.innerHTML = header("Configurações") + `
    <div class="card"><h2>Campanha de renovação</h2><div class="grid4">
      <div class="field"><label class="f">Ano do contrato</label><input class="in" id="cAno" type="number" value="${cfg.ano}"></div>
      <div class="field"><label class="f">Recálculo de guias (R$/mês)</label><input class="in" id="cGuia" type="number" step="0.01" value="${cfg.valorGuia}"></div>
      <div class="field"><label class="f">Vigência</label><input class="in" id="cVig" value="${esc(cfg.vigencia)}"></div>
      <div class="field"><label class="f">Recebendo propostas</label><select class="in" id="cAb"><option value="1">Sim</option><option value="0" ${cfg.aberto ? "" : "selected"}>Não (prazo encerrado)</option></select></div></div>
      <button class="btn" id="svCfg">Salvar</button></div>
    <div class="card"><h2>Importar do monday</h2><p class="small muted">Lê os quadros da pasta <b>Escolas</b> no monday e atualiza o CRM. <b>Nada é alterado ou apagado no monday.</b> Pode repetir quantas vezes quiser até janeiro: os registros são atualizados, não duplicados. A renovação do ano da campanha não é sobrescrita.</p>
      <button class="btn" id="btMon">Abrir importador</button>
      <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
      <h3 style="margin:0 0 4px">Arquivos da galeria (Balancetes)</h3>
      <p class="small muted" style="margin:0 0 10px">Copia para os <b>Arquivos</b> de cada escola os recibos de ECD/ECF e balancetes que estão na aba "Arquivos" das escolas no quadro Balancetes 2025 do monday (o de 2026 tinha só cópias). Os arquivos passam a ficar guardados no CRM. Pode repetir: o que já foi copiado é pulado.</p>
      <button class="btn sec" id="btGal">Copiar arquivos da galeria</button></div>
    <div class="card"><h2>Cópia de segurança</h2><p class="small muted">Faça a cada 10 dias (o CRM avisa você). São dois downloads: a <b>planilha com todos os dados</b> (escolas, contratos, mensalidades, prestações, contábil, ATA, pendências e tarefas, conversas, histórico) e um <b>ZIP com todos os arquivos</b> (contratos, comprovantes, recibos). As senhas SIG / Web <b>não</b> vão na cópia: ficam só no banco, criptografadas. Guarde os dois em local protegido da FAG.</p>
      <div id="bkpInfo" class="small" style="margin-bottom:10px"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="btBkp">⬇ 1. Baixar planilha de dados</button><button class="btn sec" id="btBkpArq">⬇ 2. Baixar arquivos (ZIP)</button></div></div>
    <div class="card"><h2>Modelo do contrato</h2><div id="modeloInfo" class="small muted">Carregando…</div>
      <p class="small muted">Arquivo Word com os campos entre chaves: {{ANO_CONTRATO}}, {{NOME_DA_ESCOLA}}, {{CNPJ}}, {{NOME_DOS_RESPONSAVEL}}, {{NUMERO_RG}}, {{NUMERO_CPF}}, {{VALOR_ANUAL_NUM}}, {{VALOR_ANUAL_EXT}}, {{VALOR_MENSAL_NUM}}, {{VALOR_MENSAL_EXT}}, {{VALOR_MENSAL_PACTO_NUM}}, {{VALOR_MENSAL_PACTO_EXT}}, {{VIGENCIA_CONTRATO}}. Ao aprovar uma proposta, o contrato sai preenchido em PDF e Word e fica nos Arquivos da escola.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn sec" style="cursor:pointer">⬆ Enviar modelo (.docx)<input type="file" id="modeloUp" accept=".docx" hidden></label>
        <button class="btn sec" id="modeloDown">⬇ Baixar modelo atual</button><button class="btn sec" id="modeloTeste">🧪 Gerar exemplo (dados fictícios)</button></div></div>
    <div class="card"><h2>Modelos da ATA (Bienal e Vacância)</h2><p class="small muted" style="margin-top:0">Bienal: 12 modelos em Word (6 dos cartórios normais e 6 do 8º Cartório). Vacância: 10 modelos (5 + 5). Envie todos de uma vez: o CRM reconhece cada um pelo nome do arquivo (ATA_Bienal_Normal_1_… / ATA_Vacancia_8Cartorio_3_…). Os modelos ficam só no armazenamento privado do CRM.</p>
      ${isMaster() ? `<label class="btn sec" style="cursor:pointer">⬆ Enviar modelos (.docx)<input type="file" id="ataModUp" accept=".docx" multiple hidden></label>` : ""}<div id="ataMods" style="margin-top:10px" class="small muted">Carregando…</div></div>
    <div class="card"><h2>Histórico de alterações</h2><p class="small muted" style="margin-top:0">Tudo o que muda nas mensalidades e nos acessos SIG / Senha Web fica registrado: quem mudou, quando, o que era antes e o que ficou. O gestor geral pode <b>desfazer</b> qualquer alteração. Senhas apagadas ou trocadas podem ser vistas aqui para recadastrar.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" id="btHistAcc">🔐 Histórico dos acessos SIG / Web</button><button class="btn sec" id="btHistMens">💲 Histórico das mensalidades</button></div></div>
    <div class="card"><h2>Registro de acessos sensíveis</h2><ul class="list">${aud.slice(0, 50).map(a => `<li><span>${esc(pn[a.quem] || "?")} · ${esc(a.acao)} ${a.registro && S.esc[a.registro] ? "· " + esc(S.esc[a.registro].nome) : ""}</span><span class="small muted">${fmtDate(a.quando)}</span></li>`).join("") || "<li class='muted'>Nada registrado.</li>"}</ul></div>`;
  $("#svCfg").onclick = async () => { const v = { ano: +$("#cAno").value, valorGuia: r2(+$("#cGuia").value), vigencia: $("#cVig").value.trim(), aberto: $("#cAb").value === "1" };
    await S.api.upsert("config", [{ chave: "campanha", valor: v }], "chave"); S.cfg = v; toast("Configuração salva"); };
  $("#btMon").onclick = () => abrirImportador(S, async () => { setEscolas(await S.api.select("escolas", { order: ["nome"] })); });
  $("#btGal").onclick = copiarGaleriaMonday;
  $("#btHistAcc").onclick = () => abrirHistorico("escolas_acessos");
  ligarModeloContrato();
  ligarModelosAta();
  $("#btHistMens").onclick = () => abrirHistorico("mensalidades");
  $("#btBkp").onclick = async () => {
    const b = $("#btBkp"); b.disabled = true; b.textContent = "Gerando…";
    try {
      const X = await xlsx(), wb = X.utils.book_new();
      const tabelas = ["escolas","contratos","contratos_privado","mensalidades","prestacoes","balancetes","atas","tarefas","comentarios","escola_arquivos","perfis","config","historico","auditoria","tarefa_vistas","ata_eleicoes"];
      for (const t of tabelas){
        const rows = (await S.api.select(t).catch(() => [])).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === "object" ? JSON.stringify(v) : v])));
        X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rows.length ? rows : [{ vazio: "" }]), t.slice(0, 31));
      }
      const acc = await S.api.select("escolas_acessos", { cols: "escola_id,sig_login" }).catch(() => []);
      X.utils.book_append_sheet(wb, X.utils.json_to_sheet(acc.length ? acc : [{ vazio: "" }]), "acessos_sem_senha");
      X.writeFile(wb, `backup_crm_fag_escolas_${today()}.xlsx`);
      audit("backup", "config", null);
      await S.api.upsert("config", [{ chave: "ultimo_backup", valor: { em: new Date().toISOString(), por: S.me.nome } }], "chave").catch(() => {});
      toast("Planilha de dados baixada. Agora baixe também os arquivos (ZIP)."); avisoBackup(); pintarBkp();
    } catch (e){ toast("Erro: " + e.message); }
    b.disabled = false; b.textContent = "⬇ 1. Baixar planilha de dados";
  };
  // todos os arquivos guardados no CRM, em um ZIP (pastas por escola)
  $("#btBkpArq").onclick = async () => {
    const b = $("#btBkpArq"); b.disabled = true;
    try {
      const { PizZip } = await import("./vendor/contrato-libs.js");
      const arqs = (await S.api.select("escola_arquivos", { cols: "escola_id,nome,path" })).filter(a => a.path);
      const extras = [];   // modelo do contrato e arquivos de pendências/contratos que não estão na lista
      const mod = await infoModelo().catch(() => null); if (mod?.path) extras.push({ path: mod.path, pasta: "_modelo_do_contrato", nome: mod.nome || "modelo.docx" });
      const zip = new PizZip(), vistos = new Set(); let ok = 0, falha = 0, bytes = 0;
      const nomePasta = id => (S.esc[id]?.nome || id || "geral").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
      const lista = [...arqs.map(a => ({ path: a.path, pasta: nomePasta(a.escola_id), nome: a.nome || a.path.split("/").pop() })), ...extras];
      for (let i = 0; i < lista.length; i++){
        const a = lista[i]; if (vistos.has(a.path)) continue; vistos.add(a.path);
        b.textContent = `Baixando ${i + 1} de ${lista.length}…`;
        try { const r = await fetch(await S.api.files.url(a.path)); if (!r.ok) throw 0; const buf = await r.arrayBuffer(); bytes += buf.byteLength;
          const base = a.path.split("/").pop(); zip.file(`${a.pasta}/${base}`, buf); ok++; } catch { falha++; }
      }
      b.textContent = "Compactando…";
      baixarBlob(zip.generate({ type: "blob" }), `backup_arquivos_fag_escolas_${today()}.zip`);
      audit("backup_arquivos", "config", null, { arquivos: ok, falhas: falha });
      toast(`ZIP baixado: ${ok} arquivo(s), ${(bytes / 1048576).toFixed(1).replace(".", ",")} MB${falha ? ` · ${falha} não encontrado(s)` : ""}`);
    } catch (e){ toast("Erro: " + e.message); }
    b.disabled = false; b.textContent = "⬇ 2. Baixar arquivos (ZIP)";
  };
  async function pintarBkp(){ const el = $("#bkpInfo"); if (!el) return; const u = await ultimoBackup();
    el.innerHTML = u ? `Última cópia: <b>${fmtDate(u.em)}</b> por ${esc(u.por || "")} · próxima em <b>${fmtDate(new Date(new Date(u.em).getTime() + 10 * 864e5).toISOString())}</b>` : `<span style="color:var(--bad)">Nenhuma cópia feita ainda.</span>`; }
  pintarBkp();
}
