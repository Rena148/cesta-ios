const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const url = pathToFileURL(path.resolve("Cesta/Resources/index.html")).href;
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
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
    await page.waitForSelector("#toast.show #toastAction");
    assert.match(await page.innerText("#toastMsg"), /Compra guardada/);
    assert.ok(await value(`document.getElementById("toastMsg").offsetHeight <= 42 &&
      document.getElementById("toastAction").offsetHeight >= 44 &&
      parseFloat(getComputedStyle(document.getElementById("toast")).borderRadius) <= 10`));
    await click("#toastAction");
    assert.equal(await page.innerText("#popTitle"),"Historial");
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
    assert.equal(await page.inputValue("#scanName"), "Galletas");
    await click("#useScan");
    assert.equal(await value("state.items.length"), 2);
    await act("receipt");
    await fill("ticket", "Pan 25.00\nIVA 1.00\nTotal 25.00");
    await page.uncheck("#onlyList");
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
                  Object.assign(store.photos ||= {}, m.customPhotos);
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
                case "liveScan":
                  return store.live;
                case "scan":
                  return store.codes;
                case "shelf":
                  return "OUR PRICE $3 98\nUNIT PRICE 42¢";
                case "receipt":
                  return "Walmart\nST# 1234 OP# 01\nCREAMER 036000291452 F 3.98 N\nCREAMER 036000291452 F 3.98 N\nSUBTOTAL 7.96\nTOTAL 7.96\n12/23/25 10:56";
                case "productPhoto":
                  store.imageUrl = m.url;
                  if (store.slowPhoto) return new Promise((resolve) => { store.finishPhoto = resolve; });
                  return store.photo;
                case "photo":
                  return store.photos[m.key];
                case "foreground":
                  return store.mask || null;
                case "presetPhoto":
                  return store.photo;
                case "product":
                  (store.queries ||= []).push(m);
                  if (store.offline) throw Error("offline");
                  if (store.delayed) return new Promise((resolve) => { store.resolve = resolve; });
                  if (m.provider === "walmart") return { itemID: "12345678901" };
                  if (m.provider === "food")
                    return { product: { code: m.code, product_name_en: "Food", quantity: "12 oz" } };
                  return { items: store.products || [] };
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
    await value(() => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#b02427";
      ctx.fillRect(100,15,100,120);
      ctx.fillStyle = "#fff";
      ctx.fillRect(110,55,80,45);
      mock.mask = canvas.toDataURL("image/png");
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillRect(0,0,300,150);
      mock.photo = canvas.toDataURL("image/jpeg", .95);
      mock.live = { value: "0049000042566" };
      mock.products = [{ upc: "049000042566", title: "Soda", description: "Bebida sin azúcar", images: ["https://i5.walmartimages.com/a.jpg"],
        offers: [{ domain: "walmart.com", currency: "", price: 5.49, updated_t: Date.now()/1000-100 }] }];
    });
    await act("scan");
    await click("#liveScan");
    assert.equal(await value("mock.queries"), undefined);
    assert.equal(await page.inputValue("#scanStore"), "walmart");
    await click("#getProduct");
    await page.waitForSelector("#useOffer");
    assert.equal(await page.inputValue("#scanName"), "Soda");
    assert.equal(await page.innerText("#scanDescription"), "Bebida sin azúcar");
    await page.waitForFunction(() => document.getElementById("scanPhoto").naturalWidth > 0);
    await click("#scanPhoto");
    await page.waitForSelector("#photoViewer[open]");
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue("#scanName"), "Soda");
    assert.equal(await page.isVisible("#popup"), true);
    assert.equal(await value("mock.imageUrl"), "https://i5.walmartimages.com/a.jpg");
    assert.equal(await page.inputValue("#scanPrice"), "");
    assert.deepEqual(await value("mock.queries"), [{ op: "product", provider: "upc", code: "049000042566" }]);
    await page.selectOption("#scanStore", "costco");
    assert.equal(await page.locator("#useOffer").count(), 0);
    assert.match(await page.getAttribute("#shopLink", "href"), /^https:\/\/www\.costco\.com\//);
    await page.selectOption("#scanStore", "walmart");
    await click("#useOffer");
    assert.equal(await page.inputValue("#scanPrice"), "5.49");
    const pricePicker = page.waitForEvent("filechooser");
    await click("#shelf");
    await (await pricePicker).setFiles("Cesta/Resources/images/leche.jpg");
    await page.waitForSelector("#shelfOptions button");
    assert.equal(await page.locator("#shelfOptions button").count(), 2);
    assert.equal(await page.inputValue("#scanPrice"), "5.49");
    await click("#shelfOptions button");
    await click("#useScan");
    await saved();
    assert.equal(await value("state.items[0].price"), 3.98);
    assert.equal(await value("mock.snapshot.customPhotos[state.items[0].origPhotoRef]"), await value("mock.photo"));
    assert.equal(await value("state.items[0].bgMethod"), "vision");
    assert.equal(await value("state.items[0].photoFit"), "cutout");
    assert.ok(await value("photoPlane(getItemPhotoSrc(state.items[0])).then(p => usableMask(p.pixels,false))"));
    assert.equal(await value("decodeSnapshot(mock.snapshot).next.items[0].description"), "Bebida sin azúcar");
    await value("productCache.clear();mock.offline=true");
    await value("state.items[0].checked=true; state.items[0].qty=2; state.items[0].priceMode='total'");
    await act("scan");
    await fill("manualCode", "00049000042566");
    await click("#lookup");
    assert.equal(await page.inputValue("#scanName"), "Soda");
    assert.equal(await page.innerText("#scanPriceLabel"), "Total del producto ($)");
    assert.equal(await page.innerText("#scanDescription"), "Bebida sin azúcar");
    assert.equal(await page.getAttribute("#scanPhoto", "src"), await value("getItemPhotoSrc(state.items[0])"));
    await click("#useScan");
    assert.deepEqual(await value("[state.items.length,state.items[0].checked,lineCost(state.items[0])]"), [11,true,398]);
    await act("scan");
    await value("mock.offline=false");
    await click("#autoProduct");
    await value('mock.codes=[{value:"https://example.com/login"},{value:"036000291452"},{value:"0036000291452"},{value:"1234567"}]');
    const codePicker = page.waitForEvent("filechooser");
    await click("#fileScan");
    await (await codePicker).setFiles("Cesta/Resources/images/leche.jpg");
    await page.waitForSelector("#scanNotice button");
    assert.equal(await page.locator("#scanNotice button").count(), 2);
    await click("#scanNotice button");
    await page.waitForFunction(() => document.getElementById("scanName").value === "Food");
    assert.equal(await value("mock.queries.at(-1).provider"), "food");
    await click("#againScan");
    await value("mock.offline=true");
    await fill("manualCode", "5449000000996");
    await click("#lookup");
    await page.waitForFunction(() => document.getElementById("productStatus").textContent.includes("conexión"));
    await fill("scanName", "Manual");
    await click("#scanDetails");
    assert.equal(await page.inputValue("#fName"), "Manual");
    await value("mock.offline=false; mock.delayed=true");
    await click("#readCode");
    await click("#lookup");
    await page.waitForFunction(() => !!mock.resolve);
    await fill("scanName", "Mi nombre");
    await value('mock.slowPhoto=true;mock.resolve({items:[{upc:"5449000000996",title:"Otro nombre",description:"Descripción",images:["https://i5.walmartimages.com/b.jpg"]}]})');
    await page.waitForFunction(() => !!mock.finishPhoto);
    await click("#skipPhoto");
    await value("mock.finishPhoto(mock.photo)");
    await click("#useScan");
    assert.equal(await page.inputValue("#fName"), "Mi nombre");
    assert.equal(await page.inputValue("#fDescription"), "Descripción");
    assert.notEqual(await value("draftItem.photoType"), "custom");
    await click("#btnSaveItem");
    await saved();
    assert.equal(await value("state.items[0].barcode"), "5449000000996");
    await act("scan");
    await fill("manualCode", "012345678905");
    await value("mock.resolve=null");
    await click("#lookup");
    await page.waitForFunction(() => !!mock.resolve);
    await click("#againScan");
    await fill("manualCode", "https://www.walmart.com/ip/Whole-Milk/1234567?campaign=test");
    await click("#lookup");
    await value('mock.resolve({items:[{upc:"012345678905",title:"Respuesta tardía"}]})');
    assert.equal(await page.inputValue("#scanName"), "Whole Milk");
    assert.equal(await page.getAttribute("#shopLink", "href"), "https://www.walmart.com/ip/Whole-Milk/1234567");
    assert.equal(await value("state.items.length"), 12);
    await page.setViewportSize({ width: 320, height: 640 });
    await value("state.large=true;updateAppearance()");
    assert.ok(await value('document.querySelector(".pop").scrollWidth <= document.querySelector(".pop").clientWidth'));
    await click("#popup [data-action=close]");
    await value("openItemSheet(state.items.find(i => i.name==='Soda').id)");
    await click("#btnCompareBg");
    assert.equal(await page.getAttribute("#itemPhotoPreview img", "src"), await value("mock.photo"));
    await click("#btnRestoreBg");
    assert.equal(await value("draftItem.photoRef === draftItem.origPhotoRef"), true);
    await click("#btnSaveItem");
    await saved();
    await value("mock.mask=null");
    await act("market");
    await tab("sections");
    await click("#batchCutouts");
    await click("#startCutouts");
    await page.waitForFunction(() => document.getElementById("batchProgress").textContent.includes("aplicados"));
    await saved();
    assert.equal(await value("state.items.find(i=>i.name==='Soda').bgMethod"), "border");
    assert.ok(await value("state.items.filter(i=>i.bgCutout).every(i=>i.origPhotoRef && mock.photos[i.origPhotoRef]===mock.photo)"));
    console.log("OK • recorte automático, original, restauración y recorte en lote sin Vision");
    await click("#popup [data-action=close]");
    await tab("home");
    await act("newList");
    await fill("listName","Walmart");
    await click("#listForm .primary-btn");
    await value(() => {
      mock.delayed = mock.slowPhoto = false;
      mock.live = { value: "w-mt.co/q/10aBC2D03E0000", tag: { title: "1CT ORN EXAMPLE", priceText: "$14 98" } };
      mock.codes = [mock.live, { value: "w-mt.co/q/10aBC2D03F0000", tag: { title: "SECOND", priceText: "$1748" } }];
    });
    await act("scan");
    await click("#liveScan");
    await page.waitForFunction(() => document.getElementById("tagStatus")?.textContent.includes("12345678901"));
    assert.deepEqual(await value("mock.queries.at(-1)"), { op: "product", provider: "walmart", code: "10aBC2D03E0000" });
    assert.equal(await page.getAttribute("#shopLink", "href"), "https://www.walmart.com/ip/12345678901");
    assert.equal(await page.inputValue("#scanPrice"), "14.98");
    assert.equal(await page.inputValue("#scanName"), "1CT ORN EXAMPLE");
    await fill("scanQty", "3");
    await value("mock.live={value:'036000291452'}");
    await click("#scanPackage");
    assert.equal(await page.inputValue("#scanPrice"), "14.98");
    assert.equal(await page.inputValue("#scanQty"), "3");
    await click("#againScan");
    await value("mock.offline=true");
    const tags = page.waitForEvent("filechooser");
    await click("#labelScan");
    await (await tags).setFiles("Cesta/Resources/images/leche.jpg");
    await page.waitForSelector("#scanNotice button");
    assert.match(await page.innerText("#scanNotice"), /14\.98.*17\.48/s);
    await page.locator("#scanNotice button").nth(1).click();
    await page.waitForFunction(() => document.getElementById("resolveTag")?.textContent === "Reintentar");
    assert.equal(await page.inputValue("#scanName"), "SECOND");
    assert.equal(await page.inputValue("#scanPrice"), "");
    assert.equal(await page.locator("#shelfOptions button").count(), 1);
    await click("#shelfOptions button");
    assert.equal(await page.inputValue("#scanPrice"), "17.48");
    await click("#popup [data-action=close]");
    console.log("OK • QR de Walmart, consulta, barras, etiquetas vecinas y modo sin conexión");
    await value("mock.offline=false;mock.codes=[{value:'036000291452'}]");
    await act("scan");
    await click("#autoProduct");
    const tag = page.waitForEvent("filechooser");
    await click("#labelScan");
    await (await tag).setFiles("Cesta/Resources/images/leche.jpg");
    await page.waitForSelector("#shelfOptions button");
    assert.equal(await page.inputValue("#scanPrice"), "");
    assert.equal(await page.locator("#shelfOptions button").count(), 2);
    await fill("scanName","Crema de café");
    await fill("scanQty","2");
    await click("#shelfOptions button");
    assert.match(await page.innerText("#scanSubtotal"), /7\.96/);
    await click("#scanCart");
    await saved();
    assert.equal(await value("totals(currentList()).cart"), 796);
    await value("addText('Otro',5,true);scheduleSave()");
    await saved();
    const previous = await value("JSON.stringify(state.items)");
    await act("receipt");
    const receipt = page.waitForEvent("filechooser");
    await click("#receiptFile");
    await (await receipt).setFiles("Cesta/Resources/images/leche.jpg");
    await page.waitForFunction(() => document.getElementById("ticket").value.includes("CREAMER"));
    await click("#accept");
    assert.equal(await page.inputValue("#checkoutStore"), "Walmart #1234");
    assert.equal(await page.inputValue("#checkoutDate"), "2025-12-23");
    assert.equal(await page.inputValue("#qty0"), "2");
    assert.match(await page.innerText("#sum"), /Coincide/);
    await fill("cost0","8.00");
    assert.match(await page.innerText("#sum"), /Revisa/);
    await fill("cost0","7.96");
    assert.match(await page.innerText("#each0"), /3\.98/);
    assert.match(await page.innerText("#match0 option:checked"), /Crema de café/);
    assert.equal(await value("JSON.stringify(state.items)"), previous);
    await click("#finish");
    await saved();
    assert.equal(await value("totals(currentList()).cart"),500);
    assert.equal(await value("state.items.length"),2);
    assert.equal(await value("state.history.find(h=>h.store==='Walmart #1234').total"),796);
    await tab("list");
    await act("scan");
    await fill("manualCode","036000291452");
    await click("#lookup");
    assert.match(await page.innerText("#lastPaid"), /Walmart #1234/);
    assert.equal(await page.inputValue("#scanPrice"),"");
    await click("#useHistory");
    assert.equal(await page.inputValue("#scanPrice"), "3.98");
    console.log("OK • foto única de etiqueta, cantidades, ticket de sucursal y último precio pagado");
    console.log("OK • escaneo en vivo simulado, consulta opcional, etiqueta, varios códigos, respaldo y sin conexión");
    await click("#popup [data-action=close]");
    await value(`
      productCache.clear(); mock.queries=[];
      mock.products=[{upc:"012345678905", title:"Cereal", description:"Cereal de avena", images:["https://i5.walmartimages.com/test.jpg"]}];
      addText("Cereal").habitual=false;
      addText("Jabón").barcode="4006381333931";
      scheduleSave();
    `);
    await saved();
    await act("receipt");
    await fill("ticket","Walmart\nST# 2222\nCEREAL 012345678905 3 AT 3.98 11.94 N\nCREAMER 036000291452 3.98 N\nFAMILY 049000042566 2.00 X\nSUBTOTAL 17.92\n01/22/26");
    assert.equal(await page.isChecked("#onlyList"),true);
    await click("#accept");
    assert.equal(await page.isDisabled("#finish"),true);
    await click("#excludedCount");
    await click("[data-suggest='0']");
    assert.equal(await page.inputValue("#qty0"),"1");
    assert.equal(await page.inputValue("#cost0"),"3.98");
    await fill("qty0","2");
    assert.equal(await page.inputValue("#cost0"),"7.96");
    assert.match(await page.innerText("#sum"),/7\.96.*1 producto · 2 pzas.*17\.92/);
    assert.doesNotMatch(await page.innerText("#sum"),/Revisa/);
    assert.equal(await page.locator("#excludedRows .purchase-row").count(),2);
    await page.check("#ticketCatalog");
    assert.ok(await value('document.querySelector(".pop").scrollWidth <= document.querySelector(".pop").clientWidth'));
    await click("#finish");
    await page.waitForFunction(()=>state.activeTab==="home");
    await saved();
    assert.deepEqual(await value("mock.queries"),[{op:"product",provider:"upc",code:"012345678905"}]);
    assert.equal(await value("JSON.stringify(mock.snapshot.state).includes('FAMILY')"),false);
    assert.equal(await value("state.history[0].items.length"),1);
    assert.equal(await value("state.history[0].total"),796);
    assert.equal(await value("state.history[0].items[0].description"),"Cereal de avena");
    assert.equal(await value("state.history[0].items[0].photoType"),"custom");
    assert.equal(await value("state.items.some(i=>i.name==='Cereal')"),false);
    await value(`installSnapshot(decodeSnapshot({state:mock.snapshot.state,customPhotos:mock.photos}))`);
    await act("history");
    await click("#myWalmart");
    assert.equal(await page.locator(".visit").count(),2);
    assert.match(await page.innerText("#popup"),/15\.92/);
    await click(".visit summary");
    assert.match(await page.innerText(".visit[open] summary"),/1 producto · 2 pzas/);
    assert.match(await page.innerText(".visit[open]"),/Cereal de avena/);
    assert.match(await page.innerText(".visit[open]"),/2 pzas/);
    assert.equal(await value("document.querySelector('.visit[open] img').src.startsWith('data:image/')"),true);
    await click("#allHistory");
    await click("#popup [data-action=close]");
    await tab("list");
    await act("receipt");
    await fill("ticket","Walmart\nSOAP 4006381333931 2.50 X\nOTHER 1.00\nSUBTOTAL 3.50");
    await click("#accept");
    await page.check("#ticketCatalog");
    await value("mock.delayed=true");
    await click("#finish");
    await click("#skipCatalog");
    await page.waitForFunction(()=>state.activeTab==="home");
    await saved();
    assert.equal(await value("state.history[0].total"),250);
    assert.equal(await value("state.items.find(i=>i.name==='Otro').checked"),true);
    console.log("OK • ticket familiar, reparto, consulta selectiva, historial de Walmart con fotos, respaldo y guardado sin esperar");
    await value("mock.delayed=false");
    await act("newList");
    await fill("listName","Walmart personal");
    await click("#listForm .primary-btn");
    await fill("quickAddInput","Crema para café");
    await click(".quick-add-submit");
    await saved();
    const family="Walmart\nST# 3612\nGV FR VAN CRM 3.98 N\nFAMILY ITEM 8.00\nSUBTOTAL 11.98\n01/15/26";
    const reviewTicket=async (text)=>{
      await act("receipt");
      await fill("ticket",text);
      await click("#accept");
    };
    await reviewTicket(family);
    assert.match(await page.innerText("#suggestedRows"),/Baja · Nombre parecido/);
    assert.ok(await page.isDisabled("#finish"));
    await click("[data-suggest='0']");
    assert.equal(await page.isChecked("#learn0"),true);
    await click("#popup [data-action=close]");
    assert.equal(await value("state.walmartNames.some(a=>a.label==='GV FR VAN CRM')"),false);
    await reviewTicket(family);
    await click("[data-suggest='0']");
    await click("#finish");
    await page.waitForFunction(()=>state.activeTab==="home");
    await saved();
    assert.equal(await value("state.walmartNames.filter(a=>a.label==='GV FR VAN CRM').length"),1);
    assert.equal(await value("JSON.stringify(mock.snapshot.state).includes('FAMILY ITEM')"),false);
    await value(`installSnapshot(decodeSnapshot({state:mock.snapshot.state,customPhotos:mock.photos}));renderAll()`);
    await act("personalProducts");
    await fill("findProduct","GV FR VAN");
    assert.equal(await page.locator("[data-product]").count(),1);
    await click("[data-product]");
    assert.match(await page.innerText("#popup"),/3\.98/);
    await click("#popup details:has(#packageLabel) summary");
    await fill("packageLabel","Vainilla · 32 fl oz");
    await click("#savePackage");
    await fill("newAlias","GV VAN 32");
    await click("#saveAlias");
    await saved();
    assert.match(await page.innerText(".product-intro"),/Vainilla/);
    assert.equal(await page.locator("[data-forget]").count(),2);
    await click("[data-forget='1']");
    assert.equal(await page.locator("[data-forget]").count(),1);
    assert.ok(await value('document.querySelector(".pop").scrollWidth <= document.querySelector(".pop").clientWidth'));
    await click("#catalogAdd");
    await saved();
    assert.equal(await value("JSON.stringify(listFile(currentList())).includes('GV FR')"),false);
    assert.equal(await value("state.items.filter(i=>i.inList).length"),1);
    await reviewTicket(family.replace("01/15","01/22"));
    assert.match(await page.innerText("#suggestedRows"),/Media · Abreviatura aprendida/);
    assert.match(await page.innerText("#suggestedRows"),/Vainilla/);
    assert.ok(await page.isDisabled("#finish"));
    await fill("checkoutStore","Costco");
    assert.doesNotMatch(await page.innerText("#suggestedRows"),/aprendida/);
    await fill("checkoutStore","Walmart #3612");
    await click("[data-suggest='0']");
    await click("#finish");
    await page.waitForFunction(()=>state.activeTab==="home");
    await saved();
    await act("personalProducts");
    await fill("findProduct","gv fr van crm");
    await click("[data-product]");
    assert.match(await page.innerText("#popup"),/cada 7 días/);
    await click("[data-forget]");
    await saved();
    assert.equal(await value("state.walmartNames.some(a=>a.label==='GV FR VAN CRM')"),false);
    await click("#catalogAdd");
    await reviewTicket(family);
    assert.match(await page.innerText("#suggestedRows"),/Baja · Nombre parecido/);
    await click("[data-suggest='0']");
    await page.uncheck("#learn0");
    await click("#finish");
    await page.waitForFunction(()=>state.activeTab==="home");
    await saved();
    assert.equal(await value("state.walmartNames.some(a=>a.label==='GV FR VAN CRM')"),false);
    console.log("OK • aprendizaje al confirmar, cancelación, catálogo, recuperación, historial, privacidad y olvido");
    await tab("list");
    await value(`const original=state.items[0]; original.barcode="036000291452";
      state.items.push({...original,id:uid("it"),barcode:"012345678905"});
      scheduleSave();`);
    await saved();
    await fill("quickAddInput","Crema para café");
    await click(".quick-add-submit");
    assert.equal(await page.locator("[data-choice]").count(),2);
    await click("[data-choice='1']");
    assert.equal(await value("live(currentList())[0].barcode"),"012345678905");
    await reviewTicket("Walmart\nGV FR VAN CRM 036000291452 3.98");
    assert.equal(await page.isDisabled("#finish"),true);
    await click("#excludedCount");
    await page.selectOption("#match0","0");
    assert.match(await page.innerText("#linkNote0"),/Código distinto/);
    const purchases=await value("state.history.length");
    await click("#finish");
    assert.equal(await value("state.history.length"),purchases);
    await click("#popup [data-action=close]");
    console.log("OK • elección entre dos sabores y bloqueo de códigos incompatibles");
    await value("live(currentList())[0].qty=2;scheduleSave()");
    await saved();
    await reviewTicket("Walmart\nST# 3612\nGV FR VAN CRM\n012345678905 F\n3.98 N\nGV FR VAN CRM 0012345678905 F 3.98 N\nTOTAL CARE 4.99\nSOAP 2.00\nSUBTOTAL: $14.95");
    assert.equal(await page.locator("#includedRows .purchase-row").count(),1);
    assert.equal(await page.locator("#excludedRows .purchase-row").count(),2);
    assert.equal(await page.inputValue("#qty0"),"2");
    assert.equal(await page.inputValue("#cost0"),"7.96");
    assert.match(await page.innerText("#sum"),/7\.96.*14\.95/);
    await page.uncheck("#ticketCatalog");
    await click("#finish");
    await page.waitForFunction(()=>state.activeTab==="home");
    await saved();
    assert.equal(await value("state.history[0].total"),796);
    assert.equal(await value("state.history[0].items.length"),1);
    await tab("list");
    await fill("quickAddInput","1 Crema para café");
    await click(".quick-add-submit");
    await click("[data-choice='1']");
    assert.equal(await value("live(currentList())[0].price"),"");
    assert.equal(await value("live(currentList())[0].qty"),1);
    await value("openItemSheet(live(currentList())[0].id)");
    await fill("fQty","0.125");
    await click("#qtyPlus");
    assert.equal(await page.inputValue("#fQty"),"1.125");
    await click("#qtyMinus");
    assert.equal(await page.inputValue("#fQty"),"0.125");
    await click("#qtyMinus");
    assert.ok(Number(await page.inputValue("#fQty"))<0.125);
    await click("#btnSaveItem");
    await saved();
    assert.ok(await value("!!decodeSnapshot({state:mock.snapshot.state,customPhotos:mock.photos}).next.history.length"));
    console.log("OK • ticket multilínea, UPC con ceros, cambio de cantidad, milésimas y recuperación");
    await page.setViewportSize({ width: 320, height: 640 });
    await value(async () => {
      state.large = false;
      state.viewMode = "grid";
      state.cardDensity = "standard";
      updateAppearance();
      const item = live(currentList())[0];
      // Square source with a narrow product and generous transparent margins.
      const sample = async (width, name) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 600;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#37cbb3";
        ctx.fillRect(300 - width / 2, 20, width, 560);
        const product = { ...item, id: uid("it"), name, checked: false, urgent: false };
        attachCutout(product, await productCutout(canvas.toDataURL()), null);
        return product;
      };
      state.items.unshift(await sample(150, "Champú"), await sample(58, "Rastrillo"));
      renderAll();
    });
    const tallCard = page.locator(".card").filter({ hasText: "Rastrillo" }).first();
    await tallCard.locator(".tall-product img").waitFor();
    assert.ok(await tallCard.locator("img").evaluate(img =>
      img.naturalHeight > 5 * img.naturalWidth && getComputedStyle(img).objectFit === "contain" && img.clientHeight >= 160));
    assert.equal(await value('document.body.scrollWidth <= innerWidth'), true);
    await tallCard.locator("img").click();
    assert.equal(await page.innerText("#photoTitle"), "Rastrillo");
    assert.equal(await value('!!draftItem'), false);
    await click("#photoZoom");
    assert.ok(await value('photoCanvas.scrollHeight >= photoCanvas.clientHeight * 2'));
    await click("#photoClose");
    assert.equal(await page.isVisible("#photoViewer"), false);
    await tallCard.locator(".card-title").click();
    await page.waitForSelector("#itemPhotoPreview.tall-product");
    await fill("fName", "Rastrillo azul");
    await click("#itemPhotoPreview img");
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue("#fName"), "Rastrillo azul");
    assert.equal(await page.isVisible("#itemBackdrop"), true);
    await page.keyboard.press("Escape");
    await value('state.viewMode="list";renderAll()');
    const thumb = page.locator(".list-thumb.tall-product img").first();
    await thumb.waitFor();
    assert.ok(await thumb.evaluate(img => img.clientHeight >= 78 && img.clientHeight <= img.parentElement.clientHeight));
    await thumb.click();
    await page.waitForSelector("#photoViewer[open]");
    await click("#photoClose");
    console.log("OK • fotos altas en cuadrícula, lista y editor, ampliación y regreso al escáner");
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
