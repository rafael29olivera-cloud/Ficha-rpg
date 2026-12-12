export const ABILITIES = [
  { id: "strength", label: "Força", short: "FOR" },
  { id: "dexterity", label: "Destreza", short: "DES" },
  { id: "constitution", label: "Constituição", short: "CON" },
  { id: "intelligence", label: "Inteligência", short: "INT" },
  { id: "wisdom", label: "Sabedoria", short: "SAB" },
  { id: "charisma", label: "Carisma", short: "CAR" }
];

export function isValidAbilityScore(score) {
  return Number.isInteger(score) && score >= 1 && score <= 30;
}

export function getAbilityModifier(score) {
  if (!isValidAbilityScore(score)) {
    throw new RangeError("O atributo precisa ser um número inteiro entre 1 e 30.");
  }
  return Math.floor((score - 10) / 2);
}

export function formatModifier(value) {
  return value >= 0 ? `+${value}` : String(value);
}

export function calculateAbilityModifiers(scores) {
  return Object.fromEntries(
    ABILITIES.map(({ id }) => [id, getAbilityModifier(scores[id])])
  );
}