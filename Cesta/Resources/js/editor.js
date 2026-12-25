/* Item Modal Sheet + Non-destructive Cutout Engine */
let editingItemId = null;
let draftItem = null;
let presetOpen = false;
let cutoutCompareOriginal = false;
let cutoutTimer = null,
  cutoutVersion = 0;

function syncSheetDepth() {
  const anyOpen = document.querySelectorAll(".backdrop.open").length > 0;
  document.body.classList.toggle("sheet-open", anyOpen);
}

function openItemSheet(id, defaults = {}) {
  editingItemId = id;
  presetOpen = false;
  cutoutCompareOriginal = false;
  $("presetStrip").classList.remove("open");
  $("emojiPickerWrap").style.display = "none";
  $("autoMatchHint").style.display = "none";

  if (id) {
    const found = state.items.find((x) => x.id === id);
    if (!found) return;
    draftItem = JSON.parse(JSON.stringify(found));
    $("itemSheetTitle").textContent = "Editar producto";
    $("btnDeleteItem").style.display = "inline-flex";
    $("btnSaveItem").textContent = "Guardar cambios";
  } else {
    const secId =
      defaults.sectionId || (state.activeSection !== "all" ? state.activeSection : state.sections[0]?.id);
    const sec = getSection(secId);
    draftItem = {
      id: uid("it"),
      name: "",
      sectionId: sec.id,
      qty: 1,
      unit: "pza",
      price: "",
      note: "",
      urgent: false,
      checked: false,
      inList: defaults.inList !== undefined ? defaults.inList : true,
      habitual: defaults.habitual !== undefined ? defaults.habitual : true,
      photoType: "emoji",
      photoRef: null,
      emoji: sec.emoji || "🛒",
      createdAt: Date.now(),
    };
    $("itemSheetTitle").textContent = draftItem.inList ? "Nuevo producto" : "Nuevo habitual";
    $("btnDeleteItem").style.display = "none";
    $("btnSaveItem").textContent = draftItem.inList ? "Agregar a la lista" : "Guardar en Habituales";
  }

  $("priceMode").value = draftItem.priceMode || "unit";
  $("barcode").value = draftItem.barcode || defaults.barcode || "";
  $("fName").value = draftItem.name;
  $("fQty").value = draftItem.qty;
  $("fPrice").value = draftItem.price || "";
  $("fNote").value = draftItem.note || "";
  $("fDescription").value = draftItem.description || "";
  renderItemFormControls();
  $("itemBackdrop").classList.add("open");
  $("itemBackdrop").setAttribute("aria-hidden", "false");
  syncSheetDepth();
  if (id && native) {
    const owner = draftItem;
    for (const k of [owner.photoRef, owner.origPhotoRef].filter((k) => storedPhotos.has(k)))
      fullPhoto(k)
        .then((src) => {
          if (draftItem === owner) {
            customPhotos.set(k, src);
            renderItemFormControls();
          }
        })
        .catch(() => showToast("No se pudo abrir el original"));
  }
  if (!id && !defaults.barcode) setTimeout(() => {
    if (draftItem && !$("popup").classList.contains("open")) $("fName").focus();
  }, 220);
}

function updatePhotoSearchLink() {
  const q = $("fName").value.trim() || "producto supermercado";
  $("btnSearchPhoto").href = "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(q);
}

function renderItemFormControls() {
  const sec = getSection(draftItem.sectionId);
  const showOrigPreview =
    cutoutCompareOriginal && draftItem.origPhotoRef && customPhotos.has(draftItem.origPhotoRef);
  const src = showOrigPreview ? customPhotos.get(draftItem.origPhotoRef) : getItemPhotoSrc(draftItem);
  const previewEl = $("itemPhotoPreview");
  const useCutoutStage =
    !showOrigPreview && draftItem.photoType === "custom" && draftItem.photoFit === "cutout" && !!src;
  previewEl.classList.toggle("cutout-stage", useCutoutStage);
  previewEl.innerHTML = src
    ? `<img src="${src}" alt="Vista previa" />${showOrigPreview ? `<span class="photo-preview-tag" style="color:var(--amber)">Original</span>` : useCutoutStage ? `<span class="photo-preview-tag">${draftItem.bgCutout ? "Fondo recortado" : "Transparencia activa"}</span>` : ""}`
    : `<div class="icon-stage" style="${emojiBackdrop(sec.color)}"><span class="preview-emoji">${esc(draftItem.emoji || sec.emoji || "🛒")}</span></div>`;

  const isCustom = draftItem.photoType === "custom" && !!getItemPhotoSrc(draftItem);
  $("cutoutPanel").classList.toggle("open", isCustom);
  if (isCustom) {
    const hasOrig = !!(draftItem.origPhotoRef && customPhotos.has(draftItem.origPhotoRef));
    const isCut = !!draftItem.bgCutout;
    const isNativeAlpha = !isCut && !!draftItem.hasAlpha;
    $("btnRemoveBg").style.display = !isCut && !isNativeAlpha ? "inline-flex" : "none";
    $("btnCompareBg").style.display = isCut && hasOrig ? "inline-flex" : "none";
    $("btnCompareBg").classList.toggle("active", cutoutCompareOriginal);
    $("btnCompareBg").textContent = cutoutCompareOriginal ? "Ver recorte" : "Ver original";
    $("btnRestoreBg").style.display = isCut && hasOrig ? "inline-flex" : "none";
    $("btnFitToggle").style.display = isNativeAlpha || isCut ? "inline-flex" : "none";
    $("btnFitToggle").textContent = draftItem.photoFit === "cutout" ? "Llenar" : "Centrar";
    $("cutoutControls").style.display = isCut ? "flex" : "none";
    const tol = draftItem.bgTolerance ?? 30;
    $("bgTolerance").value = tol;
    $("bgToleranceVal").textContent = tol;
    $("btnFeatherBg").classList.toggle("active", draftItem.bgFeather !== false);

    if (isNativeAlpha) {
      $("cutoutTitle").textContent = "Recorte transparente listo";
      $("cutoutTip").textContent =
        "Se conservó la transparencia real para lucir limpia sobre el fondo oscuro.";
    } else if (isCut) {
      $("cutoutTitle").textContent = "Recorte sin fondo";
      $("cutoutTip").textContent =
        "Ajusta la tolerancia sin dañar la foto original. Puedes restaurarla cuando quieras.";
    } else {
      $("cutoutTitle").textContent = "¿Tiene fondo blanco o liso?";
      $("cutoutTip").textContent =
        "Recorta fondos uniformes desde los bordes (o pega el recorte directo desde Fotos/Safari en iPhone).";
    }
  }

  $("presetStrip").innerHTML = Object.keys(BUILTIN_PHOTOS)
    .map(
      (key) => `
    <button type="button" class="preset-thumb ${draftItem.photoType === "builtin" && draftItem.photoRef === key ? "selected" : ""}" data-preset="${key}" title="${PHOTO_LABELS[key] || key}">
      <img src="${BUILTIN_PHOTOS[key]}" alt="${PHOTO_LABELS[key] || key}" />
    </button>
  `,
    )
    .join("");
  $("presetStrip")
    .querySelectorAll("[data-preset]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        ++cutoutVersion;
        draftItem.origPhotoRef = null;
        draftItem.photoType = "builtin";
        draftItem.photoRef = btn.dataset.preset;
        draftItem.photoFit = "cover";
        draftItem.bgCutout = false;
        draftItem.hasAlpha = false;
        cutoutCompareOriginal = false;
        renderItemFormControls();
      });
    });

  $("itemEmojiGrid").innerHTML = ITEM_EMOJIS.map(
    (em) => `
    <button type="button" class="emoji-btn ${draftItem.photoType === "emoji" && draftItem.emoji === em ? "selected" : ""}" data-iem="${em}">${em}</button>
  `,
  ).join("");
  $("itemEmojiGrid")
    .querySelectorAll("[data-iem]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        ++cutoutVersion;
        draftItem.origPhotoRef = null;
        draftItem.photoType = "emoji";
        draftItem.photoRef = null;
        draftItem.photoFit = "cover";
        draftItem.bgCutout = false;
        draftItem.hasAlpha = false;
        cutoutCompareOriginal = false;
        draftItem.emoji = btn.dataset.iem;
        renderItemFormControls();
      });
    });

  $("fSectionChips").innerHTML = state.sections
    .map(
      (s) => `
    <button type="button" class="chip-opt ${draftItem.sectionId === s.id ? "selected" : ""}" data-fsec="${esc(s.id)}">
      <span>${esc(s.emoji)}</span><span>${esc(s.name)}</span>
    </button>
  `,
    )
    .join("");
  $("fSectionChips")
    .querySelectorAll("[data-fsec]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        draftItem.sectionId = btn.dataset.fsec;
        if (draftItem.photoType === "emoji") draftItem.emoji = getSection(draftItem.sectionId).emoji || "🛒";
        renderItemFormControls();
      });
    });

  $("fUnitChips").innerHTML = UNITS.map(
    (u) => `
    <button type="button" class="chip-opt ${draftItem.unit === u ? "selected" : ""}" data-funit="${u}">${u}</button>
  `,
  ).join("");
  $("fUnitChips")
    .querySelectorAll("[data-funit]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        draftItem.unit = btn.dataset.funit;
        renderItemFormControls();
      });
    });

  $("btnRemovePhoto").style.display = getItemPhotoSrc(draftItem) ? "inline-flex" : "none";
  updatePhotoSearchLink();
  showPrices();
  $("fUrgentToggle").classList.toggle("on", !!draftItem.urgent);
  $("fHabitualToggle").classList.toggle("on", !!draftItem.habitual);
}

$("fName").addEventListener("input", () => {
  updatePhotoSearchLink();
  if (editingItemId || draftItem.photoType === "custom") return;
  const val = $("fName").value.toLowerCase();
  if (val.length < 3) {
    $("autoMatchHint").style.display = "none";
    return;
  }
  for (const rule of AUTO_MATCH) {
    if (rule.k.some((kw) => val.includes(kw))) {
      if (rule.photo && BUILTIN_PHOTOS[rule.photo]) {
        draftItem.photoType = "builtin";
        draftItem.photoRef = rule.photo;
        $("autoMatchHint").textContent = "Foto sugerida";
      } else {
        draftItem.photoType = "emoji";
        draftItem.photoRef = null;
        $("autoMatchHint").textContent = "Sección sugerida";
      }
      draftItem.emoji = rule.emoji;
      if (state.sections.some((s) => s.id === rule.sec)) draftItem.sectionId = rule.sec;
      $("autoMatchHint").style.display = "inline-flex";
      renderItemFormControls();
      return;
    }
  }
});

$("btnTakePhoto").addEventListener("click", () => $("cameraInput").click());
$("btnPickPhoto").addEventListener("click", () => $("galleryInput").click());
$("btnTogglePresets").addEventListener("click", () => {
  presetOpen = !presetOpen;
  $("presetStrip").classList.toggle("open", presetOpen);
  $("emojiPickerWrap").style.display = presetOpen ? "block" : "none";
});

function encodeAlphaCanvas(canvas) {
  try {
    const webp = canvas.toDataURL("image/webp", 0.86);
    if (webp.startsWith("data:image/webp")) return webp;
  } catch (e) {}
  return canvas.toDataURL("image/png");
}

function trimTransparentCanvas(srcCanvas, padFrac = 0.05) {
  const w = srcCanvas.width,
    h = srcCanvas.height;
  const { data } = srcCanvas.getContext("2d").getImageData(0, 0, w, h);
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > 18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return srcCanvas;
  const pad = Math.round(Math.max(maxX - minX + 1, maxY - minY + 1) * padFrac);
  const sx = Math.max(0, minX - pad),
    sy = Math.max(0, minY - pad);
  const ex = Math.min(w, maxX + 1 + pad),
    ey = Math.min(h, maxY + 1 + pad);
  const out = document.createElement("canvas");
  out.width = ex - sx;
  out.height = ey - sy;
  out.getContext("2d").drawImage(srcCanvas, sx, sy, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function loadImageFromBlob(blob) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onerror = rej;
    reader.onload = () => {
      const img = new Image();
      img.onerror = rej;
      img.onload = () => res(img);
      img.src = reader.result;
    };
    reader.readAsDataURL(blob);
  });
}

function loadImageFromSrc(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onerror = rej;
    img.onload = () => res(img);
    img.src = src;
  });
}

async function processImageBlob(blob) {
  const img = await loadImageFromBlob(blob);
  const maxDim = 560;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h).data;
  let transparentPx = 0,
    sampled = 0;
  const step = Math.max(1, Math.floor((w * h) / 6000));
  for (let i = 3; i < imgData.length; i += 4 * step) {
    sampled++;
    if (imgData[i] < 240) transparentPx++;
  }
  if (sampled > 0 && transparentPx / sampled > 0.02) {
    return {
      dataUrl: encodeAlphaCanvas(trimTransparentCanvas(canvas, 0.05)),
      origDataUrl: null,
      hasAlpha: true,
      photoFit: "cutout",
    };
  }

  const origDataUrl = canvas.toDataURL("image/jpeg", 0.84);
  const targetW = 480,
    targetH = 360;
  const cov = document.createElement("canvas");
  cov.width = targetW;
  cov.height = targetH;
  const targetRatio = targetW / targetH,
    imgRatio = img.width / img.height;
  let sx = 0,
    sy = 0,
    sw = img.width,
    sh = img.height;
  if (imgRatio > targetRatio) {
    sw = img.height * targetRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / targetRatio;
    sy = (img.height - sh) / 2;
  }
  cov.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return { dataUrl: cov.toDataURL("image/jpeg", 0.8), origDataUrl, hasAlpha: false, photoFit: "cover" };
}

async function removeUniformBackground(origSrc, tolerance = 30, softEdge = true) {
  const img = await loadImageFromSrc(origSrc);
  const w = img.width,
    h = img.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  const pts = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [Math.floor(w * 0.25), 0],
    [Math.floor(w * 0.5), 0],
    [Math.floor(w * 0.75), 0],
    [Math.floor(w * 0.25), h - 1],
    [Math.floor(w * 0.5), h - 1],
    [Math.floor(w * 0.75), h - 1],
    [0, Math.floor(h * 0.5)],
    [w - 1, Math.floor(h * 0.5)],
  ];
  const samples = pts.map(([px, py]) => {
    const i = (py * w + px) * 4;
    return [d[i], d[i + 1], d[i + 2]];
  });
  const med = (arr) => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  const bgR = med(samples.map((p) => p[0])),
    bgG = med(samples.map((p) => p[1])),
    bgB = med(samples.map((p) => p[2]));

  const colorDist = (idx) => {
    const dr = d[idx] - bgR,
      dg = d[idx + 1] - bgG,
      db = d[idx + 2] - bgB;
    const rmean = (d[idx] + bgR) * 0.5;
    return Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
  };

  const thresh = tolerance * 2.55;
  const softThresh = thresh * 1.45;
  const total = w * h;
  const visited = new Uint8Array(total),
    bgMask = new Uint8Array(total),
    queue = new Int32Array(total);
  let head = 0,
    tail = 0;

  const tryEnq = (x, y) => {
    const p = y * w + x;
    if (visited[p]) return;
    if (colorDist(p * 4) <= thresh) {
      visited[p] = 1;
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    tryEnq(x, 0);
    tryEnq(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    tryEnq(0, y);
    tryEnq(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++],
      x = p % w,
      y = (p - x) / w;
    if (x > 0) tryEnq(x - 1, y);
    if (x < w - 1) tryEnq(x + 1, y);
    if (y > 0) tryEnq(x, y - 1);
    if (y < h - 1) tryEnq(x, y + 1);
  }

  for (let p = 0; p < total; p++) if (bgMask[p]) d[p * 4 + 3] = 0;

  if (softEdge) {
    const isBgLight = (bgR + bgG + bgB) / 3 > 175;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (bgMask[p]) continue;
        const touch =
          bgMask[p - 1] ||
          bgMask[p + 1] ||
          bgMask[p - w] ||
          bgMask[p + w] ||
          bgMask[p - w - 1] ||
          bgMask[p - w + 1] ||
          bgMask[p + w - 1] ||
          bgMask[p + w + 1];
        if (!touch) continue;
        const idx = p * 4,
          dist = colorDist(idx);
        if (dist < softThresh) {
          const factor = Math.max(0.18, (dist - thresh * 0.65) / Math.max(1, softThresh - thresh * 0.65));
          d[idx + 3] = Math.round(d[idx + 3] * Math.min(1, factor));
          if (isBgLight) {
            const pull = 1 - (1 - Math.min(1, factor)) * 0.35;
            d[idx] = Math.round(d[idx] * pull);
            d[idx + 1] = Math.round(d[idx + 1] * pull);
            d[idx + 2] = Math.round(d[idx + 2] * pull);
          }
        }
      }
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return encodeAlphaCanvas(trimTransparentCanvas(canvas, 0.05));
}

async function saveImageBlob(blob, label = "Foto guardada localmente") {
  const owner = draftItem,
    version = ++cutoutVersion;
  const res = await processImageBlob(blob);
  if (!owner || owner !== draftItem || version !== cutoutVersion) return;
  const photoId = uid("ph");
  customPhotos.set(photoId, res.dataUrl);
  if (res.origDataUrl) {
    const origId = uid("orig");
    customPhotos.set(origId, res.origDataUrl);
    draftItem.origPhotoRef = origId;
  } else {
    draftItem.origPhotoRef = null;
  }
  draftItem.photoType = "custom";
  draftItem.photoRef = photoId;
  draftItem.hasAlpha = res.hasAlpha;
  draftItem.photoFit = res.photoFit;
  draftItem.bgCutout = false;
  draftItem.bgTolerance = 30;
  draftItem.bgFeather = true;
  cutoutCompareOriginal = false;
  renderItemFormControls();
  showToast(res.hasAlpha ? "Recorte transparente listo" : label);
}

async function handleImageInput(input) {
  const file = input.files?.[0];
  if (!file) return;
  try {
    await saveImageBlob(file, "Foto guardada localmente");
  } catch (e) {
    showToast("No se pudo leer la foto");
  }
  input.value = "";
}

$("cameraInput").addEventListener("change", (e) => handleImageInput(e.target));
$("galleryInput").addEventListener("change", (e) => handleImageInput(e.target));

$("btnRemovePhoto").addEventListener("click", () => {
  ++cutoutVersion;
  if (!draftItem) return;
  const sec = getSection(draftItem.sectionId);
  draftItem.photoType = "emoji";
  draftItem.photoRef = null;
  draftItem.origPhotoRef = null;
  draftItem.photoFit = "cover";
  draftItem.bgCutout = false;
  draftItem.hasAlpha = false;
  cutoutCompareOriginal = false;
  draftItem.emoji = draftItem.emoji || sec.emoji || "🛒";
  renderItemFormControls();
});

async function applyCutoutFromOriginal(showFeedback = false) {
  if (!draftItem || !draftItem.origPhotoRef || !customPhotos.has(draftItem.origPhotoRef)) return;
  try {
    const owner = draftItem,
      token = ++cutoutVersion;
    const outUrl = await removeUniformBackground(
      await fullPhoto(owner.origPhotoRef),
      Number(draftItem.bgTolerance ?? 30),
      draftItem.bgFeather !== false,
    );
    if (owner !== draftItem || token !== cutoutVersion) return;
    const newId = uid("ph");
    customPhotos.set(newId, outUrl);
    draftItem.photoType = "custom";
    draftItem.photoRef = newId;
    draftItem.bgCutout = true;
    draftItem.photoFit = "cutout";
    cutoutCompareOriginal = false;
    renderItemFormControls();
    if (showFeedback) showToast("Fondo recortado · Ajusta tolerancia si hace falta");
  } catch (err) {
    showToast("No se pudo recortar el fondo");
  }
}

$("btnRemoveBg").addEventListener("click", async () => {
  if (!draftItem || draftItem.photoType !== "custom") return;
  if (!draftItem.origPhotoRef || !customPhotos.has(draftItem.origPhotoRef)) {
    const curSrc = getItemPhotoSrc(draftItem);
    if (!curSrc) return;
    const origId = uid("orig");
    customPhotos.set(origId, curSrc);
    draftItem.origPhotoRef = origId;
  }
  draftItem.bgTolerance = draftItem.bgTolerance ?? 30;
  draftItem.bgFeather = draftItem.bgFeather !== false;
  await applyCutoutFromOriginal(true);
});

$("bgTolerance").addEventListener("input", (e) => {
  const val = Number(e.target.value);
  $("bgToleranceVal").textContent = val;
  if (!draftItem) return;
  draftItem.bgTolerance = val;
  clearTimeout(cutoutTimer);
  cutoutTimer = setTimeout(() => applyCutoutFromOriginal(false), 60);
});

$("btnFeatherBg").addEventListener("click", () => {
  if (!draftItem) return;
  draftItem.bgFeather = draftItem.bgFeather === false;
  applyCutoutFromOriginal(false);
});

$("btnCompareBg").addEventListener("click", () => {
  cutoutCompareOriginal = !cutoutCompareOriginal;
  renderItemFormControls();
});

$("btnRestoreBg").addEventListener("click", () => {
  if (!draftItem || !draftItem.origPhotoRef || !customPhotos.has(draftItem.origPhotoRef)) return;
  ++cutoutVersion;
  clearTimeout(cutoutTimer);
  draftItem.photoRef = draftItem.origPhotoRef;
  draftItem.photoFit = "cover";
  draftItem.bgCutout = false;
  cutoutCompareOriginal = false;
  renderItemFormControls();
  showToast("Foto original restaurada");
});

$("btnFitToggle").addEventListener("click", () => {
  if (!draftItem) return;
  draftItem.photoFit = draftItem.photoFit === "cutout" ? "cover" : "cutout";
  renderItemFormControls();
});

$("btnPastePhoto").addEventListener("click", async () => {
  if (!navigator.clipboard || !navigator.clipboard.read) {
    showToast("Copia la imagen y pega con tu teclado o usa Galería");
    return;
  }
  try {
    const items = await navigator.clipboard.read();
    for (const ci of items) {
      const imgType = ci.types.find((t) => t.startsWith("image/"));
      if (imgType) {
        await saveImageBlob(await ci.getType(imgType), "Foto pegada y guardada offline");
        return;
      }
    }
    showToast("No hay ninguna imagen copiada");
  } catch (err) {
    showToast("Mantén presionado y pega la imagen o usa Galería");
  }
});

document.addEventListener("paste", async (e) => {
  if (!$("itemBackdrop").classList.contains("open") || !draftItem) return;
  const imgItem = Array.from(e.clipboardData?.items || []).find(
    (it) => it.type && it.type.startsWith("image/"),
  );
  if (!imgItem) return;
  const blob = imgItem.getAsFile();
  if (!blob) return;
  e.preventDefault();
  try {
    await saveImageBlob(blob, "Foto pegada y guardada offline");
  } catch (err) {
    showToast("No se pudo leer la imagen pegada");
  }
});

const previewBox = $("itemPhotoPreview");
["dragenter", "dragover"].forEach((ev) => {
  previewBox.addEventListener(ev, (e) => {
    e.preventDefault();
    previewBox.classList.add("drag-over");
  });
});
["dragleave", "drop"].forEach((ev) => {
  previewBox.addEventListener(ev, (e) => {
    e.preventDefault();
    previewBox.classList.remove("drag-over");
  });
});
previewBox.addEventListener("drop", async (e) => {
  const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith("image/"));
  if (!file) return;
  try {
    await saveImageBlob(file, "Foto guardada localmente");
  } catch (err) {
    showToast("No se pudo leer la imagen");
  }
});

$("qtyMinus").addEventListener("click", () => {
  const cur = parseFloat($("fQty").value) || 1;
  $("fQty").value = Math.max(0.5, cur > 1 ? cur - 1 : 0.5);
});
$("qtyPlus").addEventListener("click", () => {
  const cur = parseFloat($("fQty").value) || 0;
  $("fQty").value = Math.round((cur + 1) * 100) / 100;
});

function toggleSwitch(rowId, prop) {
  const row = $(rowId);
  row.addEventListener("click", () => {
    draftItem[prop] = !draftItem[prop];
    haptic(6);
    renderItemFormControls();
  });
  row.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      draftItem[prop] = !draftItem[prop];
      renderItemFormControls();
    }
  });
}
toggleSwitch("urgentToggleRow", "urgent");
toggleSwitch("habitualToggleRow", "habitual");

$("btnSaveItem").addEventListener("click", () => {
  const name = $("fName").value.trim();
  if (!name) {
    $("fName").focus();
    showToast("Escribe el nombre del producto");
    return;
  }
  draftItem.name = name;
  draftItem.qty = Math.max(0.001, parseFloat($("fQty").value) || 1);
  const priceVal = parseFloat($("fPrice").value);
  draftItem.price = Number.isFinite(priceVal) && priceVal > 0 ? priceVal : "";
  draftItem.note = $("fNote").value.trim();
  draftItem.description = $("fDescription").value.trim();
  draftItem.priceMode = $("priceMode").value;
  draftItem.barcode = $("barcode").value.trim();
  if (!barcodeOK(draftItem.barcode)) return showToast("Revisa el código de barras");
  if (
    !Number.isSafeInteger(lineCost(draftItem)) ||
    !validPrice(draftItem.price || 0) ||
    draftItem.qty > 1e6 ||
    !$("fQty").checkValidity() ||
    !$("fPrice").checkValidity()
  )
    return showToast("Revisa cantidad y precio");
  const duplicate = state.items.find(
    (i) =>
      i.id !== editingItemId &&
      (sameCode(draftItem.barcode, i.barcode) ||
        (norm(i.name) === norm(name) &&
          i.unit === draftItem.unit &&
          norm(i.note) === norm(draftItem.note) &&
          (!i.barcode || !draftItem.barcode))),
  );
  if (duplicate) return showToast("Ya existe en esta lista", "Abrir", () => openItemSheet(duplicate.id));
  if (!draftItem.inList && !draftItem.habitual) draftItem.inList = true;

  if (editingItemId) {
    const idx = state.items.findIndex((x) => x.id === editingItemId);
    if (idx >= 0) state.items[idx] = draftItem;
    showToast("Producto actualizado");
  } else {
    state.items.unshift(draftItem);
    showToast(
      draftItem.inList ? `${draftItem.name} agregado a la lista` : `${draftItem.name} guardado en Habituales`,
    );
  }
  haptic(10);
  closeModal("itemBackdrop");
  scheduleSave();
  renderAll();
});

$("btnDeleteItem").addEventListener("click", () => {
  if (!editingItemId) return;
  const idx = state.items.findIndex((x) => x.id === editingItemId);
  if (idx < 0) return;
  const removed = state.items[idx];
  state.items.splice(idx, 1);
  closeModal("itemBackdrop");
  scheduleSave();
  renderAll();
  showToast(`${removed.name} eliminado`, "Deshacer", () => {
    state.items.splice(idx, 0, removed);
    scheduleSave();
    renderAll();
  });
});

/* Section Modal Sheet */
let editingSecId = null;
let draftSec = null;

function openSectionSheet(id) {
  editingSecId = id;
  if (id) {
    const found = state.sections.find((s) => s.id === id);
    if (!found) return;
    draftSec = { ...found };
    $("secSheetTitle").textContent = "Editar sección";
    $("btnDeleteSec").style.display = state.sections.length > 1 ? "inline-flex" : "none";
  } else {
    draftSec = { id: uid("sec"), name: "", emoji: "🛍️", color: SEC_COLORS[0] };
    $("secSheetTitle").textContent = "Nueva sección";
    $("btnDeleteSec").style.display = "none";
  }
  $("sName").value = draftSec.name;
  renderSecFormControls();
  $("secBackdrop").classList.add("open");
  $("secBackdrop").setAttribute("aria-hidden", "false");
  syncSheetDepth();
  setTimeout(() => $("sName").focus(), 220);
}

function renderSecFormControls() {
  $("secEmojiGrid").innerHTML = SEC_EMOJIS.map(
    (em) => `
    <button type="button" class="emoji-btn ${draftSec.emoji === em ? "selected" : ""}" data-sem="${em}">${em}</button>
  `,
  ).join("");
  $("secEmojiGrid")
    .querySelectorAll("[data-sem]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        draftSec.emoji = btn.dataset.sem;
        renderSecFormControls();
      });
    });
  $("secColorDots").innerHTML = SEC_COLORS.map(
    (col) => `
    <button type="button" class="color-dot ${draftSec.color === col ? "selected" : ""}" style="background-color:${col}" data-scol="${col}" aria-label="Color"></button>
  `,
  ).join("");
  $("secColorDots")
    .querySelectorAll("[data-scol]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        draftSec.color = btn.dataset.scol;
        renderSecFormControls();
      });
    });
}

$("btnSaveSec").addEventListener("click", () => {
  const name = $("sName").value.trim();
  if (!name) {
    $("sName").focus();
    showToast("Escribe un nombre para la sección");
    return;
  }
  draftSec.name = name;
  if (editingSecId) {
    const idx = state.sections.findIndex((s) => s.id === editingSecId);
    if (idx >= 0) state.sections[idx] = draftSec;
    showToast("Sección actualizada");
  } else {
    state.sections.push(draftSec);
    showToast(`Sección “${name}” creada`);
  }
  closeModal("secBackdrop");
  scheduleSave();
  renderAll();
});

$("btnDeleteSec").addEventListener("click", () => {
  if (!editingSecId || state.sections.length <= 1) return;
  const fallback = state.sections.find((s) => s.id !== editingSecId);
  state.lists
    .flatMap((l) => l.items)
    .forEach((it) => {
      if (it.sectionId === editingSecId) it.sectionId = fallback.id;
    });
  state.sections = state.sections.filter((s) => s.id !== editingSecId);
  if (state.activeSection === editingSecId) state.activeSection = "all";
  closeModal("secBackdrop");
  scheduleSave();
  renderAll();
  showToast("Sección eliminada");
});
