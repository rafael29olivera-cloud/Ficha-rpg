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
  if (classEntry?.id === "druid" && item.material === "metal") return false;
  return true;
}

export function getPermittedArmor(classEntry, equipment = []) {
  return (equipment || []).filter((item) =>
    ["armor", "shield"].includes(item.category) && isArmorAllowedForClass(classEntry, item)
  );
}

export function getCarryingCapacity(character) {
  const strength = Math.max(1, Number(character?.abilityScores?.strength || 10));
  const size = normalize(character?.size || character?.raceSize || "medium");
  const multiplier = size.includes("gargantuan") ? 8
    : size.includes("huge") ? 4
      : size.includes("large") ? 2
        : size.includes("tiny") ? 0.5 : 1;
  return strength * 15 * multiplier;
}

export function getContainerLoad(inventoryEntry, inventory = [], catalog = []) {
  const contents = (inventory || []).filter((entry) => entry.containerId === inventoryEntry?.instanceId);
  const weight = contents.reduce((sum, entry) =>
    sum + Math.max(0, Number(entry.weight || itemForInventory(entry, catalog)?.weight || 0)) * Math.max(0, Number(entry.quantity || 1)), 0
  );
  const volume = contents.reduce((sum, entry) =>
    sum + Math.max(0, Number(entry.volumeFt3 || itemForInventory(entry, catalog)?.volumeFt3 || 0)) * Math.max(0, Number(entry.quantity || 1)), 0
  );
  return { weight, volume, itemCount: contents.reduce((sum, entry) => sum + Math.max(0, Number(entry.quantity || 1)), 0) };
}

export function calculateCarriedWeight(character, catalog = []) {
  const inventory = character?.inventory || [];
  const fixedContainers = new Set(inventory
    .filter((entry) => {
      const item = itemForInventory(entry, catalog);
      return item?.containerWeightMode === "fixed" || entry.containerWeightMode === "fixed";
    })
    .map((entry) => entry.instanceId));
  const itemWeight = inventory.reduce((sum, entry) => {
    if (entry.containerId && fixedContainers.has(entry.containerId)) return sum;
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
  const equipped = inventory.filter((entry) => entry.equipped);
  const armorEntry = equipped.find((entry) => (catalogById.get(entry.itemId)?.category || entry.category) === "armor");
  const shieldEntry = equipped.find((entry) => (catalogById.get(entry.itemId)?.category || entry.category) === "shield");
  const armor = armorEntry ? (catalogById.get(armorEntry.itemId) || armorEntry.snapshot || armorEntry) : null;
  const shield = shieldEntry ? (catalogById.get(shieldEntry.itemId) || shieldEntry.snapshot || shieldEntry) : null;
  const dexterity = Math.floor((Number(character?.abilityScores?.dexterity ?? 10) - 10) / 2);
  const constitution = Math.floor((Number(character?.abilityScores?.constitution ?? 10) - 10) / 2);
  const wisdom = Math.floor((Number(character?.abilityScores?.wisdom ?? 10) - 10) / 2);
  let base = 10 + dexterity;
  let formula = "10 + Destreza";
  if (armor) {
    const dexterityBonus = armor.dexterityCap === null || armor.dexterityCap === undefined
      ? dexterity
      : Math.min(dexterity, Number(armor.dexterityCap));
    base = Number(armor.acBase || 10) + dexterityBonus + Number(armor.magicAcBonus || 0);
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
  return {
    value: Math.max(0, base + shieldBonus),
    formula: formula + (shield ? " + " + shieldBonus + " do escudo" : ""),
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
  if (containerId) {
    const container = inventory.find((entry) => entry.instanceId === containerId);
    if (!container) throw new Error("O recipiente selecionado não existe no inventário.");
    const capacity = Number(container.containerCapacityLb || itemForInventory(container)?.containerCapacityLb || 0);
    const currentLoad = getContainerLoad(container, inventory, []);
    const addedWeight = Number(item.weight || 0) * quantity;
    if (capacity > 0 && currentLoad.weight + addedWeight > capacity) {
      throw new Error("Esse recipiente não comporta esse peso.");
    }
    if (item.containerCapacityLb) throw new Error("Não é possível colocar um recipiente dentro de outro recipiente.");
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
    acBonus: item.acBonus,
    material: item.material || "",
    strengthRequirement: item.strengthRequirement || 0,
    stealthDisadvantage: Boolean(item.stealthDisadvantage),
    magicAcBonus: Number(item.magicAcBonus || 0),
    priceGp: Number(item.priceGp || 0)
  });
  return { ...character, inventory };
}

export function equipInventoryItem(character, instanceId, equipmentCatalog = []) {
  const target = (character.inventory || []).find((entry) => entry.instanceId === instanceId);
  const targetItem = itemForInventory(target, equipmentCatalog);
  if (!target || !["armor", "shield"].includes(targetItem?.category)) {
    throw new Error("Somente armaduras e escudos podem ser equipados neste controle.");
  }
  const inventory = (character.inventory || []).map((entry) => {
    const item = itemForInventory(entry, equipmentCatalog);
    if (item?.category !== targetItem.category) return entry;
    return { ...entry, equipped: entry.instanceId === instanceId };
  });
  return { ...character, inventory };
}

export function removeEquipmentFromInventory(character, instanceId) {
  const inventory = (character.inventory || [])
    .filter((entry) => entry.instanceId !== instanceId)
    .map((entry) => entry.containerId === instanceId ? { ...entry, containerId: null } : entry);
  return { ...character, inventory };
}
