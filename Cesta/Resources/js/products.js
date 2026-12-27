"use strict";

const storesUS = {
  walmart: { name: "Walmart", search: "https://www.walmart.com/search?q=" },
  costco: { name: "Costco", search: "https://www.costco.com/CatalogSearch?keyword=" },
  amazon: { name: "Amazon", search: "https://www.amazon.com/s?k=" },
  bestbuy: { name: "Best Buy", search: "https://www.bestbuy.com/site/searchpage.jsp?st=" },
  newegg: { name: "Newegg", search: "https://www.newegg.com/p/pl?d=" },
  woot: { name: "Woot", search: "https://www.google.com/search?q=site%3Awoot.com%2Foffers%20" },
};
function storeUS(name) {
  const key = norm(name).replace(/[\s-]/g, "");
  return Object.keys(storesUS).find((s) => key.includes(s)) || "walmart";
}

// Compare UPC-A and its zero-padded EAN-13/GTIN-14 forms without losing significant zeros.
function gtin(raw) {
  if (typeof raw !== "string" || !/^(?:\d{8}|\d{12,14})$/.test(raw) || /^0+$/.test(raw)) return "";
  const sum = [...raw].reverse().reduce((n, digit, i) => n + Number(digit) * (i % 2 ? 3 : 1), 0);
  if (sum % 10) return "";
  return raw.length === 8 ? raw : raw.replace(/^0{1,2}(?=\d{12,13}$)/, "");
}
function sameCode(a, b) {
  return !!a && !!b && (a === b || (!!gtin(a) && gtin(a) === gtin(b)));
}

// Only expand when Vision identified UPC-E. Eight typed digits may also be EAN-8.
function expandUPCE(value) {
  if (!/^[01]\d{7}$/.test(value)) return "";
  const [s, a, b, c, d, e, f, check] = value;
  const body = f <= "2" ? a+b+f+"0000"+c+d+e :
    f === "3" ? a+b+c+"00000"+d+e :
    f === "4" ? a+b+c+d+"00000"+e : a+b+c+d+e+"0000"+f;
  return gtin(s + body + check);
}

function readProduct(raw, upce = false) {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  const text = raw.trim();
  if (upce) {
    const code = expandUPCE(text);
    return code ? { code } : null;
  }
  // US shelf tags omit the scheme. The case-sensitive token is not a UPC.
  const tag = text.match(/^(?:https:\/\/)?w-mt\.co\/q\/([a-z0-9_-]{6,40})\/?(?:[?#].*)?$/i);
  if (tag) return { code: "wmqr." + tag[1], store: "walmart", token: tag[1] };
  if (/^https:\/\//i.test(text)) {
    let url;
    try { url = new URL(text); } catch { return null; }
    if (url.username || url.password || url.port) return null;
    const path = url.pathname;
    const digital = path.match(/\/01\/(\d{14})(?:\/|$)/);
    if (digital) return gtin(digital[1]) ? { code: gtin(digital[1]) } : null;
    const host = url.hostname.replace(/^(?:www|m)\./, "")
      .replace(/^(?:electronics|computers|home|tools|sport|shirt|sellout|grocery)\.woot\.com$/, "woot.com");
    const store = Object.keys(storesUS).find((s) => host === s + ".com");
    if (!store) return null;
    // Keep the product path only, dropping referral tags, account and tracking parameters.
    const patterns = {
      walmart: /^\/ip\/(?:([^/]+)\/)?(\d{4,16})\/?$/i,
      costco: path.startsWith("/p/-/") ? /^\/p\/-\/([^/]+)\/(\d{4,16})\/?$/ : /^\/([^/]*)\.product\.(\d{4,16})\.html\/?$/i,
      amazon: /^\/(?:([^/]+)\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/.*)?$/i,
      bestbuy: /^\/(?:site|product)\/([^/]+)\/([A-Z0-9]+)(?:\.p)?\/?$/i,
      newegg: /^\/(?:([^/]+)\/)?p\/([\w-]+)\/?$/i,
      woot: /^\/offers\/()([\w-]+)\/?$/i,
    };
    const match = path.match(patterns[store]);
    if (!match) return null;
    const id = match[2];
    let code = store + "." + id;
    if (store === "woot" && code.length > 48) {
      // Woot has long slugs instead of SKUs. Keep a stable local key within the backup format.
      let hash = 0;
      for (const char of id) hash = (31 * hash + char.charCodeAt(0)) >>> 0;
      code = "woot." + id.slice(0, 34) + "." + hash.toString(16);
    }
    if (!barcodeOK(code)) return null;
    let hint = match[1] || (store === "woot" ? id : "");
    if (store === "walmart" && hint === "seort") hint = "";
    try { hint = decodeURIComponent(hint); } catch { return null; }
    const cleanPath = store === "amazon" ? "/dp/" + id : path;
    return { code, store, hint: hint.replace(/[-_+]+/g, " ").trim().slice(0, 120),
      url: url.origin + cleanPath };
  }
  const gs1 = text.match(/^(?:\(01\)|(?:\]C1|\]d2)?01)(\d{14})(?:\(.+|[0-9].*)?$/);
  if (gs1) return gtin(gs1[1]) ? { code: gtin(gs1[1]) } : null;
  const code = /^[\d -]+$/.test(text) ? text.replace(/[ -]/g, "") : text;
  if (!code || !barcodeOK(code) || !/\d/.test(code)) return null;
  return { code: gtin(code) || code };
}

function productData(code, data, provider) {
  const clean = (v) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  const describe = (value) => typeof value === "string" ? value
    .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, 500) : "";
  const photos = (urls) => Array.isArray(urls) ?
    [...new Set(urls.filter((s) => typeof s === "string" && s.length <= 2048 && s.startsWith("https://")))].slice(0, 3) : [];
  if (provider === "food") {
    const p = data?.product;
    if (!p || !sameCode(code, p.code)) return null;
    const name = clean(p.product_name_en) || clean(p.product_name);
    const info = [clean(p.brands), clean(p.quantity)].filter(Boolean).join(" · ");
    return name ? { name, info, description: describe(p.generic_name_en) || describe(p.generic_name) || info,
      images: photos([p.image_front_url, p.image_front_small_url]),
      source: "Open Food Facts (ODbL)", offers: [] } : null;
  }
  const item = Array.isArray(data?.items) && data.items.find((p) =>
    [p?.upc, p?.ean, p?.gtin].some((id) => sameCode(code, id)));
  if (!clean(item?.title)) return null;
  const name = clean(item.title);
  // Food listings can have a conflicting size field or use a truncated UPC as their model.
  const model = clean(item.model);
  const sizeInTitle = /\d\s*(?:fl\.?\s*)?(?:oz|ml|l|g|kg|lb|lbs|gal|ct|count|pack)\b/i.test(name);
  const info = [clean(item.brand), !/^\d{11,14}$/.test(model) && model, !sizeInTitle && clean(item.size)]
    .filter((detail) => detail && !norm(name).includes(norm(detail))).join(" · ");
  const offers = Array.isArray(item.offers) ? item.offers : [];
  return { name, info, description: describe(item.description) || info, images: photos(item.images),
    source: "UPCitemdb", offers };
}

function recentOffer(offers, store, now = Date.now()) {
  // UPCitemdb uses the empty string for USD. Ignore undated, stale and unavailable listings.
  return offers.filter((o) =>
    typeof o?.domain === "string" && o.domain.toLowerCase().replace(/^www\./, "") === store + ".com" &&
    ["", "USD"].includes(o.currency) && validPrice(o.price) && o.price > 0 &&
    (!o.condition || /^new$/i.test(o.condition)) && (!o.availability || /^in stock$/i.test(o.availability)) &&
    Number.isFinite(o.updated_t) && now >= o.updated_t * 1000 && now - o.updated_t * 1000 <= 30 * 86400000
  ).sort((a, b) => b.updated_t - a.updated_t)[0];
}

function shelfPrices(text, focused = false) {
  // OCR may flatten the two raised cents into the dollar digits. Only offer
  // this interpretation in the price crop, and require manual confirmation.
  if (focused) {
    const joined = text.trim().match(/^\$\s*(\d{3,6})$/);
    if (joined && +joined[1]) return [+joined[1]];
    if (/^\s*\d{1,4}\s+\d{2}\s*$/.test(text)) text = "$" + text;
  }
  // Some shelf tags print cents above the baseline. Require a dollar sign for split digits.
  const candidates = new Set();
  const pattern = /(?:^|[^\d.,-])(?:\$\s*(\d{1,4})\s+(\d{2})|(\d{1,3}(?:,\d{3})+|\d{1,5})\s*[.,]\s*(\d{2})|(\d{1,2})\s*¢)(?!\d)/g;
  for (const m of text.matchAll(pattern)) {
    const amount = Number((m[1] || m[3] || "0").replace(/,/g, "") + (m[2] || m[4] || m[5]));
    if (amount > 0) candidates.add(amount);
  }
  return [...candidates].slice(0, 8);
}
