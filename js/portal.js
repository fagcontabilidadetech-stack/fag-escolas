// ===================== Portal da escola (acesso só pela chave) =====================
import { getApi } from "./api.js?v=20261210e";
import * as ATA from "./ata.js?v=20261210e";
import { $, $$, esc, r2, arred, brl, fmtDate, fmtCpf, fmtRg, fmtRgDigitando, cpfOk, onlyDig, emailOk, normKey, fmtKey, toast, compLabel, ST, chip, VERBAS } from "./util.js?v=20261210e";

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
    ["mensalidades", "Mensalidades", d.mensalidades.length || ""], ["pendencias", "Pendências", d.pendencias.length || ""], ["solicitacoes", "Solicitações", abertas || ""], d.ata && ["ata", d.ata.status === "aprovada" ? "ATA ✔" : "ATA Bienal", ["pendente", "ajuste"].includes(d.ata.status) && d.ata.cartorio ? "!" : ""], (d.vacancias || []).length && ["vacancia", "ATA Vacância", d.vacancias.some(v => ["pendente", "ajuste"].includes(v.status)) ? "!" : ""], (d.faq || []).length && ["duvidas", "Dúvidas", ""]].filter(Boolean);
  $("#ptabs").innerHTML = tabs.map(([k, l, b]) => `<button class="ptab ${k === P.tab ? "on" : ""}" data-t="${k}">${l}${b !== "" ? `<span class="bd">${b}</span>` : ""}</button>`).join("");
  $$(".ptab").forEach(b => b.onclick = () => { P.tab = b.dataset.t; render(); });
  ({ renovacao: tRenovacao, mensalidades: tMensalidades, pendencias: tPendencias, solicitacoes: tSolicitacoes, duvidas: tDuvidas, ata: tAta, vacancia: tVac })[P.tab]($("#pBody"));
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
// baixa vários documentos de uma vez, num .zip
async function baixarTodos(lista, nomeZip){
  if (P.api.demo) return toast("Na demonstração não há arquivo de verdade.");
  try {
    toast("Juntando os documentos…");
    const { zipar, salvarBlob } = await import("./contrato.js?v=20261210e");
    const arqs = await Promise.all(lista.map(async x => { const r = await P.api.fn("portal-arquivos", { acao: "baixar", chave: P.key, path: x.path }); const f = await fetch(r.url); if (!f.ok) throw new Error("não foi possível baixar " + x.nome); return { nome: x.nome, blob: await f.blob() }; }));
    salvarBlob(await zipar(arqs), nomeZip.replace(/[\\/:*?"<>|]+/g, " ") + ".zip"); toast(`${arqs.length} documentos baixados`);
  } catch (e){ toast(msgErro(e)); }
}
document.addEventListener("click", e => { const b = e.target.closest("[data-dlall]"); if (!b) return; e.preventDefault();
  const reg = b.dataset.dlall === "bienal" ? P.d.ata : (P.d.vacancias || []).find(v => v.id === b.dataset.dlall);
  if (reg?.arquivos?.length) baixarTodos(reg.arquivos, b.dataset.nome || "Documentos da ATA"); });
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

/* ---------- ATA Bienal: a APM preenche, o CRM confere (CPF e CEP) e a FAG revisa ---------- */
// cada formulário (Bienal e cada Vacância) tem o seu estado; A aponta para o que está na tela
const ESTADOS_ATA = {};
let A = { d: null, cpf: {}, cepOk: {}, rne: {}, erros: {}, abertos: new Set(), msgEnvio: "", reg: {} };
function usarAta(form, reg){ A = (ESTADOS_ATA[form] ||= { form, d: null, cpf: {}, cepOk: {}, rne: {}, erros: {}, abertos: new Set(), msgEnvio: "" }); A.reg = reg; return A; }
const ehVac = () => A.form && A.form !== "bienal";
const RASC = () => "fag_ata_rasc_" + P.key + "_" + (A.form || "bienal");
const ctxAta = () => ({ cart: A.reg.cartorio, posse: ehVac() ? (A.d?.data_assembleia || new Date().toISOString().slice(0, 10)) : A.reg.campanha?.posse, anexos: A.reg.anexos || [], novosRne: A.rne });
const pegar = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);
const por = (o, path, v) => { const ks = path.split("."); let x = o; ks.slice(0, -1).forEach(k => x = (x[k] ??= {})); x[ks.at(-1)] = v; };
const fmtCep = v => { const d = onlyDig(v).slice(0, 8); return d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d; };
function iniciarAta(){
  const a = A.reg; if (A.d && A._chave === P.key) return;
  A._chave = P.key; A.cpf = { ...(a.checagens?.cpf || {}) }; A.cepOk = {};
  let ses = null; try { ses = JSON.parse(sessionStorage.getItem(RASC())); } catch {}
  if (ses && !ses.em) ses = { em: "", d: ses };
  const srv = a.rascunho ? { em: a.rascunhoEm || "", d: a.rascunho } : null;
  const rasc = [ses, srv].filter(Boolean).sort((x, y) => String(y.em).localeCompare(String(x.em)))[0]?.d || null;
  A.salvoEm = a.rascunhoEm || null; A.sujo = false;
  A.d = structuredClone(rasc || a.dados || {});
  if (!a.dados && !rasc){
    A.d = { nome_estatuto: a.nomeEstatuto || "", dre: ATA.dreDoCrm(a.dre), endereco: structuredClone(a.enderecoEstatuto || {}), membros: {} };
    if (ehVac()) Object.assign(A.d, { chamada: "segunda", saidas: [], composicao: composicaoAtual(a.cartorio) });
  }
  A.d.membros ||= {}; A.d.endereco ||= {};
  if (ehVac()){ A.d.saidas ||= []; A.d.composicao ||= {}; A.d.conselho ||= ATA.conselhoPadrao(a.cartorio); }
  for (const c of ehVac() ? [...A.d.saidas.map(x => x.cargo).filter(Boolean), "PANT"] : [...ATA.cargos(a.cartorio), "PANT"]) A.d.membros[c] ||= novaPessoa();
}
const novaPessoa = () => ({ doc_tipo: "rg", orgao_rg: "SSP/SP", uf: "SP", cidade: "SÃO PAULO" });
// composição atual da APM: a última ATA aprovada (Bienal ou Vacância)
function composicaoAtual(cart){
  const regs = [P.d.ata, ...(P.d.vacancias || [])].filter(r => r?.status === "aprovada" && r.dados).sort((x, y) => String(y.decididoEm || "").localeCompare(String(x.decididoEm || "")));
  const r = regs[0]; if (!r) return {};
  const out = {};
  for (const c of [...new Set([...ATA.cargosVac(cart, "pcf"), ...ATA.cargosVac(cart, "cons5")])]) out[c] = r.dados.composicao?.[c] && !(r.dados.saidas || []).some(x => x.cargo === c) ? r.dados.composicao[c] : (r.dados.membros?.[c]?.nome || r.dados.composicao?.[c] || "");
  return out;
}
// rascunho: fica no navegador na hora e é salvo na FAG (servidor) alguns segundos depois de parar de digitar
const salvarRascunho = (() => { let tm, tm2; return () => {
  A.sujo = true; mostrarSalvo();
  clearTimeout(tm); tm = setTimeout(() => { try { sessionStorage.setItem(RASC(), JSON.stringify({ em: new Date().toISOString(), d: A.d })); } catch {} }, 400);
  clearTimeout(tm2); tm2 = setTimeout(() => salvarRascunhoServidor(), 20000);
}; })();
async function salvarRascunhoServidor(manual){
  if (!A.d || !A.reg || !["pendente", "enviada", "ajuste"].includes(A.reg.status)) return;
  if (!A.sujo && !manual) return;
  try {
    const dados = structuredClone(A.d), tipo = ehVac() ? "vacancia" : "bienal", id = A.reg.id || null;
    const r = P.api.demo ? await P.api.rpc("portal_demo_ata_rascunho", { p_chave: P.key, dados, tipo, id }) : await P.api.fn("portal-ata", { acao: "rascunho", chave: P.key, dados, tipo, id });
    A.salvoEm = r?.em || new Date().toISOString(); A.sujo = false; A.reg.rascunho = dados; A.reg.rascunhoEm = A.salvoEm; mostrarSalvo();
    if (manual) toast("Rascunho salvo. Você pode continuar depois, de qualquer computador.");
  } catch (e){ if (manual) toast("Não foi possível salvar agora: " + msgErro(e)); mostrarSalvo(true); }
}
function mostrarSalvo(falhou){
  const el = document.getElementById("ataSalvo"); if (!el) return;
  el.textContent = falhou ? "⚠ Não foi possível salvar o rascunho agora. Tente o botão Salvar rascunho." : A.sujo ? "Alterações ainda não salvas na FAG…" : A.salvoEm ? `✔ Rascunho salvo em ${fmtDate(A.salvoEm)}` : "";
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && A.sujo) salvarRascunhoServidor(); });

const campo = (path, label, { tipo = "text", ph = "", max = 120, cls = "", opts = null, extra = "", dica = "" } = {}) => {
  const v = pegar(A.d, path) ?? "", er = A.erros[path];
  const base = `class="in ${er ? "bad" : ""}" data-f="${path}" ${extra}`;
  const input = opts ? `<select ${base}><option value="">—</option>${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(v) === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`
    : `<input ${base} type="${tipo}" maxlength="${max}" placeholder="${esc(ph)}" value="${esc(v)}" autocomplete="off">`;
  return `<div class="field ${cls}"><label class="f">${label}</label>${input}${dica ? `<div class="small muted">${dica}</div>` : ""}<div class="ferr" data-err="${path}">${er ? esc(er) : ""}</div></div>`;
};
const travado = path => A.cepOk[path] ? `readonly title="Preenchido pelo CEP" style="background:#f6f3e8"` : "";
function blocoEndereco(base, { cidadeLivre = false } = {}){
  const b = base ? base + "." : "";
  return `<div class="grid3">${campo(b + "cep", "CEP *", { ph: "00000-000", max: 9, extra: `inputmode="numeric" data-cep="${base || "endereco"}"`, dica: "O endereço vem preenchido pelo CEP." })}
      <div style="grid-column:span 2">${campo(b + "logradouro", "Rua / Avenida *", { extra: travado(b + "logradouro") })}</div></div>
    <div class="grid3">${campo(b + "numero", "Número *", { max: 12 })}${campo(b + "complemento", "Complemento", { ph: "apto, bloco, casa…", max: 40 })}${campo(b + "bairro", "Bairro *", { extra: travado(b + "bairro") })}</div>
    <div class="grid3"><div style="grid-column:span 2">${campo(b + "cidade", "Cidade *", { extra: travado(b + "cidade") })}</div>${campo(b + "uf", "UF *", { max: 2, extra: travado(b + "uf") })}</div>`;
}
function selCpf(c){
  const r = A.cpf[c]; if (!r) return `<span class="small muted">A situação do CPF é consultada na Receita quando CPF e data de nascimento estiverem preenchidos.</span>`;
  const ruim = ["irregular", "invalido", "divergente"].includes(r.situacao);
  const cls = r.situacao === "regular" ? "ok" : ruim ? "bad" : "warn";
  const txt = r.situacao === "regular" ? "✔ CPF regular na Receita Federal"
    : r.situacao === "nao_verificado" ? "✔ CPF válido (a situação na Receita será conferida pela FAG)"
    : ["indisponivel", "sem_nascimento"].includes(r.situacao) ? "ⓘ " + r.descricao : "✖ " + (r.descricao || "CPF irregular");
  return `<span class="pill-cpf ${cls}">${esc(txt)}</span>${ruim && r.situacao !== "divergente" && r.situacao !== "invalido" ? `<div class="small" style="margin-top:4px">Esta pessoa não pode ser eleita enquanto o CPF não estiver regular. <a href="#" data-trocar="${c}">Trocar membro</a></div>` : ""}`;
}
// o nome só pode ser digitado se a consulta à Receita não estiver ligada (situação "não verificado")
const nomeLivre = c => A.cpf[c]?.situacao === "nao_verificado";
function nomeDaReceita(c){
  const r = A.cpf[c], p = A.d.membros[c]; if (!p) return;
  if (r?.situacao === "regular" && r.nome) p.nome = r.nome; else if (!nomeLivre(c)) p.nome = "";
  const i = document.querySelector(`[data-nomerf="${c}"]`); if (i) i.value = p.nome || "";
  const n = document.querySelector(`[data-nome="${c}"]`); if (n) n.textContent = p.nome || "";
}
function statusPessoa(c){
  const e = ATA.conferirPessoa(c, A.d.membros[c], ctxAta()), n = Object.keys(e).length, r = A.cpf[c];
  if (r && (["irregular", "invalido"].includes(r.situacao) || r.nascConfere === false)) return `<span class="st bad">CPF com problema</span>`;
  return n ? `<span class="st warn">falta${n > 1 ? "m" : ""} ${n} ${n > 1 ? "campos" : "campo"}</span>` : `<span class="st ok">✔ completo</span>`;
}
function pessoaHTML(c){
  const p = A.d.membros[c] ||= novaPessoa(), b = `membros.${c}`, cart = A.reg.cartorio;
  const estados = ATA.ESTADOS.filter(([k]) => !(k === "uniao_estavel" && ATA.semUniaoEstavel(cart)));
  const anexoAtual = (A.reg.anexos || []).find(a => a.cargo === c);
  const titulo = c === "PANT" ? ATA.ROTULO.PANT : ehVac() ? `Eleito(a) para ${ATA.CARGO_ATA[c]}` : ATA.ROTULO[c];
  return `<details class="membro" data-p="${c}" ${A.abertos.has(c) ? "open" : ""}><summary><b>${esc(titulo)}</b> <span class="small muted" data-nome="${c}">${esc(p.nome || "")}</span> <span data-st="${c}">${statusPessoa(c)}</span></summary>
    ${c === "PANT" ? `<p class="small muted" style="margin:4px 0 10px">Quem preside a APM hoje: conduz a assembleia e assina o edital, a ata e o requerimento ao cartório.${ehVac() ? "" : ` <a href="#" data-copiar="PRES">Foi reeleito(a)? Copiar os dados do novo presidente</a>`}</p>` : ""}
    <div class="grid3"><div class="field"><label class="f">CPF *</label><input class="in ${A.erros[b + ".cpf"] ? "bad" : ""}" data-f="${b}.cpf" data-cpf="${c}" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" value="${esc(p.cpf || "")}">
        <div data-cpfst="${c}">${selCpf(c)}</div><div class="ferr" data-err="${b}.cpf">${esc(A.erros[b + ".cpf"] || "")}</div></div>
      ${campo(b + ".nascimento", "Data de nascimento *", { tipo: "date" })}
      ${campo(b + ".sexo", "Sexo *", { opts: [["F", "Feminino"], ["M", "Masculino"]] })}</div>
    <div class="field"><label class="f">Nome completo (vem da Receita Federal)</label>${nomeLivre(c)
        ? `<input class="in ${A.erros[b + ".nome"] ? "bad" : ""}" data-f="${b}.nome" maxlength="110" value="${esc(p.nome || "")}" autocomplete="off">`
        : `<input class="in ${A.erros[b + ".nome"] ? "bad" : ""}" data-nomerf="${c}" readonly tabindex="-1" style="background:#f6f3e8" placeholder="Preenchido pela Receita depois do CPF e da data de nascimento" value="${esc(p.nome || "")}">`}
      <div class="small muted">O nome sai igual ao cadastro da Receita (ex.: se ainda consta o nome de solteira, é esse que vai nos documentos).</div><div class="ferr" data-err="${b}.nome">${esc(A.erros[b + ".nome"] || "")}</div></div>
    <div class="grid3">${campo(b + ".doc_tipo", "Documento de identidade *", { opts: [["rg", "RG (modelo antigo)"], ["cin", "Nova identidade (CIN) – número é o CPF"]], extra: `data-rerender="${c}"` })}<div></div><div></div></div>
    ${p.doc_tipo === "rg" ? `<div class="grid3">${campo(b + ".rg", "Número do RG *", { ph: "00.000.000-0", max: 20, extra: `data-rg="1"` })}${campo(b + ".orgao_rg", "Órgão emissor *", { ph: "SSP/SP", max: 12 })}<div></div></div>`
      : `<p class="small muted" style="margin:-4px 0 10px">Na ata vai sair: <b>RG-CPF: ${esc(fmtCpf(onlyDig(p.cpf || "")) || "000.000.000-00")} IIRGD/SP</b></p>`}
    <div class="grid3"><div class="field"><label class="f">Nacionalidade *</label><select class="in" data-f="${b}.estrangeiro" data-bool="1" data-rerender="${c}"><option value="0" ${p.estrangeiro ? "" : "selected"}>Brasileira</option><option value="1" ${p.estrangeiro ? "selected" : ""}>Estrangeira</option></select></div>
      ${p.estrangeiro ? campo(b + ".nacionalidade", "Qual nacionalidade? *", { ph: "Ex.: boliviana", max: 40 }) : "<div></div>"}
      ${p.estrangeiro ? `<div class="field"><label class="f">Cópia autenticada do RNE *</label><input type="file" class="in" data-rne="${c}" accept=".pdf,image/*">
          <div class="small muted">${A.rne[c] ? "📎 " + esc(A.rne[c].name) : anexoAtual ? "📎 já enviado: " + esc(anexoAtual.nome) : "Art. 117 da Lei 13.445/2017"}</div><div class="ferr" data-err="${b}.rne">${esc(A.erros[b + ".rne"] || "")}</div></div>` : "<div></div>"}</div>
    <div class="grid3">${campo(b + ".estado_civil", "Estado civil *", { opts: estados, dica: ATA.semUniaoEstavel(cart) ? `O ${cart} Cartório não aceita união estável.` : "" })}${campo(b + ".profissao", "Profissão *", { max: 60 })}
      ${c === "PANT" ? "<div></div>" : campo(b + ".vinculo", "Vínculo com a escola *", { opts: ATA.VINCULOS })}</div>
    <div class="grid2">${campo(b + ".mae", "Nome da mãe", { max: 110 })}${campo(b + ".pai", "Nome do pai", { max: 110 })}</div>
    ${campo(b + ".email", "E-mail pessoal *", { tipo: "email", max: 120 })}
    ${blocoEndereco(b)}
  </details>`;
}
function tAta(el){
  usarAta("bienal", P.d.ata); iniciarAta();
  const a = P.d.ata, cart = a.cartorio, st = a.status, cmp = a.campanha || {};
  const fechado = st === "aprovada" || st === "recusada" || (cmp.aberto === false && st !== "ajuste");
  let topo = "";
  if (st === "aprovada"){
    const docs = (a.arquivos || []);
    topo = `<div class="card"><div class="notice ok"><b>✅ ATA aprovada pela FAG em ${fmtDate(a.decididoEm)}.</b> Os documentos já estão prontos, com os dados preenchidos.</div>
      <h2>Documentos para baixar</h2>${docs.length ? `<button class="btn" data-dlall="bienal" data-nome="ATA Bienal - ${esc(P.d.escola?.nome || "")}" style="margin-bottom:8px">⬇ Baixar todos os documentos (ZIP)</button><div class="arqs">${docs.map(x => `<a href="#" data-dl="${esc(x.path)}">⬇ ${esc(x.nome)}</a>`).join("")}</div>` : `<p class="muted">A FAG está gerando os documentos. Volte em instantes.</p>`}
      <h3 style="margin-top:16px">Antes de levar ao cartório</h3><ul class="small" style="line-height:1.7;padding-left:20px">${ATA.orientacoes(cart, a.dados || {}, cmp).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
    el.innerHTML = topo; return;
  }
  if (st === "recusada"){ el.innerHTML = `<div class="card"><div class="notice bad"><b>ATA não aprovada.</b> ${esc(a.obsFag || "")} Fale com a FAG.</div></div>`; return; }
  if (!cart){ el.innerHTML = `<div class="card"><div class="notice warn"><b>Quase lá:</b> a FAG ainda está cadastrando o cartório da sua APM. Assim que estiver pronto, o formulário da ATA aparece aqui.</div></div>`; return; }
  const msg = st === "enviada" ? `<div class="notice warn"><b>ATA enviada em ${fmtDate(a.enviadaEm)}</b> e aguardando a revisão da FAG. Se precisar corrigir algo, altere e envie de novo.</div>`
    : st === "ajuste" ? `<div class="notice warn"><b>A FAG pediu um ajuste:</b><br>${esc(a.obsFag || "")}</div>`
    : cmp.aberto === false ? `<div class="notice bad">O prazo para envio está encerrado. Fale com a FAG.</div>` : "";
  el.innerHTML = `<div class="card">${msg}<h2>ATA Bienal – gestão ${esc(cmp.gestao || "")}</h2>
      <p class="small muted" style="margin-top:-4px">Preencha os dados da assembleia e dos membros eleitos. O CPF é conferido na Receita Federal e o endereço pelo CEP. Depois de enviado, a FAG revisa e devolve aqui os documentos prontos: Edital de Convocação, Lista de Presença, Ata, Termo de Posse e os requerimentos ao cartório.</p>
      <div class="notice info small">Posse e início do mandato: <b>${esc(ATA.dataNum(cmp.posse))}</b> · Mandato até <b>${esc(ATA.dataNum(cmp.fim))}</b> · Cartório: <b>${esc(cart)} Oficial de Registro</b></div></div>
    <div class="card" id="ataForm"><h3>1. Dados da APM</h3>
      ${campo("nome_estatuto", "Nome da escola EXATAMENTE como está no Estatuto (1ª linha do art. 1º) *", { max: 200, ph: "Ex.: CENTRO DE EDUCAÇÃO INFANTIL ANNA FLORENCIO ROMÃO", dica: "Sem abreviar. Não use o nome curto do dia a dia: o cartório recusa." })}
      ${campo("dre", "DRE *", { opts: ATA.DRES.map(x => [x, x]) })}
      <label class="f" style="margin-top:6px">Endereço da sede da APM</label>${blocoEndereco("endereco")}
      <h3 style="margin-top:18px">2. Assembleia</h3>
      <div class="grid2">${campo("data_edital", "Data do Edital de Convocação *", { tipo: "date" })}${campo("data_assembleia", "Data da assembleia *", { tipo: "date" })}</div>
      <div class="grid2">${campo("hora1", "1ª chamada *", { tipo: "time" })}${campo("hora2", "2ª chamada *", { tipo: "time" })}</div>
      ${campo("SANT_NOME", "Secretário(a) atual – quem registra a ata (gestão que está saindo) *", { max: 110 })}
      <h3 style="margin-top:18px">3. Presidente atual (gestão que está saindo)</h3>${pessoaHTML("PANT")}
      ${ATA.GRUPOS(cart).map(([tit, cs], i) => `<h3 style="margin-top:18px">${4 + i}. ${tit}${cart === "8º" && i === 1 ? " <span class='small muted'>(no 8º Cartório são 5 conselheiros, sem presidente do Conselho)</span>" : ""}</h3>${cs.map(pessoaHTML).join("")}`).join("")}
    </div>
    <div class="card">${fechado ? "" : `<label class="f">Quem está preenchendo</label><input class="in" id="ataQuem" maxlength="110" placeholder="Seu nome" value="${esc(A.d.enviado_por || "")}" style="margin-bottom:10px">
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn big ok" id="btAta">${st === "pendente" ? "Enviar ATA para a FAG" : "Reenviar ATA"}</button><button class="btn big sec" id="btRasc">💾 Salvar rascunho</button></div>`}
      <div class="err" id="ataErr">${esc(A.msgEnvio)}</div><p class="small muted" style="margin:8px 0 0" id="ataSalvo"></p>
      <p class="small muted" style="margin:4px 0 0">Não terminou? Salve o rascunho e continue depois, até de outro computador, com a mesma chave. O rascunho também é salvo sozinho enquanto você preenche. Os anexos (RNE) são enviados junto com a ATA.</p></div>`;
  if (fechado) $$("#ataForm input, #ataForm select", el).forEach(i => i.disabled = true);
  ligarAta(el);
}
/* ---------- ATA de Vacância: liberada pela FAG quando um cargo fica vago (renúncia, mudança, destituição) ---------- */
function tVac(el){
  const vs = P.d.vacancias || []; if (!vs.length){ el.innerHTML = ""; return; }
  const v = vs.find(x => x.id === P.vacId) || vs.find(x => x.status !== "aprovada") || vs[0]; P.vacId = v.id;
  usarAta("vac_" + v.id, v); iniciarAta();
  const cart = v.cartorio, st = v.status;
  const escolher = vs.length > 1 ? `<div class="notice info small">Há ${vs.length} ATAs de Vacância: ${vs.map(x => `<a href="#" data-vac="${x.id}" style="${x.id === v.id ? "font-weight:700" : ""}">liberada em ${fmtDate(x.criadoEm)} (${esc(ST_ATA[x.status] || x.status)})</a>`).join(" · ")}</div>` : "";
  const ligarEscolha = () => $$("[data-vac]", el).forEach(a => a.addEventListener("click", e => { e.preventDefault(); P.vacId = a.dataset.vac; render(); }));
  if (st === "aprovada"){
    const docs = v.arquivos || [];
    el.innerHTML = `<div class="card">${escolher}<div class="notice ok"><b>✅ ATA de Vacância aprovada pela FAG em ${fmtDate(v.decididoEm)}.</b> Os documentos já estão prontos, com os dados preenchidos.</div>
      <h2>Documentos para baixar</h2>${docs.length ? `<button class="btn" data-dlall="${esc(v.id)}" data-nome="ATA Vacância - ${esc(P.d.escola?.nome || "")}" style="margin-bottom:8px">⬇ Baixar todos os documentos (ZIP)</button><div class="arqs">${docs.map(x => `<a href="#" data-dl="${esc(x.path)}">⬇ ${esc(x.nome)}</a>`).join("")}</div>` : `<p class="muted">A FAG está gerando os documentos. Volte em instantes.</p>`}
      <h3 style="margin-top:16px">Antes de levar ao cartório</h3><ul class="small" style="line-height:1.7;padding-left:20px">${ATA.orientacoesVac(cart, v.dados || {}).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
    return ligarEscolha();
  }
  if (!cart){ el.innerHTML = `<div class="card">${escolher}<div class="notice warn"><b>Quase lá:</b> a FAG ainda está cadastrando o cartório da sua APM. Assim que estiver pronto, o formulário aparece aqui.</div></div>`; return ligarEscolha(); }
  const fechado = !["pendente", "enviada", "ajuste"].includes(st);
  const msg = st === "enviada" ? `<div class="notice warn"><b>ATA enviada em ${fmtDate(v.enviadaEm)}</b> e aguardando a revisão da FAG. Se precisar corrigir algo, altere e envie de novo.</div>`
    : st === "ajuste" ? `<div class="notice warn"><b>A FAG pediu um ajuste:</b><br>${esc(v.obsFag || "")}</div>` : "";
  const cs = ATA.cargosVac(cart, A.d.conselho), saidas = A.d.saidas, vagos = saidas.map(x => x.cargo).filter(Boolean);
  const g = ATA.gestaoDe(A.d.data_assembleia);
  const optsCargo = cs.map(c => [c, ATA.CARGO_ATA[c]]);
  const saidaHTML = (x, i) => `<div class="card" style="background:#fbfaf6;padding:12px;margin:8px 0">
      <div class="grid3">${campo(`saidas.${i}.cargo`, "Cargo que ficou vago *", { opts: optsCargo, extra: `data-redraw="1"` })}<div style="grid-column:span 2">${campo(`saidas.${i}.nome`, "Nome completo de quem saiu *", { max: 110 })}</div></div>
      <div class="grid3">${campo(`saidas.${i}.tipo`, "Como saiu *", { opts: [["vacancia", "Vacância (renúncia, mudança, saída…)"], ["destituicao", "Destituição pela assembleia"]], extra: `data-redraw="1"` })}
        ${x.tipo === "destituicao" ? `<div style="grid-column:span 2">${campo(`saidas.${i}.motivo_txt`, "Motivo da destituição *", { max: 200, ph: "Ex.: abandono do cargo / faltas reiteradas às reuniões" })}</div>`
          : `${campo(`saidas.${i}.motivo`, "Motivo *", { opts: ATA.MOTIVOS, extra: `data-redraw="1"` })}${x.motivo === "outro" ? campo(`saidas.${i}.motivo_txt`, "Qual motivo? *", { max: 200 }) : "<div></div>"}`}</div>
      ${fechado ? "" : `<a href="#" data-tirar="${i}" class="small">✖ remover este cargo</a>`}</div>`;
  el.innerHTML = `<div class="card">${escolher}${msg}<h2>ATA de Vacância</h2>
      <p class="small muted" style="margin-top:-4px">Use quando algum membro da Diretoria ou do Conselho Fiscal sai antes do fim do mandato (renúncia, mudança, destituição). Informe quem saiu, quem foi eleito no lugar e como ficou a composição. O CPF dos eleitos é conferido na Receita Federal e o endereço pelo CEP. Depois de enviado, a FAG revisa e devolve aqui o Edital, a Lista de Presença, a Ata, o Termo de Posse e o Requerimento ao cartório.</p>
      <div class="notice info small">Cartório: <b>${esc(cart)} Oficial de Registro</b>${g ? ` · Gestão: <b>${esc(g.gestao)}</b> · Os eleitos completam o mandato até <b>${esc(ATA.dataNum(g.fim))}</b>` : ""}</div></div>
    <div class="card" id="ataForm"><h3>1. Dados da APM</h3>
      ${campo("nome_estatuto", "Nome da escola EXATAMENTE como está no Estatuto (1ª linha do art. 1º) *", { max: 200, dica: "Sem abreviar. Não use o nome curto do dia a dia: o cartório recusa." })}
      ${campo("dre", "DRE *", { opts: ATA.DRES.map(x => [x, x]) })}
      <label class="f" style="margin-top:6px">Endereço da sede da APM</label>${blocoEndereco("endereco")}
      <h3 style="margin-top:18px">2. Assembleia</h3>
      <div class="grid2">${campo("data_edital", "Data do Edital de Convocação *", { tipo: "date" })}${campo("data_assembleia", "Data da assembleia *", { tipo: "date", extra: `data-redraw="1"` })}</div>
      <div class="grid3">${campo("hora1", "1ª chamada *", { tipo: "time" })}${campo("hora2", "2ª chamada *", { tipo: "time" })}${campo("chamada", "A assembleia começou na *", { opts: [["primeira", "1ª chamada"], ["segunda", "2ª chamada"]] })}</div>
      ${campo("SANT_NOME", "Secretário(a) que registra a ata *", { max: 110 })}
      ${campo("conselho", "Como é o Conselho Fiscal no Estatuto da APM? *", { opts: ATA.CONSELHO_OPCOES, extra: `data-redraw="1"`, dica: "São sempre 5 pessoas. Confira no Estatuto se há um Presidente do Conselho Fiscal ou 5 Conselheiros." })}
      <h3 style="margin-top:18px">3. Cargos que ficaram vagos</h3><div class="ferr" data-err="saidas">${esc(A.erros.saidas || "")}</div>
      ${saidas.map(saidaHTML).join("")}${fechado ? "" : `<button class="btn sec" id="btSaida" type="button">+ Adicionar cargo vago</button>`}
      <h3 style="margin-top:18px">4. Presidente que conduz a assembleia</h3>${pessoaHTML("PANT")}
      <h3 style="margin-top:18px">5. Eleitos para os cargos vagos</h3>
      ${vagos.length ? cs.filter(c => vagos.includes(c)).map(pessoaHTML).join("") : `<p class="small muted">Informe acima os cargos que ficaram vagos.</p>`}
      <h3 style="margin-top:18px">6. Composição da APM depois da eleição</h3>
      <p class="small muted" style="margin-top:-4px">Confira quem continua em cada cargo. Os cargos vagos ficam com os eleitos acima.</p>
      ${cs.map(c => vagos.includes(c) ? `<div class="field"><label class="f">${esc(ATA.CARGO_ATA[c])}</label><input class="in" disabled value="${esc(A.d.membros[c]?.nome ? A.d.membros[c].nome + " (eleito)" : "— será o eleito acima —")}"></div>`
        : campo(`composicao.${c}`, esc(ATA.CARGO_ATA[c]) + " *", { max: 110 })).join("")}
    </div>
    <div class="card">${fechado ? "" : `<label class="f">Quem está preenchendo</label><input class="in" id="ataQuem" maxlength="110" placeholder="Seu nome" value="${esc(A.d.enviado_por || "")}" style="margin-bottom:10px">
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn big ok" id="btAta">${st === "pendente" ? "Enviar ATA de Vacância para a FAG" : "Reenviar ATA de Vacância"}</button><button class="btn big sec" id="btRasc">💾 Salvar rascunho</button></div>`}
      <div class="err" id="ataErr">${esc(A.msgEnvio)}</div><p class="small muted" style="margin:8px 0 0" id="ataSalvo"></p>
      <p class="small muted" style="margin:4px 0 0">Não terminou? Salve o rascunho e continue depois, até de outro computador, com a mesma chave.</p></div>`;
  if (fechado) $$("#ataForm input, #ataForm select", el).forEach(i => i.disabled = true);
  ligarEscolha(); ligarAta(el);
  const form = $("#ataForm", el);
  $("#btSaida", el)?.addEventListener("click", () => { A.d.saidas.push({ tipo: "vacancia" }); salvarRascunho(); render(); });
  form.addEventListener("click", e => { const a = e.target.closest("[data-tirar]"); if (!a) return; e.preventDefault();
    const [x] = A.d.saidas.splice(+a.dataset.tirar, 1); if (x?.cargo && !A.d.saidas.some(y => y.cargo === x.cargo)){ delete A.d.membros[x.cargo]; delete A.cpf[x.cargo]; }
    A.erros = {}; salvarRascunho(); render(); });
  form.addEventListener("change", e => { const i = e.target.closest("[data-redraw]"); if (!i) return;
    if (/^saidas\.\d+\.cargo$/.test(i.dataset.f) && i.value){ A.d.membros[i.value] ||= novaPessoa(); A.abertos.add(i.value); }
    render(); });
}
const ST_ATA = { pendente: "a preencher", enviada: "enviada", ajuste: "ajuste pedido", aprovada: "aprovada", recusada: "recusada" };
function atualizarStatus(c){ const s = document.querySelector(`[data-st="${c}"]`); if (s) s.innerHTML = statusPessoa(c); const n = document.querySelector(`[data-nome="${c}"]`); if (n) n.textContent = A.d.membros[c]?.nome || ""; }
function redesenharPessoa(c){ const old = document.querySelector(`details[data-p="${c}"]`); if (!old) return; old.outerHTML = pessoaHTML(c); }
async function buscarCepAta(base){
  const b = base === "endereco" ? "endereco." : base + ".", cep = onlyDig(pegar(A.d, b + "cep"));
  if (cep.length !== 8) return;
  const err = document.querySelector(`[data-err="${b}cep"]`); if (err) err.textContent = "Buscando o CEP…";
  try {
    const r = P.api.demo ? demoCep(cep) : await P.api.fn("portal-ata", { acao: "cep", chave: P.key, cep, tipo: ehVac() ? "vacancia" : "bienal", id: A.reg.id || null });
    if (r.erro) throw new Error(r.erro === "CEP_NAO_ENCONTRADO" ? "CEP não encontrado. Confira o número." : "Não foi possível consultar o CEP agora.");
    for (const [k, v] of [["logradouro", r.logradouro], ["bairro", r.bairro], ["cidade", r.cidade], ["uf", r.uf]]){
      if (v){ por(A.d, b + k, v); A.cepOk[b + k] = true; } else delete A.cepOk[b + k];
    }
    if (err) err.textContent = r.logradouro ? "" : "CEP geral da cidade: digite a rua e o bairro.";
    salvarRascunho();
    if (base === "endereco"){ ["logradouro", "bairro", "cidade", "uf"].forEach(k => { const i = document.querySelector(`[data-f="endereco.${k}"]`); if (i){ i.value = pegar(A.d, "endereco." + k) || ""; if (A.cepOk["endereco." + k]){ i.readOnly = true; i.style.background = "#f6f3e8"; } else { i.readOnly = false; i.style.background = ""; } } }); }
    else { const c = base.split(".")[1]; A.abertos.add(c); redesenharPessoa(c); }
  } catch (e){ if (err) err.textContent = e.message; }
}
// consulta a Receita assim que CPF e data de nascimento estão preenchidos (cada CPF + data é consultado uma vez só)
async function checarCpf(c){
  const p = A.d.membros[c], cpf = onlyDig(p.cpf || ""), nasc = p.nascimento || "", box = document.querySelector(`[data-cpfst="${c}"]`);
  if (cpf.length !== 11){ delete A.cpf[c]; if (box) box.innerHTML = ""; nomeDaReceita(c); return atualizarStatus(c); }
  const k = cpf + ":" + nasc;
  if (A.cpf[c]?.k === k && A.cpf[c].situacao !== "indisponivel") return;
  if (A.cpf[c]?.k !== k){ delete A.cpf[c]; nomeDaReceita(c); }
  if (!ATA.cpfValido(cpf)) A.cpf[c] = { k, situacao: "invalido", descricao: "CPF inválido (os dígitos não conferem). Confira o número." };
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc)) A.cpf[c] = { k, situacao: "sem_nascimento", descricao: "Informe a data de nascimento para consultar o CPF na Receita." };
  else {
    if (box) box.innerHTML = `<span class="small muted">⏳ Consultando a Receita Federal…</span>`;
    try { A.cpf[c] = { k, ...(P.api.demo ? demoCpf(cpf, nasc) : await P.api.fn("portal-ata", { acao: "cpf", chave: P.key, cpf, nascimento: nasc, nome: p.nome || "", tipo: ehVac() ? "vacancia" : "bienal", id: A.reg.id || null })) }; }
    catch { A.cpf[c] = { k, situacao: "indisponivel", descricao: "Não foi possível consultar a Receita agora. Tente de novo em instantes." }; }
  }
  const livreAntes = !document.querySelector(`[data-nomerf="${c}"]`);
  nomeDaReceita(c); salvarRascunho();
  if (livreAntes !== nomeLivre(c)){ A.abertos.add(c); redesenharPessoa(c); return; }
  if (box) box.innerHTML = selCpf(c); atualizarStatus(c);
}
function trocarMembro(c){
  if (!confirm(`Apagar os dados de ${c === "PANT" ? "quem preside a APM" : ATA.CARGO_ATA[c]} para informar outra pessoa?`)) return;
  A.d.membros[c] = novaPessoa(); delete A.cpf[c]; delete A.rne[c];
  Object.keys(A.erros).forEach(k => k.startsWith(`membros.${c}.`) && delete A.erros[k]);
  A.abertos.add(c); redesenharPessoa(c); salvarRascunho();
}
function ligarAta(el){
  const form = $("#ataForm", el); if (!form) return;
  form.addEventListener("toggle", e => { const d = e.target.closest?.("details[data-p]"); if (d) d.open ? A.abertos.add(d.dataset.p) : A.abertos.delete(d.dataset.p); }, true);
  form.addEventListener("input", e => {
    const i = e.target.closest("[data-f]"); if (!i) return;
    let v = i.value;
    if (i.dataset.cpf){ v = fmtCpf(v); i.value = v; }
    if (i.dataset.cep){ v = fmtCep(v); i.value = v; }
    if (i.dataset.rg){ v = fmtRgDigitando(v); i.value = v; }
    if (i.dataset.bool) v = v === "1";
    por(A.d, i.dataset.f, v); salvarRascunho();
    const pe = i.dataset.f.match(/^membros\.(\w+)\./); if (pe) atualizarStatus(pe[1]);
    if (i.dataset.f === "hora1" && /^\d{2}:\d{2}$/.test(v) && !A.d.hora2){ const [h, m] = v.split(":").map(Number), t2 = h * 60 + m + 30; A.d.hora2 = `${String(Math.floor(t2 / 60) % 24).padStart(2, "0")}:${String(t2 % 60).padStart(2, "0")}`; const h2 = form.querySelector('[data-f="hora2"]'); if (h2) h2.value = A.d.hora2; }
    if (i.dataset.cep && onlyDig(v).length === 8) buscarCepAta(i.dataset.cep);
    if (i.dataset.cep && onlyDig(v).length < 8){ const b = i.dataset.cep === "endereco" ? "endereco." : i.dataset.cep + "."; ["logradouro", "bairro", "cidade", "uf"].forEach(k => delete A.cepOk[b + k]); }
    const ferr = form.querySelector(`[data-err="${i.dataset.f}"]`); if (ferr && A.erros[i.dataset.f]){ delete A.erros[i.dataset.f]; ferr.textContent = ""; i.classList.remove("bad"); }
  });
  form.addEventListener("change", e => {
    const i = e.target;
    if (i.dataset.rne){ const f = i.files[0]; if (f){ if (f.size > 15 * 1048576) return toast("Arquivo muito grande (máx. 15 MB)."); A.rne[i.dataset.rne] = f; A.abertos.add(i.dataset.rne); redesenharPessoa(i.dataset.rne); } return; }
    if (i.dataset.rerender){ A.abertos.add(i.dataset.rerender); redesenharPessoa(i.dataset.rerender); }
    if (i.dataset.rg) i.value = A.d.membros[i.dataset.f.split(".")[1]].rg = fmtRg(i.value);
  });
  form.addEventListener("focusout", e => { const i = e.target; if (i.dataset?.cpf) checarCpf(i.dataset.cpf); });
  form.addEventListener("change", e => { const f = e.target.dataset?.f || ""; if (/^membros\.\w+\.nascimento$/.test(f)) checarCpf(f.split(".")[1]); });
  form.addEventListener("input", e => { const i = e.target; if (i.dataset?.cpf && onlyDig(i.value).length === 11 && A.d.membros[i.dataset.cpf]?.nascimento) checarCpf(i.dataset.cpf); });
  form.addEventListener("click", e => { const t = e.target.closest("[data-trocar]"); if (t){ e.preventDefault(); trocarMembro(t.dataset.trocar); } });
  form.addEventListener("click", e => { const a = e.target.closest("[data-copiar]"); if (!a) return; e.preventDefault();
    A.d.membros.PANT = structuredClone(A.d.membros[a.dataset.copiar]); delete A.d.membros.PANT.vinculo; A.cpf.PANT = A.cpf[a.dataset.copiar];
    A.abertos.add("PANT"); redesenharPessoa("PANT"); salvarRascunho(); toast("Dados copiados do novo presidente"); });
  $("#btAta", el)?.addEventListener("click", enviarAta);
  $("#btRasc", el)?.addEventListener("click", () => salvarRascunhoServidor(true));
  mostrarSalvo();
}
async function enviarAta(){
  const a = A.reg, ctx = ctxAta(), vac = ehVac();
  A.d.enviado_por = $("#ataQuem")?.value.trim() || (P.staff ? "FAG – " + P.staff.nome : "");
  A.erros = vac ? ATA.conferirVacancia(A.d, ctx) : ATA.conferirAta(A.d, ctx);
  for (const c of vac ? [...(A.d.saidas || []).map(x => x.cargo), "PANT"] : [...ATA.cargos(a.cartorio), "PANT"]){ const r = A.cpf[c];
    if (r && ["irregular", "invalido"].includes(r.situacao)) A.erros[`membros.${c}.cpf`] = r.descricao;
    if (r?.situacao === "divergente") A.erros[`membros.${c}.nascimento`] = r.descricao; }
  const ajustar = e => { const out = {}; for (const [k, m] of Object.entries(e)) out[/^(PRES|VICE|SECRET|TESOUR|VOGAL\d|PCF|CONS\d|PANT)\./.test(k) ? "membros." + k : k] = m; return out; };
  A.erros = ajustar(A.erros);
  const n = Object.keys(A.erros).length;
  if (n){ A.msgEnvio = `Há ${n} ${n > 1 ? "itens" : "item"} para corrigir (marcados em vermelho). O envio fica bloqueado até tudo estar certo.`; return mostrarErrosAta(); }
  const bt = $("#btAta"); bt.disabled = true; bt.textContent = "Conferindo CPF e endereços…"; A.msgEnvio = "";
  try {
    if (vac) A.d.membros = Object.fromEntries(Object.entries(A.d.membros).filter(([c]) => c === "PANT" || A.d.saidas.some(x => x.cargo === c)));
    if (P.api.demo) await P.api.rpc("portal_demo_ata", { p_chave: P.key, dados: A.d, tipo: vac ? "vacancia" : "bienal", id: a.id || null, rne: Object.fromEntries(Object.entries(A.rne).map(([c, f]) => [c, f.name])) });
    else {
      const fd = new FormData(); fd.append("acao", "enviar"); fd.append("chave", P.key); fd.append("dados", JSON.stringify(A.d));
      if (vac){ fd.append("tipo", "vacancia"); fd.append("id", a.id); }
      for (const [c, f] of Object.entries(A.rne)) fd.append("rne_" + c, f, f.name);
      await P.api.fn("portal-ata", fd);
    }
    try { sessionStorage.removeItem(RASC()); } catch {}
    A.rne = {}; A.d = null; A.sujo = false; toast(vac ? "ATA de Vacância enviada para a FAG!" : "ATA enviada para a FAG!"); await carregar(); window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (e){
    const srv = e.dados?.erros;
    if (srv){ A.erros = ajustar(srv); if (e.dados.checagens?.cpf) Object.assign(A.cpf, e.dados.checagens.cpf); A.msgEnvio = "A conferência encontrou problemas (marcados em vermelho). Corrija e envie de novo."; return mostrarErrosAta(); }
    A.msgEnvio = ({ ATA_FECHADA: "Esta ATA já foi analisada pela FAG.", CAMPANHA_ENCERRADA: "O prazo para envio está encerrado. Fale com a FAG.", LIMITE_ENVIOS: "Limite de envios atingido. Fale com a FAG." })[e.message] || msgErro(e);
    bt.disabled = false; bt.textContent = "Enviar ATA para a FAG"; $("#ataErr").textContent = A.msgEnvio;
  }
}
function mostrarErrosAta(){
  for (const k of Object.keys(A.erros)){ const m = k.match(/^membros\.(\w+)\./); if (m) A.abertos.add(m[1]); }
  render();
  const prim = document.querySelector("#ataForm .in.bad, #ataForm .ferr:not(:empty)"); prim?.scrollIntoView({ block: "center", behavior: "smooth" });
}
/* demonstração: CEPs e CPFs de mentira */
const CEPS_DEMO = { "01310100": ["Avenida Paulista", "Bela Vista", "São Paulo", "SP"], "03519010": ["Rua Visconde do Uruguai", "Vila Euthalia", "São Paulo", "SP"],
  "08430560": ["Rua Maria Amélia de Assunção", "Jardim Etelvina", "São Paulo", "SP"], "08655490": ["Rua Alexandre Rossi", "Vila Helena", "Suzano", "SP"], "07000000": ["", "", "Guarulhos", "SP"] };
function demoCep(cep){ const r = CEPS_DEMO[cep]; return r ? { cep, logradouro: r[0], bairro: r[1], cidade: r[2], uf: r[3] } : { erro: "CEP_NAO_ENCONTRADO" }; }
function demoCpf(cpf, nasc){
  if (cpf === "11144477735") return { situacao: "irregular", descricao: 'CPF com situação "Suspensa" na Receita Federal. Suspensa: a pessoa precisa regularizar o CPF na Receita Federal antes de ser eleita.' };
  if (nasc === "1900-01-01") return { situacao: "divergente", descricao: "A data de nascimento não confere com a da Receita Federal. Confira com a pessoa." };
  return { situacao: "regular", descricao: "Regular", nome: "NOME NA RECEITA " + cpf.slice(0, 3) + " DA SILVA" }; }
