import { getAbilityModifier, formatModifier } from "./abilities.js";
import { getProficiencyBonus } from "./progression.js";

export function getSpellcastingAbility(classEntry, subclassEntry = null) {
  return classEntry?.spellcasting?.ability || subclassEntry?.spellcasting?.ability || subclassEntry?.spellcastingAbility || null;
}

export function getSpellcastingStats(character, classEntry, subclassEntry = null) {
  const ability = getSpellcastingAbility(classEntry, subclassEntry);
  if (!ability) return null;
  const score = Number(character?.abilityScores?.[ability] ?? 10);
  const modifier = getAbilityModifier(score);
  const proficiency = getProficiencyBonus(character?.level || 1);
  const focusBonuses = (character?.inventory || [])
    .filter((entry) => entry.equipped && (!entry.attunementRequired || entry.attuned))
    .filter((entry) => !entry.requiresClassIds?.length || entry.requiresClassIds.includes(classEntry?.id))
    .reduce((total, entry) => ({
      attack: total.attack + Number(entry.spellAttackBonus || 0),
      saveDc: total.saveDc + Number(entry.spellSaveDcBonus || 0)
    }), { attack: 0, saveDc: 0 });
  const attackBonus = proficiency + modifier + focusBonuses.attack;
  const saveDc = 8 + proficiency + modifier + focusBonuses.saveDc;
  return {
    ability,
    abilityLabel: classEntry?.spellcasting?.abilityLabel || ability,
    score,
    modifier,
    proficiency,
    saveDc,
    attackBonus,
    modifierLabel: formatModifier(modifier),
    attackBonusLabel: formatModifier(attackBonus),
    focusAttackBonus: focusBonuses.attack,
    focusSaveDcBonus: focusBonuses.saveDc
  };
}

export function getSpellSlotsForCharacterLevel(classEntry, subclassEntry, level) {
  const classCasting = classEntry?.spellcasting;
  const subclassCasting = subclassEntry?.spellcasting;
  const byClass = classCasting?.slotsByCharacterLevel?.[String(level)]
    || classCasting?.slots?.[String(level)];
  const bySubclass = subclassCasting?.slotsByCharacterLevel?.[String(level)]
    || subclassCasting?.slots?.[String(level)];
  const slots = byClass && Object.keys(byClass).length ? byClass : bySubclass;
  return slots ? Object.fromEntries(Object.entries(slots).map(([slotLevel, count]) => [slotLevel, Number(count)])) : {};
}

export function getMaximumAvailableSpellLevel(character) {
  const maximums = Object.entries(character?.spellSlots?.max || {})
    .map(([level, count]) => Number(count) > 0 ? Number(level) : 0);
  return maximums.length ? Math.max(...maximums) : 0;
}

export function getSpellsForCharacter(spells, character, subclassEntry = null) {
  const classId = character?.classId;
  const subclassId = character?.subclassId;
  if (!classId) return [];
  const maxSpellLevel = getMaximumAvailableSpellLevel(character);
  const alwaysPreparedIds = new Set(
    (subclassEntry?.alwaysPreparedSpells || [])
      .filter(entry => Number(character.level || 1) >= Number(entry.level || 1))
      .flatMap(entry => entry.spellIds || [])
  );
  const expandedSpellIds = new Set(subclassEntry?.expandedSpellIds || []);
  const bonusCantripIds = new Set(subclassEntry?.bonusCantripIds || []);
  const racialSpellIds = new Set(character?.racialSpellIds || []);
  const selectedSubclassFeatureChoices = character?.subclassFeatureChoices || {};
  const choiceSpellIds = new Set(
    Object.entries(subclassEntry?.spellListsByChoice || {})
      .filter(([choiceId]) => selectedSubclassFeatureChoices["genie-level-1:genie-kind"] === choiceId)
      .flatMap(([, ids]) => ids || [])
  );
  // O catálogo usa uma lista de escolhas; também aceita o formato objeto legado.
  const bonusCantripChoices = Array.isArray(subclassEntry?.bonusCantripChoices)
    ? subclassEntry.bonusCantripChoices
    : Object.entries(subclassEntry?.bonusCantripChoices || {}).map(([id, choice]) => ({ id, ...choice }));
  const selectedBonusCantripIds = new Set(
    bonusCantripChoices.flatMap((choice) => {
      const selected = selectedSubclassFeatureChoices["bonus-cantrip:" + choice.id];
      return Array.isArray(selected) ? selected : selected ? [selected] : [];
    })
  );
  return (spells || []).filter((spell) => {
    const belongsToClass = (spell.classes || []).includes(classId);
    const belongsToSubclass = subclassId && (spell.subclasses || []).includes(subclassId);
    const belongsToExpandedList = expandedSpellIds.has(spell.id) || choiceSpellIds.has(spell.id) ||
      selectedBonusCantripIds.has(spell.id) ||
      (spell.level === 0 && bonusCantripIds.has(spell.id));
    const usesWizardList = ["eldritch-knight", "arcane-trickster"].includes(subclassId) && (spell.classes || []).includes("wizard");
    const alwaysPrepared = alwaysPreparedIds.has(spell.id);
    const racialLegacySpell = racialSpellIds.has(spell.id);
    return (belongsToClass || belongsToSubclass || belongsToExpandedList || usesWizardList || alwaysPrepared || racialLegacySpell) &&
      (racialLegacySpell || spell.level === 0 || spell.level <= maxSpellLevel);
  });
}

export function getAvailableSpellSlotLevels(spell, spellSlots) {
  if (!spell || spell.level === 0) return [];
  return Object.keys(spellSlots?.max || {})
    .map(Number)
    .filter((level) => level >= spell.level &&
      Number(spellSlots.max[level] || 0) > Number(spellSlots.spent?.[level] || 0))
    .sort((a, b) => a - b);
}

export function getFormulaAtCastLevel(effect, slotLevel, characterLevel) {
  if (!effect) return "";
  if (slotLevel > 0 && effect.bySlotLevel) {
    const exact = effect.bySlotLevel[String(slotLevel)];
    if (exact) return exact;
    const keys = Object.keys(effect.bySlotLevel).map(Number).filter((level) => level <= slotLevel).sort((a, b) => b - a);
    if (keys.length) return effect.bySlotLevel[String(keys[0])];
  }
  if (effect.byCharacterLevel) {
    const keys = Object.keys(effect.byCharacterLevel).map(Number).filter((level) => level <= characterLevel).sort((a, b) => b - a);
    if (keys.length) return effect.byCharacterLevel[String(keys[0])];
  }
  return effect.formula || "";
}

export function parseDiceFormula(formula, spellcastingModifier = 0) {
  const source = String(formula || "").replace(/,/g, ".");
  const terms = [];
  const pattern = /(\d+)\s*d\s*(\d+)(?:\s*([+-])\s*(\d+|MOD))?/gi;
  for (const match of source.matchAll(pattern)) {
    const sign = match[3] === "-" ? -1 : 1;
    let modifier = 0;
    if (match[4] === "MOD") modifier = spellcastingModifier;
    else if (match[4]) modifier = Number(match[4]);
    terms.push({ count: Number(match[1]), sides: Number(match[2]), modifier: sign * modifier });
  }
  return terms.filter((term) => term.count > 0 && term.count <= 100 && term.sides >= 2 && term.sides <= 100);
}

export function getSpellEffectPlans(spell, slotLevel, characterLevel, spellcastingModifier = 0) {
  const plans = [];
  const makePlan = (effect, kind, type) => {
    const formula = getFormulaAtCastLevel(effect, slotLevel, characterLevel);
    const hasExplicitModifier = /\bMOD\b/i.test(formula);
    const dice = parseDiceFormula(formula, spellcastingModifier);
    if (effect.addsSpellcastingModifier && !hasExplicitModifier && dice.length) {
      dice[0].modifier += spellcastingModifier;
    }
    const isFlat = /^\d+$/.test(String(formula));
    const flat = isFlat ? Number(formula) + (effect.addsSpellcastingModifier ? spellcastingModifier : 0) : null;
    if (dice.length || isFlat) plans.push({ kind, type, formula, dice, flat });
  };
  for (const effect of spell?.damageEffects || (spell?.damage ? [spell.damage] : [])) {
    makePlan(effect, "damage", effect.type || "mágico");
  }
  if (spell?.healing) makePlan(spell.healing, "healing", "cura");
  if (spell?.temporaryHp) makePlan(spell.temporaryHp, "temporaryHp", "PV temporários");
  return plans;
}



/**
 * Calcula os limites da lista de magias para o modo específico da classe.
 * "known" usa a quantidade da tabela; "prepared" usa modificador + fração do nível;
 * "spellbook" mantém separadas a capacidade do livro e a lista preparada.
 */
export function getSpellSelectionLimits(rule, character) {
  if (!rule || !character) return { mode: "none", cantrips: 0, spells: 0, prepared: 0, spellbook: 0, available: false };
  const level = Math.max(1, Math.min(20, Number(character.level || 1)));
  const readProgression = (table = {}) => {
    const levels = Object.keys(table).map(Number).filter(value => value <= level).sort((a, b) => b - a);
    return levels.length ? Number(table[String(levels[0])]) : 0;
  };
  const preparedRule = rule.prepared;
  let prepared = 0;
  if (preparedRule) {
    const score = Number(character.abilityScores?.[preparedRule.ability] ?? 10);
    const modifier = getAbilityModifier(score);
    const levelFactor = Number(preparedRule.levelMultiplier ?? 1);
    const levelDivisor = Math.max(1, Number(preparedRule.levelDivisor ?? 1));
    prepared = Math.max(Number(preparedRule.minimum ?? 1), modifier + Math.floor(level * levelFactor / levelDivisor));
  }
  const cantrips = readProgression(rule.cantripsKnownByLevel);
  const spells = readProgression(rule.spellsKnownByLevel);
  const spellbook = rule.spellbook
    ? Number(rule.spellbook.initial || 0) + Math.max(0, level - 1) * Number(rule.spellbook.spellsPerLevel || 0)
    : 0;
  return {
    mode: rule.mode || "none",
    cantrips,
    spells,
    prepared,
    spellbook,
    available: level >= Number(rule.availableAt || 1),
    changeTiming: rule.changeTiming || "",
    note: rule.note || ""
  };
}

export function getCharacterSpellRule(rules, character) {
  const subclassId = character?.subclassId;
  const classId = character?.classId;
  return (rules || []).find(rule =>
    rule.id === subclassId && rule.type === "subclass"
  ) || (rules || []).find(rule =>
    rule.id === classId && rule.type === "class"
  ) || null;
}

export function getCharacterSpellSelection(character) {
  const selection = character?.spellSelection || {};
  return {
    cantripIds: Array.isArray(selection.cantripIds) ? selection.cantripIds : [],
    knownSpellIds: Array.isArray(selection.knownSpellIds) ? selection.knownSpellIds : [],
    preparedSpellIds: Array.isArray(selection.preparedSpellIds) ? selection.preparedSpellIds : [],
    spellbookSpellIds: Array.isArray(selection.spellbookSpellIds) ? selection.spellbookSpellIds : []
  };
}

export function getSpellcastingSummary(spell) {
  const parts = [spell?.castingTime, spell?.range, spell?.duration].filter(Boolean);
  if (spell?.concentration) parts.push("concentração");
  if (spell?.ritual) parts.push("ritual");
  if (spell?.components?.length) parts.push("componentes " + spell.components.join(", "));
  return parts.join(" · ");
}

const SAVE_ABILITY_LABELS = {
  strength: "Força",
  dexterity: "Destreza",
  constitution: "Constituição",
  intelligence: "Inteligência",
  wisdom: "Sabedoria",
  charisma: "Carisma"
};

/**
 * Resumo compacto para a lista de magias que podem ser adicionadas ao grimório.
 * Fórmulas e tipos de efeito vêm dos dados estruturados da própria magia.
 */
export function getSpellQuickSummary(spell) {
  if (!spell) return "";
  const parts = [];
  const damageEffects = spell.damageEffects?.length
    ? spell.damageEffects
    : spell.damage ? [spell.damage] : [];

  for (const effect of damageEffects) {
    const formula = String(effect.formula || "").replaceAll("MOD", "mod. de conjuração");
    if (formula) parts.push(formula + " de dano " + (effect.type || "mágico"));
  }

  if (spell.healing?.formula) {
    const formula = String(spell.healing.formula).replaceAll("MOD", "mod. de conjuração");
    parts.push(formula + " de cura");
  }

  if (spell.attackType) {
    parts.push(spell.attackType === "melee-spell"
      ? "ataque mágico corpo a corpo"
      : "ataque mágico à distância");
  }

  if (spell.savingThrow) {
    const outcome = spell.savingThrowSuccess === "half"
      ? " · metade do dano se passar"
      : spell.savingThrowSuccess === "none"
        ? " · nenhum efeito se passar"
        : "";
    parts.push("resistência de " + (SAVE_ABILITY_LABELS[spell.savingThrow] || spell.savingThrow) + outcome);
  }

  if (spell.areaOfEffect?.sizeMeters) {
    const area = { sphere: "esfera", cone: "cone", cube: "cubo", line: "linha", cylinder: "cilindro" }[spell.areaOfEffect.type] || spell.areaOfEffect.type || "área";
    parts.push(area + " de " + spell.areaOfEffect.sizeMeters + " m");
  }

  if (spell.description) parts.push(spell.description);
  return parts.join(" · ").slice(0, 420) || "Consulte os detalhes da magia antes de conjurar.";
}
