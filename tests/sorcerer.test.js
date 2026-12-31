import test from "node:test";
import assert from "node:assert/strict";
import {
  getSorceryPointMaximum, getMetamagicCost, spendSorceryPoints, recoverSorceryPoints,
  convertSpellSlotToSorceryPoints, createSpellSlotFromSorceryPoints,
  expireCreatedSpellSlotsOnLongRest, useSorcerousRestoration, validateMetamagicUse
} from "../assets/js/domain/sorcerer.js";

test("pontos máximos acompanham o nível e não existem no nível 1", () => {
  assert.equal(getSorceryPointMaximum(1), 0);
  assert.equal(getSorceryPointMaximum(2), 2);
  assert.equal(getSorceryPointMaximum(20), 20);
});

test("gasto e recuperação respeitam saldo e limite", () => {
  assert.deepEqual(spendSorceryPoints({ sorceryPoints: 5 }, 2).sorceryPoints, 3);
  assert.equal(recoverSorceryPoints({ sorceryPoints: 19 }, 4, 20).sorceryPoints, 20);
  assert.throws(() => spendSorceryPoints({ sorceryPoints: 1 }, 2), /insuficientes/);
});

test("converter espaço em pontos respeita o máximo", () => {
  const state = convertSpellSlotToSorceryPoints({ sorceryPoints: 2, spellSlots: { 2: 1 } }, 2, 4);
  assert.equal(state.sorceryPoints, 4);
  assert.equal(state.spellSlots[2], 0);
  assert.throws(() => convertSpellSlotToSorceryPoints({ sorceryPoints: 3, spellSlots: { 2: 1 } }, 2, 4), /excederia/);
});

test("criação de espaços aplica custos, nível mínimo e limite de 5º círculo", () => {
  const state = createSpellSlotFromSorceryPoints({ sorceryPoints: 7, spellSlots: {} }, 5, 9);
  assert.equal(state.sorceryPoints, 0);
  assert.equal(state.spellSlots[5], 1);
  assert.throws(() => createSpellSlotFromSorceryPoints({ sorceryPoints: 3 }, 2, 2), /nível/);
  assert.throws(() => createSpellSlotFromSorceryPoints({ sorceryPoints: 20 }, 6, 20), /até o 5º/);
});

test("espaços criados desaparecem no descanso longo sem remover os naturais", () => {
  const state = expireCreatedSpellSlotsOnLongRest({ spellSlots: { 1: 4, 2: 2 }, createdSpellSlots: { 1: 1, 2: 1 } });
  assert.deepEqual(state.spellSlots, { 1: 3, 2: 1 });
  assert.deepEqual(state.createdSpellSlots, {});
});

test("Magia Geminada custa um ponto para truque e o círculo para magia", () => {
  assert.equal(getMetamagicCost("twinned-spell", 0), 1);
  assert.equal(getMetamagicCost("twinned-spell", 4), 4);
});

test("valida seleção, combinação, pré-requisitos e custo da Metamagia", () => {
  const good = validateMetamagicUse({
    knownIds: ["empowered-spell", "seeking-spell"],
    optionIds: ["empowered-spell", "seeking-spell"],
    spellLevel: 2,
    spell: { castingTime: "1 ação", damageTypes: ["fogo"] },
    sorceryPoints: 3
  });
  assert.equal(good.valid, true);
  assert.equal(good.cost, 3);
  const bad = validateMetamagicUse({
    knownIds: ["quickened-spell", "heightened-spell"],
    optionIds: ["quickened-spell", "heightened-spell"],
    spellLevel: 1,
    spell: { castingTime: "1 minuto" },
    sorceryPoints: 4
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 2);
});

test("Restauração Mística recupera até 4 pontos uma vez por descanso longo no nível 20", () => {
  const state = useSorcerousRestoration({ sorceryPoints: 17 }, 20);
  assert.equal(state.sorceryPoints, 20);
  assert.equal(state.sorcerousRestorationUsed, true);
  assert.throws(() => useSorcerousRestoration(state, 20), /já foi usada/);
  assert.equal(expireCreatedSpellSlotsOnLongRest(state).sorcerousRestorationUsed, false);
  assert.throws(() => useSorcerousRestoration({ sorceryPoints: 0 }, 19), /nível 20/);
});
