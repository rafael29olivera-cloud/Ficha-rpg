const INVOCATION_MILESTONES = [
  { level: 2, count: 2 },
  { level: 5, count: 1 },
  { level: 7, count: 1 },
  { level: 9, count: 1 },
  { level: 12, count: 1 },
  { level: 15, count: 1 },
  { level: 18, count: 1 }
];

export function getWarlockInvocationMilestones(classEntry, level = 20) {
  if (classEntry?.id !== "warlock" || !Array.isArray(classEntry.levels)) return [];
  return classEntry.levels
    .filter((entry) => entry.level <= level)
    .flatMap((entry) => (entry.choices || [])
      .filter((choice) => choice.type === "invocation-choice")
      .map((choice) => ({ ...choice, unlockedAtLevel: entry.level })));
}

export function getKnownWarlockInvocationIds(advancementChoices = {}, exceptLevel = null) {
  const result = [];
  for (const [level, choice] of Object.entries(advancementChoices || {})) {
    if (exceptLevel !== null && Number(level) === Number(exceptLevel)) continue;
    result.push(...(Array.isArray(choice?.invocationIds) ? choice.invocationIds : []));
  }
  return result;
}

export function getWarlockInvocationIdsBeforeLevel(advancementChoices = {}, level = 20) {
  const result = [];
  for (const [choiceLevel, choice] of Object.entries(advancementChoices || {})) {
    if (Number(choiceLevel) >= Number(level)) continue;
    result.push(...(Array.isArray(choice?.invocationIds) ? choice.invocationIds : []));
  }
  return [...new Set(result)];
}

export function getWarlockInvocationEligibilityReasons(invocation, context = {}, invocationCatalog = []) {
  if (!invocation || invocation.featureType !== "warlock-invocation") return ["Invocação não encontrada no catálogo."];
  const prerequisites = invocation.prerequisites || {};
  const level = Number(context.warlockLevel || 1);
  const pactBoon = context.pactBoon || "";
  const spellIds = new Set(context.selectedSpellIds || []);
  const subclassIds = new Set(context.subclassIds || []);
  const knownIds = new Set(context.knownInvocationIds || []);
  const lookup = new Map([...(context.invocationCatalog || []), ...invocationCatalog].map((entry) => [entry.id, entry]));
  const reasons = [];
  const minLevel = Number(prerequisites.minWarlockLevel || invocation.minWarlockLevel || 2);
  if (level < minLevel) reasons.push("Requer Bruxo de nível " + minLevel + " (nível atual: " + level + ").");
  if (knownIds.has(invocation.id)) reasons.push("Esta invocação já foi escolhida em um nível anterior.");

  const requiredPact = prerequisites.pactBoon || invocation.requiresPact || "";
  if (requiredPact && level < 3) {
    reasons.push("Requer uma Dádiva do Pacto, escolhida a partir do nível 3.");
  } else if (requiredPact && requiredPact !== pactBoon) {
    const pactNames = {
      "pact-of-chain": "Pacto da Corrente",
      "pact-of-blade": "Pacto da Lâmina",
      "pact-of-tome": "Pacto do Tomo",
      "pact-of-talisman": "Pacto do Talismã"
    };
    reasons.push("Requer " + (pactNames[requiredPact] || requiredPact) + ".");
  }

  const spellName = (id) => context.spellNameById?.[id] ||
    context.spellCatalog?.find((entry) => entry.id === id)?.name || id;
  const subclassName = (id) => context.subclassNameById?.[id] ||
    context.subclassCatalog?.find((entry) => entry.id === id)?.name || id;
  const invocationName = (id) => lookup.get(id)?.name || id;
  const requiredSpellIds = prerequisites.requiresSpellIds || invocation.requiresSpellIds || [];
  for (const id of requiredSpellIds) {
    if (!spellIds.has(id)) reasons.push("Você precisa conhecer a magia " + spellName(id) + ".");
  }
  const requiredInvocationIds = prerequisites.requiresInvocationIds || invocation.requiresInvocationIds || [];
  for (const id of requiredInvocationIds) {
    if (!knownIds.has(id)) reasons.push("Você precisa já possuir a invocação " + invocationName(id) + ".");
  }

  const spellAlternatives = prerequisites.requiresAnySpellIds || invocation.requiresAnySpellIds || [];
  const subclassAlternatives = prerequisites.requiresSubclassIds || invocation.requiresSubclassIds || [];
  const invocationAlternatives = prerequisites.requiresAnyInvocationIds || invocation.requiresAnyInvocationIds || [];
  const featureAlternatives = prerequisites.requiresAnyFeatureIds || invocation.requiresAnyFeatureIds || [];
  const featureCatalog = context.featureCatalog || [];
  const featureName = (id) => featureCatalog.find((entry) => entry.id === id)?.name || id;
  if (spellAlternatives.length || subclassAlternatives.length || invocationAlternatives.length || featureAlternatives.length) {
    const hasSpellAlternative = spellAlternatives.some((id) => spellIds.has(id));
    const hasSubclassAlternative = subclassAlternatives.some((id) => subclassIds.has(id));
    const hasInvocationAlternative = invocationAlternatives.some((id) => knownIds.has(id));
    const hasFeatureAlternative = featureAlternatives.some((id) => (context.availableFeatureIds || []).includes(id));
    if (!hasSpellAlternative && !hasSubclassAlternative && !hasInvocationAlternative && !hasFeatureAlternative) {
      const alternatives = [
        ...spellAlternatives.map((id) => "magia " + spellName(id)),
        ...subclassAlternatives.map((id) => "subclasse " + subclassName(id)),
        ...invocationAlternatives.map((id) => "invocação " + invocationName(id)),
        ...featureAlternatives.map((id) => "característica " + featureName(id))
      ];
      reasons.push("Requer pelo menos uma destas opções: " + alternatives.join(", ") + ".");
    }
  }
  return [...new Set(reasons)];
}

export function isWarlockInvocationEligible(invocation, context = {}) {
  return getWarlockInvocationEligibilityReasons(invocation, context, context.invocationCatalog || []).length === 0;
}

export function validateWarlockInvocationSelections(classEntry, level, advancementChoices, invocationCatalog, context = {}) {
  const milestones = getWarlockInvocationMilestones(classEntry, level);
  const seen = new Set();
  const errors = [];
  for (const milestone of milestones) {
    const chosen = Array.isArray(advancementChoices?.[milestone.unlockedAtLevel]?.invocationIds)
      ? advancementChoices[milestone.unlockedAtLevel].invocationIds
      : [];
    if (chosen.length !== Number(milestone.count || 0)) {
      errors.push({
        level: milestone.unlockedAtLevel,
        type: "count",
        expected: Number(milestone.count || 0),
        actual: chosen.length
      });
      continue;
    }
    for (const id of chosen) {
      if (seen.has(id)) {
        errors.push({ level: milestone.unlockedAtLevel, type: "duplicate", id });
        continue;
      }
      const invocation = invocationCatalog.find((entry) => entry.id === id);
      const eligible = isWarlockInvocationEligible(invocation, {
        ...context,
        warlockLevel: milestone.unlockedAtLevel,
        pactBoon: milestone.unlockedAtLevel >= 3 ? (context.pactBoon || "") : "",
        knownInvocationIds: [...seen]
      });
      if (!eligible) {
        errors.push({ level: milestone.unlockedAtLevel, type: "prerequisite", id });
        continue;
      }
      seen.add(id);
    }
  }
  return { valid: errors.length === 0, errors, selectedIds: [...seen] };
}


function normalizeTargetName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR");
}

export function hasWarlockInvocation(character, invocationId) {
  if (character?.classId !== "warlock") return false;
  const normalizedId = String(invocationId || "").startsWith("warlock-invocation-")
    ? String(invocationId)
    : "warlock-invocation-" + String(invocationId || "");
  const selected = new Set([
    ...(Array.isArray(character?.invocationIds) ? character.invocationIds : []),
    ...getKnownWarlockInvocationIds(character?.advancementChoices || {})
  ]);
  return selected.has(normalizedId);
}

export function hasWarlockPactBoon(character, boonId = "pact-of-blade") {
  return character?.classId === "warlock" &&
    character?.advancementChoices?.[3]?.featureChoices?.["warlock-pact-boon"] === boonId;
}

export function setWarlockPactWeapon(character, instanceId = null) {
  if (!hasWarlockPactBoon(character, "pact-of-blade")) {
    throw new Error("Só é possível definir uma Arma do Pacto depois de escolher a Dádiva do Pacto da Lâmina.");
  }
  const inventory = Array.isArray(character?.inventory) ? character.inventory : [];
  if (instanceId && !inventory.some((entry) => entry.instanceId === instanceId)) {
    throw new Error("A arma selecionada não está no inventário.");
  }
  return {
    ...character,
    inventory: inventory.map((entry) => ({
      ...entry,
      pactWeapon: Boolean(instanceId) && entry.instanceId === instanceId
    })),
    attackProfile: instanceId
      ? { ...(character.attackProfile || {}), itemInstanceId: instanceId }
      : character.attackProfile,
    lastAttack: null
  };
}

export function getWarlockPactWeaponAttackCount(character, attack = {}) {
  return attack?.pactWeapon && hasWarlockInvocation(character, "thirsting-blade") ? 2 : 1;
}

export function getHexbladeCurseBonuses(character, targetName, now = Date.now()) {
  const curse = character?.activeHexbladeCurse;
  const sameTarget = normalizeTargetName(targetName) !== "" &&
    normalizeTargetName(targetName) === normalizeTargetName(curse?.targetName);
  const expiresAt = curse?.expiresAt ? Date.parse(curse.expiresAt) : NaN;
  const active = Boolean(curse?.targetName && sameTarget &&
    (!Number.isFinite(expiresAt) || expiresAt > Number(now)));
  return {
    active,
    damageBonus: active ? Math.max(0, Number(character?.proficiencyBonus || 0)) : 0,
    criticalThreshold: active ? 19 : 20
  };
}

export function getLifedrinkerDamageBonus(character, attack = {}) {
  if (!attack?.pactWeapon || !hasWarlockInvocation(character, "lifedrinker")) return 0;
  const charisma = Number(character?.abilityScores?.charisma ?? 10);
  return Math.max(1, Math.floor((charisma - 10) / 2));
}


export { INVOCATION_MILESTONES };
