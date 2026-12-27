const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const code = ["catalog", "model", "products", "cutout", "personal"]
  .map((k) => fs.readFileSync("Cesta/Resources/js/" + k + ".js", "utf8"))
  .join("\n");
const {
  parseQuantity,
  upgrade,
  defaultState,
  listOf,
  totals,
  purchase,
  prices,
  suggest,
  receiptLines,
  receiptInfo, receiptMatch, groupReceipt, purchaseTime, localDay, personalWalmart, receiptShare, purchaseCount,
  photoIDs,
  gtin, sameCode, readProduct, productData, recentOffer, shelfPrices, storeUS,
  clearBorder, usableMask,
  ticketSuggestion, rememberWalmart, moveWalmartNames, productIdentity, personalProducts,
  receiptRows, receiptSubtotal, adjustedQty,
} = Function(
  code +
    "\nreturn {parseQuantity,upgrade,defaultState,listOf,totals,purchase,prices,suggest,receiptLines,receiptInfo,receiptMatch,groupReceipt,purchaseTime,localDay,photoIDs,gtin,sameCode,readProduct,productData,recentOffer,shelfPrices,storeUS,clearBorder,usableMask,personalWalmart,receiptShare,purchaseCount,ticketSuggestion,rememberWalmart,moveWalmartNames,productIdentity,personalProducts,receiptRows,receiptSubtotal,adjustedQty}",
)();
function testPlane() {
  const data = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  return {width: 100, height: 100, data, set(x,y,rgb) { data.set(rgb, (y*100+x)*4); },
    alpha(x,y) { return data[(y*100+x)*4+3]; }};
}
test("el recorte mantiene etiquetas blancas y bordes claros sobre blanco", () => {
  const img = testPlane();
  for (let y=10; y<90; y++) for (let x=25; x<75; x++) {
    if (x<30 || x>69 || y<20 || y>79) img.set(x,y,[244,244,244]);
  }
  assert.ok(clearBorder(img,30,true,true));
  assert.equal(img.alpha(3,3),0);
  assert.equal(img.alpha(25,22),255);
  assert.equal(img.alpha(45,55),255);
  assert.ok(usableMask(img));
});
test("suaviza el contorno exterior sin dejar un halo claro", () => {
  const img = testPlane();
  for (let y=10;y<90;y++) for (let x=20;x<80;x++) img.set(x,y,x===20?[227,128,128]:[200,0,0]);
  clearBorder(img,30,true,true);
  assert.ok(img.alpha(20,45)>110 && img.alpha(20,45)<140);
  assert.equal(img.alpha(21,45),255);
  assert.ok(img.data[(45*100+20)*4+1]<5);
});
test("descarta máscaras vacías, sin transparencia o con un borde demasiado irregular", () => {
  const img=testPlane();
  assert.equal(clearBorder(img,30,true,true),false);
  assert.equal(usableMask(img),false);
  for (let x=0;x<100;x++) for (let y=0;y<100;y+=2) img.set(x,y,[1,5,15]);
  assert.equal(clearBorder(img,30,true,true),false);
  img.data.fill(0);
  assert.equal(usableMask(img),false);
});
for (const [raw, qty, unit, text] of [
  ["3 limones", 3, "pza", "limones"],
  ["2 leche", 2, "pza", "leche"],
  ["2 galletas", 2, "pza", "galletas"],
  ["2 litros de leche", 2, "L", "leche"],
  ["1 paquete de arroz", 1, "paq", "arroz"],
  ["200 gramos de café", 200, "g", "café"],
  ["1,5 kg de tomate", 1.5, "kg", "tomate"],
  ["250ml agua", 250, "ml", "agua"],
  ["7up", 1, "pza", "7up"],
])
  test(raw, () => assert.deepEqual(parseQuantity(raw), { qty, unit, text }));
test("v7 conserva importes y escribe una sola copia de los productos", () => {
  const s = upgrade(defaultState());
  assert.deepEqual(totals(listOf(s)), {
    cart: 15900,
    pending: 55200,
    total: 71100,
    missing: 0,
    checked: 2,
    count: 8,
    ratio: 0,
  });
  const json = JSON.parse(JSON.stringify(s));
  assert.equal(json.items, undefined);
  assert.deepEqual(upgrade(json).items, s.items);
});
test("precios por unidad, gastos incompletos y alertas", () => {
  const s = upgrade(defaultState());
  const x = s.items[0];
  s.items = [
    { ...x, priceMode: "unit", qty: 1.5, price: 2.4, checked: true },
    { ...s.items[1], price: "" },
  ];
  listOf(s).budget = 450;
  assert.equal(totals(listOf(s)).ratio, 0.8);
  assert.equal(totals(listOf(s)).missing, 1);
  assert.equal(totals(listOf(s)).cart, 360);
});
test("rechaza copias inválidas, referencias rotas y otros formatos", () => {
  for (const mutate of [
    (s) => s.items.push(s.items[0]),
    (s) => (s.sections = []),
    (s) => (s.version = 80),
    (s) => (s.items[0].qty = -5),
    (s) => (s.items[0].photoType = "custom"),
    (s) => (s.items[0].name = null),
    (s) => (s.sections[0].color = "url(foo)"),
  ]) {
    const s = defaultState();
    mutate(s);
    assert.throws(() => upgrade(s));
  }
  const x = defaultState();
  Object.assign(x.items[0], { photoType: "custom", photoRef: "ph-1", origPhotoRef: "ph-2" });
  const s = upgrade(x, { "ph-1": "data:image/png;base64,AA==", "ph-2": "data:image/png;base64,AA==" });
  assert.deepEqual(photoIDs(s), ["ph-1", "ph-2"]);
});
test("historial independiente, precios por tienda y reposición por intervalo", () => {
  const s = upgrade(defaultState()),
    l = listOf(s),
    x = s.items[6],
    now = Date.now();
  s.history = [purchase(l, "Norte", "h1", now - 8 * 864e5), purchase(l, "Sur", "h2", now - 15 * 864e5)];
  x.price = 50;
  x.inList = false;
  assert.equal(s.history[0].total, 15900);
  assert.equal(prices(s.history, x)[1].price, 4750);
  assert.match(suggest(s, now)[0].reason, /7 días/);
  assert.doesNotThrow(() => upgrade(JSON.parse(JSON.stringify(s))));
});
test("ticket con coma, miles, total e impuestos", () => {
  assert.deepEqual(receiptLines("Leche 28,50\nCafé $1,234.56\nIVA 11.00\nTOTAL 1263.06"), [
    { text: "Leche", amount: 28.5 },
    { text: "Café", amount: 1234.56 },
  ]);
});
test("ticket Walmart con sucursal, fecha de EE. UU., cantidades y códigos repetidos", () => {
  const ticket = "Walmart\nST# 01234 OP# 01\nCREAMER 049000042566 F 4.98 N\nCREAMER 049000042566 F 4.98 N\nBREAD 036000291452 F\n2 AT 2.25 4.50 X\nCOUPON 0.35-\nSUBTOTAL 14.11\nTAX 1 0.25\nTOTAL 14.36\nVISA 14.36\n12/23/25 14:53";
  assert.deepEqual(receiptInfo(ticket), {store:"Walmart #01234", day:"2025-12-23"});
  assert.deepEqual(groupReceipt(receiptLines(ticket)), [
    {text:"CREAMER",code:"049000042566",qty:2,amount:9.96},
    {text:"BREAD",code:"036000291452",qty:2,amount:4.50},
  ]);
  assert.deepEqual(receiptLines("TAX1 2.99\nDEBIT TEND 2.99\nCHANGE DUE 2.99\nTOTAL 2.99"), []);
});
test("OCR separado, UPC equivalente, producto TOTAL CARE y cierre del subtotal", () => {
  const text = "Walmart\nGV FR VAN CRM\n036000291452 F\n3.98 N\nCRM 0036000291452 3.98\nTOTAL CARE 012345678905 4.99 X\nSOAP 2.00\nSUBTOTAL: $14.95\nCHANGE 2.00";
  const rows = receiptRows(text);
  assert.equal(rows.length,3);
  assert.deepEqual(rows[0],{text:"GV FR VAN CRM",code:"036000291452",amount:7.96,qty:2});
  assert.equal(rows[1].text,"TOTAL CARE");
  assert.equal(rows[2].text,"SOAP");
  assert.equal(receiptSubtotal(text),1495);
  assert.equal(receiptRows("SOAP 036000291452 X 4.50 N")[0].amount,4.50);
  assert.deepEqual(receiptLines("BREAD\n012345678905 F 1.25 X\nTOTAL DUE 1.25\nOTHER 3.00"),
    [{text:"BREAD",code:"012345678905",amount:1.25}]);
});
test("los nombres 7 UP y tamaños de envase no multiplican las piezas", () => {
  const rows = receiptRows("7 UP 2.98 N\n12 FL OZ COFFEE 1.98\n24 PK WATER 4.50\n2 panes 2.35\n2 AT 4.40");
  assert.deepEqual(rows.map((r)=>[r.text,r.qty]),[["7 UP",1],["12 FL OZ COFFEE",1],["24 PK WATER",1],["panes",2]]);
});
test("la cantidad a granel conserva milésimas y bajar nunca aumenta el peso", () => {
  assert.equal(adjustedQty(.125,1),1.125);
  assert.equal(adjustedQty(1.125,-1),.125);
  for (const n of [.001,.123,.499,.5,1,1000,999999,1e6]) {
    assert.ok(adjustedQty(n,-1) <= n && adjustedQty(n,-1)>=.001);
    assert.ok(adjustedQty(n,1)>=n && adjustedQty(n,1)<=1e6);
  }
});
test("la referencia por tienda distingue notas, códigos y fechas desordenadas", () => {
  const p={name:"Crema",note:"Vainilla",unit:"pza",qty:1,priceMode:"unit",price:3.98};
  const visits=[{date:2,store:"Walmart",items:[p]},
    {date:5,store:"Walmart",items:[{...p,price:4.50}]},
    {date:6,store:"Walmart",items:[{...p,note:"Avellana",price:2.99}]}];
  assert.equal(prices(visits,p)[0].price,450);
  assert.equal(prices(visits,{...p,note:"Avellana"})[0].price,299);
  assert.deepEqual(prices(visits,{...p,barcode:"012345678905"}),[]);
});
test("el ticket distingue el UPC exacto de un código parcial sin inventar el último dígito", () => {
  const item = {name:"CREAMER",barcode:"049000042566"};
  assert.deepEqual(receiptMatch({code:"0049000042566"},[item]), {item,confirmed:true});
  assert.deepEqual(receiptMatch({code:"004900004256"},[item]), {item,confirmed:false});
  assert.equal(receiptMatch({code:"004900004256"},[item,item]),null);
  assert.equal(receiptMatch({text:"CREAMER",code:"12341234"},[item]),null);
});
test("las abreviaturas inglesas sugieren sin seleccionar ni confundir otras categorías", () => {
  const examples = [["GV FR VAN CRM","Crema para café"],["GV BREAD","Pan"],["CLGT TOTAL","Pasta de dientes"],
    ["DOVE BW","Jabón corporal"],["LAYS CLASSIC CHIPS","Papas fritas"],["GV WHL MILK","Leche"]];
  const items = examples.map(([,name]) => ({name,unit:"pza"}));
  examples.forEach(([text],n) => {
    const match = ticketSuggestion({text},items,[],true);
    assert.equal(match.item,items[n]);
    assert.equal(match.level,"low");
    assert.equal(match.confirmed,false);
  });
  assert.equal(ticketSuggestion({text:"ZZZZ"},items,[],true).level,"none");
  assert.equal(ticketSuggestion({text:"CREAMER"},[...items,{name:"Crema para café sabor vainilla"}],[],true).level,"review");
});
test("aprendizaje privado por tienda, abreviaturas ambiguas, códigos diferentes y coincidencia exacta", () => {
  const a={name:"Vainilla",unit:"pza",barcode:"036000291452"}, b={...a,barcode:"012345678905"};
  const line={text:"GV FR VAN CRM"}, names=[];
  assert.ok(rememberWalmart(names,a,line.text));
  assert.equal(rememberWalmart(names,a,"gv-fr van crm"),false);
  assert.equal(rememberWalmart(names,a,"123456"),false);
  assert.equal(ticketSuggestion(line,[a],names,false).level,"none");
  assert.equal(ticketSuggestion(line,[b],names,true).item,undefined);
  assert.equal(ticketSuggestion({...line,code:b.barcode},[a],names,true).item,undefined);
  assert.equal(ticketSuggestion(line,[a],names,true).level,"medium");
  assert.equal(ticketSuggestion({...line,code:"03600029145"},[a],names,true).reason,"Código parcial");
  rememberWalmart(names,b,line.text);
  assert.equal(ticketSuggestion(line,[a],names,true).level,"review");
  assert.equal(ticketSuggestion(line,[a,b],names,true).item,undefined);
  const exact = ticketSuggestion({...line,code:"0012345678905"},[a,b],names,true);
  assert.equal(exact.item,b);
  assert.equal(exact.confirmed,true);
});
test("el primer UPC conserva el aprendizaje y el respaldo valida los campos nuevos", () => {
  const s=upgrade(defaultState()), item=s.items[0], coded={...item,barcode:"012345678905"};
  rememberWalmart(s.walmartNames,item,"AVO HASS");
  s.presentations.push({key:productIdentity(item),label:"Grande"});
  moveWalmartNames(s,item,coded);
  assert.equal(s.walmartNames[0].key,productIdentity(coded));
  assert.equal(s.presentations[0].key,productIdentity(coded));
  assert.deepEqual(upgrade(JSON.parse(JSON.stringify(s))).walmartNames,s.walmartNames);
  assert.throws(()=>upgrade({...s,walmartNames:[{label:"bad"}]}));
  assert.throws(()=>upgrade({...s,presentations:[{key:"x",label:42}]}));
});
test("el catálogo conserva visitas de fichas retiradas y separa presentaciones y días", () => {
  const s=upgrade(defaultState()), item={...s.items[0],checked:true,inList:true,barcode:"036000291452",qty:2,price:3.98,priceMode:"unit"};
  s.history=[1,8,8,15].map((d,n)=>purchase({...listOf(s),items:[item]},"Walmart","visit"+n,new Date(2025,2,d,12).getTime()));
  s.items=[{...item,barcode:"012345678905"}];
  const entries=personalProducts(s);
  assert.equal(entries.length,2);
  assert.equal(entries[0].interval,7);
  assert.equal(entries[0].visits.length,4);
  assert.equal(entries[0].visits[0].total,796);
  assert.equal(entries[1].interval,null);
});
test("solo compras de lista en Walmart, sin tickets familiares ni tiendas ajenas", () => {
  const a = {store:"Walmart #1520",fromReceipt:true,listOnly:true};
  const b = {store:"Wal-Mart US"};
  assert.deepEqual(personalWalmart([a,{...a,store:"Costco"},b,{...a,listOnly:false},
    {store:"Walmart",fromReceipt:true},{store:"Sin tienda"}]),[a,b]);
  assert.deepEqual(receiptShare({qty:3,amount:10},{qty:1,unit:"pza"}),{qty:1,amount:3.33});
  assert.deepEqual(receiptShare({qty:1,amount:4},{qty:5,unit:"pza"}),{qty:1,amount:4});
  assert.deepEqual(purchaseCount([{qty:3,unit:"pza"},{qty:1.5,unit:"kg"},{qty:2,unit:"pza"}]),
    {count:3,units:[["pza",5],["kg",1.5]]});
});
test("la fecha local del ticket se valida sin cambiar de día al convertirla", () => {
  assert.equal(purchaseTime("2025-02-29"),null);
  assert.equal(purchaseTime("2999-12-31"),null);
  assert.equal(localDay(new Date(purchaseTime("2024-02-29"))), "2024-02-29");
  assert.equal(receiptInfo("Walmart 02/30/24").day, "");
});
test("UPC-A, UPC-E, EAN y GS1 coinciden sin confundir presentaciones", () => {
  const code = "049000042566";
  for (const id of ["0 49000 04256 6", "0049000042566", "00049000042566", "(01)00049000042566(10)123",
    "https://id.gs1.org/01/00049000042566/21/42?source=promo", "010004900004256617261231"])
    assert.deepEqual(readProduct(id), { code });
  assert.equal(sameCode(code, "0049000042566"), true);
  assert.equal(sameCode(code, "10049000042563"), false);
  assert.equal(gtin("049000042567"), "");
  assert.equal(gtin("000000000000"), "");
  assert.equal(gtin("5449000000996"), "5449000000996");
  assert.equal(readProduct("04252614", true).code, "042100005264");
  assert.equal(readProduct("12345670").code, "12345670");
  assert.equal(readProduct("1234567").code, "1234567");
  assert.equal(readProduct("https://id.gs1.org/01/00049000042567"), null);
});
test("solo enlaces de producto de EE. UU. y sin parámetros de seguimiento", () => {
  for (const [link, store] of [
    ["www.walmart.com/ip/Granola/123456", "walmart"],
    ["www.costco.com/coffee.product.100123456.html", "costco"],
    ["www.costco.com/p/-/kirkland-water/4201023333", "costco"],
    ["www.amazon.com/example/dp/B000123456/ref=abc", "amazon"],
    ["www.bestbuy.com/site/computer/1234567.p", "bestbuy"],
    ["www.bestbuy.com/product/computer/JJGCQLKCJZ", "bestbuy"],
    ["www.newegg.com/p/N82E16812345", "newegg"],
    ["electronics.woot.com/offers/100-sport-modes-smart-watch-1-gb-storage-0", "woot"],
    ["www.woot.com/offers/extra-long-product-name-red-blue-white-special-collection-2", "woot"],
  ]) {
    const p = readProduct("https://" + link + "?ref=foo#tag");
    assert.equal(p.store, store);
    assert.ok(p.code.length <= 48);
    assert.doesNotMatch(p.url, /[?#]|ref=/);
  }
  assert.equal(storeUS("Best Buy El Paso"), "bestbuy");
  assert.equal(storeUS("Costco #45"), "costco");
  assert.equal(storeUS("Supermercado"), "walmart");
  for (const bad of ["https://walmart.com.other.org/ip/12345", "https://me@walmart.com/ip/12345",
    "javascript:alert(1)", "http://walmart.com/ip/12345", "https://walmart.com/login", "WIFI:S:42;"])
    assert.equal(readProduct(bad), null);
});
test("QR de estante Walmart sin esquema y sin parámetros de rastreo", () => {
  for (const prefix of ["", "https://"]) {
    const tag = readProduct(prefix + "w-mt.co/q/10aBC2D03E0000?ref=shop");
    assert.deepEqual(tag, { code: "wmqr.10aBC2D03E0000", store: "walmart", token: "10aBC2D03E0000" });
    assert.equal(gtin(tag.code), "");
  }
  for (const bad of ["w-mt.co.example.org/q/abc123", "w-mt.co/q/abc123/page", "w-mt.co/u/abc123",
    "http://w-mt.co/q/abc123", "https://user@w-mt.co/q/abc123", "w-mt.co/q/abc%2F123"])
    assert.equal(readProduct(bad), null);
  assert.equal(readProduct("https://www.walmart.com/ip/seort/12345678?adid=test").hint, "");
  assert.deepEqual(shelfPrices("$1498"), []);
  assert.deepEqual(shelfPrices("$1498", true), [1498]);
  assert.deepEqual(shelfPrices("14 98", true), [1498]);
  assert.deepEqual(shelfPrices("5222", true), []);
});
test("consulta por identificador exacto, con respaldo de Open Food Facts", () => {
  const code = "049000042566";
  const other = { title: "Otro producto", upc: "036000291452" };
  assert.equal(productData(code, { items: [other] }, "upc"), null);
  const p = productData(code, { items: [other, { title: "Soda", ean: "0049000042566" }] }, "upc");
  assert.equal(p.name, "Soda");
  const conflicting = { title: "Soda, 12 Fl. Oz.", brand: "Sample", size: "1.7oz.", model: "0004900004256", upc: code };
  assert.equal(productData(code, { items: [conflicting] }, "upc").info, "Sample");
  assert.equal(productData(code, { product: { code, product_name: "Agua", quantity: "1 L" } }, "food").info, "1 L");
});
test("precio web en dólares de la tienda elegida, reciente y disponible", () => {
  const now = 1800000000000;
  const offer = { domain: "walmart.com", price: 5.49, currency: "", updated_t: now/1000 - 60 };
  const invalid = [{ domain: "costco.com" }, { price: 0 }, { price: "1" }, { currency: "MXN" },
    { condition: "Used" }, { availability: "Out of Stock" }, { updated_t: null },
    { updated_t: now/1000 + 1 }, { updated_t: now/1000 - 31 * 86400 }].map((x) => ({ ...offer, ...x }));
  assert.equal(recentOffer(invalid, "walmart", now), undefined);
  assert.equal(recentOffer([...invalid, offer], "walmart", now), offer);
});
test("fotos de catálogo y descripción sin etiquetas ni HTML activo", () => {
  const code = "049000042566", image = "https://i5.walmartimages.com/a.jpg";
  const item = { title: "Soda", upc: code, description: "<b>Great</b> &amp; cold", images: [null, "file:///x", image, image] };
  const result = productData(code, {items: [item]}, "upc");
  assert.equal(result.description, "Great & cold");
  assert.deepEqual(result.images, [image]);
  const food = productData(code, {product: {code, product_name: "Soda", generic_name_en: "Drink", image_front_url: image}}, "food");
  assert.equal(food.description, "Drink");
  assert.deepEqual(food.images, [image]);
  const s = upgrade(defaultState());
  s.items[0].description = "a".repeat(501);
  assert.throws(() => upgrade(JSON.parse(JSON.stringify(s))));
});
test("etiquetas con centavos en alto, miles, ofertas y UPC", () => {
  assert.deepEqual(shelfPrices("049000042566\n$3 98\n$3.98 42¢ $1,234.95 5.99"), [398, 42, 123495, 599]);
  assert.deepEqual(shelfPrices("12 OZ 1234567\n$4\n56"), [456]);
  assert.deepEqual(shelfPrices("000198 12 PACK 3 FOR 5"), []);
});
