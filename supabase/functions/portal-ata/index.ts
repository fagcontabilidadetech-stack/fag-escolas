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

/* ---------- CPF na Receita (Serpro – Consulta CPF) ---------- */
let tokenSerpro: { v: string; ate: number } | null = null;
const serproLigado = () => !!(Deno.env.get("SERPRO_KEY") && Deno.env.get("SERPRO_SECRET"));
async function consultarReceita(cpf: string) {
  if (!serproLigado()) return { situacao: "nao_verificado", descricao: "Consulta à Receita ainda não configurada" };
  try {
    if (!tokenSerpro || tokenSerpro.ate < Date.now()) {
      const t = await fetch("https://gateway.apiserpro.serpro.gov.br/token", { method: "POST", signal: AbortSignal.timeout(8000),
        headers: { Authorization: "Basic " + btoa(`${Deno.env.get("SERPRO_KEY")}:${Deno.env.get("SERPRO_SECRET")}`), "Content-Type": "application/x-www-form-urlencoded" },
        body: "grant_type=client_credentials" });
      if (!t.ok) throw new Error("token " + t.status);
      const j = await t.json(); tokenSerpro = { v: j.access_token, ate: Date.now() + Math.max(60, (j.expires_in || 3000) - 60) * 1000 };
    }
    const base = Deno.env.get("SERPRO_CPF_URL") || "https://gateway.apiserpro.serpro.gov.br/consulta-cpf-df/v1/cpf/";
    const r = await fetch(base + cpf, { headers: { Authorization: "Bearer " + tokenSerpro.v, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (r.status === 404) return { situacao: "irregular", descricao: "CPF não encontrado na Receita" };
    if (!r.ok) throw new Error("consulta " + r.status);
    const j = await r.json();
    const cod = String(j?.situacao?.codigo ?? ""), desc = String(j?.situacao?.descricao ?? "");
    return { situacao: cod === "0" ? "regular" : "irregular", descricao: desc || (cod === "0" ? "Regular" : "Irregular"), nomeReceita: j?.nome || "", nascReceita: dig(j?.nascimento) };
  } catch (e) {
    return { situacao: "indisponivel", descricao: "Consulta à Receita fora do ar: " + String((e as Error).message || e).slice(0, 60) };
  }
}
// devolve para a tela só o necessário (nunca o nome que está na Receita)
function resumoCpf(r: any, nome: string, nasc: string) {
  const out: any = { situacao: r.situacao, descricao: r.descricao };
  if (r.nomeReceita) out.nomeConfere = norm(r.nomeReceita) === norm(nome);
  if (r.nascReceita && nasc) { const [a, m, d] = String(nasc).split("-"); out.nascConfere = r.nascReceita === `${d}${m}${a}`; }
  return out;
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
  const contexto = async (chave: string) => {
    const { data, error } = await pub.rpc("portal_ata_contexto", { p_chave: String(chave || "") });
    if (error) return { erro: String(error.message || "").includes("MUITAS_TENTATIVAS") ? "MUITAS_TENTATIVAS" : "CHAVE_INVALIDA" };
    return data?.ok ? data : { erro: data?.erro || "CHAVE_INVALIDA" };
  };
  try {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const b = await req.json();
      const ctx: any = await contexto(b.chave); if (ctx.erro) return json({ erro: ctx.erro }, 403);
      if (b.acao === "cep") { const c = await buscarCep(b.cep); return json(c); }
      if (b.acao === "cpf") {
        const cpf = dig(b.cpf); if (!cpfValido(cpf)) return json({ situacao: "invalido", descricao: "CPF inválido (dígitos não conferem)" });
        if (serproLigado()) {
          const { count } = await adm.from("ata_cpf_log").select("*", { count: "exact", head: true }).eq("escola_id", ctx.escola_id).gte("quando", new Date(Date.now() - 86400000).toISOString());
          if ((count || 0) >= 150) return json({ situacao: "indisponivel", descricao: "Limite diário de consultas atingido. Tente amanhã ou fale com a FAG." });
          await adm.from("ata_cpf_log").insert({ escola_id: ctx.escola_id });
        }
        return json(resumoCpf(await consultarReceita(cpf), b.nome, b.nascimento));
      }
      return json({ erro: "Pedido inválido." }, 400);
    }

    // ---------- envio da ATA (FormData: chave, dados (JSON), arquivos rne_<CARGO>) ----------
    const fd = await req.formData();
    if (fd.get("acao") !== "enviar") return json({ erro: "Pedido inválido." }, 400);
    const ctx: any = await contexto(String(fd.get("chave") || "")); if (ctx.erro) return json({ erro: ctx.erro }, 403);
    const camp = ctx.campanha || {};
    if (!["pendente", "enviada", "ajuste"].includes(ctx.status)) return json({ erro: "ATA_FECHADA" }, 409);
    if (camp.aberto === false && ctx.status !== "ajuste") return json({ erro: "CAMPANHA_ENCERRADA" }, 409);
    if ((ctx.envios || 0) >= 30) return json({ erro: "LIMITE_ENVIOS" }, 429);
    let d: any; try { d = JSON.parse(String(fd.get("dados") || "{}")); } catch { return json({ erro: "Pedido inválido." }, 400); }
    const cart = ctx.cartorio || "";
    const CARGOS = cart === "8º" ? CARGOS_8 : CARGOS_NORMAL;
    const erros: Record<string, string> = {};
    const err = (k: string, m: string) => { erros[k] ||= m; };
    const txt = (v: unknown, n = 200) => String(v ?? "").trim().slice(0, n);

    // dados gerais
    if (txt(d.nome_estatuto).length < 8) err("nome_estatuto", "Informe o nome da escola exatamente como está no Estatuto.");
    if (!txt(d.dre)) err("dre", "Informe a DRE.");
    for (const k of ["data_assembleia", "data_edital"]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d[k] || "")) err(k, "Informe a data.");
    for (const k of ["hora1", "hora2"]) if (!/^\d{2}:\d{2}$/.test(d[k] || "")) err(k, "Informe o horário.");
    if (d.data_edital && d.data_assembleia && d.data_edital >= d.data_assembleia) err("data_edital", "O edital tem que ser antes da assembleia.");
    if (d.data_assembleia && camp.posse && d.data_assembleia >= camp.posse) err("data_assembleia", "A assembleia tem que ser antes da posse.");
    if (d.hora1 && d.hora2 && d.hora2 <= d.hora1) err("hora2", "A 2ª chamada tem que ser depois da 1ª.");
    const ea = d.endereco || {};
    for (const k of ["cep", "logradouro", "numero", "bairro", "cidade", "uf"]) if (!txt(ea[k])) err("endereco." + k, "Campo obrigatório.");
    const checagens: any = { cpf: {}, cep: {}, conferido_em: new Date().toISOString(), receita: serproLigado() };
    if (txt(ea.cep)) { const r = await conferirEndereco(ea); checagens.cep.APM = r; if (!r.ok) err("endereco.cep", r.erro!); }
    if (txt(d.SANT_NOME).length < 5) err("SANT_NOME", "Informe o nome completo.");

    // pessoas: membros eleitos + presidente que sai (PANT)
    const pessoas = [...CARGOS, "PANT"];
    const cpfs = new Map<string, string>();
    const anexosNovos: { cargo: string; file: File }[] = [];
    const ref = camp.posse || new Date().toISOString().slice(0, 10);
    for (const c of pessoas) {
      const p = d.membros?.[c] || {};
      const k = (f: string) => `${c}.${f}`;
      if (txt(p.nome).split(" ").filter(Boolean).length < 2) err(k("nome"), "Nome completo.");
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
      // CPF na Receita (só quando os dígitos conferem)
      if (cpfValido(cpf)) {
        const r: any = await consultarReceita(cpf);
        checagens.cpf[c] = resumoCpf(r, p.nome, p.nascimento);
        if (serproLigado()) await adm.from("ata_cpf_log").insert({ escola_id: ctx.escola_id });
        if (r.situacao === "irregular") err(k("cpf"), `CPF ${r.descricao || "irregular"} na Receita Federal. Regularize antes de enviar.`);
        else if (checagens.cpf[c].nascConfere === false) err(k("nascimento"), "A data de nascimento não confere com a Receita Federal.");
      }
    }
    if (Object.keys(erros).length) return json({ erro: "DADOS_INVALIDOS", erros, checagens }, 422);

    // grava (anexos do RNE primeiro)
    const ts = Date.now(), anexos = [...(ctx.anexos || [])];
    for (const a of anexosNovos) {
      const ext = (a.file.name.split(".").pop() || "").toLowerCase();
      const path = `${ctx.escola_id}/atas/${camp.ciclo}/rne_${a.cargo}_${ts}_${seguro(a.file.name)}`;
      const up = await adm.storage.from("arquivos").upload(path, new Uint8Array(await a.file.arrayBuffer()), { contentType: TIPOS[ext], upsert: false });
      if (up.error) return json({ erro: "FALHA_ENVIO" }, 500);
      for (let i = anexos.length - 1; i >= 0; i--) if (anexos[i].cargo === a.cargo) anexos.splice(i, 1);
      anexos.push({ cargo: a.cargo, nome: `RNE ${a.cargo} - ${a.file.name}`.slice(0, 150), path });
      await adm.from("escola_arquivos").insert({ escola_id: ctx.escola_id, categoria: "ATA", ano: +String(camp.ciclo).slice(0, 4) || null, descricao: `RNE (${a.cargo}) – ATA Bienal ${camp.ciclo}`,
        nome: a.file.name.slice(0, 150), path, tipo: TIPOS[ext], tamanho: a.file.size, enviado_por: "Escola (portal)" });
    }
    const row = { escola_id: ctx.escola_id, tipo: "bienal", ciclo: camp.ciclo, status: "enviada", cartorio: cart || null, dados: d, checagens, anexos,
      enviada_em: new Date().toISOString(), enviada_por: txt(d.enviado_por, 120) || "escola", envios: (ctx.envios || 0) + 1 };
    const { error: e3 } = await adm.from("ata_eleicoes").upsert(row, { onConflict: "escola_id,tipo,ciclo" });
    if (e3) return json({ erro: "FALHA_GRAVAR" }, 500);
    return json({ ok: true, checagens });
  } catch (e) {
    return json({ erro: "ERRO", detalhe: String((e as Error)?.message || e).slice(0, 120) }, 500);
  }
});
