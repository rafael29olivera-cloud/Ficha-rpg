export function getMetamagicMilestones(classEntry, level = 20) {
  if (classEntry?.id !== "sorcerer" || !Array.isArray(classEntry.levels)) return [];
  return classEntry.levels
    .filter((entry) => entry.level <= level)
    .flatMap((entry) => (entry.choices || [])
      .filter((choice) => choice.type === "metamagic-choice")
      .map((choice) => ({ ...choice, unlockedAtLevel: entry.level })));
}

export function getKnownMetamagicIds(advancementChoices = {}, exceptLevel = null) {
  return Object.entries(advancementChoices || {})
    .filter(([level]) => exceptLevel === null || Number(level) !== Number(exceptLevel))
    .flatMap(([, selection]) => Array.isArray(selection?.metamagicIds) ? selection.metamagicIds : []);
}

export function validateMetamagicSelections(classEntry, level, advancementChoices = {}) {
  const milestones = getMetamagicMilestones(classEntry, level);
  const seen = new Set();
  const errors = [];
  for (const milestone of milestones) {
    const selected = Array.isArray(advancementChoices?.[milestone.unlockedAtLevel]?.metamagicIds)
      ? advancementChoices[milestone.unlockedAtLevel].metamagicIds
      : [];
    if (selected.length !== Number(milestone.count || 0)) {
      errors.push({
        level: milestone.unlockedAtLevel,
        type: "count",
        expected: Number(milestone.count || 0),
        actual: selected.length
      });
      continue;
    }
    const available = new Set((milestone.options || []).map((option) => option.id));
    for (const id of selected) {
      if (!available.has(id)) {
        errors.push({ level: milestone.unlockedAtLevel, type: "unknown", id });
        continue;
      }
      if (seen.has(id)) {
        errors.push({ level: milestone.unlockedAtLevel, type: "duplicate", id });
        continue;
      }
      seen.add(id);
    }
  }
  return { valid: errors.length === 0, errors, selectedIds: [...seen] };
}
