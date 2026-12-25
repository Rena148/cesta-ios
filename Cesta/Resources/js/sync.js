"use strict";
// Only the active shopping list travels. Photos, other lists and purchase history stay local.
function portable(l) {
  return {
    name: l.name,
    store: l.store,
    budget: l.budget,
    items: live(l).map(
      ({ id, name, qty, unit, price, priceMode, checked, urgent, habitual, note, barcode, sectionId }) => ({
        id,
        name,
        qty,
        unit,
        price,
        priceMode,
        checked,
        urgent,
        habitual,
        note: note || "",
        barcode: barcode || "",
        sectionId,
        inList: true,
      }),
    ),
  };
}
function listFile(l, key = uid("shared")) {
  return { app: "CestaLista", key, version: 1, revision: uid("rev"), list: portable(l) };
}
function deserializeList(data) {
  requireValid(
    data?.app === "CestaLista" && validID(data.key) && validID(data.revision) && data.version === 1,
  );
  const list = data.list;
  requireValid(
    textOK(list.name) &&
      typeof list.store === "string" &&
      list.store.length <= 100 &&
      Number.isSafeInteger(list.budget) &&
      list.budget >= 0,
  );
  uniqueRows(list.items);
  const items = list.items.map((i) => {
    validateProduct(i);
    const sec = getSection(i.sectionId);
    return {
      id: i.id,
      name: i.name,
      qty: i.qty,
      unit: i.unit,
      price: i.price,
      priceMode: i.priceMode,
      checked: i.checked,
      urgent: i.urgent,
      habitual: i.habitual,
      inList: true,
      note: i.note || "",
      barcode: i.barcode || "",
      sectionId: sec.id,
      emoji: sec.emoji,
      photoType: "emoji",
      createdAt: Date.now(),
    };
  });
  return { name: list.name, store: list.store, budget: list.budget, items, id: uid("list") };
}
function importList(data) {
  const l = deserializeList(data);
  popup(
    "Abrir lista",
    `<p>${esc(l.name)} · ${l.items.length} productos. Se añadirá como una lista independiente.</p><button id="join" class="primary-btn">Añadir lista</button>`,
  );
  $("join").onclick = () => {
    state.lists.push(l);
    closeModal("popup");
    closeModal("infoBackdrop");
    go("list", l.id);
  };
}
function shareMenu() {
  const l = currentList();
  popup(
    "Compartir lista",
    `<p>Se incluyen productos en lista, cantidades, notas, códigos, precios, presupuesto y tienda. Las fotos y el historial se quedan aquí.</p>
    ${actions("sendList", "Enviar una copia")} ${actions("openShared", "Abrir copia")}
    ${
      native
        ? `<h3>iCloud Drive y familia</h3><p>Para sincronizar, elige una carpeta propia o compartida en Archivos. Cada vez que pulses Sincronizar se intercambiarán los cambios con el archivo elegido.</p>
    ${l.link ? actions("sync", "Sincronizar") + " " + actions("unlink", "Desvincular") : actions("create", "Crear en carpeta") + " " + actions("joinFile", "Vincular archivo")}`
        : ""
    }`,
  );
  const bind = (key, fn) => {
    const b = $("popup").querySelector(`[data-action="${key}"]`);
    if (b)
      b.onclick = () =>
        Promise.resolve()
          .then(fn)
          .catch(() => showToast("No se pudo completar. Comprueba el archivo y los permisos."));
  };
  bind("sendList", () => shareJSON("Cesta-lista", listFile(l)));
  bind("openShared", () => $("importJsonInput").click());
  bind("create", async () => {
    const data = listFile(l);
    const handle = await rpc("createShared", { text: JSON.stringify(data), key: data.key });
    link(l, data, handle);
    showToast("Lista creada. Comparte la carpeta desde Archivos.");
  });
  bind("joinFile", async () => {
    const { text, handle } = await rpc("openShared");
    const data = JSON.parse(text),
      copy = deserializeList(data);
    state.lists.push(copy);
    link(copy, data, handle);
    go("list", copy.id);
  });
  bind("unlink", async () => {
    await rpc("unlink", { handle: l.link.handle });
    delete l.link;
    closeModal("popup");
    scheduleSave();
  });
  bind("sync", () => syncList(l));
}
function link(l, data, handle) {
  l.link = { key: data.key, handle, revision: data.revision, base: JSON.stringify(portable(l)) };
  closeModal("popup");
  scheduleSave();
  showToast("Lista sincronizada");
}
async function syncList(l) {
  const { handle, key, revision: baseRevision, base } = l.link;
  const before = revision;
  const text = await rpc("readShared", { handle });
  const data = JSON.parse(text);
  const remote = deserializeList(data);
  requireValid(key === data.key && before === revision && currentList() === l);
  const changed = JSON.stringify(portable(l)) !== base;
  if (data.revision !== baseRevision) {
    if (changed) {
      l.name = l.name.slice(0, 85) + " (copia local)";
      delete l.link;
      state.lists.push(remote);
      link(remote, data, handle);
      closeModal("popup");
      go("home");
      return showToast("Se guardó tu copia local. La versión compartida sigue vinculada.");
    }
    const existing = new Map(l.items.map((i) => [i.id, i]));
    const ids = new Set(remote.items.map((i) => i.id));
    for (const i of remote.items) {
      const local = existing.get(i.id);
      if (local && norm(local.name) === norm(i.name))
        Object.assign(i, {
          description: local.description || "",
          photoType: local.photoType,
          photoRef: local.photoRef,
          origPhotoRef: local.origPhotoRef,
          photoFit: local.photoFit,
          emoji: local.emoji,
        });
    }
    remote.items.push(
      ...l.items
        .filter((i) => !ids.has(i.id) && i.habitual)
        .map((i) => ({ ...i, inList: false, checked: false })),
    );
    Object.assign(l, remote, { id: l.id });
    link(l, data, handle);
    renderAll();
  } else if (changed) {
    const next = listFile(l, key);
    await rpc("writeShared", { handle, expected: text, text: JSON.stringify(next) });
    link(l, next, handle);
    l.link.base = JSON.stringify(next.list);
  } else showToast("Tu lista ya está al día");
}
