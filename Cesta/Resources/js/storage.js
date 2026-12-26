"use strict";
const native = window.webkit?.messageHandlers?.cesta;
const rpc = (op, args = {}) => native.postMessage({ op, ...args });
let state = upgrade(defaultState());
let storageBackend = native ? "SQLite en este iPhone" : "IndexedDB";
const customPhotos = new Map(),
  storedPhotos = new Set();
let database,
  ready = false,
  dirty = false,
  saving = false,
  saveTimer,
  revision = 0;

async function openDB() {
  if (database) return database;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("cesta_offline_db", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((database = req.result));
  });
}
async function readBrowser(previous) {
  const db = await openDB();
  const store = db.transaction("kv").objectStore("kv");
  const get = (k) =>
    new Promise((res, rej) => {
      const req = store.get(k);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  const [version, legacy, photos] = await Promise.all([
    get(previous ? "previous" : "snapshot"),
    get("app_state"),
    get("custom_photos"),
  ]);
  if (version || previous) return version;
  if (legacy) return { state: legacy, customPhotos: photos || {} };
  const old = localStorage.getItem("cesta_state_v1");
  if (old)
    return {
      state: JSON.parse(old),
      customPhotos: JSON.parse(localStorage.getItem("cesta_photos_v1") || "{}"),
    };
}
async function writeBrowser(snapshot) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction("kv", "readwrite"),
      store = tx.objectStore("kv");
    const read = store.get("snapshot");
    read.onsuccess = () => {
      if (read.result) store.put(read.result, "previous");
      store.put(snapshot, "snapshot");
    };
    tx.oncomplete = () => res();
    tx.onabort = () => rej(tx.error);
  });
}
const readSnapshot = (previous) => (native ? rpc("load", { previous }) : readBrowser(previous));
function decodeSnapshot(data) {
  requireValid(data && (!data.app || data.app === "Cesta"));
  const photos = data.customPhotos || {};
  const next = upgrade(data.state, photos);
  return { next, photos };
}
function installSnapshot({ next, photos }, fromDisk = false) {
  // A restored backup can contain IDs already used by different local images.
  const ids = new Map(photoIDs(next).map((k) => [k, fromDisk ? k : uid("ph")]));
  customPhotos.clear();
  storedPhotos.clear();
  for (const [old, key] of ids) {
    customPhotos.set(key, photos[old]);
    if (fromDisk && native) storedPhotos.add(key);
  }
  for (const list of [...next.lists, ...next.history])
    for (const i of list.items) {
      if (i.photoType === "custom") i.photoRef = ids.get(i.photoRef);
      if (i.origPhotoRef) i.origPhotoRef = ids.get(i.origPhotoRef);
    }
  if (!fromDisk) next.lists.forEach((l) => delete l.link);
  state = next;
}
function statusLabel(ok) {
  $("eyebrowText").textContent = ok ? "En este dispositivo · Guardado" : "Guardando…";
}
function saveError() {
  $("eyebrowText").textContent = "Cambios sin guardar";
  $("saveWarning").hidden = false;
  $("saveWarning").innerHTML =
    'No se pudo guardar. <button class="text-action" id="retrySave">Reintentar</button> · <button class="text-action" id="rescue">Exportar</button>';
  $("retrySave").onclick = persistNow;
  $("rescue").onclick = exportBackup;
}
function scheduleSave() {
  if (!ready) return;
  revision++;
  dirty = true;
  statusLabel(false);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 90);
}
async function persistNow() {
  if (!ready || !dirty || saving) return;
  clearTimeout(saveTimer);
  saving = true;
  dirty = false;
  const current = state;
  schedulePhotoCleanup();
  try {
    const ids = photoIDs(current);
    const changed = ids.filter((k) => !native || !storedPhotos.has(k));
    const custom = Object.fromEntries(changed.map((k) => [k, customPhotos.get(k)]));
    const snapshot = { state: JSON.parse(JSON.stringify(current)), customPhotos: custom };
    if (ids.some((k) => !customPhotos.has(k))) throw Error("Falta una foto");
    if (native) {
      await rpc("save", { ...snapshot, ids });
      if (current === state) changed.forEach((k) => storedPhotos.add(k));
    } else await writeBrowser(snapshot);
    $("saveWarning").hidden = true;
    if (!dirty) statusLabel(true);
  } catch (error) {
    window.cestaErrors?.push("save: " + String(error));
    dirty = true;
    saveError();
    saving = false;
    return;
  }
  saving = false;
  if (dirty) return persistNow();
}
async function fullPhoto(key) {
  return native && storedPhotos.has(key) ? rpc("photo", { key }) : customPhotos.get(key);
}
async function exportBackup() {
  try {
    const copy = JSON.parse(JSON.stringify(state));
    copy.lists.forEach((l) => delete l.link);
    const entries = await Promise.all(photoIDs(copy).map(async (k) => [k, await fullPhoto(k)]));
    const payload = {
      app: "Cesta",
      exportedAt: new Date().toISOString(),
      state: copy,
      customPhotos: Object.fromEntries(entries),
    };
    decodeSnapshot(payload);
    await shareJSON("cesta-respaldo", payload);
  } catch {
    showToast("No se pudo exportar la copia completa");
  }
}
async function shareJSON(name, payload) {
  const content = JSON.stringify(payload);
  const filename = name + "-" + new Date().toISOString().slice(0, 10) + ".json";
  if (native) return rpc("export", { filename, content });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function offerRestore(data) {
  const decoded = decodeSnapshot(data);
  const next = decoded.next;
  popup(
    "Restaurar copia",
    `<p>${next.lists.length} listas · ${next.lists.reduce((a, l) => a + l.items.length, 0)} productos · ${next.history.length} compras</p>
    <p>Esta copia sustituirá todos los datos actuales.</p><button class="primary-btn" id="restore">Reemplazar datos</button>`,
  );
  $("restore").onclick = () => {
    installSnapshot(decoded);
    ready = true;
    document.body.classList.remove("loadFailed");
    $("saveWarning").hidden = true;
    closeModal("popup");
    closeModal("infoBackdrop");
    go("home");
    persistNow();
  };
}
async function recoverPrevious() {
  try {
    const data = await readSnapshot(true);
    if (!data) return showToast("Aún no hay copia anterior");
    offerRestore(data);
  } catch {
    showToast("No se pudo leer la copia anterior");
  }
}
async function loadData() {
  try {
    const data = await readSnapshot(false);
    if (data) installSnapshot(decodeSnapshot(data), !data.legacy);
    state.activeTab = state.startList ? "list" : "home";
    state.activeSection = "all";
    state.onlyUrgent = false;
    ready = true;
    document.body.classList.remove("loadFailed");
    renderAll();
    statusLabel(true);
    if (!data || data.legacy || data.state.version !== 8) {
      scheduleSave();
      await persistNow();
    }
    processShortcut();
  } catch (error) {
    window.cestaErrors?.push("load: " + String(error));
    ready = false;
    document.body.classList.add("loadFailed");
    $("eyebrowText").textContent = "Lectura interrumpida";
    $("mainContent").innerHTML =
      '<section class="panel"><h2>No se abrió tu cesta</h2><p>Se ha detenido el guardado para proteger los datos.</p><button id="recover" class="secondary-btn">Copia anterior</button> <button id="importSafe" class="secondary-btn">Importar copia</button></section>';
    $("recover").onclick = recoverPrevious;
    $("importSafe").onclick = () => $("importJsonInput").click();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) persistNow();
});
window.addEventListener("pagehide", persistNow);
document.addEventListener("DOMContentLoaded", () => {
  $("importJsonInput").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.app === "CestaLista") return importList(data);
      const { next, photos } = decodeSnapshot(data);
      for (const k of photoIDs(next)) await loadImageFromSrc(photos[k]);
      offerRestore(data);
    } catch {
      showToast("Archivo incompleto o incompatible. No se cambió tu cesta.");
    }
  };
  loadData();
});

let cleanupTimer;
function schedulePhotoCleanup() {
  clearTimeout(cleanupTimer);
  cleanupTimer = setTimeout(() => {
    const keep = new Set(photoIDs(state));
    if (draftItem) {
      keep.add(draftItem.photoRef);
      keep.add(draftItem.origPhotoRef);
    }
    for (const k of customPhotos.keys())
      if (!keep.has(k)) {
        customPhotos.delete(k);
        storedPhotos.delete(k);
      }
  }, 5000);
}
