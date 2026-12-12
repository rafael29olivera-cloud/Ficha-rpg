import { loadCatalogs } from "./catalogs.js";
import { loadCharacters, saveCharacters } from "./storage.js";
import { fillSelect, renderSavedCharacters, updateSavedCount } from "../ui/render.js";
import { getSubracesForRace, isSubraceRequired } from "../domain/races.js";
import { ABILITIES, getAbilityModifier, formatModifier, isValidAbilityScore } from "../domain/abilities.js";
import { getProficiencyBonus } from "../domain/progression.js";

function createId() {
  return globalThis.crypto?.randomUUID?.() || `character-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function startApp() {
  const form = document.querySelector("#character-form");
  const nameInput = document.querySelector("#character-name");
  const levelInput = document.querySelector("#character-level");
  const raceSelect = document.querySelector("#character-race");
  const subraceField = document.querySelector("#subrace-field");
  const subraceSelect = document.querySelector("#character-subrace");
  const subraceHint = document.querySelector("#subrace-hint");
  const classSelect = document.querySelector("#character-class");
  const feedback = document.querySelector("#form-feedback");
  const savedContainer = document.querySelector("#saved-characters");
  const savedCount = document.querySelector("#saved-count");
  const proficiencyOutput = document.querySelector("#proficiency-bonus");

  const abilityInputs = Object.fromEntries(
    ABILITIES.map(({ id }) => [id, document.querySelector(`#ability-${id}`)])
  );
  const modifierOutputs = Object.fromEntries(
    ABILITIES.map(({ id }) => [id, document.querySelector(`#modifier-${id}`)])
  );

  if (!form || !nameInput || !levelInput || !raceSelect || !subraceField || !subraceSelect || !subraceHint || !classSelect || !feedback || !savedContainer || !savedCount || !proficiencyOutput) {
    throw new Error("A estrutura HTML da ficha está incompleta.");
  }
  if (ABILITIES.some(({ id }) => !abilityInputs[id] || !modifierOutputs[id])) {
    throw new Error("Os campos de atributos da ficha estão incompletos.");
  }

  const catalogs = await loadCatalogs();
  fillSelect(raceSelect, catalogs.races, "Catálogo de raças ainda não preenchido");
  fillSelect(classSelect, catalogs.classes, "Catálogo de classes ainda não preenchido");

  function updateDerivedStats() {
    for (const { id } of ABILITIES) {
      const score = Number(abilityInputs[id].value);
      modifierOutputs[id].textContent = isValidAbilityScore(score)
        ? formatModifier(getAbilityModifier(score))
        : "—";
    }

    const level = Number(levelInput.value);
    proficiencyOutput.textContent = Number.isInteger(level) && level >= 1 && level <= 20
      ? formatModifier(getProficiencyBonus(level))
      : "—";
  }

  for (const { id } of ABILITIES) {
    abilityInputs[id].addEventListener("input", updateDerivedStats);
    abilityInputs[id].addEventListener("change", updateDerivedStats);
  }
  levelInput.addEventListener("input", updateDerivedStats);
  updateDerivedStats();

  function updateSubraceOptions() {
    const race = catalogs.races.find((entry) => entry.id === raceSelect.value);
    const options = race ? getSubracesForRace(race, catalogs.subraces) : [];
    subraceSelect.value = "";

    if (!race || options.length === 0) {
      subraceField.hidden = true;
      subraceSelect.disabled = true;
      subraceSelect.required = false;
      fillSelect(subraceSelect, [], "Esta raça não possui sub-raças cadastradas");
      return;
    }

    const required = isSubraceRequired(race, options);
    subraceField.hidden = false;
    subraceSelect.disabled = false;
    subraceSelect.required = required;
    fillSelect(
      subraceSelect,
      options,
      "Nenhuma sub-raça disponível",
      required ? "Escolha uma sub-raça" : "Sem sub-raça (opcional)"
    );
    subraceHint.textContent = required
      ? "Esta raça exige a escolha de uma das sub-raças disponíveis."
      : "A escolha de uma sub-raça é opcional para esta raça.";
  }

  raceSelect.addEventListener("change", updateSubraceOptions);
  updateSubraceOptions();

  let characters = loadCharacters();

  function refreshList() {
    renderSavedCharacters(savedContainer, characters, deleteCharacter);
    updateSavedCount(savedCount, characters.length);
  }

  function deleteCharacter(id) {
    characters = characters.filter((character) => character.id !== id);
    if (!saveCharacters(characters)) {
      feedback.textContent = "Não foi possível atualizar o armazenamento deste aparelho.";
      feedback.className = "feedback error";
      return;
    }
    feedback.textContent = "Personagem excluído.";
    feedback.className = "feedback";
    refreshList();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const level = Number(levelInput.value);
    const race = catalogs.races.find((entry) => entry.id === raceSelect.value);
    const raceSubraces = race ? getSubracesForRace(race, catalogs.subraces) : [];
    const selectedSubrace = raceSubraces.find((entry) => entry.id === subraceSelect.value);

    if (!name) {
      feedback.textContent = "Informe o nome do personagem.";
      feedback.className = "feedback error";
      nameInput.focus();
      return;
    }
    if (!Number.isInteger(level) || level < 1 || level > 20) {
      feedback.textContent = "O nível precisa ser um número inteiro entre 1 e 20.";
      feedback.className = "feedback error";
      levelInput.focus();
      return;
    }
    const abilityScores = Object.fromEntries(
      ABILITIES.map(({ id }) => [id, Number(abilityInputs[id].value)])
    );
    const invalidAbility = ABILITIES.find(({ id }) => !isValidAbilityScore(abilityScores[id]));
    if (invalidAbility) {
      feedback.textContent = `${invalidAbility.label} precisa ser um número inteiro entre 1 e 30.`;
      feedback.className = "feedback error";
      abilityInputs[invalidAbility.id].focus();
      return;
    }
    if (race && isSubraceRequired(race, raceSubraces) && !selectedSubrace) {
      feedback.textContent = "Escolha uma sub-raça para a raça selecionada.";
      feedback.className = "feedback error";
      subraceSelect.focus();
      return;
    }

    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const character = {
      id: createId(),
      name,
      level,
      proficiencyBonus: getProficiencyBonus(level),
      abilityScores,
      raceId: race?.id || "",
      raceName: race?.name || "",
      subraceId: selectedSubrace?.id || "",
      subraceName: selectedSubrace?.name || "",
      classId: characterClass?.id || "",
      className: characterClass?.name || "",
      createdAt: new Date().toISOString(),
      schemaVersion: 3
    };

    characters = [character, ...characters];
    if (!saveCharacters(characters)) {
      characters = characters.slice(1);
      feedback.textContent = "O navegador não conseguiu salvar. Verifique o espaço disponível.";
      feedback.className = "feedback error";
      return;
    }

    form.reset();
    levelInput.value = "1";
    updateSubraceOptions();
    updateDerivedStats();
    feedback.textContent = "Personagem salvo neste aparelho.";
    feedback.className = "feedback";
    refreshList();
  });

  refreshList();
}