// ===================== Portal da escola (acesso só pela chave) =====================
import { getApi } from "./api.js";
import { $, $$, esc, r2, arred, brl, fmtDate, fmtCpf, fmtRg, fmtRgDigitando, cpfOk, onlyDig, emailOk, normKey, fmtKey, toast, compLabel, ST, chip, VERBAS } from "./util.js";

const P = { api: null, key: null, d: null, tab: "renovacao", sel: { ata: false, scan: false, guia: false }, staff: null };
const SERV = {
  ata:  { nome: "Alteração de ATAs, Estatuto e DBE", desc: "1 mensalidade dividida por 12 meses", grupos: ["A","B"] },
  scan: { nome: "Notas escaneadas/digitalizadas para o Sistema SEI", desc: "1 mensalidade dividida por 12 meses", grupos: ["B"] },
  guia: { nome: "Recálculo de guias e TFE não pagas pela APM", desc: "Valor fixo mensal", grupos: ["A","B"] },
};
const ERROS = { CHAVE_INVALIDA: "Chave não encontrada. Confira se digitou corretamente.", PRAZO_ENCERRADO: "O prazo para envio está encerrado. Fale com a FAG.",
  PROPOSTA_FECHADA: "Esta proposta já foi analisada pela FAG.", CPF_INVALIDO: "CPF inválido.", RG_INVALIDO: "Informe o RG do responsável.", LIMITE_DIARIO: "Limite de solicitações do dia atingido.", SEM_PROPOSTA: "Ainda não há proposta para a sua escola.",
  MUITAS_TENTATIVAS: "Muitas tentativas com chave errada. Por segurança, aguarde 15 minutos e tente de novo.",
  ARQUIVO_GRANDE: "Arquivo muito grande (máximo 15 MB).", TIPO_INVALIDO: "Tipo de arquivo não aceito. Envie PDF, foto, Word ou Excel.", LIMITE_ARQUIVOS: "Limite de arquivos do dia atingido.",
  ARQUIVO_INVALIDO: "Arquivo não disponível.", ARQUIVO_NAO_ENCONTRADO: "Arquivo não encontrado." };
const msgErro = e => { const k = Object.keys(ERROS).find(x => String(e.message).includes(x)); return k ? ERROS[k] : "Não foi possível concluir agora. Tente novamente em instantes."; };

(async () => {
  P.api = await getApi();
  if (P.api.demo){ $("#demoBanner").classList.remove("hidden"); P.api.seedDemo(); }
  // se for alguém da FAG logado no CRM (mesmo navegador), registra quem preencheu
  P.api.auth.onChange(u => { P.staff = u && u.ativo ? u : null; });
  const k = new URLSearchParams(location.search).get("k");
  if (k){ $("#inKey").value = fmtKey(normKey(k)); acessar(); }
})();
$("#inKey").addEventListener("input", e => { const v = normKey(e.target.value).slice(0, 8); e.target.value = v.length > 4 ? v.slice(0, 4) + "-" + v.slice(4) : v; });
$("#inKey").addEventListener("keydown", e => { if (e.key === "Enter") acessar(); });
$("#btKey").onclick = acessar;
$("#lnkSair").onclick = e => { e.preventDefault(); history.replaceState(null, "", location.pathname); location.reload(); };

// segurança: fecha o portal depois de 20 minutos sem uso (celular esquecido aberto, computador compartilhado)
let ultimoUso = Date.now();
["click", "keydown", "touchstart", "scroll"].forEach(ev => addEventListener(ev, () => ultimoUso = Date.now(), { passive: true, capture: true }));
const checarInatividade = () => { if (P.key && Date.now() - ultimoUso > 20 * 60000){ P.key = null; history.replaceState(null, "", location.pathname); location.reload(); } };
setInterval(checarInatividade, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checarInatividade(); });

async function acessar(){
  const k = normKey($("#inKey").value); $("#keyErr").textContent = "";
  if (k.length !== 8) return $("#keyErr").textContent = "A chave tem 8 caracteres.";
  $("#btKey").disabled = true;
  try { P.key = k; await carregar(); $("#stepKey").classList.add("hidden"); $("#stepApp").classList.remove("hidden");
    if (location.search) history.replaceState(null, "", location.pathname); }   // tira a chave da barra de endereço
  catch (e){ $("#keyErr").textContent = msgErro(e); }
  finally { $("#btKey").disabled = false; }
}
async function carregar(){
  P.d = await P.api.rpc("portal_dados", { p_chave: P.key });
  const p = P.d.proposta; if (p) P.sel = { ata: !!p.ata, scan: !!p.scan, guia: !!p.guia };
  $("#sNome").textContent = P.d.escola.nome; $("#sCnpj").textContent = "CNPJ " + P.d.escola.cnpj;
  if (!p && P.tab === "renovacao") P.tab = "mensalidades";
  render();
}
function render(){
  const d = P.d;
  const abertas = d.solicitacoes.filter(s => s.status !== "concluida").length;
  const tabs = [d.proposta && ["renovacao", d.proposta.status === "aprovada" ? `Contrato ${d.campanha.ano}` : `Renovação ${d.campanha.ano}`, d.proposta.status === "pendente" || d.proposta.status === "ajuste" ? "!" : ""],
    ["mensalidades", "Mensalidades", d.mensalidades.length || ""], ["pendencias", "Pendências", d.pendencias.length || ""], ["solicitacoes", "Solicitações", abertas || ""], (d.faq || []).length && ["duvidas", "Dúvidas", ""]].filter(Boolean);
  $("#ptabs").innerHTML = tabs.map(([k, l, b]) => `<button class="ptab ${k === P.tab ? "on" : ""}" data-t="${k}">${l}${b !== "" ? `<span class="bd">${b}</span>` : ""}</button>`).join("");
  $$(".ptab").forEach(b => b.onclick = () => { P.tab = b.dataset.t; render(); });
  ({ renovacao: tRenovacao, mensalidades: tMensalidades, pendencias: tPendencias, solicitacoes: tSolicitacoes, duvidas: tDuvidas })[P.tab]($("#pBody"));
}

/* ---------- Dúvidas (FAQ) ---------- */
function tDuvidas(el){
  const fs = P.d.faq || [], sem = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  el.innerHTML = `<div class="card"><h2>Dúvidas frequentes</h2><input class="in" id="qF" placeholder="🔎 Buscar: pagamento, contrato, chave, documentos…" autocomplete="off"><div id="lF" style="margin-top:10px"></div>
    <p class="small muted" style="margin:14px 0 0">Não achou? Pergunte em <a href="#" id="irSol">Solicitações</a> que a FAG responde.</p></div>`;
  const pintar = () => { const q = sem($("#qF").value.trim()); const l = fs.filter(f => !q || sem(f.pergunta + " " + f.resposta + " " + f.categoria).includes(q));
    const cats = [...new Set(l.map(f => f.categoria))];
    $("#lF").innerHTML = cats.map(c => `<h3 style="margin:14px 0 4px;font-size:15px">${esc(c)}</h3>${l.filter(f => f.categoria === c).map(f => `<details class="faq"><summary>${esc(f.pergunta)}</summary><div style="white-space:pre-wrap">${esc(f.resposta)}</div></details>`).join("")}`).join("") || `<p class="muted">Nada encontrado para essa busca.</p>`; };
  $("#qF").oninput = pintar; pintar();
  $("#irSol").onclick = e => { e.preventDefault(); P.tab = "solicitacoes"; render(); };
}

/* ---------- Arquivos (baixar / anexar) ---------- */
const EXT_OK = /\.(pdf|jpe?g|png|webp|heic|docx?|xlsx?|csv|txt|odt|ods)$/i;
const MAX_ARQ = 15 * 1048576;
const linksArq = (lista = []) => lista.length ? `<div class="arqs">${lista.map(a => `<a href="#" data-dl="${esc(a.path)}">📎 ${esc(a.nome)}</a>`).join("")}</div>` : "";
function conferirArquivos(files){
  for (const f of files){
    if (!EXT_OK.test(f.name)) throw new Error(`"${f.name}": tipo não aceito. Envie PDF, foto, Word ou Excel.`);
    if (f.size > MAX_ARQ) throw new Error(`"${f.name}" passa de 15 MB.`);
  }
  if (files.length > 5) throw new Error("Envie no máximo 5 arquivos por vez.");
}
async function anexar(files, tarefa, comentario){
  for (const f of files){
    if (P.api.demo){ await P.api.rpc("portal_demo_anexar", { p_chave: P.key, p_tarefa: tarefa, p_comentario: comentario, nome: f.name }); continue; }
    const fd = new FormData(); fd.append("acao", "enviar"); fd.append("chave", P.key); fd.append("tarefa", tarefa); if (comentario) fd.append("comentario", comentario); fd.append("arquivo", f, f.name);
    await P.api.fn("portal-arquivos", fd);
  }
}
async function baixar(path){
  if (P.api.demo) return toast("Na demonstração não há arquivo de verdade.");
  try { toast("Abrindo o arquivo…"); const r = await P.api.fn("portal-arquivos", { acao: "baixar", chave: P.key, path });
    const a = document.createElement("a"); a.href = r.url; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); }
  catch (e){ toast(msgErro(e)); }
}
document.addEventListener("click", e => { const a = e.target.closest("[data-dl]"); if (a){ e.preventDefault(); baixar(a.dataset.dl); } });
const nomesArq = inp => [...(inp?.files || [])];
const rotuloArq = inp => { const n = nomesArq(inp).length; return n ? `${n} arquivo(s)` : "📎 Anexar"; };

/* ---------- Renovação ---------- */
function calc(base, grupo){ const m = arred(base / 12); const g = arred(P.d.campanha.valorGuia);
  const ad = r2((P.sel.ata ? m : 0) + (grupo === "B" && P.sel.scan ? m : 0) + (P.sel.guia ? g : 0)); return { m, g, total: r2(base + ad) }; }
function tRenovado(el){
  const p = P.d.proposta, cfg = P.d.campanha, g = P.d.escola.grupo;
  const base = +p.mensalidade || 0, c = calc(base, g);
  const pac = p.pacotes != null ? +p.pacotes : r2(c.total - base), total = r2(base + pac);
  const itens = Object.keys(SERV).filter(k => P.sel[k] && SERV[k].grupos.includes(g)).map(k => [SERV[k].nome, k === "guia" ? c.g : c.m]);
  const assinado = p.contratoStatus === "assinada_apm";
  el.innerHTML = `<div class="card"><div class="notice ok"><b>✅ Contrato ${cfg.ano} renovado!</b> Obrigado pela parceria.</div>
      <ul class="list">
        <li><span>Mensalidade base ${cfg.ano}</span><b>${brl(base)}</b></li>
        ${pac > 0 ? `<li><span>Pacote Plus Personalizado${itens.length ? `<small class="muted" style="display:block">${itens.map(([n, v]) => `${esc(n)} (+ ${brl(v)})`).join("<br>")}</small>` : ""}</span><b style="white-space:nowrap">+ ${brl(pac)}</b></li>`
          : `<li><span>Pacote Plus Personalizado</span><span class="muted">não contratado</span></li>`}
      </ul>
      <div class="valbox b"><div class="t">Sua mensalidade ${cfg.ano}</div><div class="v">${brl(total)}</div></div></div>
    <div class="card"><h2>Contrato ${cfg.ano}</h2>
      ${p.contrato ? `${assinado ? `<div class="notice ok">Contrato assinado pela FAG e pela APM. ✔</div>` : `<p style="margin-top:0">${p.contratoStatus === "assinado_fag" ? "O contrato já está <b>assinado pela FAG</b>. Falta só a <b>assinatura da APM</b>:" : "O seu contrato está pronto. Falta a <b>assinatura da APM</b>:"}</p>
          <ol class="small" style="margin:0 0 12px;padding-left:20px;line-height:1.7"><li>Baixe o contrato e assine.</li><li>Devolva o contrato assinado: anexe aqui pelo botão abaixo, ou envie por e-mail ou WhatsApp para a FAG.</li></ol>`}
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-dl="${esc(p.contrato.path)}">⬇ Baixar contrato</button>
          ${assinado ? "" : `<button class="btn sec" id="btGov">✍️ Assinar pelo gov.br</button><button class="btn sec" id="btDevolver">📎 Enviar contrato assinado</button>`}</div>
          ${assinado ? "" : `<div id="govPasso" class="notice info small" style="display:none;margin-top:12px"><b>Assinar pelo gov.br (sem imprimir)</b>
            <p style="margin:6px 0">Quem assina é o responsável pela APM, com a conta gov.br dele no nível <b>prata ou ouro</b>.</p>
            <ol style="margin:0;padding-left:20px;line-height:1.7"><li><a href="#" data-dl="${esc(p.contrato.path)}">Baixe o contrato</a> (PDF).</li>
              <li>Abra o <a href="https://assinador.iti.br/" target="_blank" rel="noopener"><b>Assinador gov.br</b></a> e entre com o CPF e a senha do gov.br.</li>
              <li>Envie o PDF do contrato, posicione a assinatura e confirme com o código do aplicativo gov.br.</li>
              <li>Baixe o PDF assinado.</li>
              <li>Volte aqui e toque em <b>📎 Enviar contrato assinado</b> para anexar o PDF.</li></ol>
            <p style="margin:6px 0 0">A assinatura do gov.br tem validade jurídica e não precisa de cartório.</p></div>`}`
        : `<p class="muted" style="margin:0">A FAG está preparando o seu contrato. Assim que estiver pronto, ele aparece aqui para baixar.</p>`}
      ${p.respNome ? `<p class="small muted" style="margin:12px 0 0">Responsável pela APM: <b>${esc(p.respNome)}</b>${p.respCargo ? ` · ${esc(p.respCargo)}` : ""}</p>` : ""}</div>`;
  $("#btGov")?.addEventListener("click", () => { const g = $("#govPasso"); g.style.display = g.style.display === "none" ? "" : "none"; if (g.style.display === "") g.scrollIntoView({ block: "nearest" }); });
  $("#btDevolver")?.addEventListener("click", () => { P.tab = "solicitacoes"; P.prefill = { titulo: `Contrato ${cfg.ano} assinado pela APM`, descricao: "Segue o contrato assinado pela APM." }; render(); });
}
function tRenovacao(el){
  const p = P.d.proposta, cfg = P.d.campanha, g = P.d.escola.grupo, st = p.status;
  if (st === "aprovada") return tRenovado(el);
  const locked = st === "aprovada" || st === "recusada" || (st === "pendente" && cfg.aberto === false);
  const c = calc(+p.mensalidade, g);
  let msg = "";
  if (st === "enviada") msg = `<div class="notice warn"><b>Proposta enviada em ${fmtDate(p.enviadaEm)}</b> e aguardando aprovação da FAG. Você ainda pode alterar e reenviar.</div>`;
  else if (st === "ajuste") msg = `<div class="notice warn"><b>A FAG pediu um ajuste:</b><br>${esc(p.obsFag || "")}</div>`;
  else if (st === "aprovada") msg = `<div class="notice ok"><b>Proposta aprovada!</b> A FAG vai enviar o contrato para assinatura.</div>`;
  else if (st === "recusada") msg = `<div class="notice bad"><b>Proposta não aprovada.</b> ${esc(p.obsFag || "")} Fale com a FAG.</div>`;
  else if (cfg.aberto === false) msg = `<div class="notice bad">O prazo para envio está encerrado. Fale com a FAG.</div>`;
  const svs = Object.keys(SERV).filter(k => SERV[k].grupos.includes(g));
  el.innerHTML = `<div class="card">${msg}
      <div class="valbox y"><div class="t">Valor da sua mensalidade ${cfg.ano}<br>antes da personalização</div><div class="v">${brl(p.mensalidade)}</div></div>
      <div class="pkg-title">Pacote Plus Personalizado</div>
      <p class="small muted" style="margin:0 0 10px">Escolha os serviços que deseja incluir. Cada serviço é somado à mensalidade.</p>
      ${svs.map(k => `<div class="svc ${P.sel[k] ? "on" : ""}" data-k="${k}" role="switch" aria-checked="${!!P.sel[k]}" tabindex="0" style="${locked ? "cursor:default" : ""}">
        <div class="nm">${SERV[k].nome}<small>${SERV[k].desc}</small></div><div class="pr">+ ${brl(k === "guia" ? c.g : c.m)}</div><div class="switch"></div></div>`).join("")}
      <div class="valbox b"><div class="t">Valor da sua mensalidade ${cfg.ano}<br>com personalização</div><div class="v">${brl(c.total)}</div></div></div>
    <div class="card"><h2>Responsável pela APM</h2>
      <div class="grid2"><div class="field"><label class="f">Nome completo *</label><input class="in" id="fNome" maxlength="110" value="${esc(p.respNome || "")}"></div>
        <div class="field"><label class="f">CPF *</label><input class="in" id="fCpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" value="${esc(p.respCpf || "")}"></div></div>
      <div class="grid2"><div class="field"><label class="f">RG *</label><input class="in" id="fRg" maxlength="20" placeholder="00.000.000-0" value="${esc(p.respRg || "")}"></div>
        <div class="field"><label class="f">Cargo na APM</label><input class="in" id="fCargo" maxlength="60" placeholder="Ex.: Presidente da Diretoria Executiva" value="${esc(p.respCargo || "")}"></div>
</div>
      <div class="grid2"><div class="field"><label class="f">Telefone / WhatsApp *</label><input class="in" id="fTel" maxlength="20" placeholder="(11) 90000-0000" value="${esc(p.telefone || "")}"></div>
        <div class="field"><label class="f">E-mail *</label><input class="in" id="fEmail" type="email" maxlength="120" value="${esc(p.email || "")}"></div></div>
      <div class="field"><label class="f">Observações (opcional)</label><textarea class="in" id="fObs" rows="2" maxlength="500">${esc(p.obsEscola || "")}</textarea></div>
      ${locked ? "" : `<label class="check"><input type="checkbox" id="fAceite"><span>Declaro que sou responsável pela APM e concordo com os valores acima para o contrato de ${cfg.ano}. Sei que a proposta ainda passa pela aprovação da FAG.</span></label>
      <button class="btn big ok" id="btEnviar">${st === "pendente" ? "Enviar proposta" : "Reenviar proposta"}</button>`}
      <div class="err" id="fErr"></div></div>`;
  if (locked) $$("input,textarea", el).forEach(i => i.disabled = true);
  $$(".svc", el).forEach(s => { const tog = () => { if (locked) return; P.sel[s.dataset.k] = !P.sel[s.dataset.k]; savedForm(); render(); restoreForm(); };
    s.onclick = tog; s.onkeydown = e => { if (e.key === " " || e.key === "Enter"){ e.preventDefault(); tog(); } }; });
  $("#fCpf").oninput = e => e.target.value = fmtCpf(e.target.value);
  $("#fRg").oninput = e => e.target.value = fmtRgDigitando(e.target.value);
  $("#fRg").onblur = e => e.target.value = fmtRg(e.target.value);
  $("#btEnviar")?.addEventListener("click", enviar);
}
let _form = null;
function savedForm(){ _form = Object.fromEntries(["fNome","fCpf","fRg","fCargo","fTel","fEmail","fObs"].map(id => [id, $("#" + id)?.value])); _form.ac = $("#fAceite")?.checked; }
function restoreForm(){ if (!_form) return; for (const [id, v] of Object.entries(_form)) if (id !== "ac" && $("#" + id)) $("#" + id).value = v; if ($("#fAceite")) $("#fAceite").checked = _form.ac; _form = null; }
async function enviar(){
  const f = { nome: $("#fNome").value.trim(), cpf: $("#fCpf").value, rg: fmtRg($("#fRg").value), cargo: $("#fCargo").value.trim(), tel: $("#fTel").value.trim(), email: $("#fEmail").value.trim(), obs: $("#fObs").value.trim() };
  const errs = [];
  if (f.nome.length < 5 || !f.nome.includes(" ")) errs.push("Informe o nome completo do responsável.");
  if (!cpfOk(f.cpf)) errs.push("CPF inválido."); if (f.rg.replace(/[^0-9A-Za-z]/g, "").length < 5) errs.push("Informe o RG do responsável."); if (onlyDig(f.tel).length < 10) errs.push("Informe um telefone com DDD.");
  if (!emailOk(f.email)) errs.push("E-mail inválido."); if (!$("#fAceite").checked) errs.push("Marque a declaração de concordância.");
  $("#fErr").innerHTML = errs.join("<br>"); if (errs.length) return;
  $("#btEnviar").disabled = true;
  try {
    await P.api.rpc("portal_enviar_proposta", { p_chave: P.key, p: { ata: P.sel.ata, scan: P.sel.scan, guia: P.sel.guia, respNome: f.nome, respCpf: fmtCpf(f.cpf), respRg: f.rg, respCargo: f.cargo,
      telefone: f.tel, email: f.email, obsEscola: f.obs, aceite: true, enviadaPor: P.staff ? "FAG: " + P.staff.nome : "escola" } });
    await carregar(); scrollTo({ top: 0, behavior: "smooth" }); toast("Proposta enviada!");
  } catch (e){ $("#fErr").textContent = msgErro(e); $("#btEnviar").disabled = false; }
}

/* ---------- Mensalidades em aberto ---------- */
function tMensalidades(el){
  const ms = P.d.mensalidades; const totM = m => r2((+m.valor || 0) + (+m.cartorio || 0) + (+m.extras || 0)); const tot = ms.reduce((a, m) => a + totM(m), 0);
  const det = m => { const x = []; if (+m.cartorio) x.push(`Cartório ${brl(m.cartorio)}`); if (+m.extras) x.push(`${esc(m.extrasDesc || "Serviço extra")} ${brl(m.extras)}`); return x.length ? `<small class="muted" style="display:block">Mensalidade ${brl(m.valor)} + ${x.join(" + ")}</small>` : ""; };
  el.innerHTML = `<div class="card"><h2>Mensalidades em aberto</h2>
    ${ms.length ? `<ul class="list">${ms.map(m => `<li><span><b>${compLabel(m.competencia)}</b>${det(m)}</span><span>${chip(ST.mensalidade, m.status)} &nbsp;<b>${brl(totM(m))}</b></span></li>`).join("")}</ul>
      <div class="valbox y"><div class="t">Total em aberto</div><div class="v">${brl(tot)}</div></div>
      <p class="small muted">Já pagou? Envie o comprovante em <b>Solicitações</b> (anexando o arquivo) que a FAG dá baixa.</p>`
      : `<div class="notice ok">Tudo em dia! Nenhuma mensalidade em aberto. 🎉</div>`}</div>`;
}

/* ---------- Pendências (o que a FAG precisa da escola) ---------- */
function tPendencias(el){
  const ps = P.d.pendencias;
  el.innerHTML = `<div class="card"><h2>O que a FAG precisa da sua escola</h2>
    ${ps.length ? ps.map(p => `<div class="card" style="margin:10px 0;padding:14px"><div style="display:flex;justify-content:space-between;gap:10px"><b>${esc(p.titulo)}</b>${p.prazo ? `<span class="small">Prazo: <b>${fmtDate(p.prazo)}</b></span>` : ""}</div>
      ${p.descricao ? `<div class="small" style="margin-top:4px;white-space:pre-wrap">${esc(p.descricao)}</div>` : ""}${linksArq(p.arquivos)}<button class="btn sm sec" style="margin-top:8px" data-resp="${p.id}">Responder / enviar arquivo</button></div>`).join("")
      : `<div class="notice ok">Nenhuma pendência no momento.</div>`}</div>`;
  $$("[data-resp]", el).forEach(b => b.onclick = () => { P.tab = "solicitacoes"; P.abrir = b.dataset.resp; render(); });
}

/* ---------- Solicitações (chamados da escola + conversa) ---------- */
function tSolicitacoes(el){
  const ss = P.d.solicitacoes, at = P.d.atendentes || [], pf = P.prefill || {}; P.prefill = null;
  const nomeAt = n => (at.find(a => a.nome === n) || {}).rotulo || n;
  el.innerHTML = `<div class="card"><h2>Nova solicitação</h2>
      ${at.length ? `<div class="field"><label class="f">Enviar para *</label><div class="para">${at.map((a, i) => `<label class="pill-r"><input type="radio" name="nPara" value="${esc(a.nome)}" ${i === 0 && at.length === 1 ? "checked" : ""}><span>${esc(a.rotulo || a.nome)}</span></label>`).join("")}</div></div>` : ""}
      <div class="field"><label class="f">Assunto *</label><input class="in" id="nT" maxlength="150" placeholder="Ex.: comprovante de pagamento, contrato assinado, dúvida…" value="${esc(pf.titulo || "")}"></div>
      <div class="grid2"><div class="field"><label class="f">Verba relacionada</label><select class="in" id="nV"><option value="">—</option>${VERBAS.map(v => `<option>${v}</option>`).join("")}</select></div><div></div></div>
      <div class="field"><label class="f">Descreva</label><textarea class="in" id="nD" rows="3" maxlength="2000">${esc(pf.descricao || "")}</textarea></div>
      <div class="field"><label class="f">Arquivos (opcional) <span class="muted small">PDF, foto, Word ou Excel · até 15 MB cada</span></label><input type="file" id="nF" multiple class="in"></div>
      <button class="btn" id="nOk">Enviar solicitação</button><div class="err" id="nErr"></div></div>
    <div class="card"><h2>Suas solicitações e pendências</h2>
      ${ss.map(s => `<details class="card" style="margin:8px 0;padding:12px 14px" ${P.abrir === s.id ? "open" : ""}><summary style="cursor:pointer;display:flex;justify-content:space-between;gap:10px"><span><b>${esc(s.titulo)}</b>${s.origem === "interna" ? ` <span class="small muted">· pedido da FAG</span>` : (s.para || []).length ? ` <span class="small muted">· para ${esc(s.para.map(nomeAt).join(", "))}</span>` : ""}</span>${chip(ST.tarefa, s.status, { cls: "mini" })}</summary>
        ${s.descricao ? `<div class="small" style="margin-top:6px;white-space:pre-wrap">${esc(s.descricao)}</div>` : ""}${linksArq(s.arquivos)}
        <div class="thread">${s.comentarios.map(k => `<div class="msg ${k.autor}"><div class="h">${k.autor === "fag" ? "FAG" + (k.nome ? " · " + esc(k.nome) : "") : "Escola"} · ${fmtDate(k.em)}</div>${esc(k.texto)}${linksArq(k.arquivos || [])}</div>`).join("")}</div>
        <div class="resp"><input class="in" data-c="${s.id}" placeholder="${s.status === "concluida" ? "Concluída · escreva para reabrir…" : "Escreva uma mensagem…"}">
          <label class="btn sec sm anx" title="Anexar arquivos"><input type="file" multiple hidden data-f="${s.id}"><span>📎 Anexar</span></label><button class="btn sm" data-cs="${s.id}">Enviar</button></div></details>`).join("")
        || `<p class="muted">Nenhuma solicitação ainda.</p>`}</div>`;
  P.abrir = null;
  if (pf.titulo){ $("#nF").scrollIntoView({ block: "center" }); }
  $$("[data-f]", el).forEach(i => i.onchange = () => i.nextElementSibling.textContent = rotuloArq(i));
  $("#nOk").onclick = async () => {
    const t = $("#nT").value.trim(), para = el.querySelector("input[name=nPara]:checked")?.value || null, files = nomesArq($("#nF"));
    if (at.length && !para) return $("#nErr").textContent = "Escolha para quem enviar.";
    if (t.length < 3) return $("#nErr").textContent = "Informe o assunto.";
    try { conferirArquivos(files); } catch (e){ return $("#nErr").textContent = e.message; }
    $("#nOk").disabled = true; $("#nErr").textContent = "";
    try {
      const r = await P.api.rpc("portal_nova_solicitacao", { p_chave: P.key, p_titulo: t, p_descricao: $("#nD").value.trim(), p_verba: $("#nV").value, p_para: para });
      if (files.length){ toast("Enviando arquivos…"); await anexar(files, r.id, null); }
      toast("Solicitação enviada!"); P.abrir = r.id; await carregar();
    } catch (e){ $("#nErr").textContent = msgErro(e); $("#nOk").disabled = false; }
  };
  $$("[data-cs]", el).forEach(b => b.onclick = async () => {
    const id = b.dataset.cs, i = $(`[data-c="${id}"]`, el), files = nomesArq($(`[data-f="${id}"]`, el));
    if (!i.value.trim() && !files.length) return;
    try { conferirArquivos(files); } catch (e){ return toast(e.message); }
    b.disabled = true;
    try {
      const r = await P.api.rpc("portal_comentar", { p_chave: P.key, p_tarefa: id, p_texto: i.value.trim() || `📎 ${files.length} arquivo(s) enviado(s)` });
      if (files.length){ toast("Enviando arquivos…"); await anexar(files, id, r.id); }
      P.abrir = id; await carregar();
    } catch (e){ toast(msgErro(e)); b.disabled = false; }
  });
}
