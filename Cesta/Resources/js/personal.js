"use strict";

// Keep learned names out of list items. They belong to the device, even when
// a list is shared, and a purchase is an immutable record of its own day.
function productIdentity(item) {
  const code = gtin(item.barcode) || item.barcode;
  return JSON.stringify(code ? ["code", code, item.unit] :
    ["name", norm(item.name), item.unit, norm(item.note)]);
}

const ticketName = (text) => norm(text).replace(/[^a-z0-9]+/g, " ").trim();
function rememberWalmart(names, item, label) {
  const key = productIdentity(item), token = ticketName(label);
  if (!textOK(label) || !/[a-z]/.test(token) || token.length < 2 ||
      names.some((a) => a.key === key && ticketName(a.label) === token)) return false;
  names.push({ key, label: label.trim() });
  return true;
}

// Keep previously confirmed spellings when a generic entry acquires its first UPC.
function moveWalmartNames(s, before, after) {
  if (!before || before.barcode || !after.barcode) return;
  const old = productIdentity(before), names = s.walmartNames;
  const presentation = s.presentations.find((p) => p.key === old);
  if (presentation && !s.presentations.some((p) => p.key === productIdentity(after)))
    presentation.key = productIdentity(after);
  for (let i = names.length - 1; i >= 0; i--) {
    if (names[i].key !== old) continue;
    const [a] = names.splice(i, 1);
    rememberWalmart(names, after, a.label);
  }
}

// Category and brand words are hints only and always require confirmation.
const shoppingTerms = [
  /\b(creamers?|crmr|crmer|crmrfr|crema (para |de )?(el )?cafe|coffee mate|coffeemate|fr van crm|van crm|cf crm)\b/,
  /\b(toothpaste|tooth paste|pasta (de |para |para los )?(dientes|dental)|clgt|colgate|t pst)\b/,
  /\b(jabon|jabones|soap|body wash|bd wsh|dove bw|gel de bano)\b/,
  /\b(shampoo|shamp|champu)\b/, /\b(pan|bread|brd)\b/,
  /\b(detergent|detergente|lndry det|laundry det)\b/,
  /\b(leche|milk|mlk)\b/, /\b(queso|cheese|chse)\b/,
  /\b(huevos?|eggs?)\b/, /\b(papitas|papas fritas|chips|lays classic)\b/,
  /\b(cereal(es)?|crl|cheerios|corn flakes)\b/,
  /\b(aceite|oil)\b/, /\b(galletas?|cookies?|crackers?)\b/,
  /\b(azucar|sugar)\b/, /\b(arroz|rice)\b/, /\b(agua|water|wtr)\b/,
  /\b(pollo|chicken|chkn)\b/, /\b(carne molida|ground beef|grnd beef)\b/,
  /\b(mantequilla|butter)\b/, /\b(yogur|yogurt|ygrt)\b/,
  /\b(platano[s]?|bananas?)\b/, /\b(manzanas?|apples?)\b/,
  /\b(papel higienico|toilet paper|bath tissue)\b/, /\b(cafe|coffee)\b/,
];
function similarTicketName(a, b) {
  const left = ticketName(a), right = ticketName(b);
  const category = shoppingTerms.findIndex((pattern) => pattern.test(left));
  const other = shoppingTerms.findIndex((pattern) => pattern.test(right));
  if (category !== -1 || other !== -1) return category !== -1 && category === other;
  const tokens = right.split(" ");
  return left.split(" ").some((word) => word.length >= 5 && !/^\d+$/.test(word) &&
    tokens.some((token) => token.length >= 5 && (token.startsWith(word) || word.startsWith(token))));
}

function ticketSuggestion(line, candidates, names, walmart) {
  const basic = receiptMatch(line, candidates);
  if (basic?.confirmed && line.code) {
    return { item: basic.item, confirmed: true, level: "high", reason: "Código exacto" };
  }
  const medium = (item, reason) => ({ item, confirmed: false, level: "medium", reason });
  const ambiguous = { level: "review", reason: "Varias presentaciones posibles. Elige la correcta." };
  if (basic?.item.barcode && line.code) return gtin(line.code) ?
    { level: "review", reason: "Código distinto. Revisa la presentación." } : medium(basic.item, "Código parcial");
  // Never let a name silently override an incompatible identifier.
  const eligible = candidates.filter((p) => !gtin(line.code) || !p.barcode);
  const keys = new Set(walmart ? names.filter((a) => ticketName(a.label) === ticketName(line.text))
    .map((a) => a.key) : []);
  const learned = eligible.filter((i) => keys.has(productIdentity(i)));
  if (keys.size) {
    if (!learned.length) return { level: "none", reason: "Sin ficha compatible en esta lista" };
    if (learned.length > 1 || keys.size > 1) return ambiguous;
    if (basic && basic.item !== learned[0]) return ambiguous;
    return medium(learned[0], "Abreviatura aprendida");
  }
  if (basic) return medium(basic.item, "Nombre coincidente");
  const exact = eligible.filter((i) => ticketName(i.name) === ticketName(line.text));
  if (exact.length > 1) return ambiguous;
  if (exact.length === 1) return medium(exact[0], "Nombre coincidente");
  const similar = eligible.filter((i) => similarTicketName(line.text, i.name));
  if (similar.length > 1) return ambiguous;
  if (similar.length === 1) return { item: similar[0], confirmed: false, level: "low", reason: "Nombre parecido" };
  return { level: "none", reason: "Sin coincidencia" };
}

function personalProducts(s) {
  const entries = new Map();
  function entry(item) {
    const key = productIdentity(item);
    if (!entries.has(key)) entries.set(key, { key, item, visits: [], names: [], labels: new Set() });
    const info = entries.get(key);
    info.labels.add(item.name);
    if (item.photoType !== "emoji" && (!info.photo || item.photoType === "custom" && info.photo.photoType !== "custom"))
      info.photo = item;
    if (!info.description && item.description) info.description = item.description;
    return info;
  }
  for (const list of [listOf(s), ...s.lists.filter((l) => l.id !== s.current)])
    for (const item of list.items) entry(item);
  for (const h of s.history) {
    for (const item of h.items) {
      const visits = entry(item).visits;
      let visit = visits[visits.length-1];
      if (visit?.purchase !== h) {
        visit = { purchase: h, total: 0, qty: 0, priced: true };
        visits.push(visit);
      }
      visit.qty += item.qty;
      visit.total += lineCost(item);
      if (!item.price) visit.priced = false;
    }
  }
  for (const a of s.walmartNames) entries.get(a.key)?.names.push(a);
  for (const p of s.presentations) {
    const info = entries.get(p.key);
    if (info) info.presentation = p.label;
  }
  for (const info of entries.values()) {
    info.visits.sort((a,b) => b.purchase.date - a.purchase.date);
    const days = [...new Set(info.visits.map((v) => localDay(new Date(v.purchase.date))))];
    info.interval = days.length < 2 ? null :
      Math.round((Date.parse(days[0]) - Date.parse(days[days.length-1])) / 86400000 / (days.length-1));
  }
  return [...entries.values()].sort((a,b) =>
    (b.visits[0]?.purchase.date || 0) - (a.visits[0]?.purchase.date || 0) ||
    a.item.name.localeCompare(b.item.name, "es"));
}

function showPersonalCatalog(query = "", selectedKey = "") {
  $("toast").classList.remove("show");
  const entries = personalProducts(state);
  const title = (info) => info.presentation || info.item.note || info.item.barcode || info.item.unit;
  const hero = (info) => renderMedia(info.photo || info.item, getSection(info.item.sectionId));
  popup("Mi catálogo", `<small>Los productos de tus listas y compras. Abre una ficha para ver precios y enseñarle a Cesta cómo aparece en Walmart.</small>
    <input class="input" id="findProduct" type="search" placeholder="Nombre, abreviatura o código" aria-label="Buscar en mi catálogo">
    <small id="foundProducts" role="status"></small><div id="productResults"></div>`);
  const field = $("findProduct");
  function results() {
    const text = ticketName(field.value);
    const rows = [];
    entries.forEach((info, index) => {
      const terms = [...info.labels, ...info.names.map((a) => a.label), title(info), info.item.barcode];
      if (text && !terms.some((name) => ticketName(name).includes(text))) return;
      const last = info.visits.find((v) => v.priced);
      rows.push(`<button type="button" class="product-card" data-product="${index}">
        ${hero(info)}${label(esc(info.item.name), esc(title(info)) +
        (info.names.length ? "<br>Walmart · " + esc(info.names[0].label) : ""))}
        <span>${last ? cash(Math.round(last.total / last.qty)) + "<small>por " + esc(info.item.unit) + "</small>" : "›"}</span></button>`);
    });
    $("foundProducts").textContent = rows.length ? rows.length + (rows.length === 1 ? " producto" : " productos") :
      "Sin resultados. Agrega productos a tu lista o prueba otro nombre.";
    $("productResults").innerHTML = rows.join("");
  }
  field.value = query;
  field.oninput = results;
  results();
  $("productResults").onclick = (event) => {
    const button = event.target.closest("[data-product]");
    if (button) detail(entries[Number(button.dataset.product)]);
  };
  const selected = entries.find((info) => info.key === selectedKey);
  if (selected) detail(selected);
  function detail(info) {
    const { item, key, visits, interval, names } = info;
    const existing = state.items.find((x) => productIdentity(x) === key || sameCode(item.barcode,x.barcode));
    const variants = entries.filter((other) => other !== info &&
      (norm(other.item.name) === norm(item.name) || similarTicketName(other.item.name, item.name)));
    const namesElsewhere = new Set(state.walmartNames.filter((a) => a.key !== key).map((a) => ticketName(a.label)));
    const aliases = [...info.labels].filter((name) => name !== item.name);
    const last = visits.find((v) => v.priced);
    popup("Ficha de producto", `<button id="catalogBack" class="text-action">‹ Mi catálogo</button>
      <div class="product-intro">${hero(info)}${label(esc(item.name), esc([info.presentation, item.barcode || "Sin código", item.unit].filter(Boolean).join(" · ")))}</div>
      ${info.description ? "<p>" + esc(info.description) + "</p>" : ""}
      ${aliases.length ? "<small>Otros nombres · " + esc(aliases.join(" · ")) + "</small>" : ""}
      <button id="catalogAdd" class="primary-btn">${existing?.inList ? "Ver en mi lista" : "Agregar a " + esc(currentList().name)}</button>
      <div class="budget">${row("Compras", "<b>" + visits.length + "</b>")}
        ${last ? row("Último precio por " + esc(item.unit), "<b>" + cash(Math.round(last.total/last.qty)) + "</b>") : ""}
        ${interval ? `<small>En promedio, cada ${interval} ${interval === 1 ? "día" : "días"}</small>` : "<small>La frecuencia aparece al comprar en dos días distintos.</small>"}
      </div>
      <div class="name-panel"><strong>Abreviaturas de Walmart</strong>
        <small>Si el ticket trae esta abreviatura sin código exacto, Cesta te pedirá confirmar la ficha en tu lista.</small>
        ${names.map((a,n) => row(label(esc(a.label), namesElsewhere.has(ticketName(a.label)) ? "También en otra ficha · Requiere revisión" : "Aprendida"),
          `<button class="text-action" data-forget="${n}">Olvidar</button>`)).join("")}
        <div class="line"><input class="input" id="newAlias" maxlength="120" placeholder="Ej. GV FR VAN CRM" aria-label="Abreviatura del ticket"><button class="text-action" id="saveAlias">Añadir</button></div>
        <small id="nameStatus" role="status"></small>
      </div>
      <details><summary>Presentación · ${esc(info.presentation || "Añadir sabor o tamaño")}</summary>
        <input class="input" id="packageLabel" maxlength="120" value="${esc(info.presentation)}" placeholder="Vainilla francesa · 32 fl oz" aria-label="Presentación">
        <button class="secondary-btn" id="savePackage">Guardar presentación</button></details>
      ${variants.length ? `<details><summary>Productos similares · ${variants.length}</summary>${variants.map((v,i) =>
        `<button class="secondary-btn" data-variant="${i}">${esc(v.item.name)} · ${esc(title(v))}</button>`).join("")}</details>` : ""}
      ${visits.length ? `<details open><summary>Historial de precios</summary>
        ${visits.map((v) => row(label(esc(v.purchase.store), dateLabel(v.purchase.date) + " · " + esc(formatQty(v.qty,item.unit))),
          v.priced ? label(cash(Math.round(v.total/v.qty)) + "/" + esc(item.unit), "Total " + cash(v.total)) : "Sin precio")).join("")}</details>` : ""}`);
    const reopen = () => {
      scheduleSave();
      showPersonalCatalog(field.value, key);
    };
    $("catalogBack").onclick = () => showPersonalCatalog(field.value);
    $("savePackage").onclick = () => {
      const value = $("packageLabel").value.trim();
      state.presentations = state.presentations.filter((p) => p.key !== key);
      if (value) state.presentations.push({ key, label: value });
      reopen();
    };
    $("saveAlias").onclick = () => {
      if (!rememberWalmart(state.walmartNames, item, $("newAlias").value)) {
        $("nameStatus").textContent = "Escribe un nombre de ticket diferente, con al menos dos caracteres y una letra.";
        return;
      }
      reopen();
    };
    document.querySelectorAll("[data-forget]").forEach((b) => b.onclick = () => {
      state.walmartNames = state.walmartNames.filter((a) => a !== names[Number(b.dataset.forget)]);
      reopen();
    });
    document.querySelectorAll("[data-variant]").forEach((b) => b.onclick = () => detail(variants[Number(b.dataset.variant)]));
    $("catalogAdd").onclick = () => {
      if (!existing?.inList) {
        const next = activate(existing || { ...item, sectionId: getSection(item.sectionId).id, habitual: true });
        next.price = "";
        next.priceMode = "unit";
        next.qty = 1;
      }
      closeModal("popup");
      go("list");
    };
  }
}
