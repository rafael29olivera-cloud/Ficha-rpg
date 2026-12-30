import test from "node:test";
import assert from "node:assert/strict";
import {
  MONK_ELEMENTAL_DISCIPLINES,
  getMonkElementalDisciplineSlots,
  getMonkElementalSpellKiLimit,
  validateMonkElementalDisciplines,
  getMonkElementalDiscipline
} from "../assets/js/domain/monk-subclasses.js";

test("disciplinas elementais liberam uma escolha adicional nos níveis 3, 6, 11 e 17", () => {
  assert.equal(getMonkElementalDisciplineSlots(2), 0);
  assert.equal(getMonkElementalDisciplineSlots(3), 1);
  assert.equal(getMonkElementalDisciplineSlots(6), 2);
  assert.equal(getMonkElementalDisciplineSlots(11), 3);
  assert.equal(getMonkElementalDisciplineSlots(17), 4);
});

test("limite de Ki para aprimorar magia elemental segue a tabela 2014", () => {
  assert.equal(getMonkElementalSpellKiLimit(4), 0);
  assert.equal(getMonkElementalSpellKiLimit(5), 3);
  assert.equal(getMonkElementalSpellKiLimit(9), 4);
  assert.equal(getMonkElementalSpellKiLimit(13), 5);
  assert.equal(getMonkElementalSpellKiLimit(17), 6);
});

test("validação rejeita disciplina duplicada, inexistente e acima do nível", () => {
  assert.equal(validateMonkElementalDisciplines(["fist-of-four-thunders"], 3).valid, true);
  assert.equal(validateMonkElementalDisciplines(["fist-of-four-thunders", "fist-of-four-thunders"], 6).valid, false);
  assert.equal(validateMonkElementalDisciplines(["breath-of-winter"], 3).valid, false);
  assert.equal(validateMonkElementalDisciplines(["unknown"], 3).valid, false);
  assert.equal(validateMonkElementalDisciplines(["elemental-attunement"], 3).valid, false);
});

test("catálogo de disciplinas mantém todos os 16 caminhos elementais e Sintonia Elemental", () => {
  assert.equal(MONK_ELEMENTAL_DISCIPLINES.length, 17);
  assert.equal(getMonkElementalDiscipline("water-whip").kiCost, 2);
  assert.equal(getMonkElementalDiscipline("breath-of-winter").minLevel, 17);
  assert.equal(getMonkElementalDiscipline("elemental-attunement").kiCost, 0);
});
