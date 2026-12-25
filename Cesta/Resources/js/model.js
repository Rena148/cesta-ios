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
  for (const l of s.lists)
    for (const i of l.items) {
      if (i.photoType === "custom") keys.add(i.photoRef);
      if (i.origPhotoRef) keys.add(i.origPhotoRef);
    }
  return [...keys];
}
function upgrade(input, photos = {}) {
  requireValid(input && [undefined, 7, 8].includes(input.version));
  const s = { ...input };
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
    h.items.forEach(validateProduct);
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
    .map((i) => {
      const { photoRef, origPhotoRef, ...entry } = i;
      return { ...entry, photoType: "emoji" };
    });
  requireValid(items.length);
  const total = items.reduce((a, i) => a + lineCost(i), 0);
  return { id, date, name: list.name, listId: list.id, store: store.trim() || "Sin tienda", items, total };
}
function prices(history, item) {
  const result = new Map();
  for (const h of history) {
    const match = h.items.find(
      (i) =>
        i.price &&
        i.unit === item.unit &&
        (item.barcode && i.barcode ? sameCode(item.barcode, i.barcode) : norm(i.name) === norm(item.name)),
    );
    if (match && !result.has(norm(h.store)))
      result.set(norm(h.store), {
        store: h.store,
        date: h.date,
        price: Math.round(lineCost(match) / match.qty),
      });
  }
  return [...result.values()];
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
function receiptLines(text) {
  return text.split(/\n/).flatMap((row) => {
    const m = row.trim().match(/^(.+?)\s+\$?\s*(\d+(?:[.,]\d{3})*[.,]\d{2})$/);
    if (!m || /^(sub\s*total|total|iva|cambio|tarjeta|efectivo|ahorro|importe|pago|descuento)\b/i.test(m[1]))
      return [];
    const amount = Number(m[2].slice(0, -3).replace(/[.,]/g, "") + "." + m[2].slice(-2));
    return validPrice(amount) ? [{ text: m[1], amount }] : [];
  });
}
