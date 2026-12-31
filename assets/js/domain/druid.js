/**
 * Regras de Forma Selvagem para D&D 5e 2014.
 * Este módulo calcula elegibilidade; a aplicação de estatísticas de bloco de criatura
 * e a transformação na interface ainda dependem da camada de jogo.
 */
const MOON_CR_BY_LEVEL = Object.freeze([
  { from: 2, to: 5, maxCR: 1 },
  { from: 6, to: 8, maxCR: 2 },
  { from: 9, to: 11, maxCR: 3 },
  { from: 12, to: 14, maxCR: 4 },
  { from: 15, to: 20, maxCR: 5 }
]);

export function getWildShapeLimits(level, circleId = null) {
  if (!Number.isInteger(level) || level < 1 || level > 20) {
    throw new RangeError("O nível de druida deve estar entre 1 e 20.");
  }
  if (level < 2) return { available: false, maxCR: 0, canSwim: false, canFly: false, durationHours: 0, uses: 0 };
  const moon = circleId === "moon";
  let maxCR = level >= 8 ? 1 : level >= 4 ? 0.5 : 0.25;
  let canSwim = level >= 4;
  let canFly = level >= 8;
  if (moon) {
    const entry = MOON_CR_BY_LEVEL.find(item => level >= item.from && level <= item.to);
    maxCR = entry.maxCR;
    canSwim = level >= 4;
    canFly = level >= 8;
  }
  return {
    available: true,
    maxCR,
    canSwim,
    canFly,
    durationHours: Math.max(1, Math.floor(level / 2)),
    uses: level >= 20 ? null : 2
  };
}

export function validateWildShapeForm(level, beast, circleId = null) {
  const limits = getWildShapeLimits(level, circleId);
  if (!limits.available) return { valid: false, reason: "Forma Selvagem só é liberada no nível 2." };
  if (!beast || beast.type !== "beast") return { valid: false, reason: "A forma escolhida precisa ser uma besta." };
  if (beast.seenBefore !== true) return { valid: false, reason: "Você precisa ter visto a besta antes." };
  const cr = Number(beast.challengeRating);
  if (!Number.isFinite(cr) || cr < 0 || cr > limits.maxCR) {
    return { valid: false, reason: "O ND da besta ultrapassa o limite da sua Forma Selvagem." };
  }
  if (Number(beast.flySpeed || 0) > 0 && !limits.canFly) {
    return { valid: false, reason: "Esta forma não pode ter deslocamento de voo no seu nível." };
  }
  if (Number(beast.swimSpeed || 0) > 0 && !limits.canSwim) {
    return { valid: false, reason: "Esta forma não pode ter deslocamento de natação no seu nível." };
  }
  return { valid: true, durationHours: limits.durationHours, limits };
}

export function getMoonElementalEligibility(level, circleId) {
  return circleId === "moon" && level >= 10;
}

export function getNaturalRecoveryBudget(level) {
  if (!Number.isInteger(level) || level < 2 || level > 20) {
    throw new RangeError("Recuperação Natural exige nível de druida entre 2 e 20.");
  }
  return { maximumSpellLevels: Math.ceil(level / 2), maximumSlotLevel: 5, uses: 1, recovery: "long-rest" };
}

export function validateNaturalRecovery(level, spentSlots) {
  const budget = getNaturalRecoveryBudget(level);
  if (!Array.isArray(spentSlots) || spentSlots.length === 0) {
    return { valid: false, reason: "Escolha ao menos um espaço gasto para recuperar." };
  }
  let total = 0;
  for (const item of spentSlots) {
    if (!Number.isInteger(item.level) || !Number.isInteger(item.count) || item.level < 1 || item.level > budget.maximumSlotLevel || item.count < 1) {
      return { valid: false, reason: "Recuperação Natural aceita espaços gastos de 1º a 5º círculo." };
    }
    total += item.level * item.count;
  }
  if (total > budget.maximumSpellLevels) {
    return { valid: false, reason: "A soma dos círculos excede o limite da Recuperação Natural." };
  }
  return { valid: true, recoveredSpellLevels: total, budget };
}
