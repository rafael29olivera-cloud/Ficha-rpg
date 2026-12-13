import { getAbilityModifier, formatModifier } from "./abilities.js";
import { getProficiencyBonus } from "./progression.js";

export function getSpellcastingAbility(classEntry, subclassEntry = null) {
  return classEntry?.spellcasting?.ability || subclassEntry?.spellcastingAbility || null;
}

export function getSpellcastingStats(character, classEntry, subclassEntry = null) {
  const ability = getSpellcastingAbility(classEntry, subclassEntry);
  if (!ability) return null;
  const score = Number(character?.abilityScores?.[ability] ?? 10);
  const modifier = getAbilityModifier(score);
  const proficiency = getProficiencyBonus(character?.level || 1);
  return {
    ability,
    abilityLabel: classEntry?.spellcasting?.abilityLabel || ability,
    score,
    modifier,
    proficiency,
    saveDc: 8 + proficiency + modifier,
    attackBonus: proficiency + modifier,
    modifierLabel: formatModifier(modifier),
    attackBonusLabel: formatModifier(proficiency + modifier)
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

export function getSpellsForCharacter(spells, character) {
  const classId = character?.classId;
  const subclassId = character?.subclassId;
  if (!classId) return [];
  const maxSpellLevel = getMaximumAvailableSpellLevel(character);
  return (spells || []).filter((spell) => {
    const belongsToClass = (spell.classes || []).includes(classId);
    const belongsToSubclass = subclassId && (spell.subclasses || []).includes(subclassId);
    const usesWizardList = ["eldritch-knight", "arcane-trickster"].includes(subclassId) && (spell.classes || []).includes("wizard");
    return (belongsToClass || belongsToSubclass || usesWizardList) && (spell.level === 0 || spell.level <= maxSpellLevel);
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
  for (const effect of spell?.damageEffects || (spell?.damage ? [spell.damage] : [])) {
    const formula = getFormulaAtCastLevel(effect, slotLevel, characterLevel);
    const modifier = effect.addsSpellcastingModifier ? spellcastingModifier : 0;
    const dice = parseDiceFormula(formula, modifier);
    if (dice.length || /^\d+$/.test(String(formula))) {
      plans.push({ kind: "damage", type: effect.type || "mágico", formula, dice, flat: /^\d+$/.test(String(formula)) ? Number(formula) : null });
    }
  }
  if (spell?.healing) {
    const formula = getFormulaAtCastLevel(spell.healing, slotLevel, characterLevel);
    const modifier = spell.healing.addsSpellcastingModifier ? spellcastingModifier : 0;
    const dice = parseDiceFormula(formula, modifier);
    if (dice.length || /^\d+$/.test(String(formula))) {
      plans.push({ kind: "healing", type: "cura", formula, dice, flat: /^\d+$/.test(String(formula)) ? Number(formula) : null });
    }
  }
  return plans;
}

export function getSpellcastingSummary(spell) {
  const parts = [spell?.castingTime, spell?.range, spell?.duration].filter(Boolean);
  if (spell?.concentration) parts.push("concentração");
  if (spell?.ritual) parts.push("ritual");
  if (spell?.components?.length) parts.push("componentes " + spell.components.join(", "));
  return parts.join(" · ");
}
