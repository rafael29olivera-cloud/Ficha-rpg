export const ECADIA_TOUCH_LEVELS = Object.freeze([
  { value: "1", label: "Nível 1 — 1 Toque" },
  { value: "2", label: "Nível 2 — 2 Toques" },
  { value: "3", label: "Nível 3 — 3 Toques" },
  { value: "4", label: "Nível 4 — 4 Toques" },
  { value: "5", label: "Nível 5 — 5 Toques" }
]);

export function getEcadiaPatronDisplayName(patron) {
  const name = String(patron?.name || "Entidade não identificada").trim();
  const label = typeof patron?.domain === "string" && patron.domain.trim()
    ? patron.domain.trim()
    : (typeof patron?.title === "string" ? patron.title.trim() : "");
  return label ? name + " — " + label : name;
}

export function isEcadiaAccessGranted(character) {
  return character?.ecadia?.accessGranted === true;
}

export function getEcadiaPatronsForCharacter(character, patronCatalog = []) {
  const type = character?.raceId === "tiefling" ? "fallen-angel" : "deity";
  return patronCatalog.filter((patron) => patron.type === type);
}

export function validateEcadiaMarkSelection({ raceId, patronId, markLevel = 1, selectedTouchIds = [], patronCatalog = [] } = {}) {
  if (!patronId) {
    return selectedTouchIds.length
      ? { valid: false, reason: "Escolha uma entidade antes de selecionar Toques." }
      : { valid: true, marked: false, selectedTouchIds: [] };
  }
  const patron = getEcadiaPatronsForCharacter({ raceId }, patronCatalog).find((entry) => entry.id === patronId);
  if (!patron) {
    return {
      valid: false,
      reason: raceId === "tiefling"
        ? "Tieflings só podem escolher um dos quatro Arcanjos Caídos."
        : "Personagens que não são Tieflings só podem escolher uma das doze divindades."
    };
  }
  const level = Number(markLevel);
  if (!Number.isInteger(level) || level < 1 || level > 5) {
    return { valid: false, reason: "O nível da Marca precisa ficar entre 1 e 5." };
  }
  const touches = Array.isArray(patron.touches) ? patron.touches : [];
  if (touches.length === 0) {
    return { valid: false, reason: "O catálogo de Toques desta entidade ainda não foi definido." };
  }
  const uniqueIds = [...new Set(selectedTouchIds.map(String))];
  if (uniqueIds.length !== selectedTouchIds.length) {
    return { valid: false, reason: "Cada Toque só pode ser escolhido uma vez." };
  }
  if (uniqueIds.some((id) => !touches.some((touch) => touch.id === id))) {
    return { valid: false, reason: "Há um Toque que não pertence à entidade selecionada." };
  }
  if (uniqueIds.length !== level) {
    return { valid: false, reason: "No nível " + level + " da Marca, escolha exatamente " + level + " Toque(s) diferentes dessa entidade." };
  }
  return { valid: true, marked: true, patron, markLevel: level, selectedTouchIds: uniqueIds };
}

export function getEcadiaSelectedTouches(character, patronCatalog = []) {
  const profile = character?.ecadia || {};
  if (!profile.marked || !profile.patronId) return [];
  const patron = getEcadiaPatronsForCharacter(character, patronCatalog).find((entry) => entry.id === profile.patronId);
  if (!patron) return [];
  const selected = new Set(Array.isArray(profile.selectedTouchIds) ? profile.selectedTouchIds : []);
  return (patron.touches || []).filter((touch) => selected.has(touch.id));
}

export function getEcadiaProficiencyBonus(characterLevel = 1) {
  const level = Math.max(1, Math.min(20, Number(characterLevel) || 1));
  return Math.floor((level - 1) / 4) + 2;
}

export function getEcadiaMarkSaveDC(characterLevel = 1) {
  // A Marca possui uma força divina fixa equivalente a +3, sem atributo de conjuração.
  return 11 + getEcadiaProficiencyBonus(characterLevel);
}

export function getEcadiaTouchUsesMax(touch, characterLevel = 1) {
  const proficiencyBonus = getEcadiaProficiencyBonus(characterLevel);
  return touch?.usesMode === "half-proficiency-up"
    ? Math.ceil(proficiencyBonus / 2)
    : proficiencyBonus;
}

export function getEcadiaTouchRoll(touch, characterLevel = 1) {
  const formula = getEcadiaTouchFormula(touch, characterLevel);
  if (!formula) return null;
  const usesProficiency = /\bPB\b/i.test(formula);
  return {
    formula: formula.replace(/\bPB\b/gi, "MOD"),
    modifier: usesProficiency ? getEcadiaProficiencyBonus(characterLevel) : 0
  };
}

export function getEcadiaProgressionValue(progression, characterLevel = 1) {
  if (!progression || typeof progression !== "object") return null;
  const level = Math.max(1, Math.min(20, Number(characterLevel) || 1));
  for (const [range, value] of Object.entries(progression)) {
    const [minimum, maximum] = range.split("-").map(Number);
    if (range === String(level) || (Number.isInteger(minimum) && Number.isInteger(maximum) && level >= minimum && level <= maximum)) {
      return value;
    }
  }
  return null;
}

export function getEcadiaTouchFormula(touch, characterLevel = 1) {
  return getEcadiaProgressionValue(touch?.formulaByLevel, characterLevel);
}

export function spendEcadiaTouch(ecadia, touch, characterLevel = 1) {
  if (!touch?.id) throw new Error("Toque de Ecádia inválido.");
  const profile = ecadia && typeof ecadia === "object" ? ecadia : {};
  const maximum = getEcadiaTouchUsesMax(touch, characterLevel);
  const uses = profile.touchUses && typeof profile.touchUses === "object" ? profile.touchUses : {};
  const remaining = Math.min(maximum, Math.max(0, Number(uses[touch.id] ?? maximum)));
  if (remaining < 1) throw new Error("Este Toque não possui usos disponíveis até o próximo descanso longo.");
  return { ...profile, touchUses: { ...uses, [touch.id]: remaining - 1 } };
}

export function recoverEcadiaTouches(ecadia) {
  const profile = ecadia && typeof ecadia === "object" ? ecadia : {};
  return { ...profile, touchUses: {} };
}

export function createEcadiaGift(input = {}) {
  const name = String(input.name || "").trim();
  const description = String(input.description || "").trim();
  const action = String(input.action || "utility");
  const formula = String(input.formula || "").trim();
  const usesMax = Number(input.usesMax ?? 0);
  const recovery = String(input.recovery || "long");
  const ability = String(input.ability || "wisdom");
  const allowedActions = new Set(["attack", "damage", "healing", "utility"]);
  const allowedAbilities = new Set(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"]);
  const allowedRecovery = new Set(["short", "long", "short-or-long", "never"]);

  if (!name) throw new Error("Informe o nome da dádiva.");
  if (name.length > 80) throw new Error("O nome da dádiva deve ter até 80 caracteres.");
  if (description.length > 1600) throw new Error("A descrição deve ter até 1.600 caracteres.");
  if (!allowedActions.has(action)) throw new Error("Tipo de dádiva inválido.");
  if (!allowedAbilities.has(ability)) throw new Error("Atributo da dádiva inválido.");
  if (!Number.isInteger(usesMax) || usesMax < 0 || usesMax > 100) {
    throw new Error("Os usos máximos devem ser um inteiro entre 0 e 100. Use 0 para ilimitado.");
  }
  if (!allowedRecovery.has(recovery)) throw new Error("Recuperação da dádiva inválida.");
  if (action !== "utility" && !formula) throw new Error("Informe a fórmula de dano ou cura.");

  return {
    id: String(input.id || ""),
    name,
    description,
    action,
    ability,
    formula,
    damageType: String(input.damageType || "força"),
    proficient: input.proficient !== false,
    usesMax,
    usesRemaining: usesMax,
    recovery,
    createdAt: String(input.createdAt || new Date().toISOString())
  };
}

export function spendEcadiaGift(ecadia, giftId) {
  const profile = ecadia && typeof ecadia === "object" ? ecadia : {};
  const gifts = Array.isArray(profile.gifts) ? profile.gifts : [];
  const index = gifts.findIndex((gift) => gift.id === giftId);
  if (index < 0) throw new Error("Dádiva de Ecádia não encontrada.");
  const gift = gifts[index];
  const maximum = Math.max(0, Number(gift.usesMax || 0));
  const remaining = maximum === 0 ? 0 : Math.max(0, Number(gift.usesRemaining ?? maximum));
  if (maximum > 0 && remaining < 1) throw new Error("Esta dádiva não possui usos disponíveis.");
  const nextGifts = gifts.map((entry, entryIndex) => entryIndex !== index ? entry : {
    ...entry,
    usesRemaining: maximum === 0 ? 0 : remaining - 1
  });
  return { ...profile, gifts: nextGifts };
}

export function recoverEcadiaGifts(ecadia, restType) {
  const profile = ecadia && typeof ecadia === "object" ? ecadia : {};
  const gifts = Array.isArray(profile.gifts) ? profile.gifts : [];
  if (restType !== "short" && restType !== "long") return profile;
  return {
    ...profile,
    gifts: gifts.map((gift) => {
      const recovery = gift.recovery || "long";
      const recovers = restType === "short"
        ? ["short", "short-or-long"].includes(recovery)
        : ["short", "long", "short-or-long"].includes(recovery);
      return recovers
        ? { ...gift, usesRemaining: Math.max(0, Number(gift.usesMax || 0)) }
        : gift;
    })
  };
}
