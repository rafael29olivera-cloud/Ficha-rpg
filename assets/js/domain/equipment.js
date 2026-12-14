const LIGHT_ARMOR = new Set(["light", "light armor", "armaduras leves"]);
const MEDIUM_ARMOR = new Set(["medium", "medium armor", "armaduras medias"]);
const HEAVY_ARMOR = new Set(["heavy", "heavy armor", "armaduras pesadas"]);
const SHIELDS = new Set(["shields", "escudos"]);

function itemForInventory(entry, catalog = []) {
  if (!entry) return null;
  return catalog.find((item) => item.id === entry.itemId) || entry.snapshot || entry;
}

function normalize(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function isArmorProficient(classEntry, item) {
  if (!classEntry || !item) return false;
  const proficiencies = (classEntry.armorProficiencies || []).map(normalize);
  if (item.category === "shield") {
    return proficiencies.some((value) => value.includes("todas as armaduras") || SHIELDS.has(value) || value.includes("escudos"));
  }
  if (item.category !== "armor") return false;
  if (proficiencies.some((value) => value.includes("todas as armaduras"))) return true;
  const category = normalize(item.armorCategory);
  if (category === "light") return proficiencies.some((value) => LIGHT_ARMOR.has(value));
  if (category === "medium") return proficiencies.some((value) => MEDIUM_ARMOR.has(value));
  if (category === "heavy") return proficiencies.some((value) => HEAVY_ARMOR.has(value));
  return false;
}

export function isArmorAllowedForClass(classEntry, item) {
  if (!isArmorProficient(classEntry, item)) return false;
  // A restrição tradicional do Druida também se aplica a escudos metálicos.
  if (classEntry?.id === "druid" && ["armor", "shield"].includes(item.category) && item.material === "metal") return false;
  return true;
}

export function isWeaponProficient(classEntry, item) {
  if (!classEntry || !item || item.category !== "weapon") return false;
  const proficiencies = (classEntry.weaponProficiencies || []).map(normalize);
  const group = normalize(item.weaponGroup);
  if (proficiencies.some((value) => value.includes("todas as armas") || value.includes("armas marciais") && group === "martial" ||
      value.includes("armas simples") && group === "simple")) return true;
  const aliases = {
    "hand crossbow": "besta de mao",
    "light crossbow": "besta leve",
    "shortbow": "arco curto",
    "longbow": "arco longo",
    "shortsword": "espada curta",
    "longsword": "espada longa",
    "rapier": "rapieira",
    "dagger": "adaga",
    "quarterstaff": "bordao",
    "battleaxe": "machado de batalha",
    "warhammer": "martelo de guerra"
  };
  const itemName = normalize(item.name);
  const singularize = (value) => value.split(" ").map((word) => word.endsWith("s") ? word.slice(0, -1) : word).join(" ");
  const singularItemName = singularize(itemName);
  const translated = aliases[normalize(item.id)] || "";
  return proficiencies.some((value) =>
    value.includes(itemName) || singularize(value).includes(itemName) ||
    value.includes(singularItemName) || (translated && value.includes(translated))
  );
}

export function buildWeaponAttackProfile(character, inventoryEntry, equipmentCatalog = [], classEntry = null, subclass = null) {
  if (!character || !inventoryEntry) return null;
  const item = itemForInventory(inventoryEntry, equipmentCatalog);
  if (item?.category !== "weapon") return null;
  const strength = Number(character.abilityScores?.strength ?? 10);
  const dexterity = Number(character.abilityScores?.dexterity ?? 10);
  const modifier = (score) => Math.floor((score - 10) / 2);
  const properties = (item.properties || []).map((property) => normalize(property));
  const finesse = properties.some((property) => property.includes("acuidade") || property.includes("finesse"));
  const hexbladePactWeapon = subclass?.id === "hexblade" &&
    Number(character.level || 1) >= 3 &&
    inventoryEntry.pactWeapon === true &&
    character.advancementChoices?.[3]?.featureChoices?.["warlock-pact-boon"] === "pact-of-blade";
  const ability = hexbladePactWeapon
    ? "charisma"
    : item.attackType === "ranged"
      ? "dexterity"
      : finesse && modifier(dexterity) > modifier(strength)
        ? "dexterity"
        : "strength";
  return {
    name: item.name + (inventoryEntry.pactWeapon ? " · Arma do Pacto" : ""),
    ability,
    proficient: isWeaponProficient(classEntry, item),
    damageFormula: (item.damage || "1") + " + MOD",
    damageType: item.damageType || "contundente",
    weaponInstanceId: inventoryEntry.instanceId,
    pactWeapon: inventoryEntry.pactWeapon === true,
    attackBonus: Number(item.attackBonus || item.magicAttackBonus || 0),
    damageBonus: Number(item.damageBonus || item.magicDamageBonus || 0),
    range: item.range || "",
    weaponName: item.name
  };
}

export function getPermittedArmor(classEntry, equipment = []) {
  return (equipment || []).filter((item) =>
    ["armor", "shield"].includes(item.category) && isArmorAllowedForClass(classEntry, item)
  );
}

export function getCarryingCapacity(character) {
  const strength = Math.max(1, Number(character?.abilityScores?.strength || 10));
  const size = normalize(character?.size || character?.raceSize || "medium");
  const multiplier = (size.includes("gargantuan") || size.includes("imenso")) ? 8
    : (size.includes("huge") || size.includes("enorme")) ? 4
      : (size.includes("large") || size.includes("grande")) ? 2
        : (size.includes("tiny") || size.includes("miudo")) ? 0.5 : 1;
  return strength * 15 * multiplier;
}

export function getContainerLoad(inventoryEntry, inventory = [], catalog = []) {
  const getNested = (parentId, ancestry = new Set()) => {
    if (ancestry.has(parentId)) return { weight: 0, volume: 0, itemCount: 0 };
    const nextAncestry = new Set(ancestry);
    nextAncestry.add(parentId);
    const contents = inventory.filter((entry) => entry.containerId === parentId);
    return contents.reduce((total, entry) => {
      const item = itemForInventory(entry, catalog);
      const quantity = Math.max(0, Number(entry.quantity || 1));
      const ownWeight = Math.max(0, Number(entry.weight ?? item?.weight ?? 0)) * quantity;
      const ownVolume = Math.max(0, Number(entry.volumeFt3 ?? item?.volumeFt3 ?? 0)) * quantity;
      const nested = (entry.containerCapacityLb || item?.containerCapacityLb) &&
        (entry.containerWeightMode || item?.containerWeightMode) !== "fixed"
        ? getNested(entry.instanceId, nextAncestry)
        : { weight: 0, volume: 0, itemCount: 0 };
      return {
        weight: total.weight + ownWeight + nested.weight,
        volume: total.volume + ownVolume + nested.volume,
        itemCount: total.itemCount + quantity + nested.itemCount
      };
    }, { weight: 0, volume: 0, itemCount: 0 });
  };
  return getNested(inventoryEntry?.instanceId);
}

export function calculateCarriedWeight(character, catalog = []) {
  const inventory = character?.inventory || [];
  const fixedContainerIds = new Set(inventory
    .filter((entry) => {
      const item = itemForInventory(entry, catalog);
      return item?.containerWeightMode === "fixed" || entry.containerWeightMode === "fixed";
    })
    .map((entry) => entry.instanceId));
  const isInsideFixedContainer = (entry) => {
    let parentId = entry.containerId;
    const visited = new Set();
    while (parentId && !visited.has(parentId)) {
      if (fixedContainerIds.has(parentId)) return true;
      visited.add(parentId);
      parentId = inventory.find((candidate) => candidate.instanceId === parentId)?.containerId || null;
    }
    return false;
  };
  const itemWeight = inventory.reduce((sum, entry) => {
    if (isInsideFixedContainer(entry)) return sum;
    const item = itemForInventory(entry, catalog);
    const weight = Math.max(0, Number(entry.weight ?? item?.weight ?? 0));
    const quantity = Math.max(0, Number(entry.quantity || 1));
    return sum + weight * quantity;
  }, 0);
  const currency = character?.currency || {};
  const coinCount = ["cp", "sp", "ep", "gp", "pp"].reduce((sum, key) => sum + Math.max(0, Number(currency[key] || 0)), 0);
  return itemWeight + coinCount / 50;
}

export function getEncumbrance(character, carriedWeight, variantRule = false) {
  const strength = Math.max(1, Number(character?.abilityScores?.strength || 10));
  const capacity = getCarryingCapacity(character);
  if (carriedWeight > capacity) return {
    status: "over-capacity",
    capacity,
    carriedWeight,
    remaining: capacity - carriedWeight,
    message: "Acima da capacidade de carga."
  };
  if (!variantRule) return {
    status: "normal",
    capacity,
    carriedWeight,
    remaining: capacity - carriedWeight,
    message: "Dentro da capacidade de carga."
  };
  if (carriedWeight > strength * 10) return {
    status: "heavily-encumbered",
    capacity,
    carriedWeight,
    remaining: capacity - carriedWeight,
    message: "Sobrecarga pesada: −6 m de deslocamento e desvantagem em testes, ataques e resistências de Força, Destreza e Constituição."
  };
  if (carriedWeight > strength * 5) return {
    status: "encumbered",
    capacity,
    carriedWeight,
    remaining: capacity - carriedWeight,
    message: "Sobrecarregado: −3 m de deslocamento."
  };
  return {
    status: "normal",
    capacity,
    carriedWeight,
    remaining: capacity - carriedWeight,
    message: "Sem sobrecarga."
  };
}

export function calculateArmorClass(character, equipment = [], classEntry = null) {
  const inventory = character?.inventory || [];
  const catalogById = new Map((equipment || []).map((item) => [item.id, item]));
  const resolve = (entry) => catalogById.get(entry.itemId) || entry.snapshot || entry;
  const equipped = inventory.filter((entry) => entry.equipped);
  const armorEntry = equipped.find((entry) => resolve(entry).category === "armor");
  const shieldEntry = equipped.find((entry) => resolve(entry).category === "shield");
  const armor = armorEntry ? resolve(armorEntry) : null;
  const shield = shieldEntry ? resolve(shieldEntry) : null;
  const dexterity = Math.floor((Number(character?.abilityScores?.dexterity ?? 10) - 10) / 2);
  const constitution = Math.floor((Number(character?.abilityScores?.constitution ?? 10) - 10) / 2);
  const wisdom = Math.floor((Number(character?.abilityScores?.wisdom ?? 10) - 10) / 2);
  const acMagicItems = equipped.reduce((sum, entry) => {
    const item = resolve(entry);
    if (item.category !== "magic-item" || Number(item.acBonus || 0) <= 0) return sum;
    if (item.attunement && !entry.attuned) return sum;
    return sum + Number(item.acBonus || 0);
  }, 0);
  const magicArmorBonus = Number(armor?.magicAcBonus || 0);
  let base = 10 + dexterity;
  let formula = "10 + Destreza";
  if (armor) {
    const dexterityBonus = armor.dexterityCap === null || armor.dexterityCap === undefined
      ? dexterity
      : Number(armor.dexterityCap) === 0 ? 0 : Math.min(dexterity, Number(armor.dexterityCap));
    base = Number(armor.acBase || 10) + dexterityBonus + magicArmorBonus;
    formula = armor.dexterityCap === 0 ? String(armor.acBase) :
      String(armor.acBase) + " + Destreza" + (Number.isFinite(armor.dexterityCap) ? " (máx. +" + armor.dexterityCap + ")" : "");
  } else if (classEntry?.id === "barbarian") {
    base = 10 + dexterity + constitution;
    formula = "10 + Destreza + Constituição (Defesa sem Armadura)";
  } else if (classEntry?.id === "monk" && !shield) {
    base = 10 + dexterity + wisdom;
    formula = "10 + Destreza + Sabedoria (Defesa sem Armadura)";
  }
  const shieldBonus = shield ? Number(shield.acBonus || 2) : 0;
  const armorProficient = !armor || isArmorProficient(classEntry, armor);
  const shieldProficient = !shield || isArmorProficient(classEntry, shield);
  const strengthRequirementMet = !armor?.strengthRequirement ||
    Number(character?.abilityScores?.strength || 10) >= Number(armor.strengthRequirement);
  const bonuses = shieldBonus + magicArmorBonus + acMagicItems;
  const bonusLabels = [
    shield ? shieldBonus + " do escudo" : "",
    magicArmorBonus ? magicArmorBonus + " da armadura mágica" : "",
    acMagicItems ? acMagicItems + " de itens mágicos equipados" : ""
  ].filter(Boolean);
  return {
    value: Math.max(0, base + shieldBonus + acMagicItems),
    formula: formula + (bonusLabels.length ? " + " + bonusLabels.join(" + ") : ""),
    armorName: armor?.name || "Sem armadura",
    shieldName: shield?.name || "Sem escudo",
    armorProficient,
    shieldProficient,
    canCastSpells: armorProficient && shieldProficient,
    strengthRequirementMet,
    stealthDisadvantage: Boolean(armor?.stealthDisadvantage),
    warnings: [
      !armorProficient ? "Sem proficiência nesta armadura: desvantagem em testes, resistências e ataques de Força/Destreza e não pode conjurar magias." : "",
      !shieldProficient ? "Sem proficiência com escudos: desvantagem em testes, resistências e ataques de Força/Destreza e não pode conjurar magias." : "",
      classEntry?.id === "druid" && armor?.material === "metal" ? "O Druida não usa armaduras de metal." : "",
      classEntry?.id === "druid" && shield?.material === "metal" ? "O Druida não usa escudos de metal." : "",
      !strengthRequirementMet ? "Força insuficiente: deslocamento reduzido em 3 m." : "",
      armor?.stealthDisadvantage ? "Esta armadura impõe desvantagem em Furtividade." : ""
    ].filter(Boolean)
  };
}

export function getBagOfHoldingUsage(inventoryEntry, inventory = [], catalog = []) {
  const item = itemForInventory(inventoryEntry, catalog);
  if (item?.id !== "bag-of-holding" && !item?.containerCapacityLb) return null;
  return {
    ...getContainerLoad(inventoryEntry, inventory, catalog),
    maxWeight: Number(item.containerCapacityLb || 0),
    maxVolume: Number(item.containerCapacityCuFt || 0),
    remainingWeight: Number(item.containerCapacityLb || 0) - getContainerLoad(inventoryEntry, inventory, catalog).weight,
    remainingVolume: Number(item.containerCapacityCuFt || 0) - getContainerLoad(inventoryEntry, inventory, catalog).volume,
    weightOnCharacter: Number(item.weight || inventoryEntry.weight || 0)
  };
}

export function addEquipmentToInventory(character, item, quantity = 1, containerId = null) {
  if (!item?.id) throw new Error("Selecione um item válido.");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) throw new RangeError("A quantidade deve ser um inteiro entre 1 e 999.");
  const inventory = [...(character.inventory || [])];
  const instanceId = "item-" + Math.random().toString(36).slice(2, 11);
  if (containerId && !inventory.some((entry) => entry.instanceId === containerId)) {
    throw new Error("O recipiente selecionado não existe no inventário.");
  }
  if (containerId && item.containerWeightMode === "fixed") {
    let parentId = containerId;
    while (parentId) {
      const parent = inventory.find((entry) => entry.instanceId === parentId);
      const parentItem = itemForInventory(parent, []);
      if (parentItem?.containerWeightMode === "fixed") {
        throw new Error("Não é possível colocar uma Bolsa de Armazenamento dentro de outra dimensão extradimensional.");
      }
      parentId = parent?.containerId || null;
    }
  }
  inventory.push({
    instanceId,
    itemId: item.id,
    name: item.name,
    category: item.category,
    quantity,
    weight: Number(item.weight || 0),
    volumeFt3: Number(item.volumeFt3 || 0),
    rarity: item.rarity || "mundane",
    equipped: false,
    containerId,
    containerCapacityLb: item.containerCapacityLb || 0,
    containerCapacityCuFt: item.containerCapacityCuFt || 0,
    containerWeightMode: item.containerWeightMode || "",
    armorCategory: item.armorCategory || "",
    acBase: item.acBase,
    dexterityCap: item.dexterityCap,
    acBonus: Number(item.acBonus || 0),
    material: item.material || "",
    strengthRequirement: item.strengthRequirement || 0,
    stealthDisadvantage: Boolean(item.stealthDisadvantage),
    magicAcBonus: Number(item.magicAcBonus || 0),
    priceGp: Number(item.priceGp || 0),
    equipmentSlot: item.equipmentSlot || "",
    attackBonus: Number(item.attackBonus || 0),
    magicAttackBonus: Number(item.magicAttackBonus || 0),
    damageBonus: Number(item.damageBonus || 0),
    magicDamageBonus: Number(item.magicDamageBonus || 0),
    attunement: Boolean(item.attunement),
    attunementRequired: Boolean(item.attunement),
    attuned: false,
    attunementPendingAction: null,
    cursed: Boolean(item.cursed),
    magic: Boolean(item.magic),
    consumable: Boolean(item.consumable),
    consumableEffect: item.consumableEffect || "",
    healingDice: item.healingDice ? { ...item.healingDice } : null,
    description: item.description || "",
    weaponGroup: item.weaponGroup || "",
    weaponFamily: item.weaponFamily || "",
    attackType: item.attackType || "",
    handedness: item.handedness || "",
    versatileDamage: item.versatileDamage || "",
    properties: Array.isArray(item.properties) ? [...item.properties] : [],
    range: item.range || "",
    pactWeapon: false,
    damage: item.damage || "",
    damageType: item.damageType || ""
  });
  if (containerId) {
    let parentId = containerId;
    const visited = new Set();
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = inventory.find((entry) => entry.instanceId === parentId);
      const parentItem = itemForInventory(parent, []);
      const capacity = Number(parent?.containerCapacityLb || parentItem?.containerCapacityLb || 0);
      const volumeCapacity = Number(parent?.containerCapacityCuFt || parentItem?.containerCapacityCuFt || 0);
      const load = getContainerLoad(parent, inventory, []);
      if (capacity > 0 && load.weight > capacity) throw new Error("Esse recipiente não comporta esse peso.");
      if (volumeCapacity > 0 && load.volume > volumeCapacity) throw new Error("Esse recipiente não comporta esse volume.");
      parentId = parent?.containerId || null;
    }
  }
  return { ...character, inventory };
}

export function equipInventoryItem(character, instanceId, equipmentCatalog = []) {
  const inventory = [...(character.inventory || [])];
  const target = inventory.find((entry) => entry.instanceId === instanceId);
  const item = itemForInventory(target, equipmentCatalog);
  if (!target || !item) throw new Error("O item não foi encontrado no inventário.");
  const category = item.category;
  const canEquip = ["armor", "shield", "weapon"].includes(category) || Boolean(item.equipmentSlot);
  if (!canEquip) throw new Error("Este item não possui um espaço de equipamento.");
  if (["armor", "shield"].includes(category)) {
    return {
      ...character,
      inventory: inventory.map((entry) => {
        const other = itemForInventory(entry, equipmentCatalog);
        if (other?.category !== category) return entry;
        return { ...entry, equipped: entry.instanceId === instanceId };
      })
    };
  }
  if (item.equipmentSlot) {
    return {
      ...character,
      inventory: inventory.map((entry) => {
        const other = itemForInventory(entry, equipmentCatalog);
        if (other?.equipmentSlot !== item.equipmentSlot) return entry;
        return { ...entry, equipped: entry.instanceId === instanceId };
      })
    };
  }
  return {
    ...character,
    inventory: inventory.map((entry) =>
      entry.instanceId === instanceId ? { ...entry, equipped: true } : entry
    )
  };
}

export function getAttunedItemCount(character) {
  return (character?.inventory || []).filter((entry) => entry.attuned === true).length;
}

export function getPendingAttunementCount(character) {
  return (character?.inventory || []).filter((entry) => entry.attunementPendingAction).length;
}

export function beginItemAttunement(character, instanceId) {
  const inventory = [...(character.inventory || [])];
  const target = inventory.find((entry) => entry.instanceId === instanceId);
  const item = itemForInventory(target, []);
  if (!target || !item) throw new Error("O item não foi encontrado no inventário.");
  if (!(item.attunement || target.attunementRequired)) throw new Error("Este item não exige sintonização.");
  if (target.attuned) throw new Error("Este item já está sintonizado.");
  if (target.attunementPendingAction) throw new Error("Este item já possui uma ação de sintonização pendente.");
  if (inventory.some((entry) => entry.attunementPendingAction)) {
    throw new Error("Você já tem uma ação de sintonização pendente. Conclua o descanso curto focado nesse item antes de iniciar outra.");
  }
  const activeCount = getAttunedItemCount(character);
  if (activeCount >= 3) {
    throw new Error("Limite de três itens sintonizados. Encerre uma sintonização antes de iniciar outra.");
  }
  if (inventory.some((entry) => entry.instanceId !== instanceId &&
      entry.itemId === target.itemId && (entry.attuned || entry.attunementPendingAction === "attune"))) {
    throw new Error("Você não pode sintonizar duas cópias do mesmo item ao mesmo tempo.");
  }
  return {
    ...character,
    inventory: inventory.map((entry) => entry.instanceId === instanceId
      ? { ...entry, attunementPendingAction: "attune" }
      : entry)
  };
}

export function beginItemAttunementEnd(character, instanceId) {
  const inventory = [...(character.inventory || [])];
  const target = inventory.find((entry) => entry.instanceId === instanceId);
  if (!target) throw new Error("O item não foi encontrado no inventário.");
  if (!target.attuned) throw new Error("Este item não está sintonizado.");
  const item = itemForInventory(target, []);
  if (item?.cursed || target.cursed) throw new Error("A sintonização deste item amaldiçoado não pode ser encerrada voluntariamente.");
  if (inventory.some((entry) => entry.attunementPendingAction)) {
    throw new Error("Você já tem uma ação de sintonização pendente. Conclua o descanso curto antes de iniciar outra.");
  }
  return {
    ...character,
    inventory: inventory.map((entry) => entry.instanceId === instanceId
      ? { ...entry, attunementPendingAction: "end" }
      : entry)
  };
}

export function cancelItemAttunementAction(character, instanceId) {
  const inventory = [...(character.inventory || [])];
  if (!inventory.some((entry) => entry.instanceId === instanceId)) {
    throw new Error("O item não foi encontrado no inventário.");
  }
  return {
    ...character,
    inventory: inventory.map((entry) => entry.instanceId === instanceId
      ? { ...entry, attunementPendingAction: null }
      : entry)
  };
}

/**
 * Conclui no máximo uma ação de sintonização ao fim de um descanso curto.
 * Pela regra de 2014, cada item exige seu próprio descanso curto focado.
 */
export function completeNextItemAttunementAction(character) {
  const inventory = [...(character.inventory || [])];
  const pending = inventory.find((entry) => entry.attunementPendingAction);
  if (!pending) return { character, completedItem: null, action: null };
  const action = pending.attunementPendingAction;
  if (action === "attune") {
    if (getAttunedItemCount(character) >= 3) {
      throw new Error("O personagem já possui três itens sintonizados. Encerre uma sintonização primeiro.");
    }
    if (inventory.some((entry) => entry.instanceId !== pending.instanceId &&
        entry.itemId === pending.itemId && entry.attuned)) {
      throw new Error("Outra cópia deste item já está sintonizada.");
    }
  }
  const nextInventory = inventory.map((entry) => entry.instanceId === pending.instanceId
    ? {
        ...entry,
        attuned: action === "attune",
        attunementPendingAction: null
      }
    : entry);
  return {
    character: { ...character, inventory: nextInventory },
    completedItem: pending.name || pending.itemId,
    action
  };
}

export function moveInventoryItemToContainer(character, instanceId, containerId = null, equipmentCatalog = []) {
  const inventory = [...(character.inventory || [])];
  const target = inventory.find((entry) => entry.instanceId === instanceId);
  if (!target) throw new Error("O item não foi encontrado no inventário.");
  if (containerId === instanceId) throw new Error("Um recipiente não pode ser guardado dentro dele mesmo.");
  if (containerId && !inventory.some((entry) => entry.instanceId === containerId)) {
    throw new Error("O recipiente selecionado não existe no inventário.");
  }

  const resolve = (entry) => itemForInventory(entry, equipmentCatalog);
  if (containerId) {
    const destination = inventory.find((entry) => entry.instanceId === containerId);
    const destinationItem = resolve(destination);
    const capacity = Number(destination?.containerCapacityLb || destinationItem?.containerCapacityLb || 0);
    const volume = Number(destination?.containerCapacityCuFt || destinationItem?.containerCapacityCuFt || 0);
    if (capacity <= 0 && volume <= 0) throw new Error("Este item não é um recipiente com capacidade de armazenamento.");

    let ancestorId = containerId;
    const visited = new Set();
    while (ancestorId && !visited.has(ancestorId)) {
      if (ancestorId === instanceId) throw new Error("Não é possível guardar um recipiente dentro dele mesmo ou de um descendente.");
      visited.add(ancestorId);
      const ancestor = inventory.find((entry) => entry.instanceId === ancestorId);
      ancestorId = ancestor?.containerId || null;
    }

    const targetItem = resolve(target);
    const targetIsFixed = (targetItem?.containerWeightMode || target?.containerWeightMode) === "fixed";
    if (targetIsFixed) {
      let ancestorId = containerId;
      const visitedAncestors = new Set();
      while (ancestorId && !visitedAncestors.has(ancestorId)) {
        visitedAncestors.add(ancestorId);
        const ancestor = inventory.find((entry) => entry.instanceId === ancestorId);
        const ancestorItem = resolve(ancestor);
        if ((ancestorItem?.containerWeightMode || ancestor?.containerWeightMode) === "fixed") {
          throw new Error("Não é possível colocar uma Bolsa de Armazenamento dentro de outra dimensão extradimensional.");
        }
        ancestorId = ancestor?.containerId || null;
      }
    }
  }

  const movedInventory = inventory.map((entry) => entry.instanceId === instanceId
    ? { ...entry, containerId: containerId || null }
    : entry);
  if (containerId) {
    let ancestorId = containerId;
    const visited = new Set();
    while (ancestorId && !visited.has(ancestorId)) {
      visited.add(ancestorId);
      const ancestor = movedInventory.find((entry) => entry.instanceId === ancestorId);
      const ancestorItem = resolve(ancestor);
      const maxWeight = Number(ancestor?.containerCapacityLb || ancestorItem?.containerCapacityLb || 0);
      const maxVolume = Number(ancestor?.containerCapacityCuFt || ancestorItem?.containerCapacityCuFt || 0);
      const load = getContainerLoad(ancestor, movedInventory, equipmentCatalog);
      if (maxWeight > 0 && load.weight > maxWeight) throw new Error("Esse recipiente não comporta esse peso.");
      if (maxVolume > 0 && load.volume > maxVolume) throw new Error("Esse recipiente não comporta esse volume.");
      ancestorId = ancestor?.containerId || null;
    }
  }
  return { ...character, inventory: movedInventory };
}

export function removeEquipmentFromInventory(character, instanceId) {
  const inventory = (character.inventory || [])
    .filter((entry) => entry.instanceId !== instanceId)
    .map((entry) => entry.containerId === instanceId ? { ...entry, containerId: null } : entry);
  return { ...character, inventory };
}


/**
 * Remove uma quantidade de unidades de uma pilha sem apagar o restante.
 * Usado ao consumir poções e ao vender itens por unidade.
 */
export function removeInventoryQuantity(character, instanceId, quantity = 1) {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError("A quantidade removida deve ser um inteiro positivo.");
  }
  const inventory = [...(character.inventory || [])];
  const entry = inventory.find((item) => item.instanceId === instanceId);
  if (!entry) throw new Error("O item não foi encontrado no inventário.");
  const currentQuantity = Math.max(1, Number(entry.quantity || 1));
  if (quantity > currentQuantity) {
    throw new RangeError("A quantidade removida supera o que existe no inventário.");
  }
  const remaining = currentQuantity - quantity;
  return {
    ...character,
    inventory: remaining > 0
      ? inventory.map((item) => item.instanceId === instanceId ? { ...item, quantity: remaining } : item)
      : removeEquipmentFromInventory(character, instanceId).inventory
  };
}

/**
 * Vende unidades do inventário pelo percentual configurado da cotação.
 * O padrão de 50% é uma convenção de campanha ajustável, não uma regra fixa
 * obrigatória do Livro do Jogador.
 */
export function sellInventoryItem(character, instanceId, quantity = 1, equipmentCatalog = [], saleRate = 0.5) {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError("A quantidade vendida deve ser um inteiro positivo.");
  }
  if (!Number.isFinite(saleRate) || saleRate < 0 || saleRate > 1) {
    throw new RangeError("O percentual de venda deve ficar entre 0% e 100%.");
  }
  const entry = (character.inventory || []).find((item) => item.instanceId === instanceId);
  if (!entry) throw new Error("O item não foi encontrado no inventário.");
  const currentQuantity = Math.max(1, Number(entry.quantity || 1));
  if (quantity > currentQuantity) throw new RangeError("A quantidade vendida supera o que existe no inventário.");
  const item = itemForInventory(entry, equipmentCatalog);
  const storedPrice = Number(entry.priceGp || 0);
  const unitPrice = storedPrice > 0 ? storedPrice : Number(item?.priceGp || 0);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new Error("Este item não tem preço de mercado cadastrado. Defina um valor antes de vendê-lo.");
  }
  const isContainer = Number(entry.containerCapacityLb || item?.containerCapacityLb || 0) > 0 ||
    Number(entry.containerCapacityCuFt || item?.containerCapacityCuFt || 0) > 0;
  const hasContents = (character.inventory || []).some((candidate) => candidate.containerId === instanceId);
  if (isContainer && hasContents && quantity === currentQuantity) {
    throw new Error("Esvazie o recipiente antes de vendê-lo.");
  }
  const proceeds = Math.round(unitPrice * quantity * saleRate * 100) / 100;
  const reduced = removeInventoryQuantity(character, instanceId, quantity);
  const currency = { ...(character.currency || {}) };
  const currentGold = Number(currency.gp ?? character.gold ?? 0);
  currency.gp = Math.round((currentGold + proceeds) * 100) / 100;
  return {
    character: { ...reduced, currency, gold: currency.gp },
    proceeds,
    quantity,
    unitPrice,
    saleRate
  };
}
