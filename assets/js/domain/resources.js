import { rollDie } from "./dice.js";

const VALID_HIT_DICE = new Set([6, 8, 10, 12]);
const SHORT_REST_RECOVERY = new Set(["short", "short-rest", "short-or-long-rest"]);
const LONG_REST_RECOVERY = new Set([
  "long", "long-rest", "short", "short-rest", "short-or-long-rest",
  "short-rest-once-per-long-rest", "long-rest-or-spell-slot", "long-rest-or-repair", "long-rest-or-dm-trigger"
]);

export function getHitDiceState(character) {
  const total = Number.isInteger(character?.hitDice?.total) ? character.hitDice.total : (Number.isInteger(character?.level) ? character.level : 1);
  const spent = Number.isInteger(character?.hitDice?.spent) ? character.hitDice.spent : 0;
  const die = Number.isInteger(character?.hitDice?.die) ? character.hitDice.die : null;
  return { total, spent: Math.min(Math.max(spent, 0), total), available: Math.max(0, total - spent), die };
}

export function rollHitDice(character, count) {
  const state = getHitDiceState(character);
  if (!VALID_HIT_DICE.has(state.die)) throw new Error("Defina um dado de vida válido na edição do personagem.");
  if (!Number.isInteger(count) || count < 1 || count > state.available) {
    throw new RangeError("Você pode rolar de 1 até " + state.available + " dados de vida.");
  }
  const constitutionModifier = Number.isInteger(character.abilityModifiers?.constitution)
    ? character.abilityModifiers.constitution
    : Math.floor(((character.abilityScores?.constitution ?? 10) - 10) / 2);
  const rolls = Array.from({ length: count }, () => {
    const die = rollDie(state.die);
    return { die, constitutionModifier, healing: Math.max(0, die + constitutionModifier) };
  });
  const rawHealing = rolls.reduce((sum, item) => sum + item.healing, 0);
  const maxHp = Number.isInteger(character.maxHp) ? character.maxHp : null;
  if (maxHp === null) throw new Error("Defina os PV máximos antes de gastar dados de vida para recuperação.");
  const currentHp = Number.isInteger(character.currentHp) ? character.currentHp : 0;
  const actualHealing = Math.min(rawHealing, Math.max(0, maxHp - currentHp));
  const nextCharacter = {
    ...character,
    currentHp: Math.min(maxHp, currentHp + actualHealing),
    hitDice: { total: state.total, spent: state.spent + count, die: state.die }
  };
  return { character: nextCharacter, rolls, rawHealing, actualHealing, hitDice: getHitDiceState(nextCharacter) };
}

export function resolveResourceMaximum(resource, character) {
  const level = Number(character?.level || 1);
  const proficiency = Number(character?.proficiencyBonus || 2);
  if (resource?.availableAt && level < resource.availableAt) return 0;
  if (resource?.recovery === "none" || /à vontade|ilimitado/i.test(String(resource?.maximum || ""))) return null;
  if (Array.isArray(resource?.maximumByLevel)) {
    const entry = resource.maximumByLevel.find((item) => level >= item.from && (item.to === undefined || level <= item.to));
    return entry ? Math.max(0, Number(entry.factor) * level) : 0;
  }
  if (resource?.maximumByAbility) {
    const score = Number(character?.abilityScores?.[resource.maximumByAbility] ?? 10);
    const modifier = Math.floor((score - 10) / 2);
    return Math.max(resource.minimum || 0,
      (modifier + (resource.maximumModifierPlus || 0)) * (resource.maximumModifierTimes || 1));
  }
  if (resource?.maximumByCharacterLevelPlus !== undefined) {
    return Math.max(0, level + Number(resource.maximumByCharacterLevelPlus || 0));
  }
  if (resource?.maximumByCharacterLevel) return level;
  const maximum = resource?.maximum;
  if (typeof maximum === "number") return Math.max(0, maximum);
  if (maximum && typeof maximum === "object" && Array.isArray(maximum.byLevel)) {
    const entry = maximum.byLevel.find((item) => level >= item.from && (item.to === undefined || level <= item.to));
    if (!entry || /ilimitado/i.test(String(entry.value))) return null;
    return typeof entry.value === "number" ? Math.max(0, entry.value) : null;
  }
  if (typeof maximum === "string") {
    if (/bônus de proficiência/i.test(maximum)) return proficiency;
    if (/nível de (?:monge|feiticeiro|personagem)/i.test(maximum)) return level;
    const uses = maximum.match(/\b(\d+)\s*(?:uso|usos|vez|vezes|elixir|canhão|magia)/i);
    if (uses) return Number(uses[1]);
  }
  return undefined;
}

export function buildResourceState(character, definitions = [], previousState = character?.resourceState || {}) {
  const next = {};
  const level = Number(character?.level || 1);
  for (const definition of definitions) {
    const key = definition.key;
    const resource = definition.resource;
    if (!key || !resource || !resource.recovery || resource.recovery === "none" ||
        String(resource.recovery).startsWith("shared:") || resource.recovery === "rage-use" ||
        resource.recovery === "spell-slots") continue;
    const maximum = resolveResourceMaximum(resource, character);
    if (maximum === null || maximum === undefined || maximum <= 0) continue;
    const effectiveRecovery = resource.recoveryChangesAt && level >= resource.recoveryChangesAt.level
      ? resource.recoveryChangesAt.recovery
      : resource.recovery;
    const previous = previousState[key];
    const spent = Math.min(maximum, Math.max(0, Number(previous?.spent || 0)));
    next[key] = {
      key,
      id: resource.id,
      name: resource.name || definition.name || resource.id,
      maximum,
      spent,
      remaining: Math.max(0, maximum - spent),
      recovery: effectiveRecovery,
      unit: resource.unit || definition.unit || "uso(s)",
      owner: definition.owner || "",
      notes: resource.notes || "",
      activation: resource.activation || ""
    };
  }
  return next;
}

export function spendResource(character, key, amount = 1, definitions = []) {
  if (!Number.isInteger(amount) || amount < 1) throw new RangeError("A quantidade a gastar deve ser um inteiro positivo.");
  const resourceState = Object.keys(character.resourceState || {}).length
    ? character.resourceState
    : buildResourceState(character, definitions);
  const resource = resourceState[key];
  if (!resource) throw new Error("Este recurso não possui contador configurado.");
  if (resource.remaining < amount) throw new Error("Usos insuficientes de " + resource.name + ".");
  const spent = resource.spent + amount;
  const updatedResource = { ...resource, spent, remaining: resource.maximum - spent };
  return { ...character, resourceState: { ...resourceState, [key]: updatedResource } };
}

export function completeShortRest(character) {
  const spellSlots = character.spellSlots || { max: {}, spent: {}, recovery: "long" };
  const spentSlots = ["short", "short-rest", "short-or-long-rest"].includes(spellSlots.recovery)
    ? Object.fromEntries(Object.keys(spellSlots.max || {}).map((level) => [level, 0]))
    : (spellSlots.spent || {});
  const resourceState = Object.fromEntries(Object.entries(character.resourceState || {}).map(([key, resource]) => {
    if (SHORT_REST_RECOVERY.has(resource.recovery)) {
      return [key, { ...resource, spent: 0, remaining: resource.maximum }];
    }
    return [key, resource];
  }));
  return {
    ...character,
    spellSlots: { ...spellSlots, spent: spentSlots },
    resourceState,
    lastShortRestAt: new Date().toISOString()
  };
}

export function completeLongRest(character, now = Date.now()) {
  const currentHp = Number.isInteger(character.currentHp) ? character.currentHp : 0;
  if (character.deathSaves?.dead) throw new Error("Um personagem morto não recebe os benefícios de um descanso longo.");
  if (currentHp < 1) throw new Error("O personagem precisa ter pelo menos 1 ponto de vida no início do descanso longo.");
  const lastRest = character.lastLongRestAt ? Date.parse(character.lastLongRestAt) : NaN;
  if (Number.isFinite(lastRest) && now - lastRest < 24 * 60 * 60 * 1000) {
    throw new Error("O personagem já recebeu os benefícios de um descanso longo nas últimas 24 horas.");
  }
  const state = getHitDiceState(character);
  const regained = Math.min(state.spent, Math.max(1, Math.floor(state.total / 2)));
  const spellSlots = character.spellSlots || { max: {}, spent: {} };
  const resetSpellSlots = Object.fromEntries(Object.keys(spellSlots.max || {}).map((level) => [level, 0]));
  const resourceState = Object.fromEntries(Object.entries(character.resourceState || {}).map(([key, resource]) => {
    if (LONG_REST_RECOVERY.has(resource.recovery)) {
      return [key, { ...resource, spent: 0, remaining: resource.maximum }];
    }
    return [key, resource];
  }));
  return {
    ...character,
    currentHp: Number.isInteger(character.maxHp) ? character.maxHp : currentHp,
    temporaryHp: 0,
    hitDice: { total: state.total, spent: state.spent - regained, die: state.die },
    spellSlots: { ...spellSlots, max: spellSlots.max || {}, spent: resetSpellSlots },
    resourceState,
    concentration: null,
    deathSaves: { successes: 0, failures: 0, stable: false, dead: false },
    recoveryActionsUsed: [],
    lastShortRestAt: null,
    lastLongRestAt: new Date(now).toISOString()
  };
}

export function restoreSpellSlots(character, selections, maximumTotal, recoveryActionId, maximumSlotLevel = 5) {
  if (!Array.isArray(selections) || !Number.isInteger(maximumTotal) || maximumTotal < 1) {
    throw new RangeError("Seleção de recuperação de espaços inválida.");
  }
  if (!character.lastShortRestAt) throw new Error("Conclua um descanso curto antes de usar esta característica.");
  const used = character.recoveryActionsUsed || [];
  if (recoveryActionId && used.includes(recoveryActionId)) {
    throw new Error("Esta recuperação já foi usada desde o último descanso longo.");
  }
  const slots = character.spellSlots || { max: {}, spent: {} };
  const spent = { ...(slots.spent || {}) };
  let total = 0;
  for (const selection of selections) {
    if (!Number.isInteger(selection.level) || !Number.isInteger(selection.count) || selection.count < 0) {
      throw new RangeError("Os círculos e quantidades precisam ser inteiros não negativos.");
    }
    if (selection.count === 0) continue;
    if (selection.level < 1 || selection.level > maximumSlotLevel) {
      throw new RangeError("Esta característica não recupera espaços desse círculo.");
    }
    const current = Number(spent[selection.level] || 0);
    if (selection.count > current) throw new Error("Você selecionou mais espaços do que os gastos nesse círculo.");
    total += selection.level * selection.count;
    spent[selection.level] = current - selection.count;
  }
  if (total < 1) throw new Error("Escolha pelo menos um espaço para recuperar.");
  if (total > maximumTotal) throw new Error("A soma dos círculos ultrapassa o limite de " + maximumTotal + ".");
  return {
    ...character,
    spellSlots: { ...slots, spent },
    recoveryActionsUsed: recoveryActionId ? [...used, recoveryActionId] : used
  };
}

export function spendSpellSlot(character, spellLevel) {
  if (!Number.isInteger(spellLevel) || spellLevel < 1 || spellLevel > 9) {
    throw new RangeError("Nível de espaço de magia inválido.");
  }
  const slots = character.spellSlots || { max: {}, spent: {} };
  const maximum = Number(slots.max?.[spellLevel] || 0);
  const spent = Number(slots.spent?.[spellLevel] || 0);
  if (maximum <= spent) throw new Error("Não há espaços de nível " + spellLevel + " disponíveis.");
  return {
    ...character,
    spellSlots: {
      ...slots,
      max: { ...slots.max },
      spent: { ...slots.spent, [spellLevel]: spent + 1 }
    }
  };
}

export function applyDamageToCharacter(character, amount, damageType = "não especificado") {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError("O dano deve ser um inteiro não negativo.");
  const currentHp = Number.isInteger(character.currentHp) ? character.currentHp : 0;
  const temporaryHp = Math.max(0, Number.isInteger(character.temporaryHp) ? character.temporaryHp : 0);
  const absorbedByTemporaryHp = Math.min(temporaryHp, amount);
  const hitPointDamage = amount - absorbedByTemporaryHp;
  const nextTemporaryHp = temporaryHp - absorbedByTemporaryHp;
  const nextHp = Math.max(0, currentHp - hitPointDamage);
  const reachedZero = currentHp > 0 && nextHp === 0;
  return {
    ...character,
    currentHp: nextHp,
    temporaryHp: nextTemporaryHp,
    damageTaken: amount,
    damageAbsorbedByTemporaryHp: absorbedByTemporaryHp,
    hitPointDamage,
    lastDamageType: damageType,
    deathSaves: nextHp === 0
      ? (reachedZero ? { successes: 0, failures: 0 } : (character.deathSaves || { successes: 0, failures: 0 }))
      : character.deathSaves
  };
}

export function applyHealingToCharacter(character, amount) {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError("A cura deve ser um inteiro não negativo.");
  if (!Number.isInteger(character.maxHp)) throw new Error("PV máximos não definidos.");
  const currentHp = Number.isInteger(character.currentHp) ? character.currentHp : 0;
  const actual = Math.min(amount, Math.max(0, character.maxHp - currentHp));
  const nextHp = currentHp + actual;
  return {
    ...character,
    currentHp: nextHp,
    deathSaves: nextHp > 0 ? { successes: 0, failures: 0 } : character.deathSaves
  };
}
