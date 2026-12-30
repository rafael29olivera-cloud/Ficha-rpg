import test from "node:test";
import assert from "node:assert/strict";
import {
  getFighterAttackCount,
  getActionSurgeMaximum,
  getIndomitableMaximum,
  getBattleMasterSuperiorityDiceMaximum,
  getBattleMasterSuperiorityDie,
  getEchoUnleashIncarnationMaximum
} from "../assets/js/domain/fighter.js";

test("Guerreiro realiza quatro ataques na ação Atacar no nível 20", () => {
  assert.equal(getFighterAttackCount(1), 1);
  assert.equal(getFighterAttackCount(4), 1);
  assert.equal(getFighterAttackCount(5), 2);
  assert.equal(getFighterAttackCount(10), 2);
  assert.equal(getFighterAttackCount(11), 3);
  assert.equal(getFighterAttackCount(19), 3);
  assert.equal(getFighterAttackCount(20), 4);
});

test("Surto de Ação tem um uso até nível 16 e dois a partir do nível 17", () => {
  assert.equal(getActionSurgeMaximum(1), 0);
  assert.equal(getActionSurgeMaximum(2), 1);
  assert.equal(getActionSurgeMaximum(16), 1);
  assert.equal(getActionSurgeMaximum(17), 2);
  assert.equal(getActionSurgeMaximum(20), 2);
});

test("Indomável tem um, dois e três usos nos níveis corretos", () => {
  assert.equal(getIndomitableMaximum(8), 0);
  assert.equal(getIndomitableMaximum(9), 1);
  assert.equal(getIndomitableMaximum(13), 2);
  assert.equal(getIndomitableMaximum(17), 3);
  assert.equal(getIndomitableMaximum(20), 3);
});

test("Mestre de Batalha progride em quantidade e tamanho de dados de superioridade", () => {
  assert.equal(getBattleMasterSuperiorityDiceMaximum(2), 0);
  assert.equal(getBattleMasterSuperiorityDiceMaximum(3), 4);
  assert.equal(getBattleMasterSuperiorityDiceMaximum(7), 5);
  assert.equal(getBattleMasterSuperiorityDiceMaximum(15), 6);
  assert.equal(getBattleMasterSuperiorityDie(3), "d8");
  assert.equal(getBattleMasterSuperiorityDie(9), "d8");
  assert.equal(getBattleMasterSuperiorityDie(10), "d10");
  assert.equal(getBattleMasterSuperiorityDie(17), "d10");
  assert.equal(getBattleMasterSuperiorityDie(18), "d12");
  assert.equal(getBattleMasterSuperiorityDie(20), "d12");
});

test("Incorporação Liberada tem usos iguais ao modificador de Constituição, mínimo 1", () => {
  assert.equal(getEchoUnleashIncarnationMaximum(8), 1);
  assert.equal(getEchoUnleashIncarnationMaximum(10), 1);
  assert.equal(getEchoUnleashIncarnationMaximum(14), 2);
  assert.equal(getEchoUnleashIncarnationMaximum(18), 4);
  assert.equal(getEchoUnleashIncarnationMaximum(20), 5);
});

test("Progressões rejeitam níveis fora do intervalo", () => {
  assert.throws(() => getFighterAttackCount(0), RangeError);
  assert.throws(() => getBattleMasterSuperiorityDie(21), RangeError);
  assert.throws(() => getEchoUnleashIncarnationMaximum(0), RangeError);
});
