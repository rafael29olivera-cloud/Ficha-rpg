import test from "node:test";
import assert from "node:assert/strict";
import {
  getWildShapeLimits,
  validateWildShapeForm,
  getMoonElementalEligibility,
  getNaturalRecoveryBudget,
  validateNaturalRecovery
} from "../assets/js/domain/druid.js";

test("Forma Selvagem segue os limites de ND, natação e voo do Druida 2014", () => {
  assert.deepEqual(getWildShapeLimits(2), {
    available: true, maxCR: 0.25, canSwim: false, canFly: false, durationHours: 1, uses: 2
  });
  assert.equal(getWildShapeLimits(4).maxCR, 0.5);
  assert.equal(getWildShapeLimits(4).canSwim, true);
  assert.equal(getWildShapeLimits(4).canFly, false);
  assert.equal(getWildShapeLimits(8).maxCR, 1);
  assert.equal(getWildShapeLimits(8).canFly, true);
  assert.equal(getWildShapeLimits(20).uses, null);
});

test("Forma Selvagem exige besta vista e respeita movimento e ND", () => {
  const base = { type: "beast", challengeRating: 0.25, seenBefore: true };
  assert.equal(validateWildShapeForm(2, base).valid, true);
  assert.equal(validateWildShapeForm(2, { ...base, flySpeed: 9 }).valid, false);
  assert.equal(validateWildShapeForm(2, { ...base, swimSpeed: 9 }).valid, false);
  assert.equal(validateWildShapeForm(2, { ...base, seenBefore: false }).valid, false);
  assert.equal(validateWildShapeForm(4, { ...base, swimSpeed: 9 }).valid, true);
});

test("Círculo da Lua usa progressão de ND e libera elementais no nível 10", () => {
  assert.equal(getWildShapeLimits(2, "moon").maxCR, 1);
  assert.equal(getWildShapeLimits(2, "moon").canSwim, false);
  assert.equal(getWildShapeLimits(2, "moon").canFly, false);
  assert.equal(getWildShapeLimits(6, "moon").maxCR, 2);
  assert.equal(getWildShapeLimits(6, "moon").canSwim, true);
  assert.equal(getWildShapeLimits(6, "moon").canFly, false);
  assert.equal(getWildShapeLimits(9, "moon").maxCR, 3);
  assert.equal(getWildShapeLimits(12, "moon").maxCR, 4);
  assert.equal(getWildShapeLimits(15, "moon").maxCR, 5);
  assert.equal(getMoonElementalEligibility(9, "moon"), false);
  assert.equal(getMoonElementalEligibility(10, "moon"), true);
  assert.equal(getMoonElementalEligibility(20, "land"), false);
});

test("Recuperação Natural respeita metade do nível arredondada para cima e máximo 5º círculo", () => {
  assert.equal(getNaturalRecoveryBudget(3).maximumSpellLevels, 2);
  assert.deepEqual(validateNaturalRecovery(4, [{ level: 2, count: 1 }]).valid, true);
  assert.equal(validateNaturalRecovery(4, [{ level: 1, count: 3 }]).valid, false);
  assert.equal(validateNaturalRecovery(20, [{ level: 6, count: 1 }]).valid, false);
});
