"use strict";

// Read from a local image only. Bound canvas allocations even for large imported backups.
async function photoPlane(source) {
  const image = await loadImageFromSrc(source);
  const scale = Math.min(1, 960 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height) };
}

function usableMask({ data, width: w, height: h }, automatic = true) {
  let visible = 0, clear = 0, middle = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = data[4 * (y * w + x) + 3];
      if (alpha < 24) clear++;
      if (alpha >= 150) {
        visible++;
        if (x > w * .2 && x < w * .8 && y > h * .2 && y < h * .8) middle++;
      }
    }
  }
  const area = w * h;
  return clear > area * .015 && visible > area * .015 &&
    (!automatic || (middle > area * .01 && clear > area * .06));
}

// Identify a dominant border color. Only remove pixels reachable from the outside,
// so a white label enclosed by the packaging stays opaque.
function clearBorder({ width: w, height: h, data }, tolerance, feather, automatic) {
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const bg = [0, 1, 2].map((k) => {
    const channel = border.map((p) => data[p * 4 + k]).sort((a, b) => a - b);
    return channel[Math.floor(channel.length / 2)];
  });
  const distances = new Uint8Array(w * h);
  for (let p = 0; p < distances.length; p++) {
    const i = p * 4;
    distances[p] = Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i+1] - bg[1]), Math.abs(data[i+2] - bg[2]));
  }
  const sorted = border.map((p) => distances[p]).sort((a, b) => a - b);
  const spread = sorted[Math.floor(sorted.length * .75)];
  if (automatic && spread > 23) return false;
  const threshold = automatic ? Math.min(35, 12 + spread * 2) : tolerance;
  const outside = new Uint8Array(w * h), queue = new Uint32Array(w * h);
  let head = 0, tail = 0;
  function add(p, prev) {
    if (outside[p] || distances[p] > threshold) return;
    // Do not cross sharp boundaries of white boxes on off-white backgrounds.
    if (automatic && distances[p] - distances[prev] > Math.max(7, spread + 4)) return;
    outside[p] = 1;
    queue[tail++] = p;
  }
  for (const p of border) add(p, p);
  while (head < tail) {
    const p = queue[head++], x = p % w;
    if (x) add(p - 1, p);
    if (x + 1 < w) add(p + 1, p);
    if (p >= w) add(p - w, p);
    if (p < (h - 1) * w) add(p + w, p);
  }
  if (!tail || tail >= w * h * .985) return false;
  for (let i = 0; i < tail; i++) data[queue[i] * 4 + 3] = 0;
  if (!feather) return true;

  // Estimate subpixel coverage against an inward sample. Undo the background
  // contribution on that boundary only, avoiding bright halos on dark cards.
  const offsets = [-1, 1, -w, w, -w-1, -w+1, w-1, w+1];
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const p = y*w+x;
      if (outside[p]) continue;
      let inner = p;
      for (const delta of offsets) {
        if (!outside[p + delta] || outside[p - delta]) continue;
        const q = p - 2 * delta;
        if (distances[q] > distances[inner]) inner = q;
      }
      if (inner === p || distances[inner] < 36) continue;
      const a = Math.min(1, Math.max(.08, distances[p] / distances[inner]));
      if (a > .97) continue;
      const i = p*4;
      // A different ink color on the boundary is packaging detail, not an edge blend.
      let residual = 0;
      for (let k = 0; k < 3; k++)
        residual = Math.max(residual, Math.abs(data[i+k] - (bg[k]*(1-a) + data[4*inner+k]*a)));
      if (residual > 30) continue;
      for (let k = 0; k < 3; k++) data[i+k] = bg[k] + (data[i+k]-bg[k]) / a;
      data[i+3] = Math.round(data[i+3] * a);
    }
  }
  return true;
}

async function productCutout(source, { manual = false, tolerance = 30, feather = true } = {}) {
  const plane = await photoPlane(source);
  const encode = (canvas, method) => ({
    dataUrl: encodeAlphaCanvas(trimTransparentCanvas(canvas, .025)), method,
  });
  if (usableMask(plane.pixels, false)) return encode(plane.canvas, "alpha");
  if (native && !manual) {
    try {
      const image = plane.canvas.toDataURL("image/jpeg", .95).split(",")[1];
      const result = await rpc("foreground", { image });
      if (typeof result === "string" && result.startsWith("data:image/png;base64,")) {
        const mask = await photoPlane(result);
        if (usableMask(mask.pixels)) return encode(mask.canvas, "vision");
      }
    } catch {
      // Older devices or photos without a clear subject can still have a clean backdrop.
    }
  }
  if (!clearBorder(plane.pixels, tolerance, feather, !manual) || !usableMask(plane.pixels, !manual)) return null;
  plane.ctx.putImageData(plane.pixels, 0, 0);
  return { ...encode(plane.canvas, "border"), tolerance: manual ? tolerance : undefined };
}

function attachCutout(item, result, originalKey) {
  const key = uid("cut");
  customPhotos.set(key, result.dataUrl);
  Object.assign(item, {
    photoType: "custom", photoRef: key, origPhotoRef: originalKey, photoFit: "cutout",
    bgCutout: true, bgMethod: result.method, hasAlpha: false,
    bgTolerance: result.tolerance ?? 12, bgFeather: item.bgFeather !== false,
  });
}

async function originalPhoto(item) {
  if (item.photoType === "builtin") {
    if (native) return rpc("presetPhoto", { key: item.photoRef });
    return (await photoPlane(getItemPhotoSrc(item))).canvas.toDataURL("image/jpeg", .94);
  }
  return fullPhoto(item.origPhotoRef || item.photoRef);
}

function applySavedCutout(item, result, original) {
  const preset = item.photoType === "builtin";
  const key = preset ? uid("orig") : item.origPhotoRef || item.photoRef;
  if (preset) customPhotos.set(key, original);
  attachCutout(item, result, key);
}

function offerCutoutBatch() {
  const photos = state.lists.flatMap((l) => l.items).filter(
    (i) => ["custom", "builtin"].includes(i.photoType) && !i.bgCutout && !i.hasAlpha,
  );
  if (!photos.length) return showToast("No quedan fotos con fondo");
  popup("Quitar fondos", '<p>Se revisarán ' + photos.length +
    ' fotos de tus listas en este dispositivo. Se conservarán los originales y los recortes que ya hiciste.</p>' +
    '<small role="status" id="batchProgress">Puedes restaurar cada foto desde el editor.</small>' +
    '<button class="primary-btn" id="startCutouts">Recortar fotos</button>');
  const progress = $("batchProgress"), button = $("startCutouts");
  const active = () => progress.isConnected && $("popup").classList.contains("open");
  button.onclick = async () => {
    button.remove();
    const results = new Map();
    let count = 0;
    for (const [index, item] of photos.entries()) {
      if (!active()) break;
      progress.textContent = "Procesando " + (index+1) + " de " + photos.length + " · " + item.name;
      const id = item.photoType + ":" + (item.origPhotoRef || item.photoRef);
      try {
        if (!results.has(id)) {
          const source = await originalPhoto(item);
          const cut = await productCutout(source);
          if (!active()) break;
          results.set(id, cut ? { source, cut } : null);
        }
        const result = results.get(id);
        if (result) {
          if (!result.refs) {
            const copy = { ...item };
            applySavedCutout(copy, result.cut, result.source);
            result.refs = photoAttributes(copy);
            delete result.source;
            delete result.cut;
          }
          Object.assign(item, result.refs);
          count++;
          scheduleSave();
        }
      } catch { /* Keep the previous photo if this file cannot be processed. */ }
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    if (active()) progress.textContent = "Recortes aplicados · " + count + " de " + photos.length +
      ". Las demás fotos se conservaron sin cambios.";
    if (count) renderAll();
  };
}

function photoAttributes(item) {
  const { photoType, photoRef, origPhotoRef, photoFit, bgCutout, bgMethod, bgTolerance, bgFeather, hasAlpha } = item;
  return { photoType, photoRef, origPhotoRef, photoFit, bgCutout, bgMethod, bgTolerance, bgFeather, hasAlpha };
}
