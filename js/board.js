// ===================== quadro estilo monday (grupos, status coloridos, edição na célula) =====================
import { esc, brl, fmtDate, chip, toast, $$ } from "./util.js?v=20261211a";

const GROUP_COLORS = ["#3560b5","#ef3a20","#63b231","#fabb17","#f46e16","#66c8f0","#9d50dd","#f89fa1","#037f4c","#22305e","#ff5ac4","#7f5347"];
let popEl = null;
export function closePop(){ popEl?.remove(); popEl = null; }
document.addEventListener("mousedown", e => { if (popEl && !popEl.contains(e.target)) closePop(); });
export function popover(anchor, html){
  closePop(); popEl = document.createElement("div"); popEl.className = "pop"; popEl.innerHTML = html; document.body.append(popEl);
  const r = anchor.getBoundingClientRect(); const w = popEl.offsetWidth, h = popEl.offsetHeight;
  popEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
  popEl.style.top = (r.bottom + h + 8 > innerHeight ? r.top - h - 6 : r.bottom + 6) + "px";
  return popEl;
}

export function battery(dict, values){
  const total = values.length; const n = total || 1; const cnt = {};
  values.forEach(v => cnt[v ?? ""] = (cnt[v ?? ""] || 0) + 1);
  const ordem = [...Object.keys(dict), ""].filter(k => cnt[k]).concat(Object.keys(cnt).filter(k => k !== "" && !dict[k]));
  return `<div class="battery">` + ordem.map(k => { const v = cnt[k];
    const tip = `${dict[k]?.label || k || "Vazio"}: ${v}/${total} (${Math.round(v / n * 100)}%)`;
    return `<i data-tip="${esc(tip)}" style="width:${v / n * 100}%;background:${dict[k]?.color || "#d9d3bf"}"></i>`; }).join("") + `</div>`;
}

/* dica flutuante da barra de status: mostra "Status: 10/122 (8%)" ao passar o mouse ou tocar */
let tipEl = null;
const mostrarTip = (alvo) => {
  if (!tipEl){ tipEl = document.createElement("div"); tipEl.className = "bat-tip"; document.body.append(tipEl); }
  tipEl.textContent = alvo.dataset.tip; tipEl.style.display = "block";
  const r = alvo.getBoundingClientRect(), w = tipEl.offsetWidth;
  tipEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + "px";
  tipEl.style.top = (r.top - tipEl.offsetHeight - 8 < 4 ? r.bottom + 8 : r.top - tipEl.offsetHeight - 8) + "px";
};
const esconderTip = () => { if (tipEl) tipEl.style.display = "none"; };
document.addEventListener("mouseover", e => { const i = e.target.closest?.(".battery i[data-tip]"); i ? mostrarTip(i) : esconderTip(); });
document.addEventListener("touchstart", e => { const i = e.target.closest?.(".battery i[data-tip]"); i ? mostrarTip(i) : esconderTip(); }, { passive: true });
addEventListener("scroll", esconderTip, true);

export class Board {
  // padrões de colunas definidos pelo gestor para todos ({ idDoQuadro: [colunas ocultas] }) e como salvá-los — preenchidos pelo CRM
  static padroes = {};
  static salvarPadrao = null;
  constructor(el, opts){
    this.el = el; this.o = { rowKey: "id", collapsed: new Set(), ...opts }; this.q = ""; this.sel = new Set(); this._ultimo = null;
    this.selOn = opts.selecionavel ?? !opts.semFerramentas;
    this.fkey = "fag_filtros_" + (opts.id || location.hash.replace(/\W/g, "") || "q") + "_" + opts.columns.map(c => c.key).join(".");
    try { const f = opts.semFerramentas ? {} : JSON.parse(localStorage.getItem(this.fkey)) || {}; this.rules = f.rules || []; this.modo = f.modo || "e"; } catch { this.rules = []; this.modo = "e"; }
    this.ckey = "fag_cols_" + String(opts.id || location.hash.replace(/\W/g, "") || "q").replace(/\d{4}$/, "");
    this.idCols = String(opts.id || location.hash.replace(/\W/g, "") || "q").replace(/\d{4}$/, "");
    try { const u = JSON.parse(localStorage.getItem(this.ckey)); this.ocultas = new Set(Array.isArray(u) ? u : Board.padroes[this.idCols] || []); } catch { this.ocultas = new Set(Board.padroes[this.idCols] || []); }
    if (opts.lembrarGrupos){ try { const g = JSON.parse(localStorage.getItem(this.fkey + "_grp")); if (g) this.o.collapsed = new Set(g); } catch {} }
    this.render();
  }
  travada(c){ return !!this.o.travas?.has(c.trava || c.key); }
  visivel(c){ return c.type === "name" || !this.ocultas.has(c.key); }
  abrirColunas(btn){
    const ocultaveis = this.o.columns.filter(c => c.type !== "name" && c.label);
    const pop = popover(btn, ""); pop.classList.add("pop-filtro");
    const draw = () => {
      const pessoal = localStorage.getItem(this.ckey) != null, temPadrao = (Board.padroes[this.idCols] || []).length > 0;
      pop.innerHTML = `<div class="f-box" style="min-width:260px;max-width:340px"><b>Colunas deste quadro</b>
        <p class="small muted" style="margin:4px 0 8px">${pessoal ? "Você está usando a sua escolha." : temPadrao ? "Você está usando o padrão definido pelo gestor." : "Todas as colunas aparecem."}</p>
        <div style="max-height:50vh;overflow:auto;display:grid;gap:4px">${ocultaveis.map(c => `<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-col="${esc(c.key)}" ${this.ocultas.has(c.key) ? "" : "checked"}> ${esc(c.label)}</label>`).join("")}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button class="btn sm sec" id="cTodas">Mostrar todas</button>${pessoal ? `<button class="btn sm sec" id="cPad">Voltar ao padrão</button>` : ""}
          ${Board.salvarPadrao ? `<button class="btn sm" id="cTodos" title="Vale para quem não escolheu as próprias colunas">Aplicar para todos</button>` : ""}</div></div>`;
      const salvar = () => { try { localStorage.setItem(this.ckey, JSON.stringify([...this.ocultas])); } catch {} this.render(); draw(); };
      pop.querySelectorAll("[data-col]").forEach(cb => cb.onchange = () => { cb.checked ? this.ocultas.delete(cb.dataset.col) : this.ocultas.add(cb.dataset.col); salvar(); });
      pop.querySelector("#cTodas").onclick = () => { this.ocultas.clear(); salvar(); };
      pop.querySelector("#cPad")?.addEventListener("click", () => { try { localStorage.removeItem(this.ckey); } catch {} this.ocultas = new Set(Board.padroes[this.idCols] || []); this.render(); draw(); });
      pop.querySelector("#cTodos")?.addEventListener("click", async () => {
        if (!confirm("Aplicar esta escolha de colunas como padrão para toda a equipe neste quadro?")) return;
        try { await Board.salvarPadrao(this.idCols, [...this.ocultas]); Board.padroes[this.idCols] = [...this.ocultas]; try { localStorage.removeItem(this.ckey); } catch {} toast("Padrão de colunas salvo para todos"); draw(); }
        catch (err){ toast("Não foi possível salvar: " + err.message); } });
    };
    draw();
    const r = btn.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left)) + "px"; pop.style.top = (r.bottom + 6) + "px";
  }
  saveF(){ try { localStorage.setItem(this.fkey, JSON.stringify({ rules: this.rules, modo: this.modo })); } catch {} }
  fcols(){ return this.o.columns.filter(c => c.type !== "custom" || c.fget).map((c, i) => ({ ...c, _i: this.o.columns.indexOf(c) })); }
  fval(c, r){ return c.fget ? c.fget(r) : (c.get ? c.get(r) : r[c.key]); }
  ftype(c){ return c.ftype || (c.type === "name" || c.type === "custom" ? "text" : c.type); }
  test(r){
    const rs = this.rules.filter(x => x.op && this.o.columns[x.col]); if (!rs.length) return true;
    const one = x => {
      const c = this.o.columns[x.col]; const t = this.ftype(c); let v = this.fval(c, r); const a = x.a, b = x.b;
      const vazio = v == null || v === "" || (Array.isArray(v) && !v.length);
      if (x.op === "vazio") return vazio; if (x.op === "nao_vazio") return !vazio;
      if (t === "status"){ const sel = a || []; if (!sel.length) return true; return x.op === "um_de" ? sel.includes(v ?? "") : !sel.includes(v ?? ""); }
      if (t === "people"){ const ps = v || []; return x.op === "inclui" ? (a || []).some(n => ps.includes(n)) : !(a || []).some(n => ps.includes(n)); }
      if (t === "check") return x.op === "marcado" ? !!v : !v;
      if (t === "money" || t === "num"){ if (a === "" || a == null) return true; v = +v; if (vazio) return false;
        return { igual: v === +a, maior: v > +a, menor: v < +a, entre: v >= +a && v <= +(b ?? a) }[x.op]; }
      if (t === "date"){ const hj = new Date().toISOString().slice(0, 10);
        if (x.op === "vencido") return !vazio && v < hj; if (!a) return true; if (vazio) return false;
        return { antes: v < a, depois: v > a, igual: v === a, entre: v >= a && v <= (b || a) }[x.op]; }
      const sv = String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), sa = String(a ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      if (!sa) return true; return { contem: sv.includes(sa), nao_contem: !sv.includes(sa), igual: sv === sa }[x.op];
    };
    return this.modo === "ou" ? rs.some(one) : rs.every(one);
  }
  ops(t){ return { status: [["um_de","é um de"],["nao_e","não é"],["vazio","está vazio"],["nao_vazio","não está vazio"]],
    people: [["inclui","inclui"],["nao_inclui","não inclui"],["vazio","sem ninguém"],["nao_vazio","com alguém"]],
    check: [["marcado","marcado"],["desmarcado","não marcado"]],
    money: [["igual","igual a"],["maior","maior que"],["menor","menor que"],["entre","entre"],["vazio","está vazio"],["nao_vazio","não está vazio"]],
    num: [["igual","igual a"],["maior","maior que"],["menor","menor que"],["entre","entre"],["vazio","está vazio"],["nao_vazio","não está vazio"]],
    date: [["antes","antes de"],["depois","depois de"],["igual","no dia"],["entre","entre"],["vencido","já passou (vencido)"],["vazio","está vazio"],["nao_vazio","não está vazio"]],
    text: [["contem","contém"],["nao_contem","não contém"],["igual","é igual a"],["vazio","está vazio"],["nao_vazio","não está vazio"]] }[t] || [["contem","contém"]]; }
  abrirFiltro(btn){
    const cols = this.fcols();
    const draw = () => {
      const rowHtml = (x, i) => {
        const c = this.o.columns[x.col]; const t = c ? this.ftype(c) : "text"; const sem = ["vazio","nao_vazio","vencido","marcado","desmarcado"].includes(x.op);
        let val = "";
        if (!sem && c){
          if (t === "status"){ const used = new Set((this.o.rows || []).map(r => this.fval(c, r) ?? ""));
            const opts = [...Object.entries(c.dict || {}).map(([k, d]) => [k, d.label, d.color]), ...[...used].filter(k => !(c.dict || {})[k]).map(k => [k, k || "(vazio)", "#bbb"])];
            val = `<div class="f-chips">${opts.map(([k, l, col]) => `<label class="f-chip" style="--cc:${col}"><input type="checkbox" data-fa="${i}" value="${esc(k)}" ${(x.a || []).includes(k) ? "checked" : ""}> ${esc(l)}</label>`).join("")}</div>`; }
          else if (t === "people"){ const team = [...new Set([...(this.o.team || []), ...(this.o.rows || []).flatMap(r => this.fval(c, r) || [])])].sort();
            val = `<div class="f-chips">${team.map(n => `<label class="f-chip" style="--cc:#3560b5"><input type="checkbox" data-fa="${i}" value="${esc(n)}" ${(x.a || []).includes(n) ? "checked" : ""}> ${esc(n)}</label>`).join("")}</div>`; }
          else { const it = t === "date" ? "date" : (t === "money" || t === "num") ? "number" : "text";
            val = `<input class="in" data-fv="${i}" type="${it}" value="${esc(x.a ?? "")}" placeholder="valor" style="max-width:170px">${x.op === "entre" ? ` e <input class="in" data-fb="${i}" type="${it}" value="${esc(x.b ?? "")}" style="max-width:170px">` : ""}`; }
        }
        return `<div class="f-row">
          ${i ? `<span class="f-modo">${this.modo === "ou" ? "ou" : "e"}</span>` : `<span class="f-modo">Onde</span>`}
          <select class="in" data-fc="${i}" style="max-width:190px">${cols.map(cc => `<option value="${cc._i}" ${cc._i == x.col ? "selected" : ""}>${esc(cc.label || "Escola")}</option>`).join("")}</select>
          <select class="in" data-fo="${i}" style="max-width:180px">${this.ops(t).map(([k, l]) => `<option value="${k}" ${k === x.op ? "selected" : ""}>${l}</option>`).join("")}</select>
          <div class="f-val">${val}</div>
          <button class="btn ghost sm" data-fx="${i}" title="Remover">✕</button></div>`;
      };
      pop.innerHTML = `<div class="f-box"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px"><b>Filtros avançados</b>
          <span class="small">Combinar: <select class="in" id="fModo" style="width:auto;padding:4px 8px"><option value="e" ${this.modo === "e" ? "selected" : ""}>todas as condições (E)</option><option value="ou" ${this.modo === "ou" ? "selected" : ""}>qualquer condição (OU)</option></select></span></div>
        ${this.rules.map(rowHtml).join("") || `<p class="muted small">Nenhum filtro. Clique em "+ Novo filtro".</p>`}
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" id="fAdd">+ Novo filtro</button><span style="flex:1"></span>${this.rules.length ? `<button class="btn sm sec" id="fClr">Limpar tudo</button>` : ""}</div></div>`;
      const upd = () => { this.saveF(); this.render(); };
      pop.querySelector("#fModo").onchange = e => { this.modo = e.target.value; upd(); draw(); };
      pop.querySelector("#fAdd").onclick = () => { const c0 = cols[0]; this.rules.push({ col: c0._i, op: this.ops(this.ftype(c0))[0][0], a: null }); draw(); };
      pop.querySelector("#fClr")?.addEventListener("click", () => { this.rules = []; upd(); draw(); });
      pop.querySelectorAll("[data-fc]").forEach(sl => sl.onchange = () => { const x = this.rules[+sl.dataset.fc]; x.col = +sl.value; x.op = this.ops(this.ftype(this.o.columns[x.col]))[0][0]; x.a = null; x.b = null; upd(); draw(); });
      pop.querySelectorAll("[data-fo]").forEach(sl => sl.onchange = () => { this.rules[+sl.dataset.fo].op = sl.value; upd(); draw(); });
      pop.querySelectorAll("[data-fv]").forEach(i => i.oninput = () => { this.rules[+i.dataset.fv].a = i.value; upd(); });
      pop.querySelectorAll("[data-fb]").forEach(i => i.oninput = () => { this.rules[+i.dataset.fb].b = i.value; upd(); });
      pop.querySelectorAll("[data-fa]").forEach(cb => cb.onchange = () => { const k = +cb.dataset.fa; this.rules[k].a = [...pop.querySelectorAll(`[data-fa="${k}"]:checked`)].map(z => z.value); upd(); });
      pop.querySelectorAll("[data-fx]").forEach(b => b.onclick = () => { this.rules.splice(+b.dataset.fx, 1); upd(); draw(); });
    };
    const pop = popover(btn, ""); pop.classList.add("pop-filtro"); draw();
    const r = btn.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left)) + "px"; pop.style.top = (r.bottom + 6) + "px";
  }
  set rows(r){ this.o.rows = r; this.render(); }
  chave(r){ return String(r[this.o.rowKey]); }
  selecionados(){ return (this.o.rows || []).filter(r => this.sel.has(this.chave(r))); }
  podeEditar(c, r){ return !this.travada(c) && c.editable && (typeof c.editable !== "function" || c.editable(r)); }
  colsLote(){ const rs = this.selecionados();
    return this.o.columns.filter(c => ["status","people","check","date","text","num","money"].includes(c.type) && rs.some(r => this.podeEditar(c, r))); }
  barraSelecao(visiveis){
    this.el.querySelector(".bd-selbar")?.remove();
    const n = this.sel.size; if (!this.selOn || !n) return;
    const faltam = visiveis.filter(r => !this.sel.has(this.chave(r))).length;
    const bar = document.createElement("div"); bar.className = "bd-selbar";
    bar.innerHTML = `<span class="bd-seln">${n}</span><b>${n === 1 ? "item selecionado" : "itens selecionados"}</b>
      ${faltam ? `<button class="btn ghost sm" data-sb="todos">Selecionar todos os ${visiveis.length}</button>` : ""}
      <span style="flex:1"></span>
      ${this.colsLote().length ? `<button class="btn sm" data-sb="alt">✎ Alterar campo</button>` : ""}
      ${this.o.onBulkDelete ? `<button class="btn sm bad" data-sb="del">🗑 Excluir</button>` : ""}
      <button class="btn sm sec" data-sb="x" title="Limpar seleção">✕</button>`;
    this.el.append(bar);
    bar.querySelector('[data-sb="todos"]')?.addEventListener("click", () => { visiveis.forEach(r => this.sel.add(this.chave(r))); this.render(); });
    bar.querySelector('[data-sb="x"]').onclick = () => { this.sel.clear(); this.render(); };
    bar.querySelector('[data-sb="alt"]')?.addEventListener("click", e => this.abrirLote(e.currentTarget));
    bar.querySelector('[data-sb="del"]')?.addEventListener("click", async () => {
      const rs = this.selecionados(); if (!rs.length) return;
      if (!confirm(`Excluir ${rs.length} ${rs.length === 1 ? "item" : "itens"}?\n\nEssa ação não pode ser desfeita.`)) return;
      try { const ok = await this.o.onBulkDelete(rs);
        const fora = new Set((ok || rs).map(r => this.chave(r)));
        if (this.o.rows) this.o.rows = this.o.rows.filter(r => !fora.has(this.chave(r)));
        this.sel.clear(); this.render();
        const nao = rs.length - fora.size; toast(`${fora.size} excluído(s)` + (nao ? ` · ${nao} sem permissão para excluir` : ""));
        this.o.afterBulk?.();
      } catch (err){ toast("Não foi possível excluir: " + err.message); }
    });
  }
  abrirLote(btn){
    const cols = this.colsLote();
    const pop = popover(btn, `<div class="f-box" style="min-width:260px"><b>Alterar em ${this.sel.size} ${this.sel.size === 1 ? "item" : "itens"}</b>
      <div class="field" style="margin-top:8px"><label class="f">Campo</label><select class="in" id="lC">${cols.map((c, i) => `<option value="${i}">${esc(c.label || c.key)}</option>`).join("")}</select></div>
      <div id="lV"></div></div>`);
    const draw = () => {
      const c = cols[+pop.querySelector("#lC").value]; const box = pop.querySelector("#lV");
      if (c.type === "status") box.innerHTML = `<div class="pop-st">${Object.entries(c.dict).map(([k, d]) => `<button data-v="${esc(k)}" style="background:${d.color}">${esc(d.label)}</button>`).join("")}${c.clearable ? `<button data-v="" style="background:#e9e4d2;color:#555">Limpar</button>` : ""}</div>`;
      else if (c.type === "check") box.innerHTML = `<div style="display:flex;gap:8px"><button class="btn sm" data-v="1">✓ Marcar</button><button class="btn sm sec" data-v="0">Desmarcar</button></div>`;
      else if (c.type === "people"){ const team = [...new Set([...(this.o.team || []), ...this.selecionados().flatMap(r => (c.get ? c.get(r) : r[c.key]) || [])])].sort();
        box.innerHTML = `<div class="pop-pp" style="padding:0">${team.map(n => `<label><input type="checkbox" value="${esc(n)}"> ${esc(n)}</label>`).join("") || "<span class='muted small'>Cadastre a equipe em Equipe.</span>"}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="btn sm" data-pm="add">Adicionar</button><button class="btn sm sec" data-pm="rem">Remover</button><button class="btn sm sec" data-pm="set">Substituir</button></div>`; }
      else { const t = c.type === "date" ? "date" : (c.type === "num" || c.type === "money") ? "number" : "text";
        box.innerHTML = `<input class="in" id="lIn" type="${t}" ${t === "number" ? 'step="0.01"' : ""} placeholder="deixe vazio para limpar"><button class="btn sm" id="lOk" style="margin-top:8px">Aplicar</button>`; }
      box.querySelectorAll("[data-v]").forEach(b => b.onclick = () => { closePop(); this.aplicarLote(c, () => c.type === "check" ? b.dataset.v === "1" : (b.dataset.v || null)); });
      box.querySelectorAll("[data-pm]").forEach(b => b.onclick = () => { const sel = [...box.querySelectorAll("input:checked")].map(i => i.value); const m = b.dataset.pm; closePop();
        this.aplicarLote(c, r => { const atual = (c.get ? c.get(r) : r[c.key]) || [];
          return m === "set" ? sel : m === "add" ? [...new Set([...atual, ...sel])] : atual.filter(x => !sel.includes(x)); }); });
      box.querySelector("#lOk")?.addEventListener("click", () => { const i = box.querySelector("#lIn"); let v = i.value;
        if (i.type === "number") v = v === "" ? null : Number(v); else if (i.type === "date") v = v || null; else v = v.trim() || null;
        closePop(); this.aplicarLote(c, () => v); });
    };
    const pos = () => { const r = btn.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left + r.width / 2 - pop.offsetWidth / 2)) + "px";
      pop.style.top = Math.max(8, r.top - pop.offsetHeight - 8) + "px"; };
    pop.querySelector("#lC").onchange = () => { draw(); pos(); }; draw(); pos();
  }
  async aplicarLote(c, valor){
    const rs = this.selecionados().filter(r => this.podeEditar(c, r)); let ok = 0, erro = null; const fila = [...rs];
    toast(`Alterando ${rs.length}…`);
    const um = async r => { const old = c.get ? c.get(r) : r[c.key]; const nv = valor(r);
      if (JSON.stringify(old ?? null) === JSON.stringify(nv ?? null)) { ok++; return; }
      if (!c.set) r[c.key] = nv; else c.set(r, nv);
      try { await this.o.onEdit(r, c.key, nv, c); ok++; this.o.afterEdit?.(r, c); }
      catch (err){ erro = err; if (!c.set) r[c.key] = old; else c.set(r, old); } };
    await Promise.all(Array.from({ length: Math.min(6, fila.length) }, async () => { while (fila.length) await um(fila.shift()); }));
    this.render();
    const ign = this.sel.size - rs.length;
    toast(`${c.label || c.key}: alterado em ${ok} de ${rs.length}` + (ign ? ` · ${ign} sem permissão ou travado(s)` : "") + (erro ? ` · erro: ${erro.message}` : ""));
    this.o.afterBulk?.();
  }
  cell(row, c){
    const v = c.get ? c.get(row) : row[c.key];
    const ed = !this.travada(c) && c.editable && (typeof c.editable !== "function" || c.editable(row));
    switch (c.type){
      case "name": return `<a href="#" class="nm" data-open>${esc(v)}</a>${c.sub ? `<div class="small muted">${c.sub(row)}</div>` : ""}`;
      case "status": return chip(c.dict, v, { cls: ed ? "click" : "" });
      case "check": return `<span class="ck ${v ? "on" : ""} ${ed ? "click" : ""}">${v ? "✓" : ""}</span>`;
      case "money": return v == null || v === "" ? `<span class="muted">–</span>` : brl(v);
      case "num": return v ?? "";
      case "date": return fmtDate(v) || (ed ? `<span class="muted small">+ data</span>` : "");
      case "people": return (v || []).length ? (v || []).map(p => `<span class="av" title="${esc(p)}">${esc(p.split(" ").map(x => x[0]).slice(0, 2).join(""))}</span>`).join("") : (ed ? `<span class="muted small">+</span>` : "");
      case "custom": return c.render(row);
      default: return v == null || v === "" ? (ed ? `<span class="muted small">—</span>` : "") : esc(v);
    }
  }
  groups(){
    const { rows = [], groupBy, groupOrder, groupLabel } = this.o;
    const q = this.q.trim().toLowerCase();
    let list = q ? rows.filter(r => (this.o.searchText ? this.o.searchText(r) : JSON.stringify(r)).toLowerCase().includes(q)) : rows;
    if (this.rules?.length) list = list.filter(r => this.test(r));
    if (!groupBy) return [{ key: "_", label: null, rows: list }];
    const m = new Map(); list.forEach(r => { const k = groupBy(r) ?? "—"; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    let keys = [...m.keys()]; if (groupOrder) keys.sort(groupOrder); else keys.sort();
    return keys.map(k => ({ key: k, label: groupLabel ? groupLabel(k) : k, rows: m.get(k) }));
  }
  render(){
    const o = this.o; const cols = o.columns.filter(c => this.visivel(c)); const gs = this.groups(); const idx = c => o.columns.indexOf(c);
    const rolagem = [...this.el.querySelectorAll(".bd-wrap")].map(w => [w.scrollTop, w.scrollLeft]);
    if (this.el.querySelector(".bd-search")) this._focus = document.activeElement?.classList.contains("bd-search");
    const nf = (this.rules || []).filter(x => x.op).length; const tot = gs.reduce((a, g) => a + g.rows.length, 0);
    const head = o.semFerramentas ? "" : `<div class="bd-tools">${o.toolbar || ""}<input class="in bd-search" placeholder="Buscar…" value="${esc(this.q)}" style="max-width:240px">
      <button class="btn sm ${nf ? "" : "sec"} bd-fbtn">⚲ Filtrar${nf ? ` (${nf})` : ""}</button><button class="btn sm sec bd-cbtn" title="Escolher as colunas que aparecem">▦ Colunas${this.ocultas.size ? ` (${this.o.columns.filter(c => this.visivel(c)).length})` : ""}</button>${nf ? `<button class="btn sm ghost bd-fclr">Limpar filtros</button><span class="small muted">${tot} de ${(o.rows || []).length}</span>` : ""}</div>`;
    const tables = gs.map((g, gi) => {
      const color = o.groupColor ? o.groupColor(g.key, gi) : GROUP_COLORS[gi % GROUP_COLORS.length];
      const col = o.collapsed.has(String(g.key));
      const sums = cols.map(c => {
        if (c.type === "money") return `<td class="n"><b>${brl(g.rows.reduce((a, r) => a + (+((c.get ? c.get(r) : r[c.key]) || 0)), 0))}</b></td>`;
        if (c.type === "status" && c.battery !== false) return `<td>${battery(c.dict, g.rows.map(r => c.get ? c.get(r) : r[c.key]))}</td>`;
        if (c.type === "check") return `<td class="c small muted">${g.rows.filter(r => c.get ? c.get(r) : r[c.key]).length}</td>`;
        return "<td></td>";
      }).join("");
      const sk = this.selOn; const nSel = g.rows.filter(r => this.sel.has(this.chave(r))).length;
      const thSel = sk ? `<th class="sel"><input type="checkbox" data-sall="${gi}" title="Selecionar todos deste grupo" ${g.rows.length && nSel === g.rows.length ? "checked" : ""} ${nSel && nSel < g.rows.length ? "data-meio" : ""}></th>` : "";
      return `<div class="bd-group" style="--gc:${color}">
        ${g.label != null ? `<div class="bd-gh" data-g="${esc(g.key)}"><span class="arr">${col ? "▸" : "▾"}</span> <b>${esc(g.label)}</b> <span class="muted small">${g.rows.length} ${g.rows.length === 1 ? "item" : "itens"}</span></div>` : ""}
        ${col ? "" : `<div class="bd-wrap"><table class="bd"><thead><tr>${thSel}${cols.map(c => `<th style="${c.width ? `width:${c.width}px;min-width:${c.width}px` : ""}" class="${["money","num"].includes(c.type) ? "n" : ""} ${this.travada(c) ? "trv" : ""}">${esc(c.label)}${(c.editable || c.travavel) && this.o.travas ? ` <button class="lk" data-lk="${esc(c.trava || c.key)}" title="${this.travada(c) ? "Coluna travada – clique para destravar" : "Travar coluna"}" ${this.o.podeTravar ? "" : "disabled"}>${this.travada(c) ? "🔒" : "🔓"}</button>` : ""}</th>`).join("")}</tr></thead>
        <tbody>${g.rows.map(r => `<tr data-k="${esc(r[o.rowKey])}" class="${sk && this.sel.has(this.chave(r)) ? "on" : ""}">${sk ? `<td class="sel"><input type="checkbox" data-sk="${esc(r[o.rowKey])}" ${this.sel.has(this.chave(r)) ? "checked" : ""}></td>` : ""}${cols.map(c => `<td data-c="${idx(c)}" class="${["money","num"].includes(c.type) ? "n" : ""} ${["status","check","people","date"].includes(c.type) ? "c" : ""} ${c.editable ? "ed" : ""}">${this.cell(r, c)}</td>`).join("")}</tr>`).join("")
          || `<tr><td colspan="${cols.length + (sk ? 1 : 0)}" class="muted small">Nada por aqui.</td></tr>`}</tbody>
        ${g.rows.length && o.summary !== false ? `<tfoot><tr>${sk ? "<td></td>" : ""}${sums}</tr></tfoot>` : ""}</table></div>`}
      </div>`;
    }).join("");
    this.el.innerHTML = head + (tables || `<div class="card muted">${o.emptyText || "Nenhum registro."}</div>`);
    [...this.el.querySelectorAll(".bd-wrap")].forEach((w, i) => { if (rolagem[i]){ w.scrollTop = rolagem[i][0]; w.scrollLeft = rolagem[i][1]; } });
    this.el.querySelector(".bd-cbtn")?.addEventListener("click", e => { e.stopPropagation(); this.abrirColunas(e.currentTarget); });
    const s = this.el.querySelector(".bd-search");
    if (s) this.el.querySelector(".bd-fbtn").onclick = e => { e.stopPropagation(); this.abrirFiltro(e.currentTarget); };
    this.el.querySelector(".bd-fclr")?.addEventListener("click", () => { this.rules = []; this.saveF(); this.render(); });
    if (s) s.oninput = () => { this.q = s.value; const p = s.selectionStart; this.render(); const n = this.el.querySelector(".bd-search"); n.focus(); n.setSelectionRange(p, p); };
    $$(".bd-gh", this.el).forEach(h => h.onclick = () => { const k = h.dataset.g; o.collapsed.has(k) ? o.collapsed.delete(k) : o.collapsed.add(k);
      if (o.lembrarGrupos) try { localStorage.setItem(this.fkey + "_grp", JSON.stringify([...o.collapsed])); } catch {}
      this.render(); });
    this.el.querySelectorAll("tbody td[data-c]").forEach(td => td.onclick = e => this.click(e, td));
    if (this.selOn){
      const vis = gs.flatMap(g => g.rows); const ordem = vis.map(r => this.chave(r));
      this.el.querySelectorAll("[data-meio]").forEach(i => i.indeterminate = true);
      this.el.querySelectorAll("td.sel").forEach(td => td.onclick = e => { if (e.target.tagName !== "INPUT") td.querySelector("input").click(); });
      this.el.querySelectorAll("[data-sk]").forEach(cb => cb.onclick = e => { const k = cb.dataset.sk; const marcar = cb.checked;
        if (e.shiftKey && this._ultimo != null){ const a = ordem.indexOf(this._ultimo), b = ordem.indexOf(k);
          if (a >= 0 && b >= 0) ordem.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => marcar ? this.sel.add(x) : this.sel.delete(x)); }
        marcar ? this.sel.add(k) : this.sel.delete(k); this._ultimo = k; this.render(); });
      this.el.querySelectorAll("[data-sall]").forEach(cb => cb.onclick = () => { const g = gs[+cb.dataset.sall];
        const todos = g.rows.every(r => this.sel.has(this.chave(r))); g.rows.forEach(r => todos ? this.sel.delete(this.chave(r)) : this.sel.add(this.chave(r))); this.render(); });
      const existe = new Set((o.rows || []).map(r => this.chave(r))); [...this.sel].forEach(k => existe.has(k) || this.sel.delete(k));
      this.barraSelecao(vis);
    }
    this.el.querySelectorAll("[data-lk]").forEach(b => b.onclick = async e => { e.stopPropagation(); if (!o.podeTravar) return;
      const k = b.dataset.lk; const t = new Set(o.travas); t.has(k) ? t.delete(k) : t.add(k);
      try { await o.onTravar?.([...t]); o.travas = t; this.render(); } catch (err){ toast("Não foi possível salvar a trava: " + err.message); } });
    o.afterRender?.(this.el);
  }
  rowOf(td){ const k = td.parentElement.dataset.k; return this.o.rows.find(r => String(r[this.o.rowKey]) === k); }
  async commit(row, c, value, td){
    const old = c.get ? c.get(row) : row[c.key];
    if (JSON.stringify(old ?? null) === JSON.stringify(value ?? null)) { td.innerHTML = this.cell(row, c); return; }
    if (!c.set) row[c.key] = value; else c.set(row, value);
    td.innerHTML = this.cell(row, c);
    try { await this.o.onEdit(row, c.key, value, c); }
    catch (err){ console.error(err); if (!c.set) row[c.key] = old; else c.set(row, old); td.innerHTML = this.cell(row, c); toast("Não foi possível salvar: " + err.message); }
    this.o.afterEdit?.(row, c);
  }
  click(e, td){
    const row = this.rowOf(td); const c = this.o.columns[+td.dataset.c]; if (!row || !c) return;
    if (e.target.closest("[data-open]")){ e.preventDefault(); this.o.onOpen?.(row); return; }
    if (e.target.closest("a,button")) return;
    const ed = !this.travada(c) && c.editable && (typeof c.editable !== "function" || c.editable(row)); if (!ed) { if (c.type === "name") this.o.onOpen?.(row); return; }
    const v = c.get ? c.get(row) : row[c.key];
    if (c.type === "status"){
      const p = popover(td, `<div class="pop-st">${Object.entries(c.dict).map(([k, d]) => `<button data-v="${esc(k)}" style="background:${d.color}">${esc(d.label)}</button>`).join("")}
        ${c.clearable ? `<button data-v="" style="background:#e9e4d2;color:#555">Limpar</button>` : ""}</div>`);
      p.querySelectorAll("button").forEach(b => b.onclick = () => { closePop(); this.commit(row, c, b.dataset.v || null, td); });
    } else if (c.type === "check"){ this.commit(row, c, !v, td); }
    else if (c.type === "people"){
      const team = this.o.team || []; const sel = new Set(v || []);
      const p = popover(td, `<div class="pop-pp">${[...new Set([...team, ...sel])].map(n => `<label><input type="checkbox" value="${esc(n)}" ${sel.has(n) ? "checked" : ""}> ${esc(n)}</label>`).join("") || "<span class='muted small'>Cadastre a equipe em Equipe.</span>"}
        <button class="btn sm">Aplicar</button></div>`);
      p.querySelector("button").onclick = () => { const nv = [...p.querySelectorAll("input:checked")].map(i => i.value); closePop(); this.commit(row, c, nv, td); };
    } else if (["text","num","money","date","name"].includes(c.type)){
      if (td.querySelector("input")) return;
      const type = c.type === "date" ? "date" : (c.type === "num" || c.type === "money") ? "number" : "text";
      td.innerHTML = `<input class="in cell-in" type="${type}" ${type === "number" ? 'step="0.01"' : ""} value="${esc(v ?? "")}">`;
      const i = td.querySelector("input"); i.focus(); i.select?.();
      const done = save => { if (i._d) return; i._d = 1;
        if (!save){ td.innerHTML = this.cell(row, c); return; }
        let nv = i.value; if (type === "number") nv = nv === "" ? null : Number(nv); if (type === "date" && !nv) nv = null; if (type === "text") nv = nv.trim() || null;
        this.commit(row, c, nv, td); };
      i.onkeydown = ev => { if (ev.key === "Enter") done(true); if (ev.key === "Escape") done(false); };
      i.onblur = () => done(true);
    }
  }
}

// Kanban simples (arrastar entre colunas de status)
export function kanban(el, { rows, dict, statusKey = "status", card, onMove, onOpen }){
  el.innerHTML = `<div class="kb">${Object.entries(dict).map(([k, d]) => {
    const rs = rows.filter(r => (r[statusKey] || "") === k);
    return `<div class="kb-col" data-s="${esc(k)}"><div class="kb-h" style="background:${d.color}">${esc(d.label)} <span>${rs.length}</span></div>
      <div class="kb-list">${rs.map(r => `<div class="kb-card" draggable="true" data-id="${esc(r.id)}">${card(r)}</div>`).join("")}</div></div>`; }).join("")}</div>`;
  let drag = null;
  el.querySelectorAll(".kb-card").forEach(c => { c.ondragstart = () => { drag = c.dataset.id; c.classList.add("drag"); }; c.ondragend = () => c.classList.remove("drag");
    c.onclick = () => onOpen?.(rows.find(r => r.id === c.dataset.id)); });
  el.querySelectorAll(".kb-col").forEach(col => { col.ondragover = e => { e.preventDefault(); col.classList.add("over"); }; col.ondragleave = () => col.classList.remove("over");
    col.ondrop = e => { e.preventDefault(); col.classList.remove("over"); const r = rows.find(x => x.id === drag); if (r && r[statusKey] !== col.dataset.s) onMove(r, col.dataset.s); }; });
}
