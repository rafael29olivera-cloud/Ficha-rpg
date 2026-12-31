const SLOT_CREATION_COST = Object.freeze({ 1: 2, 2: 3, 3: 5, 4: 6, 5: 7 });
const METAMAGIC_COSTS = Object.freeze({
  "careful-spell": 1,
  "distant-spell": 1,
  "empowered-spell": 1,
  "extended-spell": 1,
  "heightened-spell": 3,
  "quickened-spell": 2,
  "subtle-spell": 1,
  "seeking-spell": 2,
  "transmuted-spell": 1
});

function integer(value, name, min = 0) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new RangeError(`${name} precisa ser um inteiro maior ou igual a ${min}.`);
  return n;
}

export function getSorceryPointMaximum(level) {
  const n = integer(level, "Nível", 1);
  if (n > 20) throw new RangeError("O nível de Feiticeiro não pode exceder 20.");
  return n >= 2 ? n : 0;
}

export function getMetamagicCost(optionId, spellLevel = 0) {
  if (optionId === "twinned-spell") {
    const level = integer(spellLevel, "Círculo da magia");
    return Math.max(1, level);
  }
  const cost = METAMAGIC_COSTS[optionId];
  if (cost === undefined) throw new RangeError("Opção de Metamagia desconhecida.");
  return cost;
}

export function spendSorceryPoints(state, amount) {
  const cost = integer(amount, "Custo", 1);
  const current = integer(state?.sorceryPoints ?? 0, "Pontos atuais");
  if (current < cost) throw new RangeError("Pontos de Feitiçaria insuficientes.");
  return { ...state, sorceryPoints: current - cost };
}

export function recoverSorceryPoints(state, amount, level) {
  const maximum = getSorceryPointMaximum(level);
  const current = integer(state?.sorceryPoints ?? 0, "Pontos atuais");
  const gain = integer(amount, "Recuperação");
  return { ...state, sorceryPoints: Math.min(maximum, current + gain) };
}

export function convertSpellSlotToSorceryPoints(state, slotLevel, level) {
  const slot = integer(slotLevel, "Círculo do espaço", 1);
  if (slot > 9) throw new RangeError("Espaço de magia inválido.");
  const slots = { ...(state?.spellSlots || {}) };
  const available = integer(slots[slot] ?? 0, "Espaços disponíveis");
  if (available < 1) throw new RangeError("Não há espaço desse círculo disponível.");
  const current = integer(state?.sorceryPoints ?? 0, "Pontos atuais");
  const maximum = getSorceryPointMaximum(level);
  if (current + slot > maximum) throw new RangeError("A conversão excederia o máximo de Pontos de Feitiçaria.");
  slots[slot] = available - 1;
  return { ...state, spellSlots: slots, sorceryPoints: current + slot };
}

export function createSpellSlotFromSorceryPoints(state, slotLevel, level) {
  const slot = integer(slotLevel, "Círculo do espaço", 1);
  if (slot > 5) throw new RangeError("Fonte de Magia só cria espaços até o 5º círculo.");
  const minimumLevel = ({ 1: 2, 2: 3, 3: 5, 4: 7, 5: 9 })[slot];
  if (level < minimumLevel) throw new RangeError("Seu nível de Feiticeiro ainda não permite criar esse círculo.");
  const cost = SLOT_CREATION_COST[slot];
  const spent = spendSorceryPoints(state, cost);
  const created = { ...(spent.createdSpellSlots || {}) };
  created[slot] = (created[slot] || 0) + 1;
  const slots = { ...(spent.spellSlots || {}) };
  slots[slot] = (slots[slot] || 0) + 1;
  return { ...spent, spellSlots: slots, createdSpellSlots: created };
}

export function useSorcerousRestoration(state, level) {
  if (integer(level, "Nível", 1) < 20) throw new RangeError("Restauração Mística só é recebida no nível 20.");
  if (state?.sorcerousRestorationUsed) throw new RangeError("Restauração Mística já foi usada desde o último descanso longo.");
  const restored = recoverSorceryPoints(state, 4, level);
  return { ...restored, sorcerousRestorationUsed: true };
}

export function expireCreatedSpellSlotsOnLongRest(state) {
  const created = { ...(state?.createdSpellSlots || {}) };
  const slots = { ...(state?.spellSlots || {}) };
  for (const [rawLevel, rawCount] of Object.entries(created)) {
    const slot = Number(rawLevel);
    slots[slot] = Math.max(0, Number(slots[slot] || 0) - Number(rawCount || 0));
  }
  return { ...state, spellSlots: slots, createdSpellSlots: {}, sorcerousRestorationUsed: false };
}

export function validateMetamagicUse({ knownIds = [], optionIds = [], spellLevel = 0, spell = {}, sorceryPoints = 0 } = {}) {
  const errors = [];
  if (!Array.isArray(optionIds) || optionIds.length < 1 || optionIds.length > 2) {
    errors.push("Escolha uma Metamagia; somente opções compatíveis podem ser combinadas.");
    return { valid: false, errors, cost: 0 };
  }
  const unique = [...new Set(optionIds)];
  if (unique.length !== optionIds.length) errors.push("A mesma Metamagia não pode ser aplicada duas vezes.");
  for (const id of unique) if (!knownIds.includes(id)) errors.push(`Você não conhece a Metamagia: ${id}.`);
  if (unique.length === 2 && !unique.some(id => ["empowered-spell", "seeking-spell"].includes(id))) {
    errors.push("Esta combinação não é permitida: somente Magia Potencializada ou Magia Buscadora podem ser combinadas com outra opção.");
  }
  const level = integer(spellLevel, "Círculo da magia");
  if (unique.includes("quickened-spell") && spell.castingTime !== "1 ação") errors.push("Magia Acelerada exige tempo de conjuração de 1 ação.");
  if (unique.includes("extended-spell") && !(Number(spell.durationMinutes) >= 1)) errors.push("Magia Estendida exige duração de pelo menos 1 minuto.");
  if (unique.includes("distant-spell") && !(spell.rangeFeet >= 5 || spell.range === "Toque")) errors.push("Magia Distante exige alcance de pelo menos 1,5 m ou Toque.");
  if (unique.includes("subtle-spell") && !((spell.components || []).includes("V") || (spell.components || []).includes("S"))) errors.push("Magia Sutil não tem componente verbal ou somático para remover.");
  if (unique.includes("heightened-spell") && !spell.savingThrow) errors.push("Magia Elevada exige uma magia que force teste de resistência.");
  if (unique.includes("twinned-spell") && (spell.range === "Pessoal" || spell.targetsMultiple || spell.canTargetMultipleAtSlot)) errors.push("Magia Geminada exige alcance diferente de Pessoal e incapacidade de atingir mais de um alvo no círculo usado.");
  if (unique.includes("transmuted-spell") && !(spell.damageTypes || []).some(type => ["ácido", "frio", "fogo", "elétrico", "veneno", "trovejante"].includes(type))) errors.push("Magia Transmutada exige dano de um dos seis tipos permitidos.");
  const cost = unique.reduce((sum, id) => sum + getMetamagicCost(id, level), 0);
  if (integer(sorceryPoints, "Pontos atuais") < cost) errors.push("Pontos de Feitiçaria insuficientes.");
  return { valid: errors.length === 0, errors, cost };
}
