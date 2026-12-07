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
  if (t(p.nome).split(/\s+/).filter(Boolean).length < 2) er("nome", "Nome completo.");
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
