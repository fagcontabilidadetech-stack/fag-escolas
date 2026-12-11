// ===================== ATA Bienal (e depois Vacância): regras e montagem dos dados dos documentos =====================
// Usado pelo Portal (formulário e conferência) e pelo CRM (revisão e geração dos documentos).
// O servidor (função "portal-ata") repete as mesmas conferências antes de gravar.

export const ROTULO = {
  PRES: "Presidente", VICE: "Vice-Presidente", SECRET: "Secretário(a)", TESOUR: "Tesoureiro(a)",
  VOGAL1: "1º Vogal", VOGAL2: "2º Vogal", VOGAL3: "3º Vogal", VOGAL4: "4º Vogal", VOGAL5: "5º Vogal",
  PCF: "Presidente do Conselho Fiscal", CONS1: "1º Conselheiro", CONS2: "2º Conselheiro", CONS3: "3º Conselheiro", CONS4: "4º Conselheiro", CONS5: "5º Conselheiro",
  PANT: "Presidente atual (que conduz a assembleia)",
};
const DIRETORIA = ["PRES", "VICE", "SECRET", "TESOUR", "VOGAL1", "VOGAL2", "VOGAL3", "VOGAL4", "VOGAL5"];
// 8º Cartório: sem presidente do Conselho Fiscal, são 5 conselheiros (vagas)
export const conselho = cart => cart === "8º" ? ["CONS1", "CONS2", "CONS3", "CONS4", "CONS5"] : ["PCF", "CONS1", "CONS2", "CONS3", "CONS4"];
export const cargos = cart => [...DIRETORIA, ...conselho(cart)];
export const GRUPOS = cart => [["Diretoria Executiva eleita", DIRETORIA], ["Conselho Fiscal eleito", conselho(cart)]];

export const DRES = ["Butantã", "Campo Limpo", "Capela do Socorro", "Freguesia/Brasilândia", "Guaianases", "Ipiranga", "Itaquera", "Jaçanã/Tremembé",
  "Penha", "Pirituba/Jaraguá", "Santo Amaro", "São Mateus", "São Miguel"];
const DRE_SIGLA = { BT: "Butantã", BUT: "Butantã", CL: "Campo Limpo", CS: "Capela do Socorro", FB: "Freguesia/Brasilândia", FO: "Freguesia/Brasilândia", G: "Guaianases", GUA: "Guaianases",
  IP: "Ipiranga", IQ: "Itaquera", ITA: "Itaquera", JT: "Jaçanã/Tremembé", PE: "Penha", PEN: "Penha", PJ: "Pirituba/Jaraguá", SA: "Santo Amaro", SM: "São Mateus", MP: "São Miguel", SMI: "São Miguel" };
const semAc = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
export function dreDoCrm(v){ if (!v) return ""; const s = semAc(v); return DRE_SIGLA[s] || DRES.find(d => semAc(d) === s || semAc(d).startsWith(s)) || ""; }

export const ESTADOS = [["solteiro", "Solteiro(a)"], ["casado", "Casado(a)"], ["divorciado", "Divorciado(a)"], ["viuvo", "Viúvo(a)"], ["separado", "Separado(a) judicialmente"], ["uniao_estavel", "União estável"]];
export const VINCULOS = [["funcionario", "Funcionário(a) da escola"], ["mae", "Mãe de aluno"], ["pai", "Pai de aluno"], ["responsavel", "Responsável por aluno"], ["comunidade", "Outro (não aparece na ata)"]];
export const semUniaoEstavel = cart => ["5º", "7º"].includes(cart);

/* ---------- conferências (as mesmas do servidor, menos CEP e Receita) ---------- */
const dig = s => String(s ?? "").replace(/\D/g, "");
export function cpfValido(c){
  c = dig(c); if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}
const idade = (nasc, ref) => { const n = new Date(nasc + "T12:00"), r = new Date(ref + "T12:00"); let i = r.getFullYear() - n.getFullYear();
  if (r.getMonth() < n.getMonth() || (r.getMonth() === n.getMonth() && r.getDate() < n.getDate())) i--; return i; };
const t = v => String(v ?? "").trim();

export function conferirPessoa(c, p = {}, { cart, posse, anexos = [], novosRne = {} } = {}){
  const e = {}, er = (f, m) => { e[f] ||= m; };
  if (t(p.nome).split(/\s+/).filter(Boolean).length < 2) er("nome", "O nome vem da Receita Federal: informe o CPF e a data de nascimento.");
  if (!cpfValido(p.cpf)) er("cpf", "CPF inválido.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.nascimento || "")) er("nascimento", "Data de nascimento.");
  else if (idade(p.nascimento, posse || new Date().toISOString().slice(0, 10)) < 18) er("nascimento", "Precisa ser maior de idade.");
  if (!["F", "M"].includes(p.sexo)) er("sexo", "Informe.");
  if (p.doc_tipo === "rg"){ if (dig(p.rg).length < 5) er("rg", "Número do RG."); if (t(p.orgao_rg).length < 2) er("orgao_rg", "Órgão."); }
  else if (p.doc_tipo !== "cin") er("doc_tipo", "Tipo de documento.");
  if (!ESTADOS.some(([k]) => k === p.estado_civil)) er("estado_civil", "Estado civil.");
  else if (p.estado_civil === "uniao_estavel" && semUniaoEstavel(cart)) er("estado_civil", `O ${cart} Cartório não aceita união estável.`);
  if (t(p.profissao).length < 3) er("profissao", "Profissão.");
  if (!t(p.mae) && !t(p.pai)) er("mae", "Informe a filiação.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t(p.email))) er("email", "E-mail inválido.");
  if (c !== "PANT" && !VINCULOS.some(([k]) => k === p.vinculo)) er("vinculo", "Vínculo com a escola.");
  for (const f of ["cep", "logradouro", "numero", "bairro", "cidade", "uf"]) if (!t(p[f])) er(f, "Obrigatório.");
  if (dig(p.cep) && dig(p.cep).length !== 8) er("cep", "CEP inválido.");
  if (p.estrangeiro){
    if (t(p.nacionalidade).length < 4) er("nacionalidade", "Nacionalidade.");
    if (!novosRne[c] && !anexos.some(a => a.cargo === c)) er("rne", "Anexe a cópia autenticada do RNE.");
  }
  return e;
}
export function conferirAta(d = {}, ctx = {}){
  const e = {}, er = (f, m) => { e[f] ||= m; };
  if (t(d.nome_estatuto).length < 8) er("nome_estatuto", "Nome da escola exatamente como no Estatuto.");
  if (!t(d.dre)) er("dre", "Informe a DRE.");
  for (const k of ["data_edital", "data_assembleia"]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d[k] || "")) er(k, "Informe a data.");
  for (const k of ["hora1", "hora2"]) if (!/^\d{2}:\d{2}$/.test(d[k] || "")) er(k, "Informe o horário.");
  if (d.data_edital && d.data_assembleia && d.data_edital >= d.data_assembleia) er("data_edital", "O edital tem que ser antes da assembleia.");
  if (d.data_assembleia && ctx.posse && d.data_assembleia >= ctx.posse) er("data_assembleia", "A assembleia tem que ser antes da posse.");
  if (d.hora1 && d.hora2 && d.hora2 <= d.hora1) er("hora2", "A 2ª chamada é depois da 1ª.");
  const ea = d.endereco || {};
  for (const f of ["cep", "logradouro", "numero", "bairro", "cidade", "uf"]) if (!t(ea[f])) er("endereco." + f, "Obrigatório.");
  if (t(d.SANT_NOME).split(/\s+/).filter(Boolean).length < 2) er("SANT_NOME", "Nome completo.");
  const vistos = {};
  for (const c of [...cargos(ctx.cart), "PANT"]){
    const pe = conferirPessoa(c, d.membros?.[c], ctx);
    for (const [f, m] of Object.entries(pe)) er(`${c}.${f}`, m);
    const cpf = dig(d.membros?.[c]?.cpf);
    if (c !== "PANT" && cpfValido(cpf)){ if (vistos[cpf]) er(`${c}.cpf`, `CPF repetido (já está em ${ROTULO[vistos[cpf]]}).`); vistos[cpf] = c; }
  }
  return e;
}

/* ---------- textos para os documentos ---------- */
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const dataExt = iso => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]} de ${MESES[+m[2] - 1]} de ${m[1]}` : ""; };
export const dataNum = iso => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const hora = h => /^\d{2}:\d{2}$/.test(h || "") ? h.replace(":", "h") : "";
const up = s => t(s).toLocaleUpperCase("pt-BR").replace(/\s+/g, " ");
const fmtCpf = c => { c = dig(c); return c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c; };
const fmtCep = c => { c = dig(c); return c.length === 8 ? `${c.slice(0, 5)}-${c.slice(5)}` : c; };
const GEN = { solteiro: ["SOLTEIRA, MAIOR", "SOLTEIRO, MAIOR"], casado: ["CASADA", "CASADO"], divorciado: ["DIVORCIADA", "DIVORCIADO"], viuvo: ["VIÚVA", "VIÚVO"],
  separado: ["SEPARADA JUDICIALMENTE", "SEPARADO JUDICIALMENTE"], uniao_estavel: ["UNIÃO ESTÁVEL", "UNIÃO ESTÁVEL"] };
const VINC = { funcionario: ["FUNCIONÁRIA", "FUNCIONÁRIO"], mae: ["MÃE", "MÃE"], pai: ["PAI", "PAI"], responsavel: ["RESPONSÁVEL", "RESPONSÁVEL"] };
export const enderecoTxt = a => `${up(a?.logradouro)}, ${t(a?.numero)}${t(a?.complemento) ? " - " + up(a.complemento) : ""}`;

function pessoa(px, p = {}){
  const g = p.sexo === "F" ? 0 : 1;
  return {
    [px + "_NOME"]: up(p.nome),
    [px + "_RG"]: p.doc_tipo === "cin" ? `RG-CPF: ${fmtCpf(p.cpf)} IIRGD/SP` : `RG ${t(p.rg)} ${up(p.orgao_rg || "SSP/SP")}`,
    [px + "_CPF"]: fmtCpf(p.cpf),
    [px + "_NACIONALIDADE"]: p.estrangeiro ? up(p.nacionalidade) : (g ? "BRASILEIRO" : "BRASILEIRA"),
    [px + "_ESTADO_CIVIL"]: (GEN[p.estado_civil] || ["", ""])[g],
    [px + "_PROFISSAO"]: up(p.profissao),
    [px + "_ENDERECO"]: enderecoTxt(p), [px + "_BAIRRO"]: up(p.bairro), [px + "_CEP"]: fmtCep(p.cep), [px + "_CIDADE"]: up(p.cidade), [px + "_UF"]: up(p.uf),
    [px + "_FILIACAO"]: [p.pai, p.mae].map(up).filter(Boolean).join(" E "),
    [px + "_EMAIL"]: t(p.email).toLowerCase(),
    [px + "_VINCULO"]: VINC[p.vinculo] ? ` (${VINC[p.vinculo][g]})` : "",
  };
}
// todos os marcadores {{...}} dos modelos da ATA Bienal
export function dadosAta(d, { escola = {}, campanha = {}, cartorio = "" } = {}){
  const ea = d.endereco || {};
  const out = {
    NOME_ESCOLA: up(d.nome_estatuto), DRE: up(d.dre), CNPJ: escola.cnpj || "",
    ENDERECO_APM: `${enderecoTxt(ea)} – ${up(ea.bairro)} - CEP ${fmtCep(ea.cep)}`,
    DATA_ASSEMBLEIA: dataExt(d.data_assembleia), DATA_EDITAL: dataExt(d.data_edital), HORA_1A_CHAMADA: hora(d.hora1), HORA_2A_CHAMADA: hora(d.hora2),
    SANT_NOME: up(d.SANT_NOME), GESTAO: campanha.gestao || "",
    INICIO_MANDATO: dataExt(campanha.inicio), FIM_MANDATO: dataExt(campanha.fim), INICIO_MANDATO_NUM: dataNum(campanha.inicio), FIM_MANDATO_NUM: dataNum(campanha.fim),
    DATA_POSSE: dataExt(campanha.posse), DATA_POSSE_NUM: dataNum(campanha.posse), CARTORIO: cartorio || "",
  };
  for (const c of [...cargos(cartorio), "PANT"]) Object.assign(out, pessoa(c, d.membros?.[c]));
  // 1º Cartório: o presidente novo também assina a ATA quando mudou o presidente
  out.NOVO_PRES_ASSINA = cartorio === "1º" && dig(d.membros?.PANT?.cpf) !== dig(d.membros?.PRES?.cpf);
  return out;
}

/* ---------- orientações para a escola depois da aprovação (por cartório) ---------- */
export function orientacoes(cart, d = {}, campanha = {}){
  const o = ["Imprima os documentos, colha as assinaturas (a mesma assinatura do documento de identidade, em todas as vias) e leve ao cartório."];
  const posse = dataNum(campanha.posse) || "01/05";
  if (["8º", "9º"].includes(cart)) o.push(`O ${cart} Cartório só aceita o reconhecimento de firma do presidente no Termo de Posse a partir de ${posse} (não pode ser antes da data do termo de posse).`);
  if (cart === "8º") o.push("O 8º Cartório confere as assinaturas da Lista de Presença e do Termo de Posse: cada membro deve assinar exatamente igual nos dois.");
  if (cart === "1º" && dig(d.membros?.PANT?.cpf) && dig(d.membros?.PANT?.cpf) !== dig(d.membros?.PRES?.cpf)) {
    o.push("O 1º Cartório exige a assinatura do novo presidente na ATA, com firma reconhecida.");
    o.push("O 1º Cartório também pede a publicação da nomeação do novo presidente no Diário Oficial.");
  }
  if (Object.values(d.membros || {}).some(p => p?.estrangeiro)) o.push("Membro estrangeiro: leve também a cópia autenticada do RNE (art. 117 da Lei 13.445/2017).");
  return o;
}

export const DOCS = [["1_Edital_de_Convocacao", "Edital de Convocação"], ["2_Lista_de_Presenca", "Lista de Presença"], ["3_Ata_da_Assembleia", "Ata da Assembleia"],
  ["4_Termo_de_Posse", "Termo de Posse"], ["5_Requerimento_Cartorio_Ata", "Requerimento ao Cartório (Ata)"], ["6_Requerimento_Cartorio_Termo_de_Posse", "Requerimento ao Cartório (Termo de Posse)"]];
export const conjuntoModelos = cart => cart === "8º" ? "8Cartorio" : "Normal";

/* ===================== ATA de VACÂNCIA (cargos vagos por renúncia, mudança ou destituição) ===================== */
// nome do cargo como aparece no texto da ata
export const CARGO_ATA = { PRES: "Presidente da Diretoria Executiva", VICE: "Vice-Presidente", SECRET: "Secretário", TESOUR: "Tesoureiro",
  VOGAL1: "1º Vogal", VOGAL2: "2º Vogal", VOGAL3: "3º Vogal", VOGAL4: "4º Vogal", VOGAL5: "5º Vogal",
  PCF: "Presidente do Conselho Fiscal", CONS1: "1º Conselheiro", CONS2: "2º Conselheiro", CONS3: "3º Conselheiro", CONS4: "4º Conselheiro", CONS5: "5º Conselheiro" };
const CARGO_F = { SECRET: "Secretária", TESOUR: "Tesoureira", CONS1: "1º Conselheira", CONS2: "2º Conselheira", CONS3: "3º Conselheira", CONS4: "4º Conselheira", CONS5: "5º Conselheira" };
export const MOTIVOS = [["renuncia", "Renúncia"], ["mudanca_unidade", "Mudança de unidade de exercício"], ["mudanca_cargo", "Mudança de cargo dentro da APM"],
  ["saida_associacao", "Não pertence mais à APM (saída do aluno ou do funcionário)"], ["falecimento", "Falecimento"], ["outro", "Outro motivo"]];
// Conselho Fiscal da vacância: segue o Estatuto da APM — 1 Presidente + 4 Conselheiros ("pcf") ou 5 Conselheiros ("cons5")
export const CONSELHO_OPCOES = [["pcf", "1 Presidente do Conselho + 4 Conselheiros"], ["cons5", "5 Conselheiros (sem presidente do Conselho)"]];
export const conselhoPadrao = cart => cart === "8º" ? "cons5" : "pcf";
export const cargosVac = (cart, cons) => [...DIRETORIA, ...((cons || conselhoPadrao(cart)) === "cons5" ? ["CONS1", "CONS2", "CONS3", "CONS4", "CONS5"] : ["PCF", "CONS1", "CONS2", "CONS3", "CONS4"])];
export const DOCS_VAC = [["1_Edital_de_Convocacao", "Edital de Convocação"], ["2_Lista_de_Presenca", "Lista de Presença"], ["3_Ata_da_Assembleia", "Ata da Assembleia"],
  ["4_Termo_de_Posse", "Termo de Posse"], ["5_Requerimento_Cartorio_Ata", "Requerimento ao Cartório (Ata)"]];
// gestão em vigor na data da assembleia: as gestões começam em 1º de maio dos anos ímpares (2025/2027, 2027/2029…)
export function gestaoDe(iso){
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return null;
  let s = +m[1]; if (+m[2] < 5) s--; if (s % 2 === 0) s--;
  return { gestao: `${s}/${s + 2}`, inicio: `${s}-05-01`, fim: `${s + 2}-04-30` };
}
const MOTIVO_TXT = { renuncia: "renúncia", mudanca_unidade: "mudança de unidade de exercício", mudanca_cargo: "mudança de cargo", saida_associacao: "não pertencer mais à Associação de Pais e Mestres", falecimento: "falecimento" };
const motivoTxt = s => s.tipo === "destituicao" || s.motivo === "outro" ? t(s.motivo_txt) : (MOTIVO_TXT[s.motivo] || "");
const lista = xs => xs.length <= 1 ? (xs[0] || "") : xs.slice(0, -1).join(", ") + " e " + xs.at(-1);
const ART = "conforme Artigo 21 Inciso VII, combinado com o artigo 26, inciso I";
export function pautaVacancia(saidas = []){
  const des = saidas.filter(s => s.tipo === "destituicao").map(s => CARGO_ATA[s.cargo]), vac = saidas.filter(s => s.tipo !== "destituicao").map(s => CARGO_ATA[s.cargo]);
  const p = [];
  if (des.length) p.push(`à destituição, ${ART} do${des.length > 1 ? "s cargos" : " cargo"} de ${lista(des)}`);
  if (vac.length) p.push(`${des.length ? "da" : "à"} Vacância do${vac.length > 1 ? "s cargos de" : ""} ${lista(vac)}`);
  return p.join(" e ");
}
export function relacaoSaidas(saidas = []){
  const des = saidas.filter(s => s.tipo === "destituicao"), vac = saidas.filter(s => s.tipo !== "destituicao");
  const item = s => `${CARGO_ATA[s.cargo]}: ${up(s.nome)}, por motivo de ${motivoTxt(s)}`;
  const p = [];
  if (des.length) p.push(`${des.length > 1 ? "os cargos cujos ocupantes foram destituídos" : "o cargo cujo ocupante foi destituído"} conforme Estatuto Social ${ART.replace("conforme ", "")} de ${des.map(item).join("; ")}.`);
  if (vac.length) p.push(`${des.length ? "E a vacância" : "a vacância"} d${vac.length > 1 ? "os cargos de" : "o cargo de"} ${vac.map(item).join("; ")}.`);
  return p.join(" ");
}
export function conferirVacancia(d = {}, ctx = {}){
  const e = {}, er = (f, m) => { e[f] ||= m; };
  if (t(d.nome_estatuto).length < 8) er("nome_estatuto", "Nome da escola exatamente como no Estatuto.");
  if (!t(d.dre)) er("dre", "Informe a DRE.");
  for (const k of ["data_edital", "data_assembleia"]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d[k] || "")) er(k, "Informe a data.");
  for (const k of ["hora1", "hora2"]) if (!/^\d{2}:\d{2}$/.test(d[k] || "")) er(k, "Informe o horário.");
  if (d.data_edital && d.data_assembleia && d.data_edital >= d.data_assembleia) er("data_edital", "O edital tem que ser antes da assembleia.");
  if (d.hora1 && d.hora2 && d.hora2 <= d.hora1) er("hora2", "A 2ª chamada é depois da 1ª.");
  if (!["primeira", "segunda"].includes(d.chamada)) er("chamada", "Informe em qual chamada a assembleia aconteceu.");
  const ea = d.endereco || {};
  for (const f of ["cep", "logradouro", "numero", "bairro", "cidade", "uf"]) if (!t(ea[f])) er("endereco." + f, "Obrigatório.");
  if (t(d.SANT_NOME).split(/\s+/).filter(Boolean).length < 2) er("SANT_NOME", "Nome completo.");
  const cs = cargosVac(ctx.cart, d.conselho), saidas = d.saidas || [], vagos = new Set();
  if (!["pcf", "cons5"].includes(d.conselho)) er("conselho", "Informe como é o Conselho Fiscal no Estatuto.");
  if (!saidas.length) er("saidas", "Informe pelo menos um cargo que ficou vago.");
  saidas.forEach((s, i) => {
    if (!cs.includes(s.cargo)) er(`saidas.${i}.cargo`, "Cargo.");
    else if (vagos.has(s.cargo)) er(`saidas.${i}.cargo`, "Cargo repetido."); else vagos.add(s.cargo);
    if (t(s.nome).split(/\s+/).filter(Boolean).length < 2) er(`saidas.${i}.nome`, "Nome completo de quem saiu.");
    if (!["vacancia", "destituicao"].includes(s.tipo)) er(`saidas.${i}.tipo`, "Informe.");
    if (s.tipo === "destituicao" ? t(s.motivo_txt).length < 5 : (!MOTIVOS.some(([k]) => k === s.motivo) || (s.motivo === "outro" && t(s.motivo_txt).length < 5))) er(`saidas.${i}.motivo`, "Informe o motivo.");
  });
  const vistos = {};
  for (const c of [...vagos, "PANT"]){
    for (const [f, m] of Object.entries(conferirPessoa(c, d.membros?.[c], { ...ctx, posse: d.data_assembleia }))) er(`${c}.${f}`, m);
    const cpf = dig(d.membros?.[c]?.cpf);
    if (c !== "PANT" && cpfValido(cpf)){ if (vistos[cpf]) er(`${c}.cpf`, "CPF repetido entre os eleitos."); vistos[cpf] = c; }
  }
  for (const c of cs) if (!vagos.has(c) && t(d.composicao?.[c]).split(/\s+/).filter(Boolean).length < 2) er(`composicao.${c}`, "Nome de quem continua no cargo.");
  return e;
}
export function dadosVacancia(d, { escola = {}, cartorio = "" } = {}){
  const g = gestaoDe(d.data_assembleia) || {}, ea = d.endereco || {}, pant = d.membros?.PANT || {}, fem = pant.sexo === "F";
  const saidas = d.saidas || [], vagos = saidas.map(s => s.cargo);
  const CS = cargosVac(cartorio, d.conselho), ordem = CS.filter(c => vagos.includes(c));
  const cargoEleito = (c, p) => (p?.sexo === "F" && CARGO_F[c]) || CARGO_ATA[c];
  const eleitos = ordem.map(c => { const p = d.membros?.[c] || {}, x = pessoa("X", p), f = p.sexo === "F";
    return { CARGO: cargoEleito(c, p), NOME: x.X_NOME, PROFISSAO: x.X_PROFISSAO, NACIONALIDADE: x.X_NACIONALIDADE, ESTADO_CIVIL: x.X_ESTADO_CIVIL, CPF: x.X_CPF, RG: x.X_RG,
      ENDERECO: x.X_ENDERECO, BAIRRO: x.X_BAIRRO, CIDADE: x.X_CIDADE, UF: x.X_UF, CEP: x.X_CEP, FILIACAO: x.X_FILIACAO, EMAIL: x.X_EMAIL, VINCULO: x.X_VINCULO,
      PORTADOR: f ? "portadora" : "portador", DOMICILIADO: f ? "domiciliada" : "domiciliado" }; });
  const pares = xs => { const o = []; for (let i = 0; i < xs.length; i += 2) o.push({ A_NOME: xs[i][0], A_CARGO: xs[i][1], B_NOME: xs[i + 1]?.[0] || "", B_CARGO: xs[i + 1]?.[1] || "" }); return o; };
  const assEleitos = ordem.map(c => [up(d.membros?.[c]?.nome), `${cargoEleito(c, d.membros?.[c])} (Eleit${d.membros?.[c]?.sexo === "F" ? "a" : "o"})`]);
  const comp = {}; for (const c of CS) comp["C_" + c] = vagos.includes(c) ? up(d.membros?.[c]?.nome) : up(d.composicao?.[c]);
  const out = {
    NOME_ESCOLA: up(d.nome_estatuto), DRE: up(d.dre), CNPJ: escola.cnpj || "", CARTORIO: cartorio || "",
    ENDERECO_APM: `${enderecoTxt(ea)} – ${up(ea.bairro)} - CEP ${fmtCep(ea.cep)}`,
    DATA_ASSEMBLEIA: dataExt(d.data_assembleia), DATA_ASSEMBLEIA_NUM: dataNum(d.data_assembleia), DATA_ASSEMBLEIA_UP: dataExt(d.data_assembleia).toLocaleUpperCase("pt-BR"),
    DATA_EDITAL: dataExt(d.data_edital), HORA1: t(d.hora1), HORA2: t(d.hora2), CHAMADA: d.chamada || "segunda", HORA_REALIZADA: t(d.chamada === "primeira" ? d.hora1 : d.hora2),
    GESTAO: g.gestao || "", FIM_MANDATO: dataExt(g.fim), FIM_MANDATO_UP: dataExt(g.fim).toLocaleUpperCase("pt-BR"),
    PAUTA: pautaVacancia(saidas), RELACAO_SAIDAS: relacaoSaidas(saidas), SANT_NOME: up(d.SANT_NOME),
    PANT_A: fem ? "a" : "o", PANT_SENHORA: fem ? "Senhora" : "Senhor", PANT_SRA: fem ? "Sra." : "Sr.", PANT_PELA: fem ? "pela" : "pelo",
    ELEITOS: eleitos, ELEITOS_ASS: pares(assEleitos),
    ASSINATURAS: pares([[up(pant.nome), "Presidente da Diretoria Executiva"], [up(d.SANT_NOME), "Secretário(a)"], ...assEleitos]),
    // negrito só para os membros novos (eleitos nesta assembleia): NOVO / NV_<cargo> / NV_CF<n>
    COMPOSICAO: CS.map(c => ({ NOME: comp["C_" + c], NOVO: vagos.includes(c) })),
    ...Object.fromEntries(CS.map(c => ["NV_" + c, vagos.includes(c)])),
    ...Object.fromEntries(CS.slice(-5).map((c, i) => [`NV_CF${i + 1}`, vagos.includes(c)])),
    // linhas do Conselho Fiscal na composição da ata (CF1..CF5: cargo e nome)
    ...Object.fromEntries(CS.slice(-5).flatMap((c, i) => [[`CF${i + 1}_CARGO`, c === "PCF" ? "Presidente" : CARGO_ATA[c]], [`CF${i + 1}_NOME`, comp["C_" + c]]])),
    ...comp, ...pessoa("PANT", pant),
  };
  return out;
}
export function orientacoesVac(cart, d = {}){
  const o = ["Imprima os documentos, colha as assinaturas (a mesma assinatura do documento de identidade) e leve ao cartório."];
  if (["8º", "9º"].includes(cart)) o.push(`O ${cart} Cartório confere o reconhecimento de firma do presidente no Termo de Posse: não pode ser anterior à data da posse (${dataNum(d.data_assembleia)}).`);
  if (cart === "8º") o.push("O 8º Cartório confere as assinaturas da Lista de Presença e do Termo de Posse: cada membro deve assinar exatamente igual nos dois.");
  if (cart === "1º" && (d.saidas || []).some(s => s.cargo === "PRES")) {
    o.push("O 1º Cartório exige a assinatura do novo presidente na ATA, com firma reconhecida.");
    o.push("O 1º Cartório também pede a publicação da nomeação do novo presidente no Diário Oficial.");
  }
  if (Object.values(d.membros || {}).some(p => p?.estrangeiro)) o.push("Membro estrangeiro: leve também a cópia autenticada do RNE (art. 117 da Lei 13.445/2017).");
  return o;
}
