// ATA Bienal no Portal da Escola (acesso só pela chave da escola).
//  - acao "cep":    consulta o CEP (BrasilAPI, com ViaCEP de reserva) e devolve rua, bairro, cidade e UF.
//  - acao "cpf":    confere os dígitos do CPF e, se a consulta da Receita (Serpro) estiver configurada, a situação cadastral.
//  - acao "enviar": confere TUDO de novo no servidor (CPF, CEP x endereço, regras do cartório, RNE de estrangeiro)
//                   e só grava se estiver tudo certo. Assim a escola não consegue mandar ata com CPF irregular.
// A chave é sempre conferida no banco (com o mesmo limite de tentativas do portal) antes de qualquer coisa.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "https://fagcontabilidadetech-stack.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const dig = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const TIPO_LOGR = /^(RUA|R|AVENIDA|AV|TRAVESSA|TV|ALAMEDA|AL|PRACA|PCA|PC|ESTRADA|ESTR|EST|VIELA|LARGO|LGO|RODOVIA|ROD|PASSAGEM|PSG|VIA|VILA|BECO|CAMINHO|PARQUE|PQ|PRAIA|CONDOMINIO|SERVIDAO|LADEIRA|JARDIM|JD|VL|CJ|CONJ|CONJUNTO|RES|RESIDENCIAL|CHACARA|CH|SITIO|NUCLEO|ACESSO|TRAVESSA PARTICULAR|RUA PARTICULAR) /;
const semTipo = (s: string) => norm(s).replace(TIPO_LOGR, "").replace(/^(DOUTOR|DR|PROFESSOR|PROF|PROFESSORA|PADRE|PE|SAO|SANTA|SANTO|GENERAL|GAL|CORONEL|CEL|ENGENHEIRO|ENG|PRESIDENTE|PRES|DOM|DONA|CAPITAO|CAP|MAJOR|SARGENTO|TENENTE|MARECHAL|ALMIRANTE|DEPUTADO|VEREADOR|SENADOR|GOVERNADOR|PREFEITO) /, "");
const PARADAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);
const toks = (s: string) => semTipo(s).split(" ").filter(t => t && !PARADAS.has(t));
// mesma rua/bairro escrito de outro jeito (com ou sem "Rua", abreviações, acentos): pelo menos 70% das palavras em comum
const parecido = (a: string, b: string) => {
  const x = toks(a), y = toks(b); if (!x.length || !y.length) return false;
  if (x.join(" ") === y.join(" ")) return true;
  const sy = new Set(y), comuns = x.filter(t => sy.has(t)).length;
  return comuns / Math.max(x.length, y.length) >= 0.7;
};

export const CARGOS_NORMAL = ["PRES","VICE","SECRET","TESOUR","VOGAL1","VOGAL2","VOGAL3","VOGAL4","VOGAL5","PCF","CONS1","CONS2","CONS3","CONS4"];
export const CARGOS_8 = ["PRES","VICE","SECRET","TESOUR","VOGAL1","VOGAL2","VOGAL3","VOGAL4","VOGAL5","CONS1","CONS2","CONS3","CONS4","CONS5"];
const ESTADOS = ["solteiro","casado","divorciado","viuvo","separado","uniao_estavel"];

function cpfValido(c: string) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}

/* ---------- CEP ---------- */
const cacheCep = new Map<string, any>();
async function buscarCep(cep: string) {
  cep = dig(cep); if (cep.length !== 8) return { erro: "CEP_INVALIDO" };
  if (cacheCep.has(cep)) return cacheCep.get(cep);
  let r: any = null;
  try {
    const a = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`, { signal: AbortSignal.timeout(6000) });
    if (a.ok) { const j = await a.json(); r = { cep, logradouro: j.street || "", bairro: j.neighborhood || "", cidade: j.city || "", uf: j.state || "" }; }
    else if (a.status === 404) r = { erro: "CEP_NAO_ENCONTRADO" };
  } catch { /* tenta o ViaCEP */ }
  if (!r || r.erro) {
    try {
      const b = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(6000) });
      if (b.ok) { const j = await b.json(); r = j.erro ? { erro: "CEP_NAO_ENCONTRADO" } : { cep, logradouro: j.logradouro || "", bairro: j.bairro || "", cidade: j.localidade || "", uf: j.uf || "" }; }
    } catch { /* sem resposta */ }
  }
  r ||= { erro: "CEP_INDISPONIVEL" };
  if (!r.erro || r.erro === "CEP_NAO_ENCONTRADO") cacheCep.set(cep, r);
  return r;
}
// confere o endereço digitado com o CEP (rua e bairro parecidos; cidade e UF iguais)
async function conferirEndereco(e: any) {
  const c = await buscarCep(e?.cep);
  if (c.erro === "CEP_INDISPONIVEL") return { ok: true, aviso: "CEP não conferido (serviço fora do ar)" };
  if (c.erro) return { ok: false, erro: c.erro === "CEP_INVALIDO" ? "CEP inválido" : "CEP não encontrado" };
  if (norm(c.cidade) !== norm(e.cidade) || norm(c.uf) !== norm(e.uf)) return { ok: false, erro: `CEP é de ${c.cidade}/${c.uf}, não de ${e.cidade || "?"}/${e.uf || "?"}` };
  if (c.logradouro && !parecido(c.logradouro, e.logradouro)) return { ok: false, erro: `CEP é da ${c.logradouro}, não da ${e.logradouro || "rua informada"}` };
  if (c.bairro && e.bairro && !parecido(c.bairro, e.bairro) && c.logradouro) return { ok: false, erro: `CEP é do bairro ${c.bairro}, não ${e.bairro}` };
  return { ok: true };
}

/* ---------- CPF na Receita (Serpro – Consulta CPF v3: CPF + data de nascimento) ---------- */
// Situações: 0 Regular · 2 Suspensa · 3 Titular Falecido · 4 Pendente de Regularização · 5 Cancelada por Multiplicidade · 8 Nula · 9 Cancelada de Ofício
let tokenSerpro: { v: string; ate: number } | null = null;
const serproLigado = () => !!(Deno.env.get("SERPRO_KEY") && Deno.env.get("SERPRO_SECRET"));
const MOTIVO: Record<string, string> = {
  "2": "Suspensa: a pessoa precisa regularizar o CPF na Receita Federal antes de ser eleita.",
  "3": "Titular falecido: confira o CPF digitado ou troque o membro.",
  "4": "Pendente de regularização: a pessoa precisa regularizar o CPF na Receita Federal.",
  "5": "Cancelada por multiplicidade: a pessoa tem outro CPF válido. Peça o CPF correto.",
  "8": "Nula: este CPF não é válido. Confira o número ou troque o membro.",
  "9": "Cancelada de ofício: a pessoa precisa regularizar o CPF na Receita Federal.",
};
async function sha(s: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
async function tokenServ() {
  if (tokenSerpro && tokenSerpro.ate > Date.now()) return tokenSerpro.v;
  const t = await fetch("https://gateway.apiserpro.serpro.gov.br/token", { method: "POST", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Basic " + btoa(`${Deno.env.get("SERPRO_KEY")}:${Deno.env.get("SERPRO_SECRET")}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials" });
  if (!t.ok) throw new Error("token " + t.status);
  const j = await t.json(); tokenSerpro = { v: j.access_token, ate: Date.now() + Math.max(60, (j.expires_in || 3600) - 120) * 1000 };
  return tokenSerpro.v;
}
// consulta com cache: o mesmo CPF + nascimento não é consultado (nem cobrado) de novo por 30 dias.
// O cache guarda só um código (hash) do CPF e o resultado; nenhum dado pessoal em texto.
async function consultarReceita(adm: any, cpf: string, nascIso: string, escolaId: string) {
  if (!serproLigado()) return { situacao: "nao_verificado", descricao: "Consulta à Receita ainda não configurada" };
  const m = String(nascIso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { situacao: "sem_nascimento", descricao: "Informe a data de nascimento para consultar o CPF." };
  const nasc = `${m[3]}${m[2]}${m[1]}`, chave = await sha(cpf + ":" + nasc);
  const { data: c } = await adm.from("ata_cpf_cache").select("resultado, quando").eq("chave", chave).maybeSingle();
  // (resultado "regular" antigo, sem o nome, é consultado de novo para trazer o nome da Receita)
  if (c && Date.now() - new Date(c.quando).getTime() < 30 * 86400000 && !(c.resultado?.situacao === "regular" && !c.resultado?.nome)) return { ...c.resultado, cache: true };
  const { count } = await adm.from("ata_cpf_log").select("*", { count: "exact", head: true }).eq("escola_id", escolaId).gte("quando", new Date(Date.now() - 86400000).toISOString());
  if ((count || 0) >= 120) return { situacao: "indisponivel", descricao: "Limite diário de consultas atingido. Tente amanhã ou fale com a FAG." };
  let res: any;
  try {
    const base = Deno.env.get("SERPRO_CPF_URL") || "https://gateway.apiserpro.serpro.gov.br/consulta-cpf-df/v3/cpf/";
    let r = await fetch(`${base}${cpf}/${nasc}`, { headers: { Authorization: "Bearer " + await tokenServ(), Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (r.status === 401) { tokenSerpro = null; r = await fetch(`${base}${cpf}/${nasc}`, { headers: { Authorization: "Bearer " + await tokenServ(), Accept: "application/json" }, signal: AbortSignal.timeout(12000) }); }
    const j: any = await r.json().catch(() => ({}));
    if ([200, 206, 404].includes(r.status)) await adm.from("ata_cpf_log").insert({ escola_id: escolaId });   // consultas cobradas pelo Serpro
    if (r.status === 404 && j?.erro === "DATA_NASCIMENTO_DIVERGENTE") res = { situacao: "divergente", descricao: "A data de nascimento não confere com a da Receita Federal. Confira com a pessoa." };
    else if (r.status === 404) res = { situacao: "irregular", descricao: "CPF não encontrado na Receita Federal. Confira o número." };
    else if (r.status === 400) res = { situacao: "invalido", descricao: j?.erro === "DATA_NASCIMENTO_INVALIDA" ? "Data de nascimento inválida." : "CPF inválido." };
    else if (r.status === 200 || r.status === 206) {
      const cod = String(j?.situacao?.codigo ?? "");
      res = cod === "0" ? { situacao: "regular", descricao: "Regular", nome: String(j?.nome || "").trim().toUpperCase() }
        : { situacao: "irregular", codigo: cod, descricao: `CPF com situação "${j?.situacao?.descricao || cod}" na Receita Federal. ${MOTIVO[cod] || "Troque o membro ou peça para regularizar."}` };
    } else throw new Error("Serpro " + r.status);
  } catch (e) {
    return { situacao: "indisponivel", descricao: "Não foi possível consultar a Receita agora (" + String((e as Error).message || e).slice(0, 40) + "). Tente de novo em alguns minutos." };
  }
  await adm.from("ata_cpf_cache").upsert({ chave, resultado: res, quando: new Date().toISOString() });
  return res;
}
// devolve para a tela a situação e, só com CPF + data de nascimento conferidos e CPF regular, o nome como está na Receita
// (o nome do membro nos documentos é sempre o da Receita: a escola não digita o nome)
async function resumoCpf(r: any, _nome?: string) {
  const out: any = { situacao: r.situacao, descricao: r.descricao };
  if (r.situacao === "regular" && r.nome) out.nome = r.nome;
  return out;
}

// cada envio de ATA (Bienal ou Vacância) vira uma pendência APM para a equipe; no reenvio, reabre a mesma pendência
const RESP_ATA = ["Eunice", "Guilherme Ambrosio", "Lavinia", "Gustavo Soares"];
async function pendenciaAta(adm: any, escolaId: string, ataId: string, vac: boolean, envios: number, nomeEst: string, quem: string) {
  if (!ataId) return;
  const { data: cfg } = await adm.from("config").select("valor").eq("chave", "ata_responsaveis").maybeSingle();
  const resp = Array.isArray(cfg?.valor) && cfg.valor.length ? cfg.valor : RESP_ATA;
  const tipo = vac ? "ATA de Vacância" : "ATA Bienal", chave = "ata:" + ataId;
  const texto = `${tipo} ${envios > 1 ? `reenviada (envio nº ${envios})` : "enviada"} pela escola${quem ? " (" + quem + ")" : ""} para revisão da FAG.\nEscola conforme Estatuto: ${nomeEst}\nRevisar em: CRM → ${vac ? "ATA Vacância" : "ATA Bienal"}. Gerar os documentos, conferir e aprovar para liberar para a escola.`;
  const { data: t } = await adm.from("tarefas").select("id").eq("auto_chave", chave).maybeSingle();
  if (t) {
    await adm.from("tarefas").update({ status: "a_fazer", concluido_em: null, responsaveis: resp }).eq("id", t.id);
    await adm.from("comentarios").insert({ tarefa_id: t.id, autor_tipo: "escola", autor_nome: quem || "Escola", texto: `📝 ${tipo} reenviada para revisão (envio nº ${envios}).` });
  } else {
    await adm.from("tarefas").insert({ escola_id: escolaId, titulo: `${tipo} enviada – revisar e liberar documentos`, descricao: texto, status: "a_fazer",
      origem: "escola", visivel_escola: false, responsaveis: resp, criado_por: "Portal (ATA)", auto_chave: chave });
  }
}
const idade = (nasc: string, ref: string) => { const n = new Date(nasc), r = new Date(ref); let i = r.getFullYear() - n.getFullYear(); if (r.getMonth() < n.getMonth() || (r.getMonth() === n.getMonth() && r.getDate() < n.getDate())) i--; return i; };
const TIPOS: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic" };
const seguro = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]/g, "_").slice(-100);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Método inválido." }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const pub = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const adm = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const contexto = async (chave: string, tipo = "bienal", id: string | null = null) => {
    const vac = tipo === "vacancia";
    if (vac && !/^[0-9a-f-]{36}$/i.test(String(id || ""))) return { erro: "VACANCIA_NAO_ENCONTRADA" };
    const { data, error } = await pub.rpc("portal_ata_contexto", { p_chave: String(chave || ""), p_tipo: vac ? "vacancia" : "bienal", p_id: vac ? id : null });
    if (error) return { erro: String(error.message || "").includes("MUITAS_TENTATIVAS") ? "MUITAS_TENTATIVAS" : "CHAVE_INVALIDA" };
    return data?.ok ? data : { erro: data?.erro || "CHAVE_INVALIDA" };
  };
  try {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const b = await req.json();
      const ctx: any = await contexto(b.chave, b.tipo, b.id); if (ctx.erro) return json({ erro: ctx.erro }, 403);
      if (b.acao === "cep") { const c = await buscarCep(b.cep); return json(c); }
      if (b.acao === "cpf") {
        const cpf = dig(b.cpf); if (!cpfValido(cpf)) return json({ situacao: "invalido", descricao: "CPF inválido (os dígitos não conferem). Confira o número." });
        return json(await resumoCpf(await consultarReceita(adm, cpf, b.nascimento, ctx.escola_id), b.nome));
      }
      if (b.acao === "rascunho") {
        if (!["pendente", "enviada", "ajuste"].includes(ctx.status)) return json({ erro: "ATA_FECHADA" }, 409);
        const txtd = JSON.stringify(b.dados || {}); if (txtd.length > 300000) return json({ erro: "RASCUNHO_GRANDE" }, 413);
        const agora = new Date().toISOString(), camp = ctx.campanha || {};
        if (ctx.tipo === "vacancia" && !ctx.id) return json({ erro: "VACANCIA_NAO_ENCONTRADA" }, 404);
        const { error } = ctx.id
          ? await adm.from("ata_eleicoes").update({ rascunho: b.dados || {}, rascunho_em: agora }).eq("id", ctx.id)
          : await adm.from("ata_eleicoes").insert({ escola_id: ctx.escola_id, tipo: "bienal", ciclo: camp.ciclo, status: "pendente", cartorio: ctx.cartorio || null, rascunho: b.dados || {}, rascunho_em: agora });
        if (error) return json({ erro: "FALHA_GRAVAR" }, 500);
        return json({ ok: true, em: agora });
      }
      return json({ erro: "Pedido inválido." }, 400);
    }

    // ---------- envio da ATA (FormData: chave, dados (JSON), arquivos rne_<CARGO>) ----------
    const fd = await req.formData();
    if (fd.get("acao") !== "enviar") return json({ erro: "Pedido inválido." }, 400);
    const ctx: any = await contexto(String(fd.get("chave") || ""), String(fd.get("tipo") || "bienal"), String(fd.get("id") || "") || null); if (ctx.erro) return json({ erro: ctx.erro }, 403);
    const camp = ctx.campanha || {}, VAC = ctx.tipo === "vacancia";
    if (!["pendente", "enviada", "ajuste"].includes(ctx.status)) return json({ erro: "ATA_FECHADA" }, 409);
    if (!VAC && camp.aberto === false && ctx.status !== "ajuste") return json({ erro: "CAMPANHA_ENCERRADA" }, 409);
    if ((ctx.envios || 0) >= 30) return json({ erro: "LIMITE_ENVIOS" }, 429);
    let d: any; try { d = JSON.parse(String(fd.get("dados") || "{}")); } catch { return json({ erro: "Pedido inválido." }, 400); }
    const cart = ctx.cartorio || "";
    // vacância: o Conselho Fiscal segue o Estatuto (1 presidente + 4 ou 5 conselheiros), escolhido no formulário
    const CARGOS = VAC && d.conselho === "cons5" ? CARGOS_8 : VAC && d.conselho === "pcf" ? CARGOS_NORMAL : cart === "8º" ? CARGOS_8 : CARGOS_NORMAL;
    const erros: Record<string, string> = {};
    const err = (k: string, m: string) => { erros[k] ||= m; };
    const txt = (v: unknown, n = 200) => String(v ?? "").trim().slice(0, n);
    if (VAC && !["pcf", "cons5"].includes(d.conselho)) err("conselho", "Informe como é o Conselho Fiscal no Estatuto.");

    // dados gerais
    if (txt(d.nome_estatuto).length < 8) err("nome_estatuto", "Informe o nome da escola exatamente como está no Estatuto.");
    if (!txt(d.dre)) err("dre", "Informe a DRE.");
    for (const k of ["data_assembleia", "data_edital"]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d[k] || "")) err(k, "Informe a data.");
    for (const k of ["hora1", "hora2"]) if (!/^\d{2}:\d{2}$/.test(d[k] || "")) err(k, "Informe o horário.");
    if (d.data_edital && d.data_assembleia && d.data_edital >= d.data_assembleia) err("data_edital", "O edital tem que ser antes da assembleia.");
    if (!VAC && d.data_assembleia && camp.posse && d.data_assembleia >= camp.posse) err("data_assembleia", "A assembleia tem que ser antes da posse.");
    if (VAC && !["primeira", "segunda"].includes(d.chamada)) err("chamada", "Informe em qual chamada a assembleia aconteceu.");
    if (d.hora1 && d.hora2 && d.hora2 <= d.hora1) err("hora2", "A 2ª chamada tem que ser depois da 1ª.");
    const ea = d.endereco || {};
    for (const k of ["cep", "logradouro", "numero", "bairro", "cidade", "uf"]) if (!txt(ea[k])) err("endereco." + k, "Campo obrigatório.");
    const checagens: any = { cpf: {}, cep: {}, conferido_em: new Date().toISOString(), receita: serproLigado() };
    if (txt(ea.cep)) { const r = await conferirEndereco(ea); checagens.cep.APM = r; if (!r.ok) err("endereco.cep", r.erro!); }
    if (txt(d.SANT_NOME).length < 5) err("SANT_NOME", "Informe o nome completo.");

    // pessoas: membros eleitos + presidente que conduz (PANT). Na vacância, só os eleitos para os cargos vagos.
    let pessoas = [...CARGOS, "PANT"];
    if (VAC) {
      const saidas: any[] = Array.isArray(d.saidas) ? d.saidas : [], vagos = new Set<string>();
      if (!saidas.length) err("saidas", "Informe pelo menos um cargo que ficou vago.");
      saidas.forEach((x, i) => {
        if (!CARGOS.includes(x?.cargo)) err(`saidas.${i}.cargo`, "Cargo."); else if (vagos.has(x.cargo)) err(`saidas.${i}.cargo`, "Cargo repetido."); else vagos.add(x.cargo);
        if (txt(x?.nome).split(" ").filter(Boolean).length < 2) err(`saidas.${i}.nome`, "Nome completo de quem saiu.");
        if (!["vacancia", "destituicao"].includes(x?.tipo)) err(`saidas.${i}.tipo`, "Informe.");
        const livre = x?.tipo === "destituicao" || x?.motivo === "outro";
        if (livre ? txt(x?.motivo_txt).length < 5 : !["renuncia", "mudanca_unidade", "mudanca_cargo", "saida_associacao", "falecimento"].includes(x?.motivo)) err(`saidas.${i}.motivo`, "Informe o motivo.");
      });
      for (const c of CARGOS) if (!vagos.has(c) && txt(d.composicao?.[c]).split(" ").filter(Boolean).length < 2) err(`composicao.${c}`, "Nome de quem continua no cargo.");
      pessoas = [...CARGOS.filter(c => vagos.has(c)), "PANT"];
    }
    const cpfs = new Map<string, string>();
    const anexosNovos: { cargo: string; file: File }[] = [];
    const ref = (VAC ? d.data_assembleia : camp.posse) || new Date().toISOString().slice(0, 10);
    const pasta = VAC ? `vacancia/${ctx.id}` : camp.ciclo;
    for (const c of pessoas) {
      const p = d.membros?.[c] || {};
      const k = (f: string) => `${c}.${f}`;
      const cpf = dig(p.cpf);
      if (!cpfValido(cpf)) err(k("cpf"), "CPF inválido.");
      else if (c !== "PANT") { if (cpfs.has(cpf)) err(k("cpf"), `CPF repetido (já usado em ${cpfs.get(cpf)}).`); cpfs.set(cpf, c); }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.nascimento || "")) err(k("nascimento"), "Data de nascimento.");
      else if (idade(p.nascimento, ref) < 18) err(k("nascimento"), "Precisa ser maior de idade.");
      if (!["F", "M"].includes(p.sexo)) err(k("sexo"), "Informe.");
      if (p.doc_tipo === "rg") { if (dig(p.rg).length < 5) err(k("rg"), "RG."); if (txt(p.orgao_rg).length < 2) err(k("orgao_rg"), "Órgão."); }
      else if (p.doc_tipo !== "cin") err(k("doc_tipo"), "Informe o tipo de documento.");
      if (!ESTADOS.includes(p.estado_civil)) err(k("estado_civil"), "Estado civil.");
      else if (p.estado_civil === "uniao_estavel" && ["5º", "7º"].includes(cart)) err(k("estado_civil"), `O ${cart} Cartório não aceita união estável: informe solteiro(a), divorciado(a) ou viúvo(a).`);
      if (txt(p.profissao).length < 3) err(k("profissao"), "Profissão.");
      if (!txt(p.mae) && !txt(p.pai)) err(k("mae"), "Informe a filiação.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(txt(p.email))) err(k("email"), "E-mail inválido.");
      if (c !== "PANT" && !["funcionario", "mae", "pai", "responsavel", "comunidade"].includes(p.vinculo)) err(k("vinculo"), "Vínculo com a escola.");
      for (const f of ["cep", "logradouro", "numero", "bairro", "cidade", "uf"]) if (!txt(p[f])) err(k(f), "Campo obrigatório.");
      if (txt(p.cep)) { const r = await conferirEndereco(p); checagens.cep[c] = r; if (!r.ok) err(k("cep"), r.erro!); }
      if (p.estrangeiro) {
        if (txt(p.nacionalidade).length < 4) err(k("nacionalidade"), "Informe a nacionalidade.");
        const f = fd.get("rne_" + c);
        const jaTem = (ctx.anexos || []).some((a: any) => a.cargo === c);
        if (f instanceof File && f.size) {
          const ext = (f.name.split(".").pop() || "").toLowerCase();
          if (!TIPOS[ext]) err(k("rne"), "Envie o RNE em PDF ou foto.");
          else if (f.size > 15 * 1048576) err(k("rne"), "Arquivo muito grande (máx. 15 MB).");
          else anexosNovos.push({ cargo: c, file: f });
        } else if (!jaTem) err(k("rne"), "Membro estrangeiro: anexe a cópia autenticada do RNE (art. 117 da Lei 13.445/2017).");
      }
      // CPF na Receita (reaproveita a consulta feita durante o preenchimento)
      if (cpfValido(cpf) && /^\d{4}-\d{2}-\d{2}$/.test(p.nascimento || "")) {
        const r: any = await consultarReceita(adm, cpf, p.nascimento, ctx.escola_id);
        checagens.cpf[c] = await resumoCpf(r);
        if (r.situacao === "irregular" || r.situacao === "invalido") err(k("cpf"), r.descricao);
        else if (r.situacao === "divergente") err(k("nascimento"), r.descricao);
        else if (r.situacao === "regular" && r.nome) p.nome = r.nome;   // grava sempre o nome da Receita
        else if (r.situacao === "indisponivel") err(k("cpf"), r.descricao);
      }
      if (txt(p.nome).split(" ").filter(Boolean).length < 2) err(k("nome"), "O nome vem da Receita Federal: informe o CPF e a data de nascimento.");
    }
    if (Object.keys(erros).length) return json({ erro: "DADOS_INVALIDOS", erros, checagens }, 422);

    // grava (anexos do RNE primeiro)
    const ts = Date.now(), anexos = [...(ctx.anexos || [])];
    for (const a of anexosNovos) {
      const ext = (a.file.name.split(".").pop() || "").toLowerCase();
      const path = `${ctx.escola_id}/atas/${pasta}/rne_${a.cargo}_${ts}_${seguro(a.file.name)}`;
      const up = await adm.storage.from("arquivos").upload(path, new Uint8Array(await a.file.arrayBuffer()), { contentType: TIPOS[ext], upsert: false });
      if (up.error) return json({ erro: "FALHA_ENVIO" }, 500);
      for (let i = anexos.length - 1; i >= 0; i--) if (anexos[i].cargo === a.cargo) anexos.splice(i, 1);
      anexos.push({ cargo: a.cargo, nome: `RNE ${a.cargo} - ${a.file.name}`.slice(0, 150), path });
      await adm.from("escola_arquivos").insert({ escola_id: ctx.escola_id, categoria: "ATA", ano: VAC ? new Date().getFullYear() : (+String(camp.ciclo).slice(0, 4) || null), descricao: `RNE (${a.cargo}) – ${VAC ? "ATA de Vacância" : "ATA Bienal " + camp.ciclo}`,
        nome: a.file.name.slice(0, 150), path, tipo: TIPOS[ext], tamanho: a.file.size, enviado_por: "Escola (portal)" });
    }
    const row = { escola_id: ctx.escola_id, tipo: VAC ? "vacancia" : "bienal", ciclo: VAC ? ctx.ciclo : camp.ciclo, status: "enviada", cartorio: cart || null, dados: d, checagens, anexos,
      enviada_em: new Date().toISOString(), enviada_por: txt(d.enviado_por, 120) || "escola", envios: (ctx.envios || 0) + 1, rascunho: null, rascunho_em: null };
    const { data: salvo, error: e3 } = VAC ? await adm.from("ata_eleicoes").update(row).eq("id", ctx.id).select("id").single()
      : await adm.from("ata_eleicoes").upsert(row, { onConflict: "escola_id,tipo,ciclo" }).select("id").single();
    if (e3) return json({ erro: "FALHA_GRAVAR" }, 500);
    await pendenciaAta(adm, ctx.escola_id, salvo?.id, VAC, row.envios, txt(d.nome_estatuto, 200), row.enviada_por).catch(() => {});
    return json({ ok: true, checagens });
  } catch (e) {
    return json({ erro: "ERRO", detalhe: String((e as Error)?.message || e).slice(0, 120) }, 500);
  }
});
