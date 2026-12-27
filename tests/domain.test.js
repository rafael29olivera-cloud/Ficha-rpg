
import { getMetamagicMilestones, getKnownMetamagicIds, validateMetamagicSelections } from "../assets/js/domain/metamagic.js";
import { rollWildMagicD20, rollWildMagicTable } from "../assets/js/domain/wild-magic.js";
import { getWarlockInvocationMilestones, getKnownWarlockInvocationIds, getWarlockInvocationIdsBeforeLevel, getWarlockInvocationEligibilityReasons, isWarlockInvocationEligible, validateWarlockInvocationSelections, hasWarlockInvocation, hasWarlockPactBoon, setWarlockPactWeapon, getWarlockPactWeaponAttackCount, getHexbladeCurseBonuses, getLifedrinkerDamageBonus } from "../assets/js/domain/warlock.js";
import test from "node:test";
import assert from "node:assert/strict";
import { getAbilityModifier, isValidAbilityScore } from "../assets/js/domain/abilities.js";
import { rollD20Test, rollAttack, parseDamageFormula, rollDamageFormula, rollWeaponDamageSequence } from "../assets/js/domain/combat.js";
import { buildResourceState, resolveResourceMaximum, spendResource, completeShortRest, completeLongRest, restoreSpellSlots, getHitDiceState, rollHitDice, spendSpellSlot, applyDamageToCharacter, applyHealingToCharacter } from "../assets/js/domain/resources.js";
import { getProficiencyBonus, getUnlockedClassFeatureIds, getAvailableClassChoices } from "../assets/js/domain/progression.js";
import { getFeatEligibilityReasons } from "../assets/js/domain/feats.js";
import { getSpellcastingStats, getSpellsForCharacter, getAvailableSpellSlotLevels, getFormulaAtCastLevel, parseDiceFormula, getSpellEffectPlans, getSpellSlotsForCharacterLevel, getSpellSelectionLimits, getCharacterSpellRule, getCharacterSpellSelection, getSpellQuickSummary } from "../assets/js/domain/spells.js";
import { isArmorProficient, isArmorAllowedForClass, isWeaponProficient, getPermittedArmor, getCarryingCapacity, calculateCarriedWeight, getEncumbrance, calculateArmorClass, getContainerLoad, getBagOfHoldingUsage, addEquipmentToInventory, equipInventoryItem, removeInventoryQuantity, sellInventoryItem } from "../assets/js/domain/equipment.js";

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
  assert.equal(subclasses.entries.length, 117);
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

test("catálogo reúne 480 magias e identifica corretamente as fontes do PHB e de Xanathar", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  assert.equal(catalog.entries.length, 480);
  assert.equal(new Set(catalog.entries.map((spell) => spell.id)).size, 480);
  assert.deepEqual(
    Object.fromEntries(Array.from({ length: 10 }, (_, level) => [level, catalog.entries.filter((spell) => spell.level === level).length])),
    { 0: 44, 1: 75, 2: 74, 3: 67, 4: 53, 5: 61, 6: 44, 7: 25, 8: 19, 9: 18 }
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
  assert.equal(catalog.sources.find((source) => source.name === "Player\u0027s Handbook 2014").count, 50);
});


test("Arcanos Místicos oferecem todas as magias de Bruxo dos círculos 6º a 9º", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const expected = {
    6: ["arcane-gate","circle-of-death","conjure-fey","create-undead","eyebite","flesh-to-stone","investitureofflame","investitureofice","investitureofstone","investitureofwind","mass-suggestion","mentalprison","scatter","soulcage","summonfiend","tashasotherworldlyguise","true-seeing"],
    7: ["crownofstars","dreamoftheblueveil","etherealness","finger-of-death","forcecage","plane-shift","powerwordpain"],
    8: ["demiplane","dominate-monster","feeblemind","glibness","maddeningdarkness","power-word-stun"],
    9: ["astral-projection","bladeofdisaster","foresight","imprisonment","gate","power-word-kill","psychicscream","true-polymorph","weird"]
  };
  for (const [levelText, expectedIds] of Object.entries(expected)) {
    const level = Number(levelText);
    const actualIds = catalog.entries
      .filter((spell) => spell.level === level && (spell.classes || []).includes("warlock"))
      .map((spell) => spell.id)
      .sort();
    assert.deepEqual(actualIds, expectedIds.slice().sort(), "opções de Arcano Místico de " + level + "º círculo");
  }
  assert.ok(catalog.entries.find((spell) => spell.id === "gate").classes.includes("warlock"));
  assert.ok(catalog.entries.find((spell) => spell.id === "weird").classes.includes("warlock"));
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
  assert.equal(catalog.entries.filter((spell) => spell.localized).length, 479);
  assert.equal(catalog.entries.find((spell) => spell.id === "clone").localized, false);
});

test("catálogo de magias inclui lista do Artífice e não inventa magias para classes não incluídas no SRD", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  assert.ok(catalog.entries.filter((spell) => spell.classes.includes("artificer")).length >= 90);
  assert.ok(catalog.entries.some((spell) => spell.id === "thorn-whip" && spell.classes.includes("artificer")));
  assert.ok(catalog.entries.some((spell) => spell.id === "absorb-elements" && spell.classes.includes("artificer")));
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
  assert.equal(spells.entries.length, 480);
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

test("criador separa pacote de classe, pacote de antecedente e modo de compra por ouro", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="class-starting-equipment-list"/);
  assert.match(html, /value="standard"/);
  assert.match(html, /value="gold"/);
  assert.ok(app.includes("function syncClassStartingEquipmentDraft()"));
  assert.ok(app.includes("function syncBackgroundEquipmentDraft()"));
  assert.ok(app.includes("classEquipmentSelections: JSON.parse(JSON.stringify(classEquipmentSelections))"));
  assert.ok(app.includes("classEquipmentGenerated: false"));
  assert.ok(app.includes('equipmentMode: "gold"'));
  assert.ok(app.includes("mustCompleteClassEquipment"));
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

test("criador separa pacote de classe, pacote de antecedente e modo de compra com ouro", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="class-starting-equipment-list"/);
  assert.match(html, /value="standard"/);
  assert.match(html, /value="gold"/);
  assert.ok(app.includes("function syncClassStartingEquipmentDraft()"));
  assert.ok(app.includes("function syncBackgroundEquipmentDraft()"));
  assert.ok(app.includes("classEquipmentSelections: JSON.parse(JSON.stringify(classEquipmentSelections))"));
  assert.ok(app.includes("mustCompleteClassEquipment"));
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

  assert.deepEqual(steps, ["identity", "class", "ecadia", "attributes", "skills", "equipment", "review"]);
  assert.match(html, /id="editor-previous-step"/);
  assert.match(html, /id="editor-next-step"/);
  assert.match(html, /data-editor-step="ecadia" hidden/);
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
  assert.equal(subclasses.entries.length, 117);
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

test("loja filtra por categoria, raridade e proficiência e mostra detalhes do item", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  for (const id of ["game-shop-categories","game-shop-category","game-shop-family","game-shop-rarity","game-shop-usable-only","game-shop-item-preview","game-shop-results","equipment-only-proficient","equipment-item-preview"]) {
    assert.match(html,new RegExp('id="'+id+'"'));
  }
  assert.match(html,/id="game-shop-usable-only" type="checkbox"/);
  assert.match(html,/id="equipment-only-proficient" type="checkbox"/);
  assert.match(app,/function getEquipmentProficiencyStatus/);
  assert.match(app,/function renderEquipmentItemPreview/);
  assert.match(app,/function renderGameShopPicker/);
  assert.match(app,/function renderGameShopCategoryButtons/);
  assert.match(app,/GAME_SHOP_FAMILIES/);
  assert.match(app,/function getEquipmentCardDetails/);
  assert.match(app,/Dano base:/);
  assert.match(app,/Ao acertar, some o modificador do atributo usado no ataque/);
  assert.match(app,/game\.shopResults\.append\(card\)/);
  assert.match(app,/game-shop-item-card/);
  assert.match(app,/const total = Math\.round\(price \* quantity \* 100\) \/ 100/);
  assert.match(app,/Proficiente/);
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

test("a loja do jogo mostra situação de proficiência e resumo de preço antes da compra", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(app,/game\.shopUsableOnly\.checked/);
  assert.match(app,/getEquipmentProficiencyStatus\(item, equipmentClass\)/);
  assert.match(app,/Ouro insuficiente/);
  assert.match(app,/unitPrice <= 0/);
  assert.match(html,/id="game-shop-item-preview"/);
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


test("Metamagias 2014 explicam restrição de Acelerada e elegibilidade de Geminada", async () => {
  const classes=JSON.parse(await readFile(new URL("../data/classes.json",import.meta.url),"utf8"));
  const sorcerer=classes.entries.find(x=>x.id==="sorcerer");
  const options=sorcerer.levels.flatMap(level=>(level.choices||[])
    .filter(choice=>choice.type==="metamagic-choice")
    .flatMap(choice=>choice.options||[]));
  const quickened=options.find(option=>option.id==="quickened-spell");
  const twinned=options.find(option=>option.id==="twinned-spell");
  assert.match(quickened.description,/não pode conjurar outra magia/i);
  assert.match(twinned.description,/incapaz de atingir mais de uma criatura/i);
  assert.match(twinned.description,/1 ponto para truque/i);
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
  assert.match(surge.description,/uma vez por turno/i);
  assert.match(surge.wildMagicTable.find(row=>row.min===41).description,/vaso se quebra/i);
  assert.match(surge.wildMagicTable.find(row=>row.min===69).description,/Todas as criaturas/i);
  assert.doesNotMatch(surge.wildMagicTable.find(row=>row.min===69).description,/escolhidas/i);
  assert.match(surge.wildMagicTable.find(row=>row.min===95).description,/todas as criaturas/i);
  assert.match(features.entries.find(x=>x.id==="wild-magic-level-18").description,/dado adicional/i);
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
  assert.match(wild.wildMagicTable.find(row=>row.min===1).description,/1d12 PV temporários/i);
  assert.doesNotMatch(wild.wildMagicTable.find(row=>row.min===1).description,/nível de bárbaro/i);
  assert.match(wild.wildMagicTable.find(row=>row.min===3).description,/flumph ou pixie/i);
  assert.match(wild.wildMagicTable.find(row=>row.min===4).description,/6 m e longo de 18 m/i);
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
  assert.ok(app.includes('catalogs.features.find(entry => entry.id === "wild-magic-barbarian-supp-01")'));
  assert.match(app,/wild-magic-table-details/);
  assert.match(app,/Rolar agora a tabela d100/);
  assert.match(app,/Usar Curvar a Sorte · gastar 2 PF/);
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


test("loja identifica categorias com emojis e mostra propriedades e empunhadura das armas", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  for (const id of ["shield","armor","weapon","consumable","magic-item"]) {
    assert.match(html,new RegExp('value="' + id + '">'));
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

test("compra da loja calcula PO, impede saldo negativo e adiciona ao inventário de edição", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(app,/const total = Math\.round\(unitPrice \* quantity \* 100\) \/ 100/);
  assert.match(app,/if \(total > balance\)/);
  assert.match(app,/addEquipmentToInventory\(\{ inventory: equipmentDraft \}/);
  assert.match(app,/equipmentDraft = added\.inventory/);
  assert.match(app,/startingGoldInput\.value = String\(Math\.round\(\(inputGold-spentFromInput\)\*100\)\/100\)/);
  assert.match(app,/Salve o personagem para confirmar a compra/);
  assert.match(app,/function addEarnedGold/);
  assert.match(html,/id="game-shop-result"/);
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

test("Artífice tem lista de magias própria e descrições operacionais das características", async () => {
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8")).entries;
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8")).entries;
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const rules = JSON.parse(await readFile(new URL("../data/spellcasting-rules.json", import.meta.url), "utf8")).entries;
  const artificer = classes.find((entry) => entry.id === "artificer");
  const artificerSpells = spells.filter((spell) => (spell.classes || []).includes("artificer"));
  const rule = rules.find((entry) => entry.id === "artificer");
  assert.equal(artificer.spellcasting.ability, "intelligence");
  assert.equal(rule.mode, "prepared");
  assert.ok(artificerSpells.length >= 80);
  assert.ok(artificerSpells.some((spell) => spell.level === 0));
  assert.ok(artificerSpells.some((spell) => spell.level === 5));
  assert.match(features.find((entry) => entry.id === "artificer-level-2").description, /objeto não mágico/);
  assert.match(features.find((entry) => entry.id === "artificer-level-11").description, /UMA magia/);
  assert.match(features.find((entry) => entry.id === "artificer-level-11").description, /2 × seu modificador de Inteligência/);
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /Lista do Artífice/);
  assert.match(app, /characterClass.id === "artificer" && eligibleSpells.length === 0/);
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf('id="game-shop-categories"') < html.indexOf('data-editor-step-panel="review"'));
  assert.ok(html.indexOf('id="game-inventory-list"') > html.indexOf('data-game-panel="equipment"'));
  assert.match(app, /function buyGameItem/);
  assert.match(app, /equipmentDraft = added.inventory/);
  assert.match(app, /function getEquippedWeaponProfile/);
  assert.match(app, /toggleItemAttunement/);
});


test("editor de equipamentos usa somente a loja para compras, saldo recarregável e inventário comprado", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(html, /id="game-shop-gold-balance"/);
  assert.match(html, /id="game-shop-gold-add-amount"/);
  assert.match(html, /id="game-shop-gold-add-button"/);
  assert.match(html, /<summary>Pacote inicial da classe<\/summary>/);
  assert.match(html, /<details class="editor-disclosure" open hidden>\s*<summary>Pacote inicial da classe/);
  assert.match(html, /<details class="editor-disclosure" hidden>\s*<summary>Buscar itens no catálogo/);
  assert.match(html, /<summary>Inventário comprado<\/summary>/);
  assert.match(app, /function addShopGold\(\)/);
  assert.match(app, /startingGoldInput\.value = String\(nextBalance\)/);
  assert.match(app, /if \(total > balance\)/);
  assert.match(app, /const inventory = \[\.\.\.equipmentDraft\]/);
  assert.match(app, /shopGoldAddButton\.addEventListener\("click", addShopGold\)/);
  assert.match(app, /equipmentStartMode\.value = "gold"/);
});


test("invocações do Bruxo ficam visíveis mas bloqueadas até cumprir todos os pré-requisitos", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries
    .filter((entry) => entry.featureType === "warlock-invocation");
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const byId = (id) => features.find((entry) => entry.id === "warlock-invocation-" + id);
  for (const id of ["agonizing-blast", "repelling-blast", "eldritch-spear"]) {
    assert.deepEqual(byId(id).requiresSpellIds, ["eldritch-blast"]);
    assert.match(getWarlockInvocationEligibilityReasons(byId(id), {
      warlockLevel: 2, selectedSpellIds: [],
      spellCatalog: [{ id: "eldritch-blast", name: "Rajada Mística" }]
    }, features).join(" "), /Rajada Mística/);
    assert.equal(isWarlockInvocationEligible(byId(id), {
      warlockLevel: 2, selectedSpellIds: ["eldritch-blast"]
    }), true);
  }
  assert.match(app, /getWarlockInvocationEligibilityReasons/);
  assert.ok(app.includes("option.disabled = reasons.length > 0"));
});

test("invocação já escolhida em nível anterior não pode ser escolhida novamente", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries
    .filter((entry) => entry.featureType === "warlock-invocation");
  const invocation = features.find((entry) => entry.id === "warlock-invocation-devils-sight");
  const reasons = getWarlockInvocationEligibilityReasons(invocation, {
    warlockLevel: 5, knownInvocationIds: [invocation.id]
  }, features);
  assert.ok(reasons.some((reason) => /nível anterior/.test(reason)));
  assert.equal(isWarlockInvocationEligible(invocation, {
    warlockLevel: 5, knownInvocationIds: [invocation.id]
  }), false);
});


test("auditoria das invocações do Bruxo confirma catálogo 2014, nomes, efeitos e pré-requisitos", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const invocations = features.filter((entry) => entry.featureType === "warlock-invocation");
  const byId = (id) => invocations.find((entry) => entry.id === "warlock-invocation-" + id);
  const sourceCounts = Object.fromEntries(
    ["Player's Handbook 2014", "Xanathar's Guide to Everything", "Tasha's Cauldron of Everything"]
      .map((source) => [source, invocations.filter((entry) => entry.source === source).length])
  );

  assert.equal(invocations.length, 54);
  assert.deepEqual(sourceCounts, {
    "Player's Handbook 2014": 32,
    "Xanathar's Guide to Everything": 14,
    "Tasha's Cauldron of Everything": 8
  });

  const agonizing = byId("agonizing-blast");
  const repelling = byId("repelling-blast");
  const spear = byId("eldritch-spear");
  assert.equal(agonizing.name, "Explosão Agonizante");
  assert.equal(repelling.name, "Explosão Repulsiva");
  assert.equal(spear.name, "Lança Mística");
  for (const invocation of [agonizing, repelling, spear]) {
    assert.equal(invocation.prerequisites.minWarlockLevel, 2);
    assert.deepEqual(invocation.requiresSpellIds, ["eldritch-blast"]);
    assert.match(invocation.description, /Rajada Mística/);
  }
  assert.match(agonizing.description, /modificador de Carisma/);
  assert.match(repelling.description, /3 metros/);
  assert.match(spear.description, /90 metros/);

  const whispers = byId("bewitching-whispers");
  assert.equal(whispers.prerequisites.minWarlockLevel, 7);
  assert.equal(whispers.requiresSpellIds, undefined);
  assert.match(whispers.description, /não precisa conhecer Compulsão/i);

  assert.match(byId("gaze-of-two-minds").description, /cego e surdo/);
  assert.doesNotMatch(byId("gaze-of-two-minds").description, /concentração/i);
  assert.match(byId("voice-of-the-chain-master").description, /mesmo plano/);
  assert.doesNotMatch(byId("voice-of-the-chain-master").description, /conjurar através/i);
  assert.match(byId("lifedrinker").description, /mínimo de 1/);
  assert.match(byId("eldritch-smite").description, /1d8 por nível/);
  assert.match(byId("maddening-hex").description, /mínimo 1/);
  assert.match(byId("tomb-of-levistus").description, /10 pontos de vida temporários por nível/);
});

test("pré-requisito de outra invocação bloqueia a escolha e duplicatas no mesmo nível são rejeitadas", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries
    .filter((entry) => entry.featureType === "warlock-invocation");
  const classes = JSON.parse(await readFile(new URL("../data/classes.json", import.meta.url), "utf8")).entries;
  const required = features.find((entry) => entry.id === "warlock-invocation-devils-sight");
  const dependent = {
    id: "warlock-invocation-test-dependent",
    name: "Invocação Dependente de Teste",
    featureType: "warlock-invocation",
    prerequisites: { minWarlockLevel: 5, requiresInvocationIds: [required.id] }
  };
  const lockedReasons = getWarlockInvocationEligibilityReasons(dependent, {
    warlockLevel: 5,
    knownInvocationIds: []
  }, features);
  assert.match(lockedReasons.join(" "), /Visão do Diabo/);
  assert.equal(isWarlockInvocationEligible(dependent, {
    warlockLevel: 5,
    knownInvocationIds: [required.id]
  }), true);

  const warlock = classes.find((entry) => entry.id === "warlock");
  const duplicateAtSameMilestone = validateWarlockInvocationSelections(
    warlock,
    2,
    { 2: { invocationIds: [required.id, required.id] } },
    features
  );
  assert.equal(duplicateAtSameMilestone.valid, false);
  assert.ok(duplicateAtSameMilestone.errors.some((error) => error.type === "duplicate"));
});


test("Pacto da Lâmina permite marcar uma arma única e ativa Lâmina Sedenta nela", () => {
  const character = {
    classId: "warlock",
    level: 12,
    advancementChoices: {
      3: { featureChoices: { "warlock-pact-boon": "pact-of-blade" } }
    },
    invocationIds: ["warlock-invocation-thirsting-blade"],
    inventory: [
      { instanceId: "sword", name: "Espada longa", category: "weapon", equipped: true },
      { instanceId: "axe", name: "Machado grande", category: "weapon", equipped: true }
    ],
    attackProfile: { name: "Espada longa", itemInstanceId: "sword" },
    lastAttack: { name: "ataque antigo" }
  };
  assert.equal(hasWarlockPactBoon(character), true);
  const swordMarked = setWarlockPactWeapon(character, "sword");
  assert.equal(swordMarked.inventory.find((entry) => entry.instanceId === "sword").pactWeapon, true);
  assert.equal(swordMarked.inventory.find((entry) => entry.instanceId === "axe").pactWeapon, false);
  assert.equal(swordMarked.attackProfile.itemInstanceId, "sword");
  assert.equal(swordMarked.lastAttack, null);
  assert.equal(getWarlockPactWeaponAttackCount(swordMarked, { pactWeapon: true }), 2);
  assert.equal(getWarlockPactWeaponAttackCount(swordMarked, { pactWeapon: false }), 1);

  const axeMarked = setWarlockPactWeapon(swordMarked, "axe");
  assert.equal(axeMarked.inventory.find((entry) => entry.instanceId === "sword").pactWeapon, false);
  assert.equal(axeMarked.inventory.find((entry) => entry.instanceId === "axe").pactWeapon, true);
  assert.equal(axeMarked.attackProfile.itemInstanceId, "axe");
  assert.equal(getWarlockPactWeaponAttackCount(
    { ...axeMarked, invocationIds: [] }, { pactWeapon: true }
  ), 1);
  assert.throws(() => setWarlockPactWeapon(character, "missing"), /não está no inventário/);
  assert.throws(() => setWarlockPactWeapon({
    ...character,
    advancementChoices: { 3: { featureChoices: { "warlock-pact-boon": "pact-of-tome" } } }
  }, "sword"), /Pacto da Lâmina/);
  assert.equal(hasWarlockPactBoon({ ...character, classId: "fighter" }), false);
});

test("Lâmina Maldita, Guerreiro Hex e Bebedor de Vida aplicam seus bônus ao alvo correto", () => {
  const character = {
    classId:"warlock",
    subclassId:"hexblade",
    level:12,
    proficiencyBonus:4,
    abilityScores:{charisma:18},
    invocationIds:["warlock-invocation-lifedrinker"],
    activeHexbladeCurse:{targetName:"Orc Chefe",expiresAt:"2099-01-01T00:00:00.000Z"}
  };
  assert.deepEqual(getHexbladeCurseBonuses(character,"orc chefe",Date.parse("2026-01-01T00:00:00Z")),{
    active:true,damageBonus:4,criticalThreshold:19
  });
  assert.deepEqual(getHexbladeCurseBonuses(character,"outro orc",Date.parse("2026-01-01T00:00:00Z")),{
    active:false,damageBonus:0,criticalThreshold:20
  });
  assert.deepEqual(getHexbladeCurseBonuses(character,"Orc Chefe",Date.parse("2100-01-01T00:00:00Z")),{
    active:false,damageBonus:0,criticalThreshold:20
  });
  assert.equal(getLifedrinkerDamageBonus(character,{pactWeapon:true}),4);
  assert.equal(getLifedrinkerDamageBonus(character,{pactWeapon:false}),0);
  assert.equal(hasWarlockInvocation(character,"lifedrinker"),true);
  assert.equal(getLifedrinkerDamageBonus({...character,abilityScores:{charisma:8}},{pactWeapon:true}),1);
});

test("Maldições Enlouquecedora e Implacável aceitam Hex ou a característica de Maldição da Lâmina Maldita", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  for (const id of ["maddening-hex","relentless-hex"]) {
    const invocation = features.find((entry) => entry.invocationId === id);
    assert.deepEqual(invocation.prerequisites.requiresAnySpellIds,["hex"]);
    assert.deepEqual(invocation.prerequisites.requiresAnyFeatureIds,["hexblade-level-1"]);
    assert.equal(invocation.prerequisites.requiresSubclassIds,undefined);
  }
  assert.match(app,/availableFeatureIds/);
});

test("catálogo de itens mágicos foi expandido com fontes, famílias, botas, anéis e cinturões", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const entries = catalog.entries;
  const byId = (id) => entries.find((item) => item.id === id);
  assert.ok(entries.length >= 420);
  assert.ok(entries.filter((item) => item.magic).length >= 190);
  assert.ok(entries.filter((item) => item.category === "consumable").length >= 40);
  assert.equal(entries.length, new Set(entries.map((item) => item.id)).size, "IDs de itens não podem se repetir");
  assert.ok(entries.some((item) => item.source === "Xanathar's Guide to Everything"));
  assert.ok(entries.some((item) => item.source === "Tasha's Cauldron of Everything"));
  assert.ok(entries.some((item) => item.source === "Dungeon Master's Guide 2014"));

  for (const id of [
    "ring-jumping","ring-ram","boots-elvenkind","boots-striding-springing",
    "boots-speed","belt-giant-strength-hill","belt-giant-strength-storm",
    "potion-climbing","potion-fire-breath","potion-resistance",
    "cloak-billowing","moon-touched-sword","tasha-all-purpose-tool-1",
    "tasha-illuminators-tattoo"
  ]) assert.ok(byId(id), "Item ausente: " + id);

  assert.equal(byId("ring-jumping").attunement, true);
  assert.match(byId("ring-jumping").description, /Salto/);
  assert.equal(byId("ring-ram").attunement, true);
  assert.match(byId("ring-ram").description, /3 cargas/);
  assert.match(byId("ring-ram").description, /\+7/);
  assert.match(byId("ring-ram").description, /2d10/);
  assert.match(byId("boots-elvenkind").description, /som|silenc/i);
  assert.match(byId("boots-striding-springing").description, /três vezes/);
  assert.equal(byId("belt-giant-strength-storm").setStrength, 29);
  assert.match(byId("potion-climbing").description, /1 hora/);
  assert.equal(byId("potion-climbing").consumable, true);
  assert.ok(byId("cloak-billowing").description);
});

test("armas, armaduras e escudos mágicos mostram bônus +1, +2 e +3 e afetam a CA", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const byId = (id) => catalog.entries.find((item) => item.id === id);
  const sword = byId("sword-plus-one");
  assert.equal(sword.category, "weapon");
  assert.equal(sword.attackBonus, 1);
  assert.equal(sword.damageBonus, 1);
  for (const bonus of [2,3]) {
    assert.equal(byId("magic-longsword-plus-" + bonus).attackBonus, bonus);
    assert.equal(byId("magic-longsword-plus-" + bonus).damageBonus, bonus);
  }
  for (const bonus of [1,2,3]) {
    assert.equal(byId("plate-armor-magic-plus-" + bonus).magicAcBonus, bonus);
    assert.equal(byId("shield-magic-plus-" + bonus).acBonus, 2 + bonus);
  }
  const fighter = { id: "fighter" };
  const armorOnly = calculateArmorClass({
    abilityScores: { dexterity: 10 },
    inventory: [{ instanceId: "plate-plus-one", itemId: "plate-armor-magic-plus-1", equipped: true }]
  }, catalog.entries, fighter);
  assert.equal(armorOnly.value, 19);
  const shieldAndArmor = calculateArmorClass({
    abilityScores: { dexterity: 10 },
    inventory: [
      { instanceId: "plate", itemId: "plate-armor", equipped: true },
      { instanceId: "shield-plus-two", itemId: "shield-magic-plus-2", equipped: true }
    ]
  }, catalog.entries, fighter);
  assert.equal(shieldAndArmor.value, 22);
});

test("anéis mágicos podem ocupar dedos diferentes sem desequipar uns aos outros", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const character = { inventory: [
    { instanceId: "jump-ring", itemId: "ring-jumping", equipped: true },
    { instanceId: "ram-ring", itemId: "ring-ram", equipped: false }
  ] };
  const updated = equipInventoryItem(character, "ram-ring", catalog.entries);
  assert.equal(updated.inventory.find((item) => item.instanceId === "jump-ring").equipped, true);
  assert.equal(updated.inventory.find((item) => item.instanceId === "ram-ring").equipped, true);
});

test("loja separa poções, óleos, elixires, anéis, botas e cinturões e aplica bônus de arma mágica", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /label:"Outras poções mágicas"/);
  assert.match(app, /label:"Óleos mágicos"/);
  assert.match(app, /label:"Elixires"/);
  assert.match(app, /label:"Botas e calçados"/);
  assert.match(app, /label:"Anéis"/);
  assert.match(app, /label:"Cinturões"/);
  assert.match(app, /family === "potion"/);
  assert.match(app, /itemAttackBonus/);
  assert.match(app, /itemDamageBonus/);
  assert.match(app, /function useGeneralConsumable/);
  assert.match(app, /item.priceNote/);
  assert.match(app, /item.englishName/);
});


test("catálogo amplia bônus mágicos para armas e armaduras de várias categorias", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const entries = catalog.entries;
  assert.ok(entries.length >= 570);
  assert.ok(entries.filter((item) => item.magic).length >= 340);
  const baseWeapons = entries.filter((item) => item.category === "weapon" && !item.magic && ["D&D 5e 2014", "Player's Handbook 2014"].includes(item.source));
  for (const base of baseWeapons) {
    if (base.id === "net") continue; // A rede não possui dado de dano.
    for (const bonus of [1,2,3]) {
      const expectedId = base.id === "longsword" && bonus === 1
        ? "sword-plus-one"
        : "magic-" + base.id + "-plus-" + bonus;
      const variant = entries.find((item) => item.id === expectedId);
      assert.ok(variant, "Variante mágica ausente: " + expectedId);
      assert.equal(variant.attackBonus, bonus);
      assert.equal(variant.damageBonus, bonus);
    }
  }
  const baseArmors = entries.filter((item) => item.category === "armor" && item.source === "D&D 5e 2014" && !item.magic);
  for (const base of baseArmors) {
    for (const bonus of [1,2,3]) {
      const variant = entries.find((item) => item.id === base.id + "-magic-plus-" + bonus);
      assert.ok(variant, "Variante de armadura mágica ausente: " + base.id + " +" + bonus);
      assert.equal(variant.magicAcBonus, bonus);
    }
  }
});

test("Braceletes de Defesa concedem +2 CA somente sem armadura, escudo e com sintonia", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const bracers = catalog.entries.find((item) => item.id === "bracers-defense");
  assert.equal(bracers.attunement, true);
  assert.equal(bracers.acBonus, 2);
  assert.equal(bracers.acBonusRequiresNoArmorOrShield, true);
  const unarmored = calculateArmorClass({
    abilityScores: { dexterity: 10 },
    inventory: [{ instanceId: "bracers", itemId: "bracers-defense", equipped: true, attuned: true }]
  }, catalog.entries, { id: "fighter" });
  assert.equal(unarmored.value, 12);
  const wearingArmor = calculateArmorClass({
    abilityScores: { dexterity: 10 },
    inventory: [
      { instanceId: "plate", itemId: "plate-armor", equipped: true },
      { instanceId: "bracers", itemId: "bracers-defense", equipped: true, attuned: true }
    ]
  }, catalog.entries, { id: "fighter" });
  assert.equal(wearingArmor.value, 18);
});

test("rolagem de dano aplica os bônus em cada acerto e limita Manto e Golpe Místico", () => {
  const calls = [];
  const deterministicRoll = (formula, options = {}) => {
    const parsed = parseDamageFormula(formula, options);
    calls.push({ formula, critical: Boolean(options.critical), counts: parsed.terms.map(term => term.count) });
    const rolls = parsed.terms.map(term => ({
      ...term,
      rolls: Array(term.count).fill(term.sides),
      subtotal: term.count * term.sides * term.sign
    }));
    return {
      formula,
      rolls,
      total: rolls.reduce((sum, term) => sum + term.subtotal, 0) + parsed.flatModifier
    };
  };
  const result = rollWeaponDamageSequence({
    attack: {
      hit: true,
      pactWeapon: true,
      damageFormula: "1d12 + MOD",
      flatDamageBonus: 1,
      hexbladeCurseDamageBonus: 4,
      lifedrinkerDamageBonus: 5,
      attacks: [
        { hit: true, critical: false, damageFormula: "1d12 + MOD" },
        { hit: true, critical: true, damageFormula: "1d12 + MOD" }
      ]
    },
    abilityModifier: 5,
    applyHex: true,
    shroudDamage: 20,
    smiteAttackNumber: 2,
    smiteSlotLevel: 5,
    rollDamage: deterministicRoll
  });
  assert.equal(result.attacks[0].total, 53);
  assert.equal(result.attacks[1].total, 147);
  assert.equal(result.totalDamage, 200);
  assert.equal(result.attacks[0].hexDamage, 6);
  assert.equal(result.attacks[1].hexDamage, 12);
  assert.equal(result.attacks[0].necroticShroud, 20);
  assert.equal(result.attacks[1].necroticShroud, 0);
  assert.equal(result.attacks[0].smiteDamage, 0);
  assert.equal(result.attacks[1].smiteDamage, 96);
  assert.equal(result.shroudApplied, true);
  assert.equal(result.smiteApplied, true);
  assert.ok(calls.some(call => call.formula === "6d8" && call.critical && call.counts[0] === 12));
});

test("rolagem de dano mantém o número original do acerto e aplica Manto no primeiro ataque que acertou", () => {
  const deterministicRoll = (formula, options = {}) => {
    const parsed = parseDamageFormula(formula, options);
    const rolls = parsed.terms.map(term => ({
      ...term,
      rolls: Array(term.count).fill(1),
      subtotal: term.count * term.sign
    }));
    return { formula, rolls, total: rolls.reduce((sum, term) => sum + term.subtotal, 0) + parsed.flatModifier };
  };
  const result = rollWeaponDamageSequence({
    attack: {
      hit: true,
      damageFormula: "1d12 + MOD",
      attacks: [
        { hit: false, critical: false, damageFormula: "1d12 + MOD" },
        { hit: true, critical: false, damageFormula: "1d12 + MOD" }
      ]
    },
    abilityModifier: 5,
    shroudDamage: 20,
    rollDamage: deterministicRoll
  });
  assert.equal(result.attacks.length, 1);
  assert.equal(result.attacks[0].attackNumber, 2);
  assert.equal(result.attacks[0].necroticShroud, 20);
  assert.equal(result.totalDamage, 26);
});


test("auditoria do catálogo cobre itens mágicos oficiais, variantes e fontes de expansão", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const entries = catalog.entries;
  const byEnglish = (name) => entries.find((item) => item.englishName === name);
  const byId = (id) => entries.find((item) => item.id === id);
  assert.ok(entries.length >= 850);
  assert.ok(entries.filter((item) => item.magic).length >= 620);
  assert.equal(entries.length, new Set(entries.map((item) => item.id)).size, "IDs duplicados no catálogo");

  for (const name of [
    "Alchemy Jug","Amulet of the Planes","Animated Shield","Apparatus of the Crab",
    "Berserker Axe","Demon Armor","Dwarven Thrower","Gloves of Swimming and Climbing",
    "Hammer of Thunderbolts","Helm of Brilliance","Helm of Telepathy","Helm of Teleportation",
    "Horn of Blasting","Staff of Charming","Staff of Fire","Staff of Frost","Staff of Healing",
    "Staff of Striking","Staff of Swarming Insects","Staff of the Adder","Staff of the Magi",
    "Staff of the Python","Staff of the Woodlands","Staff of Thunder and Lightning","Staff of Withering",
    "Wand of Binding","Wand of Enemy Detection","Wand of Fear","Wand of Fireballs",
    "Wand of Lightning Bolts","Wand of Magic Detection","Wand of Magic Missiles","Wand of Orcus",
    "Wand of Paralysis","Wand of Polymorph","Wand of Secrets","Wand of Web","Wand of Wonder",
    "Wave","Whelm","Arrow of Slaying"
  ]) assert.ok(byEnglish(name), "Item oficial ausente: " + name);

  assert.equal(entries.filter((item) => item.englishName?.startsWith("Instrument of the Bards")).length, 7);
  assert.equal(entries.filter((item) => item.englishName?.startsWith("Figurine of Wondrous Power")).length, 9);
  assert.equal(entries.filter((item) => item.englishName?.startsWith("Ioun Stone")).length, 14);
  assert.equal(entries.filter((item) => item.englishName?.startsWith("Ring of Elemental Command")).length, 4);
  assert.equal(entries.filter((item) => item.englishName?.startsWith("Horn of Valhalla")).length, 4);
  for (const bonus of [1,2,3]) {
    assert.ok(byId("dmg-rod-of-the-pact-keeper-" + bonus));
    assert.ok(byId("dmg-wand-of-the-war-mage-" + bonus));
  }

  assert.equal(byEnglish("Greater Silver Sword").source, "Mordenkainen's Tome of Foes");
  assert.equal(byEnglish("Infernal Tack").source, "Mordenkainen's Tome of Foes");
  assert.equal(byEnglish("Mind Blade").source, "Volo's Guide to Monsters");
  assert.equal(byEnglish("Mind Carapace Armor").source, "Volo's Guide to Monsters");
  assert.equal(byEnglish("Mind Lash").source, "Volo's Guide to Monsters");
  assert.equal(byEnglish("Shield of Far Sight").source, "Volo's Guide to Monsters");
  assert.equal(byId("dmg-psi-crystal").source, "Icewind Dale: Rime of the Frostmaiden");
});

test("bastão do Guardião do Pacto só beneficia Bruxos sintonizados e equipados", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const rod = catalog.entries.find((item) => item.id === "dmg-rod-of-the-pact-keeper-1");
  assert.deepEqual(rod.requiresClassIds, ["warlock"]);
  assert.equal(rod.attunement, true);
  const character = {
    level: 5,
    abilityScores: { charisma: 18 },
    inventory: [{
      instanceId: "rod",itemId: rod.id,name: rod.name,category: rod.category,
      equipped: true,attuned: true,attunementRequired: true,
      spellAttackBonus: 1,spellSaveDcBonus: 1,requiresClassIds: ["warlock"]
    }]
  };
  const warlock = { id: "warlock", spellcasting: { ability: "charisma", abilityLabel: "Carisma" } };
  const wizard = { id: "wizard", spellcasting: { ability: "intelligence", abilityLabel: "Inteligência" } };
  const withRod = getSpellcastingStats(character, warlock);
  const baseline = getSpellcastingStats({ ...character, inventory: [] }, warlock);
  assert.equal(withRod.attackBonus, baseline.attackBonus + 1);
  assert.equal(withRod.saveDc, baseline.saveDc + 1);
  assert.equal(getSpellcastingStats(character, wizard).attackBonus, 3);
  assert.equal(getSpellcastingStats({
    ...character,
    inventory: [{ ...character.inventory[0], attuned: false }]
  }, warlock).attackBonus, baseline.attackBonus);
  assert.equal(getSpellcastingStats({
    ...character,
    inventory: [{ ...character.inventory[0], equipped: false }]
  }, warlock).attackBonus, baseline.attackBonus);
});

test("focos mágicos de classe aplicam bônus de ataque mágico e CD ao inventário equipado", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const tool = catalog.entries.find((item) => item.id === "tasha-all-purpose-tool-2");
  const wizard = catalog.entries.find((item) => item.id === "tasha-arcane-grimoire-3");
  const inventory = [
    {instanceId:"tool",itemId:tool.id,name:tool.name,category:tool.category,equipped:true,attuned:true,
      attunementRequired:true,spellAttackBonus:2,spellSaveDcBonus:2,requiresClassIds:["artificer"]},
    {instanceId:"grimoire",itemId:wizard.id,name:wizard.name,category:wizard.category,equipped:true,attuned:true,
      attunementRequired:true,spellAttackBonus:3,spellSaveDcBonus:3,requiresClassIds:["wizard"]}
  ];
  const artificer = {id:"artificer",spellcasting:{ability:"intelligence",abilityLabel:"Inteligência"}};
  const mage = {id:"wizard",spellcasting:{ability:"intelligence",abilityLabel:"Inteligência"}};
  const character = {level:5,abilityScores:{intelligence:18},inventory};
  const base = getSpellcastingStats({...character,inventory:[]},artificer);
  const artStats = getSpellcastingStats(character,artificer);
  const wizStats = getSpellcastingStats(character,mage);
  assert.equal(artStats.attackBonus,base.attackBonus+2);
  assert.equal(artStats.saveDc,base.saveDc+2);
  assert.equal(wizStats.attackBonus,base.attackBonus+3);
  assert.equal(wizStats.saveDc,base.saveDc+3);
});

test("Staff of Power concede +2 de CA enquanto estiver equipado e sintonizado", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const staff = catalog.entries.find((item) => item.id === "staff-of-power");
  assert.equal(staff.category,"weapon");
  assert.equal(staff.acBonus,2);
  const character = {
    abilityScores:{dexterity:10},
    inventory:[{instanceId:"staff",itemId:staff.id,equipped:true,attuned:true,attunementRequired:true,acBonus:2}]
  };
  const ac = calculateArmorClass(character,catalog.entries,{id:"wizard"});
  assert.equal(ac.value,12);
});

test("inventário preserva metadados de sintonia e bônus de focos mágicos", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const rod = catalog.entries.find((item) => item.id === "dmg-rod-of-the-pact-keeper-3");
  const character = addEquipmentToInventory({inventory:[]},rod);
  const entry = character.inventory[0];
  assert.equal(entry.spellAttackBonus,3);
  assert.equal(entry.spellSaveDcBonus,3);
  assert.deepEqual(entry.requiresClassIds,["warlock"]);
  assert.equal(entry.attunementRestriction,"Bruxo");
});


test("pedras iônicas e tatuagens mágicas podem coexistir no inventário equipado", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const character = { inventory: [
    {instanceId:"ioun1",itemId:"dmg-ioun-stone-agility",equipped:true},
    {instanceId:"ioun2",itemId:"dmg-ioun-stone-protection",equipped:false},
    {instanceId:"tattoo1",itemId:"tasha-illuminators-tattoo",equipped:true},
    {instanceId:"tattoo2",itemId:"tasha-masquerade-tattoo",equipped:false}
  ] };
  const withSecondStone = equipInventoryItem(character,"ioun2",catalog.entries);
  assert.equal(withSecondStone.inventory.find(x=>x.instanceId==="ioun1").equipped,true);
  assert.equal(withSecondStone.inventory.find(x=>x.instanceId==="ioun2").equipped,true);
  const withSecondTattoo = equipInventoryItem(withSecondStone,"tattoo2",catalog.entries);
  assert.equal(withSecondTattoo.inventory.find(x=>x.instanceId==="tattoo1").equipped,true);
  assert.equal(withSecondTattoo.inventory.find(x=>x.instanceId==="tattoo2").equipped,true);
});

test("armas de Volo só aplicam dano psíquico extra quando o portador está sintonizado", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const inventory = await readFile(new URL("../assets/js/domain/equipment.js", import.meta.url), "utf8");
  const blade = catalog.entries.find(x=>x.englishName==="Mind Blade");
  const lash = catalog.entries.find(x=>x.englishName==="Mind Lash");
  assert.equal(blade.conditionalExtraDamageFormula,"2d6");
  assert.equal(lash.conditionalExtraDamageFormula,"2d4");
  assert.match(lash.description,/CD 15/);
  assert.match(app,/entry\.attuned\s*\?/);
  assert.match(inventory,/conditionalExtraDamageFormula: item\.conditionalExtraDamageFormula/);
});

test("Mordenkainen's Tome of Foes recebe seus dois itens e Infernal Tack tem fonte correta", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const fromMToF = catalog.entries.filter(x=>x.source==="Mordenkainen's Tome of Foes");
  assert.ok(fromMToF.some(x=>x.englishName==="Greater Silver Sword"));
  assert.ok(fromMToF.some(x=>x.englishName==="Infernal Tack"));
  assert.equal(fromMToF.length,2);
  assert.equal(catalog.entries.some(x=>x.source==="Mordenkainen Presents: Monsters of the Multiverse" && x.magic),false);
});

test("Volo inclui as quatro peças mágicas illithid e as adaptações físicas descritas no livro", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/equipment.json", import.meta.url), "utf8"));
  const voloMagic = catalog.entries.filter(x=>x.source==="Volo's Guide to Monsters"&&x.magic);
  const allVolo = catalog.entries.filter(x=>x.source==="Volo's Guide to Monsters");
  assert.equal(voloMagic.length,4);
  assert.ok(allVolo.some(x=>x.englishName==="Flensing Claws"&&!x.magic));
  assert.ok(allVolo.some(x=>x.englishName==="Survival Mantle"&&!x.magic));
  assert.ok(allVolo.some(x=>x.englishName==="Funerary Brain Jar"&&!x.magic));
});


test("invocações já escolhidas em níveis anteriores desaparecem das listas dos níveis seguintes", async () => {
  const choices = {
    2: { invocationIds: ["warlock-invocation-agonizing-blast", "warlock-invocation-devils-sight"] },
    5: { invocationIds: ["warlock-invocation-repelling-blast"] },
    7: { invocationIds: ["warlock-invocation-eldritch-spear"] }
  };
  assert.deepEqual(
    getWarlockInvocationIdsBeforeLevel(choices, 2),
    []
  );
  assert.deepEqual(
    getWarlockInvocationIdsBeforeLevel(choices, 5),
    ["warlock-invocation-agonizing-blast", "warlock-invocation-devils-sight"]
  );
  assert.deepEqual(
    getWarlockInvocationIdsBeforeLevel(choices, 7),
    [
      "warlock-invocation-agonizing-blast",
      "warlock-invocation-devils-sight",
      "warlock-invocation-repelling-blast"
    ]
  );
});

test("aprender Rajada Mística atualiza os pré-requisitos das invocações imediatamente", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8")).entries;
  const eldritchBlast = spells.find((spell) => spell.id === "eldritch-blast");
  assert.equal(eldritchBlast.name, "Rajada Mística");
  const dependent = features.filter((entry) =>
    entry.featureType === "warlock-invocation" && (entry.requiresSpellIds || []).includes("eldritch-blast")
  );
  assert.ok(dependent.length >= 5, "As invocações dependentes de Rajada Mística devem estar cadastradas");
  for (const invocation of dependent) {
    assert.deepEqual(invocation.requiresSpellIds, ["eldritch-blast"]);
    assert.equal(isWarlockInvocationEligible(invocation, { warlockLevel: 2, selectedSpellIds: [] }), false,
      invocation.name + " deve ficar bloqueada sem Rajada Mística");
    assert.equal(isWarlockInvocationEligible(invocation, { warlockLevel: 2, selectedSpellIds: ["eldritch-blast"] }), true,
      invocation.name + " deve liberar ao aprender Rajada Mística");
  }
  const warlockBlock = app.indexOf('if (characterClass?.id === "warlock")');
  const refreshOptions = app.indexOf("const refreshOptions = () => {", warlockBlock);
  const selectedSpellIds = app.indexOf("const selectedSpellIds = [", warlockBlock);
  assert.ok(refreshOptions >= 0 && selectedSpellIds > refreshOptions,
    "A lista de magias precisa ser lida novamente dentro de cada atualização das invocações");
  assert.match(app, /let refreshWarlockInvocationOptions = \(\) => \{\}/);
  assert.match(app, /refreshWarlockInvocationOptions = refreshAllInvocationOptions/);
  assert.match(app, /refreshWarlockInvocationOptions\(\);/);
});
test("invocações ligadas a Bruxaria liberam ao aprender Hex e respeitam o nível mínimo", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const byId = (id) => features.find((entry) => entry.id === "warlock-invocation-" + id);
  for (const id of ["maddening-hex", "relentless-hex"]) {
    const invocation = byId(id);
    assert.ok(invocation, "Invocação de Hex ausente: " + id);
    assert.equal(isWarlockInvocationEligible(invocation, {
      warlockLevel: id === "maddening-hex" ? 5 : 7,
      selectedSpellIds: []
    }), false, invocation.name + " deve ficar bloqueada sem Bruxaria");
    assert.equal(isWarlockInvocationEligible(invocation, {
      warlockLevel: id === "maddening-hex" ? 5 : 7,
      selectedSpellIds: ["hex"]
    }), true, invocation.name + " deve liberar quando Bruxaria estiver escolhida");
  }
  assert.equal(isWarlockInvocationEligible(byId("maddening-hex"), {
    warlockLevel: 4, selectedSpellIds: ["hex"]
  }), false, "Maldição Enlouquecedora exige Bruxo de nível 5");
  assert.equal(isWarlockInvocationEligible(byId("relentless-hex"), {
    warlockLevel: 6, selectedSpellIds: ["hex"]
  }), false, "Maldição Implacável exige Bruxo de nível 7");
});

test("selecionar invocação em um marco atualiza também as listas de todos os níveis seguintes", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /const invocationOptionRefreshers = \[\]/);
  assert.match(app, /invocationOptionRefreshers\.push\(refreshOptions\)/);
  assert.match(app, /for \(const refreshOptions of invocationOptionRefreshers\) refreshOptions\(\)/);
  assert.match(app, /getWarlockInvocationIdsBeforeLevel\(advancementChoices, unlockedLevel\)/);
  assert.match(app, /if \(known\.includes\(invocation\.id\) && invocation\.id !== current\) continue/);
  assert.match(app, /refreshAllInvocationOptions\(\)/);
});


test("catálogo de magias inclui Bruxaria e mantém listas de classe corrigidas", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const spells = catalog.entries;
  const ids = spells.map((spell) => spell.id);
  assert.equal(new Set(ids).size, ids.length, "IDs de magias não podem se repetir");
  assert.equal(catalog.total, spells.length);
  const hex = spells.find((spell) => spell.id === "hex");
  assert.ok(hex, "Bruxaria (Hex) deve estar cadastrada");
  assert.equal(hex.name, "Bruxaria");
  assert.equal(hex.level, 1);
  assert.deepEqual(hex.classes, ["warlock"]);
  assert.equal(hex.concentration, true);
  assert.ok(hex.damageEffects.some((effect) => effect.type === "necrótico"));
  const classSpell = (id, classId) => spells.find((spell) => spell.id === id)?.classes?.includes(classId);
  assert.equal(classSpell("blade-ward", "warlock"), true);
  assert.equal(classSpell("arms-of-hadar", "warlock"), true);
  assert.equal(classSpell("hunger-of-hadar", "warlock"), true);
  assert.equal(classSpell("dissonant-whispers", "bard"), true);
  assert.equal(classSpell("compelled-duel", "paladin"), true);
  assert.equal(classSpell("tsunami", "druid"), true);
  assert.equal(classSpell("phantasmal-force", "sorcerer"), true);
  assert.equal(classSpell("evards-black-tentacles", "wizard"), true);
});

test("catálogo de magias não tem áreas com formatos fora do esquema da ficha", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const validAreaTypes = new Set(["sphere", "cone", "cube", "line", "cylinder"]);
  for (const spell of catalog.entries) {
    if (spell.areaOfEffect?.type) {
      assert.ok(validAreaTypes.has(spell.areaOfEffect.type), spell.id + " usa formato de área inválido");
    }
  }
});

test("subclasses e características têm referências válidas e contagens consistentes", async () => {
  const [subclasses, features, spells] = await Promise.all([
    readFile(new URL("../data/subclasses.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../data/features.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../data/spells.json", import.meta.url), "utf8").then(JSON.parse)
  ]);
  const featureIds = new Set(features.entries.map((feature) => feature.id));
  const spellIds = new Set(spells.entries.map((spell) => spell.id));
  assert.equal(new Set(features.entries.map((feature) => feature.id)).size, features.entries.length);
  assert.equal(new Set(subclasses.entries.map((subclass) => subclass.id)).size, subclasses.entries.length);
  assert.equal(features.total, features.entries.length);
  assert.equal(subclasses.total, subclasses.entries.length);
  for (const subclass of subclasses.entries) {
    for (const level of subclass.levels || []) {
      for (const id of level.featureIds || []) assert.ok(featureIds.has(id), subclass.id + " referencia característica ausente: " + id);
    }
    for (const id of subclass.expandedSpellIds || []) assert.ok(spellIds.has(id), subclass.id + " referencia magia ausente: " + id);
    for (const level of subclass.alwaysPreparedSpells || []) {
      for (const id of level.spellIds || []) assert.ok(spellIds.has(id), subclass.id + " prepara magia ausente: " + id);
    }
  }
});

test("subclasses com truques bônus configuráveis validam e disponibilizam suas escolhas", async () => {
  const [subclasses, spells, domain, app] = await Promise.all([
    readFile(new URL("../data/subclasses.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../data/spells.json", import.meta.url), "utf8").then(JSON.parse),
    import("../assets/js/domain/spells.js"),
    readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8")
  ]);
  const catalog = new Map(spells.entries.map((spell) => [spell.id, spell]));
  for (const id of ["giant", "arcana-domain", "death-domain"]) {
    const subclass = subclasses.entries.find((entry) => entry.id === id);
    assert.ok(subclass?.bonusCantripChoices?.length, id + " precisa configurar a escolha de truque bônus");
    for (const choice of subclass.bonusCantripChoices) {
      assert.ok(choice.count > 0);
      const validOptions = spells.entries.filter((spell) =>
        spell.level === 0 &&
        (!choice.school || spell.school === choice.school) &&
        (!choice.allowedClassIds?.length || choice.allowedClassIds.some((classId) => spell.classes.includes(classId)))
      );
      assert.ok(validOptions.length >= choice.count, id + " não tem opções suficientes para " + choice.id);
    }
  }
  const selected = {
    classId: "barbarian",
    subclassId: "giant",
    level: 3,
    subclassFeatureChoices: { "bonus-cantrip:giant-druid-cantrip": ["druidcraft"] }
  };
  const available = domain.getSpellsForCharacter(spells.entries, selected, subclasses.entries.find((entry) => entry.id === "giant"));
  assert.ok(available.some((spell) => spell.id === "druidcraft"), "truque bônus escolhido precisa aparecer na lista de conjuração");
  assert.match(app, /bonus-cantrip:/);
  assert.match(app, /incompleteBonusCantripChoice/);
  assert.match(app, /selectedBonusCantrips/);
});


test("catálogo inclui as 36 magias oficiais ausentes de Xanathar e permite selecionar Bruxaria (Hex)", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const expected = [
    ["control-flames",["druid","sorcerer","wizard"]],["gust",["druid","sorcerer","wizard"]],
    ["mold-earth",["druid","sorcerer","wizard"]],["primal-savagery",["druid"]],
    ["shape-water",["druid","sorcerer","wizard"]],["word-of-radiance",["cleric"]],
    ["beast-bond",["druid","ranger"]],["ceremony",["cleric","paladin"]],
    ["chaos-bolt",["sorcerer"]],["earth-tremor",["bard","druid","sorcerer"]],
    ["ice-knife",["druid","sorcerer","wizard"]],["zephyr-strike",["ranger"]],
    ["aganazzars-scorcher",["sorcerer","wizard"]],["dragons-breath",["sorcerer","wizard"]],
    ["dust-devil",["druid","sorcerer","wizard"]],["healing-spirit",["druid","ranger"]],
    ["maximilians-earthen-grasp",["sorcerer","wizard"]],["snillocs-snowball-swarm",["sorcerer","wizard"]],
    ["warding-wind",["bard","druid","sorcerer"]],["erupting-earth",["druid","sorcerer","wizard"]],
    ["melfs-minute-meteors",["sorcerer","wizard"]],["tidal-wave",["druid","wizard"]],
    ["wall-of-sand",["wizard"]],["wall-of-water",["druid","sorcerer","wizard"]],
    ["find-greater-steed",["paladin"]],["guardian-of-nature",["druid","ranger"]],
    ["storm-sphere",["sorcerer","wizard"]],["vitriolic-sphere",["sorcerer","wizard"]],
    ["watery-sphere",["druid","sorcerer","wizard"]],["control-winds",["druid","sorcerer","wizard"]],
    ["dawn",["cleric","wizard"]],["holy-weapon",["cleric","paladin"]],
    ["immolation",["sorcerer","wizard"]],["maelstrom",["druid"]],
    ["steel-wind-strike",["ranger","wizard"]],["wrath-of-nature",["druid","ranger"]]
  ];
  assert.equal(catalog.total,catalog.entries.length);
  assert.equal(new Set(catalog.entries.map((spell)=>spell.id)).size,catalog.entries.length);
  for(const [id,classes] of expected){
    const spell=catalog.entries.find((entry)=>entry.id===id);
    assert.ok(spell,"magia ausente: "+id);
    assert.equal(spell.source,"Xanathar's Guide to Everything",id);
    assert.deepEqual(spell.classes,classes,id);
    assert.ok(spell.description && spell.castingTime && spell.range && spell.duration,id+" precisa ter dados básicos");
  }
  const hex=catalog.entries.find((spell)=>spell.id==="hex");
  assert.equal(hex?.name,"Bruxaria");
  assert.equal(hex?.englishName,"Hex");
  const warlock=getSpellsForCharacter(catalog.entries,{classId:"warlock",level:1,spellSlots:{max:{1:1}}});
  assert.ok(warlock.some((spell)=>spell.id==="hex"),"Bruxaria precisa aparecer para seleção do Bruxo no nível 1");
});


test("Armadura Arcana atualiza CA, permite escudo e deixa de valer com armadura ou após expirar", async () => {
  const [classes, equipment] = await Promise.all([
    readFile(new URL("../data/classes.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../data/equipment.json", import.meta.url), "utf8").then(JSON.parse)
  ]);
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  const base = {
    classId: "fighter",
    abilityScores: { strength: 10, dexterity: 16, constitution: 10, wisdom: 10 },
    inventory: [],
    activeSpellEffects: [{ spellId: "mage-armor", expiresAt: "2099-01-01T00:00:00.000Z" }]
  };
  const mageArmor = calculateArmorClass(base, equipment.entries, fighter);
  assert.equal(mageArmor.value, 16);
  assert.match(mageArmor.formula, /Armadura Arcana/);
  const withShield = calculateArmorClass({
    ...base,
    inventory: [{ instanceId: "shield", itemId: "wooden-shield", equipped: true }]
  }, equipment.entries, fighter);
  assert.equal(withShield.value, 18);
  const expired = calculateArmorClass({
    ...base,
    activeSpellEffects: [{ spellId: "mage-armor", expiresAt: "2000-01-01T00:00:00.000Z" }]
  }, equipment.entries, fighter);
  assert.equal(expired.value, 13);
  const wearingArmor = calculateArmorClass({
    ...base,
    inventory: [{ instanceId: "armor", itemId: "chain-mail", equipped: true }]
  }, equipment.entries, fighter);
  assert.equal(wearingArmor.value, 16);
  assert.doesNotMatch(wearingArmor.formula, /Armadura Arcana/);
});

test("Vida Falsa gera PV temporários e Coroa de Estrelas informa dano por estrela", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const falseLife = catalog.entries.find((spell) => spell.id === "false-life");
  assert.equal(falseLife.healing, null);
  assert.equal(getSpellEffectPlans(falseLife, 1, 1, 2)[0].kind, "temporaryHp");
  assert.equal(getSpellEffectPlans(falseLife, 1, 1, 2)[0].formula, "1d4 + 4");
  assert.equal(getSpellEffectPlans(falseLife, 3, 1, 2)[0].formula, "1d4 + 14");
  const crown = catalog.entries.find((spell) => spell.id === "crownofstars");
  assert.equal(crown.damageTrigger, "bonus-action-after-cast");
  assert.equal(crown.damageEffects[0].formula, "4d12");
  assert.equal(crown.activeEffect.initialMotes, 7);
  assert.equal(crown.activeEffect.damageType, "radiante");
  assert.equal(crown.activeEffect.action, "ação bônus");
});

test("habilidades de patrono, raça e subclasses informam valores concretos de dano", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const byId = (id) => features.find((entry) => entry.id === id);
  assert.match(byId("hexblade-level-1").description, /19 ou 20/);
  assert.match(byId("hexblade-level-1").description, /nível de Bruxo \+ modificador de Carisma/);
  assert.match(byId("hexblade-level-1").description, /Carisma em vez de Força ou Destreza/);
  assert.match(byId("hexblade-level-6").description, /PV temporários iguais à metade do seu nível de Bruxo/);
  assert.match(byId("hexblade-level-10").description, /1d6/);
  assert.match(byId("hexblade-level-14").description, /não consome outro uso/);
  assert.match(byId("aasimar-necrotic-shroud").description, /dano necrótico igual ao seu nível total de personagem/);
  assert.match(byId("zealot-supp-01").description, /1d6 \+ metade do seu nível de Bárbaro/);
  assert.match(byId("whispers-supp-01").description, /2d6.*3d6.*5d6.*8d6/);
  assert.match(byId("ancestral-guardian-supp-02").description, /2d6.*3d6.*4d6/);
  assert.match(byId("sun-soul-supp-03").description, /2d6.*8d6/);
  assert.match(byId("conquest-supp-04").description, /metade do seu nível de Paladino/);
  assert.match(byId("swarmkeeper-supp-01").description, /1d6.*1d8/);
  assert.match(byId("war-magic-supp-03").description, /metade do seu nível de Mago/);
  assert.match(byId("rune-knight-supp-03").description, /1d6.*1d8.*1d10/);
  assert.match(byId("mercy-supp-03").description, /dado de Artes Marciais \+ seu modificador de Sabedoria/);
});

test("Invocações do Bruxo são agrupadas, respeitam o pacto e mantêm opções futuras bloqueadas", async () => {
  const [features, app] = await Promise.all([
    readFile(new URL("../data/features.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8")
  ]);
  const invocations = features.entries.filter((entry) => entry.featureType === "warlock-invocation");
  const byId = (id) => invocations.find((entry) => entry.id === "warlock-invocation-" + id);
  assert.equal(byId("agonizing-blast").invocationGroupLabel, "Rajada Mística");
  assert.equal(byId("maddening-hex").invocationGroupLabel, "Maldições (Bruxaria)");
  assert.equal(byId("devils-sight").invocationGroupLabel, "Visão e percepção");
  assert.equal(byId("book-of-ancient-secrets").invocationGroupLabel, "Pacto do Tomo");
  assert.equal(byId("thirsting-blade").invocationGroupLabel, "Pacto da Lâmina");
  assert.match(app, /Definir como Arma do Pacto/);
  assert.match(app, /getWarlockPactWeaponAttackCount/);
  assert.match(app, /Rolar danos dos/);
  assert.match(app, /Dano atual do Manto de Moscas/);
  assert.match(app, /Dano atual da Maldição Enlouquecedora/);
  assert.match(app, /Dano atual da Repreensão do Talismã/);
  assert.match(app, /Invocações de níveis futuros permanecem visíveis, mas bloqueadas/);
  assert.doesNotMatch(app, /if \(minimumLevel > unlockedLevel\) continue/);
  assert.match(app, /if \(requiredPact && requiredPact !== selectedPact\) continue/);
  assert.match(app, /const groupOrder = \[/);
  assert.match(app, /document\.createElement\("optgroup"\)/);
});

test("Explosão Agonizante é aplicada a cada raio acertado de Rajada Mística", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /const isEldritchBlast = spell\.id === "eldritch-blast"/);
  assert.match(app, /const agonizing = invocationIds\.has\("warlock-invocation-agonizing-blast"\)/);
  assert.match(app, /const charismaDamageModifier = getAbilityModifier/);
  assert.match(app, /modifier: perRayModifier/);
  assert.match(app, /Dano do raio/);
  assert.match(app, /rayCount = characterLevel >= 17 \? 4 : characterLevel >= 11 \? 3 : characterLevel >= 5 \? 2 : 1/);
  assert.match(app, /Ativar Armadura de Sombras/);
  assert.match(app, /damage-smite-attack/);
  assert.match(app, /Golpe Místico · ataque que recebe o dano adicional/);
  assert.match(app, /Bônus automáticos na rolagem de dano/);
});


test("Armadura Arcana atualiza CA, permite escudo e deixa de valer com armadura ou após expirar", async () => {
  const [classes, equipment] = await Promise.all([
    readFile(new URL("../data/classes.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../data/equipment.json", import.meta.url), "utf8").then(JSON.parse)
  ]);
  const fighter = classes.entries.find((entry) => entry.id === "fighter");
  const base = {
    classId: "fighter",
    abilityScores: { strength: 10, dexterity: 16, constitution: 10, wisdom: 10 },
    inventory: [],
    activeSpellEffects: [{ spellId: "mage-armor", expiresAt: "2099-01-01T00:00:00.000Z" }]
  };
  const mageArmor = calculateArmorClass(base, equipment.entries, fighter);
  assert.equal(mageArmor.value, 16);
  assert.match(mageArmor.formula, /Armadura Arcana/);
  const withShield = calculateArmorClass({
    ...base,
    inventory: [{ instanceId: "shield", itemId: "wooden-shield", equipped: true }]
  }, equipment.entries, fighter);
  assert.equal(withShield.value, 18);
  const expired = calculateArmorClass({
    ...base,
    activeSpellEffects: [{ spellId: "mage-armor", expiresAt: "2000-01-01T00:00:00.000Z" }]
  }, equipment.entries, fighter);
  assert.equal(expired.value, 13);
  const wearingArmor = calculateArmorClass({
    ...base,
    inventory: [{ instanceId: "armor", itemId: "chain-mail", equipped: true }]
  }, equipment.entries, fighter);
  assert.equal(wearingArmor.value, 16);
  assert.doesNotMatch(wearingArmor.formula, /Armadura Arcana/);
});

test("Vida Falsa gera PV temporários e Coroa de Estrelas informa dano por estrela", async () => {
  const catalog = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8"));
  const falseLife = catalog.entries.find((spell) => spell.id === "false-life");
  assert.equal(falseLife.healing, null);
  assert.equal(getSpellEffectPlans(falseLife, 1, 1, 2)[0].kind, "temporaryHp");
  assert.equal(getSpellEffectPlans(falseLife, 1, 1, 2)[0].formula, "1d4 + 4");
  assert.equal(getSpellEffectPlans(falseLife, 3, 1, 2)[0].formula, "1d4 + 14");
  const crown = catalog.entries.find((spell) => spell.id === "crownofstars");
  assert.equal(crown.damageTrigger, "bonus-action-after-cast");
  assert.equal(crown.damageEffects[0].formula, "4d12");
  assert.equal(crown.activeEffect.initialMotes, 7);
  assert.equal(crown.activeEffect.damageType, "radiante");
  assert.equal(crown.activeEffect.action, "ação bônus");
});

test("habilidades de patrono, raça e subclasses informam valores concretos de dano", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const byId = (id) => features.find((entry) => entry.id === id);
  assert.match(byId("hexblade-level-1").description, /19 ou 20/);
  assert.match(byId("hexblade-level-1").description, /nível de Bruxo \+ modificador de Carisma/);
  assert.match(byId("hexblade-level-1").description, /Carisma em vez de Força ou Destreza/);
  assert.match(byId("hexblade-level-6").description, /PV temporários iguais à metade do seu nível de Bruxo/);
  assert.match(byId("hexblade-level-10").description, /1d6/);
  assert.match(byId("hexblade-level-14").description, /não consome outro uso/);
  assert.match(byId("aasimar-necrotic-shroud").description, /dano necrótico igual ao seu nível total de personagem/);
  assert.match(byId("zealot-supp-01").description, /1d6 \+ metade do seu nível de Bárbaro/);
  assert.match(byId("whispers-supp-01").description, /2d6.*3d6.*5d6.*8d6/);
  assert.match(byId("ancestral-guardian-supp-02").description, /2d6.*3d6.*4d6/);
  assert.match(byId("sun-soul-supp-03").description, /2d6.*8d6/);
  assert.match(byId("conquest-supp-04").description, /metade do seu nível de Paladino/);
  assert.match(byId("swarmkeeper-supp-01").description, /1d6.*1d8/);
  assert.match(byId("war-magic-supp-03").description, /metade do seu nível de Mago/);
  assert.match(byId("rune-knight-supp-03").description, /1d6.*1d8.*1d10/);
  assert.match(byId("mercy-supp-03").description, /dado de Artes Marciais \+ seu modificador de Sabedoria/);
});

test("Invocações do Bruxo são agrupadas, respeitam o pacto e mantêm opções futuras bloqueadas", async () => {
  const [features, app] = await Promise.all([
    readFile(new URL("../data/features.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8")
  ]);
  const invocations = features.entries.filter((entry) => entry.featureType === "warlock-invocation");
  const byId = (id) => invocations.find((entry) => entry.id === "warlock-invocation-" + id);
  assert.equal(byId("agonizing-blast").invocationGroupLabel, "Rajada Mística");
  assert.equal(byId("maddening-hex").invocationGroupLabel, "Maldições (Bruxaria)");
  assert.equal(byId("devils-sight").invocationGroupLabel, "Visão e percepção");
  assert.equal(byId("book-of-ancient-secrets").invocationGroupLabel, "Pacto do Tomo");
  assert.equal(byId("thirsting-blade").invocationGroupLabel, "Pacto da Lâmina");
  assert.match(app, /Definir como Arma do Pacto/);
  assert.match(app, /getWarlockPactWeaponAttackCount/);
  assert.match(app, /Rolar danos dos/);
  assert.match(app, /Dano atual do Manto de Moscas/);
  assert.match(app, /Dano atual da Maldição Enlouquecedora/);
  assert.match(app, /Dano atual da Repreensão do Talismã/);
  assert.match(app, /Invocações de níveis futuros permanecem visíveis, mas bloqueadas/);
  assert.doesNotMatch(app, /if \(minimumLevel > unlockedLevel\) continue/);
  assert.match(app, /if \(requiredPact && requiredPact !== selectedPact\) continue/);
  assert.match(app, /const groupOrder = \[/);
  assert.match(app, /document\.createElement\("optgroup"\)/);
});

test("Explosão Agonizante é aplicada a cada raio acertado de Rajada Mística", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /const isEldritchBlast = spell\.id === "eldritch-blast"/);
  assert.match(app, /const agonizing = invocationIds\.has\("warlock-invocation-agonizing-blast"\)/);
  assert.match(app, /const charismaDamageModifier = getAbilityModifier/);
  assert.match(app, /modifier: perRayModifier/);
  assert.match(app, /Dano do raio/);
  assert.match(app, /rayCount = characterLevel >= 17 \? 4 : characterLevel >= 11 \? 3 : characterLevel >= 5 \? 2 : 1/);
  assert.match(app, /Ativar Armadura de Sombras/);
  assert.match(app, /damage-smite-attack/);
  assert.match(app, /Golpe Místico · ataque que recebe o dano adicional/);
  assert.match(app, /Bônus automáticos na rolagem de dano/);
});


test("Arqueiro Arcano informa as oito opções, danos e progressão de Disparo Arcano", async () => {
  const [subclasses, features, app] = await Promise.all([
    readFile(new URL("../data/subclasses.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../data/features.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8")
  ]);
  const archer = subclasses.entries.find((entry) => entry.id === "arcane-archer");
  const options = features.entries.find((entry) => entry.id === "arcane-archer-supp-02");
  assert.equal(options.choices[0].options.length, 8);
  for (const option of options.choices[0].options) assert.ok(option.description, option.name);
  assert.match(options.description, /2 usos/);
  assert.match(options.description, /3 usos/);
  assert.match(options.description, /descanso curto ou longo/);
  assert.match(options.description, /8 \+ bônus de proficiência \+ modificador de Inteligência/);
  assert.ok(archer.resourcePools.some((pool) => pool.id === "arcane-shot" && pool.recovery === "short-or-long-rest"));
  for (const level of [7, 10, 15, 18]) {
    assert.ok(archer.levels.find((entry) => entry.level === level)?.featureIds.includes("arcane-archer-shot-choice-" + level));
  }
  assert.match(features.entries.find((entry) => entry.id === "arcane-archer-supp-06").description, /2d6.*4d6/);
  assert.match(app, /alreadyChosenArcaneShots/);
  assert.match(app, /savedKey\.includes\(":arcane-shot-"\)/);
  assert.match(app, /isArcaneShotChoice/);
  assert.match(app, /renderClassFeatureChoices\(characterClass, Number\(levelInput\.value\) \|\| level\)/);
});

test("Aura da Tempestade usa ação bônus e os valores corretos de Deserto, Mar e Tundra", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8")).entries;
  const aura = features.find((entry) => entry.id === "storm-herald-supp-01");
  assert.equal(aura.actionType, "Ação bônus");
  assert.match(aura.description, /ao entrar em Fúria/);
  assert.match(aura.description, /novamente em cada um dos seus turnos como ação bônus/);
  assert.match(aura.description, /2 de dano de fogo.*3 no nível 5.*4 no 10.*5 no 15.*6 no 20/);
  assert.match(aura.description, /1d6 de dano elétrico.*2d6 no nível 10.*3d6 no 15.*4d6 no 20/);
  assert.match(aura.description, /2 PV temporários.*3 no nível 5.*4 no 10.*5 no 15.*6 no 20/);
});

test("Ferreiro de Batalha registra as utilizações e melhora do Abalo Arcano", async () => {
  const [subclasses, features] = await Promise.all([
    readFile(new URL("../data/subclasses.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../data/features.json", import.meta.url), "utf8").then(JSON.parse)
  ]);
  const smith = subclasses.entries.find((entry) => entry.id === "battle-smith");
  const pool = smith.resourcePools.find((entry) => entry.id === "arcane-jolt");
  assert.equal(pool.availableAt, 9);
  assert.equal(pool.maximumByAbility, "intelligence");
  assert.equal(pool.minimum, 1);
  assert.equal(resolveResourceMaximum(pool, { level: 9, abilityScores: { intelligence: 14 } }), 2);
  assert.equal(resolveResourceMaximum(pool, { level: 9, abilityScores: { intelligence: 8 } }), 1);
  assert.equal(pool.recovery, "long-rest");
  assert.match(pool.notes, /2d6/);
  assert.match(pool.notes, /4d6/);
  assert.match(features.entries.find((entry) => entry.id === "battle-smith-level-9").description, /2d6/);
  assert.match(features.entries.find((entry) => entry.id === "battle-smith-level-15").description, /4d6/);
});

test("Disparos Arcanos têm 2 usos até o nível 14 e 3 a partir do nível 15", async () => {
  const subclasses = JSON.parse(await readFile(new URL("../data/subclasses.json", import.meta.url), "utf8"));
  const archer = subclasses.entries.find((entry) => entry.id === "arcane-archer");
  const resource = archer.resourcePools.find((entry) => entry.id === "arcane-shot");
  assert.equal(resolveResourceMaximum(resource, { level: 3 }), 2);
  assert.equal(resolveResourceMaximum(resource, { level: 14 }), 2);
  assert.equal(resolveResourceMaximum(resource, { level: 15 }), 3);
  assert.equal(resource.recovery, "short-or-long-rest");
});


test("Bruxaria, Marca do Caçador, Favor Divino e Golpes de Paladino causam dano apenas no acerto", async () => {
  const [catalog, app] = await Promise.all([
    readFile(new URL("../data/spells.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8")
  ]);
  const byId = (id) => catalog.entries.find((spell) => spell.id === id);
  for (const [id, trigger, formula] of [
    ["hex", "weapon-hit-against-hex-target", "1d6"],
    ["hunters-mark", "weapon-hit-against-marked-target", "1d6"],
    ["divine-favor", "weapon-hit-while-favor-active", "1d4"],
    ["wrathful-smite", "next-melee-weapon-hit", "1d6"],
    ["thunderous-smite", "next-melee-weapon-hit", "2d6"],
    ["branding-smite", "next-melee-weapon-hit", "2d6"],
    ["blinding-smite", "next-melee-weapon-hit", "3d8"],
    ["banishing-smite", "next-weapon-hit", "5d10"]
  ]) {
    assert.equal(byId(id).damageTrigger, trigger, id);
    assert.equal(byId(id).damageEffects[0].formula, formula, id);
    assert.match(byId(id).description, /não causa dano no momento da conjuração|não causa dano ao conjurar/i, id);
  }
  assert.match(app, /if \(!isEldritchBlast && !spell\.damageTrigger && \(!spell\.attackType \|\| attackHit\)\)/);
  assert.match(app, /Esta magia prepara um efeito de dano que acontece depois/);
});

test("Elemental Bane, Lâmina Flamejante e Espada de Mordenkainen mostram dano no gatilho correto", async () => {
  const spells = JSON.parse(await readFile(new URL("../data/spells.json", import.meta.url), "utf8")).entries;
  const byId = (id) => spells.find((spell) => spell.id === id);
  assert.equal(byId("elemental-bane").damageEffects[0].formula, "2d6");
  assert.equal(byId("elemental-bane").damageTrigger, "first-time-per-turn-target-takes-chosen-type");
  assert.equal(byId("flame-blade").damageEffects[0].formula, "3d6");
  assert.equal(byId("flame-blade").damageTrigger, "bonus-action-melee-spell-attack-with-flame-blade");
  assert.equal(byId("mordenkainens-sword").damageEffects[0].formula, "3d10");
  assert.equal(byId("mordenkainens-sword").damageTrigger, "bonus-action-melee-spell-attack-with-sword");
  assert.match(byId("shape-water").description, /Não causa dano diretamente/);
  assert.match(byId("tashas-hideous-laughter").description, /não causa dano por si só/);
});


test("editor mostra Bebedor de Vida bloqueado antes do nível 12 no Pacto da Lâmina", async () => {
  const features = JSON.parse(await readFile(new URL("../data/features.json", import.meta.url), "utf8"));
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  const lifedrinker = features.entries.find((entry) => entry.id === "warlock-invocation-lifedrinker");

  assert.ok(lifedrinker);
  assert.deepEqual(
    getWarlockInvocationEligibilityReasons(lifedrinker, { warlockLevel: 5, pactBoon: "pact-of-blade" }),
    ["Requer Bruxo de nível 12 (nível atual: 5)."]
  );
  assert.deepEqual(
    getWarlockInvocationEligibilityReasons(lifedrinker, { warlockLevel: 12, pactBoon: "pact-of-blade" }),
    []
  );
  assert.match(app, /Invocações de níveis futuros permanecem visíveis, mas bloqueadas/);
  assert.doesNotMatch(app, /if \(minimumLevel > unlockedLevel\) continue;/);
});


test("modo de jogo habilita dano somente após um acerto e salva a soma detalhada da sequência", async () => {
  const app = await readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8");
  assert.match(app, /game\.damageRoll\.disabled = overallHit === false/);
  assert.doesNotMatch(app, /game\.damageRoll\.disabled = result\.hit === false/);
  assert.match(app, /damageTotal: damage\.totalDamage/);
  assert.match(app, /MOD \(\" \+ formatModifier\(modifier\) \+ \"\)/);
  assert.match(app, /targetName: spell\.id === \"hex\" \? spellTargetName : \"\"/);
  assert.match(app, /eldritchSmiteUsedThisTurn/);
});


test("CD e progressões das habilidades divinas de Ecádia usam o nível e a proficiência", async () => {
  const [catalog, app] = await Promise.all([
    readFile(new URL("../data/ecadia.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../assets/js/core/app.js", import.meta.url), "utf8")
  ]);
  const allTouches = catalog.entries.flatMap((patron) => patron.touches || []);
  const touch = (id) => allTouches.find((entry) => entry.id === id);
  assert.equal(touch("elo-da-justica").saveAbility, "charisma");
  assert.equal(touch("essencia-da-criacao").ignoreResistanceAtLevel, 20);
  assert.deepEqual(touch("essencia-da-criacao").formulaByLevel, {
    "1-4": "1d8", "5-10": "2d8", "11-16": "3d8", "17-20": "4d8"
  });
  assert.deepEqual(touch("predacao").formulaByLevel, {
    "1-4": "1d8 + PB", "5-10": "2d8 + PB", "11-16": "3d8 + PB", "17-20": "4d8 + PB"
  });
  assert.match(app, /getEcadiaMarkSaveDC\(character\.level\)/);
  assert.match(app, /CD da Marca: 11 \+ proficiência/);
  assert.match(app, /game\.ecadiaNav\.hidden = !characterAccessGranted/);
  assert.match(app, /if \(tab === "ecadia" && !isEcadiaAccessGranted\(findCharacter\(selectedCharacterId\)\)\)/);
  assert.match(app, /return editorSteps\.filter\(\(step\) => step\.id !== "ecadia" \|\| ecadiaDraftAccessGranted\)/);
  assert.match(app, /ecadia: \{ \.\.\.\(character\.ecadia \|\| \{\}\), accessGranted: true \}/);
  assert.doesNotMatch(app, /ECADIA_MASTER_STORAGE_KEY|ecadiaMasterUnlocked/);
  assert.equal(catalog.entries.find((patron) => patron.id === "chaunte").domain, "Deusa da Vida");
  assert.equal(catalog.entries.find((patron) => patron.id === "romulos").domain, "Deus das Feras e da Guerra");
  assert.equal(catalog.entries.find((patron) => patron.id === "waukeen").domain, "Deusa da Fortuna");
  assert.equal(catalog.entries.find((patron) => patron.id === "thir").domain, "Deus da Verdade e da Justiça");
  assert.equal(catalog.entries.find((patron) => patron.id === "elior").domain, "Deus da Vida");
  assert.equal(catalog.entries.find((patron) => patron.id === "nerea").domain, "Deusa da Morte");
  assert.equal(catalog.entries.find((patron) => patron.id === "vaelith").domain, "Deusa dos Sonhos e da Memória");
  assert.equal(catalog.entries.find((patron) => patron.id === "tavren").domain, "Deus dos Artífices e das Construções");
  assert.equal(catalog.entries.find((patron) => patron.id === "azazel").title, "O Alquimista");
  assert.equal(catalog.entries.find((patron) => patron.id === "rael").title, "O Espelho");
  assert.equal(catalog.entries.find((patron) => patron.id === "zaraim").title, "O Arquiteto");
  assert.equal(catalog.entries.find((patron) => patron.id === "hecate").title, "A Barreira");
  assert.match(app, /rollD20Test\(\{ modifier: saveModifier, dc \}\)/);
  assert.match(app, /critical: Boolean\(damage\.attacks\[0\]\.critical\)/);
  assert.match(app, /activeEcadiaEffects/);
});
