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

export function getKnownWarlockInvocationIdsBeforeLevel(advancementChoices = {}, beforeLevel = 1) {
  const result = [];
  for (const [level, choice] of Object.entries(advancementChoices || {})) {
    if (Number(level) >= Number(beforeLevel)) continue;
    result.push(...(Array.isArray(choice?.invocationIds) ? choice.invocationIds : []));
  }
  return result;
}

export function getWarlockInvocationOptions(invocationCatalog = [], context = {}, excludedIds = []) {
  const excluded = new Set(excludedIds);
  return invocationCatalog
    .filter((invocation) => !excluded.has(invocation.id))
    .map((invocation) => {
      const reasons = getWarlockInvocationEligibilityReasons(invocation, context, invocationCatalog);
      return {
        invocation,
        available: reasons.length === 0,
        reasons
      };
    });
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
  if (spellAlternatives.length || subclassAlternatives.length || invocationAlternatives.length) {
    const hasSpellAlternative = spellAlternatives.some((id) => spellIds.has(id));
    const hasSubclassAlternative = subclassAlternatives.some((id) => subclassIds.has(id));
    const hasInvocationAlternative = invocationAlternatives.some((id) => knownIds.has(id));
    if (!hasSpellAlternative && !hasSubclassAlternative && !hasInvocationAlternative) {
      const alternatives = [
        ...spellAlternatives.map((id) => "magia " + spellName(id)),
        ...subclassAlternatives.map((id) => "subclasse " + subclassName(id)),
        ...invocationAlternatives.map((id) => "invocação " + invocationName(id))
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

export { INVOCATION_MILESTONES };
