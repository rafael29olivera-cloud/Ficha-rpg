import test from "node:test";
import assert from "node:assert/strict";
import {
  getEcadiaPatronsForCharacter,
  createEcadiaGift,
  spendEcadiaGift,
  recoverEcadiaGifts
} from "../assets/js/domain/ecadia.js";

const patrons = [
  { id: "chaunte", name: "Chauntê", type: "deity" },
  { id: "azazel", name: "Azazel", type: "fallen-angel" }
];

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
