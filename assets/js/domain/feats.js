const ARMOR_PREREQUISITES = [
  { pattern: /proficiência com armaduras leves/i, matches: ["armadura leve", "armaduras leves"] },
  { pattern: /proficiência com armaduras médias/i, matches: ["armadura média", "armaduras médias"] },
  { pattern: /proficiência com armaduras pesadas/i, matches: ["armadura pesada", "armaduras pesadas"] }
];

export function getFeatEligibilityReasons(feat, context = {}) {
  if (!feat) return ["Talento não encontrado no catálogo."];
  const reasons = [];
  const text = String(feat.prerequisiteText || "");
  const armor = (context.armorProficiencies || []).map((value) => String(value).toLocaleLowerCase("pt-BR"));
  const weapons = (context.weaponProficiencies || []).map((value) => String(value).toLocaleLowerCase("pt-BR"));
  const scores = context.abilityScores || {};

  for (const requirement of ARMOR_PREREQUISITES) {
    if (!requirement.pattern.test(text)) continue;
    const keyword = requirement.matches[0].replace("armadura ", "");
    const hasProficiency = armor.some((entry) => entry.includes(keyword)) ||
      armor.some((entry) => entry.includes("armaduras " + keyword + "s"));
    if (!hasProficiency) reasons.push("Requer proficiência com " + keyword + ".");
  }

  if (/inteligência ou sabedoria 13 ou maior/i.test(text) &&
      Number(scores.intelligence || 0) < 13 && Number(scores.wisdom || 0) < 13) {
    reasons.push("Requer Inteligência ou Sabedoria 13 ou maior.");
  }
  if (/capacidade de conjurar pelo menos uma magia/i.test(text) && !context.canCastSpells) {
    reasons.push("Requer capacidade de conjurar pelo menos uma magia.");
  }
  if (/arma de acuidade/i.test(text) && !context.hasFinesseWeaponProficiency &&
      !weapons.some((entry) => entry.includes("simples") || entry.includes("marciais") || entry.includes("adaga") || entry.includes("rapieira"))) {
    reasons.push("Requer proficiência com pelo menos uma arma de acuidade.");
  }
  if (feat.repeatable !== true && (context.knownFeatIds || []).includes(feat.id)) {
    reasons.push("Este talento já foi escolhido.");
  }
  return [...new Set(reasons)];
}
