const CATALOG_PATHS = {
  races: "data/races.json",
  subraces: "data/subraces.json",
  classes: "data/classes.json",
  subclasses: "data/subclasses.json",
  features: "data/features.json",
  backgrounds: "data/backgrounds.json",
  spells: "data/spells.json"
};

async function readCatalog(path) {
  const response = await fetch(path);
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
    ...catalogs.classes.flatMap((item) => (item.levels || []).flatMap((level) => (level.featureIds || []).filter((id) => !featureIds.has(id)))),
    ...catalogs.subclasses.flatMap((item) => (item.levels || []).flatMap((level) => (level.featureIds || []).filter((id) => !featureIds.has(id))))
  ];
  if (invalidReferences.length) {
    throw new Error(`Há características não cadastradas: ${invalidReferences.join(", ")}`);
  }

  return catalogs;
}