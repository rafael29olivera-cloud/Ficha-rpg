const VALID_LEVELS = Number.isInteger;

function validateLevel(level) {
  if (!VALID_LEVELS(level) || level < 1 || level > 20) {
    throw new RangeError("O nível de Guerreiro precisa ser um inteiro entre 1 e 20.");
  }
}

export function getFighterAttackCount(level) {
  validateLevel(level);
  if (level >= 20) return 4;
  if (level >= 11) return 3;
  if (level >= 5) return 2;
  return 1;
}

export function getActionSurgeMaximum(level) {
  validateLevel(level);
  if (level < 2) return 0;
  return level >= 17 ? 2 : 1;
}

export function getIndomitableMaximum(level) {
  validateLevel(level);
  if (level < 9) return 0;
  if (level >= 17) return 3;
  if (level >= 13) return 2;
  return 1;
}

export function getBattleMasterSuperiorityDiceMaximum(level) {
  validateLevel(level);
  if (level < 3) return 0;
  if (level >= 15) return 6;
  if (level >= 7) return 5;
  return 4;
}

export function getBattleMasterSuperiorityDie(level) {
  validateLevel(level);
  if (level < 3) return null;
  if (level >= 18) return "d12";
  if (level >= 10) return "d10";
  return "d8";
}

export function getEchoUnleashIncarnationMaximum(constitutionScore) {
  if (!Number.isFinite(constitutionScore) || constitutionScore < 1 || constitutionScore > 30) {
    throw new RangeError("Constituição deve estar entre 1 e 30.");
  }
  return Math.max(1, Math.floor((constitutionScore - 10) / 2));
}
