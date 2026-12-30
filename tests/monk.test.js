import test from "node:test";
import assert from "node:assert/strict";
import {
  getMartialArtsDie,
  getUnarmoredMovementBonusFeet,
  getMonkMovementSpeedFeet,
  getKiSaveDC,
  getClassAttackCount,
  feetToMeters
} from "../assets/js/domain/monk.js";

test("dado de Artes Marciais progride nos níveis corretos de 2014", () => {
  assert.equal(getMartialArtsDie(1), "1d4");
  assert.equal(getMartialArtsDie(4), "1d4");
  assert.equal(getMartialArtsDie(5), "1d6");
  assert.equal(getMartialArtsDie(10), "1d6");
  assert.equal(getMartialArtsDie(11), "1d8");
  assert.equal(getMartialArtsDie(16), "1d8");
  assert.equal(getMartialArtsDie(17), "1d10");
  assert.equal(getMartialArtsDie(20), "1d10");
});

test("Movimento sem Armadura progride e respeita armadura e escudo", () => {
  assert.equal(getUnarmoredMovementBonusFeet(1), 0);
  assert.equal(getUnarmoredMovementBonusFeet(2), 10);
  assert.equal(getUnarmoredMovementBonusFeet(6), 15);
  assert.equal(getUnarmoredMovementBonusFeet(10), 20);
  assert.equal(getUnarmoredMovementBonusFeet(14), 25);
  assert.equal(getUnarmoredMovementBonusFeet(18), 30);
  assert.deepEqual(getMonkMovementSpeedFeet(30, 2), { baseSpeedFeet: 30, bonusFeet: 10, totalFeet: 40 });
  assert.equal(getMonkMovementSpeedFeet(30, 18, { wearingArmor: true }).totalFeet, 30);
  assert.equal(getMonkMovementSpeedFeet(30, 18, { wieldingShield: true }).totalFeet, 30);
});

test("CD de Ki usa proficiência e Sabedoria", () => {
  assert.equal(getKiSaveDC({ level: 5, proficiencyBonus: 3, abilityScores: { wisdom: 16 } }), 14);
  assert.equal(getKiSaveDC({ level: 2, proficiencyBonus: 2, abilityScores: { wisdom: 10 } }), 10);
});

test("Ataque Extra do Monge começa no nível 5 e permanece em dois ataques", () => {
  assert.equal(getClassAttackCount("monk", 1), 1);
  assert.equal(getClassAttackCount("monk", 4), 1);
  assert.equal(getClassAttackCount("monk", 5), 2);
  assert.equal(getClassAttackCount("monk", 20), 2);
  assert.equal(getClassAttackCount("fighter", 5), 2);
  assert.equal(getClassAttackCount("fighter", 11), 3);
  assert.equal(getClassAttackCount("fighter", 20), 4);
  assert.equal(getClassAttackCount("barbarian", 5), 2);
  assert.equal(getClassAttackCount("paladin", 5), 2);
  assert.equal(getClassAttackCount("ranger", 5), 2);
});

test("Conversão de deslocamento arredonda em incrementos usuais de meio metro", () => {
  assert.equal(feetToMeters(30), 9);
  assert.equal(feetToMeters(40), 12);
  assert.equal(feetToMeters(45), 13.5);
});
