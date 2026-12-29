const VALID_LEVELS = Number.isInteger;

export function getMartialArtsDie(level) {
  if (!VALID_LEVELS(level) || level < 1 || level > 20) {
    throw new RangeError("O nível de Monge precisa estar entre 1 e 20.");
  }
  if (level >= 17) return "1d10";
  if (level >= 11) return "1d8";
  if (level >= 5) return "1d6";
  return "1d4";
}

export function getUnarmoredMovementBonusFeet(level) {
  if (!VALID_LEVELS(level) || level < 1 || level > 20) {
    throw new RangeError("O nível precisa estar entre 1 e 20.");
  }
  if (level < 2) return 0;
  if (level < 6) return 10;
  if (level < 10) return 15;
  if (level < 14) return 20;
  if (level < 18) return 25;
  return 30;
}

export function getMonkMovementSpeedFeet(baseSpeedFeet, level, { wearingArmor = false, wieldingShield = false } = {}) {
  if (!Number.isFinite(baseSpeedFeet) || baseSpeedFeet < 0) {
    throw new RangeError("O deslocamento base precisa ser um número não negativo.");
  }
  const bonus = wearingArmor || wieldingShield ? 0 : getUnarmoredMovementBonusFeet(level);
  return { baseSpeedFeet, bonusFeet: bonus, totalFeet: baseSpeedFeet + bonus };
}

export function getKiSaveDC(character) {
  const level = Number(character?.level || 1);
  const proficiency = Number(character?.proficiencyBonus || (level >= 17 ? 6 : level >= 13 ? 5 : level >= 9 ? 4 : level >= 5 ? 3 : 2));
  const wisdom = Math.floor((Number(character?.abilityScores?.wisdom ?? 10) - 10) / 2);
  return 8 + proficiency + wisdom;
}

/**
 * Number of attacks made with the Attack action under the 2014 class rules.
 * Pact of the Blade's Thirsting Blade is handled separately by the Warlock rules.
 */
export function getClassAttackCount(classId, level) {
  if (!VALID_LEVELS(level) || level < 1 || level > 20) {
    throw new RangeError("O nível precisa estar entre 1 e 20.");
  }
  if (classId === "fighter") {
    if (level >= 20) return 4;
    if (level >= 11) return 3;
    if (level >= 5) return 2;
    return 1;
  }
  if (["barbarian", "monk", "paladin", "ranger"].includes(classId) && level >= 5) return 2;
  return 1;
}

export function feetToMeters(feet) {
  if (!Number.isFinite(feet) || feet < 0) throw new RangeError("A distância em pés precisa ser não negativa.");
  return Math.round(feet * 0.3048 * 2) / 2;
}
