export const MONK_ELEMENTAL_DISCIPLINES = Object.freeze([
  { id: "elemental-attunement", name: "Sintonia Elemental", minLevel: 3, kiCost: 0, activation: "action", kind: "utility", description: "Efeitos sensoriais inofensivos, acender/apagar fogo pequeno, aquecer/resfriar até 450 g de material ou moldar terra, fogo, água ou névoa em forma simples." },
  { id: "breath-of-winter", name: "Sopro do Inverno", minLevel: 17, kiCost: 6, activation: "action", kind: "spell", spell: "Cone de Frio" },
  { id: "clench-of-the-north-wind", name: "Punho do Vento Norte", minLevel: 6, kiCost: 3, activation: "action", kind: "spell", spell: "Imobilizar Pessoa" },
  { id: "eternal-mountain-defense", name: "Defesa da Montanha Eterna", minLevel: 17, kiCost: 5, activation: "action", kind: "spell", spell: "Pele de Pedra", target: "self" },
  { id: "fangs-of-the-fire-snake", name: "Presas da Serpente de Fogo", minLevel: 3, kiCost: 1, activation: "attack", kind: "strike", extraHitKi: 1 },
  { id: "fist-of-four-thunders", name: "Punho dos Quatro Trovões", minLevel: 3, kiCost: 2, activation: "action", kind: "spell", spell: "Onda Trovejante" },
  { id: "fist-of-unbroken-air", name: "Punho do Ar Inquebrável", minLevel: 3, kiCost: 2, activation: "action", kind: "damage", damageDice: "3d10", damageType: "contundente", extraDicePerKi: "1d10", save: "strength", notes: "Em falha, empurra até 6 m e derruba; em sucesso, sofre metade do dano." },
  { id: "flames-of-the-phoenix", name: "Chamas da Fênix", minLevel: 11, kiCost: 4, activation: "action", kind: "spell", spell: "Bola de Fogo" },
  { id: "gong-of-the-summit", name: "Gongo do Cume", minLevel: 6, kiCost: 3, activation: "action", kind: "spell", spell: "Despedaçar" },
  { id: "mist-stance", name: "Postura da Névoa", minLevel: 11, kiCost: 4, activation: "action", kind: "spell", spell: "Forma Gasosa", target: "self" },
  { id: "ride-the-wind", name: "Cavalgar o Vento", minLevel: 11, kiCost: 4, activation: "action", kind: "spell", spell: "Voar", target: "self" },
  { id: "river-of-hungry-flame", name: "Rio da Chama Faminta", minLevel: 17, kiCost: 5, activation: "action", kind: "spell", spell: "Muralha de Fogo" },
  { id: "rush-of-the-gale-spirits", name: "Ímpeto dos Espíritos da Ventania", minLevel: 3, kiCost: 2, activation: "action", kind: "spell", spell: "Lufada de Vento" },
  { id: "shape-the-flowing-river", name: "Moldar o Rio Corrente", minLevel: 3, kiCost: 1, activation: "action", kind: "utility", description: "Molda gelo ou água numa área de até 9 m por lado a até 36 m; não pode prender nem ferir criaturas." },
  { id: "sweeping-cinder-strike", name: "Golpe Abrasador Varredor", minLevel: 3, kiCost: 2, activation: "action", kind: "spell", spell: "Mãos Flamejantes" },
  { id: "water-whip", name: "Chicote de Água", minLevel: 3, kiCost: 2, activation: "action", kind: "damage", damageDice: "3d10", damageType: "contundente", extraDicePerKi: "1d10", save: "dexterity", notes: "Em falha, puxa até 7,5 m ou derruba; em sucesso, sofre metade do dano." },
  { id: "wave-of-rolling-earth", name: "Onda da Terra Rolante", minLevel: 17, kiCost: 6, activation: "action", kind: "spell", spell: "Muralha de Pedra" }
]);

export function getMonkElementalDisciplineSlots(level) {
  if (!Number.isInteger(level) || level < 1 || level > 20) throw new RangeError("Nível de Monge inválido.");
  if (level < 3) return 0;
  return 1 + (level >= 6 ? 1 : 0) + (level >= 11 ? 1 : 0) + (level >= 17 ? 1 : 0);
}

export function getMonkElementalSpellKiLimit(level) {
  if (!Number.isInteger(level) || level < 1 || level > 20) throw new RangeError("Nível de Monge inválido.");
  if (level < 5) return 0;
  if (level < 9) return 3;
  if (level < 13) return 4;
  if (level < 17) return 5;
  return 6;
}

export function validateMonkElementalDisciplines(ids, level) {
  const slots = getMonkElementalDisciplineSlots(level);
  if (!Array.isArray(ids)) return { valid: false, reason: "A lista de disciplinas precisa ser uma lista." };
  const unique = [...new Set(ids)];
  if (unique.length !== ids.length) return { valid: false, reason: "Não é possível escolher a mesma disciplina duas vezes." };
  if (unique.length !== slots) return { valid: false, reason: "Escolha exatamente " + slots + " disciplina(s) adicional(is)." };
  const unavailable = unique.find((id) => {
    const discipline = MONK_ELEMENTAL_DISCIPLINES.find((entry) => entry.id === id);
    return !discipline || discipline.id === "elemental-attunement" || discipline.minLevel > level;
  });
  return unavailable
    ? { valid: false, reason: "Uma das disciplinas não está disponível neste nível." }
    : { valid: true, ids: unique };
}

export function getMonkElementalDiscipline(id) {
  return MONK_ELEMENTAL_DISCIPLINES.find((entry) => entry.id === id) || null;
}
