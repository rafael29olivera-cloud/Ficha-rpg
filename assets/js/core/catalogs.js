import { applyFeatureDetails } from "../domain/feature-details.js";

const CATALOG_PATHS = {
  races: "data/races.json",
  subraces: "data/subraces.json",
  classes: "data/classes.json",
  subclasses: "data/subclasses.json",
  features: "data/features.json",
  backgrounds: "data/backgrounds.json",
  skills: "data/skills.json",
  spells: "data/spells.json",
  spellcastingRules: "data/spellcasting-rules.json",
  equipment: "data/equipment.json",
  classEquipment: "data/class-equipment.json",
  feats: "data/feats.json",
  artificerFeatureDetails: "data/artificer-feature-details.json"
};

const CATALOG_BASE_URL = new URL("../../../", import.meta.url);

async function readCatalog(path) {
  const catalogUrl = new URL(path, CATALOG_BASE_URL);
  const response = await fetch(catalogUrl);
  if (!response.ok) {
    throw new Error(`Falha ao carregar ${path}: HTTP ${response.status}`);
  }
  const catalog = await response.json();
  return Array.isArray(catalog.entries) ? catalog.entries : [];
}

export async function loadCatalogs() {
  const entries = await Promise.all(
    Object.entries(CATALOG_PATHS).map(async ([key, path]) => [key, await readCatalog(path)])
  );
  const catalogs = Object.fromEntries(entries);
  catalogs.features = applyFeatureDetails(catalogs.features, catalogs.artificerFeatureDetails);
  delete catalogs.artificerFeatureDetails;

  const raceIds = new Set(catalogs.races.map((race) => race.id));
  const invalidSubraces = catalogs.subraces.filter((subrace) => !raceIds.has(subrace.raceId));
  if (invalidSubraces.length) {
    throw new Error(`Há sub-raças vinculadas a raças inexistentes: ${invalidSubraces.map((item) => item.id).join(", ")}`);
  }

  const classIds = new Set(catalogs.classes.map((item) => item.id));
  const invalidSubclasses = catalogs.subclasses.filter((item) => !classIds.has(item.classId));
  if (invalidSubclasses.length) {
    throw new Error(`Há subclasses vinculadas a classes inexistentes: ${invalidSubclasses.map((item) => item.id).join(", ")}`);
  }
  const featureIds = new Set(catalogs.features.map((item) => item.id));
  const invalidReferences = [
    ...catalogs.races.flatMap((item) => (item.featureIds || []).filter((id) => !featureIds.has(id))),
    ...catalogs.subraces.flatMap((item) => (item.featureIds || []).filter((id) => !featureIds.has(id))),
    ...catalogs.classes.flatMap((item) => (item.levels || []).flatMap((level) => (level.featureIds || []).filter((id) => !featureIds.has(id)))),
    ...catalogs.subclasses.flatMap((item) => (item.levels || []).flatMap((level) => (level.featureIds || []).filter((id) => !featureIds.has(id))))
  ];
  const skillIds = new Set(catalogs.skills.map((skill) => skill.id));
  const invalidSkillReferences = [
    ...catalogs.classes.flatMap((entry) => (entry.skillChoices?.options || []).filter((id) => id !== "all" && !skillIds.has(id))),
    ...catalogs.backgrounds.flatMap((entry) => (entry.skillProficiencies || []).filter((id) => !skillIds.has(id))),
    ...catalogs.features.flatMap((entry) => (entry.effects?.skillProficiencies || []).filter((id) => !skillIds.has(id))),
    ...catalogs.subclasses.flatMap((entry) => (entry.skillChoices || []).flatMap((choice) =>
      choice.options === "all" ? [] : (choice.options || []).filter((id) => !skillIds.has(id))
    ))
  ];
  if (invalidSkillReferences.length) throw new Error(`Há perícias não cadastradas: ${invalidSkillReferences.join(", ")}`);

  if (invalidReferences.length) {
    throw new Error(`Há características não cadastradas: ${invalidReferences.join(", ")}`);
  }

  const featIds = new Set(catalogs.feats.map((feat) => feat.id));
  if (featIds.size !== catalogs.feats.length) throw new Error("Há talentos com IDs duplicados.");
  for (const feat of catalogs.feats) {
    if (!feat.name || !feat.description || !feat.source) throw new Error("Talento sem nome, explicação ou fonte: " + (feat.id || "ID ausente"));
    const abilityOptions = feat.abilityScoreIncrease?.options || [];
    if (abilityOptions.some((id) => !["strength","dexterity","constitution","intelligence","wisdom","charisma"].includes(id))) {
      throw new Error("Talento com atributo inválido: " + feat.id);
    }
  }

  return catalogs;
}