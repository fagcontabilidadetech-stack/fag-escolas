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

/* ---------- dados do contrato ---------- */
export function dadosContrato(c, e, cfg){
  const mensal = +c.honorario || 0;
  const pacote = +(c.pacotes ?? c.valores?.adicional ?? 0) || 0;
  const anual = Math.round(mensal * 12 * 100) / 100;
  const vig = c.valores?.vigencia || cfg?.vigencia || `01/01/${c.ano}`;
  return {
    ANO_CONTRATO: String(c.ano), NOME_DA_ESCOLA: e.nome || "", CNPJ: e.cnpj || "",
    NOME_DOS_RESPONSAVEL: c.resp_nome || "", NUMERO_RG: c.resp_rg || "", NUMERO_CPF: c.resp_cpf || "",
    VALOR_ANUAL_NUM: num(anual), VALOR_ANUAL_EXT: extenso(anual),
    VALOR_MENSAL_NUM: num(mensal), VALOR_MENSAL_EXT: extenso(mensal),
    VALOR_MENSAL_PACTO_NUM: num(pacote), VALOR_MENSAL_PACTO_EXT: extenso(pacote),
    VIGENCIA_CONTRATO: vig, DATA_CONTRATO: dataExtenso(vig, c.ano),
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
  return doc.getZip().generate({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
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

/* ---------- PDF a partir do .docx preenchido ---------- */
export async function docxParaPdf(docxBlob){
  const { renderAsync, html2pdf } = await libs();
  const wrap = document.createElement("div"), box = document.createElement("div");
  wrap.style.cssText = "position:fixed;left:-12000px;top:0;width:794px;overflow:visible";   // fora da tela
  box.style.cssText = "width:794px;background:#fff";
  wrap.append(box); document.body.append(wrap);
  try {
    await renderAsync(docxBlob, box, null, { inWrapper: false, ignoreWidth: false, ignoreHeight: true, breakPages: true, experimental: true, useBase64URL: true });
    box.querySelectorAll("section.docx").forEach(s => { s.style.boxShadow = "none"; s.style.margin = "0"; s.style.minHeight = "0"; });
    // sem hifenização automática: o gerador de PDF não desenha o hífen e a palavra ficaria partida
    const st = document.createElement("style"); st.textContent = "*{hyphens:manual!important;-webkit-hyphens:manual!important}"; box.prepend(st);
    await new Promise(r => setTimeout(r, 700));   // a biblioteca ajusta as tabulações (assinaturas) ~0,5 s depois de montar
    // linhas de assinatura (vários TABs seguidos): segunda coluna começa no meio da página, sem quebrar linha
    box.querySelectorAll("p").forEach(p => {
      const tabs = [...p.querySelectorAll("[class$='tab-stop']")]; if (tabs.length < 3) return;
      p.style.whiteSpace = "nowrap"; p.style.textAlign = "left";
      tabs.forEach(t => { t.style.display = "inline-block"; t.style.width = "0px"; });
      const pr = p.getBoundingClientRect(), l = tabs[0].getBoundingClientRect().left - pr.left;
      tabs[0].style.width = Math.max(16, pr.width * 0.56 - l) + "px";
    });
    // tira o espaço sobrando no fim (evita página em branco no PDF)
    const secs = box.querySelectorAll("section.docx"), ult = secs[secs.length - 1];
    if (ult){ ult.style.paddingBottom = "20px"; const art = ult.querySelector("article"); [...(art || ult).children].reverse().some(el => { if (el.tagName === "P" && !el.textContent.trim() && !el.querySelector("img")){ el.remove(); return false; } return true; }); }
    const pdf = await html2pdf().set({
      margin: 0, filename: "contrato.pdf", image: { type: "jpeg", quality: 0.96 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", letterRendering: true },
      jsPDF: { unit: "pt", format: "a4", orientation: "portrait" },
      pagebreak: { mode: ["css", "legacy"], avoid: ["p", "li", "tr", "img"] },
    }).from(box).outputPdf("blob");
    return pdf;
  } finally { wrap.remove(); }
}

export async function gerarContrato(modeloBuf, c, e, cfg){
  const dados = dadosContrato(c, e, cfg);
  const docx = await preencherDocx(modeloBuf, dados);
  const pdf = await docxParaPdf(docx);
  const base = `Contrato ${c.ano} - ${e.nome}`.replace(/[\\/:*?"<>|]+/g, " ").trim();
  return { dados, docx, pdf, base };
}
