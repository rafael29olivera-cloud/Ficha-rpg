import { rollDie } from "./dice.js";

const VALID_HIT_DICE = new Set([6, 8, 10, 12]);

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
    throw new RangeError(`Você pode rolar de 1 até ${state.available} dados de vida.`);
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

export function completeShortRest(character) {
  const spellSlots = character.spellSlots || { max: {}, spent: {}, recovery: "long" };
  const spent = spellSlots.recovery === "short"
    ? Object.fromEntries(Object.keys(spellSlots.max || {}).map((level) => [level, 0]))
    : (spellSlots.spent || {});
  return {
    ...character,
    spellSlots: { ...spellSlots, spent },
    lastShortRestAt: new Date().toISOString()
  };
}

export function completeLongRest(character, now = Date.now()) {
  const currentHp = Number.isInteger(character.currentHp) ? character.currentHp : 0;
  if (currentHp < 1) throw new Error("O personagem precisa ter pelo menos 1 ponto de vida no início do descanso longo.");
  const lastRest = character.lastLongRestAt ? Date.parse(character.lastLongRestAt) : NaN;
  if (Number.isFinite(lastRest) && now - lastRest < 24 * 60 * 60 * 1000) {
    throw new Error("O personagem já recebeu os benefícios de um descanso longo nas últimas 24 horas.");
  }

  const state = getHitDiceState(character);
  const regained = Math.min(state.spent, Math.max(1, Math.floor(state.total / 2)));
  const spellSlots = character.spellSlots || { max: {}, spent: {} };
  const resetSpellSlots = Object.fromEntries(
    Object.keys(spellSlots.max || {}).map((level) => [level, 0])
  );

  return {
    ...character,
    currentHp: Number.isInteger(character.maxHp) ? character.maxHp : currentHp,
    hitDice: { total: state.total, spent: state.spent - regained, die: state.die },
    spellSlots: { ...spellSlots, max: spellSlots.max || {}, spent: resetSpellSlots },
    lastLongRestAt: new Date(now).toISOString()
  };
}

export function spendSpellSlot(character, spellLevel) {
  if (!Number.isInteger(spellLevel) || spellLevel < 1 || spellLevel > 9) {
    throw new RangeError("Nível de espaço de magia inválido.");
  }
  const slots = character.spellSlots || { max: {}, spent: {} };
  const maximum = Number(slots.max?.[spellLevel] || 0);
  const spent = Number(slots.spent?.[spellLevel] || 0);
  if (maximum <= spent) throw new Error(`Não há espaços de nível ${spellLevel} disponíveis.`);
  return {
    ...character,
    spellSlots: {
      ...slots,
      max: { ...slots.max },
      spent: { ...slots.spent, [spellLevel]: spent + 1 }
    }
  };
}