const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const url = pathToFileURL(path.resolve("Cesta/Resources/index.html")).href;
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(4500);
  page.on("pageerror", (err) => {
    console.error(err);
    errors.push(err.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  const click = (s) => page.locator(s).first().click();
  const act = (a) => click('[data-action="' + a + '"]');
  const tab = (t) => click('[data-tab="' + t + '"]');
  const fill = (id, x) => page.fill("#" + id, x);
  const value = (code) => page.evaluate(code);
  const saved = () => page.waitForFunction(() => ready && !dirty && !saving);
  const open = async () => {
    await page.goto(url);
    await saved();
  };
  try {
    await open();
    assert.equal(await value("state.items.length"), 10);
    await tab("list");
    await click("#searchToggleBtn");
    await fill("searchInput", "huevos");
    await click("#clearBoughtBtn");
    assert.deepEqual(await value("state.items.filter(x=>x.checked).map(x=>x.id)"), ["it-7"]);
    await click("#toastAction");
    assert.equal(await value("state.items.filter(x=>x.checked).length"), 2);
    await tab("home");
    await act("newList");
    await fill("listName", "Mercado");
    await fill("limit", "120");
    await fill("store", "Centro");
    await click("#listForm .primary-btn");
    await fill("quickAddInput", "3 limones, 2 galletas");
    await click(".quick-add-submit");
    assert.deepEqual(await value("state.items.map(i=>i.name)"), ["Galletas", "Limones"]);
    await page.locator("[data-edit]").filter({ hasText: "Galletas" }).click();
    await fill("fPrice", "50");
    await fill("barcode", "1234567");
    await click("#btnSaveItem");
    await act("market");
    await page.locator("[data-edit]").filter({ hasText: "Galletas" }).locator("[data-check]").click();
    assert.equal(await value("totals(currentList()).cart"), 10000);
    await act("checkout");
    await click("#finish");
    await saved();
    await page.reload();
    await saved();
    assert.equal(await value("state.history[0].total"), 10000);
    assert.equal(await value("state.history[0].store"), "Centro");
    assert.equal(await value("state.lists[0].items.length"), 10);
    await act("history");
    await act("compare");
    assert.match(await page.innerText("#popup"), /Centro/);
    await click("#popup [data-action=history]");
    await click("#popup .visit summary");
    await click("[data-repeat]");
    await act("scan");
    await fill("manualCode", "1234567");
    await click("#lookup");
    assert.equal(await value("state.items.length"), 2);
    await act("receipt");
    await fill("ticket", "Pan 25.00\nIVA 1.00\nTotal 25.00");
    await click("#accept");
    await click("#finish");
    await saved();
    assert.equal(await value("state.history[0].total"), 2500);
    await tab("sections");
    await page.selectOption("#theme", "light");
    await click("#large");
    await saved();
    await tab("list");
    await click("#fabBtn");
    await fill("fName", "Foto local");
    await page.setInputFiles("#galleryInput", "Cesta/Resources/images/leche.jpg");
    await page.waitForFunction(() => draftItem.photoType === "custom");
    await click("#btnSaveItem");
    await saved();
    assert.equal(await value("photoIDs(state).length"), 2);
    const download = page.waitForEvent("download");
    await tab("sections");
    await click("#btnExportJson");
    const file = await (await download).path();
    await page.setInputFiles("#importJsonInput", {
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from('{"state":{"sections":[],"items":[]}}'),
    });
    await page.waitForFunction(() =>
      document.getElementById("toastMsg").textContent.includes("incompatible"),
    );
    assert.equal(await value("state.history.length"), 2);
    await page.setInputFiles("#importJsonInput", file);
    await click("#restore");
    await saved();
    assert.equal(await value("photoIDs(state).length"), 2);
    await page.reload();
    await saved();
    assert.equal(await value("state.theme"), "light");
    assert.equal(await value("state.history.length"), 2);
    await tab("list");
    await click("[data-bump-qty]");
    await saved();
    await tab("sections");
    await act("recover");
    await click("#restore");
    await saved();
    assert.equal(await value("photoIDs(state).length"), 2);
    const invalid = await value("JSON.stringify({app:'Cesta',state:{...state,version:999}})");
    await page.setInputFiles("#importJsonInput", {
      name: "future.json",
      mimeType: "application/json",
      buffer: Buffer.from(invalid),
    });
    await page.waitForFunction(() =>
      document.getElementById("toastMsg").textContent.includes("incompatible"),
    );
    assert.equal(await value("state.history.length"), 2);
    console.log("OK • filtro, deshacer, listas, carrito, historial, código, ticket, fotos y respaldos");
    await page.addInitScript(() => {
      window.mock = {};
      window.webkit = {
        messageHandlers: {
          cesta: {
            postMessage: async (m) => {
              const store = window.mock;
              switch (m.op) {
                case "save":
                  if (store.fail) throw Error("disk");
                  store.snapshot = m;
                  return true;
                case "load":
                  return store.snapshot || null;
                case "createShared":
                  store.file = m.text;
                  return "handle";
                case "readShared":
                  return store.file;
                case "writeShared":
                  if (m.expected !== store.file) throw Error();
                  store.file = m.text;
                  return true;
                case "shortcut":
                  return "";
                default:
                  return true;
              }
            },
          },
        },
      };
    });
    await page.reload();
    await saved();
    await act("sharing");
    await act("create");
    await page.waitForFunction(() => currentList().link);
    assert.equal(await value("mock.file.includes('photoRef')"), false);
    await value("state.items[0].qty=77;scheduleSave();syncList(currentList())");
    assert.equal(await value("JSON.parse(mock.file).list.items[0].qty"), 77);
    await value(
      "mock.file=JSON.stringify({...JSON.parse(mock.file),revision:'remote',list:{...JSON.parse(mock.file).list,name:'Remoto'}});syncList(currentList())",
    );
    assert.equal(await value("currentList().name"), "Remoto");
    await value(
      "mock.file=JSON.stringify({...JSON.parse(mock.file),revision:'other'});state.items[0].qty=1;syncList(currentList())",
    );
    assert.equal(await value("state.lists.length"), 2);
    await saved();
    await value("mock.fail=true; scheduleSave();persistNow()");
    await page.waitForSelector("#retrySave");
    await value("mock.fail=false");
    await click("#retrySave");
    await saved();
    console.log("OK • puente simulado, guardado fallido, reintento, sincronización y conflicto");
    await value("mock.snapshot={state:{version:7,items:[],sections:[]}};loadData()");
    assert.equal(await value("ready"), false);
    assert.equal(await page.locator("#recover").count(), 1);
    await value("mock.snapshot={state:defaultState(),legacy:true};loadData()");
    await saved();
    assert.equal(await value("mock.snapshot.state.version"), 8);
    assert.equal(await value("totals(currentList()).total"), 71100);
    await tab("list");
    await act("market");
    await page
      .locator("[data-edit]")
      .first()
      .evaluate((el) => {
        for (const [event, x] of [
          ["pointerdown", 220],
          ["pointermove", 135],
          ["pointerup", 80],
        ]) {
          el.dispatchEvent(new PointerEvent(event, { clientX: x, clientY: 10, bubbles: true }));
        }
      });
    assert.equal(await value("state.items.filter(i=>i.later).length"), 1);
    await act("resume");
    assert.equal(await value("state.items.filter(i=>i.later).length"), 0);
    console.log("OK • lectura fallida, migración v7 y gesto de posponer");
    assert.deepEqual(errors, []);
  } catch (err) {
    console.error((await page.locator("body").innerText()).slice(0, 1000));
    throw err;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
