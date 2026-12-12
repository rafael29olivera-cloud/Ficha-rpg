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