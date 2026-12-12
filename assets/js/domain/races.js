/**
 * Retorna as sub-raças vinculadas à raça escolhida.
 * O catálogo separado permite acrescentar opções sem alterar a interface.
 */
export function getSubracesForRace(race, subraces) {
  if (!race || !race.id || !Array.isArray(subraces) || race.subracePolicy === "none") return [];
  return subraces.filter((subrace) => subrace.raceId === race.id);
}

/**
 * Política aceita:
 * - required: o jogador deve escolher uma sub-raça, se houver opções.
 * - optional: a escolha fica disponível, mas não é obrigatória.
 * - none: não oferece sub-raça para essa raça.
 * Sem política explícita, a escolha é obrigatória se existirem opções vinculadas.
 */
export function isSubraceRequired(race, availableSubraces) {
  if (!race || !Array.isArray(availableSubraces) || availableSubraces.length === 0) return false;
  if (race.subracePolicy === "none" || race.subracePolicy === "optional") return false;
  return true;
}