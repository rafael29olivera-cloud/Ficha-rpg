export function fillSelect(select, entries, emptyLabel, placeholderLabel = "Selecione uma opção") {
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = entries.length ? placeholderLabel : emptyLabel;
  select.append(placeholder);

  for (const entry of entries) {
    if (!entry || typeof entry.id !== "string" || typeof entry.name !== "string") continue;
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.name;
    select.append(option);
  }
}

function formatAbilitySummary(scores = {}) {
  const labels = [
    ["strength", "FOR"], ["dexterity", "DES"], ["constitution", "CON"],
    ["intelligence", "INT"], ["wisdom", "SAB"], ["charisma", "CAR"]
  ];
  return labels
    .filter(([id]) => Number.isInteger(scores[id]))
    .map(([id, label]) => `${label} ${scores[id]}`)
    .join(" · ");
}

export function renderSavedCharacters(container, characters, onEdit, onPlay, onDelete) {
  container.replaceChildren();
  if (!characters.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Nenhum personagem salvo neste aparelho.";
    container.append(empty);
    return;
  }

  for (const character of characters) {
    const card = document.createElement("article");
    card.className = "saved-card";
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = character.name;
    const ancestry = character.subraceName
      ? `${character.raceName} · ${character.subraceName}`
      : (character.raceName || "Raça não definida");
    const summary = document.createElement("small");
    const classSummary = character.subclassName
      ? `${character.className} · ${character.subclassName}`
      : (character.className || "Classe não definida");
    summary.textContent = `Nível ${character.level} · ${ancestry} · ${classSummary}`;
    details.append(name, summary);

    const abilityText = formatAbilitySummary(character.abilityScores);
    if (abilityText) {
      const abilitySummary = document.createElement("small");
      abilitySummary.textContent = abilityText;
      details.append(abilitySummary);
    }

    const actions = document.createElement("div");
    actions.className = "saved-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "delete-button";
    edit.textContent = "Editar";
    edit.addEventListener("click", () => onEdit(character.id));
    const play = document.createElement("button");
    play.type = "button";
    play.className = "delete-button play-card-button";
    play.textContent = "Jogar";
    play.addEventListener("click", () => onPlay(character.id));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.textContent = "Excluir";
    remove.setAttribute("aria-label", `Excluir personagem ${character.name}`);
    remove.addEventListener("click", () => onDelete(character.id));
    actions.append(edit, play, remove);

    card.append(details, actions);
    container.append(card);
  }
}

export function updateSavedCount(element, count) {
  element.textContent = String(count);
}