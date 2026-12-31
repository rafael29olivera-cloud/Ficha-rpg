export const INFUSION_MILESTONES = [
  { level: 2, count: 4 },
  { level: 6, count: 2 },
  { level: 10, count: 2 },
  { level: 14, count: 2 },
  { level: 18, count: 2 }
];

export function getArtificerInfusionMilestones(level = 20) {
  return INFUSION_MILESTONES.filter((entry) => entry.level <= Number(level || 1));
}

export function getKnownInfusionIds(advancementChoices = {}, level = 20) {
  return getArtificerInfusionMilestones(level).flatMap((milestone) =>
    advancementChoices?.[milestone.level]?.infusionIds || []
  );
}

export function getActiveInfusionLimit(level = 1) {
  const current = Number(level || 1);
  if (current >= 18) return 6;
  if (current >= 14) return 5;
  if (current >= 10) return 4;
  if (current >= 6) return 3;
  if (current >= 2) return 2;
  return 0;
}

export function validateInfusionSelections(level, advancementChoices, infusionCatalog) {
  const errors = [];
  const selected = [];
  for (const milestone of getArtificerInfusionMilestones(level)) {
    const ids = advancementChoices?.[milestone.level]?.infusionIds || [];
    if (ids.length !== milestone.count) {
      errors.push({ level: milestone.level, type: "count", expected: milestone.count, actual: ids.length });
      continue;
    }
    for (const id of ids) {
      if (selected.includes(id)) {
        errors.push({ level: milestone.level, type: "duplicate", id });
        continue;
      }
      const infusion = infusionCatalog.find((entry) => entry.id === id);
      if (!infusion || Number(infusion.minLevel || 2) > milestone.level) {
        errors.push({ level: milestone.level, type: "prerequisite", id });
        continue;
      }
      selected.push(id);
    }
  }
  return { valid: errors.length === 0, errors, selectedIds: selected };
}

export function applyInfusionToInventory(character, instanceId, infusion, artificerLevel = character?.level || 1, replicationOptionId = "") {
  if (!character || character.classId !== "artificer") throw new Error("Somente um Artífice pode aplicar infusões.");
  if (Number(artificerLevel) < Number(infusion?.minLevel || 2)) throw new Error("O Artífice ainda não alcançou o nível exigido por esta infusão.");
  const known = character.artificerInfusionIds || [];
  if (!known.includes(infusion.id)) throw new Error("Esta infusão ainda não foi aprendida pelo personagem.");
  const inventory = [...(character.inventory || [])];
  const target = inventory.find((entry) => entry.instanceId === instanceId);
  if (!target) throw new Error("O item escolhido não está no inventário.");
  if (target.infusionId) throw new Error("Este objeto já possui uma infusão ativa.");
  // Cada receita de infusão só pode estar ativa em um objeto por vez.
  // Replicar Item Mágico é a exceção: cada opção aprendida é uma receita distinta.
  if (!infusion.effects?.replicateMagicItem && inventory.some((entry) => entry.infusionId === infusion.id)) {
    throw new Error("Esta infusão já está aplicada a outro objeto.");
  }
  if (target.magic || target.category === "magic-item") throw new Error("A infusão só pode ser aplicada a um objeto não mágico.");
  if (!(infusion.targetCategories || []).includes(target.category)) throw new Error("Esta infusão não é compatível com o tipo de objeto selecionado.");
  const active = inventory.filter((entry) => entry.infusionId).length;
  if (active >= getActiveInfusionLimit(artificerLevel)) throw new Error("Você já atingiu o limite de objetos infundidos simultaneamente.");
  let option = null;
  if (infusion.effects?.replicateMagicItem) {
    option = (infusion.replicationOptions || []).find((entry) => entry.id === replicationOptionId);
    if (!option) throw new Error("Escolha qual item mágico será replicado.");
    if (Number(option.minLevel || 2) > Number(artificerLevel)) throw new Error("O nível do Artífice ainda não permite replicar este item.");
    if (inventory.some((entry) => entry.replicationOptionId === option.id)) throw new Error("Você já possui esta réplica ativa.");
  }
  const infusionSnapshot = {
    id: infusion.id,
    name: infusion.name,
    description: infusion.description,
    effects: { ...(infusion.effects || {}) },
    replicationOptionId: option?.id || ""
  };
  return {
    ...character,
    inventory: inventory.map((entry) => entry.instanceId === instanceId
      ? { ...entry, infusionId: infusion.id, infusion: infusionSnapshot, replicationOptionId: option?.id || "", artificerLevel: Number(artificerLevel), magic: true }
      : entry)
  };
}

export function removeInfusionFromInventory(character, instanceId) {
  return {
    ...character,
    inventory: (character.inventory || []).map((entry) => entry.instanceId === instanceId
      ? { ...entry, infusionId: "", infusion: null, replicationOptionId: "", magic: false }
      : entry)
  };
}

export function getAttunementLimit(character) {
  if (character?.classId !== "artificer") return 3;
  const level = Number(character.level || 1);
  if (level >= 18) return 6;
  if (level >= 14) return 5;
  if (level >= 10) return 4;
  return 3;
}

export function toggleItemAttunement(character, instanceId, enabled = true) {
  const inventory = [...(character.inventory || [])];
  const target = inventory.find((entry) => entry.instanceId === instanceId);
  if (!target) throw new Error("Item não encontrado no inventário.");
  if (!target.attunementRequired && !target.attunement) throw new Error("Este item não exige sintonização.");
  if (enabled && !target.attuned) {
    const count = inventory.filter((entry) => entry.attuned).length;
    const limit = getAttunementLimit(character);
    if (count >= limit) throw new Error("Limite de sintonização atingido: " + limit + " item(ns) para este personagem.");
  }
  return {
    ...character,
    inventory: inventory.map((entry) => entry.instanceId === instanceId ? { ...entry, attuned: Boolean(enabled) } : entry)
  };
}

export function getSpellStoringItemUses(intelligenceModifier) {
  return Math.max(2, Math.max(0, Number(intelligenceModifier || 0)) * 2);
}

export function validateSpellStoringChoice(spell, item, level) {
  if (Number(level || 1) < 11) return "O Item Armazenador de Magia é liberado no nível 11 de Artífice.";
  if (!spell) return "Escolha uma magia para armazenar.";
  if (!["artificer"].includes(spell.classes?.[0]) && !spell.classes?.includes("artificer")) return "A magia precisa pertencer à lista do Artífice.";
  if (![1,2].includes(Number(spell.level))) return "Só é possível armazenar magias de 1º ou 2º círculo.";
  if (spell.castingTime !== "1 ação") return "A magia precisa ter tempo de conjuração de 1 ação.";
  if (!item) return "Escolha um objeto que possa segurar.";
  if (item.magic || item.category === "magic-item") return "Use um objeto não mágico.";
  if (item.category !== "weapon" && item.category !== "tool" && !item.focusType && !item.artificerFocus) {
    return "O objeto precisa ser uma arma simples/marcial ou um item que sirva como foco de conjuração do Artífice.";
  }
  return "";
}
