import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getEcadiaPatronsForCharacter,
  getEcadiaPatronDisplayName,
  isEcadiaAccessGranted,
  validateEcadiaMarkSelection,
  getEcadiaTouchUsesMax,
  getEcadiaTouchFormula,
  getEcadiaProgressionValue,
  getEcadiaProficiencyBonus,
  getEcadiaMarkSaveDC,
  getEcadiaTouchRoll,
  spendEcadiaTouch,
  recoverEcadiaTouches,
  createEcadiaGift,
  spendEcadiaGift,
  recoverEcadiaGifts
} from "../assets/js/domain/ecadia.js";

const patrons = [
  { id: "chaunte", name: "Chauntê", type: "deity" },
  { id: "azazel", name: "Azazel", type: "fallen-angel" }
];

test("Ecádia authorization is saved independently on each character", () => {
  const ecadiaCharacter = { id: "ecadia", ecadia: { accessGranted: true } };
  const regularCharacter = { id: "regular", ecadia: { accessGranted: false } };
  const legacyCharacter = { id: "legacy", ecadia: { marked: true } };
  assert.equal(isEcadiaAccessGranted(ecadiaCharacter), true);
  assert.equal(isEcadiaAccessGranted(regularCharacter), false);
  assert.equal(isEcadiaAccessGranted(legacyCharacter), false);
  assert.equal(isEcadiaAccessGranted(null), false);
});

test("Patron labels show the divine domain when it is defined", () => {
  assert.equal(getEcadiaPatronDisplayName({ name: "Chauntê", domain: "Deusa da Vida" }), "Chauntê — Deusa da Vida");
  assert.equal(getEcadiaPatronDisplayName({ name: "Azazel", type: "fallen-angel", title: "O Alquimista" }), "Azazel — O Alquimista");
});

test("The four fallen angels display the titles assigned by the Ecádia catalog", () => {
  const catalog = JSON.parse(readFileSync(new URL("../data/ecadia.json", import.meta.url), "utf8"));
  const titles = catalog.entries
    .filter((entry) => entry.type === "fallen-angel")
    .map((entry) => getEcadiaPatronDisplayName(entry));
  assert.deepEqual(titles, [
    "Azazel — O Alquimista",
    "Rael — O Espelho",
    "Zaraim — O Arquiteto",
    "Hécate — A Barreira"
  ]);
});

test("Ecádia editor and game navigation stay hidden until authorized UI reveals them", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../assets/css/styles.css", import.meta.url), "utf8");
  assert.match(html, /data-editor-step="ecadia" hidden/);
  assert.match(html, /id="game-ecadia-nav"[^>]*hidden/);
  assert.match(html, /data-editor-step-panel="ecadia" hidden/);
  assert.match(html, /data-game-panel="ecadia" hidden/);
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
});

test("The four additional deities display their domains", () => {
  assert.equal(getEcadiaPatronDisplayName({ name: "Elior", domain: "Deus da Vida" }), "Elior — Deus da Vida");
  assert.equal(getEcadiaPatronDisplayName({ name: "Nerea", domain: "Deusa da Morte" }), "Nerea — Deusa da Morte");
  assert.equal(getEcadiaPatronDisplayName({ name: "Vaelith", domain: "Deusa dos Sonhos e da Memória" }), "Vaelith — Deusa dos Sonhos e da Memória");
  assert.equal(getEcadiaPatronDisplayName({ name: "Tavren", domain: "Deus dos Artífices e das Construções" }), "Tavren — Deus dos Artífices e das Construções");
});

test("Tieflings receive only the four fallen-angel patron category", () => {
  assert.deepEqual(
    getEcadiaPatronsForCharacter({ raceId: "tiefling" }, patrons).map((entry) => entry.id),
    ["azazel"]
  );
  assert.deepEqual(
    getEcadiaPatronsForCharacter({ raceId: "elf" }, patrons).map((entry) => entry.id),
    ["chaunte"]
  );
});

test("A marked gift validates dice action and starts with its maximum uses", () => {
  const gift = createEcadiaGift({
    id: "gift-1",
    name: "Laço da Vida",
    action: "healing",
    formula: "2d8 + MOD",
    usesMax: 1,
    recovery: "long"
  });
  assert.equal(gift.usesRemaining, 1);
  assert.equal(gift.formula, "2d8 + MOD");
});

test("Limited marked gifts spend uses and reject overspending", () => {
  const ecadia = { gifts: [{ id: "gift-1", usesMax: 1, usesRemaining: 1 }] };
  const spent = spendEcadiaGift(ecadia, "gift-1");
  assert.equal(spent.gifts[0].usesRemaining, 0);
  assert.throws(() => spendEcadiaGift(spent, "gift-1"), /não possui usos/);
});

test("Short and long rests restore only matching Ecádia gifts", () => {
  const ecadia = { gifts: [
    { id: "short", usesMax: 2, usesRemaining: 0, recovery: "short" },
    { id: "long", usesMax: 1, usesRemaining: 0, recovery: "long" },
    { id: "never", usesMax: 1, usesRemaining: 0, recovery: "never" }
  ] };
  const afterShort = recoverEcadiaGifts(ecadia, "short");
  assert.deepEqual(afterShort.gifts.map((gift) => gift.usesRemaining), [2, 0, 0]);
  const afterLong = recoverEcadiaGifts(afterShort, "long");
  assert.deepEqual(afterLong.gifts.map((gift) => gift.usesRemaining), [2, 1, 0]);
});


test("Mark level selects exactly that many distinct touches from one patron", () => {
  const patronCatalog = [{ id: "chaunte", name: "Chauntê", type: "deity", touches: [
    { id: "one" }, { id: "two" }, { id: "three" }, { id: "four" }, { id: "five" }
  ] }];
  assert.equal(validateEcadiaMarkSelection({
    raceId: "elf", patronId: "chaunte", markLevel: 2,
    selectedTouchIds: ["one", "two"], patronCatalog
  }).valid, true);
  assert.equal(validateEcadiaMarkSelection({
    raceId: "elf", patronId: "chaunte", markLevel: 2,
    selectedTouchIds: ["one"], patronCatalog
  }).valid, false);
  assert.equal(validateEcadiaMarkSelection({
    raceId: "elf", patronId: "chaunte", markLevel: 2,
    selectedTouchIds: ["one", "one"], patronCatalog
  }).valid, false);
});

test("Tiefling and non-Tiefling patron access is mutually exclusive", () => {
  const patronCatalog = [
    { id: "chaunte", name: "Chauntê", type: "deity", touches: [{ id: "one" }] },
    { id: "azazel", name: "Azazel", type: "fallen-angel", touches: [{ id: "one" }] }
  ];
  assert.equal(validateEcadiaMarkSelection({
    raceId: "tiefling", patronId: "chaunte", markLevel: 1,
    selectedTouchIds: ["one"], patronCatalog
  }).valid, false);
  assert.equal(validateEcadiaMarkSelection({
    raceId: "elf", patronId: "azazel", markLevel: 1,
    selectedTouchIds: ["one"], patronCatalog
  }).valid, false);
});

test("Each Ecádia Touch has an independent proficiency-based use pool", () => {
  const touch = { id: "one", usesMode: "proficiency" };
  const initial = { touchUses: { one: 1, two: 2 } };
  const spent = spendEcadiaTouch(initial, touch, 1);
  assert.equal(spent.touchUses.one, 0);
  assert.equal(spent.touchUses.two, 2);
  assert.equal(getEcadiaTouchUsesMax(touch, 20), 6);
  assert.equal(getEcadiaTouchUsesMax({ usesMode: "half-proficiency-up" }, 20), 3);
  assert.deepEqual(recoverEcadiaTouches(spent).touchUses, {});
});

test("Ecádia level progressions resolve exact character level bands", () => {
  const progression = { "1-4": "1d8", "5-10": "2d8", "11-16": "3d8", "17-20": "4d8" };
  const touch = { formulaByLevel: progression };
  assert.equal(getEcadiaTouchFormula(touch, 4), "1d8");
  assert.equal(getEcadiaTouchFormula(touch, 5), "2d8");
  assert.equal(getEcadiaProgressionValue({ "1-4": 2, "5-8": 4, "9-12": 6 }, 12), 6);
});


test("Ecádia uses 11 + proficiency bonus as the divine saving throw DC", () => {
  assert.equal(getEcadiaProficiencyBonus(1), 2);
  assert.equal(getEcadiaMarkSaveDC(1), 13);
  assert.equal(getEcadiaMarkSaveDC(5), 14);
  assert.equal(getEcadiaMarkSaveDC(9), 15);
  assert.equal(getEcadiaMarkSaveDC(13), 16);
  assert.equal(getEcadiaMarkSaveDC(17), 17);
  assert.equal(getEcadiaMarkSaveDC(20), 17);
});

test("Ecádia formulas replace PB with the current proficiency bonus dynamically", () => {
  const touch = {
    formulaByLevel: {
      "1-4": "1d8 + PB",
      "5-10": "2d8 + PB",
      "11-16": "3d8 + PB",
      "17-20": "4d8 + PB"
    }
  };
  assert.deepEqual(getEcadiaTouchRoll(touch, 1), { formula: "1d8 + MOD", modifier: 2 });
  assert.deepEqual(getEcadiaTouchRoll(touch, 5), { formula: "2d8 + MOD", modifier: 3 });
  assert.deepEqual(getEcadiaTouchRoll(touch, 20), { formula: "4d8 + MOD", modifier: 6 });
});
