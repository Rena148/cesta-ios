"use strict";
const hasKey = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const norm = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
const cents = (value) => Math.round((Number(value) + Number.EPSILON) * 100);
const lineCost = (i) => cents((Number(i.price) || 0) * (i.priceMode === "unit" ? i.qty : 1));
function adjustedQty(value, direction) {
  const current = Number(value) || 0;
  // Preserve thousandths of a kg. Decreasing a small amount must never increase it.
  const next = direction > 0 ? current + 1 : current > 1 ? current - 1 : Math.min(.5, current / 2);
  return Math.min(1e6, Math.max(.001, Math.round(next * 1000) / 1000));
}
const listOf = (s) => s.lists.find((l) => l.id === s.current);
const live = (list) => list.items.filter((i) => i.inList);
const validID = (s) =>
  typeof s === "string" && /^[a-z0-9][a-z0-9_-]{0,90}$/i.test(s) && !(s in Object.prototype);
const barcodeOK = (s) => typeof s === "string" && /^[\w.-]{0,48}$/.test(s);
const textOK = (v, max = 120) => typeof v === "string" && !!v.trim() && v.length <= max;
const validPrice = (n) => Number.isFinite(n) && n >= 0 && n <= 999999999;
const unitMap = {
  kg: "kg",
  kilo: "kg",
  kilos: "kg",
  g: "g",
  gr: "g",
  gramo: "g",
  gramos: "g",
  l: "L",
  lt: "L",
  lts: "L",
  litro: "L",
  litros: "L",
  ml: "ml",
  paq: "paq",
  paquete: "paq",
  paquetes: "paq",
  caja: "caja",
  cajas: "caja",
  pza: "pza",
  pzas: "pza",
  pieza: "pza",
  piezas: "pza",
};
function parseQuantity(raw) {
  const input = raw.trim();
  const m = input.match(/^(\d+(?:[.,]\d+)?)\s*([a-záéíóúñ]+)?\s+(.+)$/i);
  if (m && hasKey(unitMap, m[2]?.toLowerCase())) {
    return {
      qty: Number(m[1].replace(",", ".")),
      unit: unitMap[m[2].toLowerCase()],
      text: m[3].replace(/^de\s+/i, ""),
    };
  }
  const q = input.match(/^(\d+(?:[.,]\d+)?)\s+(?:de\s+)?(.+)$/i);
  return { qty: q ? Number(q[1].replace(",", ".")) : 1, unit: "pza", text: q ? q[2] : input };
}
function totals(list) {
  const sum = { cart: 0, pending: 0, missing: 0, checked: 0, count: 0 };
  for (const i of live(list)) {
    sum.count++;
    if (!i.price) sum.missing++;
    if (i.checked) sum.checked++;
    sum[i.checked ? "cart" : "pending"] += lineCost(i);
  }
  sum.total = sum.cart + sum.pending;
  sum.ratio = list.budget ? sum.cart / list.budget : 0;
  return sum;
}
function requireValid(test) {
  if (!test) throw Error("Datos incompatibles o incompletos");
}
function uniqueRows(rows) {
  requireValid(
    Array.isArray(rows) &&
      rows.every((r) => r && validID(r.id)) &&
      new Set(rows.map((r) => r.id)).size === rows.length,
  );
}
function validateProduct(i) {
  requireValid(typeof (i.description ?? "") === "string" && (i.description || "").length <= 500);
  requireValid(
    textOK(i.name) && Number.isFinite(i.qty) && i.qty > 0 && i.qty <= 1e6 && UNITS.includes(i.unit),
  );
  requireValid(
    Number.isSafeInteger(lineCost(i)) &&
      (i.price === "" || validPrice(i.price)) &&
      ["unit", "total"].includes(i.priceMode),
  );
  requireValid(
    barcodeOK(i.barcode ?? "") && typeof (i.note ?? "") === "string" && (i.note || "").length <= 500,
  );
  requireValid(["checked", "urgent", "habitual", "inList"].every((k) => typeof i[k] === "boolean"));
}
function photoIDs(s) {
  const keys = new Set();
  for (const l of [...s.lists, ...s.history])
    for (const i of l.items) {
      if (i.photoType === "custom") keys.add(i.photoRef);
      if (i.origPhotoRef) keys.add(i.origPhotoRef);
    }
  return [...keys];
}
function upgrade(input, photos = {}) {
  requireValid(input && [undefined, 7, 8].includes(input.version));
  const s = { ...input };
  s.walmartNames ??= [];
  s.presentations ??= [];
  for (const records of [s.walmartNames, s.presentations])
    requireValid(Array.isArray(records) && records.every((entry) =>
      entry && textOK(entry.key, 4096) && textOK(entry.label, 120)));
  if (s.version !== 8) {
    requireValid(Array.isArray(s.items) && !s.lists);
    s.current = "main";
    s.lists = [
      {
        id: "main",
        name: "Supermercado",
        budget: 0,
        store: "",
        items: s.items.map((i) => ({ ...i, priceMode: "total" })),
      },
    ];
    delete s.items;
    s.history = [];
    s.version = 8;
  }
  uniqueRows(s.sections);
  requireValid(
    s.sections.length &&
      s.sections.every((x) => textOK(x.name) && /^#[a-f0-9]{6}$/i.test(x.color) && textOK(x.emoji, 30)),
  );
  uniqueRows(s.lists);
  requireValid(listOf(s));
  for (const l of s.lists) {
    requireValid(
      textOK(l.name) &&
        Number.isSafeInteger(l.budget) &&
        l.budget >= 0 &&
        typeof l.store === "string" &&
        l.store.length <= 100,
    );
    uniqueRows(l.items);
    for (const i of l.items) {
      validateProduct(i);
      if (i.photoType !== "custom") i.origPhotoRef = null;
      requireValid(
        s.sections.some((x) => x.id === i.sectionId) && ["emoji", "builtin", "custom"].includes(i.photoType),
      );
      if (i.photoType === "builtin") requireValid(hasKey(BUILTIN_PHOTOS, i.photoRef));
    }
  }
  uniqueRows(s.history);
  for (const h of s.history) {
    requireValid(
      Number.isFinite(h.date) &&
        Math.abs(h.date) < 8.64e15 &&
        textOK(h.store) &&
        textOK(h.name) &&
        validID(h.listId),
    );
    uniqueRows(h.items);
    for (const i of h.items) {
      validateProduct(i);
      if (i.photoType !== "custom") i.origPhotoRef = null;
      if (i.photoType === "builtin") requireValid(hasKey(BUILTIN_PHOTOS, i.photoRef));
    }
    requireValid(h.total === h.items.reduce((a, i) => a + lineCost(i), 0));
  }
  for (const id of photoIDs(s)) {
    requireValid(
      validID(id) &&
        typeof photos[id] === "string" &&
        /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(photos[id]),
    );
  }
  if (!["light", "oled", "auto", "dark"].includes(s.theme)) s.theme = "dark";
  if (!["home", "list", "sections", "habituals"].includes(s.activeTab)) s.activeTab = "list";
  if (!s.sections.some((x) => x.id === s.activeSection)) s.activeSection = "all";
  if (!s.collapsedSections || typeof s.collapsedSections !== "object") s.collapsedSections = {};
  if (!["grid", "list"].includes(s.viewMode)) s.viewMode = "grid";
  Object.defineProperty(s, "items", {
    get() {
      return listOf(this).items;
    },
    set(v) {
      listOf(this).items = v;
    },
  });
  return s;
}
function purchase(list, store, id, date = Date.now()) {
  const items = live(list)
    .filter((i) => i.checked)
    .map((i) => ({ ...i }));
  requireValid(items.length);
  const total = items.reduce((a, i) => a + lineCost(i), 0);
  return { id, date, name: list.name, listId: list.id, store: store.trim() || "Sin tienda", items, total };
}
function prices(history, item) {
  const result = new Map();
  const identity = productIdentity(item);
  for (const h of history) {
    const match = h.items.find((i) => i.price && productIdentity(i) === identity);
    if (match && (!result.has(norm(h.store)) || result.get(norm(h.store)).date < h.date))
      result.set(norm(h.store), {
        store: h.store,
        date: h.date,
        price: Math.round(lineCost(match) / match.qty),
      });
  }
  return [...result.values()].sort((a,b) => b.date - a.date);
}
function suggest(s, now = Date.now()) {
  const day = 86400000,
    hours = new Date(now).getDay();
  return s.items
    .filter((i) => i.habitual && !i.inList)
    .map((i) => {
      const dates = s.history
        .filter((h) => h.listId === s.current && h.items.some((x) => x.id === i.id))
        .map((h) => h.date);
      const elapsed = Math.floor((now - dates[0]) / day);
      const interval = Math.max(
        1,
        Math.round((dates[0] - dates[dates.length - 1]) / day / (dates.length - 1)),
      );
      const weekday = dates.filter((d) => new Date(d).getDay() === hours).length;
      return {
        i,
        reason:
          elapsed >= interval
            ? `Cada ${interval} días · Han pasado ${elapsed}`
            : weekday >= 2 && elapsed > 0
              ? "Sueles comprarlo hoy"
              : "",
        score: (elapsed >= interval ? 100 : 0) + weekday + dates.length,
      };
    })
    .sort((a, b) => b.score - a.score);
}
function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}

function purchaseTime(day) {
  if (day === localDay()) return Date.now();
  const date = new Date(day + "T12:00:00");
  if (!Number.isFinite(date.getTime()) || localDay(date) !== day || day > localDay() || day < "1900-01-01") return null;
  return date.getTime();
}

function receiptInfo(text) {
  const store = text.match(/\bST\s*#\s*(\d{1,5})\b/i);
  const walmart = /\bwal[\s-]?mart\b/i.test(text) || !!store;
  const date = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/);
  let day = "";
  if (date) {
    const us = walmart || Number(date[2]) > 12;
    const value = [date[3].padStart(4,"20"), date[us ? 1 : 2].padStart(2,"0"), date[us ? 2 : 1].padStart(2,"0")].join("-");
    if (purchaseTime(value)) day = value;
  }
  return { store: walmart ? "Walmart" + (store ? " #" + store[1] : "") : "", day };
}

function receiptSubtotal(text) {
  const result = text.match(/^\s*SUB\s*TOTAL\s*[:=]?\s*\$?\s*(\d[\d,.]*[.,]\d{2})\s*(?:USD)?\s*$/im);
  if (!result) return null;
  const amount = Number(result[1].replace(/[.,]/g,""));
  return Number.isSafeInteger(amount) ? amount : null;
}

function receiptLines(text) {
  const items = [];
  let pending = "";
  const rows = text.split(/\r?\n/).map((row) => row.trim().replace(/\s+/g, " "));
  for (let index = 0; index < rows.length; index++) {
    let line = rows[index];
    // A product such as TOTAL CARE must not end the receipt.
    if (/^(?:sub\s*total|total(?: due| usd| amount)?)\b\s*[:=]?\s*(?:\$?\s*\d[\d,.]*\s*(?:USD)?)?$/i.test(line)) break;
    if (!line || /^(?:tax\d*|iva|cambio|tarjeta|efectivo|ahorro|importe|pago|descuento|cash|change|debit|credit|visa|mastercard|amex|tend|balance|payment|discount|coupon|savings|refund|return|st\s*#|tc\s*#|op\s*#|approved|auth|round up|you saved)\b/i.test(line)
        || /^#|^\d{1,2}\/\d{1,2}\/|-\s*\$?\d+[.,]\d{2}|[.,]\d{2}\s*-/.test(line)) {
      pending = "";
      continue;
    }
    // Vision can put the name, code and amount on different lines. Only
    // rejoin a standalone name immediately followed by a receipt code.
    if (!pending && textOK(line) && /[a-zÀ-ÿ]/i.test(line) &&
        !/\d[.,]\d{2}|\d{8,}|^(?:wal[\s-]?mart|supercenter|manager)\b/i.test(line) &&
        /^\d{8,14}(?:\s*[A-Z])?(?:$|\s+\$?\s*\d+[.,]\d{2}\s*[A-Z]?$)/i.test(rows[index+1] || "")) {
      line += " " + rows[++index];
    }
    if (pending && /^(?:\d+\s*(?:@|AT|X)\s*)?\$?\s*\d+[.,]\d{2}/i.test(line)) line = pending + " " + line;
    pending = "";
    const m = line.match(/^(.+?)\s+\$?\s*(\d+(?:[.,]\d{3})*[.,]\d{2})\s*(?:[NXFTABO])?$/i);
    if (!m) {
      if (/\b\d{8,14}(?:\s*[A-Z])?$/i.test(line)) pending = line;
      continue;
    }
    let name = m[1].trim(), qty = 1;
    // A detached multiplication line has no product, and a trailing "2 AT"
    // means the price just read is a unit price rather than a line total.
    if (/^\d{1,4}\s*(?:@|AT|X)\s*\$?\d+[.,]\d{2}$/i.test(name) ||
        /(?:^|\s)\d{1,4}\s*(?:@|AT|X)$/i.test(name)) continue;
    const multi = name.match(/(?:^|\s)(\d{1,4})\s*(?:@|AT|X)\s*\$?\d+[.,]\d{2}(?=\s|$)/i);
    if (multi) {
      qty = Number(multi[1]);
      name = name.replace(multi[0], "").trim();
    }
    const id = name.match(/(?:^|\s)(\d{8,14})(?:\s*[A-Z])?$/i);
    if (id) name = name.slice(0, id.index).trim();
    if (!textOK(name) || !/[a-zÀ-ÿ]/i.test(name) || !qty) continue;
    const amount = Number(m[2].slice(0,-3).replace(/[.,]/g,"") + "." + m[2].slice(-2));
    if (!validPrice(amount) || amount <= 0) continue;
    const entry = { text: name, amount };
    if (id) entry.code = id[1];
    if (qty > 1) entry.qty = qty;
    items.push(entry);
  }
  return items;
}

// Never manufacture a UPC from a truncated receipt. Suggest a unique local
// candidate separately and require confirmation before linking a partial code.
function receiptMatch(line, products) {
  const exact = line.code ? products.filter((p) => sameCode(p.barcode, line.code)) :
    products.filter((p) => norm(p.name) === norm(line.text));
  if (exact.length === 1) return { item: exact[0], confirmed: true };
  if (!line.code || exact.length) return null;
  const possible = products.filter((p) => {
    const upc = gtin(p.barcode);
    if (upc.length !== 12) return false;
    const body = upc.slice(0,-1);
    return [body, "0" + body, body + "0"].includes(line.code);
  });
  if (possible.length === 1) return { item: possible[0], confirmed: false };
  const named = products.filter((p) => !p.barcode && norm(p.name) === norm(line.text));
  return !possible.length && named.length === 1 ? { item: named[0], confirmed: false } : null;
}

const isWalmart = (store) => /\bwal[\s-]?mart\b/i.test(store);
function personalWalmart(history) {
  return history.filter((h) => isWalmart(h.store) && (!h.fromReceipt || h.listOnly === true));
}

function purchaseCount(items) {
  const units = new Map();
  for (const item of items) units.set(item.unit, (units.get(item.unit) || 0) + item.qty);
  return { count: items.length, units: [...units] };
}

function receiptShare(line, item) {
  const qty = item && item.unit === (line.unit || "pza") ? Math.min(item.qty, line.qty) : line.qty;
  return { qty, amount: Math.round(cents(line.amount) * qty / line.qty) / 100 };
}

function groupReceipt(lines) {
  const grouped = new Map();
  for (const line of lines) {
    const key = line.code ? "code:" + (gtin(line.code) || line.code) : "name:" + norm(line.text) + ":" + (line.unit || "pza");
    const prior = grouped.get(key);
    if (prior) {
      prior.qty = Math.round((prior.qty + (line.qty || 1)) * 1000) / 1000;
      prior.amount = (cents(prior.amount) + cents(line.amount)) / 100;
    } else grouped.set(key, { ...line, qty: line.qty || 1 });
  }
  return [...grouped.values()];
}

function receiptRows(text) {
  return groupReceipt(receiptLines(text).map((line) => {
    // A leading number can be a brand or pack size, not a count of packages.
    if (line.code || line.qty || /^(?:7\s+up\b|\d+(?:[.,]\d+)?\s+(?:fl\s*)?(?:oz|lbs?|ct|pk|pack|count)\b)/i.test(line.text))
      return line;
    const parsed = parseQuantity(line.text);
    return { ...line, text: parsed.text, unit: parsed.unit, qty: parsed.qty };
  }));
}
