const PROFICIENCY_BONUS_BY_LEVEL = [
  2, 2, 2, 2,
  3, 3, 3, 3,
  4, 4, 4, 4,
  5, 5, 5, 5,
  6, 6, 6, 6
];

export function getProficiencyBonus(level) {
  if (!Number.isInteger(level) || level < 1 || level > 20) {
    throw new RangeError("O nível precisa ser um número inteiro entre 1 e 20.");
  }
  return PROFICIENCY_BONUS_BY_LEVEL[level - 1];
}

/**
 * Recupera as características de classe desbloqueadas até o nível atual.
 * A classe declara níveis e IDs; os detalhes das características ficam em features.json.
 */
export function getUnlockedClassFeatureIds(classEntry, level) {
  if (!classEntry || !Array.isArray(classEntry.levels)) return [];
  return classEntry.levels
    .filter((entry) => Number.isInteger(entry.level) && entry.level <= level)
    .flatMap((entry) => Array.isArray(entry.featureIds) ? entry.featureIds : []);
}

export function getUnlockedFeatures(classEntry, level, featureCatalog) {
  const unlockedIds = new Set(getUnlockedClassFeatureIds(classEntry, level));
  return featureCatalog.filter((feature) => unlockedIds.has(feature.id));
}

export function getUnlockedSubclassFeatureIds(subclassEntry, level) {
  if (!subclassEntry || !Array.isArray(subclassEntry.levels)) return [];
  return subclassEntry.levels
    .filter((entry) => Number.isInteger(entry.level) && entry.level <= level)
    .flatMap((entry) => Array.isArray(entry.featureIds) ? entry.featureIds : []);
}

export function getUnlockedSubclassFeatures(subclassEntry, level, featureCatalog) {
  const unlockedIds = new Set(getUnlockedSubclassFeatureIds(subclassEntry, level));
  return featureCatalog.filter((feature) => unlockedIds.has(feature.id));
}

export function getAvailableClassChoices(classEntry, level) {
  if (!classEntry || !Array.isArray(classEntry.levels)) return [];
  return classEntry.levels
    .filter((entry) => Number.isInteger(entry.level) && entry.level <= level)
    .flatMap((entry) => (Array.isArray(entry.choices) ? entry.choices.map((choice) => ({
      ...choice,
      unlockedAtLevel: entry.level
    })) : []));
}

/**
 * Lista escolhas de classe liberadas até o nível atual.
 * A ficha salva as decisões separadamente; esta função só descreve o que já está disponível.
 */
export function getAvailableClassChoices(classEntry, level) {
  if (!classEntry || !Array.isArray(classEntry.levels)) return [];
  return classEntry.levels
    .filter((entry) => Number.isInteger(entry.level) && entry.level <= level)
    .flatMap((entry) => (Array.isArray(entry.choices) ? entry.choices.map((choice) => ({
      ...choice,
      unlockedAtLevel: entry.level
    })) : []));
}

/**
 * Calcula PV máximos com o valor fixo médio da classe:
 * máximo do dado no 1º nível e média arredondada para cima nos níveis seguintes.
 */
export function calculateMaximumHitPoints({ hitDie, level, constitutionModifier }) {
  const die = typeof hitDie === "string" ? Number(/^d(6|8|10|12)$/i.exec(hitDie)?.[1]) : hitDie;
  if (![6, 8, 10, 12].includes(die)) throw new RangeError("Dado de vida inválido.");
  if (!Number.isInteger(level) || level < 1 || level > 20) throw new RangeError("Nível inválido.");
  if (!Number.isInteger(constitutionModifier) || constitutionModifier < -5 || constitutionModifier > 10) {
    throw new RangeError("Modificador de Constituição inválido.");
  }
  const firstLevel = die + constitutionModifier;
  const averageAtHigherLevels = Math.ceil((die + 1) / 2) + constitutionModifier;
  return Math.max(1, firstLevel + ((level - 1) * averageAtHigherLevels));
}
