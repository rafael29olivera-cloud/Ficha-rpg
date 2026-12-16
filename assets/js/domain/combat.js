import { rollDie } from "./dice.js";

const VALID_DAMAGE_DICE = new Set([4, 6, 8, 10, 12, 20, 100]);

function getD20Rolls(mode = "normal") {
  const normalized = ["advantage", "disadvantage"].includes(mode) ? mode : "normal";
  const rolls = normalized === "normal" ? [rollDie(20)] : [rollDie(20), rollDie(20)];
  const natural = normalized === "advantage"
    ? Math.max(...rolls)
    : normalized === "disadvantage"
      ? Math.min(...rolls)
      : rolls[0];
  return { mode: normalized, rolls, natural };
}

export function rollD20Test({ modifier = 0, mode = "normal", dc = null } = {}) {
  if (!Number.isInteger(modifier) || modifier < -100 || modifier > 100) {
    throw new RangeError("Modificador de teste inválido.");
  }
  if (dc !== null && (!Number.isInteger(dc) || dc < 0 || dc > 100)) {
    throw new RangeError("A CD precisa ser um inteiro entre 0 e 100.");
  }
  const result = getD20Rolls(mode);
  const total = result.natural + modifier;
  return { ...result, modifier, total, dc, success: dc === null ? null : total >= dc };
}

export function rollAttack({ attackBonus = 0, targetAC = null, mode = "normal", criticalThreshold = 20 } = {}) {
  if (!Number.isInteger(attackBonus) || attackBonus < -100 || attackBonus > 100) {
    throw new RangeError("Bônus de ataque inválido.");
  }
  if (targetAC !== null && (!Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100)) {
    throw new RangeError("A CA do alvo precisa ser um inteiro entre 0 e 100.");
  }
  const result = getD20Rolls(mode);
  const total = result.natural + attackBonus;
  const critical = result.natural >= criticalThreshold;
  const hit = result.natural === 1 ? false : critical ? true : targetAC === null ? null : total >= targetAC;
  return { ...result, attackBonus, total, targetAC, hit, critical, naturalMiss: result.natural === 1 };
}

export function parseDamageFormula(formula, { modifier = 0, critical = false } = {}) {
  if (!Number.isInteger(modifier) || modifier < -100 || modifier > 100) {
    throw new RangeError("Modificador de dano inválido.");
  }
  const source = String(formula || "").trim().replace(/−/g, "-");
  if (!source) throw new Error("Informe uma fórmula de dano.");
  const token = /([+-]?)\s*(?:(\d+)\s*d\s*(\d+)|(MOD)|(\d+))/gi;
  const terms = [];
  let flatModifier = 0;
  let cursor = 0;
  let match;
  while ((match = token.exec(source)) !== null) {
    const between = source.slice(cursor, match.index);
    if (between.trim() && !/^[+\-\s]+$/.test(between)) {
      throw new Error("Fórmula inválida. Exemplo: 1d8 + MOD.");
    }
    const sign = match[1] === "-" ? -1 : 1;
    if (match[2] && match[3]) {
      const count = Number(match[2]);
      const sides = Number(match[3]);
      if (count < 1 || count > 100 || !VALID_DAMAGE_DICE.has(sides)) {
        throw new RangeError("A fórmula contém quantidade ou tipo de dado não suportado.");
      }
      terms.push({ count: critical ? count * 2 : count, sides, sign });
    } else if (match[4]) {
      flatModifier += sign * modifier;
    } else if (match[5]) {
      flatModifier += sign * Number(match[5]);
    }
    cursor = token.lastIndex;
  }
  const trailing = source.slice(cursor);
  if (trailing.trim() && !/^[+\-\s]+$/.test(trailing)) {
    throw new Error("Fórmula inválida. Exemplo: 1d8 + MOD.");
  }
  if (!terms.length && flatModifier === 0) throw new Error("A fórmula não contém dados nem modificadores.");
  return { terms, flatModifier, critical };
}

export function rollDamageFormula(formula, { modifier = 0, critical = false, minimum = 0 } = {}) {
  if (!Number.isInteger(minimum) || minimum < 0) throw new RangeError("Dano mínimo inválido.");
  const parsed = parseDamageFormula(formula, { modifier, critical });
  const rolls = parsed.terms.map((term) => {
    const dice = Array.from({ length: term.count }, () => rollDie(term.sides));
    const subtotal = dice.reduce((sum, value) => sum + value, 0) * term.sign;
    return { ...term, rolls: dice, subtotal };
  });
  const diceTotal = rolls.reduce((sum, item) => sum + item.subtotal, 0);
  const rawTotal = diceTotal + parsed.flatModifier;
  return {
    formula: String(formula),
    critical,
    rolls,
    diceTotal,
    modifier: parsed.flatModifier,
    rawTotal,
    total: Math.max(minimum, rawTotal)
  };
}


/**
 * Resolve the damage of every hit in one weapon-attack sequence.
 * Flat bonuses are applied per hit; Hex and Eldritch Smite dice double on a
 * critical hit; Necrotic Shroud is applied to only the first hit in the turn.
 */
export function rollWeaponDamageSequence({
  attack,
  abilityModifier = 0,
  applyHex = false,
  shroudDamage = 0,
  smiteAttackNumber = null,
  smiteSlotLevel = null,
  rollDamage = rollDamageFormula
} = {}) {
  if (!attack || typeof attack !== "object") throw new TypeError("Não há uma jogada de ataque para calcular o dano.");
  if (!Number.isInteger(abilityModifier) || abilityModifier < -100 || abilityModifier > 100) {
    throw new RangeError("Modificador de dano inválido.");
  }
  if (!Number.isInteger(shroudDamage) || shroudDamage < 0) {
    throw new RangeError("O bônus do Manto Necrótico precisa ser um inteiro não negativo.");
  }
  const useSmite = smiteAttackNumber !== null && smiteAttackNumber !== undefined && smiteAttackNumber !== "";
  if (useSmite) {
    if (!Number.isInteger(Number(smiteAttackNumber)) || Number(smiteAttackNumber) < 1) {
      throw new RangeError("Escolha um ataque válido para o Golpe Místico.");
    }
    if (!Number.isInteger(Number(smiteSlotLevel)) || Number(smiteSlotLevel) < 1 || Number(smiteSlotLevel) > 9) {
      throw new RangeError("Escolha um círculo válido para o espaço do Golpe Místico.");
    }
  }

  const sequence = (Array.isArray(attack.attacks) && attack.attacks.length
    ? attack.attacks
    : [attack])
    .map((entry, index) => ({ entry, attackNumber: index + 1 }))
    .filter(({ entry }) => entry.hit !== false);

  let shroudApplied = false;
  const results = sequence.map(({ entry, attackNumber }) => {
    const critical = Boolean(entry.critical);
    const formula = entry.damageFormula || attack.damageFormula;
    const baseRoll = rollDamage(formula, { modifier: abilityModifier, critical });
    const equipmentBonus = Number(attack.flatDamageBonus || 0);
    const curseBonus = Number(attack.hexbladeCurseDamageBonus || 0);
    const lifedrinkerBonus = Number(attack.lifedrinkerDamageBonus || 0);
    const hexRoll = applyHex ? rollDamage("1d6", { critical }) : null;
    const smiteRoll = useSmite && attackNumber === Number(smiteAttackNumber)
      ? rollDamage((1 + Number(smiteSlotLevel)) + "d8", { critical })
      : null;
    const necroticShroud = shroudDamage > 0 && !shroudApplied ? shroudDamage : 0;
    if (necroticShroud > 0) shroudApplied = true;
    const hexDamage = Number(hexRoll?.total || 0);
    const smiteDamage = Number(smiteRoll?.total || 0);
    const total = baseRoll.total + equipmentBonus + curseBonus + lifedrinkerBonus +
      hexDamage + smiteDamage + necroticShroud;
    return {
      attackNumber,
      critical,
      formula,
      baseRoll,
      baseDamage: baseRoll.total,
      equipmentBonus,
      curseBonus,
      lifedrinkerBonus,
      hexRoll,
      hexDamage,
      smiteRoll,
      smiteDamage,
      necroticShroud,
      total
    };
  });

  return {
    attacks: results,
    totalDamage: results.reduce((sum, result) => sum + result.total, 0),
    shroudApplied,
    smiteApplied: results.some((result) => result.smiteDamage > 0),
    smiteDamage: results.reduce((sum, result) => sum + result.smiteDamage, 0)
  };
}
