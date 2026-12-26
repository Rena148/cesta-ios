"use strict";
let market = false,
  lastThreshold = 0;
const currentList = () => listOf(state);
const cash = (n) => (n < 0 ? "−" + cash(-n) : formatMoney(n / 100) || "$0");
const dateLabel = (d) =>
  new Date(d).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
const actions = (id, label, cls = "secondary-btn") =>
  `<button type="button" class="${cls}" data-action="${id}">${label}</button>`;
const row = (...parts) => `<div class="line">${parts.join("")}</div>`;
const label = (a, b) => `<div class="copy"><strong>${a}</strong><small>${b}</small></div>`;
const catalog = () => [
  ...state.items,
  ...state.lists.filter((l) => l !== currentList()).flatMap((l) => l.items),
];
function popup(title, body) {
  const p = $("popup");
  p.firstElementChild.innerHTML =
    row(`<h2 id="popTitle">${esc(title)}</h2>`, actions("close", "Cerrar", "text-action")) + body;
  p.classList.add("open");
  p.setAttribute("aria-hidden", "false");
  p.firstElementChild.scrollTop = 0;
  syncSheetDepth();
  p.querySelector("button").focus({ preventScroll: true });
}
function go(tab, id = state.current, needsSave = true) {
  if (!ready) return;
  setMarket(false);
  $("toast").classList.remove("show");
  toastActionCb = null;
  state.current = id;
  state.activeTab = tab;
  searchQuery = $("searchInput").value = "";
  $("searchWrap").classList.remove("open");
  $("searchToggleBtn").classList.remove("active");
  state.activeSection = "all";
  state.onlyUrgent = confirmReset = false;
  lastThreshold = 0;
  if (needsSave) scheduleSave();
  renderAll();
  window.scrollTo(0, 0);
}
function budgetHTML(l) {
  const t = totals(l),
    left = l.budget - t.cart;
  const warn = t.ratio >= 1 ? "over" : t.ratio >= 0.8 ? "near" : "";
  return `<div class="budget ${warn}">
    ${row(`<b>${cash(t.cart)} <small>en carrito</small></b>`, actions("editList", l.budget ? "de " + cash(l.budget) : "+ Presupuesto", "text-action"))}
    ${
      l.budget
        ? `<div class="meter"><i style="width:${Math.min(t.ratio * 100, 100)}%"></i></div>
      ${row(`<span>${left < 0 ? "Exceso" : "Disponible"} ${cash(Math.abs(left))}</span>`, `<span>${Math.floor(t.ratio * 100)} %</span>`)}`
        : ""
    }
    <small>Pendiente ${cash(t.pending)} · Estimado ${cash(t.total)}${t.missing ? ` · ${t.missing} sin precio` : ""}</small>
    ${l.budget ? `<small>${t.total > l.budget ? "Exceso previsto" : "Margen previsto"} ${cash(Math.abs(l.budget - t.total))}</small>` : ""}
  </div>`;
}
function renderHome() {
  const l = currentList(),
    t = totals(l),
    h = state.history[0];
  const tips = suggest(state).slice(0, 5);
  $("mainContent").innerHTML = `<section class="summary">
    ${row(label(esc(l.name), `${t.count - t.checked} ${t.count - t.checked === 1 ? "pendiente" : "pendientes"} · ${t.checked} en carrito`), actions("open", "Comprar ›", "primary-btn"))}
    ${budgetHTML(l)}
    </section>
    ${row("<h2>Mis listas</h2>", actions("newList", "+ Nueva", "text-action"))}
    <section class="panel listPanel">${state.lists
      .map(
        (x) => `<div class="line">
      <button class="listLink ${x === l ? "selected" : ""}" data-list="${x.id}">${label(esc(x.name), esc(x.store || "Sin tienda"))}
      <b>${live(x).filter((i) => !i.checked).length}</b></button>
      <button aria-label="Editar ${esc(x.name)}" class="mini-btn" data-manage="${x.id}">•••</button></div>`,
      )
      .join("")}</section>
    ${
      tips.length
        ? row("<h2>Quizá te haga falta</h2>", actions("restock", "Añadir habituales", "text-action")) +
          `<div class="tips">${tips.map(({ i, reason }) => `<button data-add="${i.id}">${renderMedia(i, getSection(i.sectionId))}${label(esc(i.name), esc(reason || formatQty(i.qty, i.unit)))}<b>＋</b></button>`).join("")}</div>`
        : ""
    }
    ${actions("personalProducts", "Mi catálogo", "secondary-btn")}
    ${row("<h2>Compras</h2>", actions("history", "Ver historial", "text-action"))}
    <section class="panel">${h ? row(label(esc(h.store), esc(h.name) + " · " + dateLabel(h.date)), `<b>${cash(h.total)}</b>`) : "<small>Al finalizar tu primera compra verás aquí el gasto.</small>"}</section>
    ${row(actions("sharing", "Compartir lista"), actions("importList", "Abrir archivo"))}`;
}
function editList(l) {
  popup(
    l ? "Editar lista" : "Nueva lista",
    `<form id="listForm">
    <label>Nombre<input class="input" id="listName" required maxlength="42" value="${esc(l?.name)}" placeholder="Supermercado"></label>
    <label>Tienda<input class="input" id="store" maxlength="55" value="${esc(l?.store)}"></label>
    <label>Presupuesto por compra ($)<input type="number" inputmode="decimal" step=".01" min="0" max="999999999" class="input" id="limit" value="${l?.budget ? l.budget / 100 : ""}" placeholder="Sin límite"></label>
    ${row(l && state.lists.length > 1 ? actions("deleteList", "Eliminar", "danger-btn") : "", '<button class="primary-btn">Guardar lista</button>')}</form>`,
  );
  $("listForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $("listName").value.trim();
    if (!name || state.lists.some((x) => x !== l && norm(x.name) === norm(name)))
      return showToast("Elige otro nombre");
    const target = l || { id: uid("list"), items: [] };
    Object.assign(target, { name, store: $("store").value.trim(), budget: cents($("limit").value) });
    if (!l) state.lists.push(target);
    closeModal("popup");
    go("list", target.id);
  };
  const remove = document.querySelector('[data-action="deleteList"]');
  if (remove)
    remove.onclick = () => {
      popup(
        "Eliminar lista",
        `<p>Se eliminarán «${esc(l.name)}» y sus ${l.items.length} productos. Se conservará el historial.</p><button class="danger-btn" id="destroy">Eliminar lista</button>`,
      );
      $("destroy").onclick = () => {
        state.lists = state.lists.filter((x) => x !== l);
        closeModal("popup");
        go("home", listOf(state)?.id || state.lists[0].id);
      };
    };
}
function setMarket(value) {
  if (value === market) return;
  market = value;
  document.body.classList.toggle("market", value);
  if (native) rpc("awake", { value }).catch(() => showToast("No se pudo cambiar el bloqueo de pantalla"));
}
function renderBar() {
  const t = totals(currentList());
  $("marketBar").innerHTML = market
    ? row(
        actions("market", "Salir", "text-action"),
        label(cash(t.cart), `${t.checked} de ${t.count} · ${t.missing} sin precio`),
        actions("checkout", "Finalizar", "primary-btn"),
      )
    : "";
  const threshold = t.ratio >= 1 ? 100 : t.ratio >= 0.8 ? 80 : 0;
  if (threshold > lastThreshold && state.activeTab === "list") {
    haptic(14);
    setTimeout(() => showToast(`Alcanzaste el ${threshold} % del presupuesto`), 250);
  }
  lastThreshold = threshold;
}
function listHeader() {
  const l = currentList(),
    t = totals(l);
  if (market)
    return row(actions("scan", "Escanear"), actions("receipt", "Ticket"), "<small>Desliza para marcar o posponer.</small>") +
      (l.items.some((i) => i.later) ? actions("resume", "Ver pospuestos", "text-action") : "");
  return `<details class="balance"><summary>${cash(t.cart)} en carrito ${l.budget ? " / " + cash(l.budget) : ""}${t.missing ? ` · ${t.missing} sin precio` : ""}</summary>${budgetHTML(l)}</details>
    <div class="line">${actions("market", "Modo supermercado")}${t.checked ? actions("checkout", "Finalizar compra", "primary-btn") : actions("editList", "Editar lista", "text-action")}</div>`;
}
function quickTools() {
  return `<datalist id="suggestions">${[...new Set(catalog().map((i) => i.name))].map((s) => `<option value="${esc(s)}"></option>`).join("")}</datalist>
  <div class="tools">${actions("scan", "Escanear")}${actions("voice", "Dictar")}${actions("receipt", "Ticket")}${actions("sharing", "Compartir")}</div>`;
}
function activate(i) {
  if (!state.items.includes(i)) {
    i = { ...i, id: uid("it") };
    state.items.unshift(i);
  }
  i.inList = true;
  i.checked = i.later = false;
  i.createdAt = Date.now();
  return i;
}
function textCandidates(raw, parsed) {
  return catalog().filter((i) => norm(i.name) === norm(parsed.name) && (i.unit === parsed.unit || !/^\d/.test(raw)));
}
function addText(raw, price, checked = false, key) {
  const parsed = parseQuickText(raw);
  requireValid(parsed.qty >= 0.001 && parsed.qty <= 1e6 && textOK(parsed.name));
  const match = textCandidates(raw, parsed).find((i) => !key || productIdentity(i) === key);
  const existing = match && state.items.includes(match) && match.inList;
  if (existing && price === undefined) {
    if (match.qty + parsed.qty > 1e6) throw Error();
    match.qty = Math.round((match.qty + parsed.qty) * 1000) / 1000;
    return activate(match);
  }
  const target = activate(
    match || { ...parsed, note: "", price: "", priceMode: "unit", urgent: false, habitual: true },
  );
  if (/^\d/.test(raw)) {
    if (target.qty !== parsed.qty && target.priceMode === "total" && price === undefined) {
      target.price = "";
      target.priceMode = "unit";
    }
    target.qty = parsed.qty;
  }
  if (price !== undefined) Object.assign(target, { price, priceMode: "total", checked });
  return target;
}
function quickAdd(raw, selected = []) {
  const lines = raw
    .split(/(?:,(?!\d)\s*|;\s*|\n+)/)
    .map((s) => s.trim())
    .filter(Boolean);
  const before = JSON.stringify(state.items);
  try {
    requireValid(lines.length);
    // Ask before changing the list so cancelling a batch leaves it untouched.
    for (const [n, line] of lines.entries()) {
      if (selected[n]) continue;
      const parsed = parseQuickText(line), options = new Map();
      for (const i of textCandidates(line, parsed)) {
        const key = productIdentity(i);
        if (!options.has(key)) options.set(key, i);
      }
      if (options.size < 2) continue;
      const keys = [...options.keys()];
      popup("Elige la presentación", `<small>Encontré varias fichas de ${esc(parsed.name)}. Elige la que quieres agregar.</small>` +
        [...options.values()].map((i,k) => {
          const variant = state.presentations.find((p) => p.key === keys[k])?.label;
          return `<button class="product-card" data-choice="${k}">${renderMedia(i,getSection(i.sectionId))}
            ${label(esc(i.name),esc([variant, i.note, i.barcode || "Sin código", i.unit].filter(Boolean).join(" · ")))}</button>`;
        }).join(""));
      document.querySelectorAll("[data-choice]").forEach((b) => b.onclick = () => {
        selected[n] = keys[Number(b.dataset.choice)];
        closeModal("popup");
        quickAdd(raw, selected);
      });
      return;
    }
    const added = lines.map((x,n) => addText(x, undefined, false, selected[n]));
    added.forEach(validateProduct);
    state.activeSection = "all";
    state.onlyUrgent = false;
    searchQuery = $("searchInput").value = "";
    haptic(10);
    scheduleSave();
    renderAll();
    showToast(
      added.length === 1
        ? added[0].name + " · " + formatQty(added[0].qty, added[0].unit)
        : `${added.length} productos procesados`,
      "Deshacer",
      () => {
        state.items = JSON.parse(before);
        scheduleSave();
        renderAll();
      },
    );
  } catch {
    state.items = JSON.parse(before);
    showToast("Revisa el nombre o la cantidad");
  }
}
function bindQuickAdd() {
  const f = $("quickAddForm");
  if (f)
    f.onsubmit = (e) => {
      e.preventDefault();
      quickAdd($("quickAddInput").value);
    };
}
function checkout(ticket = null) {
  const list = currentList();
  const cart = live(list).filter((i) => i.checked);
  const receipt = !!ticket;
  const printedSubtotal = receipt ? receiptSubtotal(ticket.text) : null;
  const rows = receipt ? ticket.rows : cart.map((item) => ({
    text: item.name, qty: item.qty, amount: lineCost(item) / 100, item,
  }));
  if (!rows.length) return showToast("Primero marca los productos del carrito");
  const store = ticket?.store || list.store || (/wal[\s-]?mart|costco/i.test(list.name) ? list.name : "");
  const personal = !!ticket?.listOnly;
  const choices = personal ? live(list) : receipt ? [...list.items].sort((a,b) => Number(b.inList) - Number(a.inList)) : [];
  let walmart = isWalmart(store);
  const links = rows.map((r) => receipt ? ticketSuggestion(r, choices, state.walmartNames, walmart) : null);
  const presentations = new Map(state.presentations.map((p) => [p.key, p.label]));
  const variant = (i) => presentations.get(productIdentity(i)) || i.note?.slice(0,35) || "";
  const productLabel = (i) => [i.name, variant(i), i.barcode].filter(Boolean).join(" · ");
  function suggestionHTML(match, n) {
    const confidence = { high: "Alta", medium: "Media", low: "Baja", review: "Revisar", none: "" }[match.level];
    return `<span class="match-reason ${match.level}">${confidence ? confidence + " · " : ""}${match.reason}</span>
      ${match.item && !match.confirmed ? `<button type="button" class="secondary-btn" data-suggest="${n}">Vincular con ${esc(productLabel(match.item))}</button>` : ""}`;
  }
  function receiptLink(r, n) {
    const match = links[n];
    const options = choices.map((item, index) =>
      `<option value="${index}" ${match?.confirmed && match.item === item ? "selected" : ""}>${esc(productLabel(item))}</option>`).join("");
    return `<small>${esc(r.text)}${r.code ? " · " + esc(r.code) : ""} · ${esc(formatQty(r.qty, r.unit || "pza"))} · ${cash(cents(r.amount))}</small>
      <div class="ticket-hint" id="hint${n}">${suggestionHTML(match, n)}</div>
      <select class="input" id="match${n}" aria-label="Producto del ticket ${n+1}">
        ${personal ? "" : '<option value="">Producto nuevo</option>'}${options}<option value="skip" ${personal && !match?.confirmed ? "selected" : ""}>Omitir esta línea</option>
      </select><input class="input" id="title${n}" aria-label="Nombre ${n+1}" maxlength="120" value="${esc(r.text)}">
      <small id="linkNote${n}" class="link-note" hidden></small>
      <label class="receipt-toggle remember" id="memory${n}" hidden><input type="checkbox" id="learn${n}" checked>Recordar «${esc(r.text)}» en Walmart</label>`;
  }
  popup(
    receipt ? "Confirmar ticket" : "Finalizar compra",
    `<div class="checkout-head">
      <label>Tienda y sucursal<input class="input" id="checkoutStore" maxlength="55" value="${esc(store)}" placeholder="Walmart #1234"></label>
      <label>Fecha de compra<input class="input" type="date" required id="checkoutDate" min="1900-01-01" max="${localDay()}" value="${ticket?.day || localDay()}"></label>
    </div>
    <small>${personal ? "Solo mi lista · " + esc(list.name) + ". Revisa tu cantidad y tu parte del precio. Si compartiste un producto, ajusta las unidades o el importe." : receipt ? "Confirma los productos y sus cantidades. Vincula un artículo a tu lista para conservar su foto y código." : "Revisa lo que pagaste por cada renglón, incluidos los productos ocultos por filtros."}</small>
    ${personal ? '<div id="suggested" hidden><strong id="suggestedCount"></strong><small>Confirma solo lo tuyo. Lo que dejes sin vincular queda fuera.</small><div id="suggestedRows"></div></div>' : ""}
    <div id="includedRows">
    ${rows.map((r,n) => `<div class="purchase-row" id="purchase${n}">
      ${receipt ? receiptLink(r,n) : `<strong>${esc(r.text)}</strong>`}
      <div class="line">
        <label><span id="unit${n}">Cantidad</span><input class="input" id="qty${n}" type="number" min="0.001" max="1000000" step="any" required inputmode="decimal" value="${r.qty}"></label>
        <label>Total pagado ($)<input class="input" id="cost${n}" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" placeholder="Sin precio" value="${r.amount || ""}"></label>
      </div>
      <small id="each${n}"></small></div>`).join("")}</div>
    ${personal ? '<details id="excluded"><summary id="excludedCount"></summary><small>Si algo es tuyo, elige su producto en la lista. Los demás se quedan fuera.</small><div id="excludedRows"></div></details>' : ""}
    <p id="sum" aria-live="polite"></p>
    ${receipt && native ? `<label class="receipt-toggle"><input type="checkbox" id="ticketCatalog" ${ticket.online ? "checked" : ""}>Buscar fotos y descripciones al guardar</label>
      <small>Solo se consultan los códigos válidos seleccionados en UPCitemdb y Open Food Facts. El ticket se queda en el dispositivo.</small>` : ""}
    ${receipt ? '<button class="secondary-btn" id="backTicket">Corregir lectura</button>' : ""}
    <button id="finish" class="primary-btn">${personal ? "Guardar mi compra" : "Guardar compra"}</button>
    <small id="ticketProgress" role="status"></small>
    <button id="skipCatalog" class="secondary-btn" hidden>Guardar sin esperar</button>`,
  );
  const linked = (n) => receipt ? choices[$("match"+n).value] : rows[n].item;
  const skipped = (n) => receipt && $("match"+n).value === "skip";
  function update() {
    let total = 0, missing = 0, omitted = 0, pending = 0;
    const selected = [];
    rows.forEach((r,n) => {
      const item = linked(n), skip = skipped(n), unit = item?.unit || r.unit || "pza";
      const qty = $("qty"+n), cost = $("cost"+n);
      qty.disabled = cost.disabled = skip;
      if (receipt) {
        $("title"+n).hidden = !!item || skip;
        const match = links[n], conflict = !!(item && gtin(r.code) && gtin(item.barcode) &&
          !sameCode(item.barcode, r.code));
        const note = $("linkNote"+n);
        note.textContent = conflict ? "Código distinto. Revisa la presentación o corrige la lectura." :
          item && !match.confirmed ? "Vinculado con " + item.name : "";
        note.hidden = !note.textContent;
        $("hint"+n).hidden = !!item && (!match.confirmed || match.item !== item);
        $("memory"+n).hidden = !walmart || !item || conflict || ticketName(r.text).length < 2 ||
          state.walmartNames.some((a) => a.key === productIdentity(item) && ticketName(a.label) === ticketName(r.text));
      }
      $("unit"+n).textContent = "Cantidad · " + unit;
      $("each"+n).textContent = !skip && +cost.value && +qty.value > 0 ?
        cash(Math.round(cents(cost.value) / +qty.value)) + " por " + unit : "";
      if (personal) {
        const review = skip && links[n].level !== "none";
        if (review) pending++;
        const group = $(review ? "suggestedRows" : skip ? "excludedRows" : "includedRows"), card = $("purchase"+n);
        if (card.parentElement !== group) group.append(card);
        card.classList.toggle("omitted", skip);
      }
      if (skip) { omitted++; return; }
      selected.push({ qty: +qty.value, unit });
      total += cents(cost.value);
      if (!+cost.value) missing++;
    });
    if (personal) {
      $("suggested").hidden = !pending;
      $("suggestedCount").textContent = "Por confirmar · " + pending;
      $("excluded").hidden = omitted === pending;
      $("excludedCount").textContent = "Fuera de mi compra · " + (omitted - pending);
      $("finish").disabled = !selected.length;
      $("sum").textContent = selected.length ? "Mi parte · " + cash(total) + " · " + countLabel(selected) :
        !choices.length ? "Tu lista está vacía. Agrega tus productos antes de leer un ticket familiar." :
        pending ? "Confirma al menos un producto para guardar tu compra." :
        "Sin coincidencias. Abre «Fuera de mi compra» para vincular tus productos o vuelve a corregir la lectura.";
    } else $("sum").textContent = "Productos " + cash(total) + " · " + missing + " sin precio";
    if (printedSubtotal !== null) {
      const full = rows.reduce((sum, r) => sum + cents(r.amount), 0);
      const split = personal && (omitted || rows.some((r,n) => +$("qty"+n).value !== r.qty));
      if (split) $("sum").textContent += " · Subtotal familiar " + cash(printedSubtotal) +
        (full !== printedSubtotal ? ". Revisa la lectura y los descuentos del ticket." : "");
      else $("sum").textContent += printedSubtotal === total ? " · Coincide con el subtotal" :
        ". El ticket indica " + cash(printedSubtotal) + " de subtotal. Revisa las líneas y descuentos.";
      $("sum").style.color = printedSubtotal === (split ? full : total) ? "var(--accent)" : "var(--amber)";
    }
  }
  rows.forEach((r,n) => {
    const cost = $("cost"+n);
    let edited = false;
    cost.oninput = () => { edited = true; update(); };
    $("qty"+n).oninput = () => {
      if (personal && !edited)
        cost.value = Math.round(cents(r.amount) * +$("qty"+n).value / r.qty) / 100 || "";
      if (!receipt && !edited && r.item.priceMode === "unit" && r.item.price)
        cost.value = cents(r.item.price * +$("qty"+n).value) / 100 || "";
      update();
    };
    if (receipt) {
      const select = $("match"+n);
      function setShare() {
        const share = receiptShare(r, linked(n));
        $("qty"+n).value = share.qty;
        cost.value = share.amount;
        edited = false;
      }
      if (personal) setShare();
      select.onchange = () => { if (personal) setShare(); update(); };
    }
  });
  if (receipt) {
    $("backTicket").onclick = () => receiptReview(ticket.text, personal, $("ticketCatalog")?.checked);
    rows.forEach((r,n) => $("hint"+n).onclick = (event) => {
      if (!event.target.closest("[data-suggest]")) return;
      $("match"+n).value = String(choices.indexOf(links[n].item));
      $("match"+n).onchange();
    });
    $("checkoutStore").oninput = () => {
      const next = isWalmart($("checkoutStore").value);
      if (next === walmart) return;
      walmart = next;
      rows.forEach((r,n) => {
        links[n] = ticketSuggestion(r, choices, state.walmartNames, walmart);
        $("hint"+n).innerHTML = suggestionHTML(links[n], n);
      });
      update();
    };
  }
  update();
  $("finish").onclick = async () => {
    const date = purchaseTime($("checkoutDate").value);
    if (!date) return showToast("Revisa la fecha de compra");
    const bought = [], used = new Set(), learning = [];
    for (const [n,r] of rows.entries()) {
      if (skipped(n)) continue;
      const qty = $("qty"+n), cost = $("cost"+n);
      if (!qty.checkValidity() || !cost.checkValidity() || (receipt && !+cost.value))
        return showToast("Revisa las cantidades y los totales");
      const source = linked(n);
      let item;
      if (source) item = { ...source, barcode: source.barcode || gtin(r.code) };
      else {
        const name = $("title"+n).value.trim();
        if (!textOK(name)) return showToast("Revisa el nombre del producto");
        const barcode = gtin(r.code);
        if (barcode && list.items.some((i) => sameCode(barcode,i.barcode)))
          return showToast("Vincula el producto que ya tiene ese código");
        item = { ...parseQuickText(name), id: uid("it"), name, unit: r.unit || "pza", barcode,
          note: "", urgent: false, habitual: true, createdAt: Date.now() };
      }
      if (used.has(item.id)) return showToast("Hay dos líneas vinculadas al mismo producto. Combínalas o elige otra opción.");
      used.add(item.id);
      Object.assign(item, { qty: +qty.value, inList: true, checked: true, later: false });
      if (receipt || cents(cost.value) !== lineCost(item))
        Object.assign(item, { price: +cost.value || "", priceMode: "total" });
      try { validateProduct(item); } catch { return showToast("Revisa los datos del producto"); }
      if (source && receipt) {
        if (gtin(r.code) && gtin(source.barcode) && !sameCode(r.code,source.barcode))
          return showToast("El código no coincide con " + source.name + ". Corrige la lectura o elige otra ficha.");
        if (!source.barcode && item.barcode && [...list.items, ...bought].some((i) => sameCode(i.barcode, item.barcode)))
          return showToast("Ese código ya tiene una ficha. Revisa el producto vinculado.");
        learning.push({ source, item, label: !$("memory"+n).hidden && $("learn"+n).checked ? r.text : "" });
      }
      bought.push(item);
    }
    if (!bought.length) return showToast("Selecciona al menos un producto");
    const branch = $("checkoutStore").value.trim();
    if (receipt) {
      const progress = $("ticketProgress");
      $("popup").querySelectorAll("input, select, button:not([data-action=close]):not(#skipCatalog)").forEach((el) => el.disabled = true);
      await receiptProducts(bought, $("ticketCatalog")?.checked, progress, $("skipCatalog"));
      if (!scanOpen(progress) || currentList() !== list) return;
    }
    const h = purchase({ ...list, items: bought }, branch, uid("purchase"), date);
    for (const { source, item, label } of learning) {
      moveWalmartNames(state, source, item);
      if (label && isWalmart(branch)) rememberWalmart(state.walmartNames, item, label);
    }
    if (receipt) Object.assign(h, { fromReceipt: true, listOnly: personal });
    list.store = branch;
    state.history.unshift(h);
    state.history.sort((a,b) => b.date - a.date);
    for (const i of bought) {
      i.inList = i.checked = false;
      const idx = list.items.findIndex((old) => old.id === i.id);
      if (idx === -1) list.items.push(i);
      else list.items[idx] = i;
    }
    list.items = list.items.filter((i) => !used.has(i.id) || i.habitual);
    if (!receipt) list.items.forEach((i) => (i.later = false));
    closeModal("popup");
    go("home");
    haptic(14);
    await persistNow();
    if (!dirty && !saving && state.activeTab === "home" && state.history.includes(h))
      showToast("Compra guardada · " + cash(h.total), "Historial", historyView);
  };
}
function countLabel(items) {
  const { count, units } = purchaseCount(items);
  return count + (count === 1 ? " producto" : " productos") + (count ? " · " : "") +
    units.map(([unit, qty]) => formatQty(qty, unit)).join(" + ");
}
function historyView(personal = false) {
  $("toast").classList.remove("show");
  const all = personal ? personalWalmart(state.history) : state.history,
    month = (d) => new Date(d).toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  const periods = new Map();
  for (const h of all) {
    const title = month(h.date);
    if (!periods.has(title)) periods.set(title, { total: 0, stores: new Map() });
    const period = periods.get(title);
    period.total += h.total;
    period.stores.set(h.store, (period.stores.get(h.store) || 0) + h.total);
  }
  const total = periods.get(month(Date.now()))?.total || 0;
  const breakdown = [...periods]
    .map(
      ([period, info]) =>
        row(esc(period), cash(info.total)) +
        [...info.stores]
          .map(([store, n]) => row("<small>" + esc(store) + "</small>", "<small>" + cash(n) + "</small>"))
          .join(""),
    )
    .join("");
  popup(
    "Historial",
    `<div class="scan-pair"><button id="allHistory" class="${personal ? "secondary" : "primary"}-btn">Todas</button>
    <button id="myWalmart" class="${personal ? "primary" : "secondary"}-btn">Mi Walmart</button></div>
    ${personal ? "<small>Compras de Walmart finalizadas desde tus listas y tickets guardados con «Solo mi lista».</small>" : actions("compare", "Comparar precios por tienda")}
    <div class="budget">${row("Este mes", `<b>${cash(total)}</b>`)}
    ${personal ? row(all.length + (all.length === 1 ? " compra" : " compras") + " en total", "<b>" + cash(all.reduce((s,h) => s+h.total, 0)) + "</b>") : ""}
    ${all.length >= 2 ? row("<span>Frente a la compra anterior</span>", "<b>" + cash(all[0].total - all[1].total) + "</b>") : ""}</div>
    ${breakdown ? `<details><summary>Gastos por mes y tienda</summary>${breakdown}</details>` : ""}
    ${
      all
        .map(
          (
            h,
          ) => `<details class="visit"><summary>${esc(h.store)} · ${cash(h.total)}<small>${dateLabel(h.date)} · ${esc(h.name)}${h.fromReceipt ? " · Ticket" : ""}</small>
      <small>${esc(countLabel(h.items))}${h.items.some((i) => !i.price) ? " · Faltan precios" : ""}</small></summary>
      ${h.items.map((i) => row(getItemPhotoSrc(i) ? renderMedia(i, getSection(i.sectionId)) : "", label(esc(i.name), esc(formatQty(i.qty, i.unit)) +
        (i.price ? " · " + cash(Math.round(lineCost(i)/i.qty)) + " por " + esc(i.unit) : "") +
        (i.barcode ? " · " + esc(i.barcode) : "") +
        (i.description ? "<br>" + esc(i.description) : "")), i.price ? cash(lineCost(i)) : "Sin precio")).join("")}
      <button class="secondary-btn" data-repeat="${h.id}">Repetir en ${esc(currentList().name)}</button></details>`,
        )
        .join("") || "<p>Aún no hay compras registradas.</p>"
    }`,
  );
  $("myWalmart").onclick = () => historyView(true);
  $("allHistory").onclick = () => historyView(false);
}
function showPrices() {
  const data = prices(state.history, { ...draftItem, name: $("fName").value, note: $("fNote").value, barcode: $("barcode").value });
  $("previousPrice").textContent = data.length
    ? "Último precio por " +
      draftItem.unit +
      " · " +
      data.map((p) => p.store + " " + cash(p.price) + " (" + dateLabel(p.date) + ")").join(" · ")
    : "";
}
$("fName").addEventListener("input", showPrices);
$("barcode").oninput = showPrices;
$("fNote").addEventListener("input", showPrices);

let sentTheme;
function updateAppearance() {
  if (native && sentTheme !== state.theme) {
    sentTheme = state.theme;
    rpc("appearance", { theme: state.theme }).catch(() => {
      sentTheme = null;
    });
  }
  const html = document.documentElement;
  html.dataset.theme =
    state.theme === "auto"
      ? matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark"
      : state.theme;
  html.classList.toggle("large", !!state.large);
  html.classList.toggle("still", !!state.still);
}
matchMedia("(prefers-color-scheme: light)").addEventListener("change", updateAppearance);
function bindPreferences() {
  const toggle = (k, title) =>
    row(
      `<label for="${k}">${title}</label>`,
      `<input id="${k}" data-pref="${k}" type="checkbox" ${state[k] ? "checked" : ""}>`,
    );
  $("mainContent").insertAdjacentHTML(
    "afterbegin",
    `<section class="panel prefs">
    ${row('<label for="theme">Tema</label>', `<select class="input" id="theme"><option value="auto">Sistema</option><option value="dark">Oscuro</option><option value="light">Claro</option><option value="oled">Negro OLED</option></select>`)}
    ${toggle("large", "Texto grande")}${toggle("still", "Reducir movimiento")}${toggle("startList", "Abrir en Comprar")}
    ${native ? row("Icono", actions("icon", "Cambiar icono")) : ""}
    ${row(actions("recover", "Copia anterior"), actions("sharing", "Compartir lista"))}</section>`,
  );
  $("theme").value = state.theme;
  $("theme").onchange = () => {
    state.theme = $("theme").value;
    updateAppearance();
    scheduleSave();
  };
  document.querySelectorAll("[data-pref]").forEach(
    (x) =>
      (x.onchange = () => {
        state[x.id] = x.checked;
        updateAppearance();
        scheduleSave();
      }),
  );
  const rows = [...document.querySelectorAll(".sec-manage-row")];
  let source = -1;
  function move(to) {
    if (source < 0 || to < 0 || source === to) return;
    state.sections.splice(to, 0, state.sections.splice(source, 1)[0]);
    scheduleSave();
    renderAll();
  }
  rows.forEach((r, n) => {
    r.draggable = true;
    r.ondragstart = (e) => {
      source = n;
      e.dataTransfer.setData("text/plain", String(n));
    };
    r.ondragover = (e) => e.preventDefault();
    r.ondrop = (e) => {
      e.preventDefault();
      move(n);
    };
    const grip = r.querySelector(".sec-emoji-box");
    grip.onpointerdown = (e) => {
      source = n;
      grip.setPointerCapture(e.pointerId);
    };
    grip.onpointerup = (e) =>
      move(rows.indexOf(document.elementFromPoint(e.clientX, e.clientY)?.closest(".sec-manage-row")));
  });
}
function bindGestures(container) {
  for (const card of container.querySelectorAll("[data-edit]")) {
    const item = state.items.find((i) => i.id === card.dataset.edit);
    let x, y, hold, consumed;
    card.tabIndex = 0;
    card.onkeydown = (e) => {
      if (e.target === card && e.key === "Enter") openItemSheet(item.id);
    };
    const menu = () => {
      consumed = true;
      haptic(10);
      popup(
        item.name,
        row(actions("edit", "Editar"), actions("postpone", item.later ? "Recuperar" : "Posponer")) +
          `<p>Copiar a otra lista</p>${
            state.lists
              .filter((l) => l !== currentList())
              .map((l) => `<button class="secondary-btn" data-copy="${l.id}">${esc(l.name)}</button>`)
              .join("") || "<small>Crea otra lista en Inicio.</small>"
          }`,
      );
      document.querySelector('[data-action="edit"]').onclick = () => {
        closeModal("popup");
        openItemSheet(item.id);
      };
      document.querySelector('[data-action="postpone"]').onclick = () => {
        closeModal("popup");
        defer();
      };
      document.querySelectorAll("[data-copy]").forEach(
        (b) =>
          (b.onclick = () => {
            const l = state.lists.find((l) => l.id === b.dataset.copy);
            const match = l.items.find((i) => productIdentity(item) === productIdentity(i));
            if (match) Object.assign(match, { inList: true, checked: false, later: false });
            else l.items.push({ ...item, id: uid("it"), inList: true, checked: false, later: false });
            closeModal("popup");
            scheduleSave();
            showToast("Agregado a " + l.name);
          }),
      );
    };
    const defer = () => {
      if (!item.inList) return showToast("Primero añade el producto");
      item.checked = false;
      item.later = !item.later;
      scheduleSave();
      renderAll();
      showToast(item.later ? "Pospuesto en modo supermercado" : "Recuperado");
    };
    card.onpointerdown = (e) => {
      consumed = false;
      x = null;
      if (e.target.closest("button")) return;
      x = e.clientX;
      y = e.clientY;
      hold = setTimeout(menu, 550);
    };
    card.onpointermove = (e) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 10) clearTimeout(hold);
    };
    card.onpointercancel = () => {
      clearTimeout(hold);
      x = null;
    };
    card.onpointerup = (e) => {
      clearTimeout(hold);
      if (
        x == null ||
        consumed ||
        state.activeTab !== "list" ||
        Math.abs(e.clientY - y) > 45 ||
        Math.abs(e.clientX - x) < 55
      )
        return;
      consumed = true;
      if (e.clientX > x) card.querySelector("[data-check]").click();
      else defer();
    };
    card.addEventListener(
      "click",
      (e) => {
        if (consumed && !e.target.closest("button")) e.stopImmediatePropagation();
      },
      true,
    );
  }
}
function capture(op, onResult, input = $("visionInput")) {
  const owner = $("popup").firstElementChild.firstElementChild;
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    input.value = "";
    try {
      const img = await loadImageFromBlob(f),
        c = document.createElement("canvas"),
        scale = Math.min(1, (op === "receipt" ? 3200 : 2000) / Math.max(img.width, img.height));
      c.width = img.width * scale;
      c.height = img.height * scale;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const payload = { image: c.toDataURL("image/jpeg", 0.92).split(",")[1] };
      const result = op === "label" ? await Promise.all([
        rpc("scan", payload).catch(() => []), rpc("shelf", payload).catch(() => ""),
      ]) : await rpc(op, payload);
      if (owner === $("popup").firstElementChild.firstElementChild && $("popup").classList.contains("open")) onResult(result);
    } catch {
      showToast("No se pudo leer. Prueba con más luz.");
    }
  };
  input.click();
}
function receiptReview(text = "", listOnly, online) {
  $("toast").classList.remove("show");
  popup("Revisar ticket",
    `<p>Fotografía el texto completo, con tienda, productos e importes. También puedes usar una captura o escribir las líneas.</p>
    ${native ? '<div class="scan-pair"><button class="secondary-btn" id="receiptCamera">Tomar foto</button><button class="secondary-btn" id="receiptFile">Elegir foto</button></div>' : ""}
    <textarea class="input" id="ticket" rows="8" placeholder="CREMA 4.98&#10;PAN 2.50">${esc(text)}</textarea>
    <small>Revisa el subtotal de productos. Los impuestos, cupones y pagos se excluyen. Corrige los descuentos o artículos a granel antes de guardar.</small>
    <label class="receipt-toggle"><input type="checkbox" id="onlyList">Solo mi lista · ${esc(currentList().name)}</label>
    <small>Con el filtro activo solo se suman tus productos vinculados. En Walmart puedes recordar sus abreviaturas. Guarda la compra una sola vez, aquí o desde el carrito.</small>
    <p id="preview" aria-live="polite"></p><button class="primary-btn" id="accept">Revisar compra</button>`);
  const ticket = $("ticket");
  const scope = $("onlyList");
  scope.onchange = () => { listOnly = scope.checked; };
  try { online ??= localStorage.getItem("cesta-online-products") !== "off"; } catch {}
  const review = () => receiptRows(ticket.value);
  ticket.oninput = () => {
    scope.checked = listOnly ?? true;
    const rows = review();
    $("preview").textContent = rows.length ?
      "Ticket completo · " + rows.length + " productos · " + cash(rows.reduce((a,r) => a + cents(r.amount), 0)) : "Sin importes reconocidos";
  };
  ticket.oninput();
  if (native) {
    const read = (input) => capture("receipt", (value) => {
      if (!value.trim()) return showToast("No se leyó el ticket");
      ticket.value = value;
      ticket.oninput();
    }, input);
    $("receiptCamera").onclick = () => read();
    $("receiptFile").onclick = () => read($("scanGallery"));
  }
  $("accept").onclick = () => {
    const rows = review();
    if (!rows.length) return showToast("Revisa el texto");
    checkout({ ...receiptInfo(ticket.value), rows, text: ticket.value, listOnly: scope.checked, online });
  };
}
$("readCode").onclick = () => scanMenu();
async function dictate() {
  if (!native) {
    $("quickAddInput").focus();
    return showToast("Usa el micrófono del teclado");
  }
  try {
    const value = await rpc("dictate");
    if ($("quickAddInput")) $("quickAddInput").value = value;
  } catch {
    showToast("Dictado local no disponible. Usa el micrófono del teclado.");
  }
}
async function processShortcut() {
  if (!native || !ready || document.querySelector(".backdrop.open")) return;
  const text = await rpc("shortcut").catch(() => "");
  if (text) {
    go("list");
    quickAdd(text);
  }
}
window.addEventListener("focus", processShortcut);
const handlers = {
  open: () => go("list"),
  newList: () => editList(),
  editList: () => editList(currentList()),
  restock: () => {
    suggest(state).forEach(({ i }) => activate(i));
    go("list");
  },
  compare: comparePrices,
  history: historyView,
  personalProducts: () => showPersonalCatalog(),
  checkout,
  close: () => closeModal("popup"),
  market: () => {
    setMarket(!market);
    state.activeSection = "all";
    searchQuery = $("searchInput").value = "";
    state.onlyUrgent = false;
    renderAll();
    window.scrollTo(0, 0);
  },
  resume: () => {
    state.items.forEach((i) => (i.later = false));
    scheduleSave();
    renderAll();
  },
  scan: () => scanMenu(),
  receipt: () => receiptReview(),
  voice: dictate,
  icon: () => rpc("icon").catch(() => showToast("Icono no disponible en esta instalación")),
  recover: recoverPrevious,
  sharing: () => shareMenu(),
  importList: () => $("importJsonInput").click(),
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || !ready) return;
  const d = b.dataset;
  if (d.action && hasKey(handlers, d.action)) handlers[d.action]();
  if (d.list) go("list", d.list);
  if (d.manage) editList(state.lists.find((l) => l.id === d.manage));
  if (d.add) {
    activate(state.items.find((i) => i.id === d.add));
    scheduleSave();
    renderAll();
    haptic(8);
  }
  if (d.repeat) {
    for (const x of state.history.find((h) => h.id === d.repeat).items) {
      const match = state.items.find(
        (i) => productIdentity(i) === productIdentity(x),
      );
      if (match?.inList) continue;
      activate(match || { ...x, sectionId: getSection(x.sectionId).id });
    }
    closeModal("popup");
    go("list");
  }
});

function comparePrices() {
  const unique = new Map();
  for (const visit of state.history)
    for (const i of visit.items) {
      if (!i.price) continue;
      const key = productIdentity(i);
      if (!unique.has(key)) unique.set(key, i);
    }
  popup(
    "Precios por tienda",
    actions("history", "Volver al historial", "text-action") +
      "<small>Último precio por unidad registrado en cada tienda, de menor a mayor.</small>" +
      '<input id="compareFilter" type="search" class="input" placeholder="Buscar producto">' +
      ([...unique.values()]
        .map((i) => {
          const rows = prices(state.history, i).sort((a, b) => a.price - b.price);
          return (
            '<section class="priceHistory"><h3>' +
            esc([i.name, state.presentations.find((p) => p.key === productIdentity(i))?.label,
              i.barcode || i.note].filter(Boolean).join(" · ")) +
            " · " +
            esc(i.unit) +
            "</h3>" +
            rows
              .map((r) =>
                row(esc(r.store), "<small><b>" + cash(r.price) + "</b> · " + dateLabel(r.date) + "</small>"),
              )
              .join("") +
            "</section>"
          );
        })
        .join("") || "<p>Registra precios al finalizar una compra.</p>"),
  );
  $("compareFilter").oninput = (e) =>
    document.querySelectorAll(".priceHistory").forEach((el) => {
      el.style.display = norm(el.querySelector("h3").textContent).includes(norm(e.target.value))
        ? "grid"
        : "none";
    });
}
