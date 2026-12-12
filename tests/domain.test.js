import test from "node:test";
import assert from "node:assert/strict";
import { getAbilityModifier, isValidAbilityScore } from "../assets/js/domain/abilities.js";
import { getProficiencyBonus, getUnlockedClassFeatureIds, getAvailableClassChoices } from "../assets/js/domain/progression.js";

test("calcula modificadores de atributo conforme a regra de 2014", () => {
  const cases = [[1, -5], [8, -1], [10, 0], [11, 0], [12, 1], [14, 2], [20, 5], [30, 10]];
  for (const [score, expected] of cases) {
    assert.equal(getAbilityModifier(score), expected, `pontuação ${score}`);
  }
});

test("valida pontuações inteiras entre 1 e 30", () => {
  assert.equal(isValidAbilityScore(1), true);
  assert.equal(isValidAbilityScore(30), true);
  assert.equal(isValidAbilityScore(0), false);
  assert.equal(isValidAbilityScore(31), false);
  assert.equal(isValidAbilityScore(10.5), false);
  assert.throws(() => getAbilityModifier(0), RangeError);
});

test("retorna o bônus de proficiência correto nos níveis 1 a 20", () => {
  const expected = [2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,6,6,6,6];
  expected.forEach((bonus, index) => {
    assert.equal(getProficiencyBonus(index + 1), bonus, `nível ${index + 1}`);
  });
  assert.throws(() => getProficiencyBonus(0), RangeError);
  assert.throws(() => getProficiencyBonus(21), RangeError);
});

test("libera características e escolhas apenas até o nível alcançado", () => {
  const classEntry = {
    levels: [
      { level: 1, featureIds: ["class-start"], choices: [] },
      { level: 2, featureIds: ["class-growth"], choices: [{ id: "choice-two", prompt: "Escolha uma opção" }] },
      { level: 5, featureIds: ["class-extra"], choices: [{ id: "choice-five", prompt: "Escolha outra opção" }] }
    ]
  };
  assert.deepEqual(getUnlockedClassFeatureIds(classEntry, 2), ["class-start", "class-growth"]);
  assert.deepEqual(getAvailableClassChoices(classEntry, 2).map((choice) => choice.id), ["choice-two"]);
  assert.deepEqual(getUnlockedClassFeatureIds(classEntry, 5), ["class-start", "class-growth", "class-extra"]);
});

import { rollDice } from "../assets/js/domain/dice.js";
import { completeLongRest, getHitDiceState, rollHitDice, spendSpellSlot } from "../assets/js/domain/resources.js";

test("rolador valida quantidade e dados e retorna resultados consistentes", () => {
  const result = rollDice({ count: 4, sides: 6, modifier: 2 });
  assert.equal(result.rolls.length, 4);
  assert.ok(result.rolls.every((value) => value >= 1 && value <= 6));
  assert.equal(result.total, result.diceTotal + 2);
  assert.throws(() => rollDice({ count: 0, sides: 20 }), RangeError);
  assert.throws(() => rollDice({ count: 1, sides: 7 }), RangeError);
});

test("dados de vida respeitam total, gastos e disponibilidade", () => {
  const character = {
    level: 4,
    abilityScores: { constitution: 14 },
    maxHp: 40,
    currentHp: 20,
    hitDice: { total: 4, spent: 1, die: 8 }
  };
  assert.deepEqual(getHitDiceState(character), { total: 4, spent: 1, available: 3, die: 8 });
  const result = rollHitDice(character, 2);
  assert.equal(result.character.hitDice.spent, 3);
  assert.equal(result.rolls.length, 2);
  assert.ok(result.character.currentHp >= 20 && result.character.currentHp <= 40);
  assert.throws(() => rollHitDice(character, 4), RangeError);
});

test("descanso longo recupera PV, metade dos dados gastos e espaços de magia", () => {
  const character = {
    level: 6,
    currentHp: 9,
    maxHp: 42,
    hitDice: { total: 6, spent: 4, die: 10 },
    spellSlots: { max: { 1: 4, 2: 3 }, spent: { 1: 2, 2: 1 } }
  };
  const rested = completeLongRest(character, Date.parse("2026-01-01T12:00:00Z"));
  assert.equal(rested.currentHp, 42);
  assert.equal(rested.hitDice.spent, 1);
  assert.deepEqual(rested.spellSlots.spent, { 1: 0, 2: 0 });
  assert.throws(
    () => completeLongRest(rested, Date.parse("2026-01-02T00:00:00Z")),
    /últimas 24 horas/
  );
});

test("descanso longo não pode ser concluído a 0 PV", () => {
  assert.throws(() => completeLongRest({ level: 1, currentHp: 0, hitDice: { total: 1, spent: 0 } }), /pelo menos 1 ponto de vida/);
});

test("gastar espaço de magia reduz a disponibilidade do nível correspondente", () => {
  const character = { spellSlots: { max: { 1: 2 }, spent: { 1: 0 } } };
  const updated = spendSpellSlot(character, 1);
  assert.equal(updated.spellSlots.spent[1], 1);
  assert.throws(() => spendSpellSlot({ spellSlots: { max: { 1: 1 }, spent: { 1: 1 } } }, 1), /Não há espaços/);
});


import { calculateMaximumHitPoints } from "../assets/js/domain/progression.js";
import { readFile } from "node:fs/promises";

test("calcula PV máximos com valor médio fixo da classe", () => {
  assert.equal(calculateMaximumHitPoints({ hitDie: 8, level: 1, constitutionModifier: 2 }), 10);
  assert.equal(calculateMaximumHitPoints({ hitDie: "d8", level: 5, constitutionModifier: 2 }), 35);
  assert.equal(calculateMaximumHitPoints({ hitDie: 12, level: 3, constitutionModifier: -1 }), 19);
  assert.throws(() => calculateMaximumHitPoints({ hitDie: 4, level: 1, constitutionModifier: 0 }), RangeError);
});

test("catálogos iniciais incluem as nove raças SRD, sub-raças vinculadas e doze classes", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const subraces = JSON.parse(await readFile(new URL("../data/subraces.json", import.meta.url), "utf8"));
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));

  assert.equal(races.entries.length, 9);
  assert.equal(subraces.entries.length, 9);
  assert.equal(classes.entries.length, 12);
  const raceIds = new Set(races.entries.map((race) => race.id));
  assert.ok(subraces.entries.every((subrace) => raceIds.has(subrace.raceId)));
  assert.ok(classes.entries.every((entry) => /^d(6|8|10|12)$/.test(entry.hitDie)));
});


import { completeShortRest } from "../assets/js/domain/resources.js";

test("descanso curto recupera espaços de pacto do Bruxo, mas preserva espaços de conjuradores comuns", () => {
  const warlock = {
    spellSlots: { max: { 1: 2 }, spent: { 1: 2 }, recovery: "short" }
  };
  const wizard = {
    spellSlots: { max: { 1: 2 }, spent: { 1: 2 }, recovery: "long" }
  };
  assert.deepEqual(completeShortRest(warlock).spellSlots.spent, { 1: 0 });
  assert.deepEqual(completeShortRest(wizard).spellSlots.spent, { 1: 2 });
});
