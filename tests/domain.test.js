
import { getMetamagicMilestones, getKnownMetamagicIds, validateMetamagicSelections } from "../assets/js/domain/metamagic.js";
import { rollWildMagicD20, rollWildMagicTable } from "../assets/js/domain/wild-magic.js";
import { getWarlockInvocationMilestones, getKnownWarlockInvocationIds, getKnownWarlockInvocationIdsBeforeLevel, getWarlockInvocationOptions, isWarlockInvocationEligible, validateWarlockInvocationSelections } from "../assets/js/domain/warlock.js";
import test from "node:test";
import assert from "node:assert/strict";
import { getAbilityModifier, isValidAbilityScore } from "../assets/js/domain/abilities.js";
import { rollD20Test, rollAttack, parseDamageFormula, rollDamageFormula } from "../assets/js/domain/combat.js";
import { buildResourceState, resolveResourceMaximum, spendResource, completeShortRest, completeLongRest, restoreSpellSlots, getHitDiceState, rollHitDice, spendSpellSlot, applyDamageToCharacter, applyHealingToCharacter } from "../assets/js/domain/resources.js";
import { getProficiencyBonus, getUnlockedClassFeatureIds, getAvailableClassChoices } from "../assets/js/domain/progression.js";
import { getFeatEligibilityReasons } from "../assets/js/domain/feats.js";
import { getSpellcastingStats, getSpellsForCharacter, getAvailableSpellSlotLevels, getFormulaAtCastLevel, parseDiceFormula, getSpellEffectPlans, getSpellSlotsForCharacterLevel, getSpellSelectionLimits, getCharacterSpellRule, getCharacterSpellSelection, getSpellQuickSummary } from "../assets/js/domain/spells.js";
import { isArmorProficient, isArmorAllowedForClass, isWeaponProficient, getPermittedArmor, getCarryingCapacity, calculateCarriedWeight, getEncumbrance, calculateArmorClass, getContainerLoad, getBagOfHoldingUsage, addEquipmentToInventory, equipInventoryItem, removeInventoryQuantity, sellInventoryItem, getAttunedItemCount, getPendingAttunementCount, beginItemAttunement, beginItemAttunementEnd, cancelItemAttunementAction, completeNextItemAttunementAction, buildWeaponAttackProfile, moveInventoryItemToContainer } from "../assets/js/domain/equipment.js";
import { purchaseShopItem, setShopGoldBalance } from "../assets/js/domain/shop.js";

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

test("descanso longo exige pelo menos 1 PV no início e não ressuscita um morto", () => {
  const rested = completeLongRest({ level: 1, currentHp: 3, maxHp: 8, hitDice: { total: 1, spent: 0, die: 8 }, deathSaves: { successes: 1, failures: 2 } }, Date.parse("2026-01-03T12:00:00Z"));
  assert.equal(rested.currentHp, 8);
  assert.deepEqual(rested.deathSaves, { successes: 0, failures: 0, stable: false, dead: false });
  assert.throws(() => completeLongRest({ level: 1, currentHp: 0, maxHp: 8, deathSaves: { successes: 1 } }, Date.parse("2026-01-04T12:00:00Z")), /pelo menos 1 ponto de vida/);
  assert.throws(() => completeLongRest({ level: 1, currentHp: 1, maxHp: 8, deathSaves: { dead: true } }, Date.parse("2026-01-04T12:00:00Z")), /morto/);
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
  assert.equal(calculateMaximumHitPoints({ hitDie: "d8", level: 5, constitutionModifier: 2 }), 38);
  assert.equal(calculateMaximumHitPoints({ hitDie: 12, level: 3, constitutionModifier: -1 }), 23);
  assert.throws(() => calculateMaximumHitPoints({ hitDie: 4, level: 1, constitutionModifier: 0 }), RangeError);
});

test("catálogos incluem raças SRD, Volo e Monstros do Multiverso, subclasses e 13 classes", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const subraces = JSON.parse(await readFile(new URL("../data/subraces.json", import.meta.url), "utf8"));
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));

  assert.equal(races.entries.length, 54);
  assert.equal(subraces.entries.length, 24);
  assert.equal(classes.entries.length, 13);
  assert.equal(subclasses.entries.length, 103);
  assert.ok(races.entries.some((race) => race.source?.includes("Monstros do Multiverso")));
  assert.ok(races.entries.some((race) => race.source?.includes("Guia de Volo")));
  const raceIds = new Set(races.entries.map((race) => race.id));
  assert.ok(subraces.entries.every((subrace) => raceIds.has(subrace.raceId)));
  assert.ok(classes.entries.every((entry) => /^d(6|8|10|12)$/.test(entry.hitDie)));
  assert.ok(classes.entries.every((entry) => entry.levels.length === 20));
  assert.ok(classes.entries.some((entry) => entry.id === "artificer"));
  const classIds = new Set(classes.entries.map((entry) => entry.id));
  const featureIds = new Set(features.entries.map((feature) => feature.id));
  assert.ok(subclasses.entries.every((entry) => classIds.has(entry.classId)));
  assert.ok(subclasses.entries.every((entry) => entry.levels.every((level) => level.featureIds.every((id) => featureIds.has(id)))));
  assert.ok(classes.entries.every((entry) => entry.levels.every((level) => level.featureIds.every((id) => featureIds.has(id)))));
  assert.equal(classes.entries.find((entry) => entry.id === "cleric").subclassSelectionLevel, 1);
  assert.equal(classes.entries.find((entry) => entry.id === "druid").subclassSelectionLevel, 2);
  assert.equal(classes.entries.find((entry) => entry.id === "artificer").subclassSelectionLevel, 3);
});

test("progressão de classe libera aumento de atributo nos níveis previstos", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  const rogue = classes.entries.find((entry) => entry.id === "rogue");
  assert.deepEqual(fighter.levels.filter((entry) => entry.choices.length).map((entry) => entry.level), [4, 6, 8, 12, 14, 16, 19]);
  assert.deepEqual(rogue.levels.filter((entry) => entry.choices.length).map((entry) => entry.level), [4, 8, 10, 12, 16, 19]);
});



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


import {
  POINT_BUY_BUDGET, getPointBuyCost, getPointBuyRemaining,
  getRacialIncreaseTokens, validatePointBuyScores, resolveRacialAbilityBonuses,
  applyRacialAbilityBonuses, validateFinalAbilityScores
} from "../assets/js/domain/point-buy.js";

test("compra oficial de atributos usa 27 pontos e custos da tabela de 2014", () => {
  assert.equal(POINT_BUY_BUDGET, 27);
  assert.equal(getPointBuyCost(8), 0);
  assert.equal(getPointBuyCost(13), 5);
  assert.equal(getPointBuyCost(14), 7);
  assert.equal(getPointBuyCost(15), 9);
  const tenAll = { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 };
  assert.equal(getPointBuyRemaining(tenAll), 15);
  const standardArray = { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 };
  assert.deepEqual(validatePointBuyScores(standardArray), { valid: true, spent: 27, remaining: 0 });
  assert.equal(validatePointBuyScores({ ...tenAll, strength: 16 }).valid, false);
});

test("aplica bônus raciais fixos somando raça e sub-raça", () => {
  const dwarf = { id: "dwarf", name: "Anão", abilityBonuses: { constitution: 2 } };
  const hill = { id: "hill-dwarf", name: "Anão da Colina", abilityBonuses: { wisdom: 1 } };
  const result = resolveRacialAbilityBonuses(dwarf, hill, "fixed", {});
  assert.equal(result.valid, true);
  const finalScores = applyRacialAbilityBonuses(
    { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 },
    result.bonuses
  );
  assert.equal(finalScores.constitution, 12);
  assert.equal(finalScores.wisdom, 11);
});

test("regra de origem personalizada redistribui os aumentos para atributos diferentes", () => {
  const dwarf = { id: "dwarf", name: "Anão", abilityBonuses: { constitution: 2 } };
  const hill = { id: "hill-dwarf", name: "Anão da Colina", abilityBonuses: { wisdom: 1 } };
  const result = resolveRacialAbilityBonuses(dwarf, hill, "tasha", {
    "dwarf-constitution": "strength",
    "hill-dwarf-wisdom": "charisma"
  });
  assert.equal(result.valid, true);
  assert.equal(result.bonuses.strength, 2);
  assert.equal(result.bonuses.charisma, 1);
  assert.equal(result.bonuses.constitution, 0);
  const duplicate = resolveRacialAbilityBonuses(dwarf, hill, "tasha", {
    "dwarf-constitution": "strength",
    "hill-dwarf-wisdom": "strength"
  });
  assert.equal(duplicate.valid, false);
  assert.match(duplicate.reason, /atributo diferente/);
});

test("Humano mantém +1 nos seis atributos", () => {
  const human = {
    id: "human",
    name: "Humano",
    abilityBonuses: {
      strength: 1, dexterity: 1, constitution: 1,
      intelligence: 1, wisdom: 1, charisma: 1
    }
  };
  const result = resolveRacialAbilityBonuses(human, null, "tasha", {
    "human-strength": "strength",
    "human-dexterity": "dexterity",
    "human-constitution": "constitution",
    "human-intelligence": "intelligence",
    "human-wisdom": "wisdom",
    "human-charisma": "charisma"
  });
  assert.equal(result.valid, true);
  for (const value of Object.values(result.bonuses)) assert.equal(value, 1);
});

test("atributos finais não podem ultrapassar 20", () => {
  const scores = { strength: 20, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 };
  assert.deepEqual(validateFinalAbilityScores(scores), { valid: true });
  assert.equal(validateFinalAbilityScores({ ...scores, strength: 21 }).valid, false);
});


test("Monstros do Multiverso aceita +2/+1 ou +1 em três atributos diferentes", () => {
  const aasimar = {
    id: "aasimar-mpmm",
    name: "Aasimar",
    abilityBonuses: {},
    choiceBonuses: {
      count: 3,
      amount: 1,
      abilities: ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"],
      allowOneDuplicate: true
    }
  };
  const result = resolveRacialAbilityBonuses(aasimar, null, "fixed", {
    "aasimar-mpmm-choice-1": "strength",
    "aasimar-mpmm-choice-2": "strength",
    "aasimar-mpmm-choice-3": "dexterity"
  });
  assert.equal(result.valid, true);
  assert.equal(result.bonuses.strength, 2);
  assert.equal(result.bonuses.dexterity, 1);

  const invalid = resolveRacialAbilityBonuses(aasimar, null, "fixed", {
    "aasimar-mpmm-choice-1": "strength",
    "aasimar-mpmm-choice-2": "strength",
    "aasimar-mpmm-choice-3": "strength"
  });
  assert.equal(invalid.valid, false);
  assert.match(invalid.reason, /no máximo dois aumentos/);
});


test("Kobold legado de Volo mantém penalidade fixa ou usa bônus personalizado de Tasha", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const kobold = races.entries.find((race) => race.id === "kobold-volo");
  assert.ok(kobold);
  const fixed = resolveRacialAbilityBonuses(kobold, null, "fixed", {});
  assert.equal(fixed.valid, true);
  assert.equal(fixed.bonuses.strength, -2);
  assert.equal(fixed.bonuses.dexterity, 2);

  const custom = resolveRacialAbilityBonuses(kobold, null, "tasha", {
    "kobold-volo-dexterity": "charisma"
  });
  assert.equal(custom.valid, true);
  assert.equal(custom.bonuses.strength, 0);
  assert.equal(custom.bonuses.dexterity, 0);
  assert.equal(custom.bonuses.charisma, 2);
});


test("progressão completa das 13 classes alcança o nível 20 e respeita ASIs", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  assert.equal(classes.entries.length, 13);
  for (const entry of classes.entries) {
    assert.deepEqual(entry.levels.map((level) => level.level), Array.from({ length: 20 }, (_, i) => i + 1));
    assert.ok(entry.levels.every((level) => level.featureIds.length > 0));
    assert.deepEqual(entry.asiLevels, entry.levels.filter((level) => level.choices.some((choice) => choice.type === "ability-score-improvement")).map((level) => level.level));
  }
  const mapping = Object.fromEntries(classes.entries.filter((entry) => entry.spellcasting).map((entry) => [entry.id, entry.spellcasting.ability]));
  assert.deepEqual(mapping, { bard: "charisma", cleric: "wisdom", druid: "wisdom", paladin: "charisma", ranger: "wisdom", sorcerer: "charisma", warlock: "charisma", wizard: "intelligence", artificer: "intelligence" });
});

test("catálogo mantém 320 magias de base e inclui cinco magias de linhagem infernal", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  assert.equal(catalog.entries.length, 325);
  assert.equal(new Set(catalog.entries.map((spell) => spell.id)).size, 325);
  assert.deepEqual(
    Object.fromEntries(Array.from({ length: 10 }, (_, level) => [level, catalog.entries.filter((spell) => spell.level === level).length])),
    { 0: 25, 1: 52, 2: 56, 3: 42, 4: 31, 5: 37, 6: 31, 7: 20, 8: 16, 9: 15 }
  );
  const fireball = catalog.entries.find((spell) => spell.id === "fireball");
  assert.equal(fireball.level, 3);
  assert.equal(fireball.savingThrow, "dexterity");
  assert.equal(fireball.damage.formula, "8d6");
  assert.equal(fireball.damage.bySlotLevel["4"], "9d6");
  assert.equal(fireball.damage.bySlotLevel["9"], "14d6");
  assert.ok(fireball.classes.includes("wizard"));
  assert.ok(fireball.classes.includes("sorcerer"));
  assert.match(catalog.license, /SRD 5.1.*CC-BY-4.0/);
  assert.equal(catalog.sources.find((source) => source.name === "Player\u0027s Handbook 2014").count, 1);
});


test("espaços de magia acompanham conjuradores completos, meio-conjuradores e Bruxo", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const find = (id) => classes.entries.find((entry) => entry.id === id).spellcasting.slotsByCharacterLevel;
  assert.deepEqual(find("wizard")["20"], { "1": 4, "2": 3, "3": 3, "4": 3, "5": 3, "6": 2, "7": 2, "8": 1, "9": 1 });
  assert.deepEqual(find("paladin")["20"], { "1": 4, "2": 3, "3": 3, "4": 3, "5": 2 });
  assert.deepEqual(find("artificer")["1"], { "1": 2 });
  assert.deepEqual(find("artificer")["20"], { "1": 4, "2": 3, "3": 3, "4": 3, "5": 2 });
  assert.deepEqual(find("warlock")["20"], { "5": 4 });
});


test("fórmulas de magia respeitam o círculo escolhido e modificador de conjuração", () => {
  const fireball = {
    level: 3,
    damageEffects: [{
      type: "fogo",
      formula: "8d6",
      bySlotLevel: { "3": "8d6", "4": "9d6", "5": "10d6", "9": "14d6" }
    }]
  };
  assert.equal(getFormulaAtCastLevel(fireball.damageEffects[0], 7, 10), "10d6");
  const plans = getSpellEffectPlans(fireball, 7, 10, 4);
  assert.equal(plans[0].dice[0].count, 10);
  assert.equal(plans[0].dice[0].sides, 6);

  const cure = { level: 1, healing: { formula: "1d8 + MOD", bySlotLevel: { "1": "1d8 + MOD", "3": "3d8 + MOD" } } };
  const healingPlans = getSpellEffectPlans(cure, 3, 5, 3);
  assert.equal(healingPlans[0].formula, "3d8 + MOD");
  assert.equal(healingPlans[0].dice[0].modifier, 3);

  const magicMissile = { level: 1, damageEffects: [{ type: "força", formula: "3d4 + 3", bySlotLevel: { "1": "3d4 + 3", "2": "4d4 + 4" } }] };
  const missilePlans = getSpellEffectPlans(magicMissile, 2, 5, 3);
  assert.equal(missilePlans[0].dice[0].count, 4);
  assert.equal(missilePlans[0].dice[0].modifier, 4);
});

test("lista de magias considera classe e subclasse e não mostra círculos acima dos espaços", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const wizard = classes.entries.find((entry) => entry.id === "wizard");
  const character = {
    classId: "wizard",
    level: 5,
    abilityScores: { intelligence: 18 },
    spellSlots: { max: { 1: 4, 2: 3, 3: 2 }, spent: { 1: 2, 2: 0, 3: 0 } }
  };
  const spells = getSpellsForCharacter(catalog.entries, character);
  assert.ok(spells.every((spell) => spell.classes.includes("wizard") || spell.subclasses.includes(character.subclassId)));
  assert.ok(spells.every((spell) => spell.level <= 3));
  assert.ok(spells.some((spell) => spell.id === "fireball"));
  assert.deepEqual(getAvailableSpellSlotLevels({ level: 3 }, character.spellSlots), [3]);

  const stats = getSpellcastingStats(character, wizard);
  assert.equal(stats.ability, "intelligence");
  assert.equal(stats.saveDc, 15);
  assert.equal(stats.attackBonus, 7);
});

test("Cavaleiro Arcano e Trapaceiro Arcano usam magias de mago e slots de conjurador de um terço", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const eldritchKnight = subclasses.entries.find((entry) => entry.id === "eldritch-knight");
  const arcaneTrickster = subclasses.entries.find((entry) => entry.id === "arcane-trickster");
  const character = {
    classId: "fighter",
    subclassId: "eldritch-knight",
    level: 7,
    spellSlots: { max: eldritchKnight.spellcasting.slotsByCharacterLevel["7"], spent: {} }
  };
  const spells = getSpellsForCharacter(catalog.entries, character);
  assert.ok(spells.length > 0);
  assert.ok(spells.every((spell) => spell.classes.includes("wizard") || spell.subclasses.includes("eldritch-knight")));
  assert.deepEqual(eldritchKnight.spellcasting.slotsByCharacterLevel["3"], { "1": 2 });
  assert.deepEqual(eldritchKnight.spellcasting.slotsByCharacterLevel["7"], { "1": 4, "2": 2 });
  assert.deepEqual(arcaneTrickster.spellcasting.slotsByCharacterLevel["13"], { "1": 4, "2": 3, "3": 2 });
});


test("nomes do catálogo indicam corretamente traduções que ainda não foram revisadas", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  assert.equal(catalog.entries.filter((spell) => spell.localized).length, 324);
  assert.equal(catalog.entries.find((spell) => spell.id === "clone").localized, false);
});

test("lista SRD não inventa magias de Artífice nem de classes não incluídas no SRD", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  assert.ok(catalog.entries.every((spell) => !spell.classes.includes("artificer")));
  assert.ok(catalog.entries.every((spell) => !spell.classes.includes("barbarian")));
  assert.ok(catalog.entries.every((spell) => !spell.classes.includes("fighter")));
});


test("classes e antecedentes concedem as quantidades corretas de perícias", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const backgrounds = JSON.parse(await readFile(new URL("../data/backgrounds.json", import.meta.url), "utf8"));
  const skills = JSON.parse(await readFile(new URL("../data/skills.json", import.meta.url), "utf8"));
  const expected = {
    barbarian: 2, bard: 3, cleric: 2, druid: 2, fighter: 2, monk: 2,
    paladin: 2, ranger: 3, rogue: 4, sorcerer: 2, warlock: 2, wizard: 2, artificer: 2
  };
  for (const [id, count] of Object.entries(expected)) {
    const entry = classes.entries.find((item) => item.id === id);
    assert.equal(entry.skillChoices.count, count, id);
    assert.ok(entry.skillChoices.options.every((skillId) => skills.entries.some((skill) => skill.id === skillId)), id);
  }
  assert.equal(skills.entries.length, 18);
  assert.equal(backgrounds.entries.length, 13);
  assert.ok(backgrounds.entries.every((background) => background.skillProficiencies.length === 2));
  assert.ok(backgrounds.entries.every((background) => background.skillProficiencies.every((skillId) => skills.entries.some((skill) => skill.id === skillId))));
});

test("Especialização do Ladino e do Bardo é liberada nos níveis certos", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const rogue = catalog.entries.find((entry) => entry.id === "rogue");
  const bard = catalog.entries.find((entry) => entry.id === "bard");
  assert.deepEqual(rogue.expertiseChoices.map(({ level, count }) => [level, count]), [[1, 2], [6, 2]]);
  assert.deepEqual(bard.expertiseChoices.map(({ level, count }) => [level, count]), [[3, 2], [10, 2]]);
});

test("Eladrin e Meio-elfo possuem dados das escolhas e características raciais", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const eladrin = races.entries.find((entry) => entry.id === "eladrin-mpmm");
  const halfElf = races.entries.find((entry) => entry.id === "half-elf");
  const darkvision = features.entries.find((entry) => entry.id === "elf-darkvision");
  const feyStep = features.entries.find((entry) => entry.id === "eladrin-fey-step");
  assert.ok(eladrin.featureIds.includes("elf-darkvision"));
  assert.ok(eladrin.featureIds.includes("eladrin-fey-step"));
  assert.ok(eladrin.featureIds.includes("eladrin-trance-mpmm"));
  assert.ok(!eladrin.featureIds.includes("elf-trance"));
  assert.match(features.entries.find((entry) => entry.id === "elf-trance").description, /8 horas de sono/);
  assert.equal(darkvision.effects.darkvision, 60);
  const abilityChoice = feyStep.choices.find((choice) => choice.id === "eladrinFeyStepAbility");
  const seasonChoice = feyStep.choices.find((choice) => choice.id === "eladrinSeason");
  assert.equal(abilityChoice.availableFromLevel, 1);
  assert.deepEqual(abilityChoice.options.map((option) => option.id), ["intelligence", "wisdom", "charisma"]);
  assert.equal(seasonChoice.availableFromLevel, 1);
  assert.deepEqual(seasonChoice.options.map((option) => option.id), ["autumn", "winter", "spring", "summer"]);
  assert.equal(halfElf.skillChoices.count, 2);
  assert.equal(halfElf.skillChoices.options, "all");
});

test("Bruxo escolhe uma das quatro Dádivas do Pacto no nível 3", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const warlock = classes.entries.find((entry) => entry.id === "warlock");
  const levelThreeChoice = warlock.levels.find((entry) => entry.level === 3).choices.find((choice) => choice.id === "warlock-pact-boon");
  assert.equal(levelThreeChoice.required, true);
  assert.deepEqual(levelThreeChoice.options.map((option) => option.id), ["pact-of-chain", "pact-of-blade", "pact-of-tome", "pact-of-talisman"]);
  assert.equal(getAvailableClassChoices(warlock, 2).some((choice) => choice.id === "warlock-pact-boon"), false);
  assert.equal(getAvailableClassChoices(warlock, 3).some((choice) => choice.id === "warlock-pact-boon"), true);
});


test("subclasses aplicam perícias bônus e Especialização própria no nível correto", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const skills = JSON.parse(await readFile(new URL("../data/skills.json", import.meta.url), "utf8"));
  const lore = subclasses.entries.find((entry) => entry.id === "lore");
  const knowledge = subclasses.entries.find((entry) => entry.id === "knowledge");
  const nature = subclasses.entries.find((entry) => entry.id === "nature");
  assert.deepEqual(lore.skillChoices.map((choice) => [choice.level, choice.count, choice.options]), [[3, 3, "all"]]);
  assert.equal(knowledge.skillChoices[0].level, 1);
  assert.equal(knowledge.skillChoices[0].count, 2);
  assert.equal(knowledge.skillChoices[0].expertise, true);
  assert.deepEqual(knowledge.skillChoices[0].options, ["arcana", "history", "nature", "religion"]);
  assert.equal(knowledge.languageChoices[0].count, 2);
  assert.equal(nature.skillChoices[0].count, 1);
  assert.deepEqual(nature.skillChoices[0].options, ["animal-handling", "nature", "survival"]);
  for (const subclass of [lore, knowledge, nature]) {
    for (const choice of subclass.skillChoices) {
      if (choice.options === "all") continue;
      assert.ok(choice.options.every((id) => skills.entries.some((skill) => skill.id === id)), subclass.id);
    }
  }
  const bard = classes.entries.find((entry) => entry.id === "bard");
  const rogue = classes.entries.find((entry) => entry.id === "rogue");
  assert.deepEqual(bard.expertiseChoices.map((choice) => [choice.level, choice.count]), [[3, 2], [10, 2]]);
  assert.deepEqual(rogue.expertiseChoices.map((choice) => [choice.level, choice.count]), [[1, 2], [6, 2]]);
});

test("subclasses registram proficiências de armadura, armas, ferramentas e idiomas", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const find = (id) => catalog.entries.find((entry) => entry.id === id);
  assert.deepEqual(find("valor").bonusProficiencies, { armor: ["Armaduras médias"], shields: true, weapons: ["Armas marciais"] });
  assert.deepEqual(find("life").bonusProficiencies.armor, ["Armaduras pesadas"]);
  assert.deepEqual(find("tempest").bonusProficiencies.weapons, ["Armas marciais"]);
  assert.ok(find("assassin").bonusProficiencies.tools.includes("Kit de envenenador"));
  assert.equal(find("battle-master").toolChoices[0].count, 1);
  assert.equal(find("battle-smith").bonusProficiencies.weapons[0], "Armas marciais");
});

test("Artífice recebe Especialização em Ferramentas no 6º nível", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const feature = features.entries.find((entry) => entry.id === "artificer-level-6");
  assert.match(feature.name, /Especialização em Ferramentas/);
  assert.match(feature.description, /bônus de proficiência é dobrado/);
});


test("recursos de classe e subclasse documentam quantidade, gatilho e recuperação", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  for (const entry of classes.entries) {
    assert.ok(Array.isArray(entry.resourcePools), entry.id);
    for (const resource of entry.resourcePools) {
      assert.ok(resource.name, entry.id);
      assert.ok(resource.maximum !== undefined, resource.id);
      assert.ok(resource.recovery, resource.id);
    }
  }
  for (const entry of subclasses.entries) {
    assert.ok(Array.isArray(entry.resourcePools), entry.id);
    for (const resource of entry.resourcePools) {
      assert.ok(resource.name, entry.id);
      assert.ok(resource.maximum !== undefined, resource.id);
      assert.ok(resource.recovery, resource.id);
    }
  }
  const cleric = classes.entries.find((entry) => entry.id === "cleric");
  const channel = cleric.resourcePools.find((resource) => resource.id === "channel-divinity");
  assert.equal(channel.recovery, "short-or-long-rest");
  assert.equal(channel.maximum.byLevel.find((entry) => entry.from === 18).value, 3);
  const bard = classes.entries.find((entry) => entry.id === "bard");
  const inspiration = bard.resourcePools.find((resource) => resource.id === "bardic-inspiration");
  assert.equal(inspiration.recovery, "long-rest");
  assert.equal(inspiration.recoveryChangesAt.recovery, "short-or-long-rest");
});

test("todas as magias têm dados de duração, concentração, ritual e componentes", async () => {
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  assert.equal(spells.entries.length, 325);
  for (const spell of spells.entries) {
    assert.ok(spell.duration, spell.id);
    assert.ok(spell.castingTime, spell.id);
    assert.ok(spell.range, spell.id);
    assert.ok(Array.isArray(spell.components), spell.id);
    assert.equal(typeof spell.ritual, "boolean", spell.id);
    assert.equal(typeof spell.concentration, "boolean", spell.id);
    if (spell.ritual) {
      assert.ok(spell.ritualCastingTime, spell.id);
      assert.equal(spell.ritualConsumesSlot, false, spell.id);
      assert.ok(Array.isArray(spell.ritualAccessClasses), spell.id);
    }
    if (spell.concentration) assert.ok(spell.concentrationDuration, spell.id);
  }
  const alarm = spells.entries.find((spell) => spell.id === "alarm");
  assert.equal(alarm.ritual, true);
  assert.ok(alarm.ritualAccessClasses.includes("wizard"));
  assert.ok(!alarm.ritualAccessClasses.includes("ranger"));
  const fireball = spells.entries.find((spell) => spell.id === "fireball");
  assert.equal(fireball.concentration, false);
});

test("características raciais e sub-raciais referenciadas existem e têm uso/recarregamento quando limitado", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const subraces = JSON.parse(await readFile(new URL("../data/subraces.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const ids = new Set(features.entries.map((feature) => feature.id));
  for (const race of races.entries) assert.ok((race.featureIds || []).every((id) => ids.has(id)), race.id);
  for (const subrace of subraces.entries) assert.ok((subrace.featureIds || []).every((id) => ids.has(id)), subrace.id);
  const breath = features.entries.find((feature) => feature.id === "dragonborn-breath-weapon");
  const endurance = features.entries.find((feature) => feature.id === "half-orc-relentless-endurance");
  assert.equal(breath.resource.recovery, "short-or-long-rest");
  assert.equal(endurance.resource.recovery, "long-rest");
  assert.ok(subraces.entries.every((subrace) => subrace.id === "tiefling-asmodeus" || (subrace.featureIds || []).length > 0));
});

test("Eladrin mostra Passo Feérico, atributo da CD e estação desde a criação", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const eladrin = races.entries.find((race) => race.id === "eladrin-mpmm");
  const feyStep = features.entries.find((feature) => feature.id === "eladrin-fey-step");
  assert.ok(eladrin.featureIds.includes("eladrin-fey-step"));
  assert.ok(feyStep.resource);
  assert.equal(feyStep.resource.id, "fey-step");
  assert.equal(feyStep.choices.find((choice) => choice.id === "eladrinFeyStepAbility").availableFromLevel, 1);
  assert.equal(feyStep.choices.find((choice) => choice.id === "eladrinSeason").availableFromLevel, 1);
  assert.deepEqual(
    feyStep.choices.find((choice) => choice.id === "eladrinSeason").options.map((option) => option.id),
    ["autumn", "winter", "spring", "summer"]
  );
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const start = app.indexOf("  function renderRacialFeatures() {");
  const end = app.indexOf("\n  function renderClassFeatureChoices", start);
  const render = app.slice(start, end);
  assert.ok(render.includes("const resourceCharacter = { level, abilityScores: getFinalAbilityScores() };"));
  assert.ok(render.includes("getResourceMaximum(resource, level, resourceCharacter)"));
  assert.ok(app.includes("incompleteRaceFeature.choice.label"));
});

test("interface inclui painel de recursos, traços raciais e opção de ritual com consumo zero", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="game-resource-list"/);
  assert.match(html, /id="game-racial-feature-list"/);
  assert.match(html, /id="game-spell-ritual"/);
  assert.match(app, /function renderResourcePoolSummary/);
  assert.match(app, /function renderGameRacialFeatures/);
  assert.match(app, /ritual — não gasta espaço/i);
});


test("limites do grimório respeitam magias conhecidas, preparadas e livro de magias", async () => {
  const rules = JSON.parse(await readFile(new URL("../data/spellcasting-rules.json", import.meta.url), "utf8"));
  const findRule = (id) => rules.entries.find((entry) => entry.id === id);
  const cleric = getSpellSelectionLimits(findRule("cleric"), {
    level: 5, abilityScores: { wisdom: 16 }
  });
  assert.equal(cleric.mode, "prepared");
  assert.equal(cleric.cantrips, 4);
  assert.equal(cleric.prepared, 8);

  const paladin = getSpellSelectionLimits(findRule("paladin"), {
    level: 5, abilityScores: { charisma: 16 }
  });
  assert.equal(paladin.prepared, 5);

  const bard = getSpellSelectionLimits(findRule("bard"), { level: 10, abilityScores: { charisma: 16 } });
  assert.equal(bard.mode, "known");
  assert.equal(bard.cantrips, 4);
  assert.equal(bard.spells, 14);

  const ranger = getSpellSelectionLimits(findRule("ranger"), { level: 5, abilityScores: { wisdom: 14 } });
  assert.equal(ranger.cantrips, 0);
  assert.equal(ranger.spells, 4);

  const wizard = getSpellSelectionLimits(findRule("wizard"), {
    level: 7, abilityScores: { intelligence: 16 }
  });
  assert.equal(wizard.mode, "spellbook");
  assert.equal(wizard.cantrips, 4);
  assert.equal(wizard.spellbook, 18);
  assert.equal(wizard.prepared, 10);

  const eldritchKnight = getSpellSelectionLimits(findRule("eldritch-knight"), {
    level: 7, abilityScores: { intelligence: 14 }
  });
  assert.equal(eldritchKnight.spells, 5);
  assert.equal(eldritchKnight.cantrips, 2);
  const trickster = getSpellSelectionLimits(findRule("arcane-trickster"), {
    level: 10, abilityScores: { intelligence: 16 }
  });
  assert.equal(trickster.spells, 7);
  assert.equal(trickster.cantrips, 4);
});

test("grimório persiste seleções e inclui magias sempre preparadas do Domínio do Conhecimento", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const knowledge = subclasses.entries.find((entry) => entry.id === "knowledge");
  assert.deepEqual(knowledge.alwaysPreparedSpells, [
    { level: 1, spellIds: ["command", "identify"] },
    { level: 3, spellIds: ["augury", "suggestion"] },
    { level: 5, spellIds: ["nondetection", "speak-with-dead"] },
    { level: 7, spellIds: ["arcane-eye", "confusion"] },
    { level: 9, spellIds: ["legend-lore", "scrying"] }
  ]);
  assert.deepEqual(knowledge.resourcePools, []);
  const character = {
    classId: "cleric", subclassId: "knowledge", level: 5,
    spellSlots: { max: { 1: 4, 2: 3, 3: 2 } },
    spellSelection: { cantripIds: ["guidance"], preparedSpellIds: ["bless"] }
  };
  const available = getSpellsForCharacter(spells.entries, character, knowledge);
  for (const id of ["command", "identify", "augury", "suggestion", "nondetection", "speak-with-dead"]) {
    assert.ok(available.some((spell) => spell.id === id), id);
  }
  const selection = getCharacterSpellSelection(character);
  assert.deepEqual(selection.cantripIds, ["guidance"]);
  assert.deepEqual(selection.preparedSpellIds, ["bless"]);
  assert.deepEqual(selection.knownSpellIds, []);

  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  assert.match(features.entries.find((entry) => entry.id === "knowledge-level-2").description, /10 minutos/);
  assert.match(features.entries.find((entry) => entry.id === "knowledge-level-6").description, /18 metros/);
  assert.match(features.entries.find((entry) => entry.id === "knowledge-level-6").description, /Sugestão/);
  assert.match(features.entries.find((entry) => entry.id === "knowledge-level-17").description, /15 metros de lado/);
});

test("modo de jogo tem abas fixas e grimório único com seleção feita no editor", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /data-game-tab="home"/);
  assert.match(html, /data-game-tab="spells"/);
  assert.match(html, /data-game-tab="abilities"/);
  assert.match(html, /data-game-tab="combat"/);
  assert.match(html, /id="game-quick-dice"/);
  assert.match(html, /id="editor-spell-selection-list"/);
  assert.match(html, /id="game-spellbook-list"/);
  assert.doesNotMatch(html, /Gerenciar magias|Adicionar ou preparar magias|game-spell-library-list/);
  assert.ok(app.includes("function renderSpellManagement(character)"));
  assert.ok(app.includes("spellSelection,"));
  assert.ok(app.includes("function setGameTab(tab)"));
});

test("proficiências de armadura filtram opções por classe e respeitam a restrição metálica do Druida", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  const rogue = classes.entries.find((entry) => entry.id === "rogue");
  const druid = classes.entries.find((entry) => entry.id === "druid");
  const chainMail = equipment.entries.find((entry) => entry.id === "chain-mail");
  const leather = equipment.entries.find((entry) => entry.id === "leather-armor");
  const shield = equipment.entries.find((entry) => entry.id === "shield");
  const woodShield = equipment.entries.find((entry) => entry.id === "wooden-shield");
  assert.equal(isArmorProficient(fighter, chainMail), true);
  assert.equal(isArmorProficient(rogue, chainMail), false);
  assert.equal(isArmorProficient(rogue, leather), true);
  assert.equal(isArmorAllowedForClass(druid, chainMail), false);
  assert.equal(isArmorAllowedForClass(druid, woodShield), true);
  assert.equal(isArmorAllowedForClass(druid, shield), false);
  assert.ok(getPermittedArmor(rogue, equipment.entries).every((entry) =>
    entry.category === "armor" ? entry.armorCategory === "light" : false
  ));
});

test("calcula CA de armadura, escudo e Defesa sem Armadura", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  const barbarian = classes.entries.find((entry) => entry.id === "barbarian");
  const monk = classes.entries.find((entry) => entry.id === "monk");
  const character = {
    classId: "fighter",
    abilityScores: { strength: 16, dexterity: 14, constitution: 14, wisdom: 12 },
    inventory: [
      { instanceId: "armor", itemId: "chain-mail", equipped: true },
      { instanceId: "shield", itemId: "wooden-shield", equipped: true }
    ]
  };
  const fighterAC = calculateArmorClass(character, equipment.entries, fighter);
  assert.equal(fighterAC.value, 18);
  assert.equal(fighterAC.armorProficient, true);
  assert.equal(fighterAC.shieldProficient, true);
  const barbarianAC = calculateArmorClass({ ...character, classId: "barbarian", inventory: [{ instanceId: "shield", itemId: "wooden-shield", equipped: true }] }, equipment.entries, barbarian);
  assert.equal(barbarianAC.value, 16);
  const monkAC = calculateArmorClass({ ...character, classId: "monk", inventory: [] }, equipment.entries, monk);
  assert.equal(monkAC.value, 13);
  const monkShieldAC = calculateArmorClass({ ...character, classId: "monk", inventory: [{ instanceId: "shield", itemId: "wooden-shield", equipped: true }] }, equipment.entries, monk);
  assert.equal(monkShieldAC.value, 14);
});

test("capacidade de carga usa Força × 15 e Bolsa de Armazenamento não soma o peso do conteúdo", async () => {
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const bag = equipment.entries.find((entry) => entry.id === "bag-of-holding");
  const character = {
    abilityScores: { strength: 16 },
    inventory: [
      { instanceId: "bag-1", itemId: "bag-of-holding", quantity: 1, weight: 15, containerWeightMode: "fixed", containerCapacityLb: 500, containerCapacityCuFt: 64 },
      { instanceId: "ration-1", itemId: "rations-10", quantity: 1, weight: 20, containerId: "bag-1" },
      { instanceId: "sword-1", itemId: "longsword", quantity: 1, weight: 3, containerId: null }
    ]
  };
  assert.equal(getCarryingCapacity(character), 240);
  assert.equal(calculateCarriedWeight(character, equipment.entries), 18);
  const usage = getBagOfHoldingUsage(character.inventory[0], character.inventory, equipment.entries);
  assert.equal(usage.weight, 20);
  assert.equal(usage.maxWeight, 500);
  assert.equal(usage.weightOnCharacter, 15);
  const full = { ...character, inventory: [...character.inventory, { instanceId: "heavy", itemId: "plate-armor", quantity: 8, weight: 65, containerId: "bag-1" }] };
  assert.throws(() => addEquipmentToInventory(full, equipment.entries.find((entry) => entry.id === "plate-armor"), 1, "bag-1"), /não comporta esse peso/);
});

test("sobrecarga opcional indica limiares de 5 e 10 vezes a Força", () => {
  const character = { abilityScores: { strength: 10 } };
  assert.equal(getEncumbrance(character, 51, false).status, "normal");
  assert.equal(getEncumbrance(character, 51, true).status, "encumbered");
  assert.equal(getEncumbrance(character, 101, true).status, "heavily-encumbered");
  assert.equal(getEncumbrance(character, 151, true).status, "over-capacity");
});

test("equipar item substitui apenas outro item do mesmo espaço", async () => {
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const character = { inventory: [
    { instanceId: "armor-1", itemId: "leather-armor", equipped: true },
    { instanceId: "armor-2", itemId: "studded-leather-armor", equipped: false },
    { instanceId: "shield-1", itemId: "wooden-shield", equipped: true }
  ] };
  const updated = equipInventoryItem(character, "armor-2", equipment.entries);
  assert.equal(updated.inventory.find((entry) => entry.instanceId === "armor-1").equipped, false);
  assert.equal(updated.inventory.find((entry) => entry.instanceId === "armor-2").equipped, true);
  assert.equal(updated.inventory.find((entry) => entry.instanceId === "shield-1").equipped, true);
});

test("classes e antecedentes recebem tabelas de ouro e pacotes iniciais cadastrados", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const backgrounds = JSON.parse(await readFile(new URL("../data/backgrounds.json", import.meta.url), "utf8"));
  const items = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  assert.equal(classes.entries.find((entry) => entry.id === "fighter").startingWealth, "5d4×10");
  assert.equal(classes.entries.find((entry) => entry.id === "monk").startingWealth, "5d4");
  for (const background of backgrounds.entries) {
    assert.ok(Number.isFinite(background.startingGold));
    for (const id of background.startingEquipment) assert.ok(items.entries.some((item) => item.id === id), id);
  }
  assert.ok(backgrounds.entries.find((entry) => entry.id === "entertainer").startingEquipment.includes("bagpipes"));
  assert.ok(backgrounds.entries.find((entry) => entry.id === "soldier").startingEquipment.includes("gaming-set-chess"));
});

test("itens mágicos de proteção só concedem bônus de CA quando equipados e sintonizados", async () => {
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  const inventory = [
    { instanceId: "armor", itemId: "chain-mail", equipped: true },
    { instanceId: "shield", itemId: "wooden-shield", equipped: true },
    { instanceId: "cloak", itemId: "cloak-of-protection", equipped: true, attuned: false },
    { instanceId: "ring", itemId: "ring-of-protection", equipped: true, attuned: true }
  ];
  const character = {
    classId: "fighter",
    abilityScores: { strength: 16, dexterity: 14 },
    inventory
  };
  const oneAttuned = calculateArmorClass(character, equipment.entries, fighter);
  assert.equal(oneAttuned.value, 19);
  const bothAttuned = calculateArmorClass({
    ...character,
    inventory: inventory.map((entry) => entry.instanceId === "cloak" ? { ...entry, attuned: true } : entry)
  }, equipment.entries, fighter);
  assert.equal(bothAttuned.value, 20);
});

test("mochilas aninhadas dentro da Bolsa de Armazenamento contam para a bolsa, mas não para o peso carregado", async () => {
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const character = {
    abilityScores: { strength: 10 },
    inventory: [
      { instanceId: "bag", itemId: "bag-of-holding", weight: 15, containerWeightMode: "fixed", containerCapacityLb: 500, containerCapacityCuFt: 64 },
      { instanceId: "backpack", itemId: "backpack", weight: 5, containerCapacityLb: 30, containerCapacityCuFt: 1, containerId: "bag" },
      { instanceId: "rations", itemId: "rations-10", weight: 20, containerId: "backpack" },
      { instanceId: "sword", itemId: "longsword", weight: 3 }
    ]
  };
  assert.equal(calculateCarriedWeight(character, equipment.entries), 18);
  const usage = getBagOfHoldingUsage(character.inventory[0], character.inventory, equipment.entries);
  assert.equal(usage.weight, 25);
  assert.equal(usage.itemCount, 2);
});

test("a Bolsa de Armazenamento respeita o limite de volume quando os itens informam seu volume", () => {
  const bag = {
    instanceId: "bag", itemId: "bag-of-holding", name: "Bolsa de Armazenamento",
    containerCapacityLb: 500, containerCapacityCuFt: 64, containerWeightMode: "fixed"
  };
  const character = {
    inventory: [
      bag,
      { instanceId: "large-volume", itemId: "custom-box", name: "Caixa grande", weight: 1, volumeFt3: 63, containerId: "bag" }
    ]
  };
  assert.throws(() => addEquipmentToInventory(character, {
    id: "large-volume-item", name: "Objeto volumoso", category: "adventuring", weight: 1, volumeFt3: 2
  }, 1, "bag"), /volume/);
});

test("itens de tamanho grande aumentam a capacidade de carga; armaduras pesadas ignoram modificador negativo de Destreza", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  assert.equal(getCarryingCapacity({ size: "Grande", abilityScores: { strength: 10 } }), 300);
  const heavy = calculateArmorClass({
    abilityScores: { dexterity: 8 },
    inventory: [{ instanceId: "plate", itemId: "plate-armor", equipped: true }]
  }, equipment.entries, fighter);
  assert.equal(heavy.value, 18);
});

test("catálogo de equipamento inicial cobre todas as classes e referencia apenas itens existentes", async () => {
  const classEquipment = JSON.parse(await readFile(new URL("../data/class-equipment.json", import.meta.url), "utf8"));
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  assert.equal(classEquipment.entries.length, classes.entries.length);
  for (const characterClass of classes.entries) {
    const entry = classEquipment.entries.find((value) => value.classId === characterClass.id);
    assert.ok(entry, characterClass.id);
    assert.ok(entry.groups.length > 0, characterClass.id);
    for (const group of entry.groups) {
      assert.ok(group.options.length > 0, group.id);
      for (const option of group.options) {
        for (const item of [...(option.items || []), ...(option.extraItems || [])]) {
          const id = typeof item === "string" ? item : item.itemId;
          assert.ok(equipment.entries.some((value) => value.id === id), id);
        }
        for (const choice of option.choices || []) {
          assert.ok(choice.itemIds.length > 0, option.id);
          for (const id of choice.itemIds) assert.ok(equipment.entries.some((value) => value.id === id), id);
        }
      }
    }
  }
  assert.match(classEquipment.entries.find((entry) => entry.classId === "artificer").source, /Tasha/);
});

test("proficiências de armas filtram escolhas de equipamento inicial", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const getClass = (id) => classes.entries.find((entry) => entry.id === id);
  const getItem = (id) => equipment.entries.find((entry) => entry.id === id);
  assert.equal(isWeaponProficient(getClass("fighter"), getItem("greatsword")), true);
  assert.equal(isWeaponProficient(getClass("bard"), getItem("rapier")), true);
  assert.equal(isWeaponProficient(getClass("bard"), getItem("greataxe")), false);
  assert.equal(isWeaponProficient(getClass("wizard"), getItem("light-crossbow")), true);
  assert.equal(isWeaponProficient(getClass("wizard"), getItem("greatsword")), false);
  assert.equal(isWeaponProficient(getClass("monk"), getItem("shortsword")), true);
  assert.equal(isWeaponProficient(getClass("rogue"), getItem("hand-crossbow")), true);
});

test("edição de equipamentos usa a vitrine de compras e não concede pacotes automaticamente", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const editorPanel = html.slice(html.indexOf('data-editor-step-panel="equipment"'), html.indexOf('data-editor-step-panel="review"'));
  assert.match(editorPanel, /id="equipment-shop-categories"/);
  assert.match(editorPanel, /id="character-starting-gold"/);
  assert.match(editorPanel, /value="gold" selected/);
  assert.doesNotMatch(editorPanel, /value="standard"/);
  assert.match(app, /const inventory = \[\.\.\.equipmentDraft\]/);
  assert.match(app, /function purchaseEditorShopItem/);
  assert.match(app, /function syncClassStartingEquipmentDraft\(\) \{\s*\/\/ O fluxo de aquisição agora é exclusivamente a vitrine de compras do editor/);
  assert.match(app, /function syncBackgroundEquipmentDraft\(\) \{\s*\/\/ Equipamento de antecedente também é adquirido pela vitrine/);
  assert.match(app, /backgroundEquipmentGenerated: false/);
  assert.match(app, /classEquipmentGenerated: false/);
});

test("pacotes iniciais por classe incluem opções e itens válidos para todas as classes", async () => {
  const classEquipment = JSON.parse(await readFile(new URL("../data/class-equipment.json", import.meta.url), "utf8"));
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  assert.equal(classEquipment.entries.length, classes.entries.length);
  for (const characterClass of classes.entries) {
    const entry = classEquipment.entries.find((value) => value.classId === characterClass.id);
    assert.ok(entry, characterClass.id);
    assert.ok(entry.groups.length > 0, characterClass.id);
    for (const group of entry.groups) {
      assert.ok(group.options.length > 0, group.id);
      for (const option of group.options) {
        for (const item of [...(option.items || []), ...(option.extraItems || [])]) {
          const id = typeof item === "string" ? item : item.itemId;
          assert.ok(equipment.entries.some((value) => value.id === id), id);
        }
        for (const choice of option.choices || []) {
          assert.ok(choice.itemIds.length > 0, option.id);
          for (const id of choice.itemIds) assert.ok(equipment.entries.some((value) => value.id === id), id);
        }
      }
    }
  }
  assert.match(classEquipment.entries.find((entry) => entry.classId === "artificer").source, /Tasha/);
  const warlock = classEquipment.entries.find((entry) => entry.classId === "warlock");
  const startingWeapon = warlock.groups.find((group) => group.id === "warlock-fixed").options[0];
  assert.equal(startingWeapon.choices.length, 1);
});

test("proficiências de armas filtram escolhas do equipamento inicial", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const equipment = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const getClass = (id) => classes.entries.find((entry) => entry.id === id);
  const getItem = (id) => equipment.entries.find((entry) => entry.id === id);
  assert.equal(isWeaponProficient(getClass("fighter"), getItem("greatsword")), true);
  assert.equal(isWeaponProficient(getClass("bard"), getItem("rapier")), true);
  assert.equal(isWeaponProficient(getClass("bard"), getItem("greataxe")), false);
  assert.equal(isWeaponProficient(getClass("wizard"), getItem("light-crossbow")), true);
  assert.equal(isWeaponProficient(getClass("wizard"), getItem("greatsword")), false);
  assert.equal(isWeaponProficient(getClass("monk"), getItem("shortsword")), true);
  assert.equal(isWeaponProficient(getClass("rogue"), getItem("hand-crossbow")), true);
  const warDomainProfile = {
    ...getClass("cleric"),
    weaponProficiencies: [...getClass("cleric").weaponProficiencies, "Armas marciais"]
  };
  assert.equal(isWeaponProficient(warDomainProfile, getItem("warhammer")), true);
});

test("edição preserva o inventário existente e mantém apenas o modo de compra por PO", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="equipment-start-mode"/);
  assert.match(html, /value="gold" selected/);
  assert.ok(html.includes("PO ganhos ou concedidos pelo Mestre"));
  assert.doesNotMatch(html, /value="standard"/);
  assert.match(app, /equipmentStartMode\.value = "gold"/);
  assert.match(app, /const inventory = \[\.\.\.equipmentDraft\]/);
  assert.match(app, /equipmentDraft = JSON\.parse\(JSON\.stringify\(character\.inventory \|\| \[\]\)\)/);
});

test("características de nível alto não usam descrições genéricas sem efeito", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const generic = features.entries.filter((entry) => /recebe a característica de|será detalhada|serão detalhadas/i.test(entry.description || ""));
  assert.equal(generic.length, 0);
  const divination = features.entries.find((entry) => entry.id === "divination-level-14");
  assert.equal(divination.name, "Presságio Maior");
  assert.match(divination.description, /três d20/);
});

test("escolhas próprias de subclasses são exibidas como opções estruturadas", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const totem = features.entries.find((entry) => entry.id === "totem-warrior-level-14");
  const hunter = features.entries.find((entry) => entry.id === "hunter-level-11");
  const hunterDefense = features.entries.find((entry) => entry.id === "hunter-level-15");
  assert.deepEqual(totem.choices[0].options.map((option) => option.id), ["bear", "eagle", "wolf"]);
  assert.deepEqual(hunter.choices[0].options.map((option) => option.id), ["volley", "whirlwind"]);
  assert.deepEqual(hunterDefense.choices[0].options.map((option) => option.id), ["evasion", "standAgainstTide", "uncannyDodge"]);
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /for \(const feature of subclassFeatures\)/);
  assert.match(app, /incompleteSubclassFeatureChoice/);
  assert.match(app, /subclassFeatureChoices: \{ \.\.\.subclassFeatureChoices \}/);
});

test("descrições de magia mostram concentração, ritual, duração e componentes materiais", async () => {
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const concentrationSpell = spells.entries.find((spell) => spell.concentration);
  const ritualSpell = spells.entries.find((spell) => spell.ritual);
  const materialSpell = spells.entries.find((spell) => spell.materialRequired);
  assert.ok(concentrationSpell.concentrationDuration);
  assert.ok(ritualSpell.ritualCastingTime);
  assert.ok(materialSpell.materialComponent);
  assert.equal(typeof materialSpell.materialConsumed, "boolean");
  assert.equal(spells.entries.find((spell) => spell.id === "simulacrum").castingTime, "12 horas");
});


test("Sentido Bestial está ligado ao ritual especial do Guerreiro Totêmico", async () => {
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const beastSense = spells.entries.find((spell) => spell.id === "beast-sense");
  const totem = subclasses.entries.find((entry) => entry.id === "totem-warrior");
  assert.equal(beastSense.ritual, true);
  assert.equal(beastSense.concentration, true);
  assert.ok(beastSense.ritualAccessSubclasses.includes("totem-warrior"));
  assert.ok(totem.ritualCasting.spells.includes("beast-sense"));
  assert.equal(beastSense.ritualConsumesSlot, false);
  assert.equal(beastSense.concentrationDuration, "Até 1 hora");
});


test("53 raças com traços e 24 sub-raças têm características vinculadas", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const subraces = JSON.parse(await readFile(new URL("../data/subraces.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const ids = new Set(features.entries.map((entry) => entry.id));
  assert.equal(races.entries.length, 54);
  assert.equal(races.entries.filter((entry) => (entry.featureIds || []).length).length, 53);
  assert.deepEqual(races.entries.filter((entry) => !(entry.featureIds || []).length).map((entry) => entry.id), ["human"]);
  assert.equal(subraces.entries.length, 24);
  assert.ok(subraces.entries.every((entry) => entry.id === "tiefling-asmodeus" || entry.featureIds?.length > 0));
  assert.ok([...races.entries, ...subraces.entries].every((entry) => (entry.featureIds || []).every((id) => ids.has(id))));
});

test("recursos raciais mostram usos e recuperação estruturados", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const resources = features.entries.flatMap((entry) => [...(entry.resource ? [entry.resource] : []), ...(entry.resources || [])]);
  assert.ok(resources.length >= 50);
  assert.ok(resources.every((resource) => resource.name && resource.maximum !== undefined && resource.recovery));
  const breath = resources.find((resource) => resource.id === "breath-weapon");
  assert.equal(breath.recovery, "short-or-long-rest");
  const feyStep = resources.find((resource) => resource.id === "fey-step");
  assert.equal(feyStep.maximum, "Bônus de proficiência");
  assert.equal(feyStep.recovery, "long-rest");
});

test("recursos de classe e subclasse têm quantidade máxima e recuperação", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const resources = [...classes.entries, ...subclasses.entries].flatMap((entry) => entry.resourcePools || []);
  assert.ok(resources.length >= 57);
  assert.ok(resources.every((resource) => resource.name && resource.maximum !== undefined && resource.recovery));
  const bardic = classes.entries.find((entry) => entry.id === "bard").resourcePools.find((entry) => entry.id === "bardic-inspiration");
  assert.equal(bardic.recoveryChangesAt.level, 5);
  const pactMagic = classes.entries.find((entry) => entry.id === "warlock").resourcePools.find((entry) => entry.id === "pact-magic-slots");
  assert.equal(pactMagic.recovery, "short-or-long-rest");
});


test("rolagens de d20 aplicam vantagem e desvantagem e comparam com a CD", () => {
  for (const mode of ["normal", "advantage", "disadvantage"]) {
    const result = rollD20Test({ modifier: 3, mode, dc: 15 });
    assert.ok(result.rolls.length === (mode === "normal" ? 1 : 2));
    assert.ok(result.natural >= 1 && result.natural <= 20);
    assert.equal(result.total, result.natural + 3);
    assert.equal(result.success, result.total >= 15);
  }
});

test("ataque natural 1 erra, 20 é crítico e dano crítico dobra apenas os dados", () => {
  const normal = parseDamageFormula("1d8 + MOD + 2", { modifier: 4 });
  const critical = parseDamageFormula("1d8 + MOD + 2", { modifier: 4, critical: true });
  assert.equal(normal.terms[0].count, 1);
  assert.equal(critical.terms[0].count, 2);
  assert.equal(critical.flatModifier, 6);
  const damage = rollDamageFormula("1d8 + MOD + 2", { modifier: 4, critical: true });
  assert.equal(damage.critical, true);
  assert.equal(damage.rolls[0].rolls.length, 2);
  assert.equal(damage.modifier, 6);
  const attack = rollAttack({ attackBonus: 5, targetAC: 12, mode: "normal" });
  assert.ok(attack.rolls.length === 1);
  assert.ok(attack.total >= 6 && attack.total <= 25);
  assert.equal(attack.hit, attack.natural === 1 ? false : attack.critical ? true : attack.total >= 12);
});

test("fórmula de dano aceita dano desarmado fixo, dados e modificador", () => {
  const flat = rollDamageFormula("1 + MOD", { modifier: 3 });
  assert.equal(flat.total, 4);
  const mixed = rollDamageFormula("1d8 + 1d6 + MOD", { modifier: 2 });
  assert.equal(mixed.rolls.length, 2);
  assert.equal(mixed.total, mixed.diceTotal + 2);
  assert.throws(() => parseDamageFormula("1d99 + MOD"), RangeError);
});

test("monta contadores de recursos com máximo por proficiência, atributo e nível", () => {
  const character = {
    level: 5, proficiencyBonus: 3,
    abilityScores: { charisma: 16, wisdom: 14, intelligence: 18 }
  };
  assert.equal(resolveResourceMaximum({ maximum: "Bônus de proficiência" }, character), 3);
  assert.equal(resolveResourceMaximum({ maximumByAbility: "charisma", minimum: 1 }, character), 3);
  assert.equal(resolveResourceMaximum({ maximumByCharacterLevel: true }, character), 5);
  const state = buildResourceState(character, [
    { key: "rage", resource: { id: "rage", name: "Fúria", maximum: 3, recovery: "long-rest" } },
    { key: "bard", resource: { id: "inspiration", name: "Inspiração", maximumByAbility: "charisma", minimum: 1, recovery: "short-or-long-rest" } }
  ]);
  assert.equal(state.rage.remaining, 3);
  assert.equal(state.bard.maximum, 3);
  assert.equal(spendResource({ ...character, resourceState: state }, "bard", 2).resourceState.bard.remaining, 1);
});

test("descanso curto recupera recursos curtos e espaços do Bruxo, mas preserva os de descanso longo", () => {
  const character = {
    currentHp: 12, maxHp: 20, level: 5,
    hitDice: { total: 5, spent: 2, die: 10 },
    spellSlots: { max: { 3: 2 }, spent: { 3: 2 }, recovery: "short" },
    recoveryActionsUsed: ["arcane-recovery"],
    resourceState: {
      ki: { key: "ki", maximum: 5, spent: 3, remaining: 2, recovery: "short-or-long-rest" },
      portent: { key: "portent", maximum: 2, spent: 1, remaining: 1, recovery: "long-rest" },
      sorcerous: { key: "sorcerous", maximum: 1, spent: 1, remaining: 0, recovery: "short-rest-once-per-long-rest" }
    }
  };
  const rested = completeShortRest(character);
  assert.equal(rested.spellSlots.spent[3], 0);
  assert.equal(rested.resourceState.ki.remaining, 5);
  assert.equal(rested.resourceState.portent.remaining, 1);
  assert.equal(rested.resourceState.sorcerous.remaining, 0);
  assert.deepEqual(rested.recoveryActionsUsed, ["arcane-recovery"]);
  assert.ok(rested.lastShortRestAt);
  assert.equal(rested.hitDice.spent, 2);
  assert.equal(rested.currentHp, 12);
});

test("descanso longo recupera PV, metade dos dados de vida, espaços e recursos", () => {
  const character = {
    currentHp: 3, maxHp: 20, temporaryHp: 4, level: 6,
    lastShortRestAt: "2026-01-02T10:00:00.000Z",
    recoveryActionsUsed: ["arcane-recovery", "natural-recovery"],
    hitDice: { total: 6, spent: 4, die: 10 },
    spellSlots: { max: { 1: 4, 2: 3 }, spent: { 1: 2, 2: 3 }, recovery: "long" },
    resourceState: {
      ki: { key: "ki", maximum: 6, spent: 4, remaining: 2, recovery: "short-or-long-rest" },
      rage: { key: "rage", maximum: 4, spent: 2, remaining: 2, recovery: "long-rest" },
      sorcerous: { key: "sorcerous", maximum: 1, spent: 1, remaining: 0, recovery: "short-rest-once-per-long-rest" }
    }
  };
  const rested = completeLongRest(character, 100000000);
  assert.equal(rested.currentHp, 20);
  assert.equal(rested.temporaryHp, 0);
  assert.equal(rested.hitDice.spent, 1);
  assert.equal(rested.spellSlots.spent[1], 0);
  assert.equal(rested.spellSlots.spent[2], 0);
  assert.equal(rested.resourceState.ki.remaining, 6);
  assert.equal(rested.resourceState.rage.remaining, 4);
  assert.equal(rested.resourceState.sorcerous.remaining, 1);
  assert.deepEqual(rested.recoveryActionsUsed, []);
  assert.equal(rested.lastShortRestAt, null);
  assert.throws(() => completeLongRest({ ...character, lastLongRestAt: new Date(99900000).toISOString() }, 100000000), /24 horas/);
});

test("dano consome PV temporários antes dos PV normais e cura respeita o máximo", () => {
  const damaged = applyDamageToCharacter({ currentHp: 15, maxHp: 20, temporaryHp: 5 }, 7, "fogo");
  assert.equal(damaged.temporaryHp, 0);
  assert.equal(damaged.damageAbsorbedByTemporaryHp, 5);
  assert.equal(damaged.hitPointDamage, 2);
  assert.equal(damaged.currentHp, 13);
  assert.equal(damaged.lastDamageType, "fogo");
  const healed = applyHealingToCharacter(damaged, 30);
  assert.equal(healed.currentHp, 20);
});

test("calcula espaços de magia no nível da classe e do Cavaleiro Arcano", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const wizard = classes.entries.find((entry) => entry.id === "wizard");
  const warlock = classes.entries.find((entry) => entry.id === "warlock");
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  const knight = subclasses.entries.find((entry) => entry.id === "eldritch-knight");
  assert.deepEqual(getSpellSlotsForCharacterLevel(wizard, null, 5), { 1: 4, 2: 3, 3: 2 });
  assert.deepEqual(getSpellSlotsForCharacterLevel(warlock, null, 5), { 3: 2 });
  assert.deepEqual(getSpellSlotsForCharacterLevel(fighter, knight, 7), { 1: 4, 2: 2 });
});


test("Recuperação Arcana e Natural restauram escolhas de espaços após descanso curto, uma vez por descanso longo", () => {
  const character = {
    level: 5,
    lastShortRestAt: "2026-01-02T12:00:00.000Z",
    spellSlots: { max: { 1: 4, 2: 3, 3: 2 }, spent: { 1: 2, 2: 2, 3: 1 } }
  };
  const restored = restoreSpellSlots(character, [
    { level: 1, count: 1 },
    { level: 2, count: 1 }
  ], 3, "arcane-recovery");
  assert.deepEqual(restored.spellSlots.spent, { 1: 1, 2: 1, 3: 1 });
  assert.ok(restored.recoveryActionsUsed.includes("arcane-recovery"));
  assert.throws(() => restoreSpellSlots(restored, [{ level: 1, count: 1 }], 3, "arcane-recovery"), /já foi usada/);
  assert.throws(() => restoreSpellSlots(character, [{ level: 2, count: 2 }], 3, "natural-recovery"), /ultrapassa o limite/);
  assert.throws(() => restoreSpellSlots(character, [{ level: 6, count: 1 }], 3, "natural-recovery"), /não recupera espaços/);
  assert.throws(() => restoreSpellSlots({ ...character, lastShortRestAt: null }, [{ level: 1, count: 1 }], 3, "natural-recovery"), /descanso curto/);
});

test("recursos com limite ainda não estruturado não são tratados como à vontade", () => {
  assert.equal(resolveResourceMaximum({ maximum: "Soma de círculos até metade do nível de mago" }, { level: 5 }), undefined);
  assert.equal(resolveResourceMaximum({ recovery: "none", maximum: "À vontade" }, { level: 5 }), null);
});


test("Restauração Arcana e Natural recuperam espaços escolhidos após descanso curto e uma vez por descanso longo", () => {
  const character = {
    level: 5,
    lastShortRestAt: "2026-01-02T12:00:00.000Z",
    spellSlots: { max: { 1: 4, 2: 3, 3: 2 }, spent: { 1: 2, 2: 2, 3: 1 } }
  };
  const restored = restoreSpellSlots(character, [
    { level: 1, count: 1 },
    { level: 2, count: 1 }
  ], 3, "arcane-recovery");
  assert.deepEqual(restored.spellSlots.spent, { 1: 1, 2: 1, 3: 1 });
  assert.ok(restored.recoveryActionsUsed.includes("arcane-recovery"));
  assert.throws(() => restoreSpellSlots(restored, [{ level: 1, count: 1 }], 3, "arcane-recovery"), /já foi usada/);
  assert.throws(() => restoreSpellSlots(character, [{ level: 2, count: 2 }], 3, "natural-recovery"), /ultrapassa o limite/);
  assert.throws(() => restoreSpellSlots(character, [{ level: 6, count: 1 }], 3, "natural-recovery"), /não recupera espaços/);
  assert.throws(() => restoreSpellSlots({ ...character, lastShortRestAt: null }, [{ level: 1, count: 1 }], 3, "natural-recovery"), /descanso curto/);
});

test("recursos sem máximo numérico estruturado não são tratados como ilimitados", () => {
  assert.equal(resolveResourceMaximum({ maximum: "Soma de círculos até metade do nível de mago" }, { level: 5 }), undefined);
  assert.equal(resolveResourceMaximum({ recovery: "none", maximum: "À vontade" }, { level: 5 }), null);
});

test("Restauração Mística tem um uso por descanso longo no nível 20", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const sorcerer = classes.entries.find((entry) => entry.id === "sorcerer");
  const restoration = sorcerer.resourcePools.find((entry) => entry.id === "sorcerous-restoration");
  assert.equal(restoration.maximum, 1);
  assert.equal(restoration.recovery, "short-rest-once-per-long-rest");
  assert.equal(restoration.availableAt, 20);
});


test("resumo compacto das magias mostra fórmulas e a forma de resolução", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const fireball = catalog.entries.find((spell) => spell.id === "fireball");
  const inflict = catalog.entries.find((spell) => spell.id === "inflict-wounds");
  const healingWord = catalog.entries.find((spell) => spell.id === "healing-word");

  assert.match(getSpellQuickSummary(fireball), /8d6 de dano fogo/);
  assert.match(getSpellQuickSummary(fireball), /resistência de Destreza/);
  assert.match(getSpellQuickSummary(inflict), /3d10 de dano necrótico/);
  assert.ok(getSpellQuickSummary(healingWord).includes("1d4 + mod. de conjuração de cura"));
});


test("editor usa etapas sequenciais e o modo de jogo não duplica a aba de combate", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const steps = [...html.matchAll(/data-editor-step-panel="([^"]+)"/g)].map((match) => match[1]);

  assert.deepEqual(steps, ["identity", "class", "attributes", "skills", "equipment", "review"]);
  assert.match(html, /id="editor-previous-step"/);
  assert.match(html, /id="editor-next-step"/);
  assert.match(html, /id="editor-review-identity"/);
  assert.equal((html.match(/data-game-panel="combat"/g) || []).length, 1);
  assert.match(html, /id="game-dice-disclosure"/);
  assert.match(html, /data-game-panel="abilities"[\s\S]*?id="game-ability-test-list"/);
  assert.match(app, /function setEditorStep\(stepId/);
  assert.match(app, /game\.diceDisclosure\.open = true/);
});


test("todos os elementos consultados pelo aplicativo existem no HTML", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const ids = new Set([...html.matchAll(/\\bid="([^"]+)"/g)].map((match) => match[1]));
  const queriedIds = [...app.matchAll(/document\\.querySelector\\("#([^"]+)"\\)/g)].map((match) => match[1]);
  const missingIds = [...new Set(queriedIds.filter((id) => !ids.has(id)))];
  assert.deepEqual(missingIds, []);
  assert.match(html, /id="subrace-field"/);
  assert.match(html, /id="character-subrace"/);
  assert.match(html, /id="subrace-hint"/);
});

test("as classes são apresentadas em cartões selecionáveis com emoji e descrição", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  assert.match(html, /id="class-choice-list"/);
  assert.match(html, /id="character-class"[^>]*hidden/);
  assert.match(app, /function renderClassChoices\(\)/);
  assert.match(app, /button\.setAttribute\("aria-pressed"/);
  for (const entry of classes.entries) {
    assert.match(app, new RegExp(entry.id + ': \\{ emoji:'));
  }
});


test("os catálogos usam a raiz do projeto, não a URL da página aberta", async () => {
  const source = await readFile(new URL("../assets/js/core/catalogs.js", import.meta.url), "utf8");
  assert.match(source, /new URL\("\.\.\/\.\.\/\.\.\/", import\.meta\.url\)/);
  assert.match(source, /new URL\(path, CATALOG_BASE_URL\)/);
});


test("vender itens credita metade do preço de referência e reduz apenas a quantidade vendida", () => {
  const character = {
    gold: 20,
    currency: { gp: 20, sp: 3 },
    inventory: [{
      instanceId: "potion-stack",
      itemId: "healing-potion",
      name: "Poção de Cura",
      category: "consumable",
      quantity: 2,
      priceGp: 50,
      weight: 0.5
    }]
  };
  const sale = sellInventoryItem(character, "potion-stack", 1, [], 0.5);
  assert.equal(sale.proceeds, 25);
  assert.equal(sale.character.currency.gp, 45);
  assert.equal(sale.character.currency.sp, 3);
  assert.equal(sale.character.inventory[0].quantity, 1);
  assert.throws(() => sellInventoryItem(character, "potion-stack", 3, [], 0.5), /supera/);
  assert.throws(() => sellInventoryItem(character, "potion-stack", 1, [], 1.5), /percentual/);
});

test("itens sem preço e recipientes com conteúdo não podem ser vendidos", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const bag = catalog.entries.find((item) => item.id === "bag-of-holding");
  const character = addEquipmentToInventory({ currency: { gp: 0 }, inventory: [] }, bag);
  const bagId = character.inventory[0].instanceId;
  const withContents = addEquipmentToInventory(character, catalog.entries.find((item) => item.id === "dagger"), 1, bagId);
  assert.throws(() => sellInventoryItem(withContents, bagId, 1, catalog.entries), /Esvazie o recipiente/);
  const artifact = addEquipmentToInventory({ currency: { gp: 0 }, inventory: [] }, catalog.entries.find((item) => item.id === "blackrazor"));
  assert.throws(() => sellInventoryItem(artifact, artifact.inventory[0].instanceId, 1, catalog.entries), /não tem preço/);
});

test("remover uma unidade de consumível preserva o restante da pilha e suas propriedades", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const potion = catalog.entries.find((item) => item.id === "healing-potion");
  const character = addEquipmentToInventory({ inventory: [] }, potion, 3);
  const updated = removeInventoryQuantity(character, character.inventory[0].instanceId, 1);
  assert.equal(updated.inventory[0].quantity, 2);
  assert.deepEqual(updated.inventory[0].healingDice, { count: 2, sides: 4, modifier: 2 });
  const emptied = removeInventoryQuantity(updated, updated.inventory[0].instanceId, 2);
  assert.equal(emptied.inventory.length, 0);
});

test("catálogo registra poções de cura oficiais e valores de referência por raridade", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const prices = Object.fromEntries(catalog.entries.map((item) => [item.id, item.priceGp]));
  assert.equal(prices["healing-potion"], 50);
  assert.equal(prices["greater-healing-potion"], 300.5);
  assert.equal(prices["superior-healing-potion"], 2750.5);
  assert.equal(prices["supreme-healing-potion"], 27500.5);
  assert.equal(prices["bag-of-holding"], 300.5);
  assert.equal(prices["blackrazor"], 0, "artefatos continuam com preço definido pelo Mestre");
});


test("a seleção de magias acontece na edição e respeita o modo da classe", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const rules = JSON.parse(await readFile(new URL("../data/spellcasting-rules.json", import.meta.url), "utf8"));
  assert.match(html, /id="editor-spell-selection-panel"/);
  assert.match(html, /id="editor-spell-selection-list"/);
  assert.match(app, /function renderEditorSpellSelection()/);
  assert.match(app, /spellSelectionDraft.cantripIds/);
  assert.match(app, /spellSelectionDraft.spellbookSpellIds/);
  assert.match(app, /const spellSelection = {/);
  assert.equal(rules.entries.find((rule) => rule.id === "wizard").mode, "spellbook");
  assert.equal(rules.entries.find((rule) => rule.id === "cleric").mode, "prepared");
  assert.equal(rules.entries.find((rule) => rule.id === "bard").mode, "known");
});

test("o grimório de jogo não duplica gerenciamento e mostra magias por círculo", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /Gerenciar magias|Adicionar ou preparar magias|game-spell-library-list/);
  assert.match(html, /id="game-spellbook-list"/);
  assert.match(html, /id="game-spell-casting-controls"/);
  assert.ok(app.includes('heading.textContent = spellLevel === 0 ? "✨ Truques" : "Círculo " + spellLevel'));
  assert.match(app, /schoolEmoji/);
  assert.ok(app.includes("function renderSpellManagement(character)"));
});

test("poderes raciais ativos aparecem junto das habilidades mágicas e podem aplicar Cura pelas Mãos", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const aasimar = features.entries.find((feature) => feature.id === "aasimar-mpmm-traits");
  assert.match(html, /id="game-magic-feature-list"/);
  assert.ok(aasimar.resources.some((resource) => resource.id === "aasimar-healing-hands"));
  assert.ok(aasimar.resources.some((resource) => resource.id === "aasimar-celestial-revelation"));
  assert.match(app, /isActiveMagic/);
  assert.match(app, /resource.id === "aasimar-healing-hands"/);
  assert.match(app, /resource.id === "healing-hands-volo"/);
  assert.match(app, /game.magicFeatureList/);
});


test("catálogo de Bruxo inclui os Patronos oficiais ausentes e suas fontes", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const warlocks = catalog.entries.filter((entry) => entry.classId === "warlock");
  const names = new Set(warlocks.map((entry) => entry.id));
  for (const id of ["archfey","fiend","great-old-one","celestial","hexblade","genie","fathomless","undead","undying"]) {
    assert.ok(names.has(id), "Patrono ausente: " + id);
  }
  assert.equal(warlocks.length, 9);
  assert.ok(warlocks.find((entry) => entry.id === "celestial").source.includes("Xanathar"));
  assert.ok(warlocks.find((entry) => entry.id === "genie").source.includes("Tasha"));
  assert.ok(warlocks.find((entry) => entry.id === "undead").source.includes("Van Richten"));
  assert.ok(warlocks.find((entry) => entry.id === "undying").source.includes("Sword Coast"));
});

test("Gênio exige escolha de linhagem e filtra as magias expandidas pela escolha", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const genie = subclasses.entries.find((entry) => entry.id === "genie");
  const genieFeature = features.entries.find((entry) => entry.id === "genie-level-1");
  assert.deepEqual(Object.keys(genie.spellListsByChoice).sort(), ["dao","djinni","efreeti","marid"]);
  assert.equal(genieFeature.choices[0].required, true);
  const daoCharacter = { classId:"warlock", subclassId:"genie", level:5, subclassFeatureChoices:{"genie-level-1:genie-kind":"dao"}, spellSlots:{max:{1:2,2:2,3:2},spent:{}} };
  const genieSpells = getSpellsForCharacter(spells.entries, daoCharacter, genie);
  assert.ok(genieSpells.some((spell) => spell.id === "spike-growth"));
  assert.ok(!genieSpells.some((spell) => spell.id === "fireball"));
});

test("Luz Curativa do Celestial tem reserva de nível de Bruxo mais um e cura em dados d6", async () => {
  const resources = await readFile(new URL("../assets/js/domain/resources.js", import.meta.url), "utf8");
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const celestial = subclasses.entries.find((entry) => entry.id === "celestial");
  const healing = celestial.resourcePools.find((resource) => resource.id === "healing-light");
  assert.equal(healing.maximumByCharacterLevelPlus, 1);
  assert.match(resources, /maximumByCharacterLevelPlus/);
  assert.match(app, /resource\.id === "healing-light"/);
  assert.match(app, /sides: 6/);
});

test("a ficha de jogo mostra a Dádiva do Pacto e escolhas da subclasse já salvas", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /character\.advancementChoices\?\.\[choice\.unlockedAtLevel\]\?\.featureChoices\?\.\[choice\.id\]/);
  assert.match(app, /character\.subclassFeatureChoices\?\.\[feature\.id \+ ":" \+ choice\.id\]/);
});


test("descanso dos novos patronos do Bruxo respeita os gatilhos de cada característica", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const fathomless = catalog.entries.find((entry) => entry.id === "fathomless");
  const undead = catalog.entries.find((entry) => entry.id === "undead");
  const genie = catalog.entries.find((entry) => entry.id === "genie");
  assert.equal(fathomless.resourcePools.find((resource) => resource.id === "fathomless-plunge").recovery, "long-rest");
  assert.equal(undead.resourcePools.find((resource) => resource.id === "form-of-dread").recovery, "long-rest");
  assert.equal(genie.resourcePools.find((resource) => resource.id === "elemental-gift").recovery, "long-rest");
});


test("Celestial patron grants two bonus cantrips without consuming the Warlock's cantrip choices", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const celestial = subclasses.entries.find((entry) => entry.id === "celestial");
  assert.deepEqual(celestial.bonusCantripIds, ["light","sacred-flame"]);
  const character = { classId:"warlock", subclassId:"celestial", level:1, spellSlots:{max:{1:1},spent:{}} };
  const available = getSpellsForCharacter(spells.entries, character, celestial);
  assert.ok(available.some((spell) => spell.id === "light"));
  assert.ok(available.some((spell) => spell.id === "sacred-flame"));
});


test("Tiefling exige uma linhagem e oferece Asmodeus, oito linhagens de Mordenkainen e três Legados de Multiverso", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const subraces = JSON.parse(await readFile(new URL("../data/subraces.json", import.meta.url), "utf8"));
  const tiefling = races.entries.find((race) => race.id === "tiefling");
  const lineages = subraces.entries.filter((entry) => entry.raceId === "tiefling");
  assert.equal(tiefling.subracePolicy, "required");
  assert.equal(lineages.length, 12);
  for (const id of [
    "tiefling-asmodeus","tiefling-baalzebul","tiefling-dispater","tiefling-fierna",
    "tiefling-glasya","tiefling-levistus","tiefling-mammon","tiefling-mephistopheles",
    "tiefling-zariel","tiefling-abyssal","tiefling-chthonic","tiefling-infernal-mpmm"
  ]) assert.ok(lineages.some((entry) => entry.id === id), "Linhagem ausente: " + id);
});

test("linhagens de Mordenkainen substituem os bônus do Tiefling base sem duplicá-los", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const subraces = JSON.parse(await readFile(new URL("../data/subraces.json", import.meta.url), "utf8"));
  const tiefling = races.entries.find((race) => race.id === "tiefling");
  const baalzebul = subraces.entries.find((entry) => entry.id === "tiefling-baalzebul");
  const tokens = getRacialIncreaseTokens(tiefling, baalzebul);
  const result = resolveRacialAbilityBonuses(tiefling, baalzebul, "fixed", {});
  assert.equal(tokens.length, 2);
  assert.equal(result.valid, true);
  assert.deepEqual(result.bonuses, { strength:0,dexterity:0,constitution:0,intelligence:1,wisdom:0,charisma:2 });
  assert.deepEqual(baalzebul.replacesRaceFeatureIds, ["tiefling-infernal-legacy"]);
});

test("Legados de Monsters of the Multiverse permitem escolher os aumentos +2/+1 e atributo de magia", async () => {
  const races = JSON.parse(await readFile(new URL("../data/races.json", import.meta.url), "utf8"));
  const subraces = JSON.parse(await readFile(new URL("../data/subraces.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const tiefling = races.entries.find((race) => race.id === "tiefling");
  const abyssal = subraces.entries.find((entry) => entry.id === "tiefling-abyssal");
  const tokens = getRacialIncreaseTokens(tiefling, abyssal);
  assert.deepEqual(tokens.map((token) => token.amount), [2,1]);
  const allocations = { [tokens[0].id]:"wisdom", [tokens[1].id]:"dexterity" };
  const result = resolveRacialAbilityBonuses(tiefling, abyssal, "fixed", allocations);
  assert.equal(result.valid, true);
  assert.equal(result.bonuses.wisdom, 2);
  assert.equal(result.bonuses.dexterity, 1);
  assert.deepEqual(abyssal.replacesRaceFeatureIds, ["tiefling-infernal-legacy","tiefling-hellish-resistance"]);
  const legacy = features.entries.find((entry) => entry.id === "tiefling-mpmm-abyssal");
  assert.equal(legacy.spellcastingAbilityChoiceId, "tiefling-mpmm-spellcasting-ability");
  assert.deepEqual(legacy.choices[0].options.map((option) => option.id), ["intelligence","wisdom","charisma"]);
});

test("magias de linhagem do Tiefling respeitam os níveis e têm usos separados por descanso longo", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const base = features.entries.find((entry) => entry.id === "tiefling-infernal-legacy");
  const baalzebul = features.entries.find((entry) => entry.id === "tiefling-bloodline-baalzebul");
  assert.deepEqual(base.spellGrantLevels, { thaumaturgy:1,"hellish-rebuke":3,darkness:5 });
  assert.equal(base.resources.find((resource) => resource.spellId === "hellish-rebuke").availableAt, 3);
  assert.equal(base.resources.find((resource) => resource.spellId === "darkness").availableAt, 5);
  assert.equal(base.resources.every((resource) => resource.recovery === "long-rest" && resource.maximum === 1), true);
  assert.equal(baalzebul.spellGrantLevels["ray-of-sickness"], 3);
  assert.equal(baalzebul.spellGrantLevels["crown-of-madness"], 5);
  for (const entry of features.entries.filter((feature) => feature.id.startsWith("tiefling-bloodline-") || feature.id.startsWith("tiefling-mpmm-"))) {
    for (const spellId of entry.spellIds || []) assert.ok(spells.entries.some((spell) => spell.id === spellId), entry.id + " usa magia ausente: " + spellId);
  }
  assert.match(app, /getSelectedRacialSpellIds\(level = Number\(levelInput\.value\)/);
  assert.match(app, /getCharacterRacialSpellResource/);
  assert.match(app, /value = "racial-free"/);
  assert.match(app, /spendResource\(prepared, racialGrant\.key, 1/);
  assert.match(app, /spendPool\.maximum > 0 && !resource\.spellId/);
});

test("o Bruxo escolhe patrono como subclasse no nível 1 e Dádiva do Pacto no nível 3", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const warlock = classes.entries.find((entry) => entry.id === "warlock");
  const patronOptions = subclasses.entries.filter((entry) => entry.classId === "warlock");
  const pactChoice = getAvailableClassChoices(warlock, 3).find((choice) => choice.id === "warlock-pact-boon");
  assert.equal(warlock.subclassSelectionLevel, 1);
  assert.equal(patronOptions.length, 9);
  assert.equal(pactChoice.unlockedAtLevel, 3);
  assert.deepEqual(pactChoice.options.map((option) => option.id), ["pact-of-chain","pact-of-blade","pact-of-tome","pact-of-talisman"]);
  assert.match(app, /function renderClassFeatureChoices\(characterClass, level\)/);
  assert.match(app, /advancementChoices\[unlockedLevel\] =/);
  assert.match(app, /character\.advancementChoices\?\.\[choice\.unlockedAtLevel\]/);
});


test("catálogo inclui as 53 subclasses suplementares de Xanathar e Tasha", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const added = subclasses.entries.filter((entry) =>
    entry.source === "Xanathar's Guide to Everything (2017)" ||
    entry.source === "Tasha's Cauldron of Everything (2020)"
  );
  assert.equal(subclasses.entries.length, 103);
  assert.equal(added.filter((entry) => entry.source.startsWith("Xanathar")).length, 29);
  assert.equal(added.filter((entry) => entry.source.startsWith("Tasha")).length, 24);
});

test("todas as características suplementares têm nível, descrição e classificação ativa/passiva/ escolha", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const featureMap = new Map(features.entries.map((entry) => [entry.id, entry]));
  const supplemented = subclasses.entries.filter((entry) =>
    entry.source === "Xanathar's Guide to Everything (2017)" ||
    entry.source === "Tasha's Cauldron of Everything (2020)"
  );
  for (const subclass of supplemented) {
    assert.ok(subclass.selectionLevel, subclass.id + " sem nível de seleção");
    assert.ok(subclass.levels?.length, subclass.id + " sem progressão");
    for (const levelGroup of subclass.levels) {
      assert.ok(levelGroup.level >= subclass.selectionLevel, subclass.id + " libera característica antes da subclasse");
      for (const id of levelGroup.featureIds) {
        const feature = featureMap.get(id);
        assert.ok(feature, subclass.id + " referencia característica ausente: " + id);
        assert.equal(feature.subclassId, subclass.id);
        assert.equal(feature.classId, subclass.classId);
        assert.equal(feature.level, levelGroup.level);
        assert.ok(feature.description?.length > 10, id + " sem resumo");
        assert.ok(["active","passive","choice"].includes(feature.activationType), id + " sem classificação");
        assert.ok(feature.source, id + " sem fonte");
      }
    }
  }
});

test("características suplementares documentam gatilho, ação e recuperação", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const added = features.entries.filter((entry) =>
    entry.id.includes("-supp-")
  );
  for (const feature of added) {
    assert.ok(feature.documentation?.type, feature.id + " sem tipo documentado");
    assert.ok(feature.documentation?.trigger, feature.id + " sem gatilho/ativação documentada");
    if (feature.activationType === "active") {
      assert.ok(feature.actionType, feature.id + " sem ação ou gatilho");
      assert.ok(feature.documentation.recovery, feature.id + " sem nota de recuperação");
    }
  }
});

test("a interface mostra etiquetas de habilidades ativas, passivas e escolhas", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /feature-activation-label/);
  assert.match(app, /feature\.activationType === "active"/);
  assert.match(app, /feature\.activationType === "choice"/);
});


test("Bruxo recebe Invocações Místicas em quantidade correta nos níveis 2, 5, 7, 9, 12, 15 e 18", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const warlock = classes.entries.find((entry) => entry.id === "warlock");
  const invocations = features.entries.filter((entry) => entry.featureType === "warlock-invocation");
  assert.equal(invocations.length, 54);
  assert.deepEqual(
    getWarlockInvocationMilestones(warlock, 20).map((entry) => [entry.unlockedAtLevel, entry.count]),
    [[2,2],[5,1],[7,1],[9,1],[12,1],[15,1],[18,1]]
  );
  assert.deepEqual(getWarlockInvocationMilestones(warlock, 4).map((entry) => entry.count), [2]);
  assert.deepEqual(getWarlockInvocationMilestones({ id:"wizard", levels:warlock.levels }, 20), []);
});

test("invocações do Bruxo verificam Rajada Mística, nível e Dádiva do Pacto", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const invocations = features.entries.filter((entry) => entry.featureType === "warlock-invocation");
  const byId = (id) => invocations.find((entry) => entry.id === "warlock-invocation-" + id);
  assert.equal(isWarlockInvocationEligible(byId("agonizing-blast"), {
    warlockLevel:2, selectedSpellIds:[]
  }), false);
  assert.equal(isWarlockInvocationEligible(byId("agonizing-blast"), {
    warlockLevel:2, selectedSpellIds:["eldritch-blast"]
  }), true);
  assert.equal(isWarlockInvocationEligible(byId("eldritch-spear"), {
    warlockLevel:2, selectedSpellIds:["eldritch-blast"]
  }), true);
  assert.equal(isWarlockInvocationEligible(byId("voice-of-the-chain-master"), {
    warlockLevel:3, pactBoon:""
  }), false);
  assert.equal(isWarlockInvocationEligible(byId("voice-of-the-chain-master"), {
    warlockLevel:3, pactBoon:"pact-of-chain"
  }), true);
  assert.equal(isWarlockInvocationEligible(byId("rebuke-of-the-talisman"), {
    warlockLevel:2, pactBoon:"pact-of-talisman"
  }), false);
  assert.equal(isWarlockInvocationEligible(byId("rebuke-of-the-talisman"), {
    warlockLevel:3, pactBoon:"pact-of-talisman"
  }), true);
  assert.equal(isWarlockInvocationEligible(byId("relentless-hex"), {
    warlockLevel:6, selectedSpellIds:["hex"]
  }), false);
  assert.equal(isWarlockInvocationEligible(byId("relentless-hex"), {
    warlockLevel:7, selectedSpellIds:["hex"]
  }), true);
  assert.equal(isWarlockInvocationEligible(byId("lifedrinker"), {
    warlockLevel:11, pactBoon:"pact-of-blade"
  }), false);
  assert.equal(isWarlockInvocationEligible(byId("lifedrinker"), {
    warlockLevel:12, pactBoon:"pact-of-blade"
  }), true);
  assert.equal(isWarlockInvocationEligible(byId("eldritch-smite"), {
    warlockLevel:5, pactBoon:"pact-of-chain"
  }), false);
  assert.equal(isWarlockInvocationEligible(byId("eldritch-smite"), {
    warlockLevel:5, pactBoon:"pact-of-blade"
  }), true);
  assert.equal(isWarlockInvocationEligible(byId("gift-of-the-protectors"), {
    warlockLevel:9, pactBoon:"pact-of-chain"
  }), false);
  assert.equal(isWarlockInvocationEligible(byId("gift-of-the-protectors"), {
    warlockLevel:9, pactBoon:"pact-of-tome"
  }), true);
});

test("Bruxo salva invocações por nível e impede repetição ou escolha sem pré-requisito", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const warlock = classes.entries.find((entry) => entry.id === "warlock");
  const invocations = features.entries.filter((entry) => entry.featureType === "warlock-invocation");
  const choices = {
    2: { invocationIds:["warlock-invocation-devils-sight","warlock-invocation-eldritch-mind"] },
    3: { featureChoices:{"warlock-pact-boon":"pact-of-blade"} },
    5: { invocationIds:["warlock-invocation-thirsting-blade"] }
  };
  const context = { pactBoon:"pact-of-blade", selectedSpellIds:[], subclassIds:[] };
  const result = validateWarlockInvocationSelections(warlock, 5, choices, invocations, context);
  assert.equal(result.valid,true);
  assert.deepEqual(result.selectedIds,[
    "warlock-invocation-devils-sight",
    "warlock-invocation-eldritch-mind",
    "warlock-invocation-thirsting-blade"
  ]);
  assert.deepEqual(getKnownWarlockInvocationIds(choices),result.selectedIds);
  const duplicate = {
    2:{invocationIds:["warlock-invocation-devils-sight","warlock-invocation-eldritch-mind"]},
    5:{invocationIds:["warlock-invocation-devils-sight"]}
  };
  assert.equal(validateWarlockInvocationSelections(warlock,5,duplicate,invocations,context).valid,false);
  const invalidPrerequisite = {
    2:{invocationIds:["warlock-invocation-agonizing-blast","warlock-invocation-eldritch-mind"]}
  };
  assert.equal(validateWarlockInvocationSelections(warlock,2,invalidPrerequisite,invocations,context).valid,false);
});

test("Invocações com recarga têm recursos vinculados ao rastreador de descanso", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const invocations = features.entries.filter((entry) => entry.featureType === "warlock-invocation");
  for (const id of [
    "bewitching-whispers","dreadful-word","ghostly-gaze","gift-of-the-depths",
    "minions-of-chaos","mire-the-mind","sculptor-of-flesh","sign-of-ill-omen",
    "thief-of-five-fates","tomb-of-levistus","tricksters-escape","undying-servitude",
    "gift-of-the-protectors","protection-of-the-talisman","bond-of-the-talisman"
  ]) {
    const invocation = invocations.find((entry) => entry.invocationId === id);
    assert.ok(invocation?.resource, "contador ausente para " + id);
    assert.ok(invocation.resource.maximum);
    assert.ok(invocation.resource.recovery);
  }
});

test("catálogo de equipamentos inclui armas, ferramentas e equipamento básico do Livro do Jogador", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const ids = new Set(catalog.entries.map((entry) => entry.id));
  for (const id of [
    "padded-armor","chain-mail","plate-armor","shield","wooden-shield",
    "blowgun","heavy-crossbow","net","healers-kit","climbers-kit",
    "block-and-tackle","caltrops-20","grappling-hook","spyglass",
    "alchemists-supplies","carpenters-tools","cartographers-tools",
    "musical-instrument-dulcimer","musical-instrument-lyre","tent-two-person"
  ]) assert.ok(ids.has(id),"item ausente do catálogo: "+id);
  assert.ok(catalog.entries.length >= 241);
  assert.ok(ids.has("mana-potion"));
  for (const id of [
    "blowgun-needles-50","sling-bullets-20","ball-bearings-1000","bedroll",
    "mess-kit","arcane-focus-crystal","arcane-focus-orb","arcane-focus-rod",
    "arcane-focus-staff","arcane-focus-wand","druidic-focus-mistletoe",
    "druidic-focus-totem","druidic-focus-wooden-staff","druidic-focus-yew-wand",
    "holy-symbol-amulet","holy-symbol-emblem","holy-symbol-reliquary",
    "abacus","paper-sheet","parchment-sheet"
  ]) assert.ok(ids.has(id),"equipamento oficial ausente: "+id);
});

test("Druida não pode usar armadura ou escudo metálico, mas pode usar escudo de madeira", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const druid = classes.entries.find((entry) => entry.id === "druid");
  const chain = catalog.entries.find((entry) => entry.id === "chain-mail");
  const metalShield = catalog.entries.find((entry) => entry.id === "shield");
  const woodenShield = catalog.entries.find((entry) => entry.id === "wooden-shield");
  assert.equal(isArmorAllowedForClass(druid,chain),false);
  assert.equal(isArmorAllowedForClass(druid,metalShield),false);
  assert.equal(isArmorAllowedForClass(druid,woodenShield),true);
});

test("a vitrine de equipamentos no editor filtra categorias, proficiência e detalhes", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  for (const id of ["equipment-shop-categories","equipment-shop-results","equipment-category-filter","equipment-rarity-filter","equipment-only-proficient","equipment-item-preview","equipment-item-select"]) {
    assert.ok(html.includes('id="' + id + '"'), id + " ausente da loja de edição");
  }
  assert.doesNotMatch(html, /id="game-shop-categories"|id="game-shop-results"/);
  assert.match(app,/function getEquipmentProficiencyStatus/);
  assert.match(app,/function renderEquipmentItemPreview/);
  assert.match(app,/function renderEquipmentShopCategoryButtons/);
  assert.match(app,/function purchaseEditorShopItem/);
  assert.match(app,/equipmentShopResults\.append\(card\)/);
  assert.match(app,/getEquipmentCardDetails\(item\)/);
});

test("as 54 invocações do Bruxo têm fonte, descrição, classificação e requisitos estruturados", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const invocations = features.entries.filter((entry) => entry.featureType === "warlock-invocation");
  assert.equal(invocations.length,54);
  for(const entry of invocations){
    assert.equal(entry.classId,"warlock");
    assert.ok(entry.name && entry.description.length > 12);
    assert.ok(entry.source);
    assert.ok(["active","passive"].includes(entry.activationType));
    assert.ok(entry.prerequisites?.minWarlockLevel >= 2);
  }
});

test("a loja fica na edição da ficha e mostra elegibilidade antes da compra", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const shop = await readFile(new URL("../assets/js/domain/shop.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /data-editor-step-panel="equipment"/);
  assert.ok(html.includes("Saldo atual de PO"));
  assert.ok(html.includes("PO ganhos ou concedidos pelo Mestre"));
  assert.match(html, /id="editor-gold-add-amount"/);
  assert.match(html, /id="editor-gold-add-button"/);
  assert.match(html, /id="equipment-shop-categories"/);
  assert.match(html, /id="equipment-shop-results"/);
  assert.doesNotMatch(html, /id="game-shop-categories"|id="game-gold-balance-set"/);
  assert.match(app, /getEquipmentProficiencyStatus\(item, equipmentClass\)/);
  assert.match(app, /function purchaseEditorShopItem/);
  assert.match(app, /function addEditorGold/);
  assert.match(app, /setShopGoldBalance\(/);
  assert.match(app, /currentBalance \+ amount/);
  assert.match(app, /note: "PO adicionados pelo Mestre durante a edição"/);
  assert.match(app, /refreshWarlockInvocationLists\.forEach\(\(refresh\) => refresh\(\)\)/);
  assert.ok(app.includes("shopTransactions: JSON.parse(JSON.stringify(shopTransactionsDraft))"));
  assert.match(shop, /Ouro insuficiente/);
  assert.match(shop, /total > balance/);
});

test("Feiticeiro escolhe Metamagia no 3º, 10º e 17º níveis", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const sorcerer = classes.entries.find((entry) => entry.id === "sorcerer");
  const milestones = getMetamagicMilestones(sorcerer,20);
  assert.deepEqual(milestones.map(x=>[x.unlockedAtLevel,x.count]),[[3,2],[10,1],[17,1]]);
  assert.deepEqual(getMetamagicMilestones(sorcerer,9).map(x=>x.count),[2]);
  assert.deepEqual(getMetamagicMilestones({id:"barbarian",levels:sorcerer.levels},20),[]);
  assert.equal(new Set(milestones[0].options.map(x=>x.id)).size,10);
  assert.equal(milestones[0].options.filter(x=>x.source.startsWith("Tasha")).length,2);
  assert.ok(milestones[0].options.some(x=>x.id==="empowered-spell"&&x.canCombine));
  assert.ok(milestones[0].options.some(x=>x.id==="seeking-spell"&&x.canCombine));
});

test("valida quantidade e impede escolher Metamagia duplicada entre níveis", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const sorcerer = classes.entries.find((entry) => entry.id === "sorcerer");
  const choices = {
    3:{metamagicIds:["careful-spell","quickened-spell"]},
    10:{metamagicIds:["transmuted-spell"]},
    17:{metamagicIds:["twinned-spell"]}
  };
  const result=validateMetamagicSelections(sorcerer,20,choices);
  assert.equal(result.valid,true);
  assert.deepEqual(getKnownMetamagicIds(choices),[
    "careful-spell","quickened-spell","transmuted-spell","twinned-spell"
  ]);
  const duplicate={
    3:{metamagicIds:["careful-spell","quickened-spell"]},
    10:{metamagicIds:["careful-spell"]}
  };
  assert.equal(validateMetamagicSelections(sorcerer,10,duplicate).valid,false);
  assert.equal(validateMetamagicSelections(sorcerer,3,{3:{metamagicIds:["careful-spell"]}}).valid,false);
});

test("Metamagia e Pontos de Feitiçaria são integrados no editor e no modo de jogo", async () => {
  const app=await readFile(new URL("../assets/js/core/app.js",import.meta.url),"utf8");
  const classes=JSON.parse(await readFile(new URL("../data/classes.json",import.meta.url),"utf8"));
  const features=JSON.parse(await readFile(new URL("../data/features.json",import.meta.url),"utf8"));
  const sorcerer=classes.entries.find(x=>x.id==="sorcerer");
  assert.ok(sorcerer.resourcePools.some(x=>x.id==="sorcery-points"));
  assert.match(app,/getMetamagicMilestones\(characterClass, level\)/);
  assert.match(app,/validateMetamagicSelections/);
  assert.match(app,/metamagicIds:/);
  assert.match(app,/Usar Metamagia · gastar/);
  assert.ok(features.entries.find(x=>x.id==="sorcerer-level-3").description.includes("duas opções"));
});

test("Feiticeiro da Magia Selvagem tem tabela d100, gatilho d20, Marés do Caos e progressão correta", async () => {
  const features=JSON.parse(await readFile(new URL("../data/features.json",import.meta.url),"utf8"));
  const subclasses=JSON.parse(await readFile(new URL("../data/subclasses.json",import.meta.url),"utf8"));
  const surge=features.entries.find(x=>x.id==="wild-magic-level-1");
  const wild=subclasses.entries.find(x=>x.id==="wild-magic");
  const tides=wild.resourcePools.find(x=>x.id==="tides-of-chaos");
  const rows=surge.wildMagicTable;
  assert.equal(rows.length,50);
  assert.equal(rows[0].min,1);
  assert.equal(rows.at(-1).max,100);
  assert.equal(rows.every((row,index)=>row.min===index*2+1&&row.max===index*2+2),true);
  assert.equal(tides.id,"tides-of-chaos");
  assert.equal(tides.recovery,"long-rest-or-dm-trigger");
  assert.equal(surge.wildMagicRules.spellEffectsApplyMetamagic,false);
  assert.equal(surge.wildMagicRules.spellEffectsRequireConcentration,false);
  assert.match(surge.description,/não pode ser afetada por Metamagia/);
  assert.match(surge.description,/não exige concentração/);
  assert.doesNotMatch(surge.description,/uma vez por turno, após conjurar/i);
  const byLevel=new Map(wild.levels.map(group=>[group.level,group.featureIds]));
  assert.ok(byLevel.get(14).includes("wild-magic-level-14"));
  assert.ok(byLevel.get(18).includes("wild-magic-level-18"));
  assert.equal(features.entries.find(x=>x.id==="wild-magic-level-14").name,"Caos Controlado");
  assert.equal(features.entries.find(x=>x.id==="wild-magic-level-18").name,"Bombardeio de Magia");
});

test("Bárbaro da Magia Selvagem possui tabela d8 e recursos de Consciência e Magia Fortalecedora", async () => {
  const features=JSON.parse(await readFile(new URL("../data/features.json",import.meta.url),"utf8"));
  const wild=features.entries.find(x=>x.id==="wild-magic-barbarian-supp-01");
  const awareness=features.entries.find(x=>x.id==="wild-magic-barbarian-supp-02");
  const bolster=features.entries.find(x=>x.id==="wild-magic-barbarian-supp-03");
  const backlash=features.entries.find(x=>x.id==="wild-magic-barbarian-supp-04");
  const controlled=features.entries.find(x=>x.id==="wild-magic-barbarian-supp-05");
  assert.equal(wild.wildMagicTable.length,8);
  assert.equal(awareness.resource.maximum,"bônus de proficiência");
  assert.equal(bolster.resource.maximum,"bônus de proficiência");
  assert.match(bolster.description,/d3/);
  assert.match(backlash.description,/reação/i);
  assert.match(controlled.description,/duas vezes/);
});

test("rolagens de Magia Selvagem respeitam gatilho d20 e tabelas d100/d8", async () => {
  const features=JSON.parse(await readFile(new URL("../data/features.json",import.meta.url),"utf8"));
  const sorcererTable=features.entries.find(x=>x.id==="wild-magic-level-1").wildMagicTable;
  const barbarianTable=features.entries.find(x=>x.id==="wild-magic-barbarian-supp-01").wildMagicTable;
  assert.deepEqual(rollWildMagicD20(()=>0),{roll:1,triggersSurge:true});
  assert.deepEqual(rollWildMagicD20(()=>0.95),{roll:20,triggersSurge:false});
  const sorcerer=rollWildMagicTable(sorcererTable,{sides:100,random:()=>0});
  assert.equal(sorcerer.rolls[0],1);
  assert.equal(sorcerer.selected.name,"01–02");
  const controlledSorcerer=rollWildMagicTable(sorcererTable,{sides:100,controlled:true,random:(()=>{const values=[0,0.1];return()=>values.shift();})()});
  assert.deepEqual(controlledSorcerer.rolls,[1,11]);
  const controlledBarbarian=rollWildMagicTable(barbarianTable,{sides:8,controlled:true,duplicateAllowsAny:true,random:()=>0});
  assert.equal(controlledBarbarian.mayChooseAny,true);
  assert.equal(controlledBarbarian.results[0].effect.name,controlledBarbarian.results[1].effect.name);
});

test("modo de jogo oferece rolagens de Surto da Magia Selvagem para Feiticeiro e Bárbaro", async () => {
  const app=await readFile(new URL("../assets/js/core/app.js",import.meta.url),"utf8");
  assert.match(app,/Rolar gatilho de Surto \(d20\)/);
  assert.match(app,/Rolar tabela de Surto \(d100\)/);
  assert.match(app,/Entrou em Fúria · rolar Surto \(d8\)/);
  assert.match(app,/Reação Instável · rolar novo d8/);
});


test("Marés do Caos tem um único contador e pode ser restaurada quando o Mestre pede um surto", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const wild = subclasses.entries.find((entry) => entry.id === "wild-magic");
  const surge = features.entries.find((entry) => entry.id === "wild-magic-level-1");
  assert.equal(wild.resourcePools.filter((resource) => resource.id === "tides-of-chaos").length,1);
  assert.equal(surge.resource,undefined);
  assert.match(app,/Restaurar após Surto pedido pelo Mestre/);
  assert.match(app,/O Mestre solicitou um Surto de Magia Selvagem\. Marés do Caos foi recuperada\./);
});


test("catálogo da loja exibe categorias e propriedades dos itens", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  for (const category of ["armor","shield","melee-weapon","ranged-weapon","consumable","magic-item","mount","vehicle"]) {
    assert.ok(html.includes('value="' + category + '"'), "Categoria ausente: " + category);
  }
  assert.match(app,/function getEquipmentEmoji/);
  assert.match(app,/function getWeaponHandling/);
  assert.match(app,/Exige duas mãos para atacar/);
  assert.match(app,/Duas mãos: /);
  const longsword = catalog.entries.find(item => item.id === "longsword");
  const greatsword = catalog.entries.find(item => item.id === "greatsword");
  assert.equal(longsword.damage,"1d8");
  assert.equal(longsword.versatileDamage,"1d10");
  assert.ok(greatsword.properties.includes("duas mãos"));
  assert.ok(catalog.entries.find(item => item.id === "mana-potion"));
});

test("Poção de Mana fica identificada como item personalizado sem inventar regra oficial", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const mana = catalog.entries.find(item => item.id === "mana-potion");
  assert.equal(mana.category,"consumable");
  assert.equal(mana.priceGp,0);
  assert.equal(mana.consumableEffect,"mana");
  assert.match(mana.description,/definidos pelo Mestre/);
});


test("armas do catálogo mostram família, dado de dano e regra de uma ou duas mãos", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const weapons = catalog.entries.filter((entry) => entry.category === "weapon");
  assert.ok(weapons.length >= 39);
  for (const weapon of weapons) {
    assert.ok(weapon.weaponFamily, weapon.id + " sem família de arma");
    assert.ok(["one-handed","two-handed","versatile"].includes(weapon.handedness), weapon.id + " sem regra de mãos");
    if (weapon.id !== "net") {
      assert.ok(weapon.damage, weapon.id + " sem dado de dano");
      assert.ok(weapon.damageType, weapon.id + " sem tipo de dano");
    }
    if (weapon.handedness === "versatile") assert.ok(weapon.versatileDamage, weapon.id + " sem dado versátil de duas mãos");
  }
  const longsword = weapons.find((entry) => entry.id === "longsword");
  const greataxe = weapons.find((entry) => entry.id === "greataxe");
  const longbow = weapons.find((entry) => entry.id === "longbow");
  assert.equal(longsword.damage,"1d8");
  assert.equal(longsword.versatileDamage,"1d10");
  assert.equal(greataxe.handedness,"two-handed");
  assert.equal(longbow.handedness,"two-handed");
  assert.equal(longsword.attackType,"melee");
  assert.equal(longbow.attackType,"ranged");
  assert.ok(longbow.range);
  assert.ok(weapons.find(entry => entry.id === "blowgun").range);
});

test("loja tem preços em PO para itens oficiais e identifica a poção de mana como caseira", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const healing = catalog.entries.find((entry) => entry.id === "healing-potion");
  const mana = catalog.entries.find((entry) => entry.id === "mana-potion");
  const breastplate = catalog.entries.find((entry) => entry.id === "breastplate");
  const shield = catalog.entries.find((entry) => entry.id === "shield");
  assert.equal(healing.priceGp,50);
  assert.deepEqual(healing.healingDice,{count:2,sides:4,modifier:2});
  assert.equal(breastplate.priceGp,400);
  assert.equal(shield.priceGp,10);
  assert.equal(mana.priceGp,0);
  assert.match(mana.source,/personalizado/i);
  assert.equal(mana.consumableEffect,"mana");
  assert.match(mana.description,/definidos pelo Mestre/i);
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app,/Preço a combinar/);
});

test("mochila pode ser equipada e mostra uma capacidade interna separada da carga total", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8")).entries;
  const backpack = catalog.find((entry) => entry.id === "backpack");
  const rope = catalog.find((entry) => entry.id === "hempen-rope-50");
  assert.equal(backpack.equipmentSlot, "back");
  let character = addEquipmentToInventory({ inventory: [] }, backpack, 1);
  const backpackEntry = character.inventory[0];
  character = equipInventoryItem(character, backpackEntry.instanceId, catalog);
  assert.equal(character.inventory[0].equipped, true);
  character = addEquipmentToInventory(character, rope, 1, backpackEntry.instanceId);
  const usage = getBagOfHoldingUsage(backpackEntry, character.inventory, catalog);
  assert.equal(usage.maxWeight, 30);
  assert.equal(usage.weight, rope.weight);
  assert.equal(usage.remainingWeight, 30 - rope.weight);
  assert.equal(calculateCarriedWeight(character, catalog), backpack.weight + rope.weight);
});

test("inventário permite guardar e retirar itens da mochila sem ultrapassar sua capacidade", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8")).entries;
  const backpack = catalog.find((entry) => entry.id === "backpack");
  const rope = catalog.find((entry) => entry.id === "hempen-rope-50");
  let character = addEquipmentToInventory({ inventory: [] }, backpack, 1);
  const backpackId = character.inventory[0].instanceId;
  character = addEquipmentToInventory(character, rope, 1);
  const ropeId = character.inventory[1].instanceId;
  character = moveInventoryItemToContainer(character, ropeId, backpackId, catalog);
  assert.equal(character.inventory.find((entry) => entry.instanceId === ropeId).containerId, backpackId);
  assert.equal(getBagOfHoldingUsage(character.inventory[0], character.inventory, catalog).weight, rope.weight);
  assert.equal(calculateCarriedWeight(character, catalog), backpack.weight + rope.weight);
  character = moveInventoryItemToContainer(character, ropeId, null, catalog);
  assert.equal(character.inventory.find((entry) => entry.instanceId === ropeId).containerId, null);
  assert.throws(() => moveInventoryItemToContainer(character, backpackId, backpackId, catalog), /ele mesmo/);

  const oversized = addEquipmentToInventory(character, rope, 4);
  const oversizedId = oversized.inventory.at(-1).instanceId;
  assert.throws(() => moveInventoryItemToContainer(oversized, oversizedId, backpackId, catalog), /não comporta esse peso/);
});

test("bolsas extradimensionais não podem ser colocadas dentro de outra dimensão extradimensional", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8")).entries;
  const holding = catalog.find((entry) => entry.id === "bag-of-holding");
  const backpack = catalog.find((entry) => entry.id === "backpack");
  let character = addEquipmentToInventory({ inventory: [] }, holding, 1);
  const holdingId = character.inventory[0].instanceId;
  character = addEquipmentToInventory(character, backpack, 1, holdingId);
  const backpackId = character.inventory[1].instanceId;
  character = addEquipmentToInventory(character, holding, 1);
  const secondBagId = character.inventory[2].instanceId;
  assert.throws(() => moveInventoryItemToContainer(character, secondBagId, backpackId, catalog), /dimensão extradimensional/);
});

test("item amaldiçoado não permite encerrar voluntariamente a sintonização", async () => {
  const cursed = {
    id: "cursed-attuned-item",
    name: "Anel Amaldiçoado",
    category: "magic-item",
    attunement: true,
    cursed: true,
    magic: true
  };
  let character = addEquipmentToInventory({ inventory: [] }, cursed, 1);
  const instanceId = character.inventory[0].instanceId;
  character = beginItemAttunement(character, instanceId);
  character = completeNextItemAttunementAction(character).character;
  assert.equal(getAttunedItemCount(character), 1);
  assert.throws(() => beginItemAttunementEnd(character, instanceId), /amaldiçoado/);
});

test("arma equipada gera perfil automático de ataque com atributo, proficiência e dano", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8")).entries;
  const proficientClass = { id: "fighter", weaponProficiencies: ["Armas simples", "Armas marciais"] };
  const rapier = catalog.find((entry) => entry.id === "rapier");
  const rapierEntry = { instanceId: "weapon-rapier", itemId: rapier.id, equipped: true, name: rapier.name };
  const finesse = buildWeaponAttackProfile({
    level: 5,
    abilityScores: { strength: 12, dexterity: 16, charisma: 10 }
  }, rapierEntry, catalog, proficientClass, null);
  assert.equal(finesse.ability, "dexterity");
  assert.equal(finesse.proficient, true);
  assert.equal(finesse.damageFormula, "1d8 + MOD");
  assert.equal(finesse.damageType, "perfurante");

  const longsword = catalog.find((entry) => entry.id === "longsword");
  const longswordProfile = buildWeaponAttackProfile({
    level: 5,
    abilityScores: { strength: 16, dexterity: 12 }
  }, { instanceId: "weapon-longsword", itemId: longsword.id, equipped: true }, catalog, proficientClass, null);
  assert.equal(longswordProfile.ability, "strength");
  assert.equal(longswordProfile.damageFormula, "1d8 + MOD");

  const longbow = catalog.find((entry) => entry.id === "longbow");
  const bowProfile = buildWeaponAttackProfile({
    level: 5,
    abilityScores: { strength: 18, dexterity: 14 }
  }, { instanceId: "weapon-longbow", itemId: longbow.id, equipped: true }, catalog, proficientClass, null);
  assert.equal(bowProfile.ability, "dexterity");
  assert.equal(bowProfile.range, longbow.range);
});

test("Arma do Pacto do Bruxo fica marcada e a Lâmina Maldita usa Carisma na arma de pacto", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8")).entries;
  const warlockClass = { id: "warlock", weaponProficiencies: ["Armas simples"] };
  const longsword = catalog.find((entry) => entry.id === "longsword");
  const character = {
    classId: "warlock",
    level: 3,
    abilityScores: { strength: 18, dexterity: 12, charisma: 16 },
    advancementChoices: { 3: { featureChoices: { "warlock-pact-boon": "pact-of-blade" } } }
  };
  const entry = { instanceId: "pact-sword", itemId: longsword.id, equipped: true, pactWeapon: true };
  const regular = buildWeaponAttackProfile(character, { ...entry, pactWeapon: false }, catalog, warlockClass, { id: "hexblade" });
  const hexblade = buildWeaponAttackProfile(character, entry, catalog, warlockClass, { id: "hexblade" });
  const fiendProfile = buildWeaponAttackProfile(character, entry, catalog, warlockClass, { id: "fiend" });
  assert.equal(regular.ability, "strength");
  assert.equal(hexblade.ability, "charisma");
  assert.equal(hexblade.pactWeapon, true);
  assert.match(hexblade.name, /Arma do Pacto/);
  assert.equal(fiendProfile.ability, "strength");
});

test("sintonização limita três itens, exige um descanso curto focado por item e pode ser encerrada com outro descanso", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8")).entries;
  const ids = ["cloak-of-protection", "ring-of-protection", "staff-of-power", "vorpal-sword"];
  let character = { inventory: [] };
  for (const id of ids) {
    const item = catalog.find((entry) => entry.id === id);
    assert.ok(item?.attunement, id + " precisa exigir sintonização");
    character = addEquipmentToInventory(character, item, 1);
  }
  const instances = character.inventory.map((entry) => entry.instanceId);
  character = beginItemAttunement(character, instances[0]);
  assert.throws(() => beginItemAttunement(character, instances[1]), /já tem uma ação de sintonização pendente/);
  assert.equal(getAttunedItemCount(character), 0);
  assert.equal(getPendingAttunementCount(character), 1);

  let completed = completeNextItemAttunementAction(character);
  character = completed.character;
  assert.equal(completed.action, "attune");
  assert.equal(getAttunedItemCount(character), 1);
  assert.equal(getPendingAttunementCount(character), 0);

  character = beginItemAttunement(character, instances[1]);
  completed = completeNextItemAttunementAction(character);
  character = completed.character;
  assert.equal(getAttunedItemCount(character), 2);
  assert.equal(getPendingAttunementCount(character), 0);

  character = beginItemAttunement(character, instances[2]);
  character = completeNextItemAttunementAction(character).character;
  assert.equal(getAttunedItemCount(character), 3);
  assert.throws(() => beginItemAttunement(character, instances[3]), /Limite de três/);

  character = beginItemAttunementEnd(character, instances[0]);
  assert.equal(getAttunedItemCount(character), 3);
  completed = completeNextItemAttunementAction(character);
  character = completed.character;
  assert.equal(completed.action, "end");
  assert.equal(getAttunedItemCount(character), 2);
  assert.equal(character.inventory[0].attunementPendingAction, null);

  character = beginItemAttunement(character, instances[3]);
  character = cancelItemAttunementAction(character, instances[3]);
  assert.equal(getPendingAttunementCount(character), 0);
});

test("a vitrine de compra fica apenas na edição e o jogo mostra inventário, ataque equipado e sintonização", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const gamePanel = html.slice(html.indexOf('data-game-panel="equipment"'), html.indexOf('data-game-panel="abilities"'));
  const editorPanel = html.slice(html.indexOf('data-editor-step-panel="equipment"'), html.indexOf('data-editor-step-panel="review"'));
  assert.ok(editorPanel.includes('id="equipment-shop-categories"'));
  assert.ok(editorPanel.includes("Saldo atual de PO"));
  assert.ok(editorPanel.includes("PO ganhos ou concedidos pelo Mestre"));
  assert.ok(editorPanel.includes("Pacote inicial da classe"));
  assert.match(editorPanel, /Pacote inicial da classe<\/summary>/);
  assert.match(gamePanel, /id="game-inventory-list"/);
  assert.match(gamePanel, /id="game-attunement-summary"/);
  assert.doesNotMatch(gamePanel, /game-shop-categories|game-shop-results|game-gold-balance-set/);
  assert.match(html, /id="game-attack-weapon"/);
  assert.match(app, /buildWeaponAttackProfile/);
  assert.match(app, /function hasWarlockBladePact/);
  assert.match(app, /completeNextItemAttunementAction\(rested\)/);
  assert.match(app, /setWarlockPactWeapon/);
});

test("Mestre soma PO à carteira durante a edição e registra a transação no rascunho da ficha", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="editor-gold-add-amount"/);
  assert.match(html, /id="editor-gold-add-button"/);
  assert.match(app, /const newBalance = Math\.round\(\(currentBalance \+ amount\) \* 100\) \/ 100/);
  assert.match(app, /shopTransactionsDraft = updated\.shopTransactions/);
  assert.match(app, /PO adicionados pelo Mestre durante a edição/);
  assert.doesNotMatch(app.slice(app.indexOf("function addEditorGold"), app.indexOf("function purchaseEditorShopItem")), /persistCharacter|saveCharacters/);
});

test("a vitrine e as compras pertencem ao editor e preservam carteira, inventário e transações", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="equipment-shop-categories"/);
  assert.ok(html.includes("Saldo atual de PO"));
  assert.ok(html.includes("PO ganhos ou concedidos pelo Mestre"));
  assert.doesNotMatch(html, /id="game-shop-categories"|id="game-gold-balance-set"/);
  assert.match(app, /function isShopItemInCategory/);
  assert.match(app, /function renderEquipmentShopCategoryButtons/);
  assert.match(app, /function purchaseEditorShopItem/);
  assert.match(app, /function addEditorGold/);
  assert.ok(app.includes("purchaseShopItem({"));
  assert.ok(app.includes("shopTransactionsDraft = updated.shopTransactions"));
  assert.ok(app.includes("shopTransactions: JSON.parse(JSON.stringify(shopTransactionsDraft))"));
  assert.doesNotMatch(app, /function buyGameItem|function setGameGoldBalance/);
});

test("talentos são selecionáveis por ID, respeitam pré-requisitos e aplicam efeitos automáticos", async () => {
  const feats = JSON.parse(await readFile(new URL("../data/feats.json", import.meta.url), "utf8")).entries;
  const alert = feats.find((feat) => feat.id === "alert");
  const tough = feats.find((feat) => feat.id === "tough");
  const resilient = feats.find((feat) => feat.id === "resilient");
  const heavyArmorMaster = feats.find((feat) => feat.id === "heavy-armor-master");
  assert.equal(feats.length, 42);
  assert.equal(alert.automaticEffects.initiativeBonus, 5);
  assert.equal(tough.automaticEffects.maxHpPerLevelBonus, 2);
  assert.ok(resilient.abilityScoreIncrease.options.includes("constitution"));
  assert.ok(getFeatEligibilityReasons(heavyArmorMaster, { armorProficiencies: ["Armaduras leves"] }).length > 0);
  assert.deepEqual(getFeatEligibilityReasons(heavyArmorMaster, { armorProficiencies: ["Armaduras pesadas"] }), []);
  assert.ok(getFeatEligibilityReasons(feats.find((feat) => feat.id === "ritual-caster"), {
    abilityScores: { intelligence: 12, wisdom: 12 }
  }).length > 0);
  assert.deepEqual(getFeatEligibilityReasons(feats.find((feat) => feat.id === "ritual-caster"), {
    abilityScores: { intelligence: 13, wisdom: 10 }
  }), []);
});

test("editor apresenta seleção de talentos com descrição, requisito e atributo opcional", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /Escolha o talento/);
  assert.match(app, /feat-choice-detail/);
  assert.match(app, /featAbilityId/);
  assert.match(app, /getFeatEligibilityReasons/);
  assert.doesNotMatch(app, /Digite o nome do talento escolhido/);
  assert.match(app, /getFeatAutomaticBonus\("maxHpPerLevelBonus", level\)/);
  assert.match(app, /getFeatAutomaticBonus\("initiativeBonus"/);
  assert.match(app, /const selectedFeats = Object.entries\(character\.advancementChoices/);
  assert.match(app, /Talento · /);
});


test("loja registra compra e saldo em uma única atualização sem apagar outras moedas", () => {
  const character = { id: "c1", gold: 100, currency: { gp: 100, sp: 12, cp: 5 }, inventory: [], shopTransactions: [] };
  const item = { id: "rope", name: "Corda", priceGp: 1, weight: 10 };
  const updated = purchaseShopItem(character, item, 3, 1, {
    transactionId: "tx-1", now: "2026-12-14T03:00:00.000Z",
    addToInventory: (current, pricedItem, quantity) => ({
      ...current, inventory: [...current.inventory, { itemId: pricedItem.id, name: pricedItem.name, quantity }]
    })
  });
  assert.equal(updated.currency.gp, 97);
  assert.equal(updated.currency.sp, 12);
  assert.equal(updated.currency.cp, 5);
  assert.equal(updated.inventory[0].quantity, 3);
  assert.equal(updated.shopTransactions[0].total, 3);
  assert.equal(updated.shopTransactions[0].priceSource, "catalog");
  assert.equal(character.currency.gp, 100);
  assert.throws(() => purchaseShopItem(character, item, 101, 1, { addToInventory: () => ({}) }), /Ouro insuficiente/);
  assert.throws(() => purchaseShopItem(character, item, 0, 1, { addToInventory: () => ({}) }), /Quantidade inválida/);
  assert.throws(() => purchaseShopItem(character, item, 1, 0, { addToInventory: () => ({}) }), /preço unitário/);
});

test("ajuste de saldo do Mestre preserva moedas e registra auditoria da alteração", () => {
  const character = { currency: { gp: 15, pp: 2, sp: 4 }, gold: 15 };
  const updated = setShopGoldBalance(character, 2000, {
    transactionId: "gm-1", now: "2026-12-14T03:10:00.000Z"
  });
  assert.equal(updated.currency.gp, 2000);
  assert.equal(updated.currency.pp, 2);
  assert.equal(updated.currency.sp, 4);
  assert.equal(updated.shopTransactions[0].previousBalance, 15);
  assert.equal(updated.shopTransactions[0].newBalance, 2000);
  assert.equal(updated.shopTransactions[0].delta, 1985);
  assert.equal(character.currency.gp, 15);
  assert.throws(() => setShopGoldBalance(character, -1), /saldo deve ser/);
});


test("catálogo e loja apresentam montarias e veículos como categorias próprias", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(catalog.entries.some(item => item.category === "mount" && item.id === "riding-horse"));
  assert.ok(catalog.entries.some(item => item.category === "vehicle" && item.id === "rowboat"));
  assert.match(app, /id:"mount", emoji:"🐎"/);
  assert.match(app, /id:"vehicle", emoji:"🛞"/);
  assert.match(html, /<option value="mount">Montarias<\/option>/);
  assert.match(html, /<option value="vehicle">Veículos<\/option>/);
});


test("requisitos das invocações de Rajada Mística exigem conhecer a magia correspondente", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  assert.ok(spells.entries.some(spell => spell.id === "eldritch-blast"));
  for (const id of [
    "warlock-invocation-agonizing-blast",
    "warlock-invocation-eldritch-spear",
    "warlock-invocation-repelling-blast",
    "warlock-invocation-grasp-of-hadar",
    "warlock-invocation-lance-of-lethargy"
  ]) {
    const invocation = features.entries.find(entry => entry.id === id);
    assert.ok(invocation, id + " ausente");
    assert.ok(invocation.requiresSpellIds.includes("eldritch-blast"), id + " sem requisito de Rajada Mística");
  }
});

test("Invocações Místicas já escolhidas saem das opções futuras e requisitos pendentes ficam identificados", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const catalog = features.filter((entry) => entry.featureType === "warlock-invocation");
  const prior = { 2: { invocationIds: ["warlock-invocation-agonizing-blast", "warlock-invocation-devils-sight"] } };
  const priorIds = getKnownWarlockInvocationIdsBeforeLevel(prior, 5);
  assert.deepEqual([...priorIds].sort(), ["warlock-invocation-agonizing-blast", "warlock-invocation-devils-sight"].sort());
  const options = getWarlockInvocationOptions(catalog, {
    warlockLevel: 5,
    pactBoon: "",
    selectedSpellIds: [],
    knownInvocationIds: priorIds
  }, priorIds);
  assert.ok(!options.some((row) => row.invocation.id === "warlock-invocation-agonizing-blast"));
  const agonizing = catalog.find((entry) => entry.id === "warlock-invocation-agonizing-blast");
  const blocked = getWarlockInvocationOptions([agonizing], {
    warlockLevel: 2,
    selectedSpellIds: [],
    spellCatalog: [{ id: "eldritch-blast", name: "Rajada Mística" }],
    knownInvocationIds: []
  });
  assert.equal(blocked[0].available, false);
  assert.ok(blocked[0].reasons.some((reason) => /Rajada Mística/.test(reason)));
  const repelling = catalog.find((entry) => entry.id === "warlock-invocation-repelling-blast");
  const afterLearningBlast = getWarlockInvocationOptions(
    [agonizing, catalog.find((entry) => entry.id === "warlock-invocation-eldritch-spear"), repelling],
    { warlockLevel: 2, selectedSpellIds: ["eldritch-blast"], knownInvocationIds: [] }
  );
  assert.ok(afterLearningBlast.every((row) => row.available));
  assert.match(agonizing.description, /modificador de Carisma/);
  assert.match(catalog.find((entry) => entry.id === "warlock-invocation-eldritch-spear").description, /300 pés \(90 m\)/);
  assert.match(repelling.description, /10 pés \(3 m\)/);
});

test("Dádiva do Pacto do Bruxo é liberada no nível 3 e Caminho da Magia Selvagem é o caminho bárbaro de Tasha", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8"));
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const warlock = classes.entries.find(entry => entry.id === "warlock");
  const boon = warlock.levels.find(entry => entry.level === 3).choices.find(choice => choice.choiceKey === "pactBoon");
  assert.ok(boon.options.some(option => option.id === "pact-of-blade"));
  assert.ok(boon.options.some(option => option.id === "pact-of-chain"));
  assert.ok(boon.options.some(option => option.id === "pact-of-tome"));
  assert.ok(boon.options.some(option => option.id === "pact-of-talisman" && /Tasha/i.test(option.description)));
  const wild = subclasses.entries.find(entry => entry.id === "wild-magic-barbarian");
  assert.equal(wild.classId, "barbarian");
  assert.equal(wild.selectionLevel, 3);
  assert.deepEqual(wild.levels.map(entry => entry.level), [3, 6, 10, 14]);
});
