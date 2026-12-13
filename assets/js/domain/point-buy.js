import { ABILITIES } from "./abilities.js";

export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_COSTS = Object.freeze({
  8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9
});

export function getPointBuyCost(score) {
  return POINT_BUY_COSTS[score] ?? null;
}

export function getPointBuySpent(scores) {
  return ABILITIES.reduce((total, ability) => {
    const cost = getPointBuyCost(scores?.[ability.id]);
    return total + (cost === null ? 0 : cost);
  }, 0);
}

export function getPointBuyRemaining(scores, budget = POINT_BUY_BUDGET) {
  return budget - getPointBuySpent(scores);
}

export function validatePointBuyScores(scores, budget = POINT_BUY_BUDGET) {
  const invalid = ABILITIES.find(({ id }) => getPointBuyCost(scores?.[id]) === null);
  if (invalid) {
    return { valid: false, reason: `${invalid.label} precisa ficar entre 8 e 15 antes dos bônus raciais.` };
  }
  const spent = getPointBuySpent(scores);
  if (spent > budget) {
    return { valid: false, spent, remaining: budget - spent, reason: `Você ultrapassou o orçamento em ${spent - budget} pontos.` };
  }
  return { valid: true, spent, remaining: budget - spent };
}

export function getRacialIncreaseTokens(race, subrace) {
  const tokens = [];
  const sources = subrace?.replacesRaceAbilityBonuses ? [subrace] : [race, subrace];
  for (const source of sources) {
    if (!source) continue;
    for (const [abilityId, amount] of Object.entries(source.abilityBonuses || {})) {
      if (!ABILITIES.some((ability) => ability.id === abilityId) || !Number.isInteger(amount) || amount <= 0) continue;
      tokens.push({
        id: `${source.id}-${abilityId}`,
        sourceName: source.name,
        amount,
        defaultAbility: abilityId,
        allowedAbilities: [abilityId],
        flexible: false
      });
    }
    for (const [abilityId, amount] of Object.entries(source.abilityPenalties || {})) {
      if (!ABILITIES.some((ability) => ability.id === abilityId) || !Number.isInteger(amount) || amount >= 0) continue;
      tokens.push({
        id: `${source.id}-penalty-${abilityId}`,
        sourceName: source.name,
        amount,
        defaultAbility: abilityId,
        allowedAbilities: [abilityId],
        flexible: false,
        fixedPenalty: true
      });
    }
    const choice = source.choiceBonuses;
    const hasValidAmounts = Array.isArray(choice?.amounts) &&
      choice.amounts.length >= Number(choice.count || 0) &&
      choice.amounts.slice(0, Number(choice.count || 0)).every(Number.isInteger);
    if (choice && Number.isInteger(choice.count) && (Number.isInteger(choice.amount) || hasValidAmounts) && Array.isArray(choice.abilities)) {
      for (let index = 0; index < choice.count; index += 1) {
        tokens.push({
          id: `${source.id}-choice-${index + 1}`,
          sourceName: source.name,
          amount: Array.isArray(choice.amounts) ? Number(choice.amounts[index] ?? choice.amount) : choice.amount,
          defaultAbility: choice.defaults?.[index] || choice.abilities[index] || choice.abilities[0],
          allowedAbilities: choice.abilities.filter((id) => ABILITIES.some((ability) => ability.id === id)),
          flexible: true,
          allowOneDuplicate: Boolean(choice.allowOneDuplicate)
        });
      }
    }
  }
  return tokens;
}

export function makeDefaultRacialAllocations(tokens, mode = "fixed") {
  const used = new Set();
  const allocations = {};
  for (const token of tokens) {
    if (token.fixedPenalty || (mode === "fixed" && !token.flexible)) continue;
    const candidates = mode === "tasha"
      ? ABILITIES.map((ability) => ability.id)
      : token.allowedAbilities;
    const preferred = token.defaultAbility;
    let target = candidates.includes(preferred) && !used.has(preferred) ? preferred : null;
    if (!target) target = candidates.find((abilityId) => !used.has(abilityId)) || "";
    if (target) {
      allocations[token.id] = target;
      used.add(target);
    }
  }
  return allocations;
}

export function resolveRacialAbilityBonuses(race, subrace, mode = "fixed", allocations = {}) {
  const tokens = getRacialIncreaseTokens(race, subrace);
  const bonuses = Object.fromEntries(ABILITIES.map(({ id }) => [id, 0]));
  const usedTargets = new Set();
  const targetCounts = new Map();
  const resolved = [];

  for (const token of tokens) {
    // O modo Tasha substitui o traço original de aumento de atributo, incluindo reduções antigas.
    if (mode === "tasha" && token.fixedPenalty) continue;
    const movable = !token.fixedPenalty && (mode === "tasha" || token.flexible);
    const target = movable
      ? (allocations[token.id] || token.defaultAbility || "")
      : token.defaultAbility;

    if (!target || !ABILITIES.some((ability) => ability.id === target)) {
      return { valid: false, reason: `Escolha onde aplicar o bônus de ${token.sourceName}.`, bonuses, tokens };
    }
    if (movable) {
      const allowed = mode === "tasha" ? ABILITIES.map((ability) => ability.id) : token.allowedAbilities;
      if (!allowed.includes(target)) {
        return { valid: false, reason: `O bônus de ${token.sourceName} não pode ser aplicado a esse atributo.`, bonuses, tokens };
      }
      const currentCount = targetCounts.get(target) || 0;
      if (token.allowOneDuplicate ? currentCount >= 2 : usedTargets.has(target)) {
        const reason = token.allowOneDuplicate
          ? "Uma raça de Monstros do Multiverso permite no máximo dois aumentos no mesmo atributo."
          : "Cada aumento racial deve ser aplicado a um atributo diferente.";
        return { valid: false, reason, bonuses, tokens };
      }
      targetCounts.set(target, currentCount + 1);
      usedTargets.add(target);
    }

    bonuses[target] += token.amount;
    resolved.push({ tokenId: token.id, sourceName: token.sourceName, amount: token.amount, abilityId: target });
  }

  const flexibleTriples = tokens.filter((token) => token.allowOneDuplicate);
  if (flexibleTriples.length >= 3 && new Set(resolved.filter((item) => flexibleTriples.some((token) => token.id === item.tokenId)).map((item) => item.abilityId)).size < 2) {
    return { valid: false, reason: "Distribua os três aumentos em pelo menos dois atributos diferentes.", bonuses, tokens, resolved };
  }

  return { valid: true, bonuses, tokens, resolved };
}

export function applyRacialAbilityBonuses(baseScores, racialBonuses) {
  return Object.fromEntries(
    ABILITIES.map(({ id }) => [id, Number(baseScores[id]) + Number(racialBonuses[id] || 0)])
  );
}

export function validateFinalAbilityScores(scores) {
  const invalid = ABILITIES.find(({ id }) => !Number.isInteger(scores?.[id]) || scores[id] < 1 || scores[id] > 20);
  return invalid
    ? { valid: false, reason: `${invalid.label} ultrapassou o limite de 20 após os bônus de raça e progressão.` }
    : { valid: true };
}
