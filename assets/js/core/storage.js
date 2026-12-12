const STORAGE_KEY = "ficha-rpg.characters.v1";

export function loadCharacters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Não foi possível ler as fichas salvas:", error);
    return [];
  }
}

export function saveCharacters(characters) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(characters));
    return true;
  } catch (error) {
    console.error("Não foi possível salvar as fichas:", error);
    return false;
  }
}