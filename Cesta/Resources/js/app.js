"use strict";
/* Helpers */
const $ = (id) => document.getElementById(id);
const haptic = (ms = 8) => {
  try {
    if (native) {
      rpc("haptic", { ms }).catch(() => {});
      return;
    }
    navigator.vibrate?.(ms);
  } catch (e) {}
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function uid(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function applyAccent() {
  const acc = state.accent || "sage";
  if (acc === "sage") {
    document.documentElement.removeAttribute("data-accent");
  } else {
    document.documentElement.setAttribute("data-accent", acc);
  }
}

function formatMoney(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return "";
  return (
    "$" +
    (num % 1 === 0
      ? num.toLocaleString("es-MX")
      : num.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  );
}

function formatQty(qty, unit) {
  const n = Number(qty) || 1;
  const qStr = Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
  if (!unit) return qStr;
  if (unit === "pza" && n > 1) return `${qStr} pzas`;
  return `${qStr} ${unit}`;
}

function getSection(id) {
  return (
    state.sections.find((s) => s.id === id) ||
    state.sections[0] || { id: "otros", name: "Otros", emoji: "🛒", color: "#5FD0A4" }
  );
}

function getItemPhotoSrc(item) {
  if (item.photoType === "custom" && item.photoRef && customPhotos.has(item.photoRef))
    return customPhotos.get(item.photoRef);
  if (item.photoType === "builtin" && item.photoRef && BUILTIN_PHOTOS[item.photoRef])
    return BUILTIN_PHOTOS[item.photoRef];
  return null;
}

function isCutoutItem(item) {
  return item && item.photoType === "custom" && ["cutout", "original"].includes(item.photoFit) && !!getItemPhotoSrc(item);
}

function emojiBackdrop(color) {
  const hex = color || "#5FD0A4";
  return `background: radial-gradient(circle at 30% 24%, ${hex}30, transparent 60%), radial-gradient(circle at 78% 82%, ${hex}1A, transparent 58%), #171A22;`;
}

function renderMedia(item, sec) {
  const src = getItemPhotoSrc(item);
  if (src) return `<img loading="lazy" class="${isCutoutItem(item) ? "tip-cutout" : ""}" src="${src}" alt="${esc(item.name)}" />`;
  return `<div class="icon-stage" style="${emojiBackdrop(sec.color)}">${esc(item.emoji || sec.emoji || "🛒")}</div>`;
}

// Size the displayed cutout, not the original catalog photo (often square).
// Do this after decoding so existing photos and restored backups work too.
document.addEventListener("load", (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || !img.naturalWidth) return;
  const frame = img.parentElement;
  const tall = img.naturalHeight >= 1.55 * img.naturalWidth;
  if (frame.matches(".card-media.cutout-stage, .list-thumb.cutout-stage, .photo-preview")) {
    frame.classList.toggle("tall-product", tall);
    frame.classList.toggle("bottom-action", tall && !!frame.querySelector(".urgent-badge, .add-back-chip"));
    const card = frame.parentElement;
    if (tall && card.matches(".cards-grid > .card") && !card.closest(".large")) {
      const peer = card.matches(":nth-child(odd)") ? card.nextElementSibling : card.previousElementSibling;
      peer?.querySelector(".card-media")?.classList.add("tall-neighbor");
    }
  }
  if (img.matches("#scanPhoto, .tip-cutout")) img.classList.toggle("tall-photo", tall);
  // Suggestions and catalog rows are already buttons with their own action.
  if (img.closest("button") || !img.matches(".card-media img, .list-thumb img, #scanPhoto, .photo-preview img, .product-intro img, .visit .line > img")) return;
  img.setAttribute("role", "button");
  img.setAttribute("aria-label", "Ampliar foto · " + img.alt);
  img.tabIndex = 0;
  img.onclick = (e) => {
    e.stopPropagation();
    openPhoto(img);
  };
  img.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      img.click();
    }
  };
}, true);

function openPhoto(img) {
  const viewer = $("photoViewer"), canvas = $("photoCanvas"), full = $("photoFull");
  const zoom = $("photoZoom"), close = $("photoClose");
  const name = img.id === "scanPhoto" ? $("scanName").value :
    img.closest(".photo-preview") ? $("fName").value : img.alt;
  $("photoTitle").textContent = name || "Foto del producto";
  full.src = img.src;
  full.alt = img.alt;
  document.body.classList.add("viewing-photo");
  if (viewer.showModal) viewer.showModal();
  else viewer.setAttribute("open", ""); // iOS 15.0–15.3
  close.focus({ preventScroll: true });
  function setZoom(active) {
    canvas.classList.toggle("zoomed", active);
    zoom.textContent = active ? "Ver completa" : "Ampliar 2×";
    canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
    canvas.scrollTop = (canvas.scrollHeight - canvas.clientHeight) / 2;
  }
  setZoom(false);
  zoom.onclick = full.onclick = () => setZoom(!canvas.classList.contains("zoomed"));
  viewer.oncancel = (e) => { e.preventDefault(); close.click(); };
  close.onclick = () => {
    if (viewer.close) viewer.close();
    else viewer.removeAttribute("open");
    document.body.classList.remove("viewing-photo");
    full.removeAttribute("src");
    close.onclick = viewer.oncancel = zoom.onclick = full.onclick = null;
    if (img.isConnected) img.focus({ preventScroll: true });
  };
}

function parseQuickText(raw) {
  const { text, qty, unit } = parseQuantity(raw);
  const name = text.charAt(0).toUpperCase() + text.slice(1);
  const low = name.toLowerCase();
  let secId = state.activeSection !== "all" ? state.activeSection : state.sections[0]?.id || "despensa";
  let photoType = "emoji";
  let photoRef = null;
  let emoji = getSection(secId).emoji || "🛒";
  for (const rule of AUTO_MATCH) {
    if (rule.k.some((kw) => low.includes(kw))) {
      if (rule.photo && BUILTIN_PHOTOS[rule.photo]) {
        photoType = "builtin";
        photoRef = rule.photo;
      } else {
        photoType = "emoji";
        photoRef = null;
      }
      if (state.sections.some((s) => s.id === rule.sec)) secId = rule.sec;
      emoji = rule.emoji;
      break;
    }
  }
  return { name, qty, unit, sectionId: secId, photoType, photoRef, emoji };
}
/* UI State & Toast */
let searchQuery = "";
let toastTimer = null;
let toastActionCb = null;
let confirmReset = false;

function showToast(msg, actionLabel, onAction) {
  $("toastMsg").textContent = msg;
  const btn = $("toastAction");
  toastActionCb = onAction || null;
  if (actionLabel && onAction) {
    btn.textContent = actionLabel;
    btn.style.display = "inline-block";
  } else {
    btn.style.display = "none";
  }
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), actionLabel ? 3800 : 2200);
}

$("toastAction").addEventListener("click", () => {
  if (toastActionCb) toastActionCb();
  $("toast").classList.remove("show");
});

/* Rendering */
function renderAll() {
  applyAccent();
  updateAppearance();
  renderBar();
  const tab = state.activeTab;
  const titles = { home: "Cesta", list: listOf(state).name, habituals: "Habituales", sections: "Ajustes" };
  $("pageTitle").textContent = titles[tab] || "Cesta";

  $("topActions").style.display = ["sections", "home"].includes(tab) ? "none" : "flex";
  $("sectionsStrip").style.display = ["sections", "home"].includes(tab) ? "none" : "flex";
  if (["sections", "home"].includes(tab)) {
    $("searchWrap").classList.remove("open");
    $("searchToggleBtn").classList.remove("active");
  }

  $("viewIcon").innerHTML =
    state.viewMode === "grid"
      ? `<path d="M4 6h16M4 12h16M4 18h16"/>`
      : `<rect x="3" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/>`;

  const idxMap = { home: 0, list: 1, habituals: 2, sections: 3 };
  const activeIdx = idxMap[tab] ?? 0;
  $("dockGlider").style.transform = `translateX(${activeIdx * 100}%)`;
  document.querySelectorAll(".dock-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });

  const pendingCount = state.items.filter((i) => i.inList && !i.checked).length;
  const badge = $("dockBadge");
  if (pendingCount > 0) {
    badge.textContent = pendingCount > 99 ? "99+" : String(pendingCount);
    badge.style.display = "inline-block";
  } else {
    badge.style.display = "none";
  }

  if (tab === "home") return renderHome();
  if (tab === "list") {
    renderSectionsStrip(true);
    renderListView();
  } else if (tab === "habituals") {
    renderSectionsStrip(false);
    renderHabitualsView();
  } else {
    renderSettingsView();
    bindPreferences();
  }
}

function renderSectionsStrip(forActiveList) {
  const pool = forActiveList ? state.items.filter((i) => i.inList) : state.items.filter((i) => i.habitual);
  if (state.activeSection !== "all" && !state.sections.some((s) => s.id === state.activeSection)) {
    state.activeSection = "all";
  }
  const totalCnt = forActiveList ? pool.filter((i) => !i.checked).length : pool.length;

  let html = `
    <button type="button" class="sec-pill ${state.activeSection === "all" ? "active" : ""}" data-sec="all">
      <span>Todo</span><span class="cnt">${totalCnt}</span>
    </button>
  `;
  for (const sec of state.sections) {
    const count = forActiveList
      ? pool.filter((i) => i.sectionId === sec.id && !i.checked).length
      : pool.filter((i) => i.sectionId === sec.id).length;
    if (market && !count && state.activeSection !== sec.id) continue;
    html += `
      <button type="button" class="sec-pill ${state.activeSection === sec.id ? "active" : ""}" data-sec="${esc(sec.id)}">
        <span>${esc(sec.emoji)}</span><span>${esc(sec.name)}</span>
        ${count > 0 ? `<span class="cnt">${count}</span>` : ""}
      </button>
    `;
  }
  html += `<button type="button" class="sec-pill add-pill" id="stripAddSecBtn"><span>+ Sección</span></button>`;

  $("sectionsStrip").innerHTML = html;
  $("sectionsStrip")
    .querySelectorAll("[data-sec]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        haptic(5);
        state.activeSection = btn.dataset.sec;
        scheduleSave();
        renderAll();
      });
    });
  $("stripAddSecBtn")?.addEventListener("click", () => openSectionSheet(null));
}

function matchesSearch(item) {
  const q = norm(searchQuery);
  if (!q) return true;
  const sec = getSection(item.sectionId);
  return (
    norm(item.name).includes(q) ||
    norm(item.barcode).includes(q) ||
    norm(item.description).includes(q) ||
    norm(item.note || "").includes(q) ||
    norm(sec.name).includes(q)
  );
}

function gridClass() {
  if (market || state.viewMode === "list") return "cards-list";
  return state.cardDensity === "editorial" ? "cards-editorial" : "cards-grid";
}

function renderCardHTML(item, sec, mode, idx = 0) {
  if (market) mode = "list";
  const checkSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17l9-10"/></svg>`;
  const priceStr = formatMoney(lineCost(item) / 100);
  const qtyStr = formatQty(item.qty, item.unit);
  const delay = Math.min(idx * 28, 220);

  if (mode === "list") {
    return `
      <article class="list-row ${item.checked ? "checked" : ""}" data-edit="${esc(item.id)}">
        <div class="list-thumb ${isCutoutItem(item) ? "cutout-stage" : ""}" style="${getItemPhotoSrc(item) ? "" : emojiBackdrop(sec.color)}">
          ${getItemPhotoSrc(item) ? `<img loading="lazy" src="${getItemPhotoSrc(item)}" alt="${esc(item.name)}" />` : esc(item.emoji || sec.emoji)}
        </div>
        <div class="list-main">
          <div class="list-title-row">
            <span class="list-title">${esc(item.name)}</span>
            ${item.urgent && !item.checked ? `<span class="list-dot-urgent" title="Urgente"></span>` : ""}
          </div>
          <div class="list-sub">${esc(item.note || item.description || sec.name)}</div>
        </div>
        <div class="list-right">
          <div class="list-price-qty">
            <div class="list-qty">${esc(qtyStr)}</div>
            ${priceStr ? `<div class="list-price">${esc(priceStr)}</div>` : ""}
          </div>
          <button type="button" class="row-check-btn ${item.checked ? "done" : ""}" data-check="${esc(item.id)}" aria-label="${item.checked ? "Desmarcar" : "Marcar comprado"}">${checkSvg}</button>
        </div>
      </article>
    `;
  }

  return `
    <article class="card ${item.checked ? "checked" : ""}" data-edit="${esc(item.id)}" style="animation-delay:${delay}ms">
      <div class="card-media ${isCutoutItem(item) ? "cutout-stage" : ""}">
        ${renderMedia(item, sec)}
        <button type="button" class="qty-badge" data-bump-qty="${esc(item.id)}" title="Toca para sumar +1">${esc(qtyStr)}</button>
        ${item.urgent && !item.checked ? `<span class="urgent-badge">● Falta poco</span>` : ""}
        <button type="button" class="check-btn ${item.checked ? "done" : ""}" data-check="${esc(item.id)}" aria-label="${item.checked ? "Desmarcar" : "Marcar comprado"}">${checkSvg}</button>
      </div>
      <div class="card-body">
        <div class="card-title">${esc(item.name)}</div>
        ${item.note || item.description ? `<div class="card-note">${esc(item.note || item.description)}</div>` : ""}
        <div class="card-foot">
          <span class="card-sec-tag">${esc(sec.emoji)} ${esc(sec.name)}</span>
          ${priceStr ? `<span class="card-price">${esc(priceStr)}</span>` : ""}
        </div>
      </div>
    </article>
  `;
}

function renderHeroCard(filteredAll) {
  const total = filteredAll.length;
  if (total === 0) return "";
  const pending = filteredAll.filter((i) => !i.checked);
  const bought = filteredAll.filter((i) => i.checked);
  const urgentCnt = pending.filter((i) => i.urgent).length;
  const pct = Math.round((bought.length / total) * 100);
  const r = 22.5;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const estPending = pending.reduce((sum, i) => sum + lineCost(i), 0) / 100;

  return `
    <section class="hero-card" aria-label="Resumen de tu lista">
      <div class="ring-wrap">
        <svg class="ring-svg" viewBox="0 0 54 54">
          <circle class="ring-track" cx="27" cy="27" r="${r}" />
          <circle class="ring-arc" cx="27" cy="27" r="${r}" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" />
        </svg>
        <span class="ring-pct">${pct}%</span>
      </div>
      <div class="hero-copy">
        <div class="hero-title">
          ${pending.length === 0 ? "¡Todo listo en tu cesta!" : pending.length === 1 ? "Te falta 1 producto" : `Te faltan ${pending.length} productos`}
        </div>
        <div class="hero-sub">
          <span>${bought.length} de ${total}</span>
          ${urgentCnt > 0 ? `<button type="button" class="hero-urgent-btn ${state.onlyUrgent ? "active" : ""}" id="toggleUrgentFilterBtn">● ${urgentCnt} ${urgentCnt === 1 ? "urgente" : "urgentes"}</button>` : ""}
        </div>
      </div>
      ${
        estPending > 0
          ? `
        <div class="hero-total-box">
          <div class="hero-total-lbl">Falta aprox.</div>
          <div class="hero-total-val">${formatMoney(estPending)}</div>
        </div>
      `
          : ""
      }
    </section>
  `;
}

function renderQuickAddBar(placeholder) {
  return `
    <form class="quick-add-form" id="quickAddForm" autocomplete="off">
      <input id="quickAddInput" type="text" aria-label="Añadir rápido" list="suggestions" placeholder="${esc(placeholder)}" maxlength="70" />
      <button type="submit" class="quick-add-submit">Añadir</button>
    </form>
  `;
}

function renderListView() {
  const container = $("mainContent");
  const baseItems = state.items.filter((i) => i.inList && (!market || !i.later) && matchesSearch(i));
  const secFiltered =
    state.activeSection === "all" ? baseItems : baseItems.filter((i) => i.sectionId === state.activeSection);

  const urgentAvailable = secFiltered.some((i) => !i.checked && i.urgent);
  if (!urgentAvailable && state.onlyUrgent) state.onlyUrgent = false;

  const visibleItems = state.onlyUrgent ? secFiltered.filter((i) => !i.checked && i.urgent) : secFiltered;

  const pending = visibleItems
    .filter((i) => !i.checked)
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || (b.createdAt || 0) - (a.createdAt || 0));
  const bought = state.onlyUrgent ? [] : secFiltered.filter((i) => i.checked);

  let html =
    listHeader() +
    (market ? "" : renderHeroCard(secFiltered) + renderQuickAddBar("Ej. 2 kg tomate, jamón…") + quickTools());

  if (pending.length === 0 && bought.length === 0) {
    const isFiltering = market || state.activeSection !== "all" || searchQuery.trim().length > 0;
    html += `
      <div class="empty-state">
        <div class="empty-icon">${isFiltering ? "🔍" : "🧺"}</div>
        <h3>${isFiltering ? "Sin productos aquí" : "Tu cesta está al día"}</h3>
        <p>${isFiltering ? "Prueba otra sección o escribe arriba para añadir uno al instante." : "Escribe arriba (ej. “2 L leche”) o toca + para agregar un producto con foto."}</p>
        <button type="button" class="primary-btn" id="emptyAddBtn">+ Agregar con foto</button>
      </div>
    `;
    container.innerHTML = html;
    bindQuickAdd();
    $("emptyAddBtn")?.addEventListener("click", () =>
      openItemSheet(null, { sectionId: state.activeSection !== "all" ? state.activeSection : undefined }),
    );
    return;
  }

  if (pending.length === 0 && bought.length > 0) {
    html += `
      <div class="done-banner">
        <div>
          <strong>Todo lo visible está en el carrito</strong>
          <span>Limpiar quita estos productos sin registrar el gasto.</span>
        </div>
        <button type="button" class="secondary-btn" id="bannerClearBoughtBtn">Limpiar</button>
      </div>
    `;
  }

  const wrapCls = gridClass();
  let cardCounter = 0;

  if (state.activeSection === "all" && !searchQuery.trim() && !state.onlyUrgent) {
    for (const sec of state.sections) {
      const secItems = pending.filter((i) => i.sectionId === sec.id);
      if (secItems.length === 0) continue;
      const collapsed = !market && !!state.collapsedSections[sec.id];
      html += `
        <section class="section-group ${collapsed ? "collapsed" : ""}">
          <div class="section-head">
            <button type="button" class="section-title-btn" data-collapse="${esc(sec.id)}">
              <span class="sec-dot" style="background:${esc(sec.color)}"></span>
              <span>${esc(sec.name)}</span>
            </button>
            <button type="button" class="section-meta" data-collapse="${esc(sec.id)}" aria-label="Expandir o colapsar">
              <span>${secItems.length}</span>
              <svg class="chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
            </button>
          </div>
          <div class="${wrapCls}">
            ${secItems.map((it) => renderCardHTML(it, sec, state.viewMode, cardCounter++)).join("")}
          </div>
        </section>
      `;
    }
    const knownIds = new Set(state.sections.map((s) => s.id));
    const orphans = pending.filter((i) => !knownIds.has(i.sectionId));
    if (orphans.length > 0) {
      html += `
        <section class="section-group">
          <div class="section-head"><div class="section-title-btn">Otros</div><div class="section-meta">${orphans.length}</div></div>
          <div class="${wrapCls}">${orphans.map((it) => renderCardHTML(it, getSection(it.sectionId), state.viewMode, cardCounter++)).join("")}</div>
        </section>
      `;
    }
  } else if (pending.length > 0) {
    const secLabel = state.onlyUrgent
      ? "Solo urgentes"
      : state.activeSection === "all"
        ? "Resultados"
        : getSection(state.activeSection).name;
    html += `
      <section class="section-group">
        <div class="section-head">
          <div class="section-title-btn">${esc(secLabel)}</div>
          <div class="section-meta">${pending.length}</div>
        </div>
        <div class="${wrapCls}">
          ${pending.map((it) => renderCardHTML(it, getSection(it.sectionId), state.viewMode, cardCounter++)).join("")}
        </div>
      </section>
    `;
  }

  if (bought.length > 0) {
    html += `
      <section class="section-group ${state.boughtCollapsed ? "collapsed" : ""}" style="margin-top:4px;">
        <div class="section-head">
          <button type="button" class="section-title-btn" id="toggleBoughtBtn" style="color:var(--muted);">
            <span>Ya en el carrito · ${bought.length}</span>
            <svg class="chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <button type="button" class="text-action muted" id="clearBoughtBtn">Limpiar (${bought.length})</button>
        </div>
        <div class="${wrapCls}">
          ${bought.map((it) => renderCardHTML(it, getSection(it.sectionId), state.viewMode, 0)).join("")}
        </div>
      </section>
    `;
  }

  container.innerHTML = html;
  bindQuickAdd();
  bindCardEvents(container);

  $("toggleUrgentFilterBtn")?.addEventListener("click", () => {
    haptic(6);
    state.onlyUrgent = !state.onlyUrgent;
    scheduleSave();
    renderAll();
  });
  container.querySelectorAll("[data-collapse]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.dataset.collapse;
      state.collapsedSections[sid] = !state.collapsedSections[sid];
      scheduleSave();
      renderAll();
    });
  });
  $("toggleBoughtBtn")?.addEventListener("click", () => {
    state.boughtCollapsed = !state.boughtCollapsed;
    scheduleSave();
    renderAll();
  });
  const doClearBought = () => {
    const targets = bought;
    if (!targets.length) return;
    const prev = targets.map((t) => ({
      id: t.id,
      inList: t.inList,
      checked: t.checked,
      snapshot: { ...t },
      removed: !t.habitual,
    }));
    targets.forEach((t) => {
      if (t.habitual) {
        t.inList = false;
        t.checked = false;
      } else {
        state.items = state.items.filter((x) => x.id !== t.id);
      }
    });
    haptic(10);
    scheduleSave();
    renderAll();
    showToast(
      `${targets.length} ${targets.length === 1 ? "producto limpiado" : "productos limpiados"}`,
      "Deshacer",
      () => {
        prev.forEach((p) => {
          const found = state.items.find((x) => x.id === p.id);
          if (found) {
            found.inList = p.inList;
            found.checked = p.checked;
          } else if (p.removed) state.items.push(p.snapshot);
        });
        scheduleSave();
        renderAll();
      },
    );
  };
  $("clearBoughtBtn")?.addEventListener("click", doClearBought);
  $("bannerClearBoughtBtn")?.addEventListener("click", doClearBought);
}

function renderHabitualsView() {
  const container = $("mainContent");
  let items = state.items.filter((i) => i.habitual && matchesSearch(i));
  if (state.activeSection !== "all") items = items.filter((i) => i.sectionId === state.activeSection);

  if (items.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⭐</div>
        <h3>Sin habituales aquí</h3>
        <p>Al guardar cualquier producto puedes dejarlo en Habituales para reagregarlo en 1 toque.</p>
        <button type="button" class="primary-btn" id="emptyHabBtn">+ Nuevo habitual</button>
      </div>
    `;
    $("emptyHabBtn")?.addEventListener("click", () => openItemSheet(null, { habitual: true, inList: false }));
    return;
  }

  const wrapCls = gridClass();
  let html = `
    <div class="info-callout" style="padding:11px 14px;">
      Toca <strong>+ Agregar</strong> para mandar cualquier favorito directo a <strong>Comprar</strong>.
    </div>
    <div class="${wrapCls}">
      ${items
        .map((it, idx) => {
          const sec = getSection(it.sectionId);
          const isIn = !!it.inList;
          if (state.viewMode === "list") {
            return `
            <article class="list-row" data-edit="${esc(it.id)}">
              <div class="list-thumb ${isCutoutItem(it) ? "cutout-stage" : ""}" style="${getItemPhotoSrc(it) ? "" : emojiBackdrop(sec.color)}">
                ${getItemPhotoSrc(it) ? `<img loading="lazy" src="${getItemPhotoSrc(it)}" alt="${esc(it.name)}" />` : esc(it.emoji || sec.emoji)}
              </div>
              <div class="list-main">
                <div class="list-title">${esc(it.name)}</div>
                <div class="list-sub">${esc(sec.emoji)} ${esc(sec.name)}${it.note ? " · " + esc(it.note) : ""}</div>
              </div>
              <button type="button" class="add-back-chip ${isIn ? "in-list" : ""}" style="position:static" data-toggle-inlist="${esc(it.id)}">
                ${isIn ? "✓ En lista" : "+ Agregar"}
              </button>
            </article>
          `;
          }
          const priceStr = formatMoney(lineCost(it) / 100);
          return `
          <article class="card" data-edit="${esc(it.id)}" style="animation-delay:${Math.min(idx * 25, 200)}ms">
            <div class="card-media ${isCutoutItem(it) ? "cutout-stage" : ""}">
              ${renderMedia(it, sec)}
              <button type="button" class="qty-badge" data-bump-qty="${esc(it.id)}">${esc(formatQty(it.qty, it.unit))}</button>
              <button type="button" class="add-back-chip ${isIn ? "in-list" : ""}" data-toggle-inlist="${esc(it.id)}">
                ${isIn ? "✓ En lista" : "+ Agregar"}
              </button>
            </div>
            <div class="card-body">
              <div class="card-title">${esc(it.name)}</div>
              ${it.note ? `<div class="card-note">${esc(it.note)}</div>` : ""}
              <div class="card-foot">
                <span class="card-sec-tag">${esc(sec.emoji)} ${esc(sec.name)}</span>
                ${priceStr ? `<span class="card-price">${esc(priceStr)}</span>` : ""}
              </div>
            </div>
          </article>
        `;
        })
        .join("")}
    </div>
  `;
  container.innerHTML = html;
  bindCardEvents(container);
}

function renderSettingsView() {
  const container = $("mainContent");
  const activeCount = state.items.filter((i) => i.inList && !i.checked).length;
  const habCount = state.items.filter((i) => i.habitual).length;
  const photoCount = customPhotos.size;

  container.innerHTML = `
    <div class="stats-grid">
      <div class="stat-tile"><div class="stat-num">${activeCount}</div><div class="stat-lbl">Por comprar</div></div>
      <div class="stat-tile"><div class="stat-num">${habCount}</div><div class="stat-lbl">Habituales</div></div>
      <div class="stat-tile"><div class="stat-num">${state.sections.length}</div><div class="stat-lbl">Secciones</div></div>
    </div>

    <div class="group-label">Apariencia</div>
    <section class="panel">
      <div class="setting-row">
        <div class="setting-copy">
          <strong>Tono de acento</strong>
          <span>Personaliza el brillo de tu interfaz oscura</span>
        </div>
        <div class="accent-picker">
          ${ACCENTS.map(
            (a) => `
            <button type="button" class="accent-swatch ${(state.accent || "sage") === a.id ? "active" : ""}" style="background-color:${a.hex}" data-accent-pick="${a.id}" title="${a.label}" aria-label="${a.label}"></button>
          `,
          ).join("")}
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-copy">
          <strong>Tamaño de recuadros</strong>
          <span>Cuadrícula doble o tarjetas editoriales grandes</span>
        </div>
        <div class="segmented">
          <button type="button" class="seg-btn ${state.cardDensity !== "editorial" ? "active" : ""}" data-density="standard">Doble</button>
          <button type="button" class="seg-btn ${state.cardDensity === "editorial" ? "active" : ""}" data-density="editorial">Grande</button>
        </div>
      </div>
    </section>

    <div class="group-label">Tus secciones</div>
    <section class="panel">
      <div class="panel-head">
        <h2>Orden y categorías</h2>
        <button type="button" class="text-action" id="manageNewSecBtn">+ Nueva sección</button>
      </div>
      <div>
        ${state.sections
          .map((sec, idx) => {
            const cnt = state.items.filter((i) => i.sectionId === sec.id && i.inList && !i.checked).length;
            return `
            <div class="sec-manage-row">
              <div class="sec-manage-left">
                <div class="sec-emoji-box" style="box-shadow: inset 0 0 0 1px ${esc(sec.color)}33;">${esc(sec.emoji)}</div>
                <div style="min-width:0">
                  <div class="sec-manage-name">${esc(sec.name)}</div>
                  <div class="sec-manage-sub">${cnt} ${cnt === 1 ? "pendiente" : "pendientes"}</div>
                </div>
              </div>
              <div class="sec-manage-actions">
                <button type="button" class="mini-btn" data-move-up="${idx}" ${idx === 0 ? "disabled style='opacity:.28'" : ""} aria-label="Subir">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>
                </button>
                <button type="button" class="mini-btn" data-move-down="${idx}" ${idx === state.sections.length - 1 ? "disabled style='opacity:.28'" : ""} aria-label="Bajar">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                <button type="button" class="mini-btn" data-edit-sec="${esc(sec.id)}" aria-label="Editar">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
              </div>
            </div>
          `;
          })
          .join("")}
      </div>
    </section>

    <div class="group-label">Respaldo y datos locales</div>
    <section class="panel">
      <div class="setting-row">
        <div class="setting-copy">
          <strong>Fotos sin fondo</strong>
          <span>Recorta los productos guardados y conserva los originales.</span>
        </div>
        <button type="button" class="secondary-btn" id="batchCutouts">Recortar</button>
      </div>
      <div class="setting-row">
        <div class="setting-copy">
          <strong>Exportar respaldo</strong>
          <span>Incluye listas, secciones y ${photoCount} ${photoCount === 1 ? "foto propia" : "fotos propias"}</span>
        </div>
        <button type="button" class="secondary-btn" id="btnExportJson">Exportar</button>
      </div>
      <div class="setting-row">
        <div class="setting-copy">
          <strong>Importar respaldo</strong>
          <span>Recupera tus datos desde un archivo .json</span>
        </div>
        <button type="button" class="secondary-btn" id="btnImportJson">Importar</button>
      </div>
      <div class="setting-row">
        <div class="setting-copy">
          <strong>Restaurar productos de ejemplo</strong>
          <span>Vuelve a los 10 recuadros iniciales</span>
        </div>
        <button type="button" class="secondary-btn" id="btnAskReset">${confirmReset ? "Cancelar" : "Restaurar"}</button>
      </div>
      ${
        confirmReset
          ? `
        <div class="inline-confirm">
          <span style="flex:1">Se borrarán todas tus listas, fotos e historial. Exporta una copia antes de seguir.</span>
          <button type="button" class="danger-btn" style="height:34px;padding:0 12px;" id="btnConfirmReset">Sí, restaurar</button>
        </div>
      `
          : ""
      }
    </section>
  `;

  container.querySelectorAll("[data-accent-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      haptic(6);
      state.accent = btn.dataset.accentPick;
      scheduleSave();
      renderAll();
    });
  });
  container.querySelectorAll("[data-density]").forEach((btn) => {
    btn.addEventListener("click", () => {
      haptic(6);
      state.cardDensity = btn.dataset.density;
      state.viewMode = "grid";
      scheduleSave();
      renderAll();
    });
  });
  $("manageNewSecBtn")?.addEventListener("click", () => openSectionSheet(null));
  container.querySelectorAll("[data-edit-sec]").forEach((btn) => {
    btn.addEventListener("click", () => openSectionSheet(btn.dataset.editSec));
  });
  container.querySelectorAll("[data-move-up]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.moveUp);
      if (idx <= 0) return;
      [state.sections[idx - 1], state.sections[idx]] = [state.sections[idx], state.sections[idx - 1]];
      scheduleSave();
      renderAll();
    });
  });
  container.querySelectorAll("[data-move-down]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.moveDown);
      if (idx >= state.sections.length - 1) return;
      [state.sections[idx + 1], state.sections[idx]] = [state.sections[idx], state.sections[idx + 1]];
      scheduleSave();
      renderAll();
    });
  });
  $("btnExportJson")?.addEventListener("click", exportBackup);
  $("batchCutouts")?.addEventListener("click", offerCutoutBatch);
  $("btnImportJson")?.addEventListener("click", () => $("importJsonInput").click());
  $("btnAskReset")?.addEventListener("click", () => {
    confirmReset = !confirmReset;
    renderAll();
  });
  $("btnConfirmReset")?.addEventListener("click", () => {
    state = upgrade(defaultState());
    storedPhotos.clear();
    customPhotos.clear();
    confirmReset = false;
    scheduleSave();
    renderAll();
    showToast("Datos iniciales restaurados");
  });
}

function bindCardEvents(container) {
  bindGestures(container);
  container.querySelectorAll("[data-bump-qty]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = state.items.find((x) => x.id === btn.dataset.bumpQty);
      if (!item) return;
      const qty = adjustedQty(item.qty, 1);
      if (qty <= item.qty || !Number.isSafeInteger(lineCost({ ...item, qty }))) return;
      item.qty = qty;
      haptic(6);
      scheduleSave();
      btn.textContent = formatQty(item.qty, item.unit);
      const price = btn.closest("article").querySelector(".card-price");
      if (price) price.textContent = formatMoney(lineCost(item) / 100);
      if (state.activeTab === "list") {
        const visible = live(currentList()).filter(
          (i) => matchesSearch(i) && (state.activeSection === "all" || i.sectionId === state.activeSection),
        );
        const pending = visible.filter((i) => !i.checked).reduce((a, i) => a + lineCost(i), 0);
        const total = container.querySelector(".hero-total-val");
        if (total) total.textContent = cash(pending);
        const balance = container.querySelector(".balance");
        if (balance) {
          const opened = balance.open;
          const temp = document.createElement("template");
          temp.innerHTML = listHeader();
          temp.content.firstElementChild.open = opened;
          balance.replaceWith(temp.content.firstElementChild);
        }
        renderBar();
      }
    });
  });

  container.querySelectorAll("[data-check]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = state.items.find((x) => x.id === btn.dataset.check);
      if (!item) return;
      item.checked = !item.checked;
      item.later = false;
      haptic(item.checked ? 12 : 6);
      scheduleSave();
      renderAll();
      if (item.checked) {
        showToast(`${item.name} en el carrito`, "Deshacer", () => {
          item.checked = false;
          scheduleSave();
          renderAll();
        });
      }
    });
  });

  container.querySelectorAll("[data-toggle-inlist]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = state.items.find((x) => x.id === btn.dataset.toggleInlist);
      if (!item) return;
      item.inList = !item.inList;
      if (item.inList) item.checked = item.later = false;
      haptic(8);
      scheduleSave();
      renderAll();
      showToast(item.inList ? `${item.name} agregado a Comprar` : `${item.name} quitado de la lista`);
    });
  });

  container.querySelectorAll("[data-edit]").forEach((card) => {
    card.addEventListener("click", () => openItemSheet(card.dataset.edit));
  });
}

/* Modal Controls */
function closeModal(id) {
  if (id === "itemBackdrop") {
    clearTimeout(cutoutTimer);
    draftItem = null;
    schedulePhotoCleanup();
  }
  $(id).classList.remove("open");
  $(id).setAttribute("aria-hidden", "true");
  syncSheetDepth();
}
document
  .querySelectorAll("[data-close]")
  .forEach((btn) => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
document.querySelectorAll(".backdrop").forEach((bd) =>
  bd.addEventListener("click", (e) => {
    if (e.target === bd) closeModal(bd.id);
  }),
);
document.addEventListener("keydown", (e) => {
  if ($("photoViewer").hasAttribute("open")) {
    if (e.key === "Escape") { e.preventDefault(); $("photoClose").click(); }
    return;
  }
  if (e.key === "Escape") document.querySelectorAll(".backdrop.open").forEach((bd) => closeModal(bd.id));
});

/* Global Actions */
$("fabBtn").addEventListener("click", () => {
  if (!ready) return;
  haptic(8);
  openItemSheet(null, { inList: state.activeTab !== "habituals", habitual: true });
});

$("searchToggleBtn").addEventListener("click", () => {
  const open = $("searchWrap").classList.toggle("open");
  $("searchToggleBtn").classList.toggle("active", open);
  if (open) setTimeout(() => $("searchInput").focus(), 60);
  else {
    searchQuery = "";
    $("searchInput").value = "";
    renderAll();
  }
});

$("searchInput").addEventListener("input", (e) => {
  searchQuery = e.target.value;
  if (state.activeTab === "list") renderListView();
  else if (state.activeTab === "habituals") renderHabitualsView();
});
$("searchClearBtn").addEventListener("click", () => {
  searchQuery = "";
  $("searchInput").value = "";
  $("searchInput").focus();
  renderAll();
});

$("viewToggleBtn").addEventListener("click", () => {
  haptic(6);
  state.viewMode = state.viewMode === "grid" ? "list" : "grid";
  scheduleSave();
  renderAll();
});

$("offlineStatusBtn").addEventListener("click", () => {
  $("storageInfoText").textContent =
    storageBackend + " · " + state.lists.length + " listas · " + photoIDs(state).length + " imágenes";
  $("infoBackdrop").classList.add("open");
  $("infoBackdrop").setAttribute("aria-hidden", "false");
  syncSheetDepth();
});

$("infoExportBtn").addEventListener("click", exportBackup);
$("infoImportBtn").addEventListener("click", () => $("importJsonInput").click());

document.querySelectorAll(".dock-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!ready) return;
    haptic(5);
    go(btn.dataset.tab, state.current, false);
  });
});
