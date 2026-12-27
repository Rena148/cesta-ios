"use strict";

const productCache = new Map();
const retryAt = { upc: 0, food: 0 };
const usd = (amount) => "$" + Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const scanOpen = (element) => element?.isConnected && $("popup").classList.contains("open");
const scanButton = (id, title, style = "secondary-btn") =>
  '<button type="button" class="' + style + '" id="' + id + '">' + title + '</button>';

function scanMenu() {
  const fromEditor = !!draftItem;
  popup("Escanear producto", `
    <div class="scan-stack">
      <small>EE. UU. · Walmart, Costco y compras en línea</small>
      ${native ? `
        ${scanButton("liveScan", "Escanear en vivo", "primary-btn")}
        ${scanButton("labelScan", "Etiqueta · código y precio")}
        <div class="scan-pair">${scanButton("photoScan", "Tomar foto")}${scanButton("fileScan", "Elegir foto")}</div>
        <small>Centra el QR o las barras y mantén el teléfono quieto un instante. En Walmart deja el precio visible a la izquierda del QR.</small>
      ` : ""}
      <form id="codeForm">
        <label for="manualCode">Código o enlace del producto</label>
        <div class="line">
          <input class="input" id="manualCode" placeholder="UPC, artículo o URL" autocomplete="off" autocapitalize="off" autocorrect="off" maxlength="2048">
          <button id="lookup" class="${native ? "secondary-btn" : "primary-btn"}">Buscar</button>
        </div>
      </form>
      <small role="status" id="scanNotice"></small>
      ${native ? `<div class="scan-consent">
        <label class="line"><input id="autoProduct" type="checkbox">Consultar en línea al escanear</label>
        <small>El QR del estante se consulta en Walmart. Para las barras se busca información y foto en UPCitemdb y Open Food Facts. Tus imágenes se quedan en el dispositivo.</small>
      </div>` : ""}
    </div>`);
  if (fromEditor) $("manualCode").value = $("barcode").value;
  const notice = $("scanNotice");
  const review = (product) => reviewProduct(product, !!$("autoProduct")?.checked);
  $("codeForm").onsubmit = (e) => {
    e.preventDefault();
    const raw = $("manualCode").value.trim();
    const product = readProduct(raw);
    if (product) review(product);
    else if (raw && barcodeOK(raw) && catalog().some((i) => i.barcode === raw)) review({ code: raw });
    else notice.textContent = "Escribe los números del envase o pega un enlace de producto compatible.";
  };
  if (!native) return;
  try { $("autoProduct").checked = localStorage.getItem("cesta-online-products") === "on"; } catch {}
  $("autoProduct").onchange = (e) => {
    try { localStorage.setItem("cesta-online-products", e.target.checked ? "on" : "off"); } catch {}
  };
  const detected = (results, shelfText = null) => {
    const unique = new Map();
    notice.textContent = "";
    for (const r of Array.isArray(results) ? results : [results]) {
      const p = typeof r === "string" ? readProduct(r) : readProduct(r?.value, r?.upce);
      if (!p) continue;
      if (p.token) {
        p.shelfText = r?.tag?.priceText || "";
        p.hint = r?.tag?.title?.trim().slice(0, 120) || "";
      }
      unique.set(p.code, p);
    }
    if (shelfText !== null) {
      if (!unique.size) {
        for (const digits of shelfText.match(/\b\d{12,14}\b/g) || []) {
          const code = gtin(digits);
          if (code) unique.set(code, { code });
        }
      }
      if (!unique.size && !shelfPrices(shelfText).length) {
        notice.textContent = "No se leyó la etiqueta. Acércate o prueba con el envase.";
        return;
      }
      if (!unique.size) unique.set("", { code: fromEditor ? $("barcode").value : "" });
      // Never attach a whole frame's prices to individual codes.
      if (unique.size === 1) unique.values().next().value.shelfText ??= shelfText;
    }
    if (!unique.size) {
      notice.textContent = "No reconocí un producto. Prueba con el código de barras del envase o escríbelo abajo.";
      return;
    }
    if (unique.size === 1) return review(unique.values().next().value);
    notice.textContent = "Hay varios códigos. Elige el de tu producto.";
    for (const p of unique.values()) {
      const b = document.createElement("button");
      b.className = "secondary-btn";
      const prices = p.token ? shelfPrices(p.shelfText, true) : [];
      b.textContent = p.token ? ["Walmart", p.hint || p.token, prices.length === 1 && usd(prices[0] / 100)]
        .filter(Boolean).join(" · ") : p.code;
      b.onclick = () => review(p);
      notice.append(b);
    }
  };
  $("liveScan").onclick = async () => {
    const button = $("liveScan");
    button.disabled = true;
    try {
      const result = await rpc("liveScan");
      if (result && scanOpen(notice)) detected(result);
    } catch {
      notice.textContent = "El escáner en vivo requiere un equipo compatible con iOS 16 o posterior y permiso de cámara. Prueba con una foto o escribe el código.";
    } finally { button.disabled = false; }
  };
  $("photoScan").onclick = () => capture("scan", detected);
  $("labelScan").onclick = () => capture("label", ([codes, text]) => detected(codes, text));
  $("fileScan").onclick = () => capture("scan", detected, $("scanGallery"));
}

async function lookupProduct(code, active, preview, needsPhoto) {
  const cached = productCache.get(code);
  if (cached && cached.until > Date.now() && (!needsPhoto || cached.product.photo)) return cached.product;
  let error = "", result;
  for (const provider of ["upc", "food"]) {
    if (!active()) return;
    if (retryAt[provider] > Date.now()) {
      error = "Límite de consultas alcanzado. Intenta más tarde.";
      continue;
    }
    try {
      const data = await rpc("product", { provider, code });
      if (data?.limited) {
        retryAt[provider] = Date.now() + 5 * 60000;
        error = "Límite de consultas alcanzado. Intenta más tarde.";
        continue;
      }
      const product = productData(code, data, provider);
      if (product) {
        if (!active()) return;
        if (!result) result = product;
        else if (!result.description && product.description) {
          result.description = product.description;
          result.source += " · " + product.source;
        }
        preview(result);
        if (needsPhoto && !result.photo) {
          for (const url of product.images) {
            if (!active()) return;
            const photo = await rpc("productPhoto", { url }).catch(() => null);
            if (typeof photo === "string" && /^data:image\/(?:jpeg|png);base64,[a-z0-9+/]+=*$/i.test(photo)) {
              if (!active()) return;
              result.photo = photo;
              result.cutout = await productCutout(photo).catch(() => null);
              result.photoSource = provider === "food" ? "Open Food Facts · CC BY-SA" : "UPCitemdb";
              break;
            }
          }
        }
        if ((!needsPhoto || result.photo) && result.description) break;
      }
    } catch { error ||= "Sin respuesta del catálogo. Revisa tu conexión."; }
  }
  if (!result) throw Error(error || "Sin coincidencias en los catálogos.");
  if (!active()) return;
  productCache.set(code, { product: result, until: Date.now() + 15 * 60000 });
  if (productCache.size > 30) productCache.delete(productCache.keys().next().value);
  return result;
}

function applyCatalogPhoto(item, remote) {
  if (item.photoType === "custom" || !remote?.photo) return;
  const key = uid("catalog");
  customPhotos.set(key, remote.photo);
  if (remote.cutout) attachCutout(item, remote.cutout, key);
  else Object.assign(item, { photoType: "custom", photoRef: key, origPhotoRef: null,
    photoFit: "original", bgCutout: false, hasAlpha: false });
}

// Work on copies only. Do not send the receipt, store, names or omitted rows.
async function receiptProducts(items, online, status, stop) {
  const pending = [], results = new Map();
  const local = [...catalog(), ...state.history.flatMap((h) => h.items)];
  for (const item of items) {
    const code = gtin(item.barcode);
    if (!code) continue;
    const same = local.filter((i) => sameCode(i.barcode, code));
    const photo = same.find((i) => i.photoType === "custom");
    if (photo && item.photoType !== "custom") Object.assign(item, photoAttributes(photo));
    item.description ||= same.find((i) => i.description)?.description || "";
    if (online && (!item.description || item.photoType !== "custom")) pending.push(item);
  }
  if (!pending.length) return;
  let cancelled = false, release;
  const cancel = new Promise((resolve) => { release = () => { cancelled = true; resolve(); }; });
  const active = () => !cancelled && scanOpen(status);
  const timeout = setTimeout(release, 30000);
  stop.hidden = false;
  stop.onclick = release;
  try {
    for (const [n, item] of pending.entries()) {
      if (!active()) break;
      status.textContent = "Buscando fotos y descripciones · " + (n + 1) + " de " + pending.length;
      const remote = await Promise.race([cancel,
        lookupProduct(gtin(item.barcode), active, () => {}, item.photoType !== "custom").catch(() => null)]);
      if (remote && active()) results.set(item, remote);
    }
  } finally {
    clearTimeout(timeout);
    stop.hidden = true;
    release();
  }
  if (!scanOpen(status)) return;
  for (const [item, remote] of results) {
    item.description ||= remote.description || remote.name;
    applyCatalogPhoto(item, remote);
  }
}

function reviewProduct(product, auto) {
  const editor = draftItem;
  // A shelf scan while editing a known package should keep its UPC.
  const code = product.token && editor && gtin($("barcode").value) || product.code;
  const linked = catalog().find((i) => sameCode(code, i.barcode));
  const local = linked || state.history.flatMap((h) => h.items).find((i) => sameCode(code, i.barcode));
  const existing = !editor && state.items.includes(linked) ? linked : null;
  const item = editor || existing;
  const current = editor ? $("fName").value : "";
  const labelName = product.shelfText?.split(/\r?\n/).map((s) => s.trim())
    .find((s) => /[a-z]{3}/i.test(s) && !/price|walmart|save|rollback|retail|clearance|sale|unit|\$|¢/i.test(s));
  const name = current || local?.name || product.hint || labelName?.slice(0,120) || "";
  const ownPhoto = item?.photoType === "custom" ? item : local?.photoType === "custom" ? local : null;
  const savedDescription = editor ? $("fDescription").value : local?.description || "";
  const price = editor ? $("fPrice").value : existing?.inList && existing.price || "";
  const mode = editor ? $("priceMode").value : existing?.inList ? existing.priceMode : "unit";
  const quantity = editor ? $("fQty").value : existing?.inList ? existing.qty : 1;
  const unit = item?.unit || local?.unit || "pza";
  const history = prices(state.history, { barcode: code, name, unit, note: editor ? $("fNote").value : local?.note });
  const last = history.find((p) => norm(p.store) === norm(currentList().store)) || history[0];
  const lookup = native && gtin(code);
  const defaultStore = product.store || storeUS(currentList().store || currentList().name);
  const action = editor ? "Usar en el editor" : existing?.inList ? "Guardar cambios" : "Agregar a la lista";
  popup("Producto", `
    <div class="scan-stack">
      <div class="scan-id">${esc(product.token ? "QR de Walmart" : code || "Etiqueta sin código")} · EE. UU.</div>
      ${product.token ? `<div class="scan-source">
        <small id="tagStatus" role="status">Comprueba que la etiqueta corresponda al envase.</small>
        ${native ? scanButton("resolveTag", "Consultar en Walmart", "text-action") : ""}
      </div>` : ""}
      <input class="input" aria-label="Nombre del producto" id="scanName" maxlength="120" placeholder="Nombre del producto" value="${esc(name)}">
      <div id="scanPreview">
        <img id="scanPhoto" alt="Foto del producto" hidden>
        <div>
          <p id="scanDescription"></p>
          <small id="photoStatus" aria-live="polite"></small>
          <button type="button" id="skipPhoto" class="text-action" hidden>Continuar sin foto</button>
        </div>
      </div>
      <div class="scan-source">
        <small id="productStatus" role="status">${local ? "Guardado en Cesta" : product.token ? "Revisa el nombre y la presentación de la etiqueta." : product.hint ? "Nombre sugerido por el enlace" :
          product.shelfText != null ? "Comprueba que sea la presentación correcta." :
          lookup ? "Busca el nombre y las ofertas por código." : gtin(code) ? "Consulta automática disponible en iOS." :
          /^\d{12,14}$/.test(code) ? "Verifica los dígitos. El código no pasa la validación GTIN." : "Código de tienda · Verifica el artículo en su sitio."}</small>
        ${lookup ? scanButton("getProduct", "Consultar en línea", "text-action") : ""}
        ${native && product.token && !lookup ? scanButton("scanPackage", "Leer barras para buscar foto y descripción", "text-action") : ""}
      </div>
      <div class="line">
        <label for="scanQty">Cantidad · ${esc(unit)}</label>
        <input class="input" id="scanQty" type="number" min="0.001" max="1000000" step="any" required inputmode="decimal" value="${esc(quantity)}">
      </div>
      ${last ? `<div class="scan-shop" id="lastPaid">
        <strong>Pagaste ${cash(last.price)} por ${esc(unit)}</strong>
        <small>${esc(last.store)} · ${dateLabel(last.date)} · Precio histórico</small>
        ${scanButton("useHistory","Usar como estimado","text-action")}
      </div>` : ""}
      <div id="scanPricing">
        <label for="scanPrice" id="scanPriceLabel"></label>
        <div class="line">
          <input class="input" id="scanPrice" type="number" inputmode="decimal" min="0.01" max="999999999" step="0.01" placeholder="Sin precio" value="${esc(price)}">
          ${native ? scanButton("shelf", product.shelfText != null ? "Releer precio" : "Leer etiqueta") : ""}
        </div>
        <small id="shelfOptions" role="status">${price ? "Precio guardado · Confirma el importe." : ""}</small>
        <small id="scanSubtotal"></small>
      </div>
      <div class="scan-shop">
        <div class="line">
          <select id="scanStore" class="input" aria-label="Tienda de consulta">${Object.entries(storesUS).map(([id, s]) =>
            `<option value="${id}">${s.name}</option>`).join("")}</select>
          <a class="secondary-btn" id="shopLink" rel="noreferrer"></a>
        </div>
        <small id="storeHelp"></small>
        <div class="scan-offer" id="webPrice"></div>
      </div>
      ${history.length ? `<details><summary>Últimas compras por ${esc(unit)}</summary>
        ${history.map((p) => row(label(esc(p.store), dateLabel(p.date)), "<b>" + cash(p.price) + "</b>")).join("")}</details>` : ""}
      ${scanButton("useScan", action, "primary-btn")}
      ${!editor && !existing?.checked ? scanButton("scanCart","Poner en el carrito") : ""}
      <div class="line">${scanButton("againScan", "Otro código", "text-action")}
        ${editor ? "" : scanButton("scanDetails", "Editar detalles", "text-action")}</div>
    </div>`);
  haptic();
  const field = $("scanName"), amount = $("scanPrice"), shop = $("scanStore"), status = $("productStatus");
  shop.value = defaultStore;
  let remote, edited = false, priceTouched = false, priceMode = mode || "unit";
  const description = $("scanDescription"), photo = $("scanPhoto"), photoStatus = $("photoStatus");
  const skip = $("skipPhoto");
  let stopped = false, pending = false;
  description.textContent = savedDescription;
  $("scanPreview").classList.toggle("visible", !!savedDescription || !!ownPhoto);
  if (ownPhoto && getItemPhotoSrc(ownPhoto)) {
    photo.src = getItemPhotoSrc(ownPhoto);
    photo.hidden = false;
    photoStatus.textContent = "Foto guardada";
  }
  function busy(value) {
    pending = value;
    $("useScan").disabled = value;
    if ($("scanCart")) $("scanCart").disabled = value;
    if ($("scanDetails")) $("scanDetails").disabled = value;
    skip.hidden = !value && !remote?.photo;
  }
  skip.onclick = () => {
    stopped = true;
    photo.hidden = true;
    photoStatus.textContent = "";
    $("scanPreview").classList.toggle("visible", !!description.textContent);
    busy(false);
    skip.hidden = true;
  };
  function priceLabel() {
    const label = priceMode === "total" ? "Total del producto" : "Precio por " + unit;
    $("scanPriceLabel").textContent = label + (price && !priceTouched ? " ($)" : " (USD)");
    const q = Number($("scanQty").value);
    $("scanSubtotal").textContent = q > 0 && +amount.value > 0 ?
      (priceMode === "total" ? cash(Math.round(cents(amount.value)/q)) + " por " + unit :
       "Total · " + cash(cents(q * +amount.value))) : "";
  }
  $("scanQty").oninput = priceLabel;
  if (last) $("useHistory").onclick = () => choosePrice(last.price / 100, "Estimado con tu compra del " + dateLabel(last.date) + ". Comprueba el precio de hoy.");
  priceLabel();
  amount.oninput = () => {
    priceTouched = true;
    priceLabel();
    $("shelfOptions").textContent = "";
  };
  function choosePrice(value, description) {
    priceMode = "unit";
    amount.value = value.toFixed(2);
    amount.oninput();
    $("shelfOptions").textContent = description;
  }
  function updateShop() {
    const id = shop.value, store = storesUS[id], a = $("shopLink");
    const direct = product.store === id && product.url;
    const query = remote?.name || field.value.trim() || product.hint || (product.token ? "" : code);
    a.hidden = !direct && !query;
    a.href = direct || store.search + encodeURIComponent(query);
    a.textContent = direct ? "Ver artículo ↗" : id === "woot" ? "Google ↗" : "Buscar ↗";
    $("storeHelp").textContent = product.shelfText != null ? "Verifica el precio de venta y las condiciones de la promoción." :
      id === "walmart" ? "Para el precio de tu sucursal, usa el escáner de la app de Walmart o lee la etiqueta." :
      id === "costco" ? "Verifica el precio de tu almacén en Warehouse Tools de la app de Costco o lee la etiqueta." :
      id === "woot" && !direct ? "Busca ofertas de Woot en Google." : "Confirma el modelo, el vendedor y el precio en la tienda.";
    const offer = remote && recentOffer(remote.offers, id);
    const area = $("webPrice");
    area.replaceChildren();
    if (offer) {
      area.innerHTML = row(label(usd(offer.price) + " USD", "Web · " + dateLabel(offer.updated_t * 1000)), scanButton("useOffer", "Usar precio")) +
        "<small>Referencia de UPCitemdb. El precio en tienda puede variar.</small>";
      $("useOffer").onclick = () => choosePrice(offer.price, "Referencia web de " + store.name + " · Confirma el importe.");
    } else if (remote) area.innerHTML = "<small>Sin precio web reciente en " + store.name + ".</small>";
  }
  shop.onchange = updateShop;
  field.oninput = () => { edited = true; updateShop(); };
  updateShop();
  if (native && product.token) {
    const resolve = $("resolveTag"), message = $("tagStatus");
    resolve.onclick = async () => {
      resolve.disabled = true;
      message.textContent = "Consultando el QR en Walmart…";
      try {
        const id = (await rpc("product", { provider: "walmart", code: product.token }))?.itemID;
        if (!scanOpen(message)) return;
        if (typeof id !== "string" || !/^\d{4,16}$/.test(id)) throw Error();
        product.url = "https://www.walmart.com/ip/" + id;
        message.textContent = "Walmart · Artículo " + id + ". El precio se lee del estante.";
        resolve.remove();
        updateShop();
      } catch {
        message.textContent = "Walmart no pudo confirmar el artículo. Puedes usar la etiqueta.";
        resolve.textContent = "Reintentar";
        resolve.disabled = false;
      }
    };
    if (auto) resolve.click();
    const pack = $("scanPackage");
    if (pack) pack.onclick = async () => {
      pack.disabled = true;
      try {
        const result = await rpc("liveScan");
        if (!result || !scanOpen(message)) return;
        const next = readProduct(result.value, result.upce);
        if (!gtin(next?.code)) throw Error();
        reviewProduct({ ...next, store: "walmart", shelfText: product.shelfText,
          fromTag: { name: edited ? field.value : "", qty: $("scanQty").value, price: amount.value, priceMode } }, auto);
      } catch {
        status.textContent = "Centra las barras del envase o usa la opción de foto en Otro código.";
      } finally { pack.disabled = false; }
    };
  }
  if (lookup) {
    const button = $("getProduct");
    function showProduct(data) {
      remote = data;
      $("scanPreview").classList.add("visible");
      if (!edited && (!field.value.trim() || (!current && !local && labelName))) field.value = remote.name;
      const fullTitle = field.value !== remote.name || remote.name.length > 32;
      description.textContent = savedDescription || remote.description;
      status.textContent = [fullTitle && remote.name, remote.info !== description.textContent && remote.info, remote.source].filter(Boolean).join(" · ");
      button.remove();
      updateShop();
    }
    button.onclick = async () => {
      button.disabled = true;
      status.textContent = "Consultando el código…";
      const active = () => scanOpen(status) && !stopped;
      try {
        const result = await lookupProduct(code, active, (data) => {
          showProduct(data);
          if (!ownPhoto) {
            busy(true);
            photoStatus.textContent = "Buscando foto del empaque…";
          }
        }, !ownPhoto);
        if (!result || !active()) return;
        showProduct(result);
        busy(false);
        skip.hidden = !!ownPhoto || !result.photo;
        if (!ownPhoto && result.photo) {
          photo.src = result.cutout?.dataUrl || result.photo;
          photo.hidden = false;
          photoStatus.textContent = "Foto de " + result.photoSource;
          skip.textContent = "Quitar foto";
        } else if (!ownPhoto) photoStatus.textContent = "Sin foto disponible. Puedes añadir una en el editor.";
      } catch (err) {
        if (!active()) return;
        busy(false);
        status.textContent = err.message + " Puedes escribir los datos.";
        button.disabled = false;
        button.textContent = "Reintentar";
      }
    };
    if (auto) button.click();
  }
  function showShelf(text, focused = false) {
    const options = $("shelfOptions"), values = shelfPrices(text, focused);
    if (focused && !amount.value && values.length === 1 && /^\s*\$\s*\d{1,4}(?:\s*[.,]\s*|\s+)\d{2}\s*$/.test(text)) {
      choosePrice(values[0] / 100, "Precio leído del estante · Revisa los centavos y el producto.");
      return;
    }
    options.textContent = values.length ? "Toca el precio del envase completo. El importe por onza suele ser menor." :
      "No se leyó el precio. Acerca la cámara o escríbelo.";
    for (const n of values) {
      const b = document.createElement("button");
      b.className = "secondary-btn";
      b.textContent = usd(n / 100);
      b.onclick = () => choosePrice(n / 100, "Etiqueta · Confirma el precio por " + unit + ".");
      options.append(b);
    }
  }
  if (native) $("shelf").onclick = () => capture("shelf", showShelf);
  if (product.fromTag) {
    const tag = product.fromTag;
    if (tag.name) { field.value = tag.name; field.oninput(); }
    $("scanQty").value = tag.qty;
    if (tag.price) {
      amount.value = tag.price;
      priceMode = tag.priceMode;
      amount.oninput();
      $("shelfOptions").textContent = "Comprueba que el precio corresponda a este envase.";
    } else showShelf(product.shelfText, true);
    priceLabel();
  } else if (product.shelfText != null) showShelf(product.shelfText, !!product.token);
  $("againScan").onclick = scanMenu;
  function apply(quick, cart = false) {
    if (pending) return;
    if (quick && !editor && !field.value.trim()) {
      field.focus();
      return showToast("Escribe el nombre del producto");
    }
    if (!amount.checkValidity() || !$("scanQty").checkValidity()) return showToast("Revisa la cantidad y el precio");
    closeModal("popup");
    if (!editor) {
      openItemSheet(existing?.id || null, { barcode: code, sectionId: local?.sectionId });
      draftItem.inList = true;
      draftItem.later = false;
      if (!existing && local) {
        draftItem.unit = unit;
        draftItem.note = $("fNote").value = local.note || "";
        renderItemFormControls();
      }
      if (existing && !existing.inList) $("btnSaveItem").textContent = "Agregar a la lista";
    }
    $("barcode").value = code;
    $("fQty").value = $("scanQty").value;
    if (cart) draftItem.checked = true;
    $("fDescription").value = description.textContent;
    if (ownPhoto && ownPhoto !== draftItem && draftItem.photoType !== "custom") {
      Object.assign(draftItem, photoAttributes(ownPhoto));
    } else if (!stopped && remote?.photo && !ownPhoto && draftItem.photoType !== "custom") {
      applyCatalogPhoto(draftItem, remote);
    }
    $("fName").value = field.value.trim();
    $("fPrice").value = amount.value;
    $("priceMode").value = priceMode;
    $("fName").dispatchEvent(new Event("input"));
    if (draftItem.photoType === "custom") renderItemFormControls();
    if (quick && !editor) $("btnSaveItem").click();
  }
  $("useScan").onclick = () => apply(true);
  if ($("scanCart")) $("scanCart").onclick = () => apply(true, true);
  if (!editor) $("scanDetails").onclick = () => apply(false);
}
