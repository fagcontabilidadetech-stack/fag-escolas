// ===================== camada de dados =====================
// Usa o Supabase quando config.js tem URL e chave; senão roda em MODO DEMONSTRAÇÃO (dados só no navegador).
import { CONFIG } from "../config.js";
import { r2 } from "./util.js?v=20261210e";

const PAGE = 1000;

/* ---------------- Supabase ---------------- */
async function supabaseApi(){
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
  const chk = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const applyF = (q, f = {}) => {
    for (const [k, v] of Object.entries(f.eq || {})) q = q.eq(k, v);
    for (const [k, v] of Object.entries(f.in || {})) q = q.in(k, v);
    for (const [k, v] of Object.entries(f.gte || {})) q = q.gte(k, v);
    for (const [k, v] of Object.entries(f.lte || {})) q = q.lte(k, v);
    if (f.order) q = q.order(f.order[0], { ascending: f.order[1] !== "desc" });
    return q;
  };
  let perfil = null;
  const api = {
    demo: false, sb,
    async select(t, f = {}){
      let out = [], from = 0;
      for (;;){ const d = chk(await applyF(sb.from(t).select(f.cols || "*"), f).range(from, from + PAGE - 1)); out = out.concat(d); if (d.length < PAGE) break; from += PAGE; }
      return out;
    },
    async insert(t, rows){ return chk(await sb.from(t).insert(rows).select()); },
    async update(t, match, patch){ let q = sb.from(t).update(patch); for (const [k, v] of Object.entries(match)) q = q.eq(k, v); return chk(await q.select()); },
    async upsert(t, rows, onConflict, { ignoreDuplicates = false } = {}){
      let out = []; for (let i = 0; i < rows.length; i += 500) out = out.concat(chk(await sb.from(t).upsert(rows.slice(i, i + 500), { onConflict, ignoreDuplicates }).select()));
      return out; },
    async remove(t, match){ let q = sb.from(t).delete(); for (const [k, v] of Object.entries(match)) q = q.eq(k, v); return chk(await q); },
    async removeMany(t, ids, col = "id"){ const out = []; for (let i = 0; i < ids.length; i += 100) out.push(...(chk(await sb.from(t).delete().in(col, ids.slice(i, i + 100)).select(col)) || [])); return out; },
    async fn(nome, body){ const { data, error } = await sb.functions.invoke(nome, { body });
      if (error){ let msg = error.message, j = null; try { j = await error.context.json(); msg = j.erro || msg; } catch {} throw Object.assign(new Error(msg), { dados: j }); }
      if (data?.erro) throw new Error(data.erro); return data; },
    async rpc(fn, args){ const d = chk(await sb.rpc(fn, args)); if (d && typeof d === "object" && !Array.isArray(d) && d.erro) throw new Error(d.erro); return d; },
    auth: {
      async login(email, pin){ chk(await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: pin })); },
      async signup(nome, email, pin){ chk(await sb.auth.signUp({ email: email.trim().toLowerCase(), password: pin, options: { data: { nome }, emailRedirectTo: location.origin + location.pathname } })); },
      async logout(){ await sb.auth.signOut({ scope: "local" }); },   // só este navegador (não derruba celular/outros computadores)
      async resetPin(email){ chk(await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: location.origin + location.pathname + "#novo-pin" })); },
      async setPin(pin){ chk(await sb.auth.updateUser({ password: pin })); },
      onChange(cb){
        const load = async (session, ev) => {
          if (!session){ perfil = null; return cb(null, ev); }
          // o Supabase avisa "SIGNED_IN" de novo quando a aba volta ao foco ou outra aba renova a sessão:
          // se é a mesma pessoa já carregada, não recarrega a tela (era o "pisca e volta pro painel")
          if (perfil && perfil.id === session.user.id && ev !== "INITIAL" && ev !== "USER_UPDATED") return;
          let data = null, erro = null;
          for (let t = 0; t < 3; t++){
            const r = await sb.from("perfis").select("*").eq("id", session.user.id).maybeSingle();
            data = r.data; erro = r.error; if (!erro) break;
            await new Promise(ok => setTimeout(ok, 1500 * (t + 1)));
          }
          if (erro){ if (perfil && perfil.id === session.user.id) return; }   // falha de rede: mantém quem já estava logado
          perfil = data; cb(data || { id: session.user.id, email: session.user.email, ativo: false }, ev);
        };
        sb.auth.getSession().then(({ data }) => load(data.session, "INITIAL"));
        sb.auth.onAuthStateChange((ev, session) => { if (ev !== "INITIAL_SESSION" && ev !== "TOKEN_REFRESHED") setTimeout(() => load(session, ev)); });
      },
    },
    files: {
      async upload(path, file){ chk(await sb.storage.from("arquivos").upload(path, file, { upsert: false })); return path; },
      async url(path, download){ return chk(await sb.storage.from("arquivos").createSignedUrl(path, 600, download ? { download } : undefined)).signedUrl; },
      async remove(path){ chk(await sb.storage.from("arquivos").remove([path])); },
    },
  };
  return api;
}

/* ---------------- Demonstração (localStorage) ---------------- */
const UNIQUE = { escolas: ["cnpj"], contratos: ["escola_id","ano"], mensalidades: ["escola_id","competencia"], prestacoes: ["escola_id","ano","programa","referencia"],
  balancetes: ["escola_id","ano"], atas: ["escola_id","ano"], contratos_privado: ["contrato_id"], escolas_acessos: ["escola_id"], tarefas: ["monday_id"], config: ["chave"] };
const PK = { contratos_privado: "contrato_id", escolas_acessos: "escola_id", config: "chave" };
function demoApi(){
  const K = "fag_crm_demo_v1";
  let db; try { db = JSON.parse(localStorage.getItem(K)) || {}; } catch { db = {}; }
  const save = () => { try { localStorage.setItem(K, JSON.stringify(db)); } catch {} };
  const fresh = () => { try { db = JSON.parse(localStorage.getItem(K)) || db; } catch {} };  // outra aba (ex.: portal) pode ter gravado
  const T = t => (db[t] ??= []);
  if (!T("config").length) T("config").push({ chave: "campanha", valor: { ano: 2027, valorGuia: 6, vigencia: "01/01/2027 a 31/12/2027", aberto: true } });
  if (!T("config").some(c => c.chave === "campanha_ata")) T("config").push({ chave: "campanha_ata", valor: { ciclo: "2027-2029", gestao: "2027/2029", inicio: "2027-05-01", fim: "2029-04-30", posse: "2027-05-01", aberto: true } });
  const now = () => new Date().toISOString();
  const defaults = { escolas: { situacao: "ativa", aliases: [], responsaveis: [] }, contratos: { status: "elaboracao", proposta_status: "pendente", ata: false, scan: false, guia: false, arquivos: [] },
    mensalidades: { status: "a_receber", ata: false, esc: false, guia: false, arquivos: [] }, tarefas: { status: "a_fazer", origem: "interna", visivel_escola: false, arquivos: [], responsaveis: [] },
    prestacoes: { status: "Não iniciado", meses: {}, responsaveis: [] }, balancetes: { responsaveis: [] }, atas: { arquivos: [] } };
  const filt = (rows, f = {}) => {
    let r = rows.filter(x => Object.entries(f.eq || {}).every(([k, v]) => x[k] === v)
      && Object.entries(f.in || {}).every(([k, v]) => v.includes(x[k]))
      && Object.entries(f.gte || {}).every(([k, v]) => x[k] >= v) && Object.entries(f.lte || {}).every(([k, v]) => x[k] <= v));
    if (f.order){ const [k, d] = f.order; r = [...r].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (d === "desc" ? -1 : 1)); }
    return r;
  };
  const pk = t => PK[t] || "id";
  const ins = (t, row) => { const r = { ...(defaults[t] || {}), ...row }; if (!PK[t] && !r.id) r.id = crypto.randomUUID();
    if (t === "tarefas" && !r.criado_em) r.criado_em = now(); T(t).push(r); return r; };
  let user = null, cbs = [];
  try { user = JSON.parse(sessionStorage.getItem(K + "_u")); } catch {}
  const api = {
    demo: true,
    async select(t, f = {}){ fresh(); return structuredClone(filt(T(t), f)); },
    async insert(t, rows){ fresh(); const out = [].concat(rows).map(r => ins(t, r)); save(); return structuredClone(out); },
    async update(t, match, patch){ fresh(); const out = filt(T(t), { eq: match }); out.forEach(r => Object.assign(r, patch)); save(); return structuredClone(out); },
    async upsert(t, rows, onConflict, { ignoreDuplicates = false } = {}){
      fresh(); const keys = (onConflict || pk(t)).split(","); const out = [];
      for (const row of [].concat(rows)){
        const ex = T(t).find(x => keys.every(k => x[k] != null && x[k] === row[k]));
        if (ex){ if (!ignoreDuplicates) Object.assign(ex, row); out.push(ex); } else out.push(ins(t, row));
      }
      save(); return structuredClone(out);
    },
    async remove(t, match){ fresh(); db[t] = T(t).filter(x => !Object.entries(match).every(([k, v]) => x[k] === v)); save(); },
    async removeMany(t, ids, col = "id"){ fresh(); const set = new Set(ids); const fora = T(t).filter(x => set.has(x[col])); db[t] = T(t).filter(x => !set.has(x[col])); save(); return fora.map(x => ({ [col]: x[col] })); },
    async rpc(fn, a){ return demoRpc(fn, a); },
    async fn(){ throw new Error("Disponível só no sistema real (não na demonstração)."); },
    auth: {
      async login(email, pin){ if (!/^\d{6}$/.test(pin)) throw new Error("Invalid login credentials");
        email = email.toLowerCase();
        user = { id: "demo-" + email, email, nome: email.split("@")[0], papel: /^colab/.test(email) ? "colaborador" : "master", ativo: true,
                 permissoes: /^colab/.test(email) ? { escolas: "ver", acessos: "ver", contratos: "ver", prestacoes: "editar", contabil: "ver", atas: "ver", tarefas: "editar" } : {} };
        if (!T("perfis").some(p => p.id === user.id)){ T("perfis").push(user); save(); }
        try { sessionStorage.setItem(K + "_u", JSON.stringify(user)); } catch {} cbs.forEach(f => f(user, "SIGNED_IN")); },
      async signup(nome, email){ T("perfis").push({ id: "demo-" + email, email, nome, papel: "colaborador", ativo: false, modulos: [] }); save(); },
      async logout(){ user = null; try { sessionStorage.removeItem(K + "_u"); } catch {} cbs.forEach(f => f(null, "SIGNED_OUT")); },
      async resetPin(){}, async setPin(){},
      onChange(cb){ cbs.push(cb); cb(user, "INITIAL"); },
    },
    files: (() => { const mem = new Map(); return { async upload(path, f){ if (f) mem.set(path, new Blob([await f.arrayBuffer()], { type: f.type })); return path; }, async url(path){ return mem.has(path) ? URL.createObjectURL(mem.get(path)) : "#"; }, async remove(path){ mem.delete(path); } }; })(),
  };

  // Versão em JavaScript das funções do portal (espelha o SQL)
  function escPorChave(chave){
    const k = String(chave || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const e = T("escolas").find(x => x.chave === k && x.situacao === "ativa"); if (!e) throw new Error("CHAVE_INVALIDA"); return e;
  }
  function demoRpc(fn, a){
    fresh();
    if (fn === "ver_acessos"){ return structuredClone(T("escolas_acessos").find(x => x.escola_id === a.p_escola) || {}); }
    if (fn === "salvar_acessos"){
      const tr = T("config").find(c => c.chave === "travas_escolas")?.valor || [];
      const rows = [].concat(a.p);
      for (const r of rows){ let x = T("escolas_acessos").find(y => y.escola_id === r.escola_id); if (!x){ x = { escola_id: r.escola_id }; T("escolas_acessos").push(x); }
        for (const k of ["sig_login","sig_senha","senha_web"]) if (k in r && !tr.includes(k)) x[k] = r[k] || null; }
      save(); return rows.length; }
    const e = escPorChave(a.p_chave); const cfg = T("config").find(c => c.chave === "campanha").valor;
    const c = T("contratos").find(x => x.escola_id === e.id && x.ano === cfg.ano);
    if (fn === "portal_dados"){
      const mes = new Date().toISOString().slice(0, 7) + "-01";
      const tarefas = T("tarefas").filter(t => t.escola_id === e.id);
      return structuredClone({
        escola: { nome: e.nome, cnpj: e.cnpj, grupo: e.grupo }, campanha: cfg,
        atendentes: [{ nome: "Eunice", rotulo: "Nice (Eunice)" }, { nome: "Guilherme Ambrosio", rotulo: "Guilherme" }],
        ata: (() => { const ca = T("config").find(x => x.chave === "campanha_ata")?.valor; const x = T("ata_eleicoes").find(y => y.escola_id === e.id && y.tipo === "bienal" && y.ciclo === ca?.ciclo);
          if (!ca?.aberto && !x) return null;
          return { campanha: ca, cartorio: e.cartorio || null, nomeEstatuto: e.nome_estatuto || null, enderecoEstatuto: e.endereco_estatuto || null, status: x?.status || "pendente", dre: e.dre,
            dados: x?.dados || null, checagens: x?.checagens || null, anexos: x?.anexos || [], rascunho: x?.rascunho || null, rascunhoEm: x?.rascunho_em || null, obsFag: x?.obs_fag || null, enviadaEm: x?.enviada_em || null, decididoEm: x?.decidido_em || null,
            arquivos: x?.status === "aprovada" ? x.arquivos || [] : [] }; })(),
        vacancias: T("ata_eleicoes").filter(y => y.escola_id === e.id && y.tipo === "vacancia" && y.status !== "recusada").sort((p, q) => String(q.criado_em || "").localeCompare(String(p.criado_em || "")))
          .map(x => ({ id: x.id, status: x.status, criadoEm: x.criado_em, cartorio: e.cartorio || null, dre: e.dre, nomeEstatuto: e.nome_estatuto || null, enderecoEstatuto: e.endereco_estatuto || null,
            dados: x.dados || null, checagens: x.checagens || null, anexos: x.anexos || [], rascunho: x.rascunho || null, rascunhoEm: x.rascunho_em || null, obsFag: x.obs_fag || null,
            enviadaEm: x.enviada_em || null, decididoEm: x.decidido_em || null, arquivos: x.status === "aprovada" ? x.arquivos || [] : [] })),
        faq: T("faq").filter(f => f.publicado !== false).sort((p, q) => (p.ordem || 100) - (q.ordem || 100)).map(f => ({ categoria: f.categoria, pergunta: f.pergunta, resposta: f.resposta })),
        proposta: c ? { mensalidade: c.honorario, status: c.proposta_status, ata: c.ata, scan: c.scan, guia: c.guia, respNome: c.resp_nome, respCpf: c.resp_cpf, respRg: c.resp_rg,
          respCargo: c.resp_cargo, email: c.resp_email, telefone: c.resp_tel, obsEscola: c.obs_escola, obsFag: c.obs_fag, enviadaEm: c.enviada_em,
          pacotes: c.pacotes ?? null, contratoStatus: c.status, contrato: c.proposta_status === "aprovada" ? (c.arquivos || []).find(x => /\.pdf$/i.test(x.path || "")) || null : null } : null,
        mensalidades: T("mensalidades").filter(m => m.escola_id === e.id && ["a_receber","em_atraso","cobrado"].includes(m.status) && m.competencia <= mes)
          .sort((x, y) => x.competencia.localeCompare(y.competencia)).map(m => ({ competencia: m.competencia, valor: m.valor, cartorio: m.cartorio, extras: m.extras, extrasDesc: m.extras_desc, status: m.status })),
        pendencias: tarefas.filter(t => t.visivel_escola && t.origem === "interna" && t.status !== "concluida").map(t => ({ id: t.id, titulo: t.titulo, descricao: t.descricao, prazo: t.prazo, status: t.status, arquivos: (t.arquivos || []).filter(x => x.path) })),
        solicitacoes: tarefas.filter(t => (t.origem === "escola" || t.visivel_escola) && !String(t.auto_chave || "").startsWith("ata:")).sort((x, y) => (y.criado_em || "").localeCompare(x.criado_em || ""))
          .map(t => ({ id: t.id, titulo: t.titulo, descricao: t.descricao, verba: t.verba, status: t.status, criadoEm: t.criado_em, origem: t.origem, para: t.responsaveis || [], arquivos: (t.arquivos || []).filter(x => x.path),
            comentarios: T("comentarios").filter(k => k.tarefa_id === t.id).map(k => ({ autor: k.autor_tipo, nome: k.autor_nome, texto: k.texto, em: k.criado_em, arquivos: k.arquivos || [] })) })),
      });
    }
    if (fn === "portal_enviar_proposta"){
      if (!c) throw new Error("SEM_PROPOSTA"); if (!["pendente","enviada","ajuste"].includes(c.proposta_status)) throw new Error("PROPOSTA_FECHADA");
      const p = a.p; Object.assign(c, { ata: !!p.ata, scan: e.grupo === "B" ? !!p.scan : false, guia: !!p.guia, resp_nome: p.respNome, resp_cpf: p.respCpf, resp_rg: p.respRg, resp_cargo: p.respCargo,
        resp_email: p.email, resp_tel: p.telefone, obs_escola: p.obsEscola, proposta_status: "enviada", enviada_em: now(), enviada_por: p.enviadaPor || "escola" });
      save(); return { ok: true };
    }
    const demoPend = (x, vac) => { const k = "ata:" + x.id, t = T("tarefas").find(y => y.auto_chave === k);
      if (t){ t.status = "a_fazer"; t.concluido_em = null; T("comentarios").push({ id: crypto.randomUUID(), tarefa_id: t.id, autor_tipo: "escola", autor_nome: "Escola", texto: "📝 ATA reenviada para revisão.", criado_em: now(), arquivos: [] }); }
      else ins("tarefas", { escola_id: e.id, titulo: `${vac ? "ATA de Vacância" : "ATA Bienal"} enviada – revisar e liberar documentos`, descricao: "Enviada pela escola para revisão da FAG.", status: "a_fazer", origem: "escola", visivel_escola: false,
        responsaveis: ["Eunice", "Guilherme Ambrosio", "Lavinia", "Gustavo Soares"], criado_por: "Portal (ATA)", auto_chave: k, arquivos: [] }); };
    const demoVac = () => { const x = T("ata_eleicoes").find(y => y.id === a.id && y.escola_id === e.id && y.tipo === "vacancia"); if (!x) throw new Error("VACANCIA_NAO_ENCONTRADA"); return x; };
    if (fn === "portal_demo_ata_rascunho" && a.tipo === "vacancia"){ const x = demoVac(); if (!["pendente", "enviada", "ajuste"].includes(x.status)) throw new Error("ATA_FECHADA");
      x.rascunho = a.dados; x.rascunho_em = now(); save(); return { ok: true, em: x.rascunho_em }; }
    if (fn === "portal_demo_ata" && a.tipo === "vacancia"){ const x = demoVac(); if (!["pendente", "enviada", "ajuste"].includes(x.status)) throw new Error("ATA_FECHADA");
      const anexos = (x.anexos || []).filter(a2 => !a.rne?.[a2.cargo]).concat(Object.entries(a.rne || {}).map(([c, n]) => ({ cargo: c, nome: `RNE ${c} - ${n}`, path: `${e.id}/atas/vacancia/${x.id}/rne_${c}_${n}` })));
      Object.assign(x, { status: "enviada", cartorio: e.cartorio || null, dados: a.dados, anexos, checagens: { cpf: {}, cep: {}, receita: false, conferido_em: now() }, enviada_em: now(), enviada_por: a.dados?.enviado_por || "escola", envios: (x.envios || 0) + 1, rascunho: null, rascunho_em: null });
      demoPend(x, a.tipo === "vacancia"); save(); return { ok: true }; }
    if (fn === "portal_demo_ata_rascunho"){
      const ca = T("config").find(x => x.chave === "campanha_ata").valor;
      let x = T("ata_eleicoes").find(y => y.escola_id === e.id && y.tipo === "bienal" && y.ciclo === ca.ciclo);
      if (!x) x = ins("ata_eleicoes", { escola_id: e.id, tipo: "bienal", ciclo: ca.ciclo, status: "pendente", envios: 0, anexos: [], arquivos: [] });
      x.rascunho = a.dados; x.rascunho_em = now(); save(); return { ok: true, em: x.rascunho_em }; }
    if (fn === "portal_demo_ata"){
      const ca = T("config").find(x => x.chave === "campanha_ata").valor;
      let x = T("ata_eleicoes").find(y => y.escola_id === e.id && y.tipo === "bienal" && y.ciclo === ca.ciclo);
      if (x && !["pendente", "enviada", "ajuste"].includes(x.status)) throw new Error("ATA_FECHADA");
      if (!x) x = ins("ata_eleicoes", { escola_id: e.id, tipo: "bienal", ciclo: ca.ciclo, envios: 0, anexos: [], arquivos: [] });
      const anexos = (x.anexos || []).filter(a2 => !a.rne?.[a2.cargo]).concat(Object.entries(a.rne || {}).map(([c, n]) => ({ cargo: c, nome: `RNE ${c} - ${n}`, path: `${e.id}/atas/${ca.ciclo}/rne_${c}_${n}` })));
      Object.assign(x, { status: "enviada", cartorio: e.cartorio || null, dados: a.dados, anexos, checagens: { cpf: {}, cep: {}, receita: false, conferido_em: now() }, enviada_em: now(), enviada_por: a.dados?.enviado_por || "escola", envios: (x.envios || 0) + 1, rascunho: null, rascunho_em: null });
      demoPend(x, a.tipo === "vacancia"); save(); return { ok: true }; }
    if (fn === "portal_nova_solicitacao"){ const t = ins("tarefas", { escola_id: e.id, titulo: a.p_titulo, descricao: a.p_descricao, verba: a.p_verba, origem: "escola", visivel_escola: true, criado_por: "Escola", criado_em: now(), status: "a_fazer", responsaveis: a.p_para ? [a.p_para] : [], arquivos: [] }); save(); return { ok: true, id: t.id }; }
    if (fn === "portal_comentar"){ const id = crypto.randomUUID(); T("comentarios").push({ id, tarefa_id: a.p_tarefa, autor_tipo: "escola", autor_nome: "Escola", texto: a.p_texto, criado_em: now(), arquivos: [] });
      const t = T("tarefas").find(x => x.id === a.p_tarefa); if (t && t.status === "concluida") t.status = "a_fazer"; save(); return { ok: true, id }; }
    if (fn === "portal_demo_anexar"){ const item = { nome: a.nome, path: `${e.id}/apm/${a.p_tarefa}/${Date.now()}_${a.nome}` };
      const alvo = a.p_comentario ? T("comentarios").find(k => k.id === a.p_comentario) : T("tarefas").find(t => t.id === a.p_tarefa);
      if (alvo){ alvo.arquivos = [...(alvo.arquivos || []), item]; ins("escola_arquivos", { escola_id: e.id, categoria: "Enviado pela escola", descricao: "Enviado pela escola no portal", nome: a.nome, path: item.path, enviado_por: "Escola (portal)" }); save(); }
      return { ok: true }; }
    throw new Error("rpc desconhecida " + fn);
  }

  // Dados fictícios para testar (nenhum dado real fica no código)
  api.seedDemo = () => {
    if (T("escolas").length) return;
    const nomes = ["CEI JARDIM DAS FLORES","EMEI MONTEIRO LOBATO","EMEF PAULO FREIRE","CEI VILA ESPERANÇA","EMEI CORA CORALINA","EMEF ANÍSIO TEIXEIRA","CEI PARQUE ALEGRE","EMEI CECÍLIA MEIRELES","EMEF DARCY RIBEIRO","CEI SOL NASCENTE","EMEI RUTH ROCHA","EMEF JOSÉ DE ALENCAR"];
    const resp = ["Guilherme","Eunice","Renan","Lavínia"];
    nomes.forEach((n, i) => {
      const base = 400 + (i % 6) * 35; const ant = r2(base / 1.074);
      const e = ins("escolas", { nome: n, cnpj: `00.000.${String(100 + i).padStart(3,"0")}/0001-${String(10 + i)}`, grupo: i % 4 === 0 ? "B" : "A", honorario: base, codigo: `X - ${i + 1}`,
        dre: ["PEN","SM","GUA","ITA"][i % 4], email: `escola${i + 1}@exemplo.org`, telefone: "3000-00" + (10 + i), procuracao_validade: `2027-0${1 + (i % 8)}-15`,
        chave: ["DEMO2345","TEST6789","ABCD2345"][i] || null, responsaveis: [resp[i % 4]] });
      const c = ins("contratos", { escola_id: e.id, ano: 2027, honorario: base }); ins("contratos_privado", { contrato_id: c.id, honorario_ant: ant });
      ins("contratos", { escola_id: e.id, ano: 2026, honorario: ant, status: "assinado_fag" });
      for (let m = 1; m <= 12; m++){ const st = m <= 9 ? "pago" : m === 10 ? (i % 3 ? "pago" : "em_atraso") : "a_receber";
        ins("mensalidades", { escola_id: e.id, competencia: `2026-${String(m).padStart(2,"0")}-01`, valor: ant, status: st, forma: "Cartão", data: st === "pago" ? `2026-${String(m).padStart(2,"0")}-1${i % 9}` : null, responsaveis: [resp[i % 4]] }); }
      ins("prestacoes", { escola_id: e.id, ano: 2026, programa: "PTRF", referencia: "2º Repasse", quem_presta: i % 3 ? "FAG" : "ESCOLA", status: i % 5 ? "Entregue" : "Parado", responsaveis: [resp[i % 4]] });
      ["Básico","Estrutura","Qualidade"].forEach((r, j) => ins("prestacoes", { escola_id: e.id, ano: 2026, programa: "PDDE", referencia: r, status: ["Entregue","Não tem","Em andamento"][(i + j) % 3],
        meses: Object.fromEntries(["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT"].map((mm, k) => [mm, k < 6 + (i % 4) ? "Feito" : "Falta arquivo"])) }));
      ins("balancetes", { escola_id: e.id, ano: 2026, rep1: "Lançado", rep2: i % 3 ? "Lançado" : "S/Demonstrativo", rep3: "Não iniciado", pdde: "Não iniciado", ecd: "Não entrega", ecf: "Não entrega", responsaveis: ["Renan"] });
      ins("atas", { escola_id: e.id, ano: 2025, elaboracao: i % 2 ? "FAG" : "ESCOLA", arquivo_status: "Pronto", documentos_status: "Feito", pagamento: "FAG" });
    });
    const es = T("escolas");
    ins("tarefas", { escola_id: es[0].id, titulo: "Enviar extratos bancários de outubro", status: "pendente", prazo: "2026-11-30", visivel_escola: true, responsaveis: ["Guilherme"], verba: "PTRF" });
    ins("tarefas", { escola_id: es[1].id, titulo: "Balancete 3º e 4º bimestre", status: "a_fazer", prazo: "2026-12-05", responsaveis: ["Renan"], verba: "PTRF" });
    ins("tarefas", { escola_id: es[0].id, titulo: "Preciso da 2ª via do contrato", origem: "escola", visivel_escola: true, criado_por: "Escola" });
    ins("tarefas", { escola_id: null, titulo: "Atualizar site da FAG", status: "em_andamento", responsaveis: ["Renan"], verba: "Outros" });
    save();
  };
  return api;
}

export async function getApi(){
  return (CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY) ? supabaseApi() : demoApi();
}
