import { loadCatalogs } from "./catalogs.js";
import { loadCharacters, saveCharacters } from "./storage.js";
import { fillSelect, renderSavedCharacters, updateSavedCount } from "../ui/render.js";
import { getSubracesForRace, isSubraceRequired } from "../domain/races.js";
import { ABILITIES, getAbilityModifier, formatModifier, isValidAbilityScore } from "../domain/abilities.js";
import { getProficiencyBonus, calculateMaximumHitPoints } from "../domain/progression.js";
import { rollDice } from "../domain/dice.js";
import { completeShortRest, completeLongRest, getHitDiceState, rollHitDice, spendSpellSlot } from "../domain/resources.js";

function createId() {
  return globalThis.crypto?.randomUUID?.() || `character-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function parseDie(value) {
  if (Number.isInteger(value) && [6, 8, 10, 12].includes(value)) return value;
  const text = String(value || "").trim();
  if (/^(6|8|10|12)$/.test(text)) return Number(text);
  const match = /^d(6|8|10|12)$/i.exec(text);
  return match ? Number(match[1]) : null;
}

function readOptionalInteger(input) {
  if (input.value.trim() === "") return null;
  const value = Number(input.value);
  return Number.isInteger(value) ? value : NaN;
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
  const hitDieSelect = document.querySelector("#character-hit-die");
  const maxHpInput = document.querySelector("#character-max-hp");
  const currentHpInput = document.querySelector("#character-current-hp");
  const feedback = document.querySelector("#form-feedback");
  const savedContainer = document.querySelector("#saved-characters");
  const savedCount = document.querySelector("#saved-count");
  const proficiencyOutput = document.querySelector("#proficiency-bonus");
  const editModeButton = document.querySelector("#edit-mode-button");
  const playModeButton = document.querySelector("#play-mode-button");
  const editorView = document.querySelector("#editor-view");
  const playView = document.querySelector("#play-view");
  const saveButton = document.querySelector("#save-character-button");
  const cancelEditButton = document.querySelector("#cancel-edit-button");
  const editorTitle = document.querySelector("#editor-title");

  const abilityInputs = Object.fromEntries(ABILITIES.map(({ id }) => [id, document.querySelector(`#ability-${id}`)]));
  const modifierOutputs = Object.fromEntries(ABILITIES.map(({ id }) => [id, document.querySelector(`#modifier-${id}`)]));

  const game = {
    select: document.querySelector("#game-character-select"),
    empty: document.querySelector("#game-empty"),
    dashboard: document.querySelector("#game-dashboard"),
    name: document.querySelector("#game-character-name"),
    summary: document.querySelector("#game-character-summary"),
    currentHp: document.querySelector("#game-current-hp"),
    maxHp: document.querySelector("#game-max-hp"),
    hpInput: document.querySelector("#game-hp-input"),
    hpSave: document.querySelector("#game-hp-save"),
    hitDice: document.querySelector("#game-hit-dice"),
    hitDiceNote: document.querySelector("#game-hit-dice-note"),
    hitDiceCount: document.querySelector("#game-hit-dice-count"),
    hitDiceRoll: document.querySelector("#game-hit-dice-roll"),
    hitDiceResult: document.querySelector("#game-hit-dice-result"),
    shortRest: document.querySelector("#game-short-rest"),
    longRest: document.querySelector("#game-long-rest"),
    restResult: document.querySelector("#game-rest-result"),
    spellSlots: document.querySelector("#game-spell-slots"),
    spellNote: document.querySelector("#game-spell-note"),
    editButton: document.querySelector("#game-edit-button"),
    diceCount: document.querySelector("#dice-count"),
    diceSides: document.querySelector("#dice-sides"),
    diceModifier: document.querySelector("#dice-modifier"),
    diceRoll: document.querySelector("#dice-roll-button"),
    diceResult: document.querySelector("#dice-roll-result")
  };

  const requiredElements = [
    form, nameInput, levelInput, raceSelect, subraceField, subraceSelect, subraceHint,
    classSelect, hitDieSelect, maxHpInput, currentHpInput, feedback, savedContainer,
    savedCount, proficiencyOutput, editModeButton, playModeButton, editorView, playView,
    saveButton, cancelEditButton, editorTitle, ...Object.values(abilityInputs),
    ...Object.values(modifierOutputs), ...Object.values(game)
  ];
  if (requiredElements.some((element) => !element)) {
    throw new Error("A estrutura HTML da ficha está incompleta.");
  }

  const catalogs = await loadCatalogs();
  fillSelect(raceSelect, catalogs.races, "Catálogo de raças ainda não preenchido");
  fillSelect(classSelect, catalogs.classes, "Catálogo de classes ainda não preenchido");

  let characters = loadCharacters();
  let editingCharacterId = null;
  let manualMaxHp = false;
  let selectedCharacterId = null;

  function findCharacter(id) {
    return characters.find((character) => character.id === id);
  }

  function updateAutomaticMaxHp() {
    if (manualMaxHp) return;
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const die = parseDie(characterClass?.hitDie) || parseDie(hitDieSelect.value);
    const level = Number(levelInput.value);
    const constitution = Number(abilityInputs.constitution.value);
    if (!die || !Number.isInteger(level) || level < 1 || level > 20 || !isValidAbilityScore(constitution)) return;
    const constitutionModifier = getAbilityModifier(constitution);
    const calculated = calculateMaximumHitPoints({ hitDie: die, level, constitutionModifier });
    const previousMaximum = maxHpInput.value;
    maxHpInput.value = String(calculated);
    if (!currentHpInput.value.trim() || currentHpInput.value === previousMaximum) {
      currentHpInput.value = String(calculated);
    }
  }

  function updateDerivedStats() {
    for (const { id } of ABILITIES) {
      const score = Number(abilityInputs[id].value);
      modifierOutputs[id].textContent = isValidAbilityScore(score) ? formatModifier(getAbilityModifier(score)) : "—";
    }
    const level = Number(levelInput.value);
    proficiencyOutput.textContent = Number.isInteger(level) && level >= 1 && level <= 20
      ? formatModifier(getProficiencyBonus(level)) : "—";
    updateAutomaticMaxHp();
  }

  function updateSubraceOptions() {
    const race = catalogs.races.find((entry) => entry.id === raceSelect.value);
    const options = race ? getSubracesForRace(race, catalogs.subraces) : [];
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
    fillSelect(subraceSelect, options, "Nenhuma sub-raça disponível", required ? "Escolha uma sub-raça" : "Sem sub-raça (opcional)");
    subraceHint.textContent = required
      ? "Esta raça exige a escolha de uma das sub-raças disponíveis."
      : "A escolha de uma sub-raça é opcional para esta raça.";
  }

  function updateHitDieFromClass() {
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const classDie = parseDie(characterClass?.hitDie);
    if (classDie) hitDieSelect.value = String(classDie);
  }

  function resetEditor() {
    editingCharacterId = null;
    manualMaxHp = false;
    form.reset();
    levelInput.value = "1";
    for (const { id } of ABILITIES) abilityInputs[id].value = "10";
    hitDieSelect.value = "";
    subraceSelect.value = "";
    updateSubraceOptions();
    updateDerivedStats();
    saveButton.textContent = "Salvar personagem";
    cancelEditButton.hidden = true;
    editorTitle.textContent = "Dados do personagem";
    feedback.textContent = "";
    feedback.className = "feedback";
  }

  function beginEdit(id) {
    const character = findCharacter(id);
    if (!character) return;
    editingCharacterId = id;
    nameInput.value = character.name || "";
    levelInput.value = String(character.level || 1);
    raceSelect.value = character.raceId || "";
    updateSubraceOptions();
    subraceSelect.value = character.subraceId || "";
    classSelect.value = character.classId || "";
    hitDieSelect.value = character.hitDice?.die ? String(character.hitDice.die) : "";
    maxHpInput.value = character.maxHp ?? "";
    manualMaxHp = character.maxHpMode === "manual" || (!character.maxHpMode && Number.isInteger(character.maxHp));
    currentHpInput.value = character.currentHp ?? "";
    for (const { id: abilityId } of ABILITIES) {
      abilityInputs[abilityId].value = String(character.abilityScores?.[abilityId] ?? 10);
    }
    updateDerivedStats();
    saveButton.textContent = "Salvar alterações";
    cancelEditButton.hidden = false;
    editorTitle.textContent = "Editar personagem";
    feedback.textContent = `Editando ${character.name}.`;
    feedback.className = "feedback";
    setMode("edit");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setMode(mode) {
    const isPlay = mode === "play";
    editorView.hidden = isPlay;
    playView.hidden = !isPlay;
    editModeButton.classList.toggle("is-active", !isPlay);
    playModeButton.classList.toggle("is-active", isPlay);
    editModeButton.setAttribute("aria-pressed", String(!isPlay));
    playModeButton.setAttribute("aria-pressed", String(isPlay));
    if (isPlay) renderGame();
  }

  function refreshList() {
    renderSavedCharacters(savedContainer, characters, beginEdit, beginPlay, deleteCharacter);
    updateSavedCount(savedCount, characters.length);

    const previousSelection = selectedCharacterId;
    game.select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = characters.length ? "Selecione um personagem" : "Nenhuma ficha salva";
    game.select.append(placeholder);
    for (const character of characters) {
      const option = document.createElement("option");
      option.value = character.id;
      option.textContent = `${character.name} · nível ${character.level}`;
      game.select.append(option);
    }
    selectedCharacterId = characters.some((character) => character.id === previousSelection)
      ? previousSelection : (characters[0]?.id || null);
    game.select.value = selectedCharacterId || "";
  }

  function deleteCharacter(id) {
    const previous = characters;
    characters = characters.filter((character) => character.id !== id);
    if (!saveCharacters(characters)) {
      characters = previous;
      feedback.textContent = "Não foi possível excluir a ficha.";
      feedback.className = "feedback error";
      return;
    }
    if (selectedCharacterId === id) selectedCharacterId = characters[0]?.id || null;
    refreshList();
    renderGame();
    feedback.textContent = "Personagem excluído.";
    feedback.className = "feedback";
  }

  function beginPlay(id) {
    selectedCharacterId = id;
    game.select.value = id;
    setMode("play");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function persistCharacter(nextCharacter) {
    const previous = characters;
    characters = characters.map((character) => character.id === nextCharacter.id ? nextCharacter : character);
    if (!saveCharacters(characters)) {
      characters = previous;
      game.restResult.textContent = "Não foi possível salvar a alteração neste aparelho.";
      game.restResult.className = "result-line error";
      return false;
    }
    refreshList();
    renderGame();
    return true;
  }

  function updateActiveCharacter(updater, successMessage) {
    const character = findCharacter(selectedCharacterId);
    if (!character) return;
    try {
      const updated = updater(character);
      if (persistCharacter(updated) && successMessage) {
        game.restResult.textContent = successMessage;
        game.restResult.className = "result-line";
        game.hitDiceResult.textContent = "";
      }
    } catch (error) {
      game.restResult.textContent = error.message || "Não foi possível atualizar os recursos.";
      game.restResult.className = "result-line error";
    }
  }

  function renderSpellSlots(character) {
    game.spellSlots.replaceChildren();
    const slots = character.spellSlots || { max: {}, spent: {} };
    const levels = Object.keys(slots.max || {}).map(Number)
      .filter((level) => level >= 1 && level <= 9 && Number(slots.max[level]) > 0)
      .sort((a, b) => a - b);
    game.spellNote.hidden = levels.length > 0;
    for (const level of levels) {
      const max = Number(slots.max[level]);
      const spent = Number(slots.spent?.[level] || 0);
      const row = document.createElement("div");
      row.className = "spell-slot-row";
      const label = document.createElement("strong");
      label.textContent = `Nível ${level}`;
      const count = document.createElement("span");
      count.textContent = `${Math.max(0, max - spent)} / ${max} disponíveis`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "delete-button";
      button.textContent = "Gastar espaço";
      button.disabled = spent >= max;
      button.addEventListener("click", () => {
        updateActiveCharacter((current) => spendSpellSlot(current, level), `Um espaço de magia de nível ${level} foi gasto.`);
      });
      row.append(label, count, button);
      game.spellSlots.append(row);
    }
  }

  function renderGame() {
    const character = findCharacter(selectedCharacterId);
    if (!character) {
      game.empty.hidden = false;
      game.dashboard.hidden = true;
      return;
    }
    game.empty.hidden = true;
    game.dashboard.hidden = false;
    game.name.textContent = character.name;
    const ancestry = character.subraceName ? `${character.raceName} · ${character.subraceName}` : (character.raceName || "Raça não definida");
    game.summary.textContent = `Nível ${character.level} · ${ancestry} · ${character.className || "Classe não definida"}`;
    game.currentHp.textContent = Number.isInteger(character.currentHp) ? String(character.currentHp) : "—";
    game.maxHp.textContent = Number.isInteger(character.maxHp) ? String(character.maxHp) : "PV máx. não definido";
    game.hpInput.value = Number.isInteger(character.currentHp) ? String(character.currentHp) : "";
    game.hpInput.max = Number.isInteger(character.maxHp) ? String(character.maxHp) : "9999";

    const hitDice = getHitDiceState(character);
    game.hitDice.textContent = `${hitDice.available} / ${hitDice.total}`;
    game.hitDiceNote.textContent = !hitDice.die
      ? "Defina o dado de vida na edição ou selecione uma classe cadastrada."
      : (!Number.isInteger(character.maxHp)
        ? `Dados d${hitDice.die} definidos. Informe os PV máximos para usar a recuperação.`
        : `Dados de vida d${hitDice.die} disponíveis · ${hitDice.spent} gastos`);
    game.hitDiceCount.max = String(Math.max(1, hitDice.available));
    game.hitDiceCount.disabled = !hitDice.die || hitDice.available === 0 || !Number.isInteger(character.maxHp);
    game.hitDiceRoll.disabled = !hitDice.die || hitDice.available === 0 || !Number.isInteger(character.maxHp);
    if (hitDice.available > 0 && Number(game.hitDiceCount.value) > hitDice.available) {
      game.hitDiceCount.value = String(hitDice.available);
    }
    renderSpellSlots(character);
  }

  editModeButton.addEventListener("click", () => setMode("edit"));
  playModeButton.addEventListener("click", () => setMode("play"));
  cancelEditButton.addEventListener("click", resetEditor);
  classSelect.addEventListener("change", () => {
    updateHitDieFromClass();
    updateDerivedStats();
  });
  hitDieSelect.addEventListener("change", updateDerivedStats);
  maxHpInput.addEventListener("input", () => {
    manualMaxHp = maxHpInput.value.trim() !== "";
    if (!manualMaxHp) updateAutomaticMaxHp();
  });
  raceSelect.addEventListener("change", updateSubraceOptions);
  game.select.addEventListener("change", () => {
    selectedCharacterId = game.select.value || null;
    renderGame();
  });
  game.editButton.addEventListener("click", () => {
    if (selectedCharacterId) beginEdit(selectedCharacterId);
  });

  for (const { id } of ABILITIES) {
    abilityInputs[id].addEventListener("input", updateDerivedStats);
    abilityInputs[id].addEventListener("change", updateDerivedStats);
  }
  levelInput.addEventListener("input", updateDerivedStats);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const level = Number(levelInput.value);
    const race = catalogs.races.find((entry) => entry.id === raceSelect.value);
    const raceSubraces = race ? getSubracesForRace(race, catalogs.subraces) : [];
    const selectedSubrace = raceSubraces.find((entry) => entry.id === subraceSelect.value);
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const abilityScores = Object.fromEntries(ABILITIES.map(({ id }) => [id, Number(abilityInputs[id].value)]));
    const invalidAbility = ABILITIES.find(({ id }) => !isValidAbilityScore(abilityScores[id]));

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

    const maxHp = readOptionalInteger(maxHpInput);
    const typedCurrentHp = readOptionalInteger(currentHpInput);
    if (Number.isNaN(maxHp) || (maxHp !== null && maxHp < 1)) {
      feedback.textContent = "Os PV máximos precisam ser um número inteiro maior que zero.";
      feedback.className = "feedback error";
      maxHpInput.focus();
      return;
    }
    if (Number.isNaN(typedCurrentHp) || (typedCurrentHp !== null && typedCurrentHp < 0)) {
      feedback.textContent = "Os PV atuais precisam ser um número inteiro igual ou maior que zero.";
      feedback.className = "feedback error";
      currentHpInput.focus();
      return;
    }
    if (maxHp !== null && typedCurrentHp !== null && typedCurrentHp > maxHp) {
      feedback.textContent = "Os PV atuais não podem superar os PV máximos.";
      feedback.className = "feedback error";
      currentHpInput.focus();
      return;
    }

    const previous = editingCharacterId ? findCharacter(editingCharacterId) : null;
    const classHitDie = parseDie(characterClass?.hitDie);
    const hitDie = classHitDie || parseDie(hitDieSelect.value) || previous?.hitDice?.die || null;
    const spellSlotsMax = characterClass?.spellcasting?.slotsByCharacterLevel?.[String(level)] || previous?.spellSlots?.max || {};
    const character = {
      ...(previous || {}),
      id: previous?.id || createId(),
      name,
      level,
      proficiencyBonus: getProficiencyBonus(level),
      abilityScores,
      abilityModifiers: Object.fromEntries(ABILITIES.map(({ id }) => [id, getAbilityModifier(abilityScores[id])])),
      raceId: race?.id || "",
      raceName: race?.name || "",
      subraceId: selectedSubrace?.id || "",
      subraceName: selectedSubrace?.name || "",
      classId: characterClass?.id || "",
      className: characterClass?.name || "",
      maxHp: maxHp ?? previous?.maxHp ?? null,
      maxHpMode: manualMaxHp ? "manual" : "automatic",
      currentHp: typedCurrentHp ?? (maxHp !== null ? maxHp : previous?.currentHp ?? null),
      hitDice: {
        total: level,
        spent: Math.min(previous?.hitDice?.spent || 0, level),
        die: hitDie
      },
      spellSlots: {
        max: spellSlotsMax,
        spent: previous?.spellSlots?.spent || {},
        recovery: characterClass?.spellcasting?.recovery || previous?.spellSlots?.recovery || "long"
      },
      createdAt: previous?.createdAt || new Date().toISOString(),
      schemaVersion: 4
    };

    const before = characters;
    if (previous) {
      characters = characters.map((item) => item.id === previous.id ? character : item);
    } else {
      characters = [character, ...characters];
    }
    if (!saveCharacters(characters)) {
      characters = before;
      feedback.textContent = "O navegador não conseguiu salvar. Verifique o espaço disponível.";
      feedback.className = "feedback error";
      return;
    }

    selectedCharacterId = character.id;
    refreshList();
    renderGame();
    resetEditor();
    feedback.textContent = previous ? "Alterações salvas." : "Personagem salvo neste aparelho.";
    feedback.className = "feedback";
  });

  game.hpSave.addEventListener("click", () => {
    const value = Number(game.hpInput.value);
    const character = findCharacter(selectedCharacterId);
    if (!character) return;
    if (!Number.isInteger(value) || value < 0 || (Number.isInteger(character.maxHp) && value > character.maxHp)) {
      game.restResult.textContent = "Informe PV atuais válidos, sem ultrapassar o máximo.";
      game.restResult.className = "result-line error";
      return;
    }
    updateActiveCharacter((current) => ({ ...current, currentHp: value }), "Pontos de vida atualizados.");
  });

  game.hitDiceRoll.addEventListener("click", () => {
    const count = Number(game.hitDiceCount.value);
    const character = findCharacter(selectedCharacterId);
    if (!character) return;
    try {
      const result = rollHitDice(character, count);
      const previous = characters;
      characters = characters.map((item) => item.id === character.id ? result.character : item);
      if (!saveCharacters(characters)) {
        characters = previous;
        game.hitDiceResult.textContent = "Não foi possível salvar o resultado.";
        return;
      }
      refreshList();
      renderGame();
      const details = result.rolls.map((item) => `dado ${item.die} + CON ${formatModifier(item.constitutionModifier)} = ${item.healing} PV`).join(" | ");
      game.hitDiceResult.textContent = `${details}. Recuperou ${result.actualHealing} PV.`;
      game.hitDiceResult.className = "result-line";
    } catch (error) {
      game.hitDiceResult.textContent = error.message;
      game.hitDiceResult.className = "result-line error";
    }
  });

  game.shortRest.addEventListener("click", () => {
    updateActiveCharacter((character) => completeShortRest(character), "Descanso curto concluído. Você pode gastar os dados de vida disponíveis para recuperar PV.");
  });

  game.longRest.addEventListener("click", () => {
    const character = findCharacter(selectedCharacterId);
    const message = Number.isInteger(character?.maxHp)
      ? "Descanso longo concluído: PV restaurados, parte dos dados de vida recuperada e espaços de magia renovados."
      : "Descanso longo concluído: dados de vida e espaços de magia recuperados. Defina os PV máximos para que a ficha possa restaurar os PV automaticamente.";
    updateActiveCharacter((current) => completeLongRest(current), message);
  });

  game.diceRoll.addEventListener("click", () => {
    try {
      const result = rollDice({
        count: Number(game.diceCount.value),
        sides: Number(game.diceSides.value),
        modifier: Number(game.diceModifier.value)
      });
      const rolls = result.rolls.join(" + ");
      game.diceResult.textContent = `${result.count}d${result.sides}: [${rolls}]${result.modifier ? ` ${result.modifier >= 0 ? "+" : "−"} ${Math.abs(result.modifier)}` : ""} = ${result.total}`;
      game.diceResult.className = "dice-result";
    } catch (error) {
      game.diceResult.textContent = error.message;
      game.diceResult.className = "dice-result error";
    }
  });

  refreshList();
  updateDerivedStats();
  renderGame();
}