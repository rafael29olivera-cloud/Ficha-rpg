const CATALOG_PATHS = {
  races: "data/races.json",
  classes: "data/classes.json",
  backgrounds: "data/backgrounds.json"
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
  return Object.fromEntries(entries);
}