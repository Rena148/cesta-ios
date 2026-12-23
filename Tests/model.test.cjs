const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const code = ["catalog", "model"]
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
  photoIDs,
} = Function(
  code +
    "\nreturn {parseQuantity,upgrade,defaultState,listOf,totals,purchase,prices,suggest,receiptLines,photoIDs}",
)();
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
