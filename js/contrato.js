// Geração do contrato de renovação a partir do modelo Word (campos {{ }}) guardado no CRM.
// Gera o .docx preenchido (formatação idêntica ao modelo) e o PDF.
let _libs;
const libs = () => _libs ||= import("./vendor/contrato-libs.js");

export const MODELO_PATH = "modelos/contrato_apm.docx";

/* ---------- valores por extenso (reais) ---------- */
const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
function ate999(n){
  if (n === 0) return "";
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100, partes = [];
  if (c) partes.push(CEM[c]);
  if (r){ if (r < 20) partes.push(UN[r]); else { const d = Math.floor(r / 10), u = r % 10; partes.push(u ? `${DEZ[d]} e ${UN[u]}` : DEZ[d]); } }
  return partes.join(" e ");
}
export function extenso(valor){
  const v = Math.round((+valor || 0) * 100), reais = Math.floor(v / 100), cent = v % 100;
  const partes = [];
  if (reais) partes.push(`${juntar(reais)} ${reais === 1 ? "real" : (reais % 1000000 === 0 ? "de reais" : "reais")}`);
  if (cent) partes.push(`${juntar(cent)} ${cent === 1 ? "centavo" : "centavos"}`);
  return partes.length ? partes.join(" e ") : "zero reais";
}
function juntar(n){
  const grupos = []; let x = n;
  while (x > 0){ grupos.push(x % 1000); x = Math.floor(x / 1000); }
  const nomes = [["", ""], ["mil", "mil"], ["milhão", "milhões"], ["bilhão", "bilhões"]];
  const itens = [];
  for (let i = grupos.length - 1; i >= 0; i--){
    const g = grupos[i]; if (!g) continue;
    itens.push({ g, t: i === 1 && g === 1 ? "mil" : ate999(g) + (i ? " " + nomes[i][g === 1 ? 0 : 1] : "") });
  }
  return itens.map((p, k) => (k > 0 && k === itens.length - 1 && (p.g < 100 || p.g % 100 === 0) ? "e " : "") + p.t).join(" ");
}
const num = v => (+v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function dataExtenso(txt, ano){
  const m = String(txt || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[1].padStart(2, "0")} de ${MESES[+m[2] - 1]} de ${m[3]}`;
  return `02 de janeiro de ${ano}`;
}

// data da assinatura: primeiro dia útil do ano do contrato (1º de janeiro é feriado; pula sábado e domingo)
function primeiroDiaUtil(ano){
  const d = new Date(+ano, 0, 2);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return dataExtenso(`${d.getDate()}/1/${ano}`, ano);
}

/* ---------- dados do contrato ---------- */
export function dadosContrato(c, e, cfg){
  // 4.2: valor mensal = base + pacote (o que a escola paga); 4.2.2: só o pacote (R$ 0,00 quando não tem)
  const pacote = Math.round((+(c.pacotes ?? c.valores?.adicional ?? 0) || 0) * 100) / 100;
  const mensal = Math.round(((+c.honorario || 0) + pacote) * 100) / 100;
  const anual = Math.round(mensal * 12 * 100) / 100;
  const nome = String(e.nome || "").trim();
  // cláusula 5.1 diz "a partir de ... por prazo indeterminado": usa só a data de início
  const vigTxt = c.valores?.vigencia || cfg?.vigencia || "";
  const vig = (String(vigTxt).match(/\d{1,2}\/\d{1,2}\/\d{4}/) || [`01/01/${c.ano}`])[0];
  return {
    ANO_CONTRATO: String(c.ano), NOME_DA_ESCOLA: /^APM/i.test(nome) ? nome : (nome ? "APM " + nome : ""), CNPJ: e.cnpj || "",
    NOME_DOS_RESPONSAVEL: c.resp_nome || "", NUMERO_RG: c.resp_rg || "", NUMERO_CPF: c.resp_cpf || "",
    VALOR_ANUAL_NUM: num(anual), VALOR_ANUAL_EXT: extenso(anual),
    VALOR_MENSAL_NUM: num(mensal), VALOR_MENSAL_EXT: extenso(mensal),
    VALOR_MENSAL_PACTO_NUM: num(pacote), VALOR_MENSAL_PACTO_EXT: extenso(pacote),
    VIGENCIA_CONTRATO: vig, DATA_CONTRATO: primeiroDiaUtil(c.ano),
  };
}
export const faltando = d => ["NOME_DOS_RESPONSAVEL", "NUMERO_RG", "NUMERO_CPF", "CNPJ"].filter(k => !String(d[k] || "").trim());

/* ---------- preencher o .docx ---------- */
export async function preencherDocx(modeloBuf, dados){
  const { PizZip, Docxtemplater } = await libs();
  const zip = new PizZip(modeloBuf);
  // a data do rodapé ("São Paulo, 02 de janeiro de 2026.") acompanha o ano/vigência do contrato
  const xml = zip.file("word/document.xml").asText();
  zip.file("word/document.xml", juntarRuns(xml).replace(/São Paulo, \d{1,2} de [a-zç]+ de \d{4}\./, "São Paulo, {{DATA_CONTRATO}}."));
  const doc = new Docxtemplater(zip, { delimiters: { start: "{{", end: "}}" }, paragraphLoop: true, linebreaks: true, nullGetter: () => "" });
  doc.render(dados);
  const z = doc.getZip();
  z.file("word/document.xml", compactarVazios(z.file("word/document.xml").asText()));
  return z.generate({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

// modelos em geral (ATA etc.): preenche os {{campos}} e mantém o layout do Word como está
// junta vários arquivos num .zip (para "baixar todos")
export async function zipar(arqs){
  const { PizZip } = await libs(); const z = new PizZip(), usados = new Set();
  for (const a of arqs){ let n = a.nome; for (let i = 2; usados.has(n); i++) n = a.nome.replace(/(\.\w+)?$/, ` (${i})$1`); usados.add(n); z.file(n, await a.blob.arrayBuffer()); }
  return z.generate({ type: "blob", mimeType: "application/zip", compression: "DEFLATE" });
}
export function salvarBlob(blob, nome){ const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
export async function preencherModelo(modeloBuf, dados){
  const { PizZip, Docxtemplater } = await libs();
  const zip = new PizZip(modeloBuf);
  zip.file("word/document.xml", juntarRuns(zip.file("word/document.xml").asText()));
  const doc = new Docxtemplater(zip, { delimiters: { start: "{{", end: "}}" }, paragraphLoop: true, linebreaks: true, nullGetter: () => "" });
  doc.render(dados);
  return doc.getZip().generate({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

/* ---------- tira excesso de linhas em branco (no máximo 2 seguidas; nenhuma no fim) ---------- */
function compactarVazios(xml){
  const vazio = p => !/<w:t[ >][^<]*\S/.test(p) && !/<w:drawing|<w:pict|w:type="page"|<w:sectPr/.test(p);
  let seguidos = 0;
  xml = xml.replace(/<w:p[ >](?:(?!<w:p[ >]).)*?<\/w:p>/gs, p => {
    if (!vazio(p)){ seguidos = 0; return p; }
    seguidos++; return seguidos > 2 ? "" : p;
  });
  // linhas vazias logo antes do fim do corpo
  let ant;
  do { ant = xml; xml = xml.replace(/<w:p[ >](?:(?!<w:p[ >]).)*?<\/w:p>(\s*<w:sectPr)/s, (m, fim) => vazio(m) ? fim : m); } while (xml !== ant);
  return xml;
}

/* ---------- junta pedaços de texto com a mesma formatação (o Word guarda palavras picadas) ---------- */
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
function juntarRuns(xml){
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return xml;
  const ser = new XMLSerializer();
  // marcas de revisão/ortografia entre os pedaços atrapalham a junção
  for (const tag of ["proofErr", "lastRenderedPageBreak"]) [...doc.getElementsByTagNameNS(W, tag)].forEach(n => n.remove());
  const chaveRPr = r => { const rp = [...r.childNodes].find(n => n.localName === "rPr"); if (!rp) return "";
    const c = rp.cloneNode(true); [...c.childNodes].filter(n => n.localName === "rsid" || n.localName === "lang" || n.localName === "noProof").forEach(n => n.remove()); return ser.serializeToString(c); };
  const soTexto = r => [...r.childNodes].every(n => n.nodeType !== 1 || n.localName === "rPr" || n.localName === "t");
  for (const p of [...doc.getElementsByTagNameNS(W, "p")]){
    let ant = null;
    for (const r of [...p.childNodes]){
      if (r.nodeType !== 1 || r.localName !== "r" || !soTexto(r)){ ant = null; continue; }
      if (ant && chaveRPr(ant) === chaveRPr(r)){
        const tA = [...ant.childNodes].find(n => n.localName === "t"), tR = [...r.childNodes].find(n => n.localName === "t");
        if (tA && tR){ tA.textContent += tR.textContent; tA.setAttribute("xml:space", "preserve"); r.remove(); continue; }
      }
      ant = r;
    }
  }
  return ser.serializeToString(doc);
}

/* ---------- PDF a partir do .docx preenchido ----------
   PDF de verdade (texto selecionável), montado a partir do próprio Word:
   tamanho da página, margens, fonte, tamanhos, negrito/sublinhado, alinhamento,
   espaçamento entre linhas, recuos, marcadores, tabulações e imagens do modelo.
   Fonte: Liberation Serif (mesmas medidas da Times New Roman, padrão do Word). */
const FONTE = "ContratoSerif";
let _fontes;
async function fontes(pdfMake){
  if (_fontes) return _fontes;
  const arq = { normal: "LiberationSerif-Regular.ttf", bold: "LiberationSerif-Bold.ttf", italics: "LiberationSerif-Italic.ttf", bolditalics: "LiberationSerif-BoldItalic.ttf" };
  const base = new URL("../assets/fonts/", import.meta.url);
  const vfs = {};
  await Promise.all(Object.entries(arq).map(async ([k, nome]) => {
    const buf = await (await fetch(new URL(nome, base))).arrayBuffer();
    let bin = ""; const u8 = new Uint8Array(buf);
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    vfs[nome] = btoa(bin);
    // mesma fonte no navegador, para medir textos (posição das tabulações)
    const face = new FontFace(FONTE, buf, { weight: k.startsWith("bold") ? "700" : "400", style: k.includes("italics") ? "italic" : "normal" });
    await face.load(); document.fonts.add(face);
  }));
  pdfMake.vfs = { ...(pdfMake.vfs || {}), ...vfs };
  return (_fontes = { [FONTE]: arq });
}
let _ctx;
function medir(txt, f){
  _ctx ||= document.createElement("canvas").getContext("2d");
  _ctx.font = `${f.italics ? "italic " : ""}${f.bold ? "700 " : "400 "}${f.fontSize * 10}px ${FONTE}`;
  return _ctx.measureText(txt).width / 10;
}

const tw = v => (+v || 0) / 20;                 // twips → pontos
const filhos = (n, nome) => n ? [...n.childNodes].filter(c => c.nodeType === 1 && (!nome || c.localName === nome)) : [];
const filho = (n, nome) => filhos(n, nome)[0];
const at = (n, nome) => n ? (n.getAttributeNS(W, nome) ?? n.getAttribute("w:" + nome)) : null;
const ligado = n => { if (!n) return undefined; const v = at(n, "val"); return !(v === "0" || v === "false" || v === "off" || v === "none"); };

function lerRPr(rp, base = {}){
  const o = { ...base }; if (!rp) return o;
  for (const c of filhos(rp)){
    switch (c.localName){
      case "b": o.bold = ligado(c); break;
      case "i": o.italics = ligado(c); break;
      case "u": o.u = ligado(c); break;
      case "strike": o.strike = ligado(c); break;
      case "sz": o.fontSize = (+at(c, "val") || 20) / 2; break;
      case "color": { const v = at(c, "val"); o.color = v && v !== "auto" ? "#" + v : undefined; break; }
      case "vertAlign": o.va = at(c, "val"); break;
      case "caps": o.caps = ligado(c); break;
      case "vanish": o.vanish = ligado(c); break;
    }
  }
  return o;
}
function lerPPr(pp, base = {}){
  const o = { ...base, ind: { ...(base.ind || {}) }, sp: { ...(base.sp || {}) } }; if (!pp) return o;
  for (const c of filhos(pp)){
    switch (c.localName){
      case "jc": o.jc = at(c, "val"); break;
      case "spacing": for (const k of ["before", "after", "line", "lineRule"]){ const v = at(c, k); if (v != null) o.sp[k] = v; } break;
      case "ind": for (const k of ["left", "start", "right", "end", "firstLine", "hanging"]){ const v = at(c, k); if (v != null) o.ind[k] = v; } break;
      case "numPr": o.num = { id: at(filho(c, "numId"), "val"), lvl: +(at(filho(c, "ilvl"), "val") || 0) }; break;
      case "tabs": o.tabs = filhos(c, "tab").filter(t => at(t, "val") !== "clear").map(t => ({ pos: tw(at(t, "pos")), val: at(t, "val") })).sort((a, b) => a.pos - b.pos); break;
      case "pageBreakBefore": o.pageBreakBefore = ligado(c); break;
    }
  }
  return o;
}

function lerEstilos(xml){
  const est = { p: {}, r: {}, defR: {}, defP: {} };
  if (!xml) return est;
  const d = new DOMParser().parseFromString(xml, "application/xml");
  const dd = d.getElementsByTagNameNS(W, "docDefaults")[0];
  if (dd){
    est.defR = lerRPr(filho(filho(dd, "rPrDefault"), "rPr"));
    est.defP = lerPPr(filho(filho(dd, "pPrDefault"), "pPr"));
  }
  const brutos = {};
  for (const s of d.getElementsByTagNameNS(W, "style")) brutos[at(s, "styleId")] = s;
  const resolver = (id, vistos = new Set()) => {
    const s = brutos[id]; if (!s || vistos.has(id)) return { p: {}, r: {} };
    vistos.add(id);
    const pai = at(filho(s, "basedOn"), "val"), b = pai ? resolver(pai, vistos) : { p: {}, r: {} };
    return { p: lerPPr(filho(s, "pPr"), b.p), r: lerRPr(filho(s, "rPr"), b.r), tipo: at(s, "type"), padrao: at(s, "default") === "1" };
  };
  for (const id of Object.keys(brutos)){
    const r = resolver(id);
    if (r.tipo === "paragraph"){ est.p[id] = r; if (r.padrao) est.normal = id; }
    else if (r.tipo === "character") est.r[id] = r;
  }
  return est;
}
function lerNumeracao(xml){
  const num = {}; if (!xml) return num;
  const d = new DOMParser().parseFromString(xml, "application/xml"), abs = {};
  for (const a of d.getElementsByTagNameNS(W, "abstractNum")){
    const lv = {};
    for (const l of filhos(a, "lvl")) lv[at(l, "ilvl")] = { fmt: at(filho(l, "numFmt"), "val"), txt: at(filho(l, "lvlText"), "val") ?? "", start: +(at(filho(l, "start"), "val") || 1), p: lerPPr(filho(l, "pPr")), r: lerRPr(filho(l, "rPr")) };
    abs[at(a, "abstractNumId")] = lv;
  }
  for (const n of d.getElementsByTagNameNS(W, "num")) num[at(n, "numId")] = abs[at(filho(n, "abstractNumId"), "val")] || {};
  return num;
}
const ROMANO = n => { let r = "", v = [[1000,"m"],[900,"cm"],[500,"d"],[400,"cd"],[100,"c"],[90,"xc"],[50,"l"],[40,"xl"],[10,"x"],[9,"ix"],[5,"v"],[4,"iv"],[1,"i"]]; for (const [a, s] of v) while (n >= a){ r += s; n -= a; } return r; };
function fmtNum(n, fmt){
  switch (fmt){
    case "lowerLetter": return String.fromCharCode(96 + ((n - 1) % 26) + 1);
    case "upperLetter": return String.fromCharCode(64 + ((n - 1) % 26) + 1);
    case "lowerRoman": return ROMANO(n);
    case "upperRoman": return ROMANO(n).toUpperCase();
    case "decimalZero": return String(n).padStart(2, "0");
    default: return String(n);
  }
}
// marcadores desenhados (não dependem de fonte de símbolos)
function marcador(ch, tam, cor = "#000"){
  const s = tam * 0.62;
  if (/[✔✓✅]/.test(ch)) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 10 10"><path d="M1 5.4 L3.8 8.2 L9 1.8" fill="none" stroke="${cor}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`, width: s, margin: [0, tam * 0.22, 0, 0] };
  if (/[▪■◼▫□]/.test(ch)) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 10 10"><rect x="2.5" y="2.5" width="5" height="5" fill="${cor}"/></svg>`, width: s, margin: [0, tam * 0.22, 0, 0] };
  if (/^[o○◦]$/.test(ch)) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 10 10"><circle cx="5" cy="5" r="2.4" fill="none" stroke="${cor}" stroke-width="0.9"/></svg>`, width: s, margin: [0, tam * 0.22, 0, 0] };
  if (/[●•·⬤]/.test(ch) || !ch.trim()) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 10 10"><circle cx="5" cy="5" r="2.6" fill="${cor}"/></svg>`, width: s, margin: [0, tam * 0.22, 0, 0] };
  return null;
}

function docxParaDefinicao(zip){
  const ler = p => zip.file(p)?.asText();
  const doc = new DOMParser().parseFromString(ler("word/document.xml"), "application/xml");
  const est = lerEstilos(ler("word/styles.xml")), numeracao = lerNumeracao(ler("word/numbering.xml"));
  const settings = ler("word/settings.xml") || "";
  const tabPadrao = tw((settings.match(/defaultTabStop w:val="(\d+)"/) || [])[1] || 720) || 36;
  const rels = {};
  const relXml = ler("word/_rels/document.xml.rels") || "";
  for (const m of relXml.matchAll(/<Relationship\b[^>]*>/g)){ const id = (m[0].match(/Id="([^"]+)"/) || [])[1], t = (m[0].match(/Target="([^"]+)"/) || [])[1]; if (id && t) rels[id] = t.replace(/^\/?word\//, "").replace(/^\//, ""); }
  const imagem = id => {
    const alvo = rels[id]; if (!alvo) return null;
    const f = zip.file("word/" + alvo); if (!f) return null;
    const ext = alvo.split(".").pop().toLowerCase(), mime = ext === "png" ? "image/png" : (ext === "jpg" || ext === "jpeg") ? "image/jpeg" : null;
    if (!mime) return null;
    const u8 = f.asUint8Array(); let bin = "";
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return `data:${mime};base64,${btoa(bin)}`;
  };

  const body = doc.getElementsByTagNameNS(W, "body")[0];
  const sect = filho(body, "sectPr");
  const pg = filho(sect, "pgSz"), mg = filho(sect, "pgMar");
  const largura = tw(at(pg, "w")) || 595.3, altura = tw(at(pg, "h")) || 841.9;
  const margens = [tw(at(mg, "left")) || 72, tw(at(mg, "top")) || 72, tw(at(mg, "right")) || 72, tw(at(mg, "bottom")) || 72];
  const util = largura - margens[0] - margens[2];
  const normal = est.p[est.normal || "Normal"] || { p: {}, r: {} };
  const contadores = {};

  const conteudo = [];
  for (const el of filhos(body)){
    if (el.localName === "p") conteudo.push(...paragrafo(el, util));
    else if (el.localName === "tbl") conteudo.push(tabela(el, util));
  }
  // tira linhas vazias do fim (evita página em branco)
  while (conteudo.length && conteudo[conteudo.length - 1]._vazio) conteudo.pop();
  // bloco final de assinaturas fica inteiro na mesma página (não deixa testemunhas sozinhas)
  const txt = n => JSON.stringify(n.text ?? n.columns ?? "");
  let ini = conteudo.findIndex(n => /assinam o presente|por estarem justos/i.test(txt(n)));
  if (ini < 0) ini = conteudo.findIndex(n => /S[ãa]o Paulo, \d/.test(txt(n)));
  if (ini > 0){
    const bloco = conteudo.splice(ini);
    // espaço maior para as assinaturas do CONTRATANTE e da CONTRATADA (acima e abaixo da linha dos nomes)
    const k = bloco.findIndex(n => /CONTRATANTE/.test(JSON.stringify(n)));
    if (k >= 0){ bloco.splice(k + 1, 0, { text: " ", margin: [0, 0, 0, 34] }); bloco.splice(k, 0, { text: " ", margin: [0, 0, 0, 34] }); }
    const t = bloco.findIndex(n => /Testemunhas/i.test(txt(n)));
    if (t > 0){ conteudo.push({ stack: bloco.slice(0, t), unbreakable: true }, { stack: bloco.slice(t), unbreakable: true }); }
    else conteudo.push({ stack: bloco, unbreakable: true });
  }

  return {
    pageSize: { width: largura, height: altura }, pageMargins: margens,
    content: conteudo, defaultStyle: { font: FONTE, fontSize: est.defR.fontSize || 10 },
    info: { title: "Contrato", creator: "FAG Escolas" },
  };

  function paragrafo(p, larguraDisp){
    const pPr = filho(p, "pPr");
    const sid = at(filho(pPr, "pStyle"), "val");
    const sty = (sid && est.p[sid]) || normal;
    let props = lerPPr(pPr, lerPPr(null, { ...est.defP, ...sty.p, ind: { ...(est.defP.ind || {}), ...(sty.p.ind || {}) }, sp: { ...(est.defP.sp || {}), ...(sty.p.sp || {}) } }));
    const rBase = { ...est.defR, ...sty.r };
    // numeração / marcadores
    let rotulo = null;
    if (props.num && props.num.id && props.num.id !== "0"){
      const lv = (numeracao[props.num.id] || {})[props.num.lvl];
      if (lv){
        props = lerPPr(null, { ...props, ind: { ...(lv.p.ind || {}), ...(filho(pPr, "ind") ? lerPPr(pPr).ind : {}) }, tabs: props.tabs || lv.p.tabs });
        const chave = props.num.id;
        contadores[chave] ||= {}; const ct = contadores[chave];
        ct[props.num.lvl] = (ct[props.num.lvl] ?? (lv.start - 1)) + 1;
        Object.keys(ct).forEach(k => { if (+k > props.num.lvl) delete ct[k]; });
        if (lv.fmt === "bullet") rotulo = { bala: lv.txt, r: lerRPr(null, { ...rBase, ...lv.r }) };
        else if (lv.fmt !== "none"){
          const lvs = numeracao[props.num.id];
          rotulo = { txt: lv.txt.replace(/%(\d)/g, (_, k) => fmtNum(ct[+k - 1] ?? lvs[+k - 1]?.start ?? 1, lvs[+k - 1]?.fmt)), r: lerRPr(null, { ...rBase, ...lv.r }) };
        }
      }
    }
    const marcaR = lerRPr(filho(pPr, "rPr"), rBase);

    // runs → pedaços de texto
    const itens = [];       // {t, f} | {tab:true} | {br:true} | {img} | {pagina:true}
    const andar = no => {
      for (const c of filhos(no)){
        if (c.localName === "r") run(c);
        else if (["hyperlink", "ins", "smartTag", "fldSimple", "customXml"].includes(c.localName)) andar(c);
        else if (c.localName === "sdt") andar(filho(c, "sdtContent"));
      }
    };
    const run = r => {
      const rp = filho(r, "rPr");
      const rs = at(filho(rp, "rStyle"), "val");
      const f = lerRPr(rp, { ...rBase, ...((rs && est.r[rs]?.r) || {}) });
      if (f.vanish) return;
      for (const c of filhos(r)){
        switch (c.localName){
          case "t": itens.push({ t: f.caps ? c.textContent.toUpperCase() : c.textContent, f }); break;
          case "tab": itens.push({ tab: true, f }); break;
          case "br": itens.push(at(c, "type") === "page" ? { pagina: true } : { br: true, f }); break;
          case "cr": itens.push({ br: true, f }); break;
          case "noBreakHyphen": itens.push({ t: "‑", f }); break;
          case "sym": break;
          case "drawing": case "pict": {
            const blip = c.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/main", "blip")[0];
            const ext = c.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "extent")[0];
            const id = blip && (blip.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") || blip.getAttribute("r:embed"));
            const src = id && imagem(id);
            if (src) itens.push({ img: src, w: ext ? +ext.getAttribute("cx") / 12700 : 100, h: ext ? +ext.getAttribute("cy") / 12700 : 60 });
            break;
          }
        }
      }
    };
    andar(p);

    const ind = props.ind, sp = props.sp;
    const esq = tw(ind.left ?? ind.start), dir = tw(ind.right ?? ind.end), primeira = tw(ind.firstLine), pendurado = tw(ind.hanging);
    const antes = tw(sp.before), depois = tw(sp.after);
    let lineHeight = 1;
    if (sp.line){ const l = +sp.line; if (!sp.lineRule || sp.lineRule === "auto") lineHeight = l / 240; else lineHeight = Math.max(0.6, tw(l) / ((marcaR.fontSize || 10) * 1.15)); }
    const alin = { both: "justify", distribute: "justify", center: "center", right: "right", end: "right" }[props.jc] || "left";

    const frag = (t, f) => {
      const o = { text: t, fontSize: f.fontSize || 10 };
      if (f.bold) o.bold = true; if (f.italics) o.italics = true;
      const dec = f.u ? "underline" : f.strike ? "lineThrough" : null; if (dec) o.decoration = dec;
      if (f.color) o.color = f.color;
      if (f.va === "superscript") o.sup = true; else if (f.va === "subscript") o.sub = true;
      return o;
    };
    const saida = [];
    const pedacos = [[]];   // separado por quebra de página
    for (const it of itens){ if (it.pagina) pedacos.push([]); else pedacos[pedacos.length - 1].push(it); }

    pedacos.forEach((lista, idx) => {
      const quebraAntes = (idx > 0) || (idx === 0 && props.pageBreakBefore);
      const imgs = lista.filter(i => i.img), textoItens = lista.filter(i => !i.img);
      const temTexto = textoItens.some(i => (i.t && i.t.length) || i.tab || i.br);
      // imagens do parágrafo (logo etc.)
      for (const im of imgs){
        let w = im.w, h = im.h; if (w > larguraDisp){ h = h * larguraDisp / w; w = larguraDisp; }
        saida.push({ image: im.img, width: w, height: h, alignment: alin === "justify" ? "left" : alin, margin: [esq, antes, dir, temTexto ? 0 : depois] });
      }
      if (imgs.length && !temTexto) return;
      // tira espaços sobrando antes de quebra de linha e no fim
      for (let k = 0; k < textoItens.length; k++){
        const prox = textoItens[k + 1];
        if (textoItens[k].t != null && (!prox || prox.br)) textoItens[k] = { ...textoItens[k], t: textoItens[k].t.replace(/[  ]+$/, "") };
      }
      const vazio = !textoItens.some(i => (i.t && i.t.trim()) || i.tab);
      const margem = [esq, imgs.length ? 0 : antes, dir, depois];
      let no;
      if (vazio){
        no = { text: " ", fontSize: marcaR.fontSize || 10, lineHeight, margin: margem, _vazio: true };
      } else if (textoItens.some(i => i.tab) && !rotulo){
        no = linhaComTabs(textoItens, props, esq, larguraDisp - esq - dir, frag, lineHeight, margem);
      } else {
        const partes = textoItens.map(i => i.tab ? frag(" ", i.f) : i.br ? { text: "\n", fontSize: i.f.fontSize || 10 } : frag(i.t, i.f));
        no = { text: partes, alignment: alin, lineHeight, margin: margem };
        if (!rotulo && primeira) no.leadingIndent = primeira;
        if (!rotulo && pendurado){ no.leadingIndent = 0; no.margin = [esq, margem[1], dir, depois]; }
        if (rotulo){
          const larg = Math.max(pendurado || 18, 12), tam = rotulo.r.fontSize || 10;
          const bala = rotulo.bala != null ? marcador(rotulo.bala, tam, rotulo.r.color || "#000") : null;
          const col1 = bala ? { stack: [bala], width: larg } : { ...frag(rotulo.txt, rotulo.r), width: larg, lineHeight };
          no = { columns: [col1, { text: partes, alignment: alin, lineHeight, width: "*" }], columnGap: 0, margin: [Math.max(0, esq - larg), margem[1], dir, depois] };
        }
      }
      if (quebraAntes) no.pageBreak = "before";
      saida.push(no);
    });
    return saida;
  }

  function linhaComTabs(itens, props, x0, larguraTexto, frag, lineHeight, margem){
    // divide em segmentos entre tabulações e calcula onde cada um começa (paradas do Word)
    const segs = [[]];
    for (const i of itens){ if (i.tab) segs.push([]); else if (!i.br) segs[segs.length - 1].push(i); }
    const paradas = (props.tabs || []).map(t => t.pos);
    const proxima = x => { const p = paradas.find(v => v > x + 0.01); if (p != null) return p; return (Math.floor((x + 0.01) / tabPadrao) + 1) * tabPadrao; };
    let x = x0; const inicios = [x0];
    segs.forEach((s, k) => {
      x += s.reduce((a, i) => a + medir(i.t || "", i.f), 0);
      if (k < segs.length - 1){ x = proxima(x); inicios.push(x); }
    });
    const cols = [];
    segs.forEach((s, k) => {
      const ini = inicios[k] - x0, fim = k < segs.length - 1 ? inicios[k + 1] - x0 : null;
      if (!s.length && fim != null) { cols.push({ text: "", width: Math.max(0, fim - ini) }); return; }
      const w = fim == null ? "*" : Math.max(0, fim - ini);
      cols.push({ text: s.map(i => frag(i.t || "", i.f)), width: w, lineHeight, noWrap: fim != null });
    });
    return { columns: cols, columnGap: 0, margin: [x0, margem[1], margem[2], margem[3]] };
  }

  function tabela(tbl, larguraDisp){
    const grade = filhos(filho(tbl, "tblGrid"), "gridCol").map(g => tw(at(g, "w")));
    const total = grade.reduce((a, b) => a + b, 0) || larguraDisp;
    const larguras = grade.length ? grade.map(g => g * Math.min(1, larguraDisp / total)) : null;
    const linhas = filhos(tbl, "tr").map(tr => filhos(tr, "tc").map((tc, k) => {
      const span = +(at(filho(filho(tc, "tcPr"), "gridSpan"), "val") || 1);
      const lw = larguras ? larguras.slice(k, k + span).reduce((a, b) => a + b, 0) : larguraDisp / 2;
      const cel = { stack: filhos(tc, "p").flatMap(p => paragrafo(p, lw)) };
      if (span > 1) cel.colSpan = span;
      return cel;
    }));
    // completa células de colSpan
    linhas.forEach(l => { for (let k = 0; k < l.length; k++) if (l[k].colSpan) l.splice(k + 1, 0, ...Array(l[k].colSpan - 1).fill({})); });
    const n = Math.max(...linhas.map(l => l.length));
    linhas.forEach(l => { while (l.length < n) l.push({}); });
    return { table: { widths: larguras && larguras.length === n ? larguras : Array(n).fill("*"), body: linhas }, layout: "noBorders" };
  }
}

export async function docxParaPdf(docxBlob){
  const { PizZip, pdfMake } = await libs();
  const fts = await fontes(pdfMake);
  const zip = new PizZip(await docxBlob.arrayBuffer());
  const def = docxParaDefinicao(zip);
  return await new Promise((ok, erro) => { try { pdfMake.createPdf(def, null, fts).getBlob(ok); } catch (e){ erro(e); } });
}

export async function gerarContrato(modeloBuf, c, e, cfg){
  const dados = dadosContrato(c, e, cfg);
  const docx = await preencherDocx(modeloBuf, dados);
  const pdf = await docxParaPdf(docx);
  const base = `Contrato ${c.ano} - ${e.nome}`.replace(/[\\/:*?"<>|]+/g, " ").trim();
  return { dados, docx, pdf, base };
}

/* ---------- Relatório mensal da diretoria (PDF com texto) ---------- */
export async function relatorioPdf(D, { brl, fmtHoras, compLabel, PAPEIS, gerado }){
  const { pdfMake } = await libs();
  const fts = await fontes(pdfMake);
  const azul = "#3560b5", cinza = "#5d6680";
  const tab = (cab, linhas, larg) => ({ table: { headerRows: 1, widths: larg, body: [cab.map(t => ({ text: t, bold: true, fontSize: 9, color: cinza, fillColor: "#f4f1e6" })), ...linhas] }, layout: { hLineColor: "#e6e0cc", vLineColor: "#e6e0cc" }, margin: [0, 4, 0, 14] });
  const kpi = (l, v, s) => ({ stack: [{ text: l, fontSize: 8.5, color: cinza }, { text: v, fontSize: 15, bold: true, color: azul, margin: [0, 2, 0, 2] }, { text: s || "", fontSize: 8, color: cinza }], margin: [0, 0, 6, 0] });
  const h = t => ({ text: t, fontSize: 12.5, bold: true, color: azul, margin: [0, 6, 0, 2] });
  const def = {
    pageSize: "A4", pageMargins: [40, 46, 40, 46], defaultStyle: { font: FONTE, fontSize: 9.5 },
    footer: (p, n) => ({ text: `FAG Escolas · Relatório ${compLabel(D.ini)} · página ${p} de ${n}`, alignment: "center", fontSize: 8, color: cinza, margin: [0, 16, 0, 0] }),
    content: [
      { text: "FAG Serviços Contábeis · FAG Escolas", fontSize: 9, color: cinza },
      { text: `Relatório mensal — ${compLabel(D.ini)}`, fontSize: 18, bold: true, color: "#22305e", margin: [0, 2, 0, 2] },
      { text: `Gerado em ${gerado}`, fontSize: 8.5, color: cinza, margin: [0, 0, 0, 12] },
      { columns: [kpi(`Previsto no mês`, brl(D.prev.previsto), `recebido ${brl(D.prev.recebido)} · falta ${brl(D.prev.aberto)}`), kpi("Recebido no mês", brl(D.prev.recebidoNoMes), "pela data da baixa"),
        kpi("Inadimplência total", brl(D.prev.atrasoTotal), `${D.prev.escolasAtraso} escola(s)`), kpi("Resposta às escolas (mediana)", fmtHoras(D.solic.mediana), `${D.solic.respondidas}/${D.solic.total} respondidas · ${D.solic.em24} em até 24h`)], margin: [0, 0, 0, 10] },
      h("Inadimplência por grupo"), tab(["Grupo", "Em atraso", "Mensalidades", "Escolas"], D.porGrupo.map(x => [x.k, { text: brl(x.v), alignment: "right" }, x.n, x.e]), ["*", 90, 70, 60]),
      h("Inadimplência por DRE"), tab(["DRE", "Em atraso", "Mensalidades", "Escolas"], D.porDre.map(x => [x.k, { text: brl(x.v), alignment: "right" }, x.n, x.e]), ["*", 90, 70, 60]),
      h("Solicitações das escolas"), { text: `${D.solic.total} solicitação(ões) no mês · ${D.solic.respondidas} respondidas · tempo médio ${fmtHoras(D.solic.media)} · mediana ${fmtHoras(D.solic.mediana)} · ${D.solic.semResposta} ainda sem resposta.`, margin: [0, 2, 0, 12] },
      h("Pendências por pessoa"), tab(["Pessoa", "Abertas", "Vencidas", "Concluídas no mês", "No prazo"], D.pessoas.map(p => [p.nome, p.abertas, p.vencidas, p.concl, p.concl ? Math.round(p.conclPrazo / p.concl * 100) + "%" : "–"]), ["*", 50, 55, 80, 50]),
      h("Uso do CRM por colaborador"), { text: "Nota 0–100: presença no CRM (25%), tarefas concluídas no prazo (25%), uso das ferramentas (30%) e pendências em dia (20%).", fontSize: 8, color: cinza },
      tab(["Pessoa", "Nota", "Dias", "Uso", "Mensagens", "Lançou", "Baixas", "Alterações", "Resp. escolas"],
        D.pessoas.map(p => [{ stack: [p.nome, { text: PAPEIS[p.papel] || p.papel, fontSize: 7.5, color: cinza }] }, { text: String(p.nota), bold: true, color: p.nota >= 75 ? "#0a8f4f" : p.nota >= 50 ? "#b7791f" : "#c62828" }, `${p.dias}/${p.diasUteis}`, fmtHoras(p.horas), p.msgs, p.criadas, p.baixas, p.alteracoes, fmtHoras(p.tempoResp)]),
        ["*", 32, 36, 46, 52, 40, 38, 52, 56]),
    ],
  };
  return await new Promise((ok, erro) => { try { pdfMake.createPdf(def, null, fts).getBlob(ok); } catch (e){ erro(e); } });
}
