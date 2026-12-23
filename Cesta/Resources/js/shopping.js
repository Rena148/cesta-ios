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
    return `<small>Desliza a la derecha para marcar o a la izquierda para posponer.</small>${l.items.some((i) => i.later) ? actions("resume", "Ver pospuestos", "text-action") : ""}`;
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
function addText(raw, price, checked = false) {
  const parsed = parseQuickText(raw);
  requireValid(parsed.qty >= 0.001 && parsed.qty <= 1e6 && textOK(parsed.name));
  const match = catalog().find(
    (i) => norm(i.name) === norm(parsed.name) && (i.unit === parsed.unit || !/^\d/.test(raw)),
  );
  const existing = match && state.items.includes(match) && match.inList;
  if (existing && price === undefined) {
    if (match.qty + parsed.qty > 1e6) throw Error();
    match.qty = Math.round((match.qty + parsed.qty) * 1000) / 1000;
    return activate(match);
  }
  const target = activate(
    match || { ...parsed, note: "", price: "", priceMode: "unit", urgent: false, habitual: true },
  );
  if (/^\d/.test(raw)) target.qty = parsed.qty;
  if (price !== undefined) Object.assign(target, { price, priceMode: "total", checked });
  return target;
}
function quickAdd(raw) {
  const lines = raw
    .split(/(?:,(?!\d)\s*|;\s*|\n+)/)
    .map((s) => s.trim())
    .filter(Boolean);
  const before = JSON.stringify(state.items);
  try {
    requireValid(lines.length);
    const added = lines.map((x) => addText(x));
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
function checkout() {
  const l = currentList(),
    items = live(l).filter((i) => i.checked);
  if (!items.length) return showToast("Primero marca los productos del carrito");
  popup(
    "Finalizar compra",
    `<label>Tienda<input class="input" id="checkoutStore" maxlength="55" value="${esc(l.store)}"></label>
    <p>Revisa el importe total de cada producto del carrito, incluidos los que estén fuera del filtro.</p>
    ${items.map((i, n) => row(`<label for="cost${n}">${esc(i.name)} · ${esc(formatQty(i.qty, i.unit))}</label>`, `<input class="input amount" id="cost${n}" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" placeholder="Sin precio" value="${lineCost(i) / 100 || ""}">`)).join("")}
    <p id="sum"></p><button id="finish" class="primary-btn">Guardar compra</button>`,
  );
  const inputs = items.map((_, n) => $("cost" + n));
  const update = () => {
    $("sum").textContent =
      `Total ${cash(inputs.reduce((a, x) => a + cents(x.value), 0))} · ${inputs.filter((x) => !+x.value).length} sin precio`;
  };
  inputs.forEach((x) => (x.oninput = update));
  update();
  $("finish").onclick = async () => {
    if (inputs.some((x) => !x.checkValidity())) return showToast("Revisa los precios");
    l.store = $("checkoutStore").value.trim();
    items.forEach((i, n) => {
      const price = +inputs[n].value;
      if (cents(price) !== lineCost(i)) Object.assign(i, { price: price || "", priceMode: "total" });
    });
    const h = purchase(l, l.store, uid("purchase"));
    state.history.unshift(h);
    for (const i of items) {
      i.inList = i.checked = false;
    }
    l.items = l.items.filter((i) => !items.includes(i) || i.habitual);
    l.items.forEach((i) => (i.later = false));
    closeModal("popup");
    go("home");
    haptic(14);
    await persistNow();
    if (!dirty && !saving && state.activeTab === "home" && state.history[0] === h)
      showToast("Compra guardada · " + cash(h.total), "Historial", historyView);
  };
}
function historyView() {
  const all = state.history,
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
    `${actions("compare", "Comparar precios por tienda")}<div class="budget">${row("Este mes", `<b>${cash(total)}</b>`)}
    ${all.length >= 2 ? row("Cambio frente a la compra anterior", cash(all[0].total - all[1].total)) : ""}</div>
    ${breakdown ? `<details><summary>Gastos por mes y tienda</summary>${breakdown}</details>` : ""}
    ${
      all
        .map(
          (
            h,
          ) => `<details class="visit"><summary>${esc(h.store)} · ${cash(h.total)}<small>${dateLabel(h.date)} · ${esc(h.name)}</small></summary>
      ${h.items.map((i) => row(label(esc(i.name), esc(formatQty(i.qty, i.unit))), i.price ? cash(lineCost(i)) : "Sin precio")).join("")}
      <button class="secondary-btn" data-repeat="${h.id}">Repetir en ${esc(currentList().name)}</button></details>`,
        )
        .join("") || "<p>Aún no hay compras registradas.</p>"
    }`,
  );
}
function showPrices() {
  const data = prices(state.history, { ...draftItem, name: $("fName").value, barcode: $("barcode").value });
  $("previousPrice").textContent = data.length
    ? "Último precio por " +
      draftItem.unit +
      " · " +
      data.map((p) => p.store + " " + cash(p.price) + " (" + dateLabel(p.date) + ")").join(" · ")
    : "";
}
$("fName").addEventListener("input", showPrices);
$("barcode").oninput = showPrices;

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
            const match = l.items.find((i) => norm(item.name) === norm(i.name) && i.unit === item.unit);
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
function scanCode(value) {
  const code = value.trim();
  if (!code || !barcodeOK(code)) return showToast("Código no reconocido");
  if ($("itemBackdrop").classList.contains("open")) {
    $("barcode").value = code;
    showPrices();
    return;
  }
  const match = catalog().find((i) => i.barcode === code);
  if (!match) return openItemSheet(null, { barcode: code });
  const item = activate(match);
  scheduleSave();
  renderAll();
  showToast(item.name + " en la lista", "Editar", () => openItemSheet(item.id));
}
function capture(op) {
  const input = $("visionInput");
  if (!native) {
    if (op === "scan") {
      popup(
        "Código de barras",
        '<input class="input" id="manualCode" placeholder="Escribe el código"><button class="primary-btn" id="lookup">Buscar</button>',
      );
      $("lookup").onclick = () => {
        const code = $("manualCode").value;
        closeModal("popup");
        scanCode(code);
      };
    } else receiptReview("");
    return;
  }
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    input.value = "";
    try {
      const img = await loadImageFromBlob(f),
        c = document.createElement("canvas"),
        scale = Math.min(1, 2000 / Math.max(img.width, img.height));
      c.width = img.width * scale;
      c.height = img.height * scale;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const result = await rpc(op, { image: c.toDataURL("image/jpeg", 0.92).split(",")[1] });
      if (op === "scan") scanCode(result);
      else receiptReview(result);
    } catch {
      showToast("No se pudo leer. Prueba con más luz.");
    }
  };
  input.click();
}
function receiptReview(text) {
  popup(
    "Revisar ticket",
    `<p>Deja una línea por producto con su total. Se marcarán en el carrito. Comprueba los importes antes de continuar.</p>
    <textarea class="input" id="ticket" rows="8" placeholder="Leche 28.50">${esc(text)}</textarea><p id="preview"></p><button class="primary-btn" id="accept">Añadir al carrito</button>`,
  );
  const review = () => receiptLines($("ticket").value);
  $("ticket").oninput = () => {
    $("preview").textContent =
      review()
        .map((r) => r.text + " · " + cash(cents(r.amount)))
        .join(" / ") || "Sin importes reconocidos";
  };
  $("ticket").oninput();
  $("accept").onclick = () => {
    const items = review(),
      before = JSON.stringify(state.items);
    if (!items.length) return showToast("Revisa el texto");
    try {
      const processed = new Set();
      for (const r of items) {
        const i = addText(r.text, r.amount, true);
        requireValid(!processed.has(i.id));
        processed.add(i.id);
      }
    } catch {
      state.items = JSON.parse(before);
      return showToast("Combina las líneas repetidas y revisa las cantidades");
    }
    closeModal("popup");
    go("list");
    checkout();
  };
}
$("readCode").onclick = () => capture("scan");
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
  scan: () => capture("scan"),
  receipt: () => capture("receipt"),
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
        (i) => i.id === x.id || (norm(i.name) === norm(x.name) && i.unit === x.unit),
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
      const key = (i.barcode || norm(i.name)) + "-" + i.unit;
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
            esc(i.name) +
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
