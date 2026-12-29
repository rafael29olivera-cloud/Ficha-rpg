import { loadCatalogs } from "./catalogs.js";
import { loadCharacters, saveCharacters } from "./storage.js";
import { fillSelect, renderSavedCharacters, updateSavedCount } from "../ui/render.js";
import { getSubracesForRace, isSubraceRequired } from "../domain/races.js";
import { ABILITIES, getAbilityModifier, formatModifier, isValidAbilityScore } from "../domain/abilities.js";
import { getProficiencyBonus, calculateMaximumHitPoints, getUnlockedFeatures, getUnlockedSubclassFeatures, getAvailableClassChoices } from "../domain/progression.js";
import { getMartialArtsDie, getMonkMovementSpeedFeet, getKiSaveDC, getClassAttackCount, feetToMeters } from "../domain/monk.js";
import {
  getPointBuyCost, getPointBuyRemaining, validatePointBuyScores,
  getRacialIncreaseTokens, makeDefaultRacialAllocations,
  resolveRacialAbilityBonuses, applyRacialAbilityBonuses, validateFinalAbilityScores
} from "../domain/point-buy.js";
import { rollDice } from "../domain/dice.js";
import { rollD20Test, rollAttack, rollDamageFormula, rollWeaponDamageSequence } from "../domain/combat.js";
import { completeShortRest, completeLongRest, getHitDiceState, rollHitDice, spendSpellSlot, restoreSpellSlots, resolveResourceMaximum, buildResourceState, spendResource, applyDamageToCharacter, applyHealingToCharacter } from "../domain/resources.js";
import { getSpellcastingStats, getSpellsForCharacter, getAvailableSpellSlotLevels, getSpellEffectPlans, getSpellSlotsForCharacterLevel, getSpellSelectionLimits, getCharacterSpellRule, getCharacterSpellSelection, getSpellQuickSummary } from "../domain/spells.js";
import { isArmorProficient, isArmorAllowedForClass, isWeaponProficient, getPermittedArmor, getCarryingCapacity, calculateCarriedWeight, getEncumbrance, calculateArmorClass, getBagOfHoldingUsage, addEquipmentToInventory, equipInventoryItem, removeEquipmentFromInventory, removeInventoryQuantity, sellInventoryItem } from "../domain/equipment.js";
import { getWarlockInvocationMilestones, getKnownWarlockInvocationIds, getWarlockInvocationIdsBeforeLevel, getWarlockInvocationEligibilityReasons, isWarlockInvocationEligible, validateWarlockInvocationSelections, hasWarlockInvocation, hasWarlockPactBoon, setWarlockPactWeapon, getWarlockPactWeaponAttackCount, getHexbladeCurseBonuses, getLifedrinkerDamageBonus } from "../domain/warlock.js";
import { getMetamagicMilestones, getKnownMetamagicIds, validateMetamagicSelections } from "../domain/metamagic.js";
import { getFeatEligibilityReasons } from "../domain/feats.js";
import { getArtificerInfusionMilestones, getKnownInfusionIds, validateInfusionSelections, applyInfusionToInventory, removeInfusionFromInventory, getActiveInfusionLimit, toggleItemAttunement, getAttunementLimit, getSpellStoringItemUses, validateSpellStoringChoice } from "../domain/artificer.js";
import { rollWildMagicD20, rollWildMagicTable } from "../domain/wild-magic.js";
import {
  getEcadiaPatronsForCharacter, getEcadiaPatronDisplayName, validateEcadiaMarkSelection, getEcadiaSelectedTouches,
  getEcadiaTouchUsesMax, getEcadiaProgressionValue, getEcadiaTouchFormula,
  getEcadiaTouchRoll, getEcadiaMarkSaveDC,
  spendEcadiaTouch, recoverEcadiaTouches, createEcadiaGift, spendEcadiaGift, recoverEcadiaGifts,
  isEcadiaAccessGranted
} from "../domain/ecadia.js";

const ECADIA_MASTER_HASH = "747ebc33d163d06a21e74ba6fb03e9f8ad1404f9093c4d29c1e1cd39514bd59e";

async function isEcadiaMasterCodeValid(code) {
  if (!globalThis.crypto?.subtle || typeof code !== "string") return false;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const hash = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
  return hash === ECADIA_MASTER_HASH;
}

const CLASS_PRESENTATION = {
  barbarian: { emoji: "🪓", description: "Entra em fúria para resistir a golpes e desferir ataques poderosos." },
  bard: { emoji: "🎶", description: "Usa música, palavras e magia para inspirar aliados e confundir adversários." },
  cleric: { emoji: "✨", description: "Canaliza poder divino para curar, proteger e enfrentar ameaças." },
  druid: { emoji: "🌿", description: "Invoca forças naturais, controla elementos e pode assumir formas animais." },
  fighter: { emoji: "⚔️", description: "Domina armas e armaduras, com técnicas para vários estilos de combate." },
  monk: { emoji: "🥋", description: "Combate com agilidade, disciplina e energia interior." },
  paladin: { emoji: "🛡️", description: "Une combate, juramentos e magia sagrada para proteger e punir." },
  ranger: { emoji: "🏹", description: "Explora, rastreia e luta combinando armas e magia da natureza." },
  rogue: { emoji: "🗡️", description: "Usa furtividade, habilidade e precisão para atacar no momento certo." },
  sorcerer: { emoji: "🔮", description: "Tem magia inata e aprende a moldar esse poder em efeitos arcanos." },
  warlock: { emoji: "🕯️", description: "Recebe poderes por meio de um pacto com uma entidade sobrenatural." },
  wizard: { emoji: "📖", description: "Estuda magia e prepara feitiços registrados em seu grimório." },
  artificer: { emoji: "⚙️", description: "Combina engenho, ferramentas e magia para criar soluções e itens especiais." }
};

const WARLOCK_MYSTIC_ARCANUM = Object.freeze([
  { spellLevel: 6, unlockedAtLevel: 11 },
  { spellLevel: 7, unlockedAtLevel: 13 },
  { spellLevel: 8, unlockedAtLevel: 15 },
  { spellLevel: 9, unlockedAtLevel: 17 }
]);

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
  const classChoiceList = document.querySelector("#class-choice-list");
  const classResourceSummary = document.querySelector("#class-resource-summary");
  const editorSpellSelectionPanel = document.querySelector("#editor-spell-selection-panel");
  const editorSpellSelectionSummary = document.querySelector("#editor-spell-selection-summary");
  const editorSpellSelectionList = document.querySelector("#editor-spell-selection-list");
  const editorSpellSearch = document.querySelector("#editor-spell-search");
  const backgroundSelect = document.querySelector("#character-background");
  const racialFeaturePanel = document.querySelector("#racial-feature-panel");
  const racialFeatureList = document.querySelector("#racial-feature-list");
  const skillChoiceList = document.querySelector("#skill-choice-list");
  const skillChoiceSummary = document.querySelector("#skill-choice-summary");
  const expertiseChoiceList = document.querySelector("#expertise-choice-list");
  const subclassLanguageChoiceList = document.querySelector("#subclass-language-choice-list");
  const subclassToolChoiceList = document.querySelector("#subclass-tool-choice-list");
  const skillBonusList = document.querySelector("#skill-bonus-list");
  const classFeatureChoiceList = document.querySelector("#class-feature-choice-list");
  const subclassField = document.querySelector("#subclass-field");
  const subclassSelect = document.querySelector("#character-subclass");
  const subclassHint = document.querySelector("#subclass-hint");
  const progressionPanel = document.querySelector("#progression-panel");
  const progressionHelp = document.querySelector("#progression-help");
  const asiChoiceList = document.querySelector("#asi-choice-list");
  const progressionLevels = document.querySelector("#progression-levels");
  const hitDieDisplay = document.querySelector("#character-hit-die");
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
  const editorStepHeading = document.querySelector("#editor-step-heading");
  const editorStepDescription = document.querySelector("#editor-step-description");
  const editorStepCount = document.querySelector("#editor-step-count");
  const editorStepProgress = document.querySelector("#editor-step-progress");
  const editorPreviousStep = document.querySelector("#editor-previous-step");
  const editorNextStep = document.querySelector("#editor-next-step");
  const editorReviewIdentity = document.querySelector("#editor-review-identity");
  const editorReviewBuild = document.querySelector("#editor-review-build");
  const editorReviewAbilities = document.querySelector("#editor-review-abilities");
  const editorReviewEquipment = document.querySelector("#editor-review-equipment");
  const editorStepButtons = [...document.querySelectorAll("[data-editor-step]")];
  const editorStepPanels = [...document.querySelectorAll("[data-editor-step-panel]")];
  const ecadiaEditorPatron = document.querySelector("#character-ecadia-patron");
  const ecadiaEditorLevel = document.querySelector("#character-ecadia-level");
  const ecadiaEditorTouchList = document.querySelector("#character-ecadia-touch-list");
  const ecadiaEditorSummary = document.querySelector("#character-ecadia-selection-summary");
  const ecadiaEditorPatronHint = document.querySelector("#character-ecadia-patron-hint");
  const equipmentStartMode = document.querySelector("#equipment-start-mode");
  const startingGoldInput = document.querySelector("#character-starting-gold");
  const shopGoldAddAmountInput = document.querySelector("#game-shop-gold-add-amount");
  const shopGoldAddButton = document.querySelector("#game-shop-gold-add-button");
  const shopGoldBalanceOutput = document.querySelector("#game-shop-gold-balance");
  const rollStartingGoldButton = document.querySelector("#roll-starting-gold");
  const startingGoldNote = document.querySelector("#starting-gold-note");
  const classArmorProficiency = document.querySelector("#class-armor-proficiency");
  const classStartingEquipmentList = document.querySelector("#class-starting-equipment-list");
  const backgroundEquipmentSummary = document.querySelector("#background-equipment-summary");
  const startingArmorSelect = document.querySelector("#starting-armor-select");
  const startingShieldSelect = document.querySelector("#starting-shield-select");
  const addStartingArmorButton = document.querySelector("#add-starting-armor");
  const addStartingShieldButton = document.querySelector("#add-starting-shield");
  const equipmentCategoryFilter = document.querySelector("#equipment-category-filter");
  const equipmentRarityFilter = document.querySelector("#equipment-rarity-filter");
  const equipmentSearch = document.querySelector("#equipment-search");
  const equipmentOnlyProficient = document.querySelector("#equipment-only-proficient");
  const equipmentItemPreview = document.querySelector("#equipment-item-preview");
  const equipmentItemSelect = document.querySelector("#equipment-item-select");
  const equipmentItemQuantity = document.querySelector("#equipment-item-quantity");
  const equipmentItemPriceOverride = document.querySelector("#equipment-item-price-override");
  const equipmentContainerSelect = document.querySelector("#equipment-container-select");
  const addEquipmentButton = document.querySelector("#add-equipment-item");
  const customEquipmentName = document.querySelector("#custom-equipment-name");
  const customEquipmentRarity = document.querySelector("#custom-equipment-rarity");
  const customEquipmentSlot = document.querySelector("#custom-equipment-slot");
  const customEquipmentACBonus = document.querySelector("#custom-equipment-ac-bonus");
  const customEquipmentAttunement = document.querySelector("#custom-equipment-attunement");
  const customEquipmentWeight = document.querySelector("#custom-equipment-weight");
  const customEquipmentVolume = document.querySelector("#custom-equipment-volume");
  const customEquipmentPrice = document.querySelector("#custom-equipment-price");
  const addCustomEquipmentButton = document.querySelector("#add-custom-equipment");
  const equipmentDraftSummary = document.querySelector("#equipment-draft-summary");
  const equipmentDraftList = document.querySelector("#equipment-draft-list");
  const equipmentPreviewACValue = document.querySelector("#equipment-preview-ac");
  const equipmentPreviewACFormula = document.querySelector("#equipment-preview-ac-formula");
  const equipmentPreviewACWarnings = document.querySelector("#equipment-preview-ac-warnings");
  const equipmentPreviewWeight = document.querySelector("#equipment-preview-weight");
  const equipmentPreviewCapacity = document.querySelector("#equipment-preview-capacity");

  const abilityInputs = Object.fromEntries(ABILITIES.map(({ id }) => [id, document.querySelector(`#ability-${id}`)]));
  const modifierOutputs = Object.fromEntries(ABILITIES.map(({ id }) => [id, document.querySelector(`#modifier-${id}`)]));
  const pointCostOutputs = Object.fromEntries(ABILITIES.map(({ id }) => [id, document.querySelector(`#cost-${id}`)]));
  const pointRemainingOutput = document.querySelector("#ability-points-remaining");
  const racialModeSelect = document.querySelector("#racial-score-mode");
  const racialChoicesContainer = document.querySelector("#racial-bonus-choices");
  const racialBonusSummary = document.querySelector("#racial-bonus-summary");

  const game = {
    select: document.querySelector("#game-character-select"),
    empty: document.querySelector("#game-empty"),
    dashboard: document.querySelector("#game-dashboard"),
    name: document.querySelector("#game-character-name"),
    summary: document.querySelector("#game-character-summary"),
    skillList: document.querySelector("#game-skill-list"),
    abilityTestList: document.querySelector("#game-ability-test-list"),
    rollMode: document.querySelector("#game-roll-mode"),
    testDC: document.querySelector("#game-test-dc"),
    checkResult: document.querySelector("#game-check-result"),
    attackName: document.querySelector("#game-attack-name"),
    attackWeaponSelect: document.querySelector("#game-attack-weapon-select"),
    attackHandField: document.querySelector("#game-attack-hand-field"),
    attackHandMode: document.querySelector("#game-attack-hand-mode"),
    attackAbility: document.querySelector("#game-attack-ability"),
    attackAC: document.querySelector("#game-attack-ac"),
    attackTargetName: document.querySelector("#game-attack-target-name"),
    attackDamage: document.querySelector("#game-attack-damage"),
    attackDamageType: document.querySelector("#game-attack-damage-type"),
    attackProficient: document.querySelector("#game-attack-proficient"),
    attackRoll: document.querySelector("#game-attack-roll"),
    damageRoll: document.querySelector("#game-damage-roll"),
    attackResult: document.querySelector("#game-attack-result"),
    attackEffects: document.querySelector("#game-attack-effects"),
    activeSpellEffects: document.querySelector("#game-active-spell-effects"),
    healingAmount: document.querySelector("#game-healing-amount"),
    applyHealing: document.querySelector("#game-apply-healing"),
    healingResult: document.querySelector("#game-healing-result"),
    damageCritical: document.querySelector("#game-damage-critical"),
    damageAdjustment: document.querySelector("#game-damage-adjustment"),
    damageTaken: document.querySelector("#game-damage-taken"),
    damageType: document.querySelector("#game-damage-type"),
    applyDamage: document.querySelector("#game-apply-damage"),
    endConcentration: document.querySelector("#game-end-concentration"),
    deathSave: document.querySelector("#game-death-save"),
    concentrationStatus: document.querySelector("#game-concentration-status"),
    damageResult: document.querySelector("#game-damage-result"),
    deathSaveStatus: document.querySelector("#game-death-save-status"),
    spellTargetControls: document.querySelector("#game-spell-target-controls"),
    spellTargetAC: document.querySelector("#game-spell-target-ac"),
    spellTargetName: document.querySelector("#game-spell-target-name"),
    spellSaveOutcome: document.querySelector("#game-spell-save-outcome"),
    racialFeatureList: document.querySelector("#game-racial-feature-list"),
    featureList: document.querySelector("#game-feature-list"),
    resourceList: document.querySelector("#game-resource-list"),
    proficiencySummary: document.querySelector("#game-proficiency-summary"),
    currentHp: document.querySelector("#game-current-hp"),
    maxHp: document.querySelector("#game-max-hp"),
    hpInput: document.querySelector("#game-hp-input"),
    hpSave: document.querySelector("#game-hp-save"),
    temporaryHp: document.querySelector("#game-temporary-hp"),
    temporaryHpInput: document.querySelector("#game-temporary-hp-input"),
    temporaryHpSave: document.querySelector("#game-temporary-hp-save"),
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
    spellcastingPanel: document.querySelector("#game-spellcasting-panel"),
    spellcastingStats: document.querySelector("#game-spellcasting-stats"),
    spellSelectionSummary: document.querySelector("#game-spell-selection-summary"),
    spellbookList: document.querySelector("#game-spellbook-list"),
    magicFeatureList: document.querySelector("#game-magic-feature-list"),
    quickDice: document.querySelector("#game-quick-dice"),
    diceDisclosure: document.querySelector("#game-dice-disclosure"),
    spellSearch: document.querySelector("#game-spell-search"),
    spellLevelFilter: document.querySelector("#game-spell-level-filter"),
    spellSchoolFilter: document.querySelector("#game-spell-school-filter"),
    spellSelect: document.querySelector("#game-spell-select"),
    spellDetail: document.querySelector("#game-spell-detail"),
    spellRitual: document.querySelector("#game-spell-ritual"),
    spellSlotSelect: document.querySelector("#game-spell-slot-level"),
    spellCast: document.querySelector("#game-spell-cast"),
    spellCastResult: document.querySelector("#game-spell-cast-result"),
    editButton: document.querySelector("#game-edit-button"),
    diceCount: document.querySelector("#dice-count"),
    diceSides: document.querySelector("#dice-sides"),
    diceModifier: document.querySelector("#dice-modifier"),
    diceRoll: document.querySelector("#dice-roll-button"),
    diceResult: document.querySelector("#dice-roll-result"),
    acValue: document.querySelector("#game-ac-value"),
    acFormula: document.querySelector("#game-ac-formula"),
    acWarnings: document.querySelector("#game-ac-warnings"),
    carriedWeight: document.querySelector("#game-carried-weight"),
    carryCapacity: document.querySelector("#game-carry-capacity"),
    carryStatus: document.querySelector("#game-carry-status"),
    encumbranceToggle: document.querySelector("#game-encumbrance-toggle"),
    inventoryList: document.querySelector("#game-inventory-list"),
    goldBalance: document.querySelector("#game-gold-balance"),
    equipmentResult: document.querySelector("#game-equipment-result"),
    shopSearch: document.querySelector("#game-shop-search"),
    shopCategories: document.querySelector("#game-shop-categories"),
    shopCategory: document.querySelector("#game-shop-category"),
    shopFamily: document.querySelector("#game-shop-family"),
    shopFamilyField: document.querySelector("#game-shop-family-field"),
    shopRarity: document.querySelector("#game-shop-rarity"),
    shopUsableOnly: document.querySelector("#game-shop-usable-only"),
    shopResults: document.querySelector("#game-shop-results"),
    shopItemPreview: document.querySelector("#game-shop-item-preview"),
    shopItemSelect: document.querySelector("#game-shop-item-select"),
    shopQuantity: document.querySelector("#game-shop-quantity"),
    shopPriceOverride: document.querySelector("#game-shop-price-override"),
    shopBuy: document.querySelector("#game-shop-buy"),
    shopSummary: document.querySelector("#game-shop-summary"),
    goldReward: document.querySelector("#game-gold-reward"),
    goldAdd: document.querySelector("#game-gold-add"),
    saleRate: document.querySelector("#game-sale-rate"),
    shopResult: document.querySelector("#game-shop-result"),
    ecadiaNav: document.querySelector("#game-ecadia-nav"),
    ecadiaCharacterSummary: document.querySelector("#ecadia-character-summary"),
    ecadiaGiftList: document.querySelector("#ecadia-gift-list"),
    ecadiaStatus: document.querySelector("#ecadia-status"),
    ecadiaMasterControls: document.querySelector("#ecadia-master-controls"),
    ecadiaPatron: document.querySelector("#ecadia-patron"),
    ecadiaTouch: document.querySelector("#ecadia-touch"),
    ecadiaSaveMark: document.querySelector("#ecadia-save-mark"),
    ecadiaRemoveMark: document.querySelector("#ecadia-remove-mark"),
    ecadiaGiftName: document.querySelector("#ecadia-gift-name"),
    ecadiaGiftDescription: document.querySelector("#ecadia-gift-description"),
    ecadiaGiftAction: document.querySelector("#ecadia-gift-action"),
    ecadiaGiftAbility: document.querySelector("#ecadia-gift-ability"),
    ecadiaGiftFormula: document.querySelector("#ecadia-gift-formula"),
    ecadiaGiftDamageType: document.querySelector("#ecadia-gift-damage-type"),
    ecadiaGiftProficient: document.querySelector("#ecadia-gift-proficient"),
    ecadiaGiftUses: document.querySelector("#ecadia-gift-uses"),
    ecadiaGiftRecovery: document.querySelector("#ecadia-gift-recovery"),
    ecadiaAddGift: document.querySelector("#ecadia-add-gift"),
    ecadiaManagedGifts: document.querySelector("#ecadia-managed-gifts"),
    ecadiaMasterAccess: document.querySelector("#ecadia-master-access"),
    ecadiaMasterLock: document.querySelector("#ecadia-master-lock")
  };

  const gameTabButtons = [...document.querySelectorAll("[data-game-tab]")];
  const gameTabPanels = [...document.querySelectorAll("[data-game-panel]")];
  const spellViewButtons = [...document.querySelectorAll("[data-spell-view]")];
  const spellViewPanels = [...document.querySelectorAll("[data-spell-view-panel]")];
  let activeSpellView = "manage";

  function setSpellView(view) {
    activeSpellView = view === "cast" ? "cast" : "manage";
    for (const panel of spellViewPanels) panel.hidden = panel.dataset.spellViewPanel !== activeSpellView;
    for (const button of spellViewButtons) {
      const selected = button.dataset.spellView === activeSpellView;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  function renderEditorReview() {
    const race = getSelectedRace();
    const subrace = getSelectedSubrace();
    const characterClass = getCurrentEditorClass();
    const subclass = getSelectedSubclass();
    const background = getSelectedBackground();
    const finalScores = getFinalAbilityScores();
    const raceLabel = [race?.name, subrace?.name].filter(Boolean).join(" · ") || "Raça não definida";
    editorReviewIdentity.textContent = [
      nameInput.value.trim() || "Sem nome",
      "Nível " + (Number(levelInput.value) || 1),
      raceLabel
    ].join(" · ");
    editorReviewBuild.textContent = [
      characterClass?.name || "Classe não definida",
      subclass?.name || "",
      background?.name || "Sem antecedente"
    ].filter(Boolean).join(" · ");
    editorReviewAbilities.textContent = ABILITIES.map(({ id, short, label }) =>
      (short || label || id) + " " + Number(finalScores[id] || 10) +
      " (" + formatModifier(getAbilityModifier(Number(finalScores[id] || 10))) + ")"
    ).join(" · ");
    editorReviewEquipment.textContent = "CA " + (equipmentPreviewACValue.textContent || "10") +
      " · Carga " + (equipmentPreviewWeight.textContent || "0 lb") + " / " +
      (equipmentPreviewCapacity.textContent || "150 lb") +
      " · " + equipmentDraft.length + " item(ns)";
  }

  function getVisibleEditorSteps() {
    return editorSteps.filter((step) => step.id !== "ecadia" || ecadiaDraftAccessGranted);
  }

  function setEditorStep(stepId, shouldScroll = true) {
    const visibleSteps = getVisibleEditorSteps();
    const index = visibleSteps.findIndex((step) => step.id === stepId);
    if (index < 0) return;
    activeEditorStep = stepId;
    const current = visibleSteps[index];
    const visibleStepIds = new Set(visibleSteps.map((step) => step.id));
    for (const panel of editorStepPanels) panel.hidden = panel.dataset.editorStepPanel !== stepId;
    for (const button of editorStepButtons) {
      const buttonStepId = button.dataset.editorStep;
      const buttonIndex = visibleSteps.findIndex((step) => step.id === buttonStepId);
      const visible = buttonIndex >= 0;
      button.hidden = !visible;
      if (visible) {
        const number = button.querySelector("span");
        if (number) number.textContent = String(buttonIndex + 1).padStart(2, "0");
      }
      const selected = buttonStepId === stepId;
      button.classList.toggle("is-active", selected);
      button.classList.toggle("is-complete", visible && buttonIndex < index);
      if (selected) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
    editorStepHeading.textContent = current.title;
    editorStepDescription.textContent = current.description;
    editorStepCount.textContent = "ETAPA " + String(index + 1).padStart(2, "0") + " DE " + String(visibleSteps.length).padStart(2, "0");
    editorStepProgress.style.width = ((index + 1) / visibleSteps.length * 100) + "%";
    editorPreviousStep.disabled = index === 0;
    editorNextStep.hidden = index === visibleSteps.length - 1;
    if (stepId === "review") {
      renderEquipmentEditor();
      renderEditorReview();
    }
    if (shouldScroll) document.querySelector(".editor-wizard-head")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function setGameTab(tab) {
    if (tab === "ecadia" && !isEcadiaAccessGranted(findCharacter(selectedCharacterId))) tab = "home";
    activeGameTab = tab;
    for (const panel of gameTabPanels) panel.hidden = panel.dataset.gamePanel !== tab;
    for (const button of gameTabButtons) {
      const selected = button.dataset.gameTab === tab;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", String(selected));
    }
  }

  const requiredElements = [
    form, nameInput, levelInput, raceSelect, subraceField, subraceSelect, subraceHint,
    classSelect, classChoiceList, backgroundSelect, classResourceSummary, racialFeaturePanel, racialFeatureList, skillChoiceList, skillChoiceSummary, expertiseChoiceList, subclassLanguageChoiceList, subclassToolChoiceList, skillBonusList, classFeatureChoiceList,
    subclassField, subclassSelect, subclassHint, progressionPanel, progressionHelp, asiChoiceList, progressionLevels, hitDieDisplay, maxHpInput, currentHpInput, feedback, savedContainer,
    pointRemainingOutput, racialModeSelect, racialChoicesContainer, racialBonusSummary,
    ...Object.values(pointCostOutputs),
    editorSpellSelectionPanel, editorSpellSelectionSummary, editorSpellSelectionList, editorSpellSearch,
    savedCount, proficiencyOutput, editModeButton, playModeButton, editorView, playView,
    saveButton, cancelEditButton, editorTitle, editorStepHeading, editorStepDescription, editorStepCount, editorStepProgress,
    editorPreviousStep, editorNextStep, editorReviewIdentity, editorReviewBuild, editorReviewAbilities, editorReviewEquipment,
    ecadiaEditorPatron, ecadiaEditorLevel, ecadiaEditorTouchList, ecadiaEditorSummary, ecadiaEditorPatronHint,
    ...editorStepButtons, ...editorStepPanels, ...Object.values(abilityInputs),
    ...Object.values(modifierOutputs), ...Object.values(game),
    equipmentStartMode, startingGoldInput, rollStartingGoldButton, startingGoldNote, shopGoldAddAmountInput, shopGoldAddButton, shopGoldBalanceOutput, classArmorProficiency,
    backgroundEquipmentSummary, classStartingEquipmentList, startingArmorSelect, startingShieldSelect, addStartingArmorButton, addStartingShieldButton,
    equipmentCategoryFilter, equipmentRarityFilter, equipmentSearch, equipmentItemSelect, equipmentItemQuantity, equipmentItemPriceOverride,
    equipmentContainerSelect, addEquipmentButton, customEquipmentName, customEquipmentRarity, customEquipmentWeight, customEquipmentVolume,
    customEquipmentSlot, customEquipmentACBonus, customEquipmentAttunement, customEquipmentPrice, addCustomEquipmentButton, equipmentDraftSummary, equipmentDraftList,
    equipmentPreviewACValue, equipmentPreviewACFormula, equipmentPreviewACWarnings, equipmentPreviewWeight, equipmentPreviewCapacity
  ];
  if (requiredElements.some((element) => !element)) {
    throw new Error("A estrutura HTML da ficha está incompleta.");
  }

  form.noValidate = true;

  const catalogs = await loadCatalogs();
  fillSelect(raceSelect, catalogs.races, "Catálogo de raças ainda não preenchido");
  fillSelect(classSelect, catalogs.classes, "Catálogo de classes ainda não preenchido");
  fillSelect(backgroundSelect, catalogs.backgrounds, "Catálogo de antecedentes ainda não preenchido", "Escolha um antecedente");
  renderClassChoices();

  let characters = loadCharacters();
  let editingCharacterId = null;
  let racialAllocations = {};
  let advancementChoices = {};
  let subclassFeatureChoices = {};
  let skillSelections = { classSkills: [], raceSkills: [], expertise: {}, subclassSkills: {}, subclassLanguages: {}, subclassTools: {} };
  let raceFeatureChoices = {};
  let equipmentDraft = [];
  let classEquipmentSelections = {};
  let useVariantEncumbrance = false;
  let availableSpellsForCharacter = [];
  let spellCatalogForCharacter = [];
  let spellSelectionDraft = { cantripIds: [], knownSpellIds: [], preparedSpellIds: [], spellbookSpellIds: [] };
  let mysticArcanumDraft = {};
  let refreshWarlockInvocationOptions = () => {};
  let backgroundGoldBonus = 0;
  let activeGameTab = "home";
  let activeEditorStep = "identity";
  let ecadiaDraft = { patronId: "", markLevel: "1", selectedTouchIds: [] };
  let ecadiaDraftAccessGranted = false;
  const editorSteps = [
    { id: "identity", title: "Identidade", description: "Defina nome, classe, nível, raça e antecedente." },
    { id: "class", title: "Classe e traços", description: "Escolha subclasse e configure as características liberadas." },
    { id: "ecadia", title: "Marca de Ecádia", description: "Escolha sua divindade ou Arcanjo Caído e os Toques da Marca." },
    { id: "attributes", title: "Atributos", description: "Distribua os 27 pontos e aplique os bônus raciais." },
    { id: "skills", title: "Perícias", description: "Escolha treinamentos, especializações, idiomas e ferramentas." },
    { id: "equipment", title: "Equipamento", description: "Adicione PO à loja, compre itens e confira o inventário." },
    { id: "review", title: "Revisão", description: "Confira os dados derivados e salve a ficha." }
  ];
  let selectedCharacterId = null;
  let lastWeaponAttack = null;

  function findCharacter(id) {
    return characters.find((character) => character.id === id);
  }

  function getSelectedRace() {
    return catalogs.races.find((entry) => entry.id === raceSelect.value) || null;
  }

  function getSelectedSubrace() {
    const race = getSelectedRace();
    if (!race) return null;
    return catalogs.subraces.find((entry) => entry.id === subraceSelect.value && entry.raceId === race.id) || null;
  }

  function renderEditorEcadia() {
    if (!ecadiaDraftAccessGranted) {
      ecadiaEditorPatron.replaceChildren();
      ecadiaEditorLevel.disabled = true;
      ecadiaEditorTouchList.replaceChildren();
      ecadiaEditorSummary.textContent = "Marca de Ecádia bloqueada. Insira o código do Mestre para visualizar as entidades e seus Toques.";
      ecadiaEditorPatronHint.textContent = "Conteúdo reservado. O acesso será liberado após validar o código do Mestre.";
      return;
    }
    const raceId = raceSelect.value || "";
    const allowedPatrons = getEcadiaPatronsForCharacter({ raceId }, catalogs.ecadia || []);
    const selectedPatron = allowedPatrons.find((entry) => entry.id === ecadiaDraft.patronId) || null;
    if (ecadiaDraft.patronId && !selectedPatron) {
      ecadiaDraft = { ...ecadiaDraft, patronId: "", selectedTouchIds: [] };
    }
    ecadiaEditorPatron.replaceChildren();
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = "Sem Marca de Ecádia";
    ecadiaEditorPatron.append(emptyOption);
    for (const patron of allowedPatrons) {
      const option = document.createElement("option");
      option.value = patron.id;
      option.textContent = getEcadiaPatronDisplayName(patron);
      ecadiaEditorPatron.append(option);
    }
    ecadiaEditorPatron.value = ecadiaDraft.patronId;
    ecadiaEditorLevel.value = String(ecadiaDraft.markLevel || "1");
    ecadiaEditorLevel.disabled = !ecadiaDraft.patronId;

    if (!raceId) {
      ecadiaEditorPatronHint.textContent = "Escolha uma raça na etapa Identidade para liberar as entidades permitidas.";
    } else if (raceId === "tiefling") {
      ecadiaEditorPatronHint.textContent = "Tiefling: somente Azazel, Rael, Zaraim ou Hécate.";
    } else {
      ecadiaEditorPatronHint.textContent = "Sua raça permite escolher uma das doze divindades de Ecádia. Os Arcanjos Caídos são exclusivos dos Tieflings.";
    }

    ecadiaEditorTouchList.replaceChildren();
    if (!ecadiaDraft.patronId) {
      ecadiaEditorSummary.textContent = "Sem Marca selecionada. Você pode deixar esta etapa sem escolher uma entidade.";
      return;
    }
    const patron = allowedPatrons.find((entry) => entry.id === ecadiaDraft.patronId);
    const touches = Array.isArray(patron?.touches) ? patron.touches : [];
    const target = Number(ecadiaDraft.markLevel || 1);
    ecadiaEditorSummary.textContent = "Nível " + target + " da Marca: selecione exatamente " + target + " Toque(s) diferente(s) de " + (patron?.name || "sua entidade") + ".";
    if (!touches.length) {
      const pending = document.createElement("p");
      pending.className = "empty-state";
      pending.textContent = "Os Toques desta entidade ainda não foram cadastrados no catálogo. Eles aparecerão aqui quando suas descrições forem adicionadas.";
      ecadiaEditorTouchList.append(pending);
      return;
    }
    for (const touch of touches) {
      const label = document.createElement("label");
      label.className = "ecadia-editor-touch";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = touch.id;
      checkbox.checked = ecadiaDraft.selectedTouchIds.includes(touch.id);
      checkbox.disabled = !checkbox.checked && ecadiaDraft.selectedTouchIds.length >= target;
      checkbox.addEventListener("change", () => {
        const next = new Set(ecadiaDraft.selectedTouchIds);
        if (checkbox.checked) {
          if (next.size >= target) { checkbox.checked = false; return; }
          next.add(touch.id);
        } else {
          next.delete(touch.id);
        }
        ecadiaDraft = { ...ecadiaDraft, selectedTouchIds: [...next] };
        renderEditorEcadia();
      });
      const copy = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = touch.name;
      const description = document.createElement("small");
      description.textContent = touch.description;
      copy.append(title, description);
      label.append(checkbox, copy);
      ecadiaEditorTouchList.append(label);
    }
    const count = document.createElement("p");
    count.className = "field-hint";
    count.textContent = "Selecionados: " + ecadiaDraft.selectedTouchIds.length + " / " + target + ".";
    ecadiaEditorTouchList.append(count);
  }

  function getBaseAbilityScores() {
    return Object.fromEntries(ABILITIES.map(({ id }) => [id, Number(abilityInputs[id].value)]));
  }

  function getSelectedFeatEntries(choices = advancementChoices) {
    return Object.entries(choices || {})
      .filter(([, choice]) => choice?.type === "feat" && choice.featId)
      .map(([, choice]) => catalogs.feats.find((feat) => feat.id === choice.featId))
      .filter(Boolean);
  }

  function getFeatAutomaticBonus(effectKey, characterLevel = Number(levelInput.value), choices = advancementChoices) {
    return getSelectedFeatEntries(choices).reduce((total, feat) => {
      const value = Number(feat.automaticEffects?.[effectKey] || 0);
      return total + (Number.isFinite(value) ? value : 0);
    }, 0) * (effectKey === "maxHpPerLevelBonus" ? Number(characterLevel || 1) : 1);
  }

  function getLevelUpAbilityBonuses(level = Number(levelInput.value)) {
    const bonuses = Object.fromEntries(ABILITIES.map(({ id }) => [id, 0]));
    for (const [unlockedLevel, choice] of Object.entries(advancementChoices)) {
      if (Number(unlockedLevel) > level) continue;
      if (choice?.type === "asi" && Array.isArray(choice.abilities) && choice.abilities.length === 2) {
        for (const abilityId of choice.abilities) {
          if (ABILITIES.some((ability) => ability.id === abilityId)) bonuses[abilityId] += 1;
        }
      } else if (choice?.type === "feat" && choice.featId && choice.featAbilityId) {
        const feat = catalogs.feats.find((entry) => entry.id === choice.featId);
        if ((feat?.abilityScoreIncrease?.options || []).includes(choice.featAbilityId)) bonuses[choice.featAbilityId] += Number(feat.abilityScoreIncrease.amount || 1);
      }
    }
    return bonuses;
  }

  function getResolvedRacialBonuses() {
    return resolveRacialAbilityBonuses(
      getSelectedRace(),
      getSelectedSubrace(),
      racialModeSelect.value,
      racialAllocations
    );
  }

  function getFinalAbilityScores() {
    const baseScores = getBaseAbilityScores();
    const racial = getResolvedRacialBonuses();
    const racialScores = racial.valid ? applyRacialAbilityBonuses(baseScores, racial.bonuses) : baseScores;
    const levelBonuses = getLevelUpAbilityBonuses();
    return Object.fromEntries(ABILITIES.map(({ id }) => [id, Number(racialScores[id]) + Number(levelBonuses[id] || 0)]));
  }

  function updateAutomaticMaxHp(finalScores = getFinalAbilityScores()) {
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const die = parseDie(characterClass?.hitDie);
    if (!characterClass || !die) {
      hitDieDisplay.textContent = characterClass ? "Dado de vida não cadastrado" : "Escolha uma classe";
      maxHpInput.value = "";
      return;
    }
    hitDieDisplay.textContent = `${characterClass.name} · d${die}`;
    const level = Number(levelInput.value);
    const constitution = Number(finalScores.constitution);
    if (!Number.isInteger(level) || level < 1 || level > 20 || !isValidAbilityScore(constitution)) {
      maxHpInput.value = "";
      return;
    }
    const constitutionModifier = getAbilityModifier(constitution);
    const calculated = calculateMaximumHitPoints({ hitDie: die, level, constitutionModifier }) +
      getFeatAutomaticBonus("maxHpPerLevelBonus", level);
    const previousMaximum = maxHpInput.value;
    maxHpInput.value = String(calculated);
    if (!currentHpInput.value.trim() || currentHpInput.value === previousMaximum) {
      currentHpInput.value = String(calculated);
    } else if (Number(currentHpInput.value) > calculated) {
      currentHpInput.value = String(calculated);
    }
  }

  function renderRacialBonusControls(preserveAllocations = false) {
    const race = getSelectedRace();
    const subrace = getSelectedSubrace();
    const mode = racialModeSelect.value;
    const tokens = getRacialIncreaseTokens(race, subrace);
    if (!preserveAllocations) {
      racialAllocations = makeDefaultRacialAllocations(tokens, mode);
    }
    racialChoicesContainer.replaceChildren();

    if (!race || tokens.length === 0) {
      racialBonusSummary.textContent = race
        ? "Esta raça e sua sub-raça não concedem aumentos de atributo."
        : "Escolha uma raça para ver os aumentos de atributo.";
      return;
    }

    if (race.id === "human" && tokens.length === 6 && tokens.every((token) => token.amount === 1)) {
      racialBonusSummary.textContent = "Humano: +1 em cada um dos seis atributos. Esse resultado permanece igual na regra de origem personalizada.";
      return;
    }

    const controls = tokens.filter((token) => !token.fixedPenalty && (mode === "tasha" || token.flexible));
    if (controls.length === 0) {
      racialBonusSummary.textContent = "Os bônus fixos desta raça e sub-raça serão somados automaticamente aos atributos comprados.";
      return;
    }

    if (mode === "tasha") {
      const help = document.createElement("p");
      help.className = "racial-bonus-summary";
      help.textContent = race.tags?.includes("monstros-do-multiverso")
        ? "Distribua três aumentos de +1: você pode colocar +2 em um atributo e +1 em outro, ou +1 em três atributos diferentes. Nenhum atributo pode passar de 20."
        : "Redistribua os aumentos da raça e da sub-raça. Cada aumento deve ir para um atributo diferente; nenhum atributo pode passar de 20.";
      racialChoicesContainer.append(help);
    }

    for (const token of controls) {
      const row = document.createElement("div");
      row.className = "racial-choice-row";
      const label = document.createElement("label");
      label.textContent = `${token.sourceName}: +${token.amount}`;
      const select = document.createElement("select");
      select.dataset.tokenId = token.id;
      const allowed = mode === "tasha"
        ? ABILITIES.map((ability) => ability.id)
        : token.allowedAbilities;
      for (const abilityId of allowed) {
        const ability = ABILITIES.find((item) => item.id === abilityId);
        if (!ability) continue;
        const option = document.createElement("option");
        option.value = ability.id;
        option.textContent = ability.label;
        select.append(option);
      }
      const defaultAllocation = racialAllocations[token.id] || token.defaultAbility || allowed[0] || "";
      select.value = allowed.includes(defaultAllocation) ? defaultAllocation : (allowed[0] || "");
      racialAllocations[token.id] = select.value;
      select.addEventListener("change", () => {
        racialAllocations[token.id] = select.value;
        updateDerivedStats();
      });
      row.append(label, select);
      racialChoicesContainer.append(row);
    }
    racialBonusSummary.textContent = mode === "tasha"
      ? (race.tags?.includes("monstros-do-multiverso")
        ? "Os três aumentos de +1 podem ser distribuídos como +2/+1 ou +1/+1/+1."
        : "Os aumentos raciais são redistribuíveis, mas não podem ser acumulados no mesmo atributo.")
      : "Escolha os aumentos flexíveis oferecidos por esta raça, respeitando as opções permitidas.";
  }

  function updateDerivedStats() {
    const baseScores = getBaseAbilityScores();
    const pointValidation = validatePointBuyScores(baseScores);
    pointRemainingOutput.textContent = String(getPointBuyRemaining(baseScores));
    pointRemainingOutput.classList.toggle("error", getPointBuyRemaining(baseScores) < 0);

    for (const { id } of ABILITIES) {
      const cost = getPointBuyCost(baseScores[id]);
      pointCostOutputs[id].textContent = cost === null ? "Custo: —" : `Custo: ${cost}`;
    }

    const racial = getResolvedRacialBonuses();
    const finalScores = getFinalAbilityScores();
    const finalValidation = validateFinalAbilityScores(finalScores);

    for (const { id } of ABILITIES) {
      const score = Number(finalScores[id]);
      modifierOutputs[id].textContent = isValidAbilityScore(score)
        ? `${score} (${formatModifier(getAbilityModifier(score))})`
        : "—";
    }

    if (!racial.valid) {
      racialBonusSummary.textContent = racial.reason;
      racialBonusSummary.classList.add("error");
    } else if (!finalValidation.valid) {
      racialBonusSummary.textContent = finalValidation.reason;
      racialBonusSummary.classList.add("error");
    } else {
      racialBonusSummary.classList.remove("error");
    }
    const level = Number(levelInput.value);
    proficiencyOutput.textContent = Number.isInteger(level) && level >= 1 && level <= 20
      ? formatModifier(getProficiencyBonus(level)) : "—";
    document.querySelectorAll(".ability-adjust").forEach((button) => {
      const id = button.dataset.abilityId;
      const direction = Number(button.dataset.step);
      const score = Number(abilityInputs[id]?.value);
      const next = score + direction;
      const delta = direction > 0 ? getPointBuyCost(next) - getPointBuyCost(score) : 0;
      button.disabled = direction < 0 ? score <= 8 : (score >= 15 || delta > getPointBuyRemaining(baseScores));
    });
    updateAutomaticMaxHp(finalScores);
    renderSkillBonuses(finalScores);
    renderEditorSpellSelection();
  }

  function updateClassChoiceSelection() {
    for (const button of classChoiceList.querySelectorAll("[data-class-id]")) {
      const selected = button.dataset.classId === classSelect.value;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  function renderClassChoices() {
    classChoiceList.replaceChildren();
    for (const characterClass of catalogs.classes) {
      const presentation = CLASS_PRESENTATION[characterClass.id] || {
        emoji: "✨",
        description: "Escolha esta classe e descubra suas características durante a criação."
      };
      const button = document.createElement("button");
      button.type = "button";
      button.className = "class-choice-card";
      button.dataset.classId = characterClass.id;
      button.setAttribute("aria-pressed", "false");

      const icon = document.createElement("span");
      icon.className = "class-choice-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = presentation.emoji;

      const copy = document.createElement("span");
      copy.className = "class-choice-copy";
      const title = document.createElement("strong");
      title.textContent = characterClass.name;
      const description = document.createElement("small");
      description.textContent = presentation.description;
      copy.append(title, description);

      const check = document.createElement("span");
      check.className = "class-choice-check";
      check.setAttribute("aria-hidden", "true");
      check.textContent = "✓";

      button.append(icon, copy, check);
      button.addEventListener("click", () => {
        if (classSelect.value !== characterClass.id) {
          classSelect.value = characterClass.id;
          classSelect.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          updateClassChoiceSelection();
        }
      });
      classChoiceList.append(button);
    }
    updateClassChoiceSelection();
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


  function getSelectedSubclass() {
    return catalogs.subclasses.find((entry) => entry.id === subclassSelect.value && entry.classId === classSelect.value) || null;
  }

  function getSelectedBackground() {
    return catalogs.backgrounds.find((entry) => entry.id === backgroundSelect.value) || null;
  }

  function getRacialFeatureIds(race, subrace) {
    const replaced = new Set(subrace?.replacesRaceFeatureIds || []);
    return [
      ...(race?.featureIds || []).filter((id) => !replaced.has(id)),
      ...(subrace?.featureIds || [])
    ];
  }

  function getSelectedRaceFeatures() {
    const ids = new Set(getRacialFeatureIds(getSelectedRace(), getSelectedSubrace()));
    return catalogs.features.filter((feature) => ids.has(feature.id));
  }

  function getSelectedRacialSpellIds(level = Number(levelInput.value) || 1) {
    return [...new Set(getSelectedRaceFeatures().flatMap((feature) =>
      (feature.spellIds || []).filter((spellId) => level >= Number(feature.spellGrantLevels?.[spellId] || 1))
    ))];
  }

  function getCharacterRacialFeatures(character) {
    const race = catalogs.races.find((entry) => entry.id === character?.raceId);
    const subrace = catalogs.subraces.find((entry) =>
      entry.id === character?.subraceId && entry.raceId === race?.id
    ) || (race?.id === "tiefling"
      ? catalogs.subraces.find((entry) => entry.id === "tiefling-asmodeus")
      : null);
    const ids = new Set(getRacialFeatureIds(race, subrace));
    return catalogs.features.filter((feature) => ids.has(feature.id));
  }

  function getCharacterRacialSpellIds(character) {
    const level = Math.max(1, Number(character?.level || 1));
    return [...new Set(getCharacterRacialFeatures(character).flatMap((feature) =>
      (feature.spellIds || []).filter((spellId) => level >= Number(feature.spellGrantLevels?.[spellId] || 1))
    ))];
  }

  function getCharacterRacialSpellcastingAbility(character) {
    const feature = getCharacterRacialFeatures(character).find((entry) =>
      entry.spellcastingAbility || entry.spellcastingAbilityChoiceId ||
      [...(entry.resources || []), ...(entry.resource ? [entry.resource] : [])].some((resource) => resource.spellcastingAbility)
    );
    if (!feature) return "charisma";
    if (feature.spellcastingAbilityChoiceId) {
      return character?.raceFeatureChoices?.[feature.spellcastingAbilityChoiceId] || "charisma";
    }
    return feature.spellcastingAbility ||
      [...(feature.resources || []), ...(feature.resource ? [feature.resource] : [])].find((resource) => resource.spellcastingAbility)?.spellcastingAbility ||
      "charisma";
  }

  function getSelectedRacialSpellcastingAbility() {
    const feature = getSelectedRaceFeatures().find((entry) =>
      entry.spellcastingAbility || entry.spellcastingAbilityChoiceId ||
      [...(entry.resources || []), ...(entry.resource ? [entry.resource] : [])].some((resource) => resource.spellcastingAbility)
    );
    if (!feature) return "charisma";
    if (feature.spellcastingAbilityChoiceId) {
      return raceFeatureChoices[feature.spellcastingAbilityChoiceId] || "charisma";
    }
    return feature.spellcastingAbility ||
      [...(feature.resources || []), ...(feature.resource ? [feature.resource] : [])].find((resource) => resource.spellcastingAbility)?.spellcastingAbility ||
      "charisma";
  }

  function getCharacterRacialSpellResource(character, spellId) {
    const definitions = getCharacterResourceDefinitions(character);
    const definition = definitions.find((entry) => entry.kind === "racial" && entry.resource?.spellId === spellId);
    if (!definition) return null;
    const state = getResourceStateForCharacter(character, definitions)[definition.key];
    return state ? { ...definition, state, definitions } : null;
  }

  function getRacialSpellcastingStats(character) {
    const ability = character.racialSpellcastingAbility || getCharacterRacialSpellcastingAbility(character);
    const score = Number(character.abilityScores?.[ability] || 10);
    const modifier = getAbilityModifier(score);
    const proficiency = Number(character.proficiencyBonus || getProficiencyBonus(character.level || 1));
    return {
      ability,
      abilityLabel: ({ intelligence:"Inteligência", wisdom:"Sabedoria", charisma:"Carisma" })[ability] || "Carisma",
      score,
      modifier,
      modifierLabel: formatModifier(modifier),
      saveDc: 8 + proficiency + modifier,
      attackBonus: proficiency + modifier,
      attackBonusLabel: formatModifier(proficiency + modifier)
    };
  }

  function getAutomaticSkillProficiencies() {
    const background = getSelectedBackground();
    const racial = getSelectedRaceFeatures().flatMap((feature) => feature.effects?.skillProficiencies || []);
    return new Set([...(background?.skillProficiencies || []), ...racial]);
  }

  function getSelectedSubclassSkillIds() {
    const subclass = getSelectedSubclass();
    const level = Number(levelInput.value);
    return (subclass?.skillChoices || [])
      .filter((choice) => (choice.level || 1) <= level)
      .flatMap((choice) => skillSelections.subclassSkills?.[choice.id] || []);
  }

  function getCharacterSkillProficiencies() {
    const automatic = getAutomaticSkillProficiencies();
    return new Set([
      ...automatic,
      ...(skillSelections.classSkills || []),
      ...(skillSelections.raceSkills || []),
      ...getSelectedSubclassSkillIds()
    ]);
  }

  function createSkillCheckboxGroup(container, titleText, skills, count, selectedIds, onChange, helpText = "") {
    const card = document.createElement("section");
    card.className = "skill-choice-card";
    const heading = document.createElement("h4");
    heading.textContent = titleText;
    const countText = document.createElement("span");
    countText.className = "skill-choice-count";
    countText.textContent = `${selectedIds.length}/${count} escolhidas`;
    const header = document.createElement("div");
    header.className = "skill-choice-heading";
    header.append(heading, countText);
    card.append(header);
    if (helpText) {
      const help = document.createElement("p");
      help.className = "field-hint";
      help.textContent = helpText;
      card.append(help);
    }
    const grid = document.createElement("div");
    grid.className = "skill-checkbox-grid";
    for (const skill of skills) {
      const label = document.createElement("label");
      label.className = "skill-checkbox";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = skill.id;
      input.checked = selectedIds.includes(skill.id);
      input.disabled = !input.checked && selectedIds.length >= count;
      input.addEventListener("change", () => onChange(skill.id, input.checked));
      const text = document.createElement("span");
      text.textContent = skill.name;
      const ability = document.createElement("small");
      const abilityLabels = { strength: "Força", dexterity: "Destreza", constitution: "Constituição", intelligence: "Inteligência", wisdom: "Sabedoria", charisma: "Carisma" };
      ability.textContent = abilityLabels[skill.ability] || "";
      label.append(input, text, ability);
      grid.append(label);
    }
    card.append(grid);
    container.append(card);
  }


  function renderSkillBonuses(finalScores = getFinalAbilityScores()) {
    skillBonusList.replaceChildren();
    const proficient = getCharacterSkillProficiencies();
    const subclass = getSelectedSubclass();
    const subclassExpertise = (subclass?.skillChoices || [])
      .filter((choice) => choice.expertise && (choice.level || 1) <= Number(levelInput.value))
      .flatMap((choice) => skillSelections.subclassSkills?.[choice.id] || []);
    const expertise = new Set([...Object.values(skillSelections.expertise || {}).flat(), ...subclassExpertise]);
    const level = Number(levelInput.value);
    const proficiencyBonus = Number.isInteger(level) && level >= 1 && level <= 20 ? getProficiencyBonus(level) : 0;
    for (const skill of catalogs.skills) {
      const score = Number(finalScores[skill.ability]);
      const abilityModifier = isValidAbilityScore(score) ? getAbilityModifier(score) : 0;
      const isProficient = proficient.has(skill.id);
      const isExpert = expertise.has(skill.id);
      const total = abilityModifier + (isExpert ? proficiencyBonus * 2 : isProficient ? proficiencyBonus : 0);
      const card = document.createElement("div");
      card.className = "skill-bonus-card";
      const name = document.createElement("strong");
      name.textContent = skill.name;
      const ability = document.createElement("small");
      const abilityLabels = { strength: "FOR", dexterity: "DES", constitution: "CON", intelligence: "INT", wisdom: "SAB", charisma: "CAR" };
      ability.textContent = abilityLabels[skill.ability] || "";
      const bonus = document.createElement("output");
      bonus.textContent = formatModifier(total);
      const status = document.createElement("span");
      status.textContent = isExpert ? "Especialização" : isProficient ? "Proficiência" : "Sem proficiência";
      status.className = isExpert ? "skill-status expert" : isProficient ? "skill-status proficient" : "skill-status";
      card.append(name, ability, bonus, status);
      skillBonusList.append(card);
    }
  }

  function renderExpertiseChoices(characterClass, level) {
    expertiseChoiceList.replaceChildren();
    const milestones = (characterClass?.expertiseChoices || []).filter((item) => item.level <= level);
    if (!milestones.length) return;
    const proficient = getCharacterSkillProficiencies();
    if (characterClass?.id === "rogue" && (characterClass.toolProficiencies || []).includes("Ferramentas de ladrão")) proficient.add("tool:thieves-tools");
    const subclass = getSelectedSubclass();
    const subclassExpertise = (subclass?.skillChoices || [])
      .filter((choice) => choice.expertise && (choice.level || 1) <= level)
      .flatMap((choice) => skillSelections.subclassSkills?.[choice.id] || []);
    const used = new Set(subclassExpertise);
    for (const milestone of milestones) {
      const saved = Array.isArray(skillSelections.expertise?.[milestone.id])
        ? skillSelections.expertise[milestone.id].filter((id) => proficient.has(id) && !used.has(id))
        : [];
      skillSelections.expertise[milestone.id] = saved;
      const options = catalogs.skills.filter((skill) => proficient.has(skill.id) && (!used.has(skill.id) || saved.includes(skill.id)));
      if (characterClass?.id === "rogue" && (!used.has("tool:thieves-tools") || saved.includes("tool:thieves-tools"))) {
        options.push({ id: "tool:thieves-tools", name: "Ferramentas de ladrão", ability: "dexterity" });
      }
      createSkillCheckboxGroup(
        expertiseChoiceList,
        `Nível ${milestone.level} · ${milestone.name}`,
        options,
        milestone.count,
        saved,
        (skillId, checked) => {
          const next = new Set(skillSelections.expertise[milestone.id] || []);
          if (checked) next.add(skillId);
          else next.delete(skillId);
          skillSelections.expertise[milestone.id] = [...next];
          renderExpertiseChoices(characterClass, level);
        },
        characterClass?.id === "rogue"
          ? "Escolha entre suas perícias treinadas ou Ferramentas de ladrão. A Especialização dobra o bônus nos testes correspondentes."
          : "Escolha entre as perícias nas quais já possui proficiência. A Especialização dobra o bônus de proficiência nesses testes."
      );
      for (const id of saved) used.add(id);
    }
    renderSkillBonuses();
  }

  function renderSkillChoices() {
    skillChoiceList.replaceChildren();
    subclassLanguageChoiceList.replaceChildren();
    subclassToolChoiceList.replaceChildren();

    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value) || null;
    const race = getSelectedRace();
    const subclass = getSelectedSubclass();
    const level = Number(levelInput.value);
    const automatic = getAutomaticSkillProficiencies();

    if (characterClass?.skillChoices) {
      const count = characterClass.skillChoices.count;
      let options = (characterClass.skillChoices.options || [])
        .map((id) => catalogs.skills.find((skill) => skill.id === id))
        .filter((skill) => skill && !automatic.has(skill.id));
      if (options.length < count) {
        const existing = new Set(options.map((skill) => skill.id));
        options = [...options, ...catalogs.skills.filter((skill) => !automatic.has(skill.id) && !existing.has(skill.id))];
      }
      const optionIds = new Set(options.map((skill) => skill.id));
      skillSelections.classSkills = (skillSelections.classSkills || []).filter((id) => optionIds.has(id)).slice(0, count);
      createSkillCheckboxGroup(
        skillChoiceList,
        `Perícias da classe · ${characterClass.name}`,
        options,
        count,
        skillSelections.classSkills,
        (skillId, checked) => {
          const next = new Set(skillSelections.classSkills);
          if (checked) next.add(skillId);
          else next.delete(skillId);
          skillSelections.classSkills = [...next];
          renderSkillChoices();
        },
        `Escolha ${count} perícia(s) entre as opções da classe. As perícias já recebidas do antecedente ou como benefício fixo da raça não podem ser escolhidas novamente.`
      );
    } else {
      const empty = document.createElement("p");
      empty.className = "field-hint";
      empty.textContent = "Escolha uma classe para ver as perícias disponíveis.";
      skillChoiceList.append(empty);
    }

    const raceChoice = race?.skillChoices;
    if (raceChoice?.count) {
      const available = raceChoice.options === "all"
        ? catalogs.skills
        : catalogs.skills.filter((skill) => (raceChoice.options || []).includes(skill.id));
      const blocked = new Set([...automatic, ...skillSelections.classSkills]);
      const options = available.filter((skill) => !blocked.has(skill.id));
      const validIds = new Set(options.map((skill) => skill.id));
      skillSelections.raceSkills = (skillSelections.raceSkills || []).filter((id) => validIds.has(id)).slice(0, raceChoice.count);
      createSkillCheckboxGroup(
        skillChoiceList,
        `Perícias adicionais da raça · ${race.name}`,
        options,
        raceChoice.count,
        skillSelections.raceSkills,
        (skillId, checked) => {
          const next = new Set(skillSelections.raceSkills);
          if (checked) next.add(skillId);
          else next.delete(skillId);
          skillSelections.raceSkills = [...next];
          renderSkillChoices();
        },
        raceChoice.label || `Escolha ${raceChoice.count} perícia(s) adicionais.`
      );
    }

    const subclassSkillChoices = (subclass?.skillChoices || []).filter((choice) => (choice.level || 1) <= level);
    const blockedSubclassSkills = new Set([
      ...automatic,
      ...(skillSelections.classSkills || []),
      ...(skillSelections.raceSkills || [])
    ]);
    for (const choice of subclassSkillChoices) {
      const saved = Array.isArray(skillSelections.subclassSkills?.[choice.id])
        ? skillSelections.subclassSkills[choice.id]
        : [];
      const available = choice.options === "all"
        ? catalogs.skills
        : catalogs.skills.filter((skill) => (choice.options || []).includes(skill.id));
      const options = available.filter((skill) => !blockedSubclassSkills.has(skill.id) || saved.includes(skill.id));
      const optionIds = new Set(options.map((skill) => skill.id));
      const selected = saved.filter((id) => optionIds.has(id)).slice(0, choice.count);
      skillSelections.subclassSkills[choice.id] = selected;
      createSkillCheckboxGroup(
        skillChoiceList,
        `${choice.name || "Proficiências adicionais"} · ${subclass.name}`,
        options,
        choice.count,
        selected,
        (skillId, checked) => {
          const next = new Set(skillSelections.subclassSkills[choice.id] || []);
          if (checked) next.add(skillId);
          else next.delete(skillId);
          skillSelections.subclassSkills[choice.id] = [...next];
          renderSkillChoices();
        },
        choice.label || `Escolha ${choice.count} perícia(s) adicionais.`
      );
      for (const id of selected) blockedSubclassSkills.add(id);
    }

    function renderNamedChoiceGroups(container, choices, stateKey, prefix) {
      const alreadyChosen = new Set();
      for (const choice of (choices || []).filter((entry) => (entry.level || 1) <= level)) {
        const saved = Array.isArray(skillSelections[stateKey]?.[choice.id])
          ? skillSelections[stateKey][choice.id]
          : [];
        const options = (choice.options || []).filter((option) => !alreadyChosen.has(option.id) || saved.includes(option.id));
        const availableIds = new Set(options.map((option) => option.id));
        const selected = saved.filter((id) => availableIds.has(id)).slice(0, choice.count);
        skillSelections[stateKey][choice.id] = selected;
        createSkillCheckboxGroup(
          container,
          `${choice.name || prefix} · ${subclass.name}`,
          options,
          choice.count,
          selected,
          (optionId, checked) => {
            const next = new Set(skillSelections[stateKey][choice.id] || []);
            if (checked) next.add(optionId);
            else next.delete(optionId);
            skillSelections[stateKey][choice.id] = [...next];
            renderSkillChoices();
          },
          choice.label || `Escolha ${choice.count} opção(ões).`
        );
        for (const id of selected) alreadyChosen.add(id);
      }
    }
    renderNamedChoiceGroups(subclassLanguageChoiceList, subclass?.languageChoices, "subclassLanguages", "Idiomas adicionais");
    renderNamedChoiceGroups(subclassToolChoiceList, subclass?.toolChoices, "subclassTools", "Proficiência com ferramentas");

    const background = getSelectedBackground();
    const backgroundSkills = (background?.skillProficiencies || [])
      .map((id) => catalogs.skills.find((skill) => skill.id === id)?.name)
      .filter(Boolean);
    const racialFixed = [...automatic].filter((id) => !(background?.skillProficiencies || []).includes(id))
      .map((id) => catalogs.skills.find((skill) => skill.id === id)?.name).filter(Boolean);
    const total = getCharacterSkillProficiencies().size;
    const lines = [
      background ? `Antecedente: ${backgroundSkills.join(", ")}` : "Antecedente: ainda não escolhido",
      characterClass ? `Classe: ${skillSelections.classSkills.length}/${characterClass.skillChoices.count} escolhidas` : "Classe: ainda não escolhida",
      raceChoice?.count ? `Raça: ${skillSelections.raceSkills.length}/${raceChoice.count} escolhidas` : (racialFixed.length ? `Raça: ${racialFixed.join(", ")}` : "Raça: sem perícias adicionais automáticas"),
      ...subclassSkillChoices.map((choice) => `${choice.name}: ${(skillSelections.subclassSkills?.[choice.id] || []).length}/${choice.count}`),
      ...(subclass?.languageChoices || []).filter((choice) => (choice.level || 1) <= level).map((choice) => `${choice.name}: ${(skillSelections.subclassLanguages?.[choice.id] || []).length}/${choice.count} idiomas`),
      ...(subclass?.toolChoices || []).filter((choice) => (choice.level || 1) <= level).map((choice) => `${choice.name}: ${(skillSelections.subclassTools?.[choice.id] || []).length}/${choice.count} ferramenta(s)`),
      `Total de perícias distintas: ${total}`
    ];
    skillChoiceSummary.textContent = lines.join(" · ");
    renderExpertiseChoices(characterClass, level);
    renderSkillBonuses();
  }

  function renderRacialFeatures() {
    const features = getSelectedRaceFeatures();
    racialFeatureList.replaceChildren();
    racialFeaturePanel.hidden = features.length === 0;
    const level = Number(levelInput.value);
    const resourceCharacter = { level, abilityScores: getFinalAbilityScores() };
    for (const feature of features) {
      const card = document.createElement("article");
      card.className = "racial-feature-card";
      const title = document.createElement("h4");
      title.textContent = feature.name;
      const description = document.createElement("p");
      description.textContent = feature.description || "Característica racial cadastrada.";
      card.append(title, description);
      const racialResources = [...(feature.resources || []), ...(feature.resource ? [feature.resource] : [])];
      for (const resource of racialResources) {
        const resourceDetails = document.createElement("small");
        resourceDetails.textContent = [
          resource.name || "Recurso racial",
          getResourceMaximum(resource, level, resourceCharacter),
          getResourceRecovery(resource, level),
          resource.activation || "",
          resource.saveDC ? "CD: " + resource.saveDC : "",
          resource.duration || "",
          Array.isArray(resource.diceByLevel)
            ? "Dano: " + resource.diceByLevel.map(item => item.to ? item.dice + " (níveis " + item.from + "–" + item.to + ")" : item.dice + " (nível " + item.from + "+)").join("; ")
            : ""
        ].filter(Boolean).join(" · ");
        card.append(resourceDetails);
        if (resource.notes) {
          const note = document.createElement("small");
          note.textContent = resource.notes;
          card.append(note);
        }
      }
      const skillEffects = feature.effects?.skillProficiencies || [];
      if (skillEffects.length) {
        const skillNames = skillEffects.map((id) => catalogs.skills.find((skill) => skill.id === id)?.name || id);
        const note = document.createElement("small");
        note.textContent = `Proficiência automática: ${skillNames.join(", ")}.`;
        card.append(note);
      }
      for (const choice of feature.choices || []) {
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.textContent = choice.label || "Escolha uma opção";
        const select = document.createElement("select");
        const availableFromLevel = choice.availableFromLevel || 1;
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = level >= availableFromLevel ? "Escolha uma opção" : `Disponível no nível ${availableFromLevel}`;
        select.append(placeholder);
        for (const optionEntry of choice.options || []) {
          const option = document.createElement("option");
          option.value = optionEntry.id;
          option.textContent = optionEntry.name;
          select.append(option);
        }
        select.value = raceFeatureChoices[choice.id] || "";
        select.disabled = level < availableFromLevel;
        select.required = level >= availableFromLevel;
        select.addEventListener("change", () => {
          raceFeatureChoices[choice.id] = select.value;
          renderRacialFeatures();
        });
        field.append(label, select);
        const chosen = (choice.options || []).find((item) => item.id === select.value);
        if (chosen?.description) {
          const detail = document.createElement("small");
          detail.textContent = chosen.description;
          field.append(detail);
        }
        card.append(field);
      }
      if (feature.id === "eladrin-fey-step") {
        const abilityId = raceFeatureChoices.eladrinFeyStepAbility;
        const scores = getFinalAbilityScores();
        const abilityScore = Number(scores[abilityId]);
        const note = document.createElement("small");
        if (abilityId && isValidAbilityScore(abilityScore) && Number.isInteger(level) && level >= 1 && level <= 20) {
          const dc = 8 + getProficiencyBonus(level) + getAbilityModifier(abilityScore);
          note.textContent = `CD das estações: ${dc} (8 + bônus de proficiência + modificador de ${abilityId === "intelligence" ? "Inteligência" : abilityId === "wisdom" ? "Sabedoria" : "Carisma"}).`;
        } else {
          note.textContent = "Escolha Inteligência, Sabedoria ou Carisma para calcular a CD das estações a partir do 3º nível.";
        }
        card.append(note);
      }
      racialFeatureList.append(card);
    }
  }

  function renderClassFeatureChoices(characterClass, level) {
    classFeatureChoiceList.replaceChildren();
    const classChoices = getAvailableClassChoices(characterClass, level).filter((choice) => choice.type === "feature-choice");
    for (const choice of classChoices) {
      const unlockedLevel = choice.unlockedAtLevel;
      const saved = advancementChoices[unlockedLevel] || {};
      const card = document.createElement("article");
      card.className = "feature-choice-card";
      const title = document.createElement("h4");
      title.textContent = "Nível " + unlockedLevel + " · " + choice.name;
      const field = document.createElement("div");
      field.className = "field";
      const label = document.createElement("label");
      label.textContent = "Escolha sua opção";
      const select = document.createElement("select");
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Selecione uma opção";
      select.append(placeholder);
      for (const item of choice.options || []) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        select.append(option);
      }
      select.value = saved.featureChoices?.[choice.id] || "";
      select.required = choice.required !== false;
      const description = document.createElement("p");
      description.className = "field-hint";
      const updateDescription = () => {
        const selected = (choice.options || []).find((item) => item.id === select.value);
        description.textContent = selected?.description || "Escolha a opção que seu personagem recebeu nesta característica.";
      };
      select.addEventListener("change", () => {
        const current = advancementChoices[unlockedLevel] || {};
        advancementChoices[unlockedLevel] = { ...current, featureChoices: { ...(current.featureChoices || {}), [choice.id]: select.value } };
        updateDescription();
        if (characterClass?.id === "warlock" && choice.id === "warlock-pact-boon") {
          renderClassFeatureChoices(characterClass, Number(levelInput.value) || level);
        }
      });
      field.append(label, select);
      card.append(title, field, description);
      updateDescription();
      classFeatureChoiceList.append(card);
    }
    const selectedSubclass = catalogs.subclasses.find((entry) => entry.id === subclassSelect.value && entry.classId === characterClass?.id);
    const subclassFeatures = getUnlockedSubclassFeatures(selectedSubclass, level, catalogs.features);
    for (const feature of subclassFeatures) {
      for (const choice of feature.choices || []) {
        const unlockLevel = choice.availableFromLevel || choice.level || feature.level || 1;
        if (unlockLevel > level) continue;
        const key = feature.id + ":" + choice.id;
        const card = document.createElement("article");
        card.className = "feature-choice-card";
        const title = document.createElement("h4");
        title.textContent = "Nível " + feature.level + " · " + feature.name;
        const detail = document.createElement("p");
        detail.className = "field-hint";
        detail.textContent = feature.description || "";
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.textContent = choice.label || choice.name || "Escolha uma opção";
        const select = document.createElement("select");
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Selecione uma opção";
        select.append(placeholder);
        const isArcaneShotChoice = selectedSubclass?.id === "arcane-archer" && choice.id === "arcane-shot-choice";
        const alreadyChosenArcaneShots = new Set(isArcaneShotChoice
          ? Object.entries(subclassFeatureChoices)
              .filter(([savedKey, savedValue]) => savedKey.includes(":arcane-shot-") && savedKey !== key && savedValue)
              .map(([, savedValue]) => savedValue)
          : []);
        for (const item of choice.options || []) {
          if (isArcaneShotChoice && alreadyChosenArcaneShots.has(item.id) && item.id !== subclassFeatureChoices[key]) continue;
          const option = document.createElement("option");
          option.value = item.id;
          option.textContent = item.name;
          select.append(option);
        }
        select.value = subclassFeatureChoices[key] || "";
        select.required = choice.required !== false;
        const selectedDetail = document.createElement("p");
        selectedDetail.className = "field-hint";
        const updateSelectedDetail = () => {
          const selected = (choice.options || []).find((item) => item.id === select.value);
          selectedDetail.textContent = selected?.description || "Selecione a opção recebida nesta característica.";
        };
        select.addEventListener("change", () => {
          subclassFeatureChoices[key] = select.value;
          updateSelectedDetail();
          if (selectedSubclass?.id === "arcane-archer" && choice.id.startsWith("arcane-shot-")) {
            renderClassFeatureChoices(characterClass, Number(levelInput.value) || level);
          }
          renderEditorSpellSelection();
        });
        field.append(label, select);
        card.append(title, detail, field, selectedDetail);
        updateSelectedDetail();
        classFeatureChoiceList.append(card);
      }
    }

    if (characterClass?.id === "warlock") {
      const milestones = getWarlockInvocationMilestones(characterClass, level);
      const invocationCatalog = catalogs.features.filter((entry) => entry.featureType === "warlock-invocation");
      const pactBoon = Number(level) >= 3
        ? (advancementChoices[3]?.featureChoices?.["warlock-pact-boon"] || "")
        : "";
      const subclassIds = subclassSelect.value ? [subclassSelect.value] : [];
      const invocationOptionRefreshers = [];
      const refreshAllInvocationOptions = () => {
        for (const refreshOptions of invocationOptionRefreshers) refreshOptions();
      };
      refreshWarlockInvocationOptions = refreshAllInvocationOptions;
      for (const milestone of milestones) {
        const unlockedLevel = milestone.unlockedAtLevel;
        const card = document.createElement("article");
        card.className = "feature-choice-card warlock-invocation-card";
        const saved = advancementChoices[unlockedLevel] || {};
        const savedIds = Array.isArray(saved.invocationIds) ? [...saved.invocationIds] : [];
        const title = document.createElement("h4");
        title.textContent = "Nível " + unlockedLevel + " · Invocações Místicas";
        const note = document.createElement("p");
        note.className = "field-hint";
        note.textContent = "Escolha " + milestone.count + " invocação(ões) nova(s). Invocações de níveis futuros permanecem visíveis, mas bloqueadas até cumprir os pré-requisitos de nível, magia e Dádiva do Pacto.";
        card.append(title, note);
        const selects = [];
        const details = [];
        const updateDetail = (index) => {
          const selected = invocationCatalog.find((entry) => entry.id === selects[index]?.value);
          details[index].textContent = selected
            ? selected.description + (selected.source ? " · " + selected.source : "") +
              (selected.activationType === "active" ? " · Ativa" : " · Passiva") +
              (selected.actionType ? " · " + selected.actionType : "")
            : "Selecione uma invocação disponível para ver o que ela faz e como funciona.";
        };
        const refreshOptions = () => {
          // Releia o rascunho a cada atualização: as seleções podem mudar depois
          // que a lista de invocações foi montada.
          const selectedSpellIds = [
            ...(spellSelectionDraft.cantripIds || []),
            ...(spellSelectionDraft.knownSpellIds || []),
            ...(spellSelectionDraft.preparedSpellIds || []),
            ...(spellSelectionDraft.spellbookSpellIds || [])
          ];
          const currentPicks = selects.map((select) => select.value).filter(Boolean);
          const priorIds = getWarlockInvocationIdsBeforeLevel(advancementChoices, unlockedLevel);
          selects.forEach((select, index) => {
            const current = select.value;
            const otherPicks = currentPicks.filter((id, position) => position !== index);
            const known = [...priorIds, ...otherPicks];
            const sortedInvocations = [...invocationCatalog]
              .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
            select.replaceChildren();
            const placeholder = document.createElement("option");
            placeholder.value = "";
            placeholder.textContent = "Selecione uma invocação";
            select.append(placeholder);
            const groupedOptions = new Map();
            for (const invocation of sortedInvocations) {
              // Mantém visíveis as invocações futuras do pacto escolhido; a função de elegibilidade as marca como bloqueadas até o nível exigido.
              const requiredPact = invocation.prerequisites?.pactBoon || invocation.requiresPact || "";
              const selectedPact = unlockedLevel >= 3 ? pactBoon : "";
              if (requiredPact && requiredPact !== selectedPact) continue;
              if (known.includes(invocation.id) && invocation.id !== current) continue;
              const reasons = getWarlockInvocationEligibilityReasons(invocation, {
                warlockLevel: unlockedLevel,
                pactBoon: selectedPact,
                selectedSpellIds,
                subclassIds,
                knownInvocationIds: known,
                invocationCatalog,
                spellCatalog: catalogs.spells,
                featureCatalog: catalogs.features,
                availableFeatureIds: catalogs.features
                  .filter((feature) => feature.subclassId && subclassIds.includes(feature.subclassId) &&
                    Number(feature.level || 1) <= unlockedLevel)
                  .map((feature) => feature.id)
              }, invocationCatalog);
              const groupLabel = invocation.invocationGroupLabel || "Outras invocações";
              if (!groupedOptions.has(groupLabel)) groupedOptions.set(groupLabel, []);
              groupedOptions.get(groupLabel).push({ invocation, reasons });
            }
            const groupOrder = [
              "Pacto da Lâmina", "Pacto da Corrente", "Pacto do Tomo", "Pacto do Talismã",
              "Rajada Mística", "Maldições (Bruxaria)", "Visão e percepção",
              "Defesa e resistência", "Combate", "Furtividade e disfarce", "Movimento e deslocamento",
              "Utilidade e exploração", "Outras invocações"
            ];
            for (const [groupLabel, items] of [...groupedOptions].sort((a, b) => {
              const first = groupOrder.indexOf(a[0]);
              const second = groupOrder.indexOf(b[0]);
              return (first < 0 ? groupOrder.length : first) - (second < 0 ? groupOrder.length : second) ||
                a[0].localeCompare(b[0], "pt-BR");
            })) {
              const group = document.createElement("optgroup");
              group.label = groupLabel;
              for (const { invocation, reasons } of items) {
                const option = document.createElement("option");
                option.value = invocation.id;
                option.disabled = reasons.length > 0;
                option.textContent = invocation.name +
                  (reasons.length ? " · 🔒 " + reasons.join(" ") : "");
                if (reasons.length) option.title = reasons.join(" ");
                group.append(option);
              }
              select.append(group);
            }
            select.value = current && [...select.options].some((option) => option.value === current) ? current : "";
          });
          selects.forEach((_, index) => updateDetail(index));
          const picked = selects.filter((select) => select.value).length;
          note.textContent = "Escolha " + milestone.count + " invocação(ões) nova(s) · " + picked + "/" + milestone.count +
            " selecionada(s). Invocações já escolhidas em níveis anteriores deixam de aparecer nas próximas listas.";
        };
        invocationOptionRefreshers.push(refreshOptions);
        for (let index = 0; index < Number(milestone.count || 0); index++) {
          const field = document.createElement("div");
          field.className = "field warlock-invocation-slot";
          const label = document.createElement("label");
          label.textContent = "Invocação " + (index + 1);
          const select = document.createElement("select");
          select.required = true;
          const detail = document.createElement("p");
          detail.className = "field-hint";
          selects.push(select);
          details.push(detail);
          select.addEventListener("change", () => {
            const picks = selects.map((value) => value.value).filter(Boolean);
            const unique = new Set(picks);
            if (unique.size !== picks.length) {
              select.value = "";
              note.textContent = "Cada invocação só pode ser escolhida uma vez. Selecione outra opção.";
              refreshAllInvocationOptions();
              return;
            }
            const current = advancementChoices[unlockedLevel] || {};
            advancementChoices[unlockedLevel] = {
              ...current,
              invocationIds: selects.map((value) => value.value).filter(Boolean)
            };
            refreshAllInvocationOptions();
          });
          field.append(label, select, detail);
          card.append(field);
        }
        classFeatureChoiceList.append(card);
        refreshOptions();
        if (savedIds.length && savedIds.every((id) => invocationCatalog.some((entry) => entry.id === id))) {
          selects.forEach((select, index) => {
            select.value = savedIds[index] || "";
          });
          refreshOptions();
        }
      }
    }
    if (characterClass?.id === "artificer") {
      const milestones = getArtificerInfusionMilestones(level);
      const infusionCatalog = catalogs.infusions || [];
      for (const milestone of milestones) {
        const saved = advancementChoices[milestone.level] || {};
        const savedIds = [...(saved.infusionIds || [])];
        const priorIds = Object.entries(advancementChoices)
          .filter(([levelKey]) => Number(levelKey) < milestone.level)
          .flatMap(([, value]) => value?.infusionIds || []);
        const card = document.createElement("article");
        card.className = "feature-choice-card artificer-infusion-card";
        const title = document.createElement("h4");
        title.textContent = "Nível " + milestone.level + " · Receitas de Infusão";
        const note = document.createElement("p");
        note.className = "field-hint";
        note.textContent = "Aprenda " + milestone.count + " infusão(ões) nova(s). As receitas aprendidas são diferentes dos objetos que você mantém infundidos ao mesmo tempo.";
        card.append(title, note);
        const selects = [];
        const details = [];
        const refresh = () => {
          const selectedHere = selects.map(select => select.value).filter(Boolean);
          selects.forEach((select,index) => {
            const current = select.value;
            const taken = [...priorIds,...selectedHere.filter((id,pos) => pos !== index)];
            const eligible = infusionCatalog.filter(infusion =>
              Number(infusion.minLevel || 2) <= milestone.level && !taken.includes(infusion.id)
            ).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
            select.replaceChildren();
            const placeholder=document.createElement("option");
            placeholder.value="";
            placeholder.textContent="Selecione uma infusão";
            select.append(placeholder);
            for(const infusion of eligible){
              const option=document.createElement("option");
              option.value=infusion.id;
              option.textContent=infusion.name+" · "+(infusion.source||"");
              select.append(option);
            }
            const selected=infusionCatalog.find(item=>item.id===current);
            if(selected && !eligible.some(item=>item.id===selected.id)){
              const option=document.createElement("option");
              option.value=selected.id;
              option.textContent=selected.name+" · já aprendida";
              option.disabled=true;
              select.append(option);
            }
            select.value=current && [...select.options].some(option=>option.value===current)?current:"";
            const data=infusionCatalog.find(item=>item.id===select.value);
            details[index].textContent=data
              ? data.description+" · Objeto compatível: "+(data.targetCategories||[]).join(", ")+" · "+data.source
              : "Escolha uma receita para consultar o efeito, o tipo de objeto e os requisitos.";
          });
          const chosen=selects.filter(select=>select.value).length;
          note.textContent="Aprenda "+milestone.count+" infusão(ões) nova(s) · "+chosen+"/"+milestone.count+
            " selecionada(s). Aprendidas não significa ativas: você poderá aplicar as receitas aos seus itens no inventário.";
        };
        for(let index=0;index<milestone.count;index++){
          const field=document.createElement("div");
          field.className="field artificer-infusion-slot";
          const label=document.createElement("label");
          label.textContent="Receita "+(index+1);
          const select=document.createElement("select");
          select.required=true;
          const detail=document.createElement("p");
          detail.className="field-hint";
          selects.push(select);details.push(detail);
          select.addEventListener("change",()=>{
            const ids=selects.map(item=>item.value).filter(Boolean);
            if(new Set(ids).size!==ids.length){select.value="";refresh();return;}
            const current=advancementChoices[milestone.level]||{};
            advancementChoices[milestone.level]={...current,infusionIds:ids};
            refresh();
          });
          field.append(label,select,detail);
          card.append(field);
        }
        classFeatureChoiceList.append(card);
        refresh();
        if(savedIds.length){
          selects.forEach((select,index)=>select.value=savedIds[index]||"");
          refresh();
        }
      }

      if(level>=11){
        const card=document.createElement("article");
        card.className="feature-choice-card artificer-spell-storage-card";
        const title=document.createElement("h4");
        title.textContent="Nível 11 · Configurar Item Armazenador de Magia";
        const note=document.createElement("p");
        note.className="field-hint";
        note.textContent="Escolha um objeto não mágico que você possa segurar e uma magia de Artífice de 1º ou 2º círculo com tempo de conjuração de 1 ação. O objeto guarda uma magia por vez e recebe "+getSpellStoringItemUses(getAbilityModifier(Number(getFinalAbilityScores().intelligence||10)))+" usos.";
        const saved=advancementChoices[11]?.spellStoring || findCharacter(editingCharacterId)?.spellStoringItem || {};
        const itemField=document.createElement("div");
        itemField.className="field";
        const itemLabel=document.createElement("label");
        itemLabel.textContent="Objeto que armazenará a magia";
        const itemSelect=document.createElement("select");
        const itemPlaceholder=document.createElement("option");
        itemPlaceholder.value="";itemPlaceholder.textContent="Selecione um objeto não mágico do inventário";
        itemSelect.append(itemPlaceholder);
        const eligibleItems=equipmentDraft.filter(entry=>{
          const item=getEquipmentItem(entry.itemId)||entry;
          return !item.magic && item.category!=="magic-item" &&
            (item.category==="weapon" || item.category==="tool" || item.focusType || item.artificerFocus);
        });
        for(const entry of eligibleItems){
          const option=document.createElement("option");
          option.value=entry.instanceId;
          option.textContent=entry.name;
          itemSelect.append(option);
        }
        itemSelect.value=saved.itemInstanceId||"";
        itemField.append(itemLabel,itemSelect);
        const spellField=document.createElement("div");
        spellField.className="field";
        const spellLabel=document.createElement("label");
        spellLabel.textContent="Magia armazenada";
        const spellSelect=document.createElement("select");
        const spellPlaceholder=document.createElement("option");
        spellPlaceholder.value="";spellPlaceholder.textContent="Selecione magia de 1º ou 2º círculo (1 ação)";
        spellSelect.append(spellPlaceholder);
        const eligibleStoredSpells=(catalogs.spells||[]).filter(spell=>
          spell.classes?.includes("artificer") && [1,2].includes(Number(spell.level)) && spell.castingTime==="1 ação"
        ).sort((a,b)=>a.level-b.level||a.name.localeCompare(b.name,"pt-BR"));
        for(const spell of eligibleStoredSpells){
          const option=document.createElement("option");
          option.value=spell.id;option.textContent=spell.name+" · "+spell.level+"º círculo";
          spellSelect.append(option);
        }
        spellSelect.value=saved.spellId||"";
        const storedDescription=document.createElement("p");
        storedDescription.className="field-hint";
        const refreshStoredDescription=()=>{
          const spell=eligibleStoredSpells.find(entry=>entry.id===spellSelect.value);
          storedDescription.textContent=spell
            ? getSpellQuickSummary(spell)+" · "+spell.duration+(spell.concentration?" · exige concentração":"")
            : "O objeto contém apenas uma magia. Uma nova escolha substitui a magia anterior.";
        };
        const storeChoice=()=>{
          const current=advancementChoices[11]||{};
          advancementChoices[11]={...current,spellStoring:{
            itemInstanceId:itemSelect.value,
            spellId:spellSelect.value
          }};
          refreshStoredDescription();
        };
        itemSelect.addEventListener("change",storeChoice);
        spellSelect.addEventListener("change",storeChoice);
        refreshStoredDescription();
        spellField.append(spellLabel,spellSelect,storedDescription);
        const clearStored=document.createElement("button");
        clearStored.type="button";
        clearStored.className="delete-button";
        clearStored.textContent="Remover configuração do item armazenador";
        clearStored.hidden=!(saved.itemInstanceId||saved.spellId);
        clearStored.addEventListener("click",()=>{
          itemSelect.value="";
          spellSelect.value="";
          storeChoice();
          const current=advancementChoices[11]||{};
          advancementChoices[11]={...current,spellStoring:{}};
          clearStored.hidden=true;
          renderClassFeatureChoices(characterClass,Number(levelInput.value)||level);
        });
        card.append(title,note,itemField,spellField,clearStored);
        classFeatureChoiceList.append(card);
      }
    }

    if (characterClass?.id === "sorcerer") {
      const milestones = getMetamagicMilestones(characterClass, level);
      for (const milestone of milestones) {
        const unlockedLevel = milestone.unlockedAtLevel;
        const saved = advancementChoices[unlockedLevel] || {};
        const savedIds = Array.isArray(saved.metamagicIds) ? [...saved.metamagicIds] : [];
        const priorIds = getKnownMetamagicIds(advancementChoices, unlockedLevel);
        const card = document.createElement("article");
        card.className = "feature-choice-card metamagic-choice-card";
        const title = document.createElement("h4");
        title.textContent = "Nível " + unlockedLevel + " · Metamagia";
        const note = document.createElement("p");
        note.className = "field-hint";
        card.append(title, note);
        const selects = [];
        const details = [];
        const refresh = () => {
          const currentIds = selects.map(select => select.value).filter(Boolean);
          selects.forEach((select,index) => {
            const current = select.value;
            const taken = [...priorIds,...currentIds.filter((id,pos)=>pos!==index)];
            select.replaceChildren();
            const placeholder = document.createElement("option");
            placeholder.value = "";
            placeholder.textContent = "Selecione uma opção de Metamagia";
            select.append(placeholder);
            for (const optionData of milestone.options || []) {
              if (taken.includes(optionData.id)) continue;
              const option = document.createElement("option");
              option.value = optionData.id;
              option.textContent = optionData.name + " · " +
                (typeof optionData.cost === "number" ? optionData.cost + " PF" : optionData.cost) +
                (optionData.source?.startsWith("Tasha") ? " · Tasha" : "");
              select.append(option);
            }
            const selected = (milestone.options || []).find(option => option.id === current);
            if (selected && ![...select.options].some(option => option.value === current)) {
              const option = document.createElement("option");
              option.value = selected.id;
              option.textContent = selected.name + " · já selecionada";
              option.disabled = true;
              select.append(option);
            }
            select.value = current && [...select.options].some(option=>option.value===current) ? current : "";
            const data = (milestone.options || []).find(option=>option.id===select.value);
            details[index].textContent = data
              ? data.description + " · Custo: " + (typeof data.cost==="number" ? data.cost+" Pontos de Feitiçaria" : data.cost) +
                (data.canCombine ? " · Pode ser combinada com outra Metamagia." : "") +
                " · Fonte: " + data.source
              : "Escolha uma opção para consultar seu efeito e custo.";
          });
          const chosen = selects.filter(select=>select.value).length;
          note.textContent = "Escolha " + milestone.count + " opção(ões) nova(s) · " + chosen + "/" + milestone.count +
            " escolhida(s). Não é possível escolher a mesma Metamagia duas vezes.";
        };
        for(let index=0;index<milestone.count;index++){
          const field=document.createElement("div");
          field.className="field metamagic-choice-slot";
          const label=document.createElement("label");
          label.textContent="Metamagia "+(index+1);
          const select=document.createElement("select");
          select.required=true;
          const detail=document.createElement("p");
          detail.className="field-hint";
          selects.push(select);details.push(detail);
          select.addEventListener("change",()=>{
            const ids=selects.map(item=>item.value).filter(Boolean);
            if(new Set(ids).size!==ids.length){
              select.value="";
              refresh();
              return;
            }
            const current=advancementChoices[unlockedLevel]||{};
            advancementChoices[unlockedLevel]={...current,metamagicIds:ids};
            refresh();
          });
          field.append(label,select,detail);
          card.append(field);
        }
        classFeatureChoiceList.append(card);
        refresh();
        if(savedIds.length){
          selects.forEach((select,index)=>select.value=savedIds[index]||"");
          refresh();
        }
      }
    }
  }
  function renderASIChoices(characterClass, level) {
    asiChoiceList.replaceChildren();
    const choices = getAvailableClassChoices(characterClass, level)
      .filter((choice) => choice.type === "ability-score-improvement");
    for (const choice of choices) {
      const unlockedLevel = choice.unlockedAtLevel;
      const saved = advancementChoices[unlockedLevel] || { type: "", abilities: ["", ""], featName: "" };
      const card = document.createElement("div");
      card.className = "asi-choice-card";
      const title = document.createElement("h4");
      title.textContent = `Nível ${unlockedLevel} · Aumento de atributo ou talento`;
      const selectLabel = document.createElement("label");
      selectLabel.textContent = "Como deseja usar este benefício?";
      const typeSelect = document.createElement("select");
      typeSelect.innerHTML = '<option value="">Escolha uma opção</option><option value="asi">Aumentar atributos</option><option value="feat">Escolher um talento</option>';
      typeSelect.value = saved.type || "";
      typeSelect.addEventListener("change", () => {
        advancementChoices[unlockedLevel] = { ...(advancementChoices[unlockedLevel] || saved), type: typeSelect.value };
        renderClassProgression(true);
        updateDerivedStats();
      });
      const typeField = document.createElement("div");
      typeField.className = "field";
      typeField.append(selectLabel, typeSelect);
      card.append(title, typeField);

      if (saved.type === "asi") {
        const explanation = document.createElement("p");
        explanation.className = "field-hint";
        explanation.textContent = "Escolha dois aumentos: repetir o mesmo atributo concede +2; escolher dois diferentes concede +1 em cada.";
        const row = document.createElement("div");
        row.className = "asi-ability-row";
        for (let index = 0; index < 2; index += 1) {
          const field = document.createElement("div");
          field.className = "field";
          const label = document.createElement("label");
          label.textContent = `Atributo ${index + 1}`;
          const select = document.createElement("select");
          const placeholder = document.createElement("option");
          placeholder.value = "";
          placeholder.textContent = "Selecione";
          select.append(placeholder);
          for (const ability of ABILITIES) {
            const option = document.createElement("option");
            option.value = ability.id;
            option.textContent = ability.label;
            select.append(option);
          }
          select.value = saved.abilities?.[index] || "";
          select.addEventListener("change", () => {
            const current = advancementChoices[unlockedLevel] || saved;
            const next = { ...current, type: "asi", abilities: [...(current.abilities || ["", ""])] };
            next.abilities[index] = select.value;
            advancementChoices[unlockedLevel] = next;
            updateDerivedStats();
          });
          field.append(label, select);
          row.append(field);
        }
        card.append(explanation, row);
      } else if (saved.type === "feat") {
        const selectedFeat = catalogs.feats.find((feat) => feat.id === saved.featId) ||
          catalogs.feats.find((feat) => feat.name.toLocaleLowerCase("pt-BR") === String(saved.featName || "").toLocaleLowerCase("pt-BR"));
        const selectedFeatIds = Object.entries(advancementChoices)
          .filter(([levelKey, value]) => Number(levelKey) !== Number(unlockedLevel) && value?.type === "feat" && value.featId)
          .map(([, value]) => value.featId);
        const finalScores = getFinalAbilityScores();
        const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
        const subclass = catalogs.subclasses.find((entry) => entry.id === subclassSelect.value);
        const armorProficiencies = [
          ...(characterClass?.armorProficiencies || []),
          ...(subclass?.bonusProficiencies?.armor || []),
          ...(subclass?.bonusProficiencies?.shields ? ["Escudos"] : [])
        ];
        const weaponProficiencies = [
          ...(characterClass?.weaponProficiencies || []),
          ...(subclass?.bonusProficiencies?.weapons || [])
        ];
        const featContext = {
          abilityScores: finalScores,
          armorProficiencies,
          weaponProficiencies,
          canCastSpells: Boolean(characterClass?.spellcasting || spellSelectionDraft.cantripIds?.length || spellSelectionDraft.knownSpellIds?.length),
          knownFeatIds: selectedFeatIds
        };
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.textContent = "Escolha o talento";
        const select = document.createElement("select");
        select.required = true;
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Selecione um talento disponível";
        select.append(placeholder);
        const eligibleFeats = catalogs.feats
          .filter((feat) => !selectedFeatIds.includes(feat.id) || feat.repeatable)
          .filter((feat) => getFeatEligibilityReasons(feat, featContext).length === 0)
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
        for (const feat of eligibleFeats) {
          const option = document.createElement("option");
          option.value = feat.id;
          option.textContent = feat.name + " · " + (feat.category || "Geral");
          select.append(option);
        }
        select.value = selectedFeat?.id || "";
        const detail = document.createElement("div");
        detail.className = "feat-choice-detail";
        const updateFeatDetail = () => {
          const feat = catalogs.feats.find((entry) => entry.id === select.value);
          detail.replaceChildren();
          if (!feat) {
            const empty = document.createElement("p");
            empty.className = "field-hint";
            empty.textContent = "Toque em um talento para ver sua explicação, efeito e requisitos antes de confirmar.";
            detail.append(empty);
            return;
          }
          const summary = document.createElement("strong");
          summary.textContent = feat.effectSummary || feat.description;
          const description = document.createElement("p");
          description.textContent = feat.description;
          const metadata = document.createElement("p");
          metadata.className = "field-hint";
          metadata.textContent = [
            feat.activationType === "active" ? "Ativo" : feat.activationType === "passive" ? "Passivo" : "Escolha especial",
            feat.actionType || "",
            feat.prerequisiteText ? "Pré-requisito: " + feat.prerequisiteText : "",
            feat.source || ""
          ].filter(Boolean).join(" · ");
          detail.append(summary, description, metadata);
        };
        select.addEventListener("change", () => {
          const current = advancementChoices[unlockedLevel] || saved;
          advancementChoices[unlockedLevel] = {
            ...current,
            type: "feat",
            featId: select.value,
            featName: catalogs.feats.find((feat) => feat.id === select.value)?.name || "",
            featAbilityId: ""
          };
          renderClassProgression(true);
          updateDerivedStats();
        });
        field.append(label, select);
        card.append(field, detail);
        updateFeatDetail();

        if (selectedFeat?.abilityScoreIncrease?.options?.length) {
          const abilityField = document.createElement("div");
          abilityField.className = "field";
          const abilityLabel = document.createElement("label");
          abilityLabel.textContent = "Atributo aumentado pelo talento";
          const abilitySelect = document.createElement("select");
          abilitySelect.required = true;
          const abilityPlaceholder = document.createElement("option");
          abilityPlaceholder.value = "";
          abilityPlaceholder.textContent = "Escolha o atributo";
          abilitySelect.append(abilityPlaceholder);
          for (const abilityId of selectedFeat.abilityScoreIncrease.options) {
            const ability = ABILITIES.find((entry) => entry.id === abilityId);
            if (!ability) continue;
            const option = document.createElement("option");
            option.value = ability.id;
            option.textContent = ability.label + " · +" + Number(selectedFeat.abilityScoreIncrease.amount || 1);
            abilitySelect.append(option);
          }
          abilitySelect.value = saved.featAbilityId || "";
          abilitySelect.addEventListener("change", () => {
            advancementChoices[unlockedLevel] = {
              ...(advancementChoices[unlockedLevel] || saved),
              type: "feat",
              featId: selectedFeat.id,
              featName: selectedFeat.name,
              featAbilityId: abilitySelect.value
            };
            updateDerivedStats();
          });
          abilityField.append(abilityLabel, abilitySelect);
          card.append(abilityField);
        }
      }
      asiChoiceList.append(card);
    }
  }


  const RECOVERY_LABELS = {
    "short-rest": "Recupera em descanso curto",
    "long-rest": "Recupera em descanso longo",
    "short-or-long-rest": "Recupera em descanso curto ou longo",
    "short-rest-once-per-long-rest": "Uma vez por descanso longo; recarrega após descanso curto",
    "long-rest-or-spell-slot": "Descanso longo ou gasto de espaço de magia",
    "long-rest-or-repair": "Descanso longo ou reparo com magia",
    "long-rest-or-dm-trigger": "Descanso longo ou ativação pelo Mestre",
    "spell-slots": "Consome espaços de magia",
    "shared:ki": "Compartilha os pontos de Ki do Monge",
    "shared:bardic-inspiration": "Compartilha os usos de Inspiração de Bardo",
    "shared:channel-divinity": "Compartilha os usos de Canalizar Divindade",
    "rage-use": "Depende de um uso de Fúria",
    "none": "Sem gasto de recurso limitado"
  };

  function getResourceMaximum(resource, level, character = null) {
    if (Array.isArray(resource.maximumByLevel)) {
      const entry = resource.maximumByLevel.find(item => level >= item.from && (item.to === undefined || level <= item.to));
      if (entry) return `${entry.factor * level} PV no reservatório`;
    }
    if (resource.maximumByAbility) {
      const score = Number(character?.abilityScores?.[resource.maximumByAbility] ?? 10);
      const modifier = getAbilityModifier(score);
      const maximum = Math.max(resource.minimum || 0, (modifier + (resource.maximumModifierPlus || 0)) * (resource.maximumModifierTimes || 1));
      return `${maximum} uso(s)`;
    }
    if (resource.maximumByCharacterLevel) return `${level} ponto(s)`;
    const maximum = resource.maximum;
    if (maximum && typeof maximum === "object" && Array.isArray(maximum.byLevel)) {
      const entry = maximum.byLevel.find(item => level >= item.from && (item.to === undefined || level <= item.to));
      if (!entry) return "quantidade não definida para este nível";
      return typeof entry.value === "number" ? `${entry.value} usos` : String(entry.value);
    }
    if (typeof maximum === "number") return `${maximum} uso(s)`;
    const label = maximum ? String(maximum) : "quantidade variável";
    if (/bônus de proficiência/i.test(label)) return `${getProficiencyBonus(level)} uso(s) (bônus de proficiência)`;
    return label;
  }

  function getResourceRecovery(resource, level) {
    let recovery = resource.recovery;
    if (resource.recoveryChangesAt && level >= resource.recoveryChangesAt.level) {
      recovery = resource.recoveryChangesAt.recovery;
    }
    return RECOVERY_LABELS[recovery] || recovery || "recuperação não especificada";
  }

  function renderResourcePoolSummary(container, characterClass, subclass, level, character = null) {
    container.replaceChildren();
    const resources = [
      ...(characterClass?.resourcePools || []),
      ...(subclass?.resourcePools || [])
    ].filter(resource => (resource.availableAt || 1) <= level);
    if (!resources.length) {
      const note = document.createElement("p");
      note.className = "field-hint";
      note.textContent = "Nenhum recurso limitado específico cadastrado para esta classe/subclasse neste nível.";
      container.append(note);
      return;
    }
    const resourceCharacter = character || { level, abilityScores: getFinalAbilityScores() };
    for (const resource of resources) {
      const card = document.createElement("article");
      card.className = "resource-rule-card";
      const title = document.createElement("strong");
      title.textContent = resource.name;
      const details = document.createElement("p");
      const parts = [getResourceMaximum(resource, level, resourceCharacter), getResourceRecovery(resource, level)];
      if (resource.activation) parts.push(resource.activation);
      if (resource.duration) parts.push(resource.duration);
      details.textContent = parts.join(" · ");
      card.append(title, details);
      const die = resource.die && Array.isArray(resource.die.byLevel)
        ? resource.die.byLevel.find(item => level >= item.from && (item.to === undefined || level <= item.to))
        : null;
      const extraRule = [resource.cost, resource.effect, resource.saveDC ? `CD: ${resource.saveDC}` : "", die ? `Dado: ${die.value}` : "", resource.notes].filter(Boolean).join(" ");
      if (extraRule) {
        const note = document.createElement("p");
        note.className = "resource-rule-note";
        note.textContent = extraRule;
        card.append(note);
      }
      container.append(card);
    }
  }

  function getSelectedCharacterClass(character) {
    return catalogs.classes.find((entry) => entry.id === character?.classId) || null;
  }

  function getSelectedCharacterSubclass(character) {
    return catalogs.subclasses.find((entry) => entry.id === character?.subclassId && entry.classId === character?.classId) || null;
  }

  function getCharacterResourceDefinitions(character) {
    const characterClass = getSelectedCharacterClass(character);
    const subclass = getSelectedCharacterSubclass(character);
    const definitions = [];
    const seen = new Set();
    const add = (key, resource, owner, kind) => {
      if (!resource?.id || seen.has(key)) return;
      seen.add(key);
      definitions.push({ key, resource, owner, kind, name: resource.name });
    };
    for (const resource of characterClass?.resourcePools || []) {
      add("class:" + characterClass.id + ":" + resource.id, resource, characterClass.name, "class");
    }
    for (const resource of subclass?.resourcePools || []) {
      add("subclass:" + subclass.id + ":" + resource.id, resource, subclass.name, "subclass");
    }
    const selectedInvocationIds = characterClass?.id === "warlock" ? [...new Set([
      ...(character.invocationIds || []),
      ...getKnownWarlockInvocationIds(character.advancementChoices || {})
    ])].filter((id) => {
        const invocation = catalogs.features.find((entry) => entry.id === id && entry.featureType === "warlock-invocation");
        return invocation && Number(invocation.minWarlockLevel || invocation.level || 2) <= Number(character.level || 1);
      }) : [];
    const classFeatureIds = new Set([
      ...getUnlockedFeatures(characterClass, Number(character.level), catalogs.features).map((entry) => entry.id),
      ...selectedInvocationIds
    ]);
    const subclassFeatureIds = new Set(getUnlockedSubclassFeatures(subclass, Number(character.level), catalogs.features).map((entry) => entry.id));
    const race = catalogs.races.find((entry) => entry.id === character.raceId);
    const subrace = catalogs.subraces.find((entry) => entry.id === character.subraceId);
    const racialFeatureIds = new Set(getRacialFeatureIds(race, subrace));
    for (const feature of catalogs.features) {
      const isClass = classFeatureIds.has(feature.id);
      const isSubclass = subclassFeatureIds.has(feature.id);
      const isRacial = racialFeatureIds.has(feature.id);
      if (!isClass && !isSubclass && !isRacial) continue;
      const kind = isRacial ? "racial" : isSubclass ? "subclass" : "class";
      const owner = kind === "racial" ? (feature.subraceId ? subrace?.name : race?.name) : kind === "subclass" ? subclass?.name : characterClass?.name;
      const items = [...(feature.resources || []), ...(feature.resource ? [feature.resource] : [])];
      for (const resource of items) {
        const ownerKey = kind === "racial" ? "race:" + feature.id : kind + ":" + feature.id;
        add(ownerKey + ":" + resource.id, { ...resource, featureDescription: feature.description || "" }, owner || feature.name, kind);
      }
    }
    return definitions;
  }

  function getResourceStateForCharacter(character, definitions = getCharacterResourceDefinitions(character)) {
    return buildResourceState(character, definitions, character.resourceState || {});
  }

  function resourceRecoveryText(resource, level = 1) {
    let recovery = resource?.recovery || "";
    if (resource?.recoveryChangesAt && level >= resource.recoveryChangesAt.level) recovery = resource.recoveryChangesAt.recovery;
    const shared = recovery.startsWith("shared:") ? recovery.slice("shared:".length) : "";
    const labels = {
      "short-rest": "Descanso curto",
      "long-rest": "Descanso longo",
      "short-or-long-rest": "Descanso curto ou longo",
      "short-rest-once-per-long-rest": "Descanso curto (uma vez por descanso longo)",
      "long-rest-or-spell-slot": "Descanso longo ou gasto de espaço",
      "long-rest-or-repair": "Descanso longo ou reparo",
      "long-rest-or-dm-trigger": "Descanso longo ou ativação pelo Mestre",
      "spell-slots": "Consome espaços de magia",
      "rage-use": "Depende de um uso de Fúria",
      "none": "À vontade"
    };
    if (shared) return "Compartilha o recurso " + shared;
    return labels[recovery] || recovery || "Recuperação não cadastrada";
  }

  function appendSpellSlotRecoveryControls(card, resource, character) {
    if (!["arcane-recovery", "natural-recovery"].includes(resource.id)) return;
    const level = Number(character.level || 1);
    const budget = Math.ceil(level / 2);
    const used = (character.recoveryActionsUsed || []).includes(resource.id);
    const slots = character.spellSlots || { max: {}, spent: {} };
    const eligible = Object.entries(slots.spent || {})
      .map(([slotLevel, spent]) => ({ slotLevel: Number(slotLevel), spent: Number(spent || 0) }))
      .filter((entry) => entry.slotLevel >= 1 && entry.slotLevel <= 5 && entry.spent > 0)
      .sort((a, b) => a.slotLevel - b.slotLevel);
    const controls = document.createElement("div");
    controls.className = "slot-recovery-controls";
    const note = document.createElement("p");
    note.className = "resource-rule-note";
    note.textContent = (resource.id === "arcane-recovery" ? "Recuperação Arcana" : "Recuperação Natural") +
      ": escolha espaços gastos cuja soma de círculos não ultrapasse " + budget + ". Não recupera espaços de 6º círculo ou superiores. Use após um descanso curto; uma vez por descanso longo.";
    controls.append(note);
    const inputs = [];
    for (const entry of eligible) {
      const label = document.createElement("label");
      label.className = "slot-recovery-choice";
      const text = document.createElement("span");
      text.textContent = entry.slotLevel + "º círculo · " + entry.spent + " gasto(s)";
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = String(entry.spent);
      input.value = "0";
      input.dataset.level = String(entry.slotLevel);
      input.setAttribute("aria-label", "Recuperar espaços de " + entry.slotLevel + "º círculo");
      label.append(text, input);
      controls.append(label);
      inputs.push(input);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "delete-button";
    button.textContent = used ? "Já usado neste descanso longo" : "Recuperar espaços escolhidos";
    button.disabled = used || !character.lastShortRestAt || eligible.length === 0;
    button.addEventListener("click", () => {
      try {
        const chosen = inputs.map((input) => ({
          level: Number(input.dataset.level),
          count: Number(input.value)
        }));
        if (chosen.some((entry) => !Number.isInteger(entry.count) || entry.count < 0)) {
          throw new Error("Informe quantidades inteiras não negativas.");
        }
        const cost = chosen.reduce((sum, entry) => sum + entry.level * entry.count, 0);
        if (cost <= 0) throw new Error("Escolha pelo menos um espaço para recuperar.");
        if (cost > budget) throw new Error("A soma dos círculos ultrapassa o limite de " + budget + ".");
        updateActiveCharacter(
          (active) => restoreSpellSlots(active, chosen, budget, resource.id, 5),
          "Espaços de magia recuperados: " + chosen.filter((x) => x.count > 0).map((x) => x.count + " de " + x.level + "º").join(", ") + "."
        );
      } catch (error) {
        game.restResult.textContent = error.message || "Não foi possível recuperar os espaços.";
        game.restResult.className = "result-line error";
      }
    });
    controls.append(button);
    card.append(controls);
  }

  function renderResourceTracker(character) {
    game.resourceList.replaceChildren();
    game.magicFeatureList.replaceChildren();
    const definitions = getCharacterResourceDefinitions(character);
    const state = getResourceStateForCharacter(character, definitions);
    const level = Number(character.level);
    const pools = definitions.filter(({ resource }) => (resource.availableAt || 1) <= level && !resource.spellId);
    if (!pools.length) {
      const note = document.createElement("p");
      note.className = "field-hint";
      note.textContent = "Nenhum recurso limitado cadastrado para esta classe, subclasse ou raça.";
      game.resourceList.append(note);
      const magicNote = document.createElement("p");
      magicNote.className = "empty-state";
      magicNote.textContent = "Nenhuma habilidade mágica ativa ou poder racial com usos cadastrados.";
      game.magicFeatureList.append(magicNote);
      return;
    }
    for (const definition of pools) {
      const { key, resource } = definition;
      const featureText = [definition.owner, resource.name, resource.effect, resource.notes, resource.featureDescription].filter(Boolean).join(" ");
      const isActiveMagic = Boolean(resource.activation) && (
        definition.kind === "racial" || resource.magic === true ||
        /magia|mágic|arcano|arcana|divino|divina|radiante|necrótico|feitiç|celestial|sagrado|channel divinity/i.test(featureText)
      );
      const targetList = isActiveMagic ? game.magicFeatureList : game.resourceList;
      const card = document.createElement("article");
      card.className = "resource-rule-card";
      const title = document.createElement("strong");
      title.textContent = resource.name || definition.name || resource.id;
      const details = document.createElement("p");
      const maximum = resolveResourceMaximum(resource, character);
      const sharedId = resource.recovery?.startsWith("shared:") ? resource.recovery.slice("shared:".length) :
        resource.recovery === "rage-use" ? "rage" : "";
      const sharedDefinition = sharedId
        ? definitions.find((entry) => entry.kind === "class" && entry.resource.id === sharedId)
        : null;
      const sharedState = sharedDefinition ? state[sharedDefinition.key] : null;
      const current = state[key];
      if (sharedState) {
        details.textContent = sharedState.remaining + " / " + sharedState.maximum + " do recurso compartilhado · " + resourceRecoveryText(resource, level);
      } else if (current) {
        details.textContent = current.remaining + " / " + current.maximum + " disponíveis · " + current.spent + " gastos · " + resourceRecoveryText(resource, level);
      } else if (maximum === null) {
        details.textContent = "À vontade · " + resourceRecoveryText(resource, level);
      } else if (maximum === undefined) {
        details.textContent = "Limite variável, ainda sem contador automático · " + resourceRecoveryText(resource, level);
      } else if (resource.recovery === "spell-slots") {
        details.textContent = (resource.maximum || "Recurso vinculado") + " · " + resourceRecoveryText(resource, level);
      } else {
        details.textContent = maximum + " uso(s) · " + resourceRecoveryText(resource, level);
      }
      card.append(title, details);
      const noteParts = [
        resource.featureDescription || "",
        resource.activation,
        resource.duration,
        resource.saveDC ? "CD: " + resource.saveDC : "",
        resource.cost,
        resource.effect,
        resource.notes
      ].filter(Boolean);
      if (noteParts.length) {
        const note = document.createElement("p");
        note.className = "resource-rule-note";
        note.textContent = noteParts.join(" · ");
        card.append(note);
      }
      if (resource.id === "hexblades-curse" && current) {
        const storedCurse = character.activeHexbladeCurse;
        const expiry = storedCurse?.expiresAt ? Date.parse(storedCurse.expiresAt) : NaN;
        const curseActive = Boolean(storedCurse?.targetName && (!Number.isFinite(expiry) || expiry > Date.now()));
        const cursePanel = document.createElement("div");
        cursePanel.className = "resource-spend-controls";
        if (curseActive) {
          const activeNote = document.createElement("p");
          activeNote.className = "resource-rule-note";
          activeNote.textContent = "Alvo amaldiçoado: " + storedCurse.targetName +
            " · termina às " + new Date(storedCurse.expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) +
            " · ataques e magias contra ele recebem +" + Number(character.proficiencyBonus || getProficiencyBonus(level)) +
            nootable(" de dano e acerto crítico com 19–20 no d20.");
          cursePanel.append(activeNote);
          const defeated = document.createElement("button");
          defeated.type = "button";
          defeated.className = "delete-button";
          defeated.textContent = "O alvo amaldiçoado foi derrotado · recuperar PV";
          defeated.addEventListener("click", () => {
            updateActiveCharacter((active) => {
              const curse = active.activeHexbladeCurse;
              const deadline = curse?.expiresAt ? Date.parse(curse.expiresAt) : NaN;
              if (!curse?.targetName || (Number.isFinite(deadline) && deadline <= Date.now())) {
                throw new Error("A Maldição da Lâmina Maldita já terminou.");
              }
              const healing = Math.max(1, Number(active.level || 1) +
                getAbilityModifier(Number(active.abilityScores?.charisma ?? 10)));
              return {
                ...applyHealingToCharacter(active, healing),
                activeHexbladeCurse: null
              };
            }, "O alvo foi derrotado. A Maldição da Lâmina Maldita terminou e você recuperou PV iguais ao seu nível de Bruxo + Carisma.");
          });
          const endCurse = document.createElement("button");
          endCurse.type = "button";
          endCurse.className = "delete-button";
          endCurse.textContent = "Encerrar maldição";
          endCurse.addEventListener("click", () => {
            updateActiveCharacter((active) => ({ ...active, activeHexbladeCurse: null }), "Maldição da Lâmina Maldita encerrada.");
          });
          cursePanel.append(defeated, endCurse);
        } else {
          const targetLabel = document.createElement("label");
          targetLabel.textContent = "Nome do alvo visível a até 9 m";
          const targetInput = document.createElement("input");
          targetInput.type = "text";
          targetInput.placeholder = "Ex.: Orc Chefe";
          targetInput.maxLength = 80;
          const activate = document.createElement("button");
          activate.type = "button";
          activate.className = "button button-secondary";
          activate.textContent = "Ativar Maldição da Lâmina Maldita";
          activate.disabled = current.remaining <= 0;
          activate.addEventListener("click", () => {
            const targetName = targetInput.value.trim();
            if (!targetName) {
              targetInput.focus();
              game.restResult.textContent = "Informe o nome do alvo visível a até 9 metros.";
              game.restResult.className = "result-line error";
              return;
            }
            updateActiveCharacter((active) => {
              const freshDefinitions = getCharacterResourceDefinitions(active);
              const freshDefinition = freshDefinitions.find((entry) => entry.resource.id === "hexblades-curse");
              if (!freshDefinition) throw new Error("Recurso Maldição da Lâmina Maldita não encontrado.");
              const freshState = getResourceStateForCharacter(active, freshDefinitions);
              if (!freshState[freshDefinition.key] || freshState[freshDefinition.key].remaining < 1) {
                throw new Error("A Maldição da Lâmina Maldita já foi usada. Recupere-a em descanso curto ou longo.");
              }
              const spent = spendResource({ ...active, resourceState: freshState }, freshDefinition.key, 1, freshDefinitions);
              const startedAt = new Date();
              return {
                ...spent,
                activeHexbladeCurse: {
                  targetName,
                  startedAt: startedAt.toISOString(),
                  expiresAt: new Date(startedAt.getTime() + 60 * 1000).toISOString()
                }
              };
            }, "Maldição da Lâmina Maldita ativada contra " + targetName + " por 1 minuto.");
          });
          targetLabel.append(targetInput);
          cursePanel.append(targetLabel, activate);
        }
        card.append(cursePanel);
      }
      appendSpellSlotRecoveryControls(card, resource, character);
      const spendKey = current ? key : sharedState ? sharedDefinition.key : null;
      const spendPool = current || sharedState;
      if (resource.id === "tides-of-chaos" && current) {
        const recovery = document.createElement("button");
        recovery.type = "button";
        recovery.className = "delete-button";
        recovery.textContent = current.remaining > 0
          ? "Marés do Caos disponível"
          : "Restaurar após Surto pedido pelo Mestre";
        recovery.disabled = current.remaining > 0;
        recovery.title = "Use somente quando o Mestre solicitar o Surto de Magia Selvagem que recupera Marés do Caos.";
        recovery.addEventListener("click", () => {
          updateActiveCharacter((active) => {
            const freshDefinitions = getCharacterResourceDefinitions(active);
            const definition = freshDefinitions.find((entry) => entry.resource.id === "tides-of-chaos");
            if (!definition) throw new Error("Recurso Marés do Caos não encontrado.");
            const freshState = getResourceStateForCharacter(active, freshDefinitions);
            const state = freshState[definition.key];
            if (!state || state.remaining > 0) throw new Error("Marés do Caos já está disponível.");
            return {
              ...active,
              resourceState: {
                ...freshState,
                [definition.key]: { ...state, spent: 0, remaining: state.maximum }
              }
            };
          }, "O Mestre solicitou um Surto de Magia Selvagem. Marés do Caos foi recuperada.");
        });
        card.append(recovery);
      }
      if (spendKey && spendPool && spendPool.maximum > 0 && !resource.spellId && resource.id !== "hexblades-curse") {
        const controls = document.createElement("div");
        controls.className = "resource-spend-controls";
        const amount = document.createElement("input");
        amount.type = "number";
        amount.min = "1";
        amount.max = resource.id === "healing-light"
          ? String(Math.min(spendPool.remaining, Math.max(1, getAbilityModifier(Number(character.abilityScores?.charisma ?? 10)))))
          : String(spendPool.remaining);
        amount.value = "1";
        amount.setAttribute("aria-label", "Quantidade a gastar de " + (spendPool.name || resource.name));
        const shortRestOnly = resource.recovery === "short-rest-once-per-long-rest";
        const alreadyUsedSinceLongRest = (character.recoveryActionsUsed || []).includes(resource.id);
        const blockedUntilShortRest = shortRestOnly && !character.lastShortRestAt;
        const actionUnavailable = shortRestOnly && alreadyUsedSinceLongRest;
        amount.disabled = spendPool.remaining <= 0 || blockedUntilShortRest || actionUnavailable;
        const spend = document.createElement("button");
        spend.type = "button";
        spend.className = "delete-button";
        spend.textContent = shortRestOnly
          ? (actionUnavailable ? "Já usado neste descanso longo" : "Usar após descanso curto")
          : sharedState ? "Gastar recurso compartilhado" : "Gastar";
        spend.disabled = spendPool.remaining <= 0 || blockedUntilShortRest || actionUnavailable;
        spend.addEventListener("click", () => {
          try {
            const count = Number(amount.value);
            let extraResult = "";
            updateActiveCharacter((active) => {
              const freshDefinitions = getCharacterResourceDefinitions(active);
              const prepared = { ...active, resourceState: getResourceStateForCharacter(active, freshDefinitions) };
              let updated = spendResource(prepared, spendKey, count, freshDefinitions);
              if (resource.id === "second-wind") {
                const healing = rollDice({ count: 1, sides: 10, modifier: Number(active.level || 1) });
                updated = applyHealingToCharacter(updated, healing.total);
                extraResult = "Segundo Fôlego: [d10 " + healing.rolls[0] + " + nível " + active.level + "] = " + healing.total + " PV de cura.";
              } else if (resource.id === "healing-light") {
                const charismaModifier = getAbilityModifier(Number(active.abilityScores?.charisma ?? 10));
                if (count > Math.max(1, charismaModifier)) {
                  throw new Error("Luz Curativa permite gastar no máximo " + Math.max(1, charismaModifier) + " dados d6 por uso.");
                }
                const healing = rollDice({ count, sides: 6, modifier: 0 });
                updated = applyHealingToCharacter(updated, healing.total);
                extraResult = "Luz Curativa: [" + healing.rolls.join(" + ") + "] = " + healing.total + " PV restaurados.";
              } else if (resource.id === "lay-on-hands") {
                updated = applyHealingToCharacter(updated, count);
                extraResult = "Imposição das Mãos: " + count + " PV restaurados.";
              } else if (resource.id === "aasimar-healing-hands") {
                const healing = rollDice({ count: getProficiencyBonus(active.level), sides: 4, modifier: 0 });
                updated = applyHealingToCharacter(updated, healing.total);
                extraResult = "Cura pelas Mãos: [" + healing.rolls.join(" + ") + "] = " + healing.total + " PV restaurados.";
              } else if (resource.id === "healing-hands-volo") {
                const healing = Math.max(1, Number(active.level || 1));
                updated = applyHealingToCharacter(updated, healing);
                extraResult = "Cura pelas Mãos: " + healing + " PV restaurados.";
              } else if (resource.id === "sorcerous-restoration") {
                if (!active.lastShortRestAt) throw new Error("Conclua um descanso curto antes de usar Restauração Mística.");
                if ((active.recoveryActionsUsed || []).includes(resource.id)) throw new Error("Restauração Mística já foi usada desde o último descanso longo.");
                const sorceryDefinition = freshDefinitions.find((entry) => entry.resource.id === "sorcery-points");
                const points = sorceryDefinition ? updated.resourceState[sorceryDefinition.key] : null;
                if (!points) throw new Error("Pontos de Feitiçaria não estão disponíveis.");
                const restored = Math.min(4, points.spent);
                if (restored <= 0) throw new Error("Você não tem pontos de feitiçaria gastos para recuperar.");
                updated = {
                  ...updated,
                  resourceState: {
                    ...updated.resourceState,
                    [sorceryDefinition.key]: { ...points, spent: points.spent - restored, remaining: points.maximum - (points.spent - restored) }
                  },
                  recoveryActionsUsed: [...(active.recoveryActionsUsed || []), resource.id]
                };
                extraResult = "Restauração Mística: recuperou " + restored + " pontos de feitiçaria (até 4).";
              }
              return updated;
            }, (spendPool.name || resource.name) + ": " + count + " gasto(s).");
            if (extraResult) {
              game.restResult.textContent = extraResult;
              game.restResult.className = "result-line";
            }
          } catch (error) {
            game.restResult.textContent = error.message || "Não foi possível gastar este recurso.";
            game.restResult.className = "result-line error";
          }
        });
        controls.append(amount, spend);
        card.append(controls);
      }
      targetList.append(card);
    }
    if (!game.magicFeatureList.children.length) {
      const magicNote = document.createElement("p");
      magicNote.className = "empty-state";
      magicNote.textContent = "Nenhuma habilidade mágica ativa ou poder racial com usos cadastrados.";
      game.magicFeatureList.append(magicNote);
    }
    if (!game.resourceList.children.length) {
      const resourceNote = document.createElement("p");
      resourceNote.className = "field-hint";
      resourceNote.textContent = "Recursos mágicos e poderes ativos com usos estão organizados no Grimório.";
      game.resourceList.append(resourceNote);
    }
  }

  function getCheckDC() {
    const value = game.testDC.value.trim();
    if (!value) return null;
    const dc = Number(value);
    return Number.isInteger(dc) && dc >= 0 && dc <= 100 ? dc : NaN;
  }

  function getRollMode() {
    const mode = game.rollMode.value || "normal";
    const character = findCharacter(selectedCharacterId);
    if (mode === "disadvantage" && character?.classId === "monk" &&
        character.monkCancelDisadvantageNextRoll) {
      persistCharacter({ ...character, monkCancelDisadvantageNextRoll: false });
      game.restResult.textContent = "Sorte do Bêbado cancelou a desvantagem desta jogada.";
      game.restResult.className = "result-line";
      return "normal";
    }
    return mode;
  }

  function formatTestResult(label, result) {
    const dice = result.rolls.length > 1 ? "[" + result.rolls.join(", ") + "]" : String(result.natural);
    const dc = result.dc === null ? "" : " · CD " + result.dc + ": " + (result.success ? "SUCESSO" : "FALHA");
    return label + ": d20 " + dice + " " + (result.modifier >= 0 ? "+" : "−") + " " + Math.abs(result.modifier) + " = " + result.total + dc;
  }

  function renderAbilityTestControls(character) {
    game.abilityTestList.replaceChildren();
    const characterClass = getSelectedCharacterClass(character);
    const proficientSaves = new Set(characterClass?.savingThrowProficiencies || []);
    for (const ability of ABILITIES) {
      const score = Number(character.abilityScores?.[ability.id] ?? 10);
      const modifier = getAbilityModifier(score);
      const trainedSave = proficientSaves.has(ability.id);
      const card = document.createElement("article");
      card.className = "ability-test-card";
      const heading = document.createElement("strong");
      heading.textContent = ability.label + " " + score + " (" + formatModifier(modifier) + ")";
      const saveLabel = document.createElement("small");
      const diamondSoul = character.classId === "monk" && Number(character.level || 1) >= 14;
      saveLabel.textContent = diamondSoul ? "Proficiência em todas as resistências (Alma de Diamante)" :
        trainedSave ? "Proficiência em resistência" : "Sem proficiência em resistência";
      const actions = document.createElement("div");
      actions.className = "ability-test-actions";
      const testButton = document.createElement("button");
      testButton.type = "button";
      testButton.className = "delete-button";
      testButton.textContent = "Teste";
      testButton.addEventListener("click", () => runAbilityCheck(character, ability.id, "check"));
      const saveButton = document.createElement("button");
      saveButton.type = "button";
      saveButton.className = "delete-button";
      saveButton.textContent = "Resistência";
      saveButton.addEventListener("click", () => runAbilityCheck(character, ability.id, "save"));
      actions.append(testButton, saveButton);
      if (ability.id === "dexterity") {
        const initiative = document.createElement("button");
        initiative.type = "button";
        initiative.className = "delete-button";
        initiative.textContent = "Iniciativa";
        initiative.addEventListener("click", () => runAbilityCheck(character, ability.id, "initiative"));
        actions.append(initiative);
      }
      card.append(heading, saveLabel, actions);
      game.abilityTestList.append(card);
    }
  }

  function runAbilityCheck(character, abilityId, kind, extra = {}) {
    const ability = ABILITIES.find((entry) => entry.id === abilityId);
    if (!ability) return null;
    const characterClass = getSelectedCharacterClass(character);
    const trainedSave = (characterClass?.savingThrowProficiencies || []).includes(abilityId);
    const proficient = kind === "save" &&
      (trainedSave || (character.classId === "monk" && Number(character.level || 1) >= 14));
    const featInitiativeBonus = kind === "initiative"
      ? getFeatAutomaticBonus("initiativeBonus", Number(character.level || 1), character.advancementChoices || {})
      : 0;
    const modifier = getAbilityModifier(Number(character.abilityScores?.[abilityId] ?? 10)) +
      (proficient ? Number(character.proficiencyBonus || getProficiencyBonus(character.level)) : 0) +
      Number(extra.bonus || 0) + featInitiativeBonus;
    const dc = extra.dc !== undefined ? extra.dc : getCheckDC();
    if (Number.isNaN(dc)) {
      game.checkResult.textContent = "Informe uma CD inteira entre 0 e 100 ou deixe o campo vazio.";
      game.checkResult.className = "result-line error";
      return null;
    }
    const result = rollD20Test({ modifier, mode: getRollMode(), dc });
    if (kind === "initiative" && character.classId === "monk" && Number(character.level || 1) >= 20) {
      const ki = getMonkKiStatus(character);
      if (ki.state && Number(ki.state.remaining || 0) === 0) {
        updateActiveCharacter((active) => {
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) > 0) return active;
          const recovered = Math.min(4, Number(fresh.state.maximum || 0));
          const restored = {
            ...fresh.state,
            spent: Math.max(0, fresh.state.maximum - recovered),
            remaining: recovered
          };
          return {
            ...active,
            resourceState: {
              ...getResourceStateForCharacter(active, fresh.definitions),
              [fresh.definition.key]: restored
            }
          };
        }, "Eu Perfeito: como você estava sem Ki ao rolar iniciativa, recuperou até 4 pontos de Ki.");
      }
    }
    const label = kind === "save" ? "Resistência de " + ability.label :
      kind === "initiative" ? "Iniciativa" : "Teste de " + ability.label;
    game.checkResult.textContent = formatTestResult(label, result) + (proficient ? " (inclui proficiência)" : "");
    game.checkResult.className = "result-line";
    game.diceResult.textContent = game.checkResult.textContent;
    if (kind === "save" && result.success === false &&
        character.classId === "monk" && Number(character.level || 1) >= 14) {
      const reroll = document.createElement("button");
      reroll.type = "button";
      reroll.className = "button button-secondary";
      reroll.textContent = "Alma de Diamante · gastar 1 Ki e repetir";
      reroll.addEventListener("click", () => {
        updateActiveCharacter((active) => {
          const ki = getMonkKiStatus(active);
          if (!ki.definition || Number(ki.state?.remaining || 0) < 1) {
            throw new Error("Você precisa de 1 ponto de Ki para repetir a resistência.");
          }
          const spent = spendResource({
            ...active,
            resourceState: getResourceStateForCharacter(active, ki.definitions)
          }, ki.definition.key, 1, ki.definitions);
          const rerolled = rollD20Test({ modifier, mode: "normal", dc });
          return {
            ...spent,
            monkLastDiamondSoulResult: formatTestResult("Alma de Diamante · " + label, rerolled)
          };
        }, "Alma de Diamante: 1 Ki gasto e resistência repetida.");
        const active = findCharacter(selectedCharacterId);
        if (active?.monkLastDiamondSoulResult) {
          game.checkResult.textContent = active.monkLastDiamondSoulResult;
          game.checkResult.className = "result-line";
          game.diceResult.textContent = active.monkLastDiamondSoulResult;
        }
      });
      game.checkResult.append(document.createTextNode(" "), reroll);
    }
    return result;
  }

  function getSpellRitualAccess(spell, character) {
    if (!spell?.ritual || !character) return { allowed: false, reason: "Esta magia não possui a etiqueta Ritual." };
    const characterClass = catalogs.classes.find(item => item.id === character.classId);
    const subclass = catalogs.subclasses.find(item => item.id === character.subclassId && item.classId === character.classId);
    const ritualRule = characterClass?.spellcasting?.ritualCasting;
    const selection = getCharacterSpellSelection(character);
    const alwaysPrepared = (subclass?.alwaysPreparedSpells || [])
      .filter(entry => Number(character.level || 1) >= Number(entry.level || 1))
      .some(entry => (entry.spellIds || []).includes(spell.id));
    let belongsToPermittedList = false;
    if (ritualRule?.access === "known") {
      belongsToPermittedList = selection.knownSpellIds.includes(spell.id);
    } else if (ritualRule?.access === "prepared") {
      belongsToPermittedList = selection.preparedSpellIds.includes(spell.id) || alwaysPrepared;
    } else if (ritualRule?.access === "spellbook") {
      belongsToPermittedList = selection.spellbookSpellIds.includes(spell.id);
    }
    if (ritualRule?.enabled && (spell.classes || []).includes(character.classId) && belongsToPermittedList) {
      return {
        allowed: true,
        access: ritualRule.access,
        reason: ritualRule.note || ritualRule.label || "A classe permite conjuração ritual."
      };
    }
    if ((subclass?.ritualCasting?.spells || []).includes(spell.id)) {
      return {
        allowed: true,
        access: "subclass-feature",
        reason: subclass.ritualCasting.note || `A subclasse ${subclass.name} concede esta conjuração ritual.`
      };
    }
    const requirement = ritualRule?.access === "spellbook"
      ? "A magia precisa estar no livro de magias."
      : ritualRule?.access === "prepared"
        ? "A magia precisa estar preparada."
        : ritualRule?.access === "known"
          ? "A magia precisa estar entre as magias conhecidas."
          : "Esta classe/subclasse não possui conjuração ritual para esta magia.";
    return { allowed: false, reason: requirement };
  }

  function getEditorSpellCharacter() {
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value) || null;
    const subclass = catalogs.subclasses.find((entry) => entry.id === subclassSelect.value && entry.classId === characterClass?.id) || null;
    const level = Math.max(1, Math.min(20, Number(levelInput.value) || 1));
    const abilityScores = getFinalAbilityScores();
    return {
      characterClass,
      subclass,
      character: {
        classId: characterClass?.id || "",
        subclassId: subclass?.id || "",
        level,
        abilityScores,
        subclassFeatureChoices: { ...subclassFeatureChoices },
        racialSpellIds: getSelectedRacialSpellIds(),
        racialSpellcastingAbility: getSelectedRacialSpellcastingAbility(),
        spellSlots: { max: getSpellSlotsForCharacterLevel(characterClass, subclass, level), spent: {} }
      }
    };
  }

  function renderEditorSpellSelection() {
    editorSpellSelectionList.replaceChildren();
    const { characterClass, subclass, character } = getEditorSpellCharacter();
    const bonusCantripAbility = (subclass?.bonusCantripChoices || [])
      .find((choice) => Number(character.level || 1) >= Number(choice.level || 1) && choice.spellcastingAbility);
    const stats = characterClass
      ? getSpellcastingStats(character, characterClass, subclass) ||
        (bonusCantripAbility
          ? getSpellcastingStats(character, {
              ...characterClass,
              spellcasting: {
                ...(characterClass.spellcasting || {}),
                ability: bonusCantripAbility.spellcastingAbility,
                abilityLabel: bonusCantripAbility.spellcastingAbilityLabel || bonusCantripAbility.spellcastingAbility
              }
            }, subclass)
          : null) ||
        (characterClass.id === "artificer"
          ? getSpellcastingStats(character, { ...characterClass, spellcasting: { ...(characterClass.spellcasting || {}), ability: "intelligence", abilityLabel: "Inteligência" } }, subclass)
          : null)
      : null;
    if (!stats) {
      editorSpellSelectionPanel.hidden = true;
      editorSpellSelectionSummary.textContent = "Esta classe/subclasse não possui seleção de magias.";
      return;
    }

    editorSpellSelectionPanel.hidden = false;
    const rule = getCharacterSpellRule(catalogs.spellcastingRules, character);
    const limits = getSpellSelectionLimits(rule, character);
    const racialSpellIds = new Set(character.racialSpellIds || []);
    const autoPrepared = new Set([...getAlwaysPreparedSpellIds(subclass, character.level), ...racialSpellIds]);
    const bonusCantrips = new Set(subclass?.bonusCantripIds || []);
    const bonusCantripChoices = (subclass?.bonusCantripChoices || [])
      .filter((choice) => Number(character.level || 1) >= Number(choice.level || 1));
    const maximumSpellLevel = Math.max(0, ...Object.entries(character.spellSlots?.max || {})
      .filter(([, count]) => Number(count) > 0).map(([slotLevel]) => Number(slotLevel)));
    let eligibleSpells = getSpellsForCharacter(catalogs.spells, character, subclass);
    // Adiciona à lista de edição os candidatos das escolhas bônus, mesmo antes de selecionar.
    const bonusCantripCandidates = catalogs.spells.filter((spell) =>
      Number(spell.level) === 0 && bonusCantripChoices.some((choice) =>
        (!choice.allowedClassIds?.length || choice.allowedClassIds.some((id) => (spell.classes || []).includes(id))) &&
        (!choice.school || spell.school === choice.school)
      )
    );
    eligibleSpells = [...new Map([...eligibleSpells, ...bonusCantripCandidates].map((spell) => [spell.id, spell])).values()];
    // Artífice usa a lista própria da classe; não deve depender de uma associação de subclasse.
    if (characterClass.id === "artificer" && eligibleSpells.length === 0) {
      eligibleSpells = catalogs.spells.filter((spell) =>
        (spell.classes || []).includes("artificer") &&
        (Number(spell.level) === 0 || Number(spell.level) <= maximumSpellLevel)
      );
    }
    const eligibleSpellIds = new Set(eligibleSpells.map((spell) => spell.id));
    spellSelectionDraft = {
      cantripIds: (spellSelectionDraft.cantripIds || []).filter((id) => eligibleSpellIds.has(id)),
      knownSpellIds: (spellSelectionDraft.knownSpellIds || []).filter((id) => eligibleSpellIds.has(id)),
      preparedSpellIds: (spellSelectionDraft.preparedSpellIds || []).filter((id) => eligibleSpellIds.has(id)),
      spellbookSpellIds: (spellSelectionDraft.spellbookSpellIds || []).filter((id) => eligibleSpellIds.has(id))
    };
    const spells = eligibleSpells
      .filter((spell) => {
        const search = editorSpellSearch.value.trim().toLocaleLowerCase("pt-BR");
        return !search || spell.name.toLocaleLowerCase("pt-BR").includes(search) ||
          String(spell.englishName || "").toLocaleLowerCase("en").includes(search);
      })
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, "pt-BR"));

    const selection = spellSelectionDraft;
    const preparedCount = selection.preparedSpellIds.filter((id) => !autoPrepared.has(id)).length;
    const spellLimitSummary = limits.mode === "spellbook"
      ? "Magias no grimório: " + selection.spellbookSpellIds.length + "/" + limits.spellbook +
        " · Preparadas: " + preparedCount + "/" + limits.prepared
      : limits.mode === "prepared"
        ? "Magias preparadas: " + preparedCount + "/" + limits.prepared
        : limits.mode === "known"
          ? "Magias conhecidas: " + selection.knownSpellIds.length + "/" + limits.spells
          : "Seleção de magias não configurada";
    const summary = [
      characterClass.id === "artificer" ? "Lista do Artífice: " + eligibleSpells.length + " magias disponíveis" : "",
      "Truques escolhidos: " + selection.cantripIds.length + "/" + limits.cantrips,
      bonusCantrips.size ? bonusCantrips.size + " truque(s) adicional(is) automático(s) da subclasse (não consomem o limite)" : "",
      ...bonusCantripChoices.map((choice) => {
        const chosen = Array.isArray(subclassFeatureChoices["bonus-cantrip:" + choice.id])
          ? subclassFeatureChoices["bonus-cantrip:" + choice.id]
          : [];
        return (choice.label || "Truques bônus") + ": " + chosen.length + "/" + Number(choice.count || 1);
      }),
      spellLimitSummary,
      characterClass.id === "warlock" && Number(character.level || 1) >= 11
        ? "Arcanos Místicos: " + WARLOCK_MYSTIC_ARCANUM.filter((entry) => Number(character.level || 1) >= entry.unlockedAtLevel)
          .map((entry) => entry.spellLevel + "º " + (mysticArcanumDraft[String(entry.spellLevel)] ? "escolhido" : "pendente")).join(" · ")
        : "",
      autoPrepared.size ? autoPrepared.size + " magia(s) sempre preparadas (não consomem o limite)" : "",
      limits.changeTiming ? "Alteração: " + limits.changeTiming.toLocaleLowerCase("pt-BR") : ""
    ].filter(Boolean);
    editorSpellSelectionSummary.textContent = summary.join(" · ") + (limits.note ? " — " + limits.note : "");

    if (!limits.available && !bonusCantripChoices.length) {
      const note = document.createElement("p");
      note.className = "empty-state";
      note.textContent = "A conjuração desta classe começa no nível " + (rule?.availableAt || 1) + ". A seleção será liberada quando o personagem alcançar esse nível.";
      editorSpellSelectionList.append(note);
      return;
    }
    if (!rule && !bonusCantripChoices.length) {
      const note = document.createElement("p");
      note.className = "empty-state";
      note.textContent = "O atributo de conjuração está cadastrado, mas ainda falta configurar os limites de seleção desta classe ou subclasse.";
      editorSpellSelectionList.append(note);
      return;
    }

    const schoolEmoji = {
      "Abjuração": "🛡️", "Adivinhação": "🔮", "Conjuração": "🌀",
      "Encantamento": "💫", "Evocação": "🔥", "Ilusão": "🎭",
      "Necromancia": "💀", "Transmutação": "⚗️"
    };
    const groups = new Map();
    for (const spell of spells) {
      if (!groups.has(spell.level)) groups.set(spell.level, []);
      groups.get(spell.level).push(spell);
    }
    for (let spellLevel = 0; spellLevel <= 9; spellLevel++) {
      const entries = groups.get(spellLevel) || [];
      if (!entries.length) continue;
      const section = document.createElement("section");
      section.className = "spellbook-group";
      const heading = document.createElement("h4");
      heading.textContent = spellLevel === 0 ? "✨ Truques" : "Círculo " + spellLevel;
      section.append(heading);
      for (const spell of entries) {
        const row = document.createElement("article");
        row.className = "spell-library-row";
        const info = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = (schoolEmoji[spell.school] || "✨") + " " + spell.name + (spell.englishName && spell.englishName !== spell.name ? " (" + spell.englishName + ")" : "");
        const details = document.createElement("small");
        details.textContent = (spell.level === 0 ? "Truque" : spell.level + "º círculo") +
          " · " + spell.school + (spell.ritual ? " · Ritual" : "");
        const description = document.createElement("small");
        description.className = "spell-library-summary";
        description.textContent = getSpellQuickSummary(spell);
        info.append(title, details, description);
        const actions = document.createElement("div");
        actions.className = "spell-library-actions";
        const makeButton = (label, disabled, action) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "delete-button";
          button.textContent = label;
          button.disabled = Boolean(disabled);
          button.addEventListener("click", action);
          actions.append(button);
        };
        const isCantrip = spell.level === 0;
        const selectedCantrip = selection.cantripIds.includes(spell.id);
        const selectedKnown = selection.knownSpellIds.includes(spell.id);
        const selectedPrepared = selection.preparedSpellIds.includes(spell.id);
        const selectedBook = selection.spellbookSpellIds.includes(spell.id);
        const always = autoPrepared.has(spell.id);
        const bonusChoice = isCantrip ? bonusCantripChoices.find((choice) =>
          (!choice.allowedClassIds?.length || choice.allowedClassIds.some((id) => (spell.classes || []).includes(id))) &&
          (!choice.school || spell.school === choice.school)
        ) : null;
        const choiceKey = bonusChoice ? "bonus-cantrip:" + bonusChoice.id : "";
        const chosenBonusIds = bonusChoice
          ? (Array.isArray(subclassFeatureChoices[choiceKey]) ? subclassFeatureChoices[choiceKey] : [])
          : [];
        const selectedAsBonus = chosenBonusIds.includes(spell.id);
        if (always) {
          const badge = document.createElement("span");
          badge.className = "spellbook-status";
          badge.textContent = racialSpellIds.has(spell.id) ? "Magia racial · automática" : "Sempre preparada";
          actions.append(badge);
        } else if (bonusCantrips.has(spell.id)) {
          const badge = document.createElement("span");
          badge.className = "spellbook-status";
          badge.textContent = "Truque adicional da subclasse";
          actions.append(badge);
        } else if (isCantrip) {
          if (bonusChoice) {
            makeButton(selectedAsBonus ? "Remover bônus" : "Escolher como bônus",
              !selectedAsBonus && (chosenBonusIds.length >= Number(bonusChoice.count || 1) || selectedCantrip),
              () => {
                const current = Array.isArray(subclassFeatureChoices[choiceKey]) ? subclassFeatureChoices[choiceKey] : [];
                if (selectedAsBonus) {
                  subclassFeatureChoices[choiceKey] = current.filter((id) => id !== spell.id);
                } else {
                  if (current.length >= Number(bonusChoice.count || 1) || selection.cantripIds.includes(spell.id)) return;
                  subclassFeatureChoices[choiceKey] = [...current, spell.id];
                }
                renderEditorSpellSelection();
              });
          }
          if (!selectedAsBonus) {
            makeButton(selectedCantrip ? "Remover" : "Adicionar",
              !selectedCantrip && selection.cantripIds.length >= limits.cantrips,
              () => {
                if (!selectedCantrip && selection.cantripIds.length >= limits.cantrips) return;
                spellSelectionDraft.cantripIds = selectedCantrip
                  ? selection.cantripIds.filter((id) => id !== spell.id)
                  : [...selection.cantripIds, spell.id];
                renderEditorSpellSelection();
              });
          }
        } else if (limits.mode === "known") {
          makeButton(selectedKnown ? "Remover" : "Adicionar", !selectedKnown && selection.knownSpellIds.length >= limits.spells, () => {
            if (!selectedKnown && selection.knownSpellIds.length >= limits.spells) return;
            spellSelectionDraft.knownSpellIds = selectedKnown
              ? selection.knownSpellIds.filter((id) => id !== spell.id)
              : [...selection.knownSpellIds, spell.id];
            renderEditorSpellSelection();
          });
        } else if (limits.mode === "prepared") {
          makeButton(selectedPrepared ? "Despreparar" : "Preparar", !selectedPrepared && preparedCount >= limits.prepared, () => {
            if (!selectedPrepared && preparedCount >= limits.prepared) return;
            spellSelectionDraft.preparedSpellIds = selectedPrepared
              ? selection.preparedSpellIds.filter((id) => id !== spell.id)
              : [...selection.preparedSpellIds, spell.id];
            renderEditorSpellSelection();
          });
        } else if (limits.mode === "spellbook") {
          if (!selectedBook) {
            makeButton("Adicionar ao grimório", selection.spellbookSpellIds.length >= limits.spellbook, () => {
              if (selection.spellbookSpellIds.length >= limits.spellbook) return;
              spellSelectionDraft.spellbookSpellIds = [...selection.spellbookSpellIds, spell.id];
              renderEditorSpellSelection();
            });
          } else if (selectedPrepared) {
            makeButton("Despreparar", false, () => {
              spellSelectionDraft.preparedSpellIds = selection.preparedSpellIds.filter((id) => id !== spell.id);
              renderEditorSpellSelection();
            });
          } else {
            makeButton("Preparar", preparedCount >= limits.prepared, () => {
              spellSelectionDraft.preparedSpellIds = [...selection.preparedSpellIds, spell.id];
              renderEditorSpellSelection();
            });
            makeButton("Remover do grimório", false, () => {
              spellSelectionDraft.spellbookSpellIds = selection.spellbookSpellIds.filter((id) => id !== spell.id);
              renderEditorSpellSelection();
            });
          }
        }
        row.append(info, actions);
        section.append(row);
      }
      editorSpellSelectionList.append(section);
    }
    if (characterClass.id === "warlock") {
      const arcanumMilestones = WARLOCK_MYSTIC_ARCANUM.filter((entry) =>
        Number(character.level || 1) >= entry.unlockedAtLevel
      );
      if (arcanumMilestones.length) {
        const section = document.createElement("section");
        section.className = "spellbook-group warlock-arcanum-group";
        const heading = document.createElement("h4");
        heading.textContent = "🔮 Arcanos Místicos";
        const note = document.createElement("p");
        note.className = "field-hint";
        note.textContent = "Escolha uma magia da lista do bruxo em cada círculo liberado. Cada Arcano pode ser conjurado uma vez por descanso longo, sem gastar espaço de magia.";
        section.append(heading, note);
        for (const milestone of arcanumMilestones) {
          const spellLevel = milestone.spellLevel;
          const options = catalogs.spells
            .filter((spell) => Number(spell.level) === spellLevel && (spell.classes || []).includes("warlock"))
            .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
          const savedId = mysticArcanumDraft[String(spellLevel)] || "";
          const savedSpell = options.find((spell) => spell.id === savedId);
          if (!savedSpell && savedId) delete mysticArcanumDraft[String(spellLevel)];
          const row = document.createElement("article");
          row.className = "spell-library-row";
          const info = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = "Nível " + milestone.unlockedAtLevel + " · Arcano de " + spellLevel + "º círculo";
          const description = document.createElement("small");
          description.className = "spell-library-summary";
          description.textContent = savedSpell
            ? savedSpell.name + " · " + savedSpell.school + " · " + (savedSpell.source || "Fonte não identificada") + " — " + getSpellQuickSummary(savedSpell)
            : "Nenhuma magia escolhida ainda.";
          info.append(title, description);
          const field = document.createElement("div");
          field.className = "field";
          const label = document.createElement("label");
          const selectId = "warlock-mystic-arcanum-" + spellLevel;
          label.htmlFor = selectId;
          label.textContent = "Magia de " + spellLevel + "º círculo";
          const select = document.createElement("select");
          select.id = selectId;
          select.setAttribute("aria-label", "Escolher Arcano Místico de " + spellLevel + "º círculo");
          const placeholder = document.createElement("option");
          placeholder.value = "";
          placeholder.textContent = "Escolha uma magia...";
          select.append(placeholder);
          for (const spell of options) {
            const option = document.createElement("option");
            option.value = spell.id;
            option.textContent = spell.name + " · " + spell.school + (spell.source ? " · " + spell.source : "");
            select.append(option);
          }
          select.value = savedSpell?.id || "";
          select.addEventListener("change", () => {
            if (select.value) mysticArcanumDraft[String(spellLevel)] = select.value;
            else delete mysticArcanumDraft[String(spellLevel)];
            renderEditorSpellSelection();
          });
          field.append(label, select);
          row.append(info, field);
          section.append(row);
        }
        editorSpellSelectionList.append(section);
      }
    }
    if (!editorSpellSelectionList.children.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Não há magias disponíveis para a classe, subclasse e nível selecionados.";
      editorSpellSelectionList.append(empty);
    }
    // Aprender/remover um truque ou magia também pode liberar invocações do Bruxo.
    refreshWarlockInvocationOptions();
  }

  function renderClassProgression(preserveSelection = true) {
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const level = Number(levelInput.value);
    if (!characterClass || !Number.isInteger(level) || level < 1 || level > 20) {
      subclassField.hidden = true;
      subclassSelect.disabled = true;
      subclassSelect.required = false;
      fillSelect(subclassSelect, [], "Escolha uma classe primeiro");
      progressionPanel.hidden = true;
      progressionLevels.replaceChildren();
      asiChoiceList.replaceChildren();
      classFeatureChoiceList.replaceChildren();
      renderEditorSpellSelection();
      return;
    }

    const previousSubclass = preserveSelection ? subclassSelect.value : "";
    const options = catalogs.subclasses.filter((entry) => entry.classId === characterClass.id);
    const selectionLevel = characterClass.subclassSelectionLevel || 3;
    const subclassUnlocked = level >= selectionLevel;
    if (subclassUnlocked) {
      subclassField.hidden = false;
      subclassSelect.disabled = false;
      subclassSelect.required = options.length > 0;
      fillSelect(subclassSelect, options, "Nenhuma subclasse cadastrada", "Escolha uma subclasse");
      subclassSelect.value = options.some((entry) => entry.id === previousSubclass) ? previousSubclass : "";
      subclassHint.textContent = `Esta classe escolhe sua subclasse no nível ${selectionLevel}. A partir daí, as características dela aparecem na progressão.`;
    } else {
      subclassField.hidden = true;
      subclassSelect.disabled = true;
      subclassSelect.required = false;
      subclassSelect.value = "";
      fillSelect(subclassSelect, [], `A escolha será liberada no nível ${selectionLevel}`);
    }

    const selectedSubclass = options.find((entry) => entry.id === subclassSelect.value) || null;
    progressionPanel.hidden = false;
    const subclassProficiencies = selectedSubclass?.bonusProficiencies || {};
    const subclassProficiencyDetails = [
      ...(subclassProficiencies.armor || []),
      ...(subclassProficiencies.shields ? ["Escudos"] : []),
      ...(subclassProficiencies.weapons || []),
      ...(subclassProficiencies.tools || [])
    ];
    const subclassProficiencySummary = subclassProficiencyDetails.length
      ? ` Bônus de ${selectedSubclass.name}: ${subclassProficiencyDetails.join(", ")}.`
      : "";
    progressionHelp.textContent = `${characterClass.name}: recursos de classe e subclasse liberados até o nível ${level}. Testes de resistência: ${(characterClass.savingThrowProficiencyLabels || characterClass.savingThrowProficiencies || []).join(" e ") || "não cadastrados"}. Armaduras: ${(characterClass.armorProficiencies || []).join(", ") || "nenhuma"}. Armas: ${(characterClass.weaponProficiencies || []).join(", ") || "nenhuma"}. Ferramentas: ${(characterClass.toolProficiencies || []).join(", ") || "nenhuma"}.${subclassProficiencySummary}`;
    if (characterClass.id === "warlock") {
      progressionHelp.textContent += " Dádiva do Pacto: no nível 3, escolha Corrente, Lâmina, Tomo ou Talismã; essa escolha é separada do Patrono."; 
    }
    renderResourcePoolSummary(classResourceSummary, characterClass, selectedSubclass, level);

    const classFeatures = getUnlockedFeatures(characterClass, level, catalogs.features);
    const subclassFeatures = getUnlockedSubclassFeatures(selectedSubclass, level, catalogs.features);
    const grouped = new Map();
    for (const feature of [...classFeatures, ...subclassFeatures]) {
      if (!grouped.has(feature.level)) grouped.set(feature.level, []);
      grouped.get(feature.level).push(feature);
    }
    progressionLevels.replaceChildren();
    for (let currentLevel = 1; currentLevel <= level; currentLevel += 1) {
      const card = document.createElement("div");
      card.className = "progression-level-card";
      const title = document.createElement("strong");
      title.textContent = `Nível ${currentLevel}`;
      card.append(title);
      const features = grouped.get(currentLevel) || [];
      if (!features.length) {
        const line = document.createElement("span");
        line.textContent = "Sem nova característica cadastrada neste nível.";
        card.append(line);
      } else {
        for (const feature of features) {
          const line = document.createElement("div");
          line.className = "progression-feature-line";
          const heading = document.createElement("strong");
          heading.textContent = feature.name;
          const category = document.createElement("small");
          category.className = "feature-activation-label " + (feature.activationType || "passive");
          category.textContent = feature.activationType === "active" ? "ATIVA" :
            feature.activationType === "choice" ? "ESCOLHA" : "PASSIVA";
          const description = document.createElement("span");
          description.textContent = feature.description || "Característica sem descrição.";
          line.append(heading, category, description);
          if (feature.actionType) {
            const action = document.createElement("small");
            action.className = "feature-activation-detail";
            action.textContent = "Ativação: " + feature.actionType;
            line.append(action);
          }
          if (feature.usage || feature.recovery) {
            const usage = document.createElement("small");
            usage.className = "feature-activation-detail";
            usage.textContent = [feature.usage, feature.recovery ? "Recuperação: " + feature.recovery : ""].filter(Boolean).join(" · ");
            line.append(usage);
          }
          card.append(line);
        }
      }
      progressionLevels.append(card);
    }
    if (subclassUnlocked && options.length && !selectedSubclass) {
      const note = document.createElement("p");
      note.className = "field-hint";
      note.textContent = "Selecione uma subclasse para completar a progressão do personagem.";
      progressionLevels.prepend(note);
    }
    renderASIChoices(characterClass, level);
    renderClassFeatureChoices(characterClass, level);
    renderEditorSpellSelection();
  }

  function updateHitDieFromClass() {
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const classDie = parseDie(characterClass?.hitDie);
    hitDieDisplay.textContent = characterClass && classDie
      ? `${characterClass.name} · d${classDie}`
      : (characterClass ? "Dado de vida não cadastrado" : "Escolha uma classe");
  }

  function resetEditor() {
    editingCharacterId = null;
    ecadiaDraftAccessGranted = false;
    setEditorStep("identity", false);
    form.reset();
    ecadiaDraft = { patronId: "", markLevel: "1", selectedTouchIds: [] };
    renderEditorEcadia();
    updateClassChoiceSelection();
    levelInput.value = "1";
    racialModeSelect.value = "tasha";
    racialAllocations = {};
    advancementChoices = {};
    subclassFeatureChoices = {};
    skillSelections = { classSkills: [], raceSkills: [], expertise: {}, subclassSkills: {}, subclassLanguages: {}, subclassTools: {} };
    raceFeatureChoices = {};
    equipmentDraft = [];
    classEquipmentSelections = {};
    spellSelectionDraft = { cantripIds: [], knownSpellIds: [], preparedSpellIds: [], spellbookSpellIds: [] };
    mysticArcanumDraft = {};
    backgroundGoldBonus = 0;
    editorSpellSearch.value = "";
    equipmentStartMode.value = "gold";
    startingGoldInput.value = "0";
    shopGoldAddAmountInput.value = "";
    for (const { id } of ABILITIES) abilityInputs[id].value = "10";
    subraceSelect.value = "";
    subclassSelect.value = "";
    updateSubraceOptions();
    renderRacialBonusControls();
    renderRacialFeatures();
    updateHitDieFromClass();
    renderClassProgression(false);
    renderSkillChoices();
    updateDerivedStats();
    renderEquipmentEditor();
    saveButton.textContent = "Salvar personagem";
    cancelEditButton.hidden = true;
    editorTitle.textContent = "Dados do personagem";
    feedback.textContent = "";
    feedback.className = "feedback";
  }

  function beginEdit(id) {
    const character = findCharacter(id);
    if (!character) return;
    ecadiaDraftAccessGranted = isEcadiaAccessGranted(character);
    setEditorStep("identity", false);
    editingCharacterId = id;
    nameInput.value = character.name || "";
    levelInput.value = String(character.level || 1);
    raceSelect.value = character.raceId || "";
    ecadiaDraft = {
      patronId: character.ecadia?.marked ? (character.ecadia?.patronId || "") : "",
      markLevel: String(character.ecadia?.markLevel || character.ecadia?.touchLevel || "1"),
      selectedTouchIds: character.ecadia?.marked ? [...(character.ecadia?.selectedTouchIds || [])] : []
    };
    renderEditorEcadia();
    updateSubraceOptions();
    subraceSelect.value = character.subraceId || (character.raceId === "tiefling" ? "tiefling-asmodeus" : "");
    classSelect.value = character.classId || "";
    spellSelectionDraft = getCharacterSpellSelection(character);
    mysticArcanumDraft = { ...(character.mysticArcanum || {}) };
    editorSpellSearch.value = "";
    updateClassChoiceSelection();
    backgroundSelect.value = character.backgroundId || "";
    equipmentDraft = JSON.parse(JSON.stringify(character.inventory || []));
    classEquipmentSelections = JSON.parse(JSON.stringify(character.classEquipmentSelections || {}));
    equipmentStartMode.value = "gold";
    backgroundGoldBonus = 0;
    shopGoldAddAmountInput.value = "";
    startingGoldInput.value = String(character.currency?.gp ?? character.gold ?? character.backgroundStartingGold ?? 0);
    skillSelections = {
      classSkills: [...(character.skillSelections?.classSkills || [])],
      raceSkills: [...(character.skillSelections?.raceSkills || [])],
      expertise: JSON.parse(JSON.stringify(character.skillSelections?.expertise || {})),
      subclassSkills: JSON.parse(JSON.stringify(character.skillSelections?.subclassSkills || {})),
      subclassLanguages: JSON.parse(JSON.stringify(character.skillSelections?.subclassLanguages || {})),
      subclassTools: JSON.parse(JSON.stringify(character.skillSelections?.subclassTools || {}))
    };
    raceFeatureChoices = { ...(character.raceFeatureChoices || {}) };
    subclassFeatureChoices = { ...(character.subclassFeatureChoices || {}) };
    advancementChoices = JSON.parse(JSON.stringify(character.advancementChoices || {}));
    subclassSelect.value = "";
    renderClassProgression(false);
    subclassSelect.value = character.subclassId || "";
    renderClassProgression(true);
    maxHpInput.value = character.maxHp ?? "";
    racialModeSelect.value = character.racialMode || "tasha";
    racialAllocations = { ...(character.racialAllocations || {}) };
    currentHpInput.value = character.currentHp ?? "";
    for (const { id: abilityId } of ABILITIES) {
      const savedBaseScore = character.baseAbilityScores?.[abilityId] ?? character.abilityScores?.[abilityId] ?? 10;
      abilityInputs[abilityId].value = String(savedBaseScore);
    }
    renderRacialBonusControls(true);
    renderRacialFeatures();
    updateHitDieFromClass();
    renderClassProgression(true);
    renderSkillChoices();
    updateDerivedStats();
    renderEquipmentEditor();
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
    if (isPlay) {
      renderGame();
      setGameTab(activeGameTab);
    }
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
    activeGameTab = "home";
    setMode("play");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function persistCharacter(nextCharacter) {
    const previous = characters;
    const definitions = getCharacterResourceDefinitions(nextCharacter);
    const prepared = { ...nextCharacter, resourceState: getResourceStateForCharacter(nextCharacter, definitions) };
    characters = characters.map((character) => character.id === prepared.id ? prepared : character);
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
      const definitions = getCharacterResourceDefinitions(character);
      const prepared = { ...character, resourceState: getResourceStateForCharacter(character, definitions) };
      const updated = updater(prepared);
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


  function renderSpellOptions() {
    const selected = game.spellSelect.value;
    const search = game.spellSearch.value.trim().toLocaleLowerCase("pt-BR");
    const levelFilter = game.spellLevelFilter.value;
    const schoolFilter = game.spellSchoolFilter.value;
    const filtered = availableSpellsForCharacter.filter((spell) => {
      const matchesSearch = !search || spell.name.toLocaleLowerCase("pt-BR").includes(search) || spell.englishName.toLocaleLowerCase("en").includes(search);
      const matchesLevel = levelFilter === "all" || String(spell.level) === levelFilter;
      const matchesSchool = schoolFilter === "all" || spell.school === schoolFilter;
      return matchesSearch && matchesLevel && matchesSchool;
    });
    game.spellSelect.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = filtered.length
      ? filtered.length + " magia(s) — selecione uma"
      : "Nenhuma magia corresponde aos filtros";
    game.spellSelect.append(placeholder);
    for (const spell of filtered.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, "pt-BR"))) {
      const option = document.createElement("option");
      option.value = spell.id;
      option.textContent = (spell.level === 0 ? "Truque" : spell.level + "º círculo") + " · " + spell.name + (spell.englishName && spell.englishName !== spell.name ? " (" + spell.englishName + ")" : "");
      game.spellSelect.append(option);
    }
    game.spellSelect.value = filtered.some((spell) => spell.id === selected) ? selected : "";
    renderSpellDetails();
    updateSpellSlotOptions();
  }

  function renderSpellDetails() {
    const spell = catalogs.spells.find((entry) => entry.id === game.spellSelect.value);
    game.spellDetail.replaceChildren();
    const character = findCharacter(selectedCharacterId);
    game.spellRitual.disabled = true;
    if (!spell) {
      game.spellTargetControls.hidden = true;
      game.spellDetail.textContent = "Selecione uma magia para consultar o efeito, alcance, duração e escalonamento.";
      return;
    }

    game.spellTargetControls.hidden = !spell.attackType && !spell.savingThrow;
    const acField = game.spellTargetAC.closest(".field");
    const saveField = game.spellSaveOutcome.closest(".field");
    if (acField) acField.hidden = !spell.attackType;
    if (saveField) saveField.hidden = !spell.savingThrow;

    const title = document.createElement("strong");
    title.textContent = spell.name;
    const summary = document.createElement("p");
    summary.textContent = spell.description || "Sem descrição cadastrada.";

    const metadata = document.createElement("p");
    metadata.className = "game-muted";
    const durationText = spell.concentration
      ? "Concentração: " + (spell.concentrationDuration || spell.duration)
      : "Duração: " + spell.duration;
    metadata.textContent = [
      spell.school,
      "Conjuração: " + spell.castingTime,
      "Alcance: " + spell.range,
      durationText,
      (spell.components || []).length ? "Componentes: " + spell.components.join(", ") : ""
    ].filter(Boolean).join(" · ");

    const ritualAccess = getSpellRitualAccess(spell, character);
    game.spellRitual.disabled = !ritualAccess.allowed || spell.level === 0;
    const ritualSlot = game.spellRitual.checked && ritualAccess.allowed;
    const chosenSlot = Number(game.spellSlotSelect.value);
    const slotLevel = spell.level === 0 ? 0 : ritualSlot
      ? spell.level
      : (Number.isInteger(chosenSlot) && chosenSlot >= spell.level ? chosenSlot : spell.level);
    const modifier = Number(game.spellSelect.dataset.spellcastingModifier || 0);
    const plans = getSpellEffectPlans(spell, slotLevel, Number(character?.level || 1), modifier);
    const effects = document.createElement("p");
    effects.className = "spell-detail-effects";
    const detailInvocationIds = new Set([
      ...(character?.invocationIds || []),
      ...getKnownWarlockInvocationIds(character?.advancementChoices || {})
    ]);
    const hasAgonizingBlast = character?.classId === "warlock" &&
      detailInvocationIds.has("warlock-invocation-agonizing-blast");
    const eldritchRayCount = Number(character?.level || 1) >= 17 ? 4 :
      Number(character?.level || 1) >= 11 ? 3 :
      Number(character?.level || 1) >= 5 ? 2 : 1;
    const charismaModifier = getAbilityModifier(Number(character?.abilityScores?.charisma ?? 10));
    effects.textContent = spell.id === "eldritch-blast"
      ? "Cada raio faz um ataque mágico à distância separado e causa 1d10 de dano de força ao acertar. Você dispara " +
        eldritchRayCount + " raio(s) por conjuração no nível atual. " +
        (hasAgonizingBlast
          ? "Explosão Agonizante ativa: acrescente seu Carisma (" + formatModifier(charismaModifier) +
            ") ao dano de CADA raio que acertar; em dois acertos, o bônus é somado duas vezes."
          : "Sem Explosão Agonizante: a magia não soma Carisma ao dano.") +
        " Em acerto crítico, dobre os dados do raio."
      : spell.id === "crownofstars"
        ? "A conjuração cria 7 estrelas (mais 2 por círculo acima do 7º) e não causa dano imediatamente. Depois, como ação bônus, faça um ataque mágico à distância contra uma criatura ou objeto a até 36,5 m. Em acerto, a estrela causa 4d12 de dano radiante; em crítico, 8d12. A estrela é consumida mesmo se errar."
        : plans.length
          ? plans.map((plan) => (plan.kind === "healing" ? "Cura" :
              plan.kind === "temporaryHp" ? "PV temporários" : "Dano " + plan.type) + ": " +
              plan.formula.replaceAll("MOD", "mod. de conjuração")).join(" · ") +
            (spell.level > 0 ? " · Lançada no " + slotLevel + "º círculo" : " · Truque")
          : "Sem fórmula automática de dano ou cura cadastrada; consulte a descrição para resolver o efeito.";

    const resolution = document.createElement("p");
    resolution.className = "game-muted";
    const resolutionParts = [];
    if (spell.attackType) {
      resolutionParts.push("Ataque mágico " +
        (spell.attackType === "melee-spell" ? "corpo a corpo" : "à distância") +
        ": d20 + " + (game.spellSelect.dataset.attackBonus || "bônus mágico") + " contra a CA do alvo.");
    }
    if (spell.savingThrow) {
      const saveLabels = { strength: "Força", dexterity: "Destreza", constitution: "Constituição", intelligence: "Inteligência", wisdom: "Sabedoria", charisma: "Carisma" };
      const outcome = spell.savingThrowSuccess === "half"
        ? "metade do dano se passar"
        : spell.savingThrowSuccess === "none"
          ? "nenhum efeito se passar"
          : "resolução especial conforme a descrição";
      resolutionParts.push("Resistência de " + (saveLabels[spell.savingThrow] || spell.savingThrow) +
        " contra CD " + (game.spellSelect.dataset.saveDc || "de magia") + " (" + outcome + ").");
    }
    if (spell.areaOfEffect?.sizeMeters) {
      const area = { sphere: "esfera", cone: "cone", cube: "cubo", line: "linha", cylinder: "cilindro" }[spell.areaOfEffect.type] || spell.areaOfEffect.type || "área";
      resolutionParts.push("Área: " + area + " de " + spell.areaOfEffect.sizeMeters + " m.");
    }
    resolution.textContent = resolutionParts.join(" ");

    const material = document.createElement("p");
    material.className = "game-muted";
    material.textContent = spell.materialComponent
      ? "Componente material: " + spell.materialComponent +
        (spell.materialCostGp !== null ? " (valor indicado: " + spell.materialCostGp + " PO)" : "") +
        (spell.materialConsumed ? " — consumido ao conjurar" : "")
      : "";

    const ritualInfo = document.createElement("p");
    ritualInfo.className = "game-muted";
    if (spell.ritual) {
      ritualInfo.textContent = ritualAccess.allowed
        ? "Ritual disponível: acrescenta 10 minutos e não gasta espaço. " + ritualAccess.reason
        : "Tem a etiqueta Ritual, mas não está liberada para esta classe/subclasse. " + ritualAccess.reason;
    } else {
      ritualInfo.textContent = "Esta magia não possui a etiqueta Ritual.";
    }

    const concentrationHelp = document.createElement("p");
    concentrationHelp.className = "game-muted";
    concentrationHelp.textContent = spell.concentration
      ? "Concentração: só é possível manter uma magia de concentração por vez. Ao sofrer dano, faça resistência de Constituição com CD 10 ou metade do dano, o que for maior."
      : "Não exige concentração depois de concluída.";

    game.spellDetail.append(title, summary, metadata, effects);
    if (resolution.textContent) game.spellDetail.append(resolution);
    if (material.textContent) game.spellDetail.append(material);
    game.spellDetail.append(ritualInfo, concentrationHelp);
  }

  function getAlwaysPreparedSpellIds(subclass, level) {
    return (subclass?.alwaysPreparedSpells || [])
      .filter(entry => Number(level || 1) >= Number(entry.level || 1))
      .flatMap(entry => entry.spellIds || []);
  }

  function persistSpellSelection(character, selection) {
    persistCharacter({
      ...character,
      spellSelection: {
        cantripIds: [...new Set(selection.cantripIds || [])],
        knownSpellIds: [...new Set(selection.knownSpellIds || [])],
        preparedSpellIds: [...new Set(selection.preparedSpellIds || [])],
        spellbookSpellIds: [...new Set(selection.spellbookSpellIds || [])]
      }
    });
  }

  function renderSpellManagement(character) {
    const selection = getCharacterSpellSelection(character);
    const subclass = catalogs.subclasses.find(entry => entry.id === character.subclassId);
    const rule = getCharacterSpellRule(catalogs.spellcastingRules, character);
    const limits = getSpellSelectionLimits(rule, character);
    const racialSpellIds = new Set(getCharacterRacialSpellIds(character));
    const autoPrepared = new Set([...getAlwaysPreparedSpellIds(subclass, character.level), ...racialSpellIds]);
    const preparedCount = selection.preparedSpellIds.filter(id => !autoPrepared.has(id)).length;
    const arcanumSummary = Object.entries(character.mysticArcanum || {}).map(([tier, spellId]) => {
      const spell = catalogs.spells.find((entry) => entry.id === spellId);
      const used = Boolean(character.mysticArcanumSpent?.[tier]);
      return "Arcano Místico " + tier + "º: " + (spell?.name || "Magia selecionada") + (used ? " · uso gasto" : " · 1 uso disponível");
    });
    const preparedSummary = limits.mode === "spellbook"
      ? "Magias no grimório: " + selection.spellbookSpellIds.length + "/" + limits.spellbook + " · Preparadas: " + preparedCount + "/" + limits.prepared
      : limits.mode === "prepared"
        ? "Magias preparadas: " + preparedCount + "/" + limits.prepared
        : limits.mode === "known" ? "Magias conhecidas: " + selection.knownSpellIds.length + "/" + limits.spells
        : "Sem limite de magias cadastrado";
    game.spellSelectionSummary.textContent = [
      "Truques escolhidos: " + selection.cantripIds.length + "/" + limits.cantrips,
      preparedSummary,
      autoPrepared.size ? autoPrepared.size + " magia(s) sempre preparadas (não consomem o limite)" : "",
      ...arcanumSummary,
      limits.changeTiming ? "Alteração: " + limits.changeTiming.toLocaleLowerCase("pt-BR") : ""
    ].filter(Boolean).join(" · ") + (limits.note ? " — " + limits.note : "");

    game.spellbookList.replaceChildren();
    const search = game.spellSearch.value.trim().toLocaleLowerCase("pt-BR");
    const visible = availableSpellsForCharacter
      .filter(spell => !search ||
        spell.name.toLocaleLowerCase("pt-BR").includes(search) ||
        String(spell.englishName || "").toLocaleLowerCase("en").includes(search))
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, "pt-BR"));
    const schoolEmoji = {
      "Abjuração": "🛡️", "Adivinhação": "🔮", "Conjuração": "🌀",
      "Encantamento": "💫", "Evocação": "🔥", "Ilusão": "🎭",
      "Necromancia": "💀", "Transmutação": "⚗️"
    };
    const groups = new Map();
    for (const spell of visible) {
      if (!groups.has(spell.level)) groups.set(spell.level, []);
      groups.get(spell.level).push(spell);
    }
    for (let spellLevel = 0; spellLevel <= 9; spellLevel++) {
      const entries = groups.get(spellLevel) || [];
      if (!entries.length) continue;
      const section = document.createElement("section");
      section.className = "spellbook-group";
      const heading = document.createElement("h4");
      heading.textContent = spellLevel === 0 ? "✨ Truques" : "Círculo " + spellLevel;
      section.append(heading);
      for (const spell of entries) {
        const row = document.createElement("article");
        row.className = "spellbook-row";
        const copy = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = (schoolEmoji[spell.school] || "✨") + " " + spell.name + (spell.englishName && spell.englishName !== spell.name ? " (" + spell.englishName + ")" : "");
        const subtitle = document.createElement("small");
        const arcanumTier = Object.entries(character.mysticArcanum || {}).find(([tier, spellId]) =>
          spellId === spell.id && Number(tier) === Number(spell.level)
        );
        subtitle.textContent = (spell.level === 0 ? "Truque" : spell.level + "º círculo") +
          " · " + spell.school + (spell.ritual ? " · Ritual" : "") +
          (arcanumTier ? " · Arcano Místico · 1 uso por descanso longo" : "");
        const summary = document.createElement("small");
        summary.className = "spell-library-summary";
        summary.textContent = getSpellQuickSummary(spell);
        copy.append(title, subtitle, summary);
        const actions = document.createElement("div");
        actions.className = "spellbook-row-actions";
        const choose = document.createElement("button");
        choose.type = "button";
        choose.className = "delete-button";
        choose.textContent = game.spellSelect.value === spell.id ? "Selecionada" : "Conjurar";
        choose.disabled = game.spellSelect.value === spell.id;
        choose.addEventListener("click", () => {
          game.spellSelect.value = spell.id;
          game.spellRitual.checked = false;
          const activeCharacter = findCharacter(selectedCharacterId);
          const isRacial = Boolean(activeCharacter && getCharacterRacialSpellIds(activeCharacter).includes(spell.id));
          const activeStats = isRacial
            ? getRacialSpellcastingStats(activeCharacter)
            : getSpellcastingStats(activeCharacter,
                catalogs.classes.find((entry) => entry.id === activeCharacter?.classId),
                catalogs.subclasses.find((entry) => entry.id === activeCharacter?.subclassId));
          if (activeStats) {
            game.spellSelect.dataset.saveDc = String(activeStats.saveDc);
            game.spellSelect.dataset.attackBonus = String(activeStats.attackBonus);
            game.spellSelect.dataset.spellcastingModifier = String(activeStats.modifier);
          }
          renderSpellDetails();
          updateSpellSlotOptions();
          document.querySelector("#game-spell-cast-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        actions.append(choose);
        row.append(copy, actions);
        section.append(row);
      }
      game.spellbookList.append(section);
    }
    if (!game.spellbookList.children.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = limits.available
        ? "Nenhuma magia conhecida ou preparada corresponde à busca. Adicione ou troque magias na edição do personagem."
        : "As magias desta classe ainda não estão disponíveis neste nível.";
      game.spellbookList.append(empty);
    }
  }

  function renderSpellCasting(character) {
    const characterClass = catalogs.classes.find((entry) => entry.id === character.classId);
    const subclass = catalogs.subclasses.find((entry) => entry.id === character.subclassId);
    const bonusCantripChoices = Array.isArray(subclass?.bonusCantripChoices)
      ? subclass.bonusCantripChoices
      : Object.entries(subclass?.bonusCantripChoices || {}).map(([id, choice]) => ({ id, ...choice }));
    const selectedBonusCantripChoices = bonusCantripChoices.filter((choice) => {
      const selected = character.subclassFeatureChoices?.["bonus-cantrip:" + choice.id];
      return Array.isArray(selected) ? selected.length > 0 : Boolean(selected);
    });
    const selectedBonusCantrips = selectedBonusCantripChoices.flatMap((choice) => {
      const selected = character.subclassFeatureChoices?.["bonus-cantrip:" + choice.id];
      return Array.isArray(selected) ? selected : selected ? [selected] : [];
    });
    const bonusCantripAbility = selectedBonusCantripChoices
      .find((choice) => Number(character.level || 1) >= Number(choice.level || 1) && choice.spellcastingAbility) || null;
    const classStats = getSpellcastingStats(character, characterClass, subclass) ||
      (bonusCantripAbility && characterClass
        ? getSpellcastingStats(character, {
            ...characterClass,
            spellcasting: {
              ...(characterClass.spellcasting || {}),
              ability: bonusCantripAbility.spellcastingAbility,
              abilityLabel: bonusCantripAbility.spellcastingAbilityLabel || bonusCantripAbility.spellcastingAbility
            }
          }, subclass)
        : null);
    const racialSpellIds = new Set(getCharacterRacialSpellIds(character));
    const stats = classStats || (racialSpellIds.size ? getRacialSpellcastingStats(character) : null);
    const arcanumSpellIds = characterClass?.id === "warlock"
      ? Object.values(character.mysticArcanum || {}).filter(Boolean)
      : [];
    const regularSpellCatalog = stats ? getSpellsForCharacter(catalogs.spells, character, subclass) : [];
    spellCatalogForCharacter = stats
      ? [...new Map([
          ...regularSpellCatalog,
          ...catalogs.spells.filter((spell) => arcanumSpellIds.includes(spell.id))
        ].map((spell) => [spell.id, spell])).values()]
      : [];
    const selection = getCharacterSpellSelection(character);
    const alwaysPrepared = [...getAlwaysPreparedSpellIds(subclass, character.level), ...racialSpellIds];
    const bonusCantrips = subclass?.bonusCantripIds || [];
    const classRule = characterClass?.spellcasting?.ritualCasting;
    const spellRule = getCharacterSpellRule(catalogs.spellcastingRules, character);
    const limits = getSpellSelectionLimits(spellRule, character);
    const wizardRitualIds = classRule?.access === "spellbook"
      ? spellCatalogForCharacter.filter(spell => spell.ritual && selection.spellbookSpellIds.includes(spell.id)).map(spell => spell.id)
      : [];
    const castableIds = new Set([
      ...selection.cantripIds,
      ...bonusCantrips,
      ...selectedBonusCantrips,
      ...(limits.mode === "known" ? selection.knownSpellIds : []),
      ...(limits.mode === "prepared" || limits.mode === "spellbook" ? selection.preparedSpellIds : []),
      ...alwaysPrepared,
      ...arcanumSpellIds,
      ...wizardRitualIds
    ]);
    availableSpellsForCharacter = spellCatalogForCharacter.filter(spell => castableIds.has(spell.id));
    game.spellcastingPanel.hidden = !stats && !game.magicFeatureList.children.length;
    const spellSearchField = document.querySelector("#game-spell-search-field");
    const spellCastingControls = document.querySelector("#game-spell-casting-controls");
    if (spellSearchField) spellSearchField.hidden = !stats;
    if (spellCastingControls) spellCastingControls.hidden = !stats;
    game.spellSelect.disabled = !stats || availableSpellsForCharacter.length === 0;
    game.spellCast.disabled = true;
    game.spellSlotSelect.disabled = true;
    game.spellRitual.checked = false;
    game.spellRitual.disabled = true;
    if (!stats) {
      game.spellTargetControls.hidden = true;
      game.spellcastingStats.textContent = "Esta classe não possui atributo de conjuração cadastrado.";
      availableSpellsForCharacter = [];
      spellCatalogForCharacter = [];
      game.spellDetail.textContent = "A conjuração será exibida quando a classe ou subclasse possuir uma lista cadastrada.";
      game.spellSelectionSummary.textContent = "Este personagem não possui magias de classe; os poderes ativos aparecem abaixo quando disponíveis."; 
      game.spellbookList.replaceChildren();
      return;
    }

    const rule = spellRule;
    game.spellcastingStats.textContent =
      stats.abilityLabel + " " + stats.score + " (" + stats.modifierLabel + ") · CD " + stats.saveDc + " · Ataque mágico " + stats.attackBonusLabel;
    game.spellSelect.dataset.saveDc = String(stats.saveDc);
    game.spellSelect.dataset.attackBonus = String(stats.attackBonus);
    game.spellSelect.dataset.spellcastingModifier = String(stats.modifier);
    if (!limits.available && racialSpellIds.size === 0 && selectedBonusCantrips.length === 0) {
      game.spellSelectionSummary.textContent = "A classe recebe conjuração a partir do nível " + (rule?.availableAt || 1) + ".";
      game.spellbookList.replaceChildren();
    } else {
      renderSpellManagement(character);
    }

    const levels = [...new Set(availableSpellsForCharacter.map(spell => spell.level))].sort((a, b) => a - b);
    const priorLevel = game.spellLevelFilter.value || "all";
    game.spellLevelFilter.replaceChildren();
    const allLevels = document.createElement("option");
    allLevels.value = "all";
    allLevels.textContent = "Todos os círculos";
    game.spellLevelFilter.append(allLevels);
    for (const level of levels) {
      const option = document.createElement("option");
      option.value = String(level);
      option.textContent = level === 0 ? "Truques" : level + "º círculo";
      game.spellLevelFilter.append(option);
    }
    game.spellLevelFilter.value = levels.includes(Number(priorLevel)) ? priorLevel : "all";

    const schools = [...new Set(availableSpellsForCharacter.map(spell => spell.school).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    const priorSchool = game.spellSchoolFilter.value || "all";
    game.spellSchoolFilter.replaceChildren();
    const allSchools = document.createElement("option");
    allSchools.value = "all";
    allSchools.textContent = "Todas as escolas";
    game.spellSchoolFilter.append(allSchools);
    for (const school of schools) {
      const option = document.createElement("option");
      option.value = school;
      option.textContent = school;
      game.spellSchoolFilter.append(option);
    }
    game.spellSchoolFilter.value = schools.includes(priorSchool) ? priorSchool : "all";
    renderSpellOptions();
  }

  function updateSpellSlotOptions() {
    const character = findCharacter(selectedCharacterId);
    const spell = catalogs.spells.find((entry) => entry.id === game.spellSelect.value);
    const previousLevel = game.spellSlotSelect.value;
    game.spellSlotSelect.replaceChildren();
    game.spellCast.disabled = true;
    if (!character || !spell) {
      game.spellSlotSelect.disabled = true;
      renderSpellDetails();
      return;
    }
    const ritualAccess = getSpellRitualAccess(spell, character);
    const useRitual = spell.level > 0 && game.spellRitual.checked && ritualAccess.allowed;
    if (useRitual) {
      const option = document.createElement("option");
      option.value = "0";
      option.textContent = "Lançamento ritual — não gasta espaço";
      game.spellSlotSelect.append(option);
      game.spellSlotSelect.disabled = true;
      game.spellCast.disabled = false;
      renderSpellDetails();
      return;
    }
    if (spell.level === 0) {
      const option = document.createElement("option");
      option.value = "0";
      option.textContent = "Truque — não gasta espaço";
      game.spellSlotSelect.append(option);
      game.spellSlotSelect.disabled = true;
      game.spellCast.disabled = false;
      renderSpellDetails();
      return;
    }
    const arcanumTier = Object.entries(character.mysticArcanum || {}).find(([tier, spellId]) =>
      spellId === spell.id && Number(tier) === Number(spell.level)
    );
    if (arcanumTier) {
      const alreadySpent = Boolean(character.mysticArcanumSpent?.[arcanumTier[0]]);
      const option = document.createElement("option");
      option.value = "mystic-arcanum";
      option.textContent = alreadySpent
        ? "Arcano Místico · uso gasto (recupera no descanso longo)"
        : "Arcano Místico · conjurar sem gastar espaço (1 uso/descanso longo)";
      game.spellSlotSelect.append(option);
      game.spellSlotSelect.value = "mystic-arcanum";
      game.spellSlotSelect.disabled = true;
      game.spellCast.disabled = alreadySpent;
      renderSpellDetails();
      return;
    }
    const racialGrant = getCharacterRacialSpellResource(character, spell.id);
    const racialRemaining = racialGrant?.state?.remaining || 0;
    if (racialGrant && racialRemaining > 0) {
      const option = document.createElement("option");
      option.value = "racial-free";
      option.textContent = "Legado racial · conjuração gratuita (1 uso restante)";
      game.spellSlotSelect.append(option);
    }
    const available = getAvailableSpellSlotLevels(spell, character.spellSlots);
    for (const level of available) {
      const option = document.createElement("option");
      option.value = String(level);
      option.textContent = "Espaço de " + level + "º círculo · " + (character.spellSlots.max[level] - (character.spellSlots.spent?.[level] || 0)) + " disponível(is)";
      game.spellSlotSelect.append(option);
    }
    if (!available.length && !racialGrant?.state?.remaining) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Sem espaços disponíveis para esta magia";
      game.spellSlotSelect.append(option);
    }
    const racialFreeAvailable = Boolean(racialGrant?.state?.remaining);
    game.spellSlotSelect.disabled = available.length === 0 && !racialFreeAvailable;
    game.spellCast.disabled = available.length === 0 && !racialFreeAvailable;
    game.spellSlotSelect.value = previousLevel === "racial-free" && racialFreeAvailable
      ? "racial-free"
      : racialFreeAvailable
        ? "racial-free"
        : String(available[0] || "");
    renderSpellDetails();
  }

  function castSelectedSpell(options = {}) {
    const character = findCharacter(selectedCharacterId);
    const spell = catalogs.spells.find((entry) => entry.id === game.spellSelect.value);
    if (!character || !spell) return;
    const ritualInfo = getSpellRitualAccess(spell, character);
    const useRitual = spell.level > 0 && game.spellRitual.checked && ritualInfo.allowed;
    const useRacialFree = spell.level > 0 && game.spellSlotSelect.value === "racial-free";
    const arcanumTier = Object.entries(character.mysticArcanum || {}).find(([tier, spellId]) =>
      spellId === spell.id && Number(tier) === Number(spell.level)
    );
    const useMysticArcanum = spell.level > 0 && game.spellSlotSelect.value === "mystic-arcanum" && Boolean(arcanumTier);
    const storedItem = options.storedItemId
      ? character.spellStoringItem?.itemInstanceId === options.storedItemId ? character.spellStoringItem : null
      : null;
    const useStoredItem = Boolean(storedItem);
    const slotLevel = spell.level === 0 || useRitual || useRacialFree || useStoredItem || useMysticArcanum ? 0 : Number(game.spellSlotSelect.value);
    if (useMysticArcanum && character.mysticArcanumSpent?.[arcanumTier[0]]) {
      game.spellCastResult.textContent = "O uso deste Arcano Místico já foi gasto. Ele retorna após um descanso longo.";
      game.spellCastResult.className = "result-line error";
      return;
    }
    if (useStoredItem && (!storedItem.remaining || storedItem.spellId !== spell.id)) {
      game.spellCastResult.textContent = "O item não tem cargas restantes para esta magia.";
      game.spellCastResult.className = "result-line error";
      return;
    }
    if (spell.level > 0 && !useRitual && !useRacialFree && !useStoredItem && !useMysticArcanum && (!Number.isInteger(slotLevel) || slotLevel < spell.level)) {
      game.spellCastResult.textContent = "Escolha um espaço de nível adequado.";
      return;
    }
    if (spell.attackType && !game.spellTargetAC.value.trim()) {
      game.spellCastResult.textContent = "Informe a CA do alvo para comparar a jogada de ataque mágico.";
      game.spellCastResult.className = "result-line error";
      return;
    }
    if (spell.id === "mage-armor") {
      const wearingArmor = (character.inventory || []).some((entry) => {
        if (!entry.equipped) return false;
        const item = getEquipmentItem(entry.itemId) || entry.snapshot || entry;
        return item?.category === "armor";
      });
      if (wearingArmor) {
        game.spellCastResult.textContent = "Armadura Arcana só pode ser conjurada em uma criatura que não esteja usando armadura. Um escudo é permitido.";
        game.spellCastResult.className = "result-line error";
        return;
      }
    }
    try {
      const modifier = Number(game.spellSelect.dataset.spellcastingModifier || 0);
      const saveDc = Number(game.spellSelect.dataset.saveDc || 0);
      const spellTargetName = game.attackTargetName?.value.trim() || "";
      if (spell.id === "hex" && !spellTargetName) {
        throw new Error("Informe o nome da criatura que está sendo amaldiçoada por Bruxaria antes de conjurar a magia.");
      }
      const spellCurse = getHexbladeCurseBonuses(character, spellTargetName);
      const spellCurseDamage = spellCurse.active ? spellCurse.damageBonus : 0;
      const activeShroud = (character.activeRacialEffects || []).find((effect) =>
        effect.featureId === "aasimar-necrotic-shroud" &&
        !effect.usedThisTurn &&
        (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
      );
      const shroudBonus = activeShroud ? Number(character.level || 1) : 0;
      let shroudApplied = false;
      let curseDamageApplied = false;
      let updated = character;
      let racialGrant = null;
      if (useStoredItem) {
        updated = {
          ...character,
          spellStoringItem: {
            ...storedItem,
            remaining: Math.max(0,Number(storedItem.remaining||0)-1)
          }
        };
      } else if (useMysticArcanum) {
        updated = {
          ...character,
          mysticArcanumSpent: {
            ...(character.mysticArcanumSpent || {}),
            [arcanumTier[0]]: true
          }
        };
      } else if (useRacialFree) {
        racialGrant = getCharacterRacialSpellResource(character, spell.id);
        if (!racialGrant?.state?.remaining) throw new Error("O uso gratuito desta magia racial já foi gasto até o próximo descanso longo.");
        const prepared = {
          ...character,
          resourceState: getResourceStateForCharacter(character, racialGrant.definitions)
        };
        updated = spendResource(prepared, racialGrant.key, 1, racialGrant.definitions);
      } else if (slotLevel > 0) {
        updated = spendSpellSlot(updated, slotLevel);
      }
      const lines = [
        spell.name + " lançada" +
          (useStoredItem ? " pelo Item Armazenador de Magia (carga do objeto; sem gastar espaço)." :
           useRitual ? " como ritual (+10 minutos, sem gastar espaço)." :
           useRacialFree ? " pelo legado racial, sem gastar espaço de magia." :
           useMysticArcanum ? " pelo Arcano Místico, sem gastar espaço (1 uso por descanso longo)." :
           slotLevel ? " usando espaço de " + slotLevel + "º círculo." : " como truque.")
      ];
      const startedAt = new Date();
      if (spell.id === "mage-armor") {
        updated = {
          ...updated,
          activeSpellEffects: [
            ...(updated.activeSpellEffects || []).filter((effect) => effect.spellId !== "mage-armor"),
            { spellId: "mage-armor", spellName: spell.name, startedAt: startedAt.toISOString(),
              expiresAt: new Date(startedAt.getTime() + 8 * 60 * 60 * 1000).toISOString() }
          ]
        };
        lines.push("Efeito aplicado: CA base 13 + modificador de Destreza por 8 horas. O escudo continua permitido; vestir armadura encerra a proteção.");
      }
      if (spell.id === "crownofstars") {
        const motes = 7 + Math.max(0, slotLevel - 7) * 2;
        updated = {
          ...updated,
          activeSpellEffects: [
            ...(updated.activeSpellEffects || []).filter((effect) => effect.spellId !== "crownofstars"),
            { spellId: "crownofstars", spellName: spell.name, remainingMotes: motes, totalMotes: motes,
              startedAt: startedAt.toISOString(), expiresAt: new Date(startedAt.getTime() + 60 * 60 * 1000).toISOString() }
          ]
        };
        lines.push("Sete estrelas começam a orbitar por 1 hora (mais 2 estrelas por círculo acima do 7º). Cada estrela é lançada depois como ação bônus: ataque mágico à distância; 4d12 de dano radiante em acerto. A estrela é consumida mesmo se errar. Use o controle de efeito ativo na seção de CA para arremessar.");
      }
      let critical = false;
      let attackHit = true;
      const isEldritchBlast = spell.id === "eldritch-blast";
      if (isEldritchBlast) {
        const targetAC = Number(game.spellTargetAC.value);
        const attackBonus = Number(game.spellSelect.dataset.attackBonus || 0);
        const characterLevel = Number(character.level || 1);
        const rayCount = characterLevel >= 17 ? 4 : characterLevel >= 11 ? 3 : characterLevel >= 5 ? 2 : 1;
        const invocationIds = new Set([
          ...(character.invocationIds || []),
          ...getKnownWarlockInvocationIds(character.advancementChoices || {})
        ]);
        const agonizing = invocationIds.has("warlock-invocation-agonizing-blast");
        const charismaDamageModifier = getAbilityModifier(Number(character.abilityScores?.charisma ?? 10));
        let hits = 0;
        let damageTotal = 0;
        for (let ray = 1; ray <= rayCount; ray++) {
          const attack = rollAttack({
            attackBonus, targetAC, mode: getRollMode(),
            criticalThreshold: spellCurse.criticalThreshold
          });
          const hit = attack.hit === true;
          lines.push("Raio " + ray + "/" + rayCount + ": d20 [" + attack.rolls.join(", ") + "] + " +
            attackBonus + " = " + attack.total + " contra CA " + targetAC + ": " +
            (hit ? (attack.critical ? "ACERTO CRÍTICO" : "ACERTO") : "ERRO") + ".");
          if (!hit) continue;
          hits += 1;
          const perRayModifier = (agonizing ? charismaDamageModifier : 0) + spellCurseDamage;
          const damage = rollDamageFormula("1d10", {
            modifier: perRayModifier,
            critical: attack.critical
          });
          damageTotal += damage.total;
          lines.push("Dano do raio: " + (attack.critical ? "2d10" : "1d10") +
            (agonizing ? " + Carisma (" + formatModifier(charismaDamageModifier) + ")" : "") +
            (spellCurseDamage ? " + Maldição da Lâmina (" + spellCurseDamage + ")" : "") +
            " → [" + damage.rolls.map((item) => item.rolls.join(", ")).join(" + ") + "]" +
            (damage.modifier ? " + " + damage.modifier : "") + " = " + damage.total + " de força.");
        }
        attackHit = hits > 0;
        critical = false;
        if (hits > 0 && shroudBonus > 0) {
          damageTotal += shroudBonus;
          shroudApplied = true;
          lines.push("Manto Necrótico: +" + shroudBonus + " de dano necrótico adicional a um dos alvos atingidos (uma vez neste turno).");
          updated = {
            ...updated,
            activeRacialEffects: (updated.activeRacialEffects || []).map((effect) =>
              effect.featureId === "aasimar-necrotic-shroud"
                ? { ...effect, usedThisTurn: true }
                : effect
            )
          };
        }
        lines.push("Rajada Mística: " + hits + " de " + rayCount + " raio(s) acertaram; dano total causado: " + damageTotal + ".");
      } else if (spell.attackType) {
        const targetAC = Number(game.spellTargetAC.value);
        const attackBonus = Number(game.spellSelect.dataset.attackBonus || 0);
        const attack = rollAttack({
          attackBonus, targetAC, mode: getRollMode(),
          criticalThreshold: spellCurse.criticalThreshold
        });
        critical = attack.critical;
        attackHit = attack.hit === true;
        lines.push("Ataque mágico: d20 [" + attack.rolls.join(", ") + "] " +
          (attackBonus >= 0 ? "+" : "−") + " " + Math.abs(attackBonus) + " = " + attack.total +
          " contra CA " + targetAC + ": " + (attackHit ? (critical ? "ACERTO CRÍTICO" : "ACERTO") : "ERRO") + ".");
      }

      let savePassed = false;
      let manualSaveResolution = false;
      if (spell.savingThrow) {
        const saveLabels = { strength: "Força", dexterity: "Destreza", constitution: "Constituição", intelligence: "Inteligência", wisdom: "Sabedoria", charisma: "Carisma" };
        savePassed = game.spellSaveOutcome.value === "success";
        manualSaveResolution = spell.savingThrowSuccess === "other";
        lines.push("Teste de resistência do alvo: " + (saveLabels[spell.savingThrow] || spell.savingThrow) +
          " contra CD " + saveDc + ". Resultado informado: " + (savePassed ? "SUCESSO" : "FALHA") + ".");
      }

      if (spell.concentration && (!spell.attackType || attackHit)) {
        updated = {
          ...updated,
          concentration: {
            spellId: spell.id,
            spellName: spell.name,
            duration: spell.concentrationDuration || spell.duration || "até terminar",
            targetName: spell.id === "hex" ? spellTargetName : "",
            startedAt: new Date().toISOString()
          }
        };
        lines.push("Você mantém concentração nesta magia; lançar outra magia de concentração substitui esta.");
      } else if (spell.attackType && attackHit === false) {
        lines.push("Nenhum dano rolado porque o ataque errou; a concentração desta magia não foi iniciada.");
      }

      const plans = getSpellEffectPlans(spell, useRacialFree || useStoredItem || useMysticArcanum ? spell.level : slotLevel, character.level, modifier);
      let rolledTemporaryHp = null;
      if (!isEldritchBlast && !spell.damageTrigger && (!spell.attackType || attackHit)) {
        if (plans.length) {
          for (const plan of plans) {
            if (manualSaveResolution) {
              lines.push("Dano/efeito de " + plan.type + " requer resolução manual para este tipo de resistência.");
              continue;
            }
            let total = plan.flat !== null && plan.flat !== undefined ? Number(plan.flat) : 0;
            const rolls = [];
            if (plan.dice?.length) {
              for (const term of plan.dice) {
                const count = term.count * (critical && plan.kind === "damage" ? 2 : 1);
                const rolled = rollDice({ count, sides: term.sides, modifier: term.modifier });
                total += rolled.total;
                rolls.push(count + "d" + term.sides + " [" + rolled.rolls.join(", ") + "]");
              }
            }
            const typeLabel = plan.kind === "healing" ? "Cura" :
              plan.kind === "temporaryHp" ? "PV temporários" : "Dano " + plan.type;
            if (savePassed && spell.savingThrowSuccess === "half") total = Math.floor(total / 2);
            if (savePassed && spell.savingThrowSuccess === "none") total = 0;
            if (savePassed && spell.savingThrowSuccess === "other") continue;
            if (plan.kind === "damage" && spellCurseDamage > 0 && !curseDamageApplied) {
              total += spellCurseDamage;
              curseDamageApplied = true;
              lines.push("Maldição da Lâmina Maldita: +" + spellCurseDamage + " de dano contra " +
                (spellTargetName || "o alvo amaldiçoado") + ".");
            }
            if (plan.kind === "damage" && shroudBonus > 0 && !shroudApplied) {
              total += shroudBonus;
              shroudApplied = true;
              lines.push("Manto Necrótico: +" + shroudBonus + " de dano necrótico adicional a um único alvo atingido (uma vez neste turno).");
              updated = {
                ...updated,
                activeRacialEffects: (updated.activeRacialEffects || []).map((effect) =>
                  effect.featureId === "aasimar-necrotic-shroud"
                    ? { ...effect, usedThisTurn: true }
                    : effect
                )
              };
            }
            if (plan.kind === "healing") game.healingAmount.value = String(total);
            if (plan.kind === "temporaryHp") rolledTemporaryHp = total;
            lines.push(typeLabel + ": " + plan.formula + (critical ? " (crítico; dados dobrados)" : "") +
              " → " + (rolls.length ? rolls.join(" + ") : "valor fixo") + " = " + total +
              (plan.kind === "temporaryHp" ? ". Revise o valor no campo PV temporários e pressione 'Atualizar PV temporários'; eles não se acumulam." :
                savePassed && spell.savingThrowSuccess === "half" ? " (metade pelo sucesso na resistência)." : "."));
          }
        } else {
          lines.push(spell.description || "Magia sem rolagem automática cadastrada.");
        }
      }
      if (spell.damageTrigger && !isEldritchBlast) {
        lines.push("Esta magia prepara um efeito de dano que acontece depois, não no momento da conjuração. Consulte a descrição e o gatilho para aplicar a rolagem quando a condição ocorrer.");
      }
      if (spell.savingThrowSuccess === "other" && spell.savingThrow) {
        lines.push("A condição de sucesso desta magia tem efeito especial; consulte a descrição e resolva manualmente.");
      }
      if (spell.areaOfEffect) lines.push("Área: " + spell.areaOfEffect.type + ", " + spell.areaOfEffect.sizeMeters + " m.");
      if (persistCharacter(updated)) {
        if (rolledTemporaryHp !== null) game.temporaryHpInput.value = String(rolledTemporaryHp);
        game.spellCastResult.textContent = lines.join(" ");
        game.spellCastResult.className = "result-line";
      }
    } catch (error) {
      game.spellCastResult.textContent = error.message || "Não foi possível lançar a magia.";
      game.spellCastResult.className = "result-line error";
    }
  }

  function useStoredSpellItem(entry) {
    const character=findCharacter(selectedCharacterId);
    const stored=character?.spellStoringItem;
    if(!character || !stored || stored.itemInstanceId!==entry.instanceId || Number(stored.remaining||0)<=0) return;
    const spell=catalogs.spells.find(item=>item.id===stored.spellId);
    if(!spell) return;
    if(![...game.spellSelect.options].some(option=>option.value===spell.id)){
      const option=document.createElement("option");
      option.value=spell.id;option.textContent=spell.name+" · Item Armazenador";
      game.spellSelect.append(option);
    }
    game.spellSelect.value=spell.id;
    game.spellRitual.checked=false;
    game.spellSlotSelect.value=String(spell.level);
    castSelectedSpell({storedItemId:entry.instanceId});
  }

  function renderCharacterSkillBonuses(character) {
    game.skillList.replaceChildren();
    const characterClass = getSelectedCharacterClass(character);
    const subclass = getSelectedCharacterSubclass(character);
    const bonusProficiencies = subclass?.bonusProficiencies || {};
    const armor = [...(characterClass?.armorProficiencies || []), ...(bonusProficiencies.armor || [])];
    const weapons = [...(characterClass?.weaponProficiencies || []), ...(bonusProficiencies.weapons || [])];
    const tools = [...(characterClass?.toolProficiencies || []), ...(bonusProficiencies.tools || [])];
    if (bonusProficiencies.shields && !armor.some((item) => /escudos?/i.test(item))) armor.push("Escudos");
    const background = catalogs.backgrounds.find((entry) => entry.id === character.backgroundId);
    const race = catalogs.races.find((entry) => entry.id === character.raceId);
    const subrace = catalogs.subraces.find((entry) => entry.id === character.subraceId);
    const featureIds = new Set(getRacialFeatureIds(race, subrace));
    const racialSkills = catalogs.features
      .filter((feature) => featureIds.has(feature.id))
      .flatMap((feature) => feature.effects?.skillProficiencies || []);
    const subclassSkillChoices = (subclass?.skillChoices || []).filter((choice) => (choice.level || 1) <= Number(character.level));
    const subclassSkills = subclassSkillChoices.flatMap((choice) => character.skillSelections?.subclassSkills?.[choice.id] || []);
    const proficient = new Set([
      ...(background?.skillProficiencies || []),
      ...racialSkills,
      ...(character.skillSelections?.classSkills || []),
      ...(character.skillSelections?.raceSkills || []),
      ...subclassSkills
    ]);
    const subclassExpertise = subclassSkillChoices.filter((choice) => choice.expertise)
      .flatMap((choice) => character.skillSelections?.subclassSkills?.[choice.id] || []);
    const expertise = new Set([
      ...Object.values(character.skillSelections?.expertise || {}).filter(Array.isArray).flat(),
      ...subclassExpertise
    ]);
    const savingThrows = (characterClass?.savingThrowProficiencyLabels || characterClass?.savingThrowProficiencies || []).join(" e ");
    game.proficiencySummary.textContent = [
      "Testes de resistência: " + (savingThrows || "não cadastrados"),
      "Armaduras e escudos: " + (armor.join(", ") || "nenhum"),
      "Armas: " + (weapons.join(", ") || "nenhuma"),
      "Ferramentas: " + (tools.join(", ") || "nenhuma")
    ].join(" · ");
    const level = Number(character.level);
    const proficiencyBonus = Number.isInteger(character.proficiencyBonus)
      ? character.proficiencyBonus
      : (Number.isInteger(level) && level >= 1 && level <= 20 ? getProficiencyBonus(level) : 0);
    const abilityScores = character.abilityScores || {};
    for (const skill of catalogs.skills) {
      const score = Number(abilityScores[skill.ability]);
      const abilityModifier = isValidAbilityScore(score) ? getAbilityModifier(score) : 0;
      const isProficient = proficient.has(skill.id);
      const isExpert = expertise.has(skill.id);
      const total = abilityModifier + (isExpert ? proficiencyBonus * 2 : isProficient ? proficiencyBonus : 0);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "skill-bonus-card skill-roll-button";
      card.title = "Rolar teste de " + skill.name;
      const name = document.createElement("strong");
      name.textContent = skill.name;
      const ability = document.createElement("small");
      const labels = { strength: "FOR", dexterity: "DES", constitution: "CON", intelligence: "INT", wisdom: "SAB", charisma: "CAR" };
      ability.textContent = labels[skill.ability] || "";
      const bonus = document.createElement("output");
      bonus.textContent = formatModifier(total);
      const status = document.createElement("span");
      status.textContent = isExpert ? "Especialização" : isProficient ? "Proficiência" : "Sem proficiência";
      status.className = isExpert ? "skill-status expert" : isProficient ? "skill-status proficient" : "skill-status";
      card.append(name, ability, bonus, status);
      card.addEventListener("click", () => {
        const dc = getCheckDC();
        if (Number.isNaN(dc)) {
          game.checkResult.textContent = "Informe uma CD inteira entre 0 e 100 ou deixe o campo vazio.";
          game.checkResult.className = "result-line error";
          return;
        }
        const result = rollD20Test({ modifier: total, mode: getRollMode(), dc });
        game.checkResult.textContent = formatTestResult("Teste de " + skill.name, result) +
          (isExpert ? " (Especialização)" : isProficient ? " (Proficiência)" : "");
        game.checkResult.className = "result-line";
        game.diceResult.textContent = game.checkResult.textContent;
      });
      game.skillList.append(card);
    }
  }


  function getMonkEquipmentRestrictions(character) {
    const equipped = (character?.inventory || []).filter((entry) => entry.equipped);
    const items = equipped.map((entry) => getEquipmentItem(entry.itemId) || entry.snapshot || entry);
    return {
      wearingArmor: items.some((item) => item?.category === "armor"),
      wieldingShield: items.some((item) => item?.category === "shield")
    };
  }

  function getMonkUnarmedAttackProfile(character) {
    const level = Number(character?.level || 1);
    const restrictions = getMonkEquipmentRestrictions(character);
    const kenseiIds = new Set(character?.monkKenseiWeaponIds || []);
    const equippedWeapons = (character?.inventory || []).filter((entry) => entry.equipped &&
      (getEquipmentItem(entry.itemId) || entry.snapshot || entry).category === "weapon");
    const onlyMonkWeapons = equippedWeapons.every((entry) => {
      const item = getEquipmentItem(entry.itemId) || entry.snapshot || entry;
      const properties = (item.properties || []).map((value) =>
        String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      );
      return kenseiIds.has(item.id) || item.id === "shortsword" ||
        (item.attackType === "melee" && item.weaponGroup === "simple" &&
          !properties.includes("duas maos") && !properties.includes("pesada"));
    });
    const martialArtsActive = !restrictions.wearingArmor && !restrictions.wieldingShield && onlyMonkWeapons;
    const effectIsActive = (effect) => !effect.expiresAt || Date.parse(effect.expiresAt) > Date.now();
    const astralArmsActive = (character?.monkActiveEffects || []).some((effect) =>
      effectIsActive(effect) && (effect.id === "astral-arms" || effect.id === "astral-awakened")
    );
    const dragonDamageTypes = ["ácido", "frio", "fogo", "elétrico", "veneno"];
    const dragonDamageType = dragonDamageTypes.includes(character?.monkDragonDamageType)
      ? character.monkDragonDamageType
      : "contundente";
    return {
      name: astralArmsActive ? "Golpe desarmado · Braços Astrais" : "Golpe desarmado",
      ability: astralArmsActive ? "wisdom" : martialArtsActive ? "dexterity" : "strength",
      proficient: true,
      damageFormula: martialArtsActive ? getMartialArtsDie(level) + " + MOD" : "1 + MOD",
      attackType: "melee",
      damageType: astralArmsActive ? "força" :
        (character?.monkActiveEffects || []).some((effect) => effect.id === "fangs-fire-snake" && effectIsActive(effect))
          ? "fogo" :
        character?.subclassId === "ascendant-dragon" && dragonDamageTypes.includes(character?.monkDragonDamageType)
          ? dragonDamageType : "contundente",
      astralArmsActive,
      itemInstanceId: "",
      flatAttackBonus: 0,
      flatDamageBonus: 0,
      martialArtsActive
    };
  }

  function getMonkKiStatus(character) {
    const definitions = getCharacterResourceDefinitions(character);
    const definition = definitions.find((entry) => entry.kind === "class" && entry.resource.id === "ki");
    if (!definition) return { definition: null, state: null, definitions };
    const state = getResourceStateForCharacter(character, definitions);
    return { definition, state: state[definition.key] || null, definitions };
  }

  function performMonkBonusAttackSequence(count, label, kiCost = 0, options = {}) {
    const character = findCharacter(selectedCharacterId);
    if (!character || character.classId !== "monk") return;
    const targetACValue = game.attackAC.value.trim();
    const targetAC = targetACValue ? Number(targetACValue) : null;
    if (targetAC !== null && (!Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100)) {
      game.attackResult.textContent = "Informe uma CA válida entre 0 e 100.";
      game.attackResult.className = "result-line error";
      return;
    }
    const profile = options.useCurrentWeapon ? getAttackProfile() : getMonkUnarmedAttackProfile(character);
    const abilityModifier = getAbilityModifier(Number(character.abilityScores?.[profile.ability] ?? 10));
    const proficiency = profile.proficient ? Number(character.proficiencyBonus || getProficiencyBonus(character.level)) : 0;
    const attackBonus = abilityModifier + proficiency + Number(profile.flatAttackBonus || 0);
    const targetName = game.attackTargetName?.value.trim() || "";
    const targetNames = Array.isArray(options.targetNames) ? options.targetNames.map((name) => String(name || "").trim()) : [];
    if (options.requireDifferentTargets &&
        (targetNames.length !== count || targetNames.some((name) => !name) || new Set(targetNames.map((name) => name.toLocaleLowerCase("pt-BR"))).size !== count)) {
      game.restResult.textContent = "Frenesi Embriagado exige um alvo diferente e identificado para cada ataque.";
      game.restResult.className = "result-line error";
      return;
    }
    const shadowStepReady = (character.monkActiveEffects || []).some((effect) => effect.id === "shadow-step-advantage");
    const healingStrikes = character.subclassId === "mercy"
      ? Math.max(0, Math.min(Number(character.level || 1), count, Number(options.healingStrikes || 0)))
      : 0;
    const healingRolls = Array.from({ length: healingStrikes }, () =>
      rollDice({ count: 1, sides: Number(getMartialArtsDie(Number(character.level || 1)).slice(2)), modifier: getAbilityModifier(Number(character.abilityScores?.wisdom ?? 10)) })
    );
    const healingTotal = healingRolls.reduce((sum, roll) => sum + Math.max(1, roll.total), 0);
    const attackCount = count - healingStrikes;
    const attacks = Array.from({ length: attackCount }, (_, index) => {
      const rollMode = index === 0 && shadowStepReady ? "advantage" : getRollMode();
      return {
        ...rollAttack({ attackBonus, targetAC, mode: rollMode }),
        rollMode,
        targetName: targetNames[index] || targetName
      };
    });
    const hitCount = attacks.filter((attack) => attack.hit === true).length;
    const allMissed = attacks.length > 0 && attacks.every((attack) => attack.hit === false);
    const hit = attacks.length === 0 ? null : hitCount > 0 ? true : allMissed ? false : null;
    const flurryTechniqueResults = options.flurryTechnique && ["prone", "push", "no-reactions"].includes(options.flurryTechnique)
      ? attacks.filter((attack) => attack.hit === true).map((attack) => {
          if (options.flurryTechnique === "no-reactions") {
            return (attack.targetName || "Alvo") + ": não pode usar reações até o fim do próximo turno.";
          }
          const saveAbility = options.flurryTechnique === "prone" ? "Destreza" : "Força";
          const save = rollD20Test({
            modifier: Number(options.flurrySaveModifier || 0),
            dc: getKiSaveDC(character),
            mode: "normal"
          });
          const effect = options.flurryTechnique === "prone"
            ? (save.success ? "evita cair" : "cai no chão")
            : (save.success ? "evita ser empurrado" : "é empurrado até 4,5 m");
          return (attack.targetName || "Alvo") + ": resistência de " + saveAbility + " " +
            save.total + " contra CD " + getKiSaveDC(character) + " — " + effect + ".";
        })
      : [];
    const summary = label + " · " + attackCount + " ataque(s)" +
      (healingStrikes ? " · " + healingStrikes + " Mão(s) da Cura: +" + healingTotal + " PV em " +
        (options.healingTargetName || "alvo tocado") : "") + ": " +
      attacks.map((attack, index) =>
        "Ataque " + (index + 1) + (attack.targetName ? " vs. " + attack.targetName : "") +
        ": d20 [" + attack.rolls.join(", ") + "] + " + attackBonus +
        " = " + attack.total + (targetAC === null ? " (compare com a CA)" :
          " contra CA " + targetAC + ": " + (attack.critical ? "crítico" : attack.hit ? "acerto" : "erro"))
      ).join(" | ") + (shadowStepReady ? " · vantagem do Passo das Sombras no primeiro ataque" : "");
    const attackState = {
      name: label,
      ability: profile.ability,
      proficient: profile.proficient,
      attackBonus,
      targetAC,
      rollMode: attacks[0]?.rollMode || getRollMode(),
      natural: attacks[0]?.natural ?? null,
      rolls: attacks.flatMap((attack) => attack.rolls),
      total: attacks.map((attack) => attack.total).join(", "),
      hit,
      monkHealingOnly: attacks.length === 0 && healingStrikes > 0,
      critical: attacks.some((attack) => attack.critical),
      attacks: attacks.map((attack) => ({
        natural: attack.natural,
        rolls: attack.rolls,
        total: attack.total,
        hit: attack.hit,
        critical: attack.critical,
        rollMode: attack.rollMode,
        damageFormula: profile.damageFormula,
        targetName: attack.targetName
      })),
      damageFormula: profile.damageFormula,
      damageType: profile.damageType || "contundente",
      flatDamageBonus: Number(profile.flatDamageBonus || 0),
      itemInstanceId: profile.itemInstanceId || "",
      pactWeapon: Boolean(profile.pactWeapon),
      unarmedStrike: !options.useCurrentWeapon,
      attackType: profile.attackType || "melee",
      monkTurnNumber: Number(character.monkTurnNumber || 0),
      astralArmsAttack: Boolean(profile.astralArmsActive),
      targetName,
      targetNames,
      monkBonusAction: !options.reaction,
      reaction: Boolean(options.reaction),
      monkFlurryTechnique: options.flurryTechnique || null,
      monkFlurryTechniqueResults: flurryTechniqueResults,
      summary: summary + (flurryTechniqueResults.length ? " · " + flurryTechniqueResults.join(" | ") : "") +
        (options.flurryTechnique ? " · Técnica da Mão Aberta: " +
        ({ prone: "resistência de Destreza ou cair", push: "resistência de Força ou ser empurrado até 4,5 m", "no-reactions": "impedir reações sem resistência" }[options.flurryTechnique]) : "")
    };
    lastWeaponAttack = attackState;
    updateActiveCharacter((active) => {
      if (active.classId !== "monk") throw new Error("Esta técnica só pode ser usada por um Monge.");
      const turn = active.monkTurnState || {};
      if (options.requireAttackAction && !turn.attackActionUsed) {
        throw new Error("Use primeiro a ação Atacar neste turno.");
      }
      if (options.requireMartialArtsAttack && !active.lastAttack?.monkMartialArtsEligible) {
        throw new Error("A ação Atacar precisa incluir um golpe desarmado ou uma arma de monge para liberar este ataque bônus.");
      }
      if (!options.skipBonusActionValidation && !options.reaction && turn.bonusActionUsed) {
        throw new Error("Sua ação bônus já foi usada neste turno.");
      }
      if (options.reaction && turn.reactionUsed) {
        throw new Error("Sua reação já foi usada neste turno.");
      }
      let updated = active;
      if (kiCost > 0) {
        const freshDefinitions = getCharacterResourceDefinitions(active);
        const ki = freshDefinitions.find((entry) => entry.kind === "class" && entry.resource.id === "ki");
        if (!ki) throw new Error("Pontos de Ki não estão disponíveis para este personagem.");
        updated = spendResource({
          ...active,
          resourceState: getResourceStateForCharacter(active, freshDefinitions)
        }, ki.key, kiCost, freshDefinitions);
      }
      const effects = (updated.monkActiveEffects || []).filter((effect) =>
        effect.id !== "shadow-step-advantage" && effect.id !== "shadow-invisibility"
      );
      if (active.subclassId === "drunken-master" && active.level >= 3 && label === "Rajada de Golpes") {
        effects.push({
          id: "drunken-technique",
          name: "Técnica do Bêbado",
          description: "Após a Rajada de Golpes, recebe os benefícios de Desengajar e +3 m de deslocamento até o fim do turno.",
          duration: "turn"
        });
      }
      return {
        ...updated,
        lastAttack: attackState,
        ...(healingStrikes ? {
          monkLastFeatureResult: healingStrikes + " golpe(s) substituído(s) por Mão da Cura: " +
            healingRolls.map((roll) => roll.rolls[0] + " + " + getAbilityModifier(Number(active.abilityScores?.wisdom ?? 10))).join(" / ") +
            " = " + healingTotal + " PV para " + (options.healingTargetName || "o alvo tocado") + "."
        } : {}),
        monkTurnState: {
          ...turn,
          bonusActionUsed: options.reaction ? Boolean(turn.bonusActionUsed) : true,
          reactionUsed: options.reaction ? true : Boolean(turn.reactionUsed)
        },
        monkActiveEffects: effects
      };
    }, label + (kiCost ? ": " + kiCost + " ponto(s) de Ki gasto(s)." : " usado."));
  }

  function appendMonkFeatureControls(card, feature, character) {
    if (character?.classId !== "monk") return;
    const level = Number(character.level || 1);
    const addNote = (text) => {
      const note = document.createElement("p");
      note.className = "resource-rule-note";
      note.textContent = text;
      card.append(note);
    };
    const addButton = (text, handler, disabled = false) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-secondary";
      button.textContent = text;
      button.disabled = disabled;
      button.addEventListener("click", handler);
      card.append(button);
      return button;
    };

    if (feature.id === "monk-level-1") {
      const profile = getMonkUnarmedAttackProfile(character);
      const turn = character.monkTurnState || {};
      addNote("Dado de Artes Marciais: " + getMartialArtsDie(level) +
        (profile.martialArtsActive ? " · ataques desarmados podem usar Destreza." :
          " · Artes Marciais está suspensa enquanto você usa armadura ou escudo."));
      addButton("Ataque desarmado bônus · Artes Marciais", () =>
        performMonkBonusAttackSequence(1, "Ataque desarmado bônus", 0, { requireAttackAction: true, requireMartialArtsAttack: true }),
        !turn.attackActionUsed || Boolean(turn.bonusActionUsed));
      return;
    }

    if (feature.id === "monk-level-2") {
      const restrictions = getMonkEquipmentRestrictions(character);
      const race = catalogs.races.find((entry) => entry.id === character.raceId);
      const baseSpeed = Number(race?.speed || 30);
      const movement = getMonkMovementSpeedFeet(baseSpeed, level, restrictions);
      const bonusMeters = feetToMeters(movement.bonusFeet);
      const totalMeters = feetToMeters(movement.totalFeet);
      const drunkenBonusFeet = (character.monkActiveEffects || []).some((effect) => effect.id === "drunken-technique") ? 10 : 0;
      const totalWithSubclassMeters = feetToMeters(movement.totalFeet + drunkenBonusFeet);
      addNote("Movimento sem Armadura: " + (movement.bonusFeet ? "+" + bonusMeters + " m" : "+0 m") +
        (drunkenBonusFeet ? " · Técnica do Bêbado: +3 m" : "") +
        " · deslocamento " + totalWithSubclassMeters + " m" +
        (restrictions.wearingArmor || restrictions.wieldingShield ? " (bônus suspenso por armadura/escudo)." : "."));
      addNote("CD de resistência de Ki: " + getKiSaveDC(character) +
        " · Artes Marciais: " + getMartialArtsDie(level) + ".");
      const ki = getMonkKiStatus(character);
      const turn = character.monkTurnState || {};
      const remaining = Number(ki.state?.remaining || 0);
      addNote("Ki: " + (ki.state ? ki.state.remaining + " / " + ki.state.maximum + " disponíveis" : "indisponível") +
        " · recupera em descanso curto ou longo.");
      let flurryTechniqueSelect = null;
      let flurrySaveModifierInput = null;
      if (character.subclassId === "open-hand" && level >= 3) {
        flurryTechniqueSelect = document.createElement("select");
        flurryTechniqueSelect.setAttribute("aria-label", "Técnica da Mão Aberta para a Rajada de Golpes");
        for (const [value, label] of [
          ["prone", "Derrubar: resistência de Destreza para evitar cair"],
          ["push", "Empurrar: resistência de Força para evitar ser empurrado até 4,5 m"],
          ["no-reactions", "Impedir reações até o fim do próximo turno"]
        ]) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          flurryTechniqueSelect.append(option);
        }
        card.append(flurryTechniqueSelect);
        flurrySaveModifierInput = document.createElement("input");
        flurrySaveModifierInput.type = "number";
        flurrySaveModifierInput.value = "0";
        flurrySaveModifierInput.setAttribute("aria-label", "Modificador da resistência do alvo contra a Técnica da Mão Aberta");
        const flurrySaveLabel = document.createElement("label");
        flurrySaveLabel.textContent = "Modificador da resistência do alvo (Destreza para derrubar; Força para empurrar) · ";
        flurrySaveLabel.append(flurrySaveModifierInput);
        card.append(flurrySaveLabel);
      }
      const mercyHealTarget = character.subclassId === "mercy" ? document.createElement("input") : null;
      let mercyHealCount = null;
      if (mercyHealTarget) {
        mercyHealTarget.type = "text";
        mercyHealTarget.placeholder = "Alvo da Mão da Cura (self ou aliado)";
        mercyHealTarget.setAttribute("aria-label", "Alvo que receberá a Mão da Cura");
        mercyHealCount = document.createElement("select");
        mercyHealCount.setAttribute("aria-label", "Golpes da Rajada substituídos por Mão da Cura");
        const maximumFreeHeals = level >= 11 ? 2 : 1;
        for (let n = 0; n <= maximumFreeHeals; n++) {
          const option = document.createElement("option");
          option.value = String(n);
          option.textContent = n + " golpe(s) substituído(s) por cura";
          mercyHealCount.append(option);
        }
        card.append(mercyHealCount, mercyHealTarget);
      }
      const drunkenFrenzy = character.subclassId === "drunken-master" && level >= 17;
      const flurryCount = drunkenFrenzy ? 5 : 2;
      const flurryKiCost = drunkenFrenzy ? 4 : 1;
      const frenzyTargets = drunkenFrenzy ? document.createElement("input") : null;
      if (frenzyTargets) {
        frenzyTargets.type = "text";
        frenzyTargets.placeholder = "5 alvos diferentes, separados por vírgula";
        frenzyTargets.setAttribute("aria-label", "Alvos do Frenesi Embriagado");
        card.append(frenzyTargets);
        addNote("Frenesi Embriagado não custa Ki adicional, mas cada um dos cinco ataques da Rajada deve mirar uma criatura diferente.");
      }
      addButton((drunkenFrenzy ? "Rajada de Golpes + Frenesi Embriagado · 4 Ki · " : "Rajada de Golpes · 1 Ki · ") + flurryCount + " ataques desarmados", () => {
        const targets = drunkenFrenzy
          ? String(frenzyTargets.value || "").split(",").map((value) => value.trim()).filter(Boolean)
          : [];
        performMonkBonusAttackSequence(flurryCount, "Rajada de Golpes", flurryKiCost, {
          requireAttackAction: true,
          flurryTechnique: flurryTechniqueSelect?.value || null,
          flurrySaveModifier: Number(flurrySaveModifierInput?.value || 0),
          targetNames: targets,
          requireDifferentTargets: drunkenFrenzy,
          healingStrikes: Number(mercyHealCount?.value || 0),
          healingTargetName: mercyHealTarget?.value.trim() || "alvo tocado"
        });
      }, !turn.attackActionUsed || Boolean(turn.bonusActionUsed) || remaining < flurryKiCost);
      addButton("Defesa Paciente · 1 Ki · Esquiva", () => {
        updateActiveCharacter((active) => {
          const state = active.monkTurnState || {};
          if (state.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 1) throw new Error("Você não tem Ki suficiente.");
          const updated = spendResource({ ...active, resourceState: getResourceStateForCharacter(active, fresh.definitions) },
            fresh.definition.key, 1, fresh.definitions);
          return {
            ...updated,
            monkTurnState: { ...state, bonusActionUsed: true },
            monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "patient-defense"),
              { id: "patient-defense", name: "Defesa Paciente", description: "Você está sob o efeito da ação Esquiva até o início do seu próximo turno.", duration: "turn" }]
          };
        }, "Defesa Paciente ativada. 1 ponto de Ki gasto; aplique os benefícios da ação Esquiva.");
      }, Boolean(turn.bonusActionUsed) || remaining < 1);
      addButton("Passo do Vento · 1 Ki · Disparada ou Desengajar", () => {
        const choice = window.prompt("Digite DISPARADA ou DESENGAJAR para escolher o efeito do Passo do Vento.");
        const normalized = String(choice || "").trim().toLocaleLowerCase("pt-BR");
        if (!["disparada", "desengajar"].includes(normalized)) return;
        updateActiveCharacter((active) => {
          const state = active.monkTurnState || {};
          if (state.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 1) throw new Error("Você não tem Ki suficiente.");
          const updated = spendResource({ ...active, resourceState: getResourceStateForCharacter(active, fresh.definitions) },
            fresh.definition.key, 1, fresh.definitions);
          const effectText = normalized === "disparada"
            ? "Você pode usar Disparada como ação bônus; sua distância de salto é dobrada até o fim do turno."
            : "Você pode usar Desengajar como ação bônus; sua distância de salto é dobrada até o fim do turno.";
          return {
            ...updated,
            monkTurnState: { ...state, bonusActionUsed: true, stepOfWindUsed: true },
            monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "step-of-wind"),
              { id: "step-of-wind", name: "Passo do Vento", description: effectText, duration: "turn" }]
          };
        }, "Passo do Vento usado. 1 ponto de Ki gasto; aplique o efeito escolhido.");
      }, Boolean(turn.bonusActionUsed) || remaining < 1);
      addButton("Novo turno · resetar ações e reações", () => {
        updateActiveCharacter((active) => ({
          ...active,
          monkTurnNumber: Number(active.monkTurnNumber || 0) + 1,
          monkTurnState: { attackActionUsed: false, actionUsed: false, bonusActionUsed: false, reactionUsed: false,
            stepOfWindUsed: false, mercyHarmUsed: false, deftStrikeUsed: false, unerringAccuracyUsed: false, astralEmpoweredArmsUsed: false },
          monkActiveEffects: (active.monkActiveEffects || []).filter((effect) => effect.duration !== "turn")
        }), "Turno do Monge reiniciado. Ações, ação bônus e reação estão disponíveis.");
      });
      for (const effect of character.monkActiveEffects || []) {
        if (!["patient-defense", "step-of-wind", "drunken-technique", "shadow-step-advantage", "shadow-invisibility", "empty-body"].includes(effect.id)) continue;
        addNote("Efeito ativo · " + effect.name + ": " + effect.description);
      }
      return;
    }

    if (feature.id === "monk-level-3") {
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = "999";
      input.value = "10";
      input.setAttribute("aria-label", "Dano do projétil recebido");
      const label = document.createElement("label");
      label.textContent = "Dano do projétil recebido · ";
      label.append(input);
      addButton("Calcular Aparar Projéteis · reação", () => {
        const incoming = Number(input.value);
        if (!Number.isInteger(incoming) || incoming < 0) {
          game.restResult.textContent = "Informe um dano válido.";
          game.restResult.className = "result-line error";
          return;
        }
        if (character.monkTurnState?.reactionUsed) {
          game.restResult.textContent = "Sua reação já foi usada neste turno.";
          game.restResult.className = "result-line error";
          return;
        }
        const dex = getAbilityModifier(Number(character.abilityScores?.dexterity ?? 10));
        const roll = rollDice({ count: 1, sides: 10 });
        const reduction = Math.max(0, roll.total + dex + level);
        const remainingDamage = Math.max(0, incoming - reduction);
        const outcome = "Aparar Projéteis: d10 (" + roll.total + ") + Destreza (" +
          formatModifier(dex) + ") + nível (" + level + ") = redução de " + reduction +
          ". Dano restante: " + remainingDamage + "." +
          (remainingDamage === 0 ? " Você pode gastar 1 Ki e arremessar o projétil." : "");
        updateActiveCharacter((active) => ({
          ...active,
          monkTurnState: { ...(active.monkTurnState || {}), reactionUsed: true },
          monkLastDeflectResult: outcome,
          monkLastDeflectCatchable: remainingDamage === 0
        }), outcome + " Reação gasta.");
      });
      card.append(label);
      if (character.monkLastDeflectResult) addNote(character.monkLastDeflectResult);
      if (character.monkLastDeflectCatchable) {
        const ki = getMonkKiStatus(character);
        addButton("Agarrar e arremessar o projétil · 1 Ki", () => {
          updateActiveCharacter((active) => {
            if (!active.monkLastDeflectCatchable) throw new Error("O projétil não está mais disponível para ser arremessado.");
            const fresh = getMonkKiStatus(active);
            if (!fresh.definition || Number(fresh.state?.remaining || 0) < 1) throw new Error("Você não tem Ki suficiente.");
            const updated = spendResource({
              ...active,
              resourceState: getResourceStateForCharacter(active, fresh.definitions)
            }, fresh.definition.key, 1, fresh.definitions);
            const dexterity = getAbilityModifier(Number(active.abilityScores?.dexterity ?? 10));
            const proficiency = Number(active.proficiencyBonus || getProficiencyBonus(active.level));
            const attackBonus = dexterity + proficiency;
            const targetACValue = game.attackAC.value.trim();
            const targetAC = targetACValue ? Number(targetACValue) : null;
            const attack = rollAttack({ attackBonus, targetAC, mode: getRollMode() });
            const resultText = "Projétil arremessado: d20 [" + attack.rolls.join(", ") + "] + " +
              attackBonus + " = " + attack.total +
              (targetAC === null ? " (compare com a CA do alvo; se acertar, role o dano pelo botão de dano)" :
                " contra CA " + targetAC + ": " + (attack.hit ? "acerto; role o dano pelo botão de dano" : "erro")) +
              ". Alcance: 6/18 m.";
            return {
              ...updated,
              monkLastDeflectCatchable: false,
              monkLastDeflectResult: resultText,
              lastAttack: {
                name: "Projétil arremessado",
                ability: "dexterity",
                proficient: true,
                attackBonus,
                targetAC,
                natural: attack.natural,
                rolls: attack.rolls,
                total: attack.total,
                hit: attack.hit,
                critical: attack.critical,
                attacks: [{
                  natural: attack.natural,
                  rolls: attack.rolls,
                  total: attack.total,
                  hit: attack.hit,
                  critical: attack.critical,
                  damageFormula: "1d6 + MOD"
                }],
                damageFormula: "1d6 + MOD",
                damageType: "perfurante",
                flatDamageBonus: 0,
                itemInstanceId: "",
                attackType: "ranged",
                unarmedStrike: false,
                targetName: game.attackTargetName?.value.trim() || "",
                summary: resultText
              }
            };
          }, "Projétil arremessado com sucesso como parte da mesma reação; 1 Ki gasto.");
        }, Number(ki.state?.remaining || 0) < 1);
      }
      return;
    }

    if (feature.id === "monk-level-4") {
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.value = "20";
      input.setAttribute("aria-label", "Dano da queda");
      const label = document.createElement("label");
      label.textContent = "Dano da queda · ";
      label.append(input);
      const output = document.createElement("p");
      output.className = "resource-rule-note";
      if (character.monkLastSlowFallResult) addNote(character.monkLastSlowFallResult);
      addButton("Calcular Queda Lenta · reação", () => {
        const incoming = Number(input.value);
        if (!Number.isInteger(incoming) || incoming < 0) {
          output.textContent = "Informe um dano válido.";
          return;
        }
        if (character.monkTurnState?.reactionUsed) {
          output.textContent = "Sua reação já foi usada neste turno.";
          return;
        }
        const reduction = 5 * level;
        const outcome = "Queda Lenta: reduz " + reduction + " de dano de queda. Dano recebido: " + Math.max(0, incoming - reduction) + ".";
        updateActiveCharacter((active) => ({
          ...active,
          monkTurnState: { ...(active.monkTurnState || {}), reactionUsed: true },
          monkLastSlowFallResult: outcome
        }), outcome + " Reação gasta.");
      });
      card.append(label, output);
      return;
    }

    if (feature.id === "monk-level-5") {
      const ki = getMonkKiStatus(character);
      const remaining = Number(ki.state?.remaining || 0);
      const target = addInput("Nome do alvo atingido", "text", character.lastAttack?.targetName || "");
      const constitutionMod = addInput("Modificador de resistência de Constituição do alvo", "number", 0);
      const hitAttacks = (character.lastAttack?.attacks || []).filter((attack) => attack.hit === true);
      addNote("Quando acertar uma criatura com um ataque corpo a corpo, gaste 1 Ki. O alvo faz resistência de Constituição contra sua CD de Ki; em falha, fica Atordoado até o fim do seu próximo turno.");
      addButton("Golpe Atordoante · 1 Ki", () => {
        const targetName = target.value.trim() || character.lastAttack?.targetName || "";
        const saveModifier = Number(constitutionMod.value);
        if (!targetName) {
          target.focus();
          game.restResult.textContent = "Informe o alvo atingido para o Golpe Atordoante.";
          game.restResult.className = "result-line error";
          return;
        }
        if (!Number.isInteger(saveModifier) || saveModifier < -20 || saveModifier > 30) {
          game.restResult.textContent = "Informe um modificador de resistência de Constituição válido.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          const current = active.lastAttack;
          const meleeAttack = current?.attackType === "melee" ||
            (!current?.attackType && (current?.unarmedStrike || current?.itemInstanceId));
          const hasHit = current?.attacks?.some((attack) => attack.hit === true) ?? current?.hit === true;
          if (!current || !hasHit || !meleeAttack) {
            throw new Error("Golpe Atordoante exige um acerto com ataque corpo a corpo.");
          }
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 1) {
            throw new Error("Você não tem Ki suficiente.");
          }
          const spent = spendResource({
            ...active,
            resourceState: getResourceStateForCharacter(active, fresh.definitions)
          }, fresh.definition.key, 1, fresh.definitions);
          const save = rollD20Test({
            modifier: saveModifier,
            dc: getKiSaveDC(active),
            mode: "normal"
          });
          const resultText = "Golpe Atordoante em " + targetName + ": resistência de Constituição " +
            save.total + " contra CD " + getKiSaveDC(active) + " — " +
            (save.success ? "sucesso; o alvo não fica Atordoado." :
              "falha; o alvo fica Atordoado até o fim do seu próximo turno.") + " 1 Ki gasto.";
          return {
            ...spent,
            monkPendingStun: {
              targetName,
              saveDC: getKiSaveDC(active),
              saveTotal: save.total,
              failed: !save.success,
              createdAt: new Date().toISOString()
            },
            monkLastFeatureResult: resultText
          };
        }, "Golpe Atordoante resolvido; 1 Ki gasto.");
      }, remaining < 1 || !hitAttacks.length ||
        (character.lastAttack?.attackType === "ranged") ||
        (character.lastAttack && character.lastAttack.attackType !== "melee" &&
          !(character.lastAttack.unarmedStrike || character.lastAttack.itemInstanceId)));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "open-hand-level-6" && character.subclassId === "open-hand") {
      const used = (character.monkFeatureUses || []).includes("open-hand-wholeness-of-body");
      addNote("Integridade Corporal restaura pontos de vida iguais a 3 × seu nível de Monge, uma vez por descanso longo. Não gasta Ki.");
      addButton("Usar Integridade Corporal · curar " + (3 * level) + " PV", () => {
        updateActiveCharacter((active) => {
          const usedFeatures = active.monkFeatureUses || [];
          if (usedFeatures.includes("open-hand-wholeness-of-body")) {
            throw new Error("Integridade Corporal já foi usada desde o último descanso longo.");
          }
          const healed = applyHealingToCharacter(active, 3 * Number(active.level || 1));
          return {
            ...healed,
            monkFeatureUses: [...usedFeatures, "open-hand-wholeness-of-body"]
          };
        }, "Integridade Corporal usada: até " + (3 * level) + " PV restaurados.");
      }, used);
      return;
    }

    if (feature.id === "open-hand-level-17" && character.subclassId === "open-hand") {
      const pending = character.monkQuiveringPalm || null;
      if (pending) {
        const saveModifier = document.createElement("input");
        saveModifier.type = "number";
        saveModifier.value = String(pending.targetConstitutionSaveModifier || 0);
        saveModifier.setAttribute("aria-label", "Modificador de resistência de Constituição do alvo");
        const saveLabel = document.createElement("label");
        saveLabel.textContent = "Modificador de resistência de Constituição do alvo · ";
        saveLabel.append(saveModifier);
        card.append(saveLabel);
        addButton("Encerrar as vibrações · ação", () => {
          updateActiveCharacter((active) => {
            if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
            const targetModifier = Number(saveModifier.value);
            if (!Number.isInteger(targetModifier) || targetModifier < -20 || targetModifier > 30) {
              throw new Error("Informe um modificador de resistência válido.");
            }
            const save = rollD20Test({ modifier: targetModifier, mode: "normal", dc: Number(pending.saveDC) });
            const success = save.success;
            const damage = success ? rollDice({ count: 10, sides: 10 }) : null;
            const resultText = pending.targetName + ": resistência de Constituição d20 [" + save.rolls.join(", ") +
              "] + " + targetModifier + " = " + save.total + " contra CD " + pending.saveDC + ". " +
              (success ? "Sucesso: sofre " + damage.total + " de dano necrótico (10d10)." :
                "Falha: os pontos de vida do alvo caem para 0.");
            return {
              ...active,
              monkQuiveringPalm: null,
              monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
              monkLastFeatureResult: resultText
            };
          }, "Palma Vibrante encerrada. Confira o resultado da resistência na mensagem da ficha.");
        }, Boolean(character.monkTurnState?.actionUsed));
        addNote("Vibrações letais ativas em " + pending.targetName + ". Você pode encerrá-las com uma ação em até 30 dias, desde que ambos estejam no mesmo plano.");
        if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      } else {
        const target = document.createElement("input");
        target.type = "text";
        target.maxLength = 80;
        target.placeholder = "Nome da criatura atingida";
        target.setAttribute("aria-label", "Alvo da Palma Vibrante");
        const label = document.createElement("label");
        label.textContent = "Alvo atingido com golpe desarmado · ";
        label.append(target);
        card.append(label);
        const ki = getMonkKiStatus(character);
        addButton("Estabelecer vibrações letais · 3 Ki", () => {
          const targetName = target.value.trim() || character.lastAttack?.targetName || "";
          if (!targetName) {
            target.focus();
            game.restResult.textContent = "Informe o alvo atingido com seu golpe desarmado.";
            game.restResult.className = "result-line error";
            return;
          }
          updateActiveCharacter((active) => {
            if (!active.lastAttack || active.lastAttack.hit === false || !active.lastAttack.unarmedStrike) {
              throw new Error("Faça primeiro um ataque desarmado que acerte.");
            }
            const fresh = getMonkKiStatus(active);
            if (!fresh.definition || Number(fresh.state?.remaining || 0) < 3) throw new Error("Você precisa de 3 pontos de Ki.");
            const spent = spendResource({
              ...active,
              resourceState: getResourceStateForCharacter(active, fresh.definitions)
            }, fresh.definition.key, 3, fresh.definitions);
            return {
              ...spent,
              monkQuiveringPalm: {
                targetName,
                saveDC: getKiSaveDC(active),
                targetConstitutionSaveModifier: 0,
                createdAt: new Date().toISOString()
              }
            };
          }, "Palma Vibrante estabelecida em " + targetName + ". Você pode encerrar as vibrações depois com uma ação.");
        }, Number(ki.state?.remaining || 0) < 3);
      }
      if (!pending && character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }

    if (feature.id === "monk-level-7") {
      addButton("Usar Quietude da Mente · encerrar medo ou encantamento", () => {
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkActionNotice: "Use sua ação para encerrar em si a condição Amedrontado ou Enfeitiçado."
          };
        }, "Quietude da Mente usada. Sua ação foi gasta; escolha em si o efeito de medo ou encantamento a encerrar.");
      }, Boolean(character.monkTurnState?.actionUsed));
      return;
    }

    if (feature.id === "monk-level-18") {
      const ki = getMonkKiStatus(character);
      const remaining = Number(ki.state?.remaining || 0);
      const emptyBodyActive = (character.monkActiveEffects || []).some((effect) => effect.id === "empty-body");
      if (emptyBodyActive) {
        addButton("Encerrar Corpo Vazio", () => updateActiveCharacter((active) => ({
          ...active,
          monkActiveEffects: (active.monkActiveEffects || []).filter((effect) => effect.id !== "empty-body")
        }), "Corpo Vazio encerrado."));
      } else {
        addButton("Corpo Vazio · ação · invisibilidade e resistência · 4 Ki", () => {
          updateActiveCharacter((active) => {
            if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
            const fresh = getMonkKiStatus(active);
            if (!fresh.definition || Number(fresh.state?.remaining || 0) < 4) throw new Error("Você precisa de 4 pontos de Ki.");
            const updated = spendResource({ ...active, resourceState: getResourceStateForCharacter(active, fresh.definitions) },
              fresh.definition.key, 4, fresh.definitions);
            return {
              ...updated,
              monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
              monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "empty-body"),
                { id: "empty-body", name: "Corpo Vazio", description: "Invisível por 1 minuto e resistente a todo dano, exceto força.",
                  expiresAt: new Date(Date.now() + 60000).toISOString(), duration: "minute" }]
            };
          }, "Corpo Vazio ativado por 1 minuto; sua ação foi gasta e 4 Ki foram gastos.");
        }, remaining < 4 || Boolean(character.monkTurnState?.actionUsed));
      }
      addButton("Projeção Astral · 8 Ki", () => {
        updateActiveCharacter((active) => {
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 8) throw new Error("Você precisa de 8 pontos de Ki.");
          return spendResource({ ...active, resourceState: getResourceStateForCharacter(active, fresh.definitions) },
            fresh.definition.key, 8, fresh.definitions);
        }, "Projeção Astral conjurada sobre você mesmo; 8 Ki gastos.");
      }, remaining < 8);
      return;
    }

    if (feature.id === "monk-level-20") {
      const ki = getMonkKiStatus(character);
      addButton("Eu Perfeito · recuperar 4 Ki ao rolar iniciativa", () => {
        updateActiveCharacter((active) => {
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || !fresh.state) throw new Error("Pontos de Ki não estão disponíveis.");
          if (fresh.state.remaining > 0) throw new Error("Eu Perfeito só recupera Ki quando você está sem nenhum ponto.");
          const restored = { ...fresh.state, spent: Math.max(0, fresh.state.maximum - 4), remaining: Math.min(4, fresh.state.maximum) };
          return { ...active, resourceState: { ...getResourceStateForCharacter(active, fresh.definitions), [fresh.definition.key]: restored } };
        }, "Eu Perfeito: até 4 pontos de Ki recuperados.");
      }, Number(ki.state?.remaining || 0) > 0);
      return;
    }

    if (feature.id === "shadow-level-3" && character.subclassId === "shadow") {
      const ki = getMonkKiStatus(character);
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Magia das Artes das Sombras");
      for (const option of [
        ["darkness", "Escuridão · concentração · 10 min"],
        ["darkvision", "Visão no Escuro · 8 h"],
        ["pass-without-trace", "Passos sem Pegadas · concentração · 1 h"],
        ["silence", "Silêncio · concentração · 10 min"]
      ]) {
        const item = document.createElement("option");
        item.value = option[0];
        item.textContent = option[1];
        select.append(item);
      }
      addButton("Conjurar magia das Artes das Sombras · 2 Ki", () => {
        const selected = select.options[select.selectedIndex];
        const spellName = selected?.textContent || "Magia das Sombras";
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 2) throw new Error("Você precisa de 2 pontos de Ki.");
          const updated = spendResource({ ...active, resourceState: getResourceStateForCharacter(active, fresh.definitions) },
            fresh.definition.key, 2, fresh.definitions);
          const concentration = ["darkness", "pass-without-trace", "silence"].includes(select.value);
          const durationMs = select.value === "darkvision" ? 8 * 60 * 60 * 1000 :
            select.value === "pass-without-trace" ? 60 * 60 * 1000 : 10 * 60 * 1000;
          const startedAt = new Date();
          const monkEffects = (active.monkActiveEffects || []).filter((effect) =>
            effect.id !== "shadow-arts" && !(concentration && effect.concentration)
          );
          return {
            ...updated,
            concentration: concentration ? {
              spellId: select.value,
              spellName,
              source: "Caminho da Sombra",
              startedAt: startedAt.toISOString()
            } : active.concentration,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkActiveEffects: [...monkEffects,
              { id: "shadow-arts", name: spellName, concentration,
                description: "Efeito da magia selecionada; sem componentes materiais. " +
                  (concentration ? "Exige concentração." : "Não exige concentração."),
                startedAt: startedAt.toISOString(),
                expiresAt: new Date(startedAt.getTime() + durationMs).toISOString(),
                duration: "spell" }]
          };
        }, spellName + " conjurada pelas Artes das Sombras. 2 Ki gastos; nenhum componente material é necessário.");
      }, Number(ki.state?.remaining || 0) < 2);
      card.append(select);
      addNote("Você também aprende o truque Ilusão Menor. As quatro magias desta lista custam 2 Ki e são conjuradas como ação.");
      for (const effect of character.monkActiveEffects || []) {
        if (effect.id === "shadow-arts") addNote("Magia ativa · " + effect.name + ": " + effect.description);
      }
      return;
    }

    if (feature.id === "shadow-level-6" && character.subclassId === "shadow") {
      const origin = document.createElement("input");
      origin.type = "checkbox";
      const destination = document.createElement("input");
      destination.type = "checkbox";
      const originLabel = document.createElement("label");
      originLabel.append(origin, document.createTextNode(" Estou em penumbra ou escuridão"));
      const destinationLabel = document.createElement("label");
      destinationLabel.append(destination, document.createTextNode(" O destino visível também está em penumbra ou escuridão"));
      addButton("Passo das Sombras · teleporte até 18 m", () => {
        if (!origin.checked || !destination.checked) {
          game.restResult.textContent = "O ponto de partida e o destino precisam estar em penumbra ou escuridão, e o destino deve estar desocupado e visível.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          const turn = active.monkTurnState || {};
          if (turn.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          return {
            ...active,
            monkTurnState: { ...turn, bonusActionUsed: true },
            monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "shadow-step-advantage"),
              { id: "shadow-step-advantage", name: "Passo das Sombras", description: "Teleportou até 18 m; o primeiro ataque corpo a corpo antes do fim do turno tem vantagem.", duration: "turn" }]
          };
        }, "Passo das Sombras usado. Teleporte até 18 m e vantagem no primeiro ataque corpo a corpo deste turno.");
      }, Boolean(character.monkTurnState?.bonusActionUsed));
      card.append(originLabel, destinationLabel);
      return;
    }

    if (feature.id === "shadow-level-11" && character.subclassId === "shadow") {
      const shadowCondition = document.createElement("input");
      shadowCondition.type = "checkbox";
      const shadowLabel = document.createElement("label");
      shadowLabel.append(shadowCondition, document.createTextNode(" Estou em penumbra ou escuridão"));
      card.append(shadowLabel);
      addButton("Manto das Sombras · ficar invisível", () => {
        if (!shadowCondition.checked) {
          game.restResult.textContent = "Manto das Sombras só pode ser ativado em uma área de penumbra ou escuridão.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "shadow-invisibility"),
              { id: "shadow-invisibility", name: "Manto das Sombras", description: "Invisível enquanto permanecer em penumbra/escuridão; termina ao atacar, conjurar magia ou entrar em luz plena.", duration: "conditional" }]
          };
        }, "Manto das Sombras ativado. A invisibilidade termina ao atacar, conjurar magia ou entrar em luz plena.");
      }, Boolean(character.monkTurnState?.actionUsed));
      return;
    }

    if (feature.id === "shadow-level-17" && character.subclassId === "shadow") {
      addButton("Oportunista · ataque de reação", () =>
        performMonkBonusAttackSequence(1, "Oportunista", 0, { reaction: true, useCurrentWeapon: true }),
        Boolean(character.monkTurnState?.reactionUsed));
      addNote("Use depois que outra criatura atingir um alvo a até 1,5 m de você.");
      return;
    }
  }


  function performMonkSunBolt(count, label, kiCost = 0, bonusAction = false) {
    const character = findCharacter(selectedCharacterId);
    if (!character || character.classId !== "monk" || character.subclassId !== "sun-soul") return;
    const targetACValue = game.attackAC.value.trim();
    const targetAC = targetACValue ? Number(targetACValue) : null;
    if (targetAC !== null && (!Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100)) {
      game.attackResult.textContent = "Informe uma CA válida entre 0 e 100.";
      game.attackResult.className = "result-line error";
      return;
    }
    const turn = character.monkTurnState || {};
    if (bonusAction && !turn.attackActionUsed) {
      game.restResult.textContent = "Use primeiro a ação Atacar com o Raio Solar Radiante.";
      game.restResult.className = "result-line error";
      return;
    }
    const dexterity = getAbilityModifier(Number(character.abilityScores?.dexterity ?? 10));
    const proficiency = Number(character.proficiencyBonus || getProficiencyBonus(character.level));
    const attackBonus = dexterity + proficiency;
    const attacks = Array.from({ length: count }, () => rollAttack({
      attackBonus, targetAC, mode: getRollMode()
    }));
    const hitCount = attacks.filter((attack) => attack.hit === true).length;
    const allMissed = attacks.every((attack) => attack.hit === false);
    const hit = hitCount > 0 ? true : allMissed ? false : null;
    const damageDie = getMartialArtsDie(Number(character.level || 1));
    const damage = damageDie + " + MOD";
    const targetName = game.attackTargetName?.value.trim() || "";
    const summary = label + " · " + count + " disparo(s): " + attacks.map((attack, index) =>
      "d20 [" + attack.rolls.join(", ") + "] + " + attackBonus + " = " + attack.total +
      (targetAC === null ? " (compare com a CA)" :
        " contra CA " + targetAC + ": " + (attack.critical ? "crítico" : attack.hit ? "acerto" : "erro"))
    ).join(" | ") + ". Alcance 9 m; dano " + damageDie + " radiante.";
    const attackState = {
      name: "Raio Solar Radiante",
      ability: "dexterity",
      proficient: true,
      attackBonus,
      targetAC,
      natural: attacks[0].natural,
      rolls: attacks.flatMap((attack) => attack.rolls),
      total: attacks.map((attack) => attack.total).join(", "),
      hit,
      critical: attacks.some((attack) => attack.critical),
      attacks: attacks.map((attack) => ({
        natural: attack.natural,
        rolls: attack.rolls,
        total: attack.total,
        hit: attack.hit,
        critical: attack.critical,
        damageFormula: damage,
        targetName
      })),
      damageFormula: damage,
      damageType: "radiante",
      flatDamageBonus: 0,
      itemInstanceId: "",
      attackType: "ranged",
      unarmedStrike: false,
      sunBolt: true,
      targetName,
      summary
    };
    lastWeaponAttack = attackState;
    updateActiveCharacter((active) => {
      const fresh = getMonkKiStatus(active);
      let updated = active;
      if (kiCost > 0) {
        if (!fresh.definition || Number(fresh.state?.remaining || 0) < kiCost) {
          throw new Error("Você não tem Ki suficiente para os Raios Solares.");
        }
        updated = spendResource({
          ...active,
          resourceState: getResourceStateForCharacter(active, fresh.definitions)
        }, fresh.definition.key, kiCost, fresh.definitions);
      }
      const currentTurn = active.monkTurnState || {};
      if (bonusAction && currentTurn.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
      if (!bonusAction && currentTurn.attackActionUsed) throw new Error("Sua ação Atacar já foi usada neste turno.");
      return {
        ...updated,
        lastAttack: attackState,
        monkLastAttackActionType: bonusAction ? active.monkLastAttackActionType : "sun-bolt",
        monkTurnState: {
          ...currentTurn,
          attackActionUsed: bonusAction ? Boolean(currentTurn.attackActionUsed) : true,
          actionUsed: bonusAction ? Boolean(currentTurn.actionUsed) : true,
          bonusActionUsed: bonusAction ? true : Boolean(currentTurn.bonusActionUsed)
        }
      };
    }, label + (kiCost ? ": " + kiCost + " Ki gasto(s)." : " realizado."));
  }

  function appendMonkSubclassFeatureControls(card, feature, character) {
    if (character?.classId !== "monk") return;
    const level = Number(character.level || 1);
    const subclassId = character.subclassId;
    const turn = character.monkTurnState || {};
    const ki = getMonkKiStatus(character);
    const kiRemaining = Number(ki.state?.remaining || 0);
    const wisdom = getAbilityModifier(Number(character.abilityScores?.wisdom ?? 10));
    const proficiency = Number(character.proficiencyBonus || getProficiencyBonus(level));
    const martialDie = getMartialArtsDie(level);
    const diceSides = Number(martialDie.slice(2));
    const addNote = (value) => {
      const p = document.createElement("p");
      p.className = "resource-rule-note";
      p.textContent = value;
      card.append(p);
      return p;
    };
    const addButton = (label, handler, disabled = false) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-secondary";
      button.textContent = label;
      button.disabled = disabled;
      button.addEventListener("click", handler);
      card.append(button);
      return button;
    };
    const addInput = (labelText, type = "text", value = "") => {
      const label = document.createElement("label");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.type = type;
      if (value !== "") input.value = String(value);
      label.append(input);
      card.append(label);
      return input;
    };
    const spendKi = (active, amount) => {
      if (!Number.isInteger(amount) || amount < 1) throw new Error("O gasto de Ki precisa ser um inteiro positivo.");
      const fresh = getMonkKiStatus(active);
      if (!fresh.definition || Number(fresh.state?.remaining || 0) < amount) {
        throw new Error("Ki insuficiente. Disponível: " + Number(fresh.state?.remaining || 0) + ".");
      }
      return spendResource({
        ...active,
        resourceState: getResourceStateForCharacter(active, fresh.definitions)
      }, fresh.definition.key, amount, fresh.definitions);
    };
    const setEffect = (active, effect) => {
      const durationMs = effect.duration === "minute" ? 60 * 1000 :
        effect.duration === "ten-minutes" ? 10 * 60 * 1000 : null;
      const timedEffect = durationMs && !effect.expiresAt
        ? { ...effect, expiresAt: new Date(Date.now() + durationMs).toISOString() }
        : effect;
      return {
        ...active,
        monkActiveEffects: [
          ...(active.monkActiveEffects || []).filter((entry) => entry.id !== effect.id),
          timedEffect
        ]
      };
    };
    const hasUse = (id) => (character.monkFeatureUses || []).includes(id);

    // Way of the Four Elements: choose disciplines at 3rd level and each subclass milestone.
    if (subclassId === "four-elements" && feature.id === "four-elements-level-3") {
      const disciplines = [
        { id:"elemental-attunement",name:"Sintonia Elemental",level:3,cost:0,kind:"utility",text:"Ação: efeito sensorial, acender/apagar chama, aquecer/esfriar até 0,45 kg ou moldar até 30 cm cúbicos de elemento." },
        { id:"fangs-fire-snake",name:"Presas da Serpente de Fogo",level:3,cost:1,kind:"attack",text:"Ao usar Atacar, gasta 1 Ki: alcance dos golpes desarmados +3 m, dano de fogo. Pode gastar 1 Ki adicional no acerto para +1d10 fogo." },
        { id:"fist-four-thunders",name:"Punho dos Quatro Trovões",level:3,cost:2,spell:"Onda Trovejante",text:"Conjura Onda Trovejante." },
        { id:"rush-gale-spirits",name:"Investida dos Espíritos do Vendaval",level:3,cost:2,spell:"Rajada de Vento",text:"Conjura Rajada de Vento." },
        { id:"sweeping-cinder-strike",name:"Golpe Abrasador",level:3,cost:2,spell:"Mãos Flamejantes",text:"Conjura Mãos Flamejantes." },
        { id:"shape-flowing-river",name:"Moldar o Rio Fluente",level:3,cost:1,kind:"utility",text:"Ação: altera água/gelo numa área de até 9 m de lado, a até 36 m; não pode prender ou ferir criaturas." },
        { id:"fist-unbroken-air",name:"Punho do Ar Inquebrável",level:3,cost:2,kind:"attack",text:"Ação: alvo a 9 m faz resistência de Força; 3d10 contundente, +1d10 por Ki adicional; falha empurra até 6 m e derruba." },
        { id:"water-whip",name:"Chicote d'Água",level:3,cost:2,kind:"attack",text:"Ação: alvo a 9 m faz resistência de Destreza; 3d10 contundente, +1d10 por Ki adicional; falha puxa até 7,5 m ou derruba." },
        { id:"clench-north-wind",name:"Aperto do Vento do Norte",level:6,cost:3,spell:"Imobilizar Pessoa",text:"Conjura Imobilizar Pessoa." },
        { id:"gong-summit",name:"Gongo do Cume",level:6,cost:3,spell:"Despedaçar",text:"Conjura Despedaçar." },
        { id:"flames-phoenix",name:"Chamas da Fênix",level:11,cost:4,spell:"Bola de Fogo",text:"Conjura Bola de Fogo." },
        { id:"mist-stance",name:"Postura da Névoa",level:11,cost:4,spell:"Forma Gasosa",text:"Conjura Forma Gasosa em si mesmo." },
        { id:"ride-wind",name:"Cavalgar o Vento",level:11,cost:4,spell:"Voar",text:"Conjura Voar em si mesmo." },
        { id:"eternal-mountain-defense",name:"Defesa da Montanha Eterna",level:17,cost:5,spell:"Pele de Pedra",text:"Conjura Pele de Pedra em si mesmo." },
        { id:"river-hungry-flame",name:"Rio da Chama Faminta",level:17,cost:5,spell:"Muralha de Fogo",text:"Conjura Muralha de Fogo." },
        { id:"breath-winter",name:"Sopro do Inverno",level:17,cost:6,spell:"Cone de Frio",text:"Conjura Cone de Frio." },
        { id:"wave-rolling-earth",name:"Onda da Terra Rolante",level:17,cost:6,spell:"Muralha de Pedra",text:"Conjura Muralha de Pedra." }
      ];
      const known = Array.isArray(character.monkElementalDisciplines) ? character.monkElementalDisciplines : [];
      const maxKnown = 1 + (level >= 6 ? 1 : 0) + (level >= 11 ? 1 : 0) + (level >= 17 ? 1 : 0);
      const eligible = disciplines.filter((item) => item.id !== "elemental-attunement" && item.level <= level);
      const learnSelect = document.createElement("select");
      learnSelect.setAttribute("aria-label", "Nova disciplina elemental");
      for (const item of eligible) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name + " · " + item.cost + " Ki";
        learnSelect.append(option);
      }
      const replaceSelect = document.createElement("select");
      replaceSelect.setAttribute("aria-label", "Disciplina a substituir");
      const none = document.createElement("option");
      none.value = "";
      none.textContent = "Não substituir (se houver espaço)";
      replaceSelect.append(none);
      for (const id of known) {
        const item = disciplines.find((entry) => entry.id === id);
        if (!item) continue;
        const option = document.createElement("option");
        option.value = id;
        option.textContent = "Substituir · " + item.name;
        replaceSelect.append(option);
      }
      const learnButton = document.createElement("button");
      learnButton.type = "button";
      learnButton.className = "button button-secondary";
      learnButton.textContent = "Aprender / substituir disciplina";
      learnButton.addEventListener("click", () => {
        const selectedId = learnSelect.value;
        if (!selectedId || known.includes(selectedId)) {
          game.restResult.textContent = "Escolha uma disciplina que ainda não conhece.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          const current = [...(active.monkElementalDisciplines || [])];
          const replace = replaceSelect.value;
          if (replace) {
            const index = current.indexOf(replace);
            if (index < 0) throw new Error("A disciplina escolhida para substituir não está aprendida.");
            current[index] = selectedId;
          } else {
            if (current.length >= maxKnown) throw new Error("Você já conhece o máximo de " + maxKnown + " disciplinas adicionais. Selecione uma para substituir.");
            current.push(selectedId);
          }
          return { ...active, monkElementalDisciplines: [...new Set(current)] };
        }, "Disciplina elemental aprendida: " + (disciplines.find((entry) => entry.id === selectedId)?.name || selectedId) + ".");
      });
      card.append(learnSelect, replaceSelect, learnButton);
      addNote("Disciplinas adicionais conhecidas: " + known.length + " / " + maxKnown +
        ". Sintonia Elemental é sempre conhecida e não ocupa uma escolha.");
      const attunement = disciplines[0];
      addButton("Usar Sintonia Elemental · sem Ki", () => {
        const choices = ["efeito sensorial", "acender/apagar chama pequena", "aquecer/esfriar até 0,45 kg", "moldar água, terra, fogo ou névoa"];
        const choice = window.prompt("Escolha: 1 efeito sensorial; 2 acender/apagar chama; 3 aquecer/esfriar; 4 moldar elemento.");
        const n = Number(choice);
        if (!Number.isInteger(n) || n < 1 || n > 4) return;
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          return { ...active, monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Sintonia Elemental: " + choices[n-1] + " (alcance de 9 m)." };
        }, "Sintonia Elemental usada; sua ação foi gasta.");
      }, Boolean(turn.actionUsed));
      for (const id of known) {
        const discipline = disciplines.find((entry) => entry.id === id);
        if (!discipline) continue;
        const allowsExtraKi = ["fist-unbroken-air","water-whip"].includes(discipline.id);
        const extraInput = document.createElement("input");
        extraInput.type = "number";
        extraInput.min = "0";
        extraInput.max = String(Math.max(0, kiRemaining - discipline.cost));
        extraInput.value = "0";
        extraInput.disabled = !allowsExtraKi;
        extraInput.setAttribute("aria-label", "Ki adicional para " + discipline.name);
        const extraLabel = document.createElement("label");
        extraLabel.textContent = discipline.name + (allowsExtraKi ? " · Ki adicional para dano" : " · custo fixo");
        extraLabel.append(extraInput);
        card.append(extraLabel);
        const saveModInput = ["fist-unbroken-air","water-whip"].includes(discipline.id)
          ? addInput("Modificador de resistência do alvo", "number", 0)
          : null;
        const targetInput = ["fist-unbroken-air","water-whip"].includes(discipline.id)
          ? addInput("Nome do alvo", "text", "")
          : null;
        addButton("Ativar " + discipline.name + (discipline.cost ? " · " + discipline.cost + " Ki" : ""), () => {
          const extra = allowsExtraKi ? Number(extraInput.value || 0) : 0;
          if (!Number.isInteger(extra) || extra < 0 || discipline.cost + extra > kiRemaining) {
            game.restResult.textContent = "Quantidade de Ki adicional inválida ou insuficiente.";
            game.restResult.className = "result-line error";
            return;
          }
          if (discipline.id === "fist-unbroken-air" || discipline.id === "water-whip") {
            const modifier = Number(saveModInput?.value || 0);
            if (!Number.isInteger(modifier) || modifier < -20 || modifier > 30) {
              game.restResult.textContent = "Informe um modificador de resistência válido.";
              game.restResult.className = "result-line error";
              return;
            }
            updateActiveCharacter((active) => {
              if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
              const cost = discipline.cost + extra;
              const spent = spendKi(active, cost);
              const save = rollD20Test({
                modifier,
                dc: getKiSaveDC(active),
                mode: "normal"
              });
              const damageRoll = rollDice({ count: 3 + extra, sides: 10 });
              const damage = save.success ? Math.floor(damageRoll.total / 2) : damageRoll.total;
              const failed = !save.success;
              const effect = discipline.id === "fist-unbroken-air"
                ? (failed ? "O alvo também é empurrado até 6 m e derrubado." : "O alvo não é empurrado nem derrubado.")
                : (failed ? "Na falha, escolha puxar o alvo até 7,5 m ou derrubá-lo." : "O alvo não é puxado nem derrubado.");
              return {
                ...spent,
                monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
                monkLastFeatureResult: discipline.name + " contra " + (targetInput?.value.trim() || "o alvo") +
                  ": resistência de " + (discipline.id === "fist-unbroken-air" ? "Força" : "Destreza") +
                  " " + save.total + " contra CD " + getKiSaveDC(active) + " (" +
                  (save.success ? "sucesso, metade do dano" : "falha, dano completo") + "). Dano: " +
                  damage + " contundente (" + (3 + extra) + "d10). " + effect + " Ki gasto: " + cost + "."
              };
            }, discipline.name + " ativado; " + (discipline.cost + extra) + " Ki gastos.");
            return;
          }
          if (discipline.id === "fangs-fire-snake") {
            updateActiveCharacter((active) => {
              if (active.monkTurnState?.attackActionUsed) throw new Error("Ative as Presas antes de realizar a ação Atacar.");
              return setEffect(spendKi(active, discipline.cost), {
                id: "fangs-fire-snake", name: discipline.name,
                description: "Até o fim do turno: golpes desarmados têm +3 m de alcance e causam fogo.",
                duration: "turn"
              });
            }, "Presas da Serpente de Fogo ativadas; 1 Ki gasto. Em um acerto, gaste mais 1 Ki para +1d10 fogo.");
            return;
          }
          updateActiveCharacter((active) => {
            if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
            const cost = discipline.cost;
            const spent = cost ? spendKi(active, cost) : active;
            return {
              ...spent,
              monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
              monkLastFeatureResult: discipline.name + ": " + discipline.text +
                (discipline.spell ? " Magia conjurada como disciplina elemental; não gasta espaço de magia." : "") +
                " Ki gasto: " + cost + "."
            };
          }, discipline.name + " ativada; confira a resolução e os alvos na descrição.");
        }, kiRemaining < discipline.cost || Boolean(turn.actionUsed));
        if (discipline.id === "fangs-fire-snake" &&
            (character.monkActiveEffects || []).some((effect) => effect.id === "fangs-fire-snake")) {
          const fangsHits = (character.lastAttack?.attacks || []).map((attack, index) => ({ attack, index }))
            .filter(({ attack }) => attack.hit === true);
          const fangsSelect = document.createElement("select");
          fangsSelect.setAttribute("aria-label", "Acerto que receberá dano extra das Presas da Serpente de Fogo");
          for (const entry of fangsHits) {
            const option = document.createElement("option");
            option.value = String(entry.index);
            option.textContent = "Acerto " + (entry.index + 1);
            fangsSelect.append(option);
          }
          card.append(fangsSelect);
          addButton("Presas da Serpente · +1d10 fogo no acerto · 1 Ki", () => {
            updateActiveCharacter((active) => {
              if (!active.lastAttack || active.lastAttack.hit === false || !active.lastAttack.unarmedStrike) {
                throw new Error("Faça primeiro um ataque desarmado que acerte enquanto as Presas da Serpente estiverem ativas.");
              }
              const attackIndex = Number(fangsSelect.value);
              const hit = active.lastAttack.attacks?.[attackIndex];
              if (!hit || hit.hit !== true) throw new Error("Escolha um golpe desarmado que tenha acertado.");
              if (active.lastAttack.damageTotal !== undefined && active.lastAttack.damageTotal !== null) {
                throw new Error("Aplique o dano adicional antes de rolar o dano.");
              }
              const stillActive = (active.monkActiveEffects || []).some((effect) => effect.id === "fangs-fire-snake");
              if (!stillActive) throw new Error("As Presas da Serpente de Fogo não estão ativas.");
              const spent = spendKi(active, 1);
              const extraDamage = rollDice({ count: 1, sides: 10 });
              return {
                ...spent,
                lastAttack: {
                  ...active.lastAttack,
                  monkFangsFireSnake: { attackIndex, roll: extraDamage, bonus: extraDamage.total }
                },
                monkLastFeatureResult: "Presas da Serpente de Fogo: +" + extraDamage.total +
                  " de dano de fogo adicional no acerto " + (attackIndex + 1) + " (1d10)."
              };
            }, "Dano adicional das Presas da Serpente de Fogo aplicado; 1 Ki gasto.");
          }, kiRemaining < 1 || !fangsHits.length ||
            (character.lastAttack?.damageTotal !== undefined && character.lastAttack?.damageTotal !== null));
        }
      }
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }

    // Drunken Master: redirects a missed melee attack and cancels disadvantage on demand.
    if (feature.id === "drunken-master-supp-01" && subclassId === "drunken-master") {
      addNote("Proficiências adicionais: Atuação e suprimentos de cervejeiro (se ainda não possuir).");
      return;
    }
    if (feature.id === "drunken-master-supp-02" && subclassId === "drunken-master") {
      addNote("Levantar-se quando Caído custa apenas 1,5 m de deslocamento. Redirecionar Ataque: quando uma criatura errar você com um ataque corpo a corpo, use sua reação e 1 Ki para fazer o mesmo ataque atingir outra criatura visível a até 1,5 m de você (que não seja o atacante).");
      const attackTotal = addInput("Total da jogada de ataque corpo a corpo que errou você", "number", 10);
      const targetAC = addInput("CA da criatura que deseja atingir", "number", 10);
      const attackerName = addInput("Nome do atacante que errou", "text", "");
      const targetName = addInput("Nome da outra criatura a até 1,5 m", "text", "");
      addButton("Redirecionar Ataque · reação · 1 Ki", () => {
        const total = Number(attackTotal.value), ac = Number(targetAC.value);
        if (!Number.isInteger(total) || !Number.isInteger(ac) || ac < 0 || ac > 100) {
          game.restResult.textContent = "Informe o total do ataque e uma CA válida.";
          game.restResult.className = "result-line error";
          return;
        }
        const monkAC = calculateArmorClass(character, catalogs.equipment, getSelectedCharacterClass(character)).value;
        if (total >= monkAC) {
          game.restResult.textContent = "A jogada informada não errou sua CA (" + monkAC + ").";
          game.restResult.className = "result-line error";
          return;
        }
        const attacker = attackerName.value.trim().toLocaleLowerCase("pt-BR");
        const redirected = targetName.value.trim().toLocaleLowerCase("pt-BR");
        if (!attacker || !redirected || attacker === redirected) {
          game.restResult.textContent = "Informe o atacante e outra criatura diferente, visível e a até 1,5 m.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada neste turno.");
          const spent = spendKi(active, 1);
          return {
            ...spent,
            monkTurnState: { ...(active.monkTurnState || {}), reactionUsed: true },
            monkLastFeatureResult: "Redirecionar Ataque: a jogada " + total + " errou sua CA " + monkAC +
              " e foi redirecionada para " + (targetName.value.trim() || "o novo alvo") +
              (total >= ac ? ", acertando CA " + ac + "." : ", mas errou CA " + ac + ".")
          };
        }, "Ataque redirecionado para o novo alvo; 1 Ki gasto e reação usada.");
      }, kiRemaining < 1 || Boolean(turn.reactionUsed));
      return;
    }
    if (feature.id === "drunken-master-supp-03" && subclassId === "drunken-master") {
      addButton("Sorte do Bêbado · cancelar desvantagem · 2 Ki", () => {
        updateActiveCharacter((active) => {
          if (active.monkCancelDisadvantageNextRoll) throw new Error("Você já preparou o cancelamento da próxima desvantagem.");
          const spent = spendKi(active, 2);
          return { ...spent, monkCancelDisadvantageNextRoll: true };
        }, "Sorte do Bêbado preparada. A próxima jogada com desvantagem será feita normalmente; 2 Ki gastos.");
      }, kiRemaining < 2 || Boolean(character.monkCancelDisadvantageNextRoll));
      addNote("A próxima jogada de ataque, teste de atributo ou resistência que esteja com desvantagem ignora essa desvantagem.");
      return;
    }
    if (feature.id === "drunken-master-supp-04" && subclassId === "drunken-master") {
      addNote("Frenesi Embriagado: no nível 17, a Rajada de Golpes passa a fazer até cinco ataques, cada um contra uma criatura diferente. O botão da Rajada no painel de Ki já reúne os cinco ataques e cobra 4 Ki no total (1 da Rajada + 3 adicionais).");
      return;
    }

    // Kensei: selected weapons, Agile Parry, Kensei's Shot, Deft Strike and Sharpen the Blade.
    if (feature.id === "kensei-supp-01" && subclassId === "kensei") {
      const weaponOptions = catalogs.equipment.filter((item) => item.category === "weapon" &&
        (item.weaponGroup === "simple" || item.weaponGroup === "martial") &&
        !(item.properties || []).some((property) => {
          const normalized = String(property).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
          return normalized === "especial" || (normalized === "pesada" && item.id !== "longbow");
        }));
      const current = [...(character.monkKenseiWeaponIds || [])];
      const melee = document.createElement("select");
      melee.setAttribute("aria-label", "Arma Kensei corpo a corpo");
      const ranged = document.createElement("select");
      ranged.setAttribute("aria-label", "Arma Kensei à distância");
      for (const item of weaponOptions.filter((entry) => entry.attackType === "melee")) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        melee.append(option);
      }
      for (const item of weaponOptions.filter((entry) => entry.attackType === "ranged" &&
        (entry.id === "longbow" || !(entry.properties || []).some((property) => /pesada|especial/i.test(String(property)))))) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        ranged.append(option);
      }
      if (current[0]) melee.value = current[0];
      if (current[1]) ranged.value = current[1];
      card.append(melee, ranged);
      const extraWeapon = document.createElement("select");
      extraWeapon.setAttribute("aria-label", "Arma Kensei adicional");
      const emptyExtra = document.createElement("option");
      emptyExtra.value = "";
      emptyExtra.textContent = "Adicionar arma (níveis 6, 11 e 17)";
      extraWeapon.append(emptyExtra);
      for (const item of weaponOptions) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name + (item.attackType === "ranged" ? " · à distância" : " · corpo a corpo");
        extraWeapon.append(option);
      }
      card.append(extraWeapon);
      addButton("Confirmar / atualizar armas Kensei", () => {
        updateActiveCharacter((active) => {
          const existing = [...(active.monkKenseiWeaponIds || [])];
          const ids = existing.length ? existing : [melee.value, ranged.value].filter(Boolean);
          if (!existing.length && ids.length < 2) throw new Error("Escolha uma arma corpo a corpo e uma à distância.");
          if (extraWeapon.value && !ids.includes(extraWeapon.value)) {
            const max = 2 + (level >= 6 ? 1 : 0) + (level >= 11 ? 1 : 0) + (level >= 17 ? 1 : 0);
            if (ids.length >= max) throw new Error("Você já escolheu o número máximo de armas Kensei para seu nível.");
            ids.push(extraWeapon.value);
          }
          return { ...active, monkKenseiWeaponIds: [...new Set(ids)] };
        }, "Armas Kensei registradas. Você recebe proficiência com as armas escolhidas.");
      });
      addNote("Armas já escolhidas: " + (current.length ? current.map((id) => getEquipmentItem(id)?.name || id).join(", ") : "nenhuma") + ".");

      addNote("Nos níveis 6, 11 e 17 você pode adicionar outra arma elegível; confirme novamente a lista completa de escolhas.");
      return;
    }
    if (feature.id === "kensei-supp-02" && subclassId === "kensei") {
      const kenseiMelee = (character.monkKenseiWeaponIds || []).some((id) => {
        const item = getEquipmentItem(id);
        return item?.attackType === "melee";
      });
      const hasWeaponInHand = (character.inventory || []).some((entry) =>
        entry.equipped && (character.monkKenseiWeaponIds || []).includes(entry.itemId) &&
        (getEquipmentItem(entry.itemId)?.attackType === "melee")
      );
      addNote("Aparar Ágil: após fazer um golpe desarmado como parte da ação Atacar enquanto segura uma arma Kensei corpo a corpo, recebe +2 CA até o início do próximo turno.");
      addButton("Aparar Ágil · ativar +2 CA", () => {
        updateActiveCharacter((active) => {
          const holding = (active.inventory || []).some((entry) => entry.equipped &&
            (active.monkKenseiWeaponIds || []).includes(entry.itemId) &&
            getEquipmentItem(entry.itemId)?.attackType === "melee");
          if (!holding || !active.lastAttack?.unarmedStrike || active.lastAttack?.monkBonusAction || active.lastAttack?.reaction) {
            throw new Error("É preciso estar segurando uma arma Kensei corpo a corpo e ter feito um golpe desarmado na ação Atacar.");
          }
          return setEffect(active, {
            id: "agile-parry", name: "Aparar Ágil", description: "+2 CA até o início do próximo turno.",
            duration: "turn"
          });
        }, "Aparar Ágil ativado: +2 CA até o início do próximo turno.");
      }, !kenseiMelee || !hasWeaponInHand || !character.lastAttack?.unarmedStrike ||
        Boolean(character.lastAttack?.monkBonusAction) || Boolean(character.lastAttack?.reaction) ||
        Boolean((character.monkActiveEffects || []).some((effect) => effect.id === "agile-parry")));
      return;
    }
    if (feature.id === "kensei-supp-03" && subclassId === "kensei") {
      addButton("Disparo Kensei · ação bônus · +1d4", () => {
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          return {
            ...setEffect(active, {
              id: "kensei-shot", name: "Disparo Kensei",
              description: "Até o fim do turno, ataques à distância com uma arma Kensei causam +1d4 do tipo da arma.",
              duration: "turn"
            }),
            monkTurnState: { ...(active.monkTurnState || {}), bonusActionUsed: true }
          };
        }, "Disparo Kensei ativado; sua ação bônus foi gasta.");
      }, Boolean(turn.bonusActionUsed));
      return;
    }
    if (feature.id === "kensei-supp-04" && subclassId === "kensei") {
      addNote("Uma Arma com a Lâmina: ataques com armas Kensei contam como mágicos. Deft Strike: uma vez por turno, ao acertar com arma Kensei, gaste 1 Ki para acrescentar um dado de Artes Marciais ao dano de um dos acertos.");
      const equipped = (character.inventory || []).find((entry) =>
        entry.instanceId === character.lastAttack?.itemInstanceId && entry.equipped &&
        (character.monkKenseiWeaponIds || []).includes(entry.itemId));
      const hitAttacks = (character.lastAttack?.attacks || []).map((attack, index) => ({ attack, index }))
        .filter(({ attack }) => attack.hit === true);
      const hitSelect = document.createElement("select");
      hitSelect.setAttribute("aria-label", "Acerto que receberá Deft Strike");
      for (const entry of hitAttacks) {
        const option = document.createElement("option");
        option.value = String(entry.index);
        option.textContent = "Acerto " + (entry.index + 1);
        hitSelect.append(option);
      }
      card.append(hitSelect);
      addButton("Deft Strike · +1 " + martialDie + " · 1 Ki", () => {
        updateActiveCharacter((active) => {
          const current = active.lastAttack;
          const selectedIndex = Number(hitSelect.value);
          const selectedHit = current?.attacks?.[selectedIndex];
          const selectedWeapon = (active.inventory || []).find((entry) =>
            entry.instanceId === current?.itemInstanceId && entry.equipped &&
            (active.monkKenseiWeaponIds || []).includes(entry.itemId));
          if (!current || !selectedHit || selectedHit.hit !== true || !selectedWeapon) {
            throw new Error("Deft Strike exige um acerto com arma Kensei.");
          }
          if (current.damageTotal !== undefined && current.damageTotal !== null) {
            throw new Error("Deft Strike deve ser aplicado antes de rolar o dano.");
          }
          if (active.monkTurnState?.deftStrikeUsed) throw new Error("Deft Strike só pode ser usado uma vez por turno.");
          const spent = spendKi(active, 1);
          const bonus = rollDice({ count: 1, sides: diceSides });
          return {
            ...spent,
            lastAttack: {
              ...current,
              monkKenseiDeftStrike: {
                attackIndex: selectedIndex,
                roll: bonus,
                bonus: bonus.total
              }
            },
            monkTurnState: { ...(active.monkTurnState || {}), deftStrikeUsed: true },
            monkLastFeatureResult: "Deft Strike: +" + bonus.total + " de dano adicional ao acerto " +
              (selectedIndex + 1) + " (" + martialDie + ")."
          };
        }, "Deft Strike aplicado ao acerto escolhido; 1 Ki gasto. O dano adicional será somado na rolagem de dano.");
      }, kiRemaining < 1 || !equipped || !hitAttacks.length ||
        Boolean(turn.deftStrikeUsed) || (character.lastAttack?.damageTotal !== undefined && character.lastAttack?.damageTotal !== null));
      return;
    }
    if (feature.id === "kensei-supp-05" && subclassId === "kensei") {
      const amount = addInput("Ki para Afiar a Lâmina (1 a 3)", "number", 1);
      const weaponSelect = document.createElement("select");
      weaponSelect.setAttribute("aria-label", "Arma Kensei a afiar");
      for (const entry of (character.inventory || []).filter((entry) => entry.equipped &&
        (character.monkKenseiWeaponIds || []).includes(entry.itemId))) {
        const item = getEquipmentItem(entry.itemId);
        const option = document.createElement("option");
        option.value = entry.instanceId;
        option.textContent = entry.name || item?.name || entry.itemId;
        weaponSelect.append(option);
      }
      card.append(weaponSelect);
      addButton("Afiar a Lâmina · ação bônus", () => {
        const cost = Number(amount.value);
        const entry = character.inventory?.find((item) => item.instanceId === weaponSelect.value);
        const weapon = entry ? getEquipmentItem(entry.itemId) : null;
        if (!entry || !weapon) {
          game.restResult.textContent = "Equipe uma arma Kensei antes de afiá-la.";
          game.restResult.className = "result-line error";
          return;
        }
        if (!Number.isInteger(cost) || cost < 1 || cost > 3) {
          game.restResult.textContent = "Afiar a Lâmina permite gastar de 1 a 3 pontos de Ki.";
          game.restResult.className = "result-line error";
          return;
        }
        if (Number(weapon.attackBonus || 0) > 0 || Number(weapon.damageBonus || 0) > 0 ||
            entry.infusion?.effects?.attackBonus || entry.infusion?.effects?.damageBonus) {
          game.restResult.textContent = "Afiar a Lâmina não funciona em uma arma que já tenha bônus mágico de ataque e dano.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const spent = spendKi(active, cost);
          return {
            ...setEffect(spent, {
              id: "sharpen-the-blade", name: "Afiar a Lâmina",
              weaponInstanceId: entry.instanceId, bonus: cost,
              description: "+" + cost + " em ataque e dano por 1 minuto.",
              expiresAt: new Date(Date.now() + 60000).toISOString(),
              duration: "minute"
            }),
            monkTurnState: { ...(active.monkTurnState || {}), bonusActionUsed: true }
          };
        }, "Afiar a Lâmina: +" + cost + " em ataque e dano por 1 minuto; " + cost + " Ki gastos.");
      }, Boolean(turn.bonusActionUsed) || kiRemaining < 1);
      return;
    }
    if (feature.id === "kensei-supp-06" && subclassId === "kensei") {
      const state = character.lastAttack || null;
      const attacks = state?.attacks || [];
      const currentTurnAttack = state &&
        Number(state.monkTurnNumber ?? -1) === Number(character.monkTurnNumber || 0) &&
        !state.reaction && ["melee", "ranged"].includes(state.attackType);
      const missed = currentTurnAttack
        ? attacks.map((attack, index) => ({ attack, index })).filter(({ attack }) => attack.hit === false)
        : [];
      const indexInput = document.createElement("select");
      indexInput.setAttribute("aria-label", "Ataque perdido a repetir");
      for (const item of missed) {
        const option = document.createElement("option");
        option.value = String(item.index);
        option.textContent = "Ataque " + (item.index + 1);
        indexInput.append(option);
      }
      card.append(indexInput);
      addNote("Uma vez em cada um dos seus turnos, quando errar com um ataque com arma, pode repetir a jogada. O novo resultado substitui o anterior.");
      addButton("Precisão Infalível · repetir ataque perdido", () => {
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.unerringAccuracyUsed) throw new Error("Precisão Infalível já foi usada neste turno.");
          const current = active.lastAttack;
          if (!current || Number(current.monkTurnNumber ?? -1) !== Number(active.monkTurnNumber || 0) ||
              current.reaction || !["melee", "ranged"].includes(current.attackType)) {
            throw new Error("Precisão Infalível exige um ataque com arma realizado no seu turno atual.");
          }
          if (current.targetAC === null) throw new Error("Informe a CA do alvo na jogada original.");
          const idx = Number(indexInput.value);
          const original = current.attacks?.[idx];
          if (!original || original.hit !== false) throw new Error("Escolha um ataque que tenha errado.");
          if (current.damageTotal !== undefined && current.damageTotal !== null) {
            throw new Error("Precisão Infalível deve ser usada antes de rolar o dano.");
          }
          const rerollMode = original.rollMode || current.rollMode || "normal";
          const reroll = rollAttack({
            attackBonus: current.attackBonus, targetAC: current.targetAC,
            mode: rerollMode, criticalThreshold: 20
          });
          const nextAttacks = current.attacks.map((attack, i) => i === idx ? {
            ...reroll, rollMode: rerollMode, damageFormula: attack.damageFormula
          } : attack);
          const hits = nextAttacks.filter((attack) => attack.hit === true).length;
          return {
            ...active,
            lastAttack: {
              ...current, attacks: nextAttacks,
              hit: hits > 0 ? true : nextAttacks.every((attack) => attack.hit === false) ? false : null,
              rolls: nextAttacks.flatMap((attack) => attack.rolls),
              natural: nextAttacks[0]?.natural ?? current.natural,
              critical: nextAttacks.some((attack) => attack.critical),
              total: nextAttacks.map((attack) => attack.total).join(", "),
              summary: current.summary + " · Precisão Infalível: ataque " + (idx + 1) +
                " repetido: " + reroll.total + (reroll.hit ? " acertou." : " errou.")
            },
            monkTurnState: { ...(active.monkTurnState || {}), unerringAccuracyUsed: true }
          };
        }, "Precisão Infalível usada.");
      }, !missed.length || Boolean(turn.unerringAccuracyUsed) ||
        (state?.damageTotal !== undefined && state?.damageTotal !== null));
      return;
    }

    // Sun Soul: radiant ranged spell attacks and ki-powered area attacks.
    if (feature.id === "sun-soul-supp-01" && subclassId === "sun-soul") {
      addNote("Raio Solar Radiante: ataque mágico à distância, alcance 9 m, proficiente, usa Destreza e causa " + martialDie + " de dano radiante.");
      addButton("Raio Solar · ação Atacar (" + getClassAttackCount("monk", level) + " disparo(s))", () =>
        performMonkSunBolt(getClassAttackCount("monk", level), "Raio Solar Radiante"),
        Boolean(turn.attackActionUsed));
      addButton("Raio Solar · 2 disparos como ação bônus · 1 Ki", () =>
        performMonkSunBolt(2, "Rajada de Raios Solares", 1, true),
        !turn.attackActionUsed || Boolean(turn.bonusActionUsed) || kiRemaining < 1 ||
          character.monkLastAttackActionType !== "sun-bolt");
      return;
    }
    if (feature.id === "sun-soul-supp-02" && subclassId === "sun-soul") {
      const extra = addInput("Ki adicional para elevar Mãos Flamejantes", "number", 0);
      const target = addInput("Modificador de resistência de Destreza do alvo", "number", 0);
      addButton("Golpe Solar Abrasador · Mãos Flamejantes", () => {
        const additional = Number(extra.value);
        const cost = 2 + additional;
        if (!Number.isInteger(additional) || additional < 0 || cost > Math.floor(level / 2)) {
          game.restResult.textContent = "O custo total deve ser de 2 Ki até metade do seu nível de Monge.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (!active.monkTurnState?.attackActionUsed) throw new Error("Use primeiro a ação Atacar.");
          if (active.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const spent = spendKi(active, cost);
          const save = rollD20Test({ modifier: Number(target.value) || 0, dc: getKiSaveDC(active), mode: "normal" });
          const damage = rollDice({ count: 3 + additional, sides: 6 });
          return {
            ...spent,
            monkTurnState: { ...(active.monkTurnState || {}), bonusActionUsed: true },
            monkLastFeatureResult: "Golpe Solar Abrasador: Mãos Flamejantes nível " + (1 + additional) +
              ". Destreza do alvo: " + save.total + " contra CD " + getKiSaveDC(active) +
              " (" + (save.success ? "sucesso, metade" : "falha, dano completo") + "). Dano: " +
              damage.total + " de fogo. Ki gasto: " + cost + "."
          };
        }, "Golpe Solar Abrasador conjurado como ação bônus; " + (2 + Number(extra.value || 0)) + " Ki gastos.");
      }, kiRemaining < 2 || Boolean(turn.bonusActionUsed) || !turn.attackActionUsed);
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "sun-soul-supp-03" && subclassId === "sun-soul") {
      const extra = addInput("Ki adicional (0 a 3)", "number", 0);
      const saveMod = addInput("Modificador de resistência de Constituição do alvo", "number", 0);
      addButton("Explosão Solar Abrasadora · ação", () => {
        const additional = Number(extra.value);
        if (!Number.isInteger(additional) || additional < 0 || additional > 3) {
          game.restResult.textContent = "Escolha de 0 a 3 Ki adicionais.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          const cost = 3 + additional;
          const spent = spendKi(active, cost);
          const damage = rollDice({ count: 2 + 2 * additional, sides: 6 });
          const save = rollD20Test({ modifier: Number(saveMod.value) || 0, dc: getKiSaveDC(active), mode: "normal" });
          const finalDamage = save.success ? 0 : damage.total;
          return {
            ...spent,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Explosão Solar Abrasadora: esfera de raio 6 m a até 45 m. Constituição " +
              save.total + " contra CD " + getKiSaveDC(active) + " (" + (save.success ? "sucesso: sem dano" : "falha: dano completo") +
              "). Dano radiante: " + finalDamage + " (" + (2 + 2 * additional) + "d6 rolados). Ki gasto: " + cost + "."
          };
        }, "Explosão Solar Abrasadora usada; " + (3 + Number(extra.value || 0)) + " Ki gastos.");
      }, kiRemaining < 3 || Boolean(turn.actionUsed));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "sun-soul-supp-04" && subclassId === "sun-soul") {
      const lightActive = (character.monkActiveEffects || []).some((effect) => effect.id === "sun-shield-light");
      addButton(lightActive ? "Apagar aura luminosa" : "Acender aura · luz plena 9 m + penumbra 9 m", () => {
        updateActiveCharacter((active) => ({
          ...active,
          monkActiveEffects: lightActive
            ? (active.monkActiveEffects || []).filter((effect) => effect.id !== "sun-shield-light")
            : [...(active.monkActiveEffects || []), {
              id: "sun-shield-light", name: "Escudo Solar",
              description: "Luz plena em 9 m e penumbra por mais 9 m.",
              duration: "until-ended"
            }]
        }), lightActive ? "Aura do Escudo Solar apagada." : "Aura do Escudo Solar acesa.");
      });
      const target = addInput("Modificador de resistência do alvo (se aplicável)", "number", 0);
      addButton("Escudo Solar · reação após ataque corpo a corpo", () => {
        const damage = Math.max(0, 5 + wisdom);
        updateActiveCharacter((active) => {
          if (!(active.monkActiveEffects || []).some((effect) => effect.id === "sun-shield-light")) {
            throw new Error("Acenda a aura do Escudo Solar primeiro.");
          }
          if (active.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada neste turno.");
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), reactionUsed: true },
            monkLastFeatureResult: "Escudo Solar: causa " + damage + " de dano radiante ao atacante como reação."
          };
        }, "Escudo Solar usado; reação gasta.");
      }, !lightActive || Boolean(turn.reactionUsed));
      return;
    }

    // Way of Mercy: healing, harm and ultimate restoration.
    if (feature.id === "mercy-supp-01" && subclassId === "mercy") {
      addNote("Instrumentos da Misericórdia: proficiência em Medicina e ferramentas de herbalismo; máscara cerimonial escolhida pelo jogador.");
      return;
    }
    if (feature.id === "mercy-supp-02" && subclassId === "mercy") {
      const target = addInput("Nome do alvo tocado", "text", "Aliado");
      addButton("Mão da Cura · ação · 1 Ki", () => {
        if (!target.value.trim()) {
          game.restResult.textContent = "Informe a criatura que receberá a cura.";
          game.restResult.className = "result-line error";
          target.focus();
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          const spent = spendKi(active, 1);
          const healing = rollDice({ count: 1, sides: diceSides, modifier: wisdom });
          return {
            ...spent,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Mão da Cura em " + target.value.trim() + ": " + martialDie +
              " (" + healing.rolls[0] + ") + Sabedoria (" + wisdom + ") = " +
              Math.max(1, healing.total) + " PV restaurados. Ki gasto: 1."
          };
        }, "Mão da Cura usada; 1 Ki gasto. Aplique a cura ao alvo indicado.");
      }, kiRemaining < 1 || Boolean(turn.actionUsed));
      return;
    }
    if (feature.id === "mercy-supp-03" && subclassId === "mercy") {
      const target = addInput("Nome do alvo atingido", "text", character.lastAttack?.targetName || "");
      const hitAttacks = (character.lastAttack?.attacks || []).map((attack, index) => ({ attack, index }))
        .filter(({ attack }) => attack.hit === true);
      const hitSelect = document.createElement("select");
      hitSelect.setAttribute("aria-label", "Acerto que receberá Mão do Dano");
      for (const entry of hitAttacks) {
        const option = document.createElement("option");
        option.value = String(entry.index);
        option.textContent = "Acerto " + (entry.index + 1) + (entry.attack.targetName ? " · " + entry.attack.targetName : "");
        hitSelect.append(option);
      }
      card.append(hitSelect);
      const canFree = level >= 11 && character.lastAttack?.monkBonusAction &&
        ["Rajada de Golpes", "Rajada da Misericórdia"].includes(character.lastAttack?.name);
      addNote("Uma vez por turno quando acertar com golpe desarmado. No nível 11+, Mão do Dano não custa Ki quando usada em um golpe da Rajada de Golpes.");
      addButton("Mão do Dano · " + (canFree ? "sem Ki pela Rajada" : "1 Ki"), () => {
        if (!target.value.trim()) {
          game.restResult.textContent = "Informe o alvo atingido.";
          game.restResult.className = "result-line error";
          target.focus();
          return;
        }
        updateActiveCharacter((active) => {
          const current = active.lastAttack;
          if (!current || current.hit === false || !current.unarmedStrike) {
            throw new Error("Mão do Dano exige um acerto com golpe desarmado.");
          }
          if (!current.attacks?.length) throw new Error("Não há acertos individuais para aplicar Mão do Dano.");
          const attackIndex = Number(hitSelect.value);
          const selectedHit = current.attacks?.[attackIndex];
          if (!selectedHit || selectedHit.hit !== true) throw new Error("Escolha um golpe desarmado que tenha acertado.");
          if (current.damageTotal !== undefined && current.damageTotal !== null) {
            throw new Error("Aplique Mão do Dano antes de rolar o dano.");
          }
          if (active.monkTurnState?.mercyHarmUsed) throw new Error("Mão do Dano só pode ser usada uma vez por turno.");
          const freeInFlurry = Number(active.level || 1) >= 11 && current.monkBonusAction &&
            ["Rajada de Golpes", "Rajada da Misericórdia"].includes(current.name);
          const spent = freeInFlurry ? active : spendKi(active, 1);
          const extraDamage = rollDice({ count: 1, sides: diceSides, modifier: wisdom });
          return {
            ...spent,
            lastAttack: {
              ...current,
              monkMercyHarm: {
                attackIndex,
                roll: extraDamage,
                bonus: extraDamage.total,
                targetName: target.value.trim()
              }
            },
            monkTurnState: { ...(active.monkTurnState || {}), mercyHarmUsed: true },
            monkLastFeatureResult: "Mão do Dano contra " + target.value.trim() + ": +" +
              extraDamage.total + " de dano necrótico (" + martialDie + " + Sabedoria)."
          };
        }, "Mão do Dano aplicada ao acerto escolhido." + (canFree ? " Sem custo de Ki." : " 1 Ki gasto."));
      }, !hitAttacks.length || !character.lastAttack?.unarmedStrike ||
        (!canFree && kiRemaining < 1) || Boolean(turn.mercyHarmUsed) ||
        (character.lastAttack?.damageTotal !== undefined && character.lastAttack?.damageTotal !== null));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "mercy-supp-04" && subclassId === "mercy") {
      addNote("Toque do Médico: Mão da Cura também pode encerrar uma doença ou as condições Cego, Surdo, Paralisado, Envenenado ou Atordoado. Mão do Dano também deixa o alvo Envenenado até o fim do seu próximo turno.");
      return;
    }
    if (feature.id === "mercy-supp-05" && subclassId === "mercy") {
      const healingCount = addInput("Ataques da Rajada substituídos por Mão da Cura (0 a 2)", "number", 0);
      const healingTarget = addInput("Nome da criatura que receberá a cura", "text", "");
      addButton("Rajada de Cura e Dano · 1 Ki", () => {
        const number = Number(healingCount.value);
        if (!Number.isInteger(number) || number < 0 || number > 2) {
          game.restResult.textContent = "Escolha de 0 a 2 golpes para substituir por cura.";
          game.restResult.className = "result-line error";
          return;
        }
        if (number > 0 && !healingTarget.value.trim()) {
          game.restResult.textContent = "Informe a criatura tocada que receberá a cura.";
          game.restResult.className = "result-line error";
          healingTarget.focus();
          return;
        }
        performMonkBonusAttackSequence(2, "Rajada da Misericórdia", 1, {
          requireAttackAction: true,
          healingStrikes: number,
          healingTargetName: healingTarget.value.trim()
        });
      }, kiRemaining < 1 || !turn.attackActionUsed || Boolean(turn.bonusActionUsed));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "mercy-supp-06" && subclassId === "mercy") {
      const target = addInput("Nome da criatura morta (morte há no máximo 24 horas)", "text", "");
      addButton("Mão da Misericórdia Suprema · 5 Ki · ação", () => {
        if (!target.value.trim()) {
          game.restResult.textContent = "Informe a criatura morta que receberá a ressurreição.";
          game.restResult.className = "result-line error";
          target.focus();
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkFeatureUses?.includes("hand-of-ultimate-mercy")) {
            throw new Error("Mão da Misericórdia Suprema já foi usada desde o último descanso longo.");
          }
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          const spent = spendKi(active, 5);
          const roll = rollDice({ count: 4, sides: 10, modifier: wisdom });
          return {
            ...spent,
            monkFeatureUses: [...(active.monkFeatureUses || []), "hand-of-ultimate-mercy"],
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Mão da Misericórdia Suprema: " + target.value.trim() +
              " retorna à vida com " + Math.max(1, roll.total) + " PV (4d10 + Sabedoria)."
          };
        }, "Mão da Misericórdia Suprema usada; 5 Ki gastos. Aplique a ressurreição ao alvo.");
      }, kiRemaining < 5 || hasUse("hand-of-ultimate-mercy") || Boolean(turn.actionUsed));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }

    // Astral Self: arms, visage, body, awakening and deflect energy.
    if (feature.id === "astral-self-supp-01" && subclassId === "astral-self") {
      const active = (character.monkActiveEffects || []).some((effect) => effect.id === "astral-arms" || effect.id === "astral-awakened");
      addNote("Braços Astrais: ataques desarmados usam Sabedoria, causam dano de força e têm +1,5 m de alcance por 10 minutos. A manifestação causa 2 dados de Artes Marciais de dano de força (resistência de Destreza) a criaturas escolhidas a até 3 m.");
      const pulseSave = addInput("Modificador de resistência de Destreza dos alvos no raio de 3 m", "number", 0);
      addButton("Manifestar Braços Astrais · ação bônus · 1 Ki", () => {
        const modifier = Number(pulseSave.value);
        if (!Number.isInteger(modifier) || modifier < -20 || modifier > 30) {
          game.restResult.textContent = "Informe um modificador de resistência válido.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((current) => {
          if (current.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const spent = spendKi(current, 1);
          const save = rollD20Test({ modifier, dc: getKiSaveDC(current), mode: "normal" });
          const pulse = rollDice({ count: 2, sides: diceSides });
          const effect = {
            id: "astral-arms", name: "Braços Astrais",
            description: "Duração 10 minutos; ataques desarmados usam Sabedoria, dano de força e alcance +1,5 m.",
            duration: "ten-minutes"
          };
          return {
            ...setEffect(spent, effect),
            monkTurnState: { ...(current.monkTurnState || {}), bonusActionUsed: true },
            monkLastFeatureResult: "Manifestação dos Braços Astrais: criatura escolhida a até 3 m faz resistência de Destreza (" +
              save.total + " contra CD " + getKiSaveDC(current) + "). " +
              (save.success ? "Sucesso: metade" : "Falha: dano completo") + " de " +
              (save.success ? Math.floor(pulse.total / 2) : pulse.total) + " de dano de força (2 dados de Artes Marciais)."
          };
        }, "Braços Astrais manifestados por 10 minutos; 1 Ki gasto.");
      }, active || kiRemaining < 1 || Boolean(turn.bonusActionUsed));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "astral-self-supp-02" && subclassId === "astral-self") {
      const arms = (character.monkActiveEffects || []).some((effect) => effect.id === "astral-arms" || effect.id === "astral-awakened");
      addButton("Manifestar Visagem Astral · ação bônus · 1 Ki", () => {
        updateActiveCharacter((current) => {
          const existingArms = (current.monkActiveEffects || []).some((effect) => effect.id === "astral-arms" || effect.id === "astral-awakened");
          if (current.monkTurnState?.bonusActionUsed && !existingArms) throw new Error("Sua ação bônus já foi usada neste turno.");
          const spent = spendKi(current, 1);
          return {
            ...setEffect(spent, {
              id: "astral-visage", name: "Visagem Astral",
              description: "Visão na escuridão mágica e comum até 36 m; vantagem em Intuição e Intimidação; fala telepática seletiva até 18 m.",
              duration: "ten-minutes"
            }),
            monkTurnState: {
              ...(current.monkTurnState || {}),
              bonusActionUsed: true
            }
          };
        }, "Visagem Astral manifestada por 10 minutos; 1 Ki gasto.");
      }, Boolean((character.monkActiveEffects || []).some((effect) => effect.id === "astral-visage" || effect.id === "astral-awakened")) ||
        kiRemaining < 1 || (Boolean(turn.bonusActionUsed) && !arms));
      return;
    }
    if (feature.id === "astral-self-supp-03" && subclassId === "astral-self") {
      const arms = (character.monkActiveEffects || []).some((effect) => effect.id === "astral-arms" || effect.id === "astral-awakened");
      const visage = (character.monkActiveEffects || []).some((effect) => effect.id === "astral-visage" || effect.id === "astral-awakened");
      addNote("Corpo Astral: exige Braços e Visagem manifestados; não custa Ki nem ação. Deflete ácido, frio, fogo, força, elétrico e trovão usando reação, reduzindo 1d10 + Sabedoria.");
      addButton("Manifestar Corpo Astral · gratuito", () => {
        updateActiveCharacter((active) => {
          const currentArms = (active.monkActiveEffects || []).some((effect) => effect.id === "astral-arms" || effect.id === "astral-awakened");
          const currentVisage = (active.monkActiveEffects || []).some((effect) => effect.id === "astral-visage" || effect.id === "astral-awakened");
          if (!currentArms || !currentVisage) throw new Error("Manifeste primeiro Braços e Visagem Astrais.");
          return setEffect(active, {
            id: "astral-body", name: "Corpo Astral",
            description: "Defletir ácido, frio, fogo, força, elétrico ou trovão com reação; uma vez por turno, +1 dado de Artes Marciais nos Braços Astrais.",
            duration: "ten-minutes"
          });
        }, "Corpo Astral manifestado sem custo adicional.");
      }, !arms || !visage || Boolean((character.monkActiveEffects || []).some((effect) => effect.id === "astral-body" || effect.id === "astral-awakened")));
      const astralHits = character.lastAttack?.astralArmsAttack
        ? (character.lastAttack.attacks || []).map((attack, index) => ({ attack, index }))
            .filter(({ attack }) => attack.hit === true)
        : [];
      const astralHitSelect = document.createElement("select");
      astralHitSelect.setAttribute("aria-label", "Acerto que receberá Braços Empoderados");
      for (const entry of astralHits) {
        const option = document.createElement("option");
        option.value = String(entry.index);
        option.textContent = "Acerto " + (entry.index + 1);
        astralHitSelect.append(option);
      }
      card.append(astralHitSelect);
      addButton("Braços Empoderados · +1 " + martialDie + " de força", () => {
        updateActiveCharacter((active) => {
          const bodyActive = (active.monkActiveEffects || []).some((effect) =>
            (effect.id === "astral-body" || effect.id === "astral-awakened") &&
            (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
          );
          if (!bodyActive || !active.lastAttack?.astralArmsAttack) {
            throw new Error("Braços Empoderados exige Corpo Astral ativo e um ataque com os Braços Astrais.");
          }
          if (active.monkTurnState?.astralEmpoweredArmsUsed) {
            throw new Error("Braços Empoderados só pode ser usado uma vez por turno.");
          }
          if (active.lastAttack.damageTotal !== undefined && active.lastAttack.damageTotal !== null) {
            throw new Error("Aplique Braços Empoderados antes de rolar o dano.");
          }
          const attackIndex = Number(astralHitSelect.value);
          const selectedHit = active.lastAttack.attacks?.[attackIndex];
          if (!selectedHit || selectedHit.hit !== true) {
            throw new Error("Escolha um ataque dos Braços Astrais que tenha acertado.");
          }
          const roll = rollDice({ count: 1, sides: diceSides });
          return {
            ...active,
            lastAttack: {
              ...active.lastAttack,
              monkAstralEmpoweredArms: { attackIndex, roll, bonus: roll.total }
            },
            monkTurnState: { ...(active.monkTurnState || {}), astralEmpoweredArmsUsed: true },
            monkLastFeatureResult: "Braços Empoderados: +" + roll.total + " de dano de força no acerto " +
              (attackIndex + 1) + " (" + martialDie + ")."
          };
        }, "Braços Empoderados aplicado; o dado adicional será somado na rolagem de dano.");
      }, !arms || !visage || !astralHits.length || Boolean(turn.astralEmpoweredArmsUsed) ||
        (character.lastAttack?.damageTotal !== undefined && character.lastAttack?.damageTotal !== null));
      const damageType = document.createElement("select");
      for (const type of ["ácido","frio","fogo","força","elétrico","trovão"]) {
        const option = document.createElement("option");
        option.value = type;
        option.textContent = type;
        damageType.append(option);
      }
      const incoming = addInput("Dano recebido do tipo escolhido", "number", 10);
      const result = document.createElement("p");
      result.className = "resource-rule-note";
      card.append(damageType);
      addButton("Defletir Energia · reação", () => {
        const amount = Number(incoming.value);
        if (!Number.isInteger(amount) || amount < 0) {
          result.textContent = "Informe um dano válido.";
          return;
        }
        updateActiveCharacter((active) => {
          if (!(active.monkActiveEffects || []).some((effect) => effect.id === "astral-body" || effect.id === "astral-awakened")) {
            throw new Error("O Corpo Astral precisa estar manifestado.");
          }
          if (active.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada neste turno.");
          const roll = rollDice({ count: 1, sides: 10, modifier: wisdom });
          const reduction = Math.max(1, roll.total);
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), reactionUsed: true },
            monkLastFeatureResult: "Defletir Energia (" + damageType.value + "): d10 [" + roll.rolls[0] +
              "] + Sabedoria (" + wisdom + ") = " + reduction + " reduzidos. Dano restante: " + Math.max(0, amount - reduction) + "."
          };
        }, "Defletir Energia usado; sua reação foi gasta.");
      }, !arms || !visage || Boolean(turn.reactionUsed));
      card.append(result);
      return;
    }
    if (feature.id === "astral-self-supp-04" && subclassId === "astral-self") {
      addButton("Eu Astral Desperto · ação bônus · 5 Ki · 10 minutos", () => {
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const spent = spendKi(active, 5);
          return {
            ...setEffect(spent, {
              id: "astral-awakened", name: "Eu Astral Desperto",
              description: "+2 CA, três ataques com os Braços Astrais na ação Atacar, Braços/Visagem/Corpo ativos por 10 minutos.",
              duration: "ten-minutes"
            }),
            monkTurnState: { ...(active.monkTurnState || {}), bonusActionUsed: true }
          };
        }, "Eu Astral Desperto ativado por 10 minutos; 5 Ki gastos e +2 CA.");
      }, kiRemaining < 5 || Boolean(turn.bonusActionUsed));
      return;
    }

    // Way of the Long Death.
    if (feature.id === "long-death-audit-01" && subclassId === "long-death") {
      const tempHp = Math.max(1, wisdom + level);
      addButton("Toque da Morte · aplicar " + tempHp + " PV temporários", () => {
        updateActiveCharacter((active) => ({
          ...active,
          temporaryHp: Math.max(Number(active.temporaryHp || 0), tempHp),
          monkLastFeatureResult: "Toque da Morte: recebeu " + tempHp + " PV temporários ao reduzir um inimigo a 0 PV a até 1,5 m."
        }), "Toque da Morte aplicado: " + tempHp + " PV temporários.");
      });
      return;
    }
    if (feature.id === "long-death-audit-02" && subclassId === "long-death") {
      const targets = addInput("Criaturas a até 9 m (Nome:modificador de Sabedoria; separe por vírgulas)", "text", "");
      addNote("Cada criatura escolhida que possa ver você faz resistência de Sabedoria contra sua CD de Ki; em falha, fica Amedrontada até o fim do seu próximo turno.");
      addButton("Hora da Ceifa · ação · CD de Ki " + getKiSaveDC(character), () => {
        const entries = String(targets.value || "").split(",").map((value) => value.trim()).filter(Boolean);
        if (!entries.length) {
          game.restResult.textContent = "Informe ao menos uma criatura e seu modificador de Sabedoria.";
          game.restResult.className = "result-line error";
          targets.focus();
          return;
        }
        const parsed = [];
        for (const entry of entries) {
          const separator = entry.lastIndexOf(":");
          const name = separator > 0 ? entry.slice(0, separator).trim() : "";
          const modifier = separator > 0 ? Number(entry.slice(separator + 1).trim()) : NaN;
          if (!name || !Number.isInteger(modifier) || modifier < -20 || modifier > 30) {
            game.restResult.textContent = "Use o formato Nome:+modificador de Sabedoria para cada criatura.";
            game.restResult.className = "result-line error";
            return;
          }
          parsed.push({ name, modifier });
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          const results = parsed.map((target) => {
            const save = rollD20Test({ modifier: target.modifier, dc: getKiSaveDC(active), mode: "normal" });
            return target.name + ": resistência de Sabedoria " + save.total + " contra CD " +
              getKiSaveDC(active) + " — " + (save.success
                ? "resistiu; não fica Amedrontado"
                : "falhou; fica Amedrontado até o fim do seu próximo turno") + ".";
          });
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Hora da Ceifa (raio de 9 m): " + results.join(" ")
          };
        }, "Hora da Ceifa usada; sua ação foi gasta.");
      }, Boolean(turn.actionUsed));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "long-death-audit-03" && subclassId === "long-death") {
      const autoLabel = document.createElement("label");
      const autoToggle = document.createElement("input");
      autoToggle.type = "checkbox";
      autoToggle.checked = Boolean(character.monkAutoMasteryOfDeath);
      autoToggle.addEventListener("change", () => updateActiveCharacter((active) => ({
        ...active,
        monkAutoMasteryOfDeath: autoToggle.checked
      }), autoToggle.checked
        ? "Maestria da Morte automática ativada: 1 Ki será gasto ao ser reduzido a 0 PV, se houver Ki."
        : "Maestria da Morte automática desativada."));
      autoLabel.append(autoToggle, document.createTextNode(" Ativar automaticamente quando eu for reduzido a 0 PV (1 Ki)"));
      card.append(autoLabel);
      addNote("Quando você seria reduzido a 0 PV, pode gastar 1 Ki (sem ação) para ficar com 1 PV. O modo automático não evita morte instantânea por dano massivo.");
      addButton("Maestria da Morte · gastar 1 Ki para ficar com 1 PV", () => {
        updateActiveCharacter((active) => {
          if (Number(active.currentHp || 0) > 0) throw new Error("Maestria da Morte só pode ser usada quando você seria reduzido a 0 PV.");
          if (active.deathSaves?.dead) throw new Error("Maestria da Morte não reverte morte instantânea por dano massivo.");
          const spent = spendKi(active, 1);
          return { ...spent, currentHp: 1, deathSaves: { successes: 0, failures: 0, stable: false, dead: false } };
        }, "Maestria da Morte: você permanece com 1 PV; 1 Ki gasto.");
      }, kiRemaining < 1 || Number(character.currentHp || 0) > 0 || Boolean(character.deathSaves?.dead));
      return;
    }
    if (feature.id === "long-death-audit-04" && subclassId === "long-death") {
      const cost = addInput("Pontos de Ki para gastar (1 a 10)", "number", 1);
      const saveMod = addInput("Modificador de resistência de Constituição do alvo", "number", 0);
      addButton("Toque da Longa Morte · ação", () => {
        const amount = Number(cost.value);
        if (!Number.isInteger(amount) || amount < 1 || amount > 10 || amount > kiRemaining) {
          game.restResult.textContent = "Escolha de 1 a 10 pontos de Ki, sem ultrapassar seu saldo.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          const spent = spendKi(active, amount);
          const save = rollD20Test({ modifier: Number(saveMod.value) || 0, dc: getKiSaveDC(active), mode: "normal" });
          const damage = rollDice({ count: amount * 2, sides: 10 });
          const finalDamage = save.success ? Math.floor(damage.total / 2) : damage.total;
          return {
            ...spent,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Toque da Longa Morte: resistência de Constituição " + save.total +
              " contra CD " + getKiSaveDC(active) + " (" + (save.success ? "sucesso: metade" : "falha: dano completo") +
              "). Dano necrótico: " + finalDamage + " (" + amount * 2 + "d10). Ki gasto: " + amount + "."
          };
        }, "Toque da Longa Morte usado; " + amount + " Ki gastos.");
      }, kiRemaining < 1 || Boolean(turn.actionUsed));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }

    // Way of the Ascendant Dragon.
    if (feature.id === "ascendant-dragon-audit-01" && subclassId === "ascendant-dragon") {
      const select = document.createElement("select");
      for (const type of ["ácido","frio","fogo","elétrico","veneno"]) {
        const option = document.createElement("option");
        option.value = type;
        option.textContent = type;
        select.append(option);
      }
      if (character.monkDragonDamageType) select.value = character.monkDragonDamageType;
      card.append(select);
      addButton("Confirmar tipo de dano dracônico", () => {
        updateActiveCharacter((active) => ({ ...active, monkDragonDamageType: select.value }),
          "Discípulo Dracônico: golpes desarmados agora podem causar dano " + select.value + ".");
      });
      addNote("Você aprende a falar, ler e escrever Dracônico (ou outro idioma escolhido). Quando falhar em um teste de Carisma (Intimidação ou Persuasão), pode usar sua reação para repetir o teste. Depois que essa característica transformar uma falha em sucesso, não pode ser usada novamente até um descanso longo.");
      const originalTotal = addInput("Total do teste de Intimidação/Persuasão que falhou", "number", 5);
      const difficulty = addInput("CD do teste original", "number", 12);
      const checkModifier = addInput("Modificador total da perícia", "number", 0);
      const rollMode = document.createElement("select");
      for (const [value,label] of [["normal","Normal"],["advantage","Vantagem"],["disadvantage","Desvantagem"]]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        rollMode.append(option);
      }
      card.append(rollMode);
      addButton("Presença Dracônica · repetir teste · reação", () => {
        const oldTotal = Number(originalTotal.value);
        const dc = Number(difficulty.value);
        const modifier = Number(checkModifier.value);
        if (!Number.isInteger(oldTotal) || !Number.isInteger(dc) || dc < 0 || dc > 100 ||
            !Number.isInteger(modifier) || modifier < -100 || modifier > 100 || oldTotal >= dc) {
          game.restResult.textContent = "Informe uma falha válida: total original abaixo da CD e modificador inteiro.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkDragonPresenceSucceeded) {
            throw new Error("Presença Dracônica já transformou uma falha em sucesso desde o último descanso longo.");
          }
          if (active.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada neste turno.");
          const result = rollD20Test({ modifier, dc, mode: rollMode.value });
          const converted = result.success === true;
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), reactionUsed: true },
            monkDragonPresenceSucceeded: converted ? true : Boolean(active.monkDragonPresenceSucceeded),
            monkLastFeatureResult: "Presença Dracônica: novo teste " + result.rolls.join(" / ") +
              " + " + modifier + " = " + result.total + " contra CD " + dc + ". " +
              (converted ? "A falha foi transformada em sucesso; a característica fica indisponível até descanso longo." :
                "O teste ainda falhou; você poderá tentar novamente em outro turno, desde que tenha reação.")
          };
        }, "Presença Dracônica usada; reação gasta.");
      }, Boolean(turn.reactionUsed) || Boolean(character.monkDragonPresenceSucceeded));
      return;
    }
    if (feature.id === "ascendant-dragon-audit-02" && subclassId === "ascendant-dragon") {
      const shape = document.createElement("select");
      for (const [value,label] of [["cone","Cone de 6 m"],["line","Linha de 9 m por 1,5 m"]]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        shape.append(option);
      }
      const damageType = document.createElement("select");
      for (const type of ["ácido","frio","fogo","elétrico","veneno"]) {
        const option = document.createElement("option");
        option.value = type;
        option.textContent = type;
        damageType.append(option);
      }
      const saveMod = addInput("Modificador de resistência de Destreza do alvo", "number", 0);
      const augment = document.createElement("input");
      augment.type = "checkbox";
      augment.disabled = level < 17;
      const augmentLabel = document.createElement("label");
      augmentLabel.append(augment, document.createTextNode(" Ampliar sopro: gastar +1 Ki para área maior e 4 dados (nível 17)"));
      card.append(shape, damageType, augmentLabel);
      const used = Number(character.monkDragonBreathUsesSpent || 0);
      const maximum = proficiency;
      const available = Math.max(0, maximum - used);
      addNote("Sopro do Dragão: " + available + " / " + maximum + " usos por descanso longo. Base: " +
        (level >= 11 ? "3" : "2") + " × " + martialDie +
        (level >= 17 ? "; nível 17 pode ampliar opcionalmente para 4 dados por +1 Ki." : "."));
      addButton("Sopro do Dragão · substituir um ataque", () => {
        const needsExtraUse = available <= 0;
        const augmentCost = level >= 17 && augment.checked ? 1 : 0;
        const totalKiCost = (needsExtraUse ? 2 : 0) + augmentCost;
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.attackActionUsed) throw new Error("Sua ação Atacar já foi usada neste turno.");
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          let spent = active;
          const nextUsed = Number(active.monkDragonBreathUsesSpent || 0);
          if (nextUsed >= proficiency) {
            spent = spendKi(spent, 2);
          }
          if (augmentCost) spent = spendKi(spent, augmentCost);
          const modifier = Number(saveMod.value);
          if (!Number.isInteger(modifier) || modifier < -20 || modifier > 30) {
            throw new Error("Informe um modificador de resistência de Destreza válido.");
          }
          const save = rollD20Test({
            modifier,
            dc: getKiSaveDC(active),
            mode: "normal"
          });
          const count = augmentCost ? 4 : level >= 11 ? 3 : 2;
          const damage = rollDice({ count, sides: diceSides });
          const finalDamage = save.success ? Math.floor(damage.total / 2) : damage.total;
          return {
            ...spent,
            monkDragonBreathUsesSpent: nextUsed < proficiency ? nextUsed + 1 : nextUsed,
            monkAttackReplacementsRemaining: Math.max(0, getClassAttackCount("monk", Number(active.level || 1)) - 1),
            monkTurnState: { ...(active.monkTurnState || {}), attackActionUsed: true, actionUsed: true },
            monkLastFeatureResult: "Sopro do Dragão (" +
              (shape.value === "cone" ? (augmentCost ? "cone 18 m" : "cone 6 m") :
                (augmentCost ? "linha 27 m × 1,5 m" : "linha 9 m × 1,5 m")) +
              ", " + damageType.value + "): resistência de Destreza " + save.total + " contra CD " + getKiSaveDC(active) +
              " (" + (save.success ? "sucesso: metade" : "falha") + "). Dano: " + finalDamage + " (" + count +
              " × " + martialDie + "). Ki gasto: " + totalKiCost + "."
          };
        }, "Sopro do Dragão usado. Confira forma, tipo de dano e resultado.");
      }, Boolean(turn.attackActionUsed) || Boolean(turn.actionUsed) ||
        (available === 0 && kiRemaining < (level >= 17 && augment.checked ? 3 : 2)));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      return;
    }
    if (feature.id === "ascendant-dragon-audit-03" && subclassId === "ascendant-dragon") {
      const uses = Number(character.monkDragonWingsSpent || 0);
      addNote("Asas Desdobradas: ao usar Passo do Vento, você pode voar com deslocamento igual ao seu deslocamento de caminhada até o fim do turno. Usos: " +
        Math.max(0, proficiency - uses) + " / " + proficiency + " por descanso longo.");
      addButton("Manifestar Asas Desdobradas · aplicar voo neste turno", () => {
        updateActiveCharacter((active) => {
          const current = Number(active.monkDragonWingsSpent || 0);
          if (current >= proficiency) throw new Error("Você já usou todas as ativações das asas até o próximo descanso longo.");
          if (!active.monkTurnState?.stepOfWindUsed) throw new Error("Use Passo do Vento antes de manifestar as asas.");
          return {
            ...active,
            monkDragonWingsSpent: current + 1,
            monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "dragon-wings"),
              { id: "dragon-wings", name: "Asas Desdobradas", description: "Voo com deslocamento igual à caminhada até o fim do turno.", duration: "turn" }]
          };
        }, "Asas Desdobradas: voo ativado até o fim do turno.");
      }, uses >= proficiency || !turn.stepOfWindUsed);
      return;
    }
    if (feature.id === "ascendant-dragon-audit-04" && subclassId === "ascendant-dragon") {
      const mode = document.createElement("select");
      for (const [value,label] of [["fear","Presença Aterradora"],["resistance","Resistência elemental"]]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        mode.append(option);
      }
      const damageType = document.createElement("select");
      for (const type of ["ácido","frio","fogo","elétrico","veneno"]) {
        const option = document.createElement("option");
        option.value = type;
        option.textContent = type;
        damageType.append(option);
      }
      card.append(mode,damageType);
      const fearTarget = addInput("Alvo inicial da Presença Aterradora (nome:modificador de Sabedoria)", "text", "");
      const explosiveTargets = level >= 17
        ? addInput("Explosão Furiosa · alvos visíveis na aura (nome:modificador de Destreza, separados por vírgula)", "text", "")
        : null;
      const activeAspect = (character.monkActiveEffects || []).find((effect) =>
        effect.id === "dragon-aspect" && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
      );
      const used = hasUse("dragon-aspect");
      addButton("Aspecto do Dragão · ação bônus · 1 minuto", () => {
        const parseTargets = (raw, abilityLabel) => {
          const entries = String(raw || "").split(",").map((value) => value.trim()).filter(Boolean);
          return entries.map((entry) => {
            const separator = entry.lastIndexOf(":");
            if (separator <= 0) throw new Error("Informe cada alvo como Nome:+modificador de " + abilityLabel + ".");
            const name = entry.slice(0, separator).trim();
            const modifier = Number(entry.slice(separator + 1).trim());
            if (!name || !Number.isInteger(modifier) || modifier < -20 || modifier > 30) {
              throw new Error("Alvo ou modificador de " + abilityLabel + " inválido: " + entry + ".");
            }
            return { name, modifier };
          });
        };
        let fearResult = "";
        let furyResult = "";
        try {
          if (mode.value === "fear" && fearTarget.value.trim()) {
            const parsed = parseTargets(fearTarget.value, "Sabedoria");
            if (parsed.length > 1) throw new Error("A Presença Aterradora inicial escolhe uma criatura.");
            const target = parsed[0];
            const save = rollD20Test({ modifier: target.modifier, dc: getKiSaveDC(character), mode: "normal" });
            fearResult = target.name + ": resistência de Sabedoria " + save.total + " contra CD " +
              getKiSaveDC(character) + " — " + (save.success ? "resistiu ao medo" :
                "fica Amedrontado por até 1 minuto, repetindo a resistência no fim de cada turno") + ".";
          }
          if (level >= 17 && explosiveTargets?.value.trim()) {
            const targets = parseTargets(explosiveTargets.value, "Destreza");
            furyResult = targets.map((target) => {
              const save = rollD20Test({ modifier: target.modifier, dc: getKiSaveDC(character), mode: "normal" });
              const damage = save.success ? 0 : rollDice({ count: 3, sides: 10 }).total;
              return target.name + ": resistência de Destreza " + save.total + " contra CD " +
                getKiSaveDC(character) + " — " + (save.success ? "sucesso, sem dano" :
                  "falha, sofre " + damage + " de dano " + damageType.value) + ".";
            }).join(" ");
          }
        } catch (error) {
          game.restResult.textContent = error.message || "Confira os alvos e modificadores.";
          game.restResult.className = "result-line error";
          return;
        }
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const featureUsed = (active.monkFeatureUses || []).includes("dragon-aspect");
          const cost = featureUsed ? 3 : 0;
          const spent = cost ? spendKi(active,cost) : active;
          const description = mode.value === "fear"
            ? "Aura com raio de 3 m. Ao ativar e como ação bônus em turnos seguintes, escolha uma criatura para resistência de Sabedoria ou ficar Amedrontada por até 1 minuto."
            : "Aura com raio de 3 m: você e aliados na aura têm resistência a " + damageType.value + ".";
          return {
            ...spent,
            monkFeatureUses: featureUsed ? (active.monkFeatureUses || []) : [...(active.monkFeatureUses || []),"dragon-aspect"],
            monkTurnState: { ...(active.monkTurnState || {}), bonusActionUsed: true },
            monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "dragon-aspect"),
              { id: "dragon-aspect", name: "Aspecto do Dragão",
                mode: mode.value, damageType: damageType.value,
                description,
                duration: "minute" }],
            monkLastFeatureResult: [
              "Aspecto do Dragão ativado por 1 minuto (aura de 3 m).",
              fearResult,
              level >= 17 ? "Explosão Furiosa: " + (furyResult || "nenhum alvo informado; não houve rolagem de dano.") : ""
            ].filter(Boolean).join(" ")
          };
        }, "Aspecto do Dragão ativado por 1 minuto." + (used ? " 3 Ki gastos." : " Uso gratuito do descanso longo."));
      }, Boolean(turn.bonusActionUsed) || (used && kiRemaining < 3));
      if (character.monkLastFeatureResult) addNote(character.monkLastFeatureResult);
      if (activeAspect?.mode === "fear") {
        const nextTarget = addInput("Presença Aterradora · alvo adicional (nome:modificador de Sabedoria)", "text", "");
        addButton("Presença Aterradora · ação bônus", () => {
          const parsed = String(nextTarget.value || "").trim();
          const separator = parsed.lastIndexOf(":");
          const name = separator > 0 ? parsed.slice(0,separator).trim() : "";
          const modifier = separator > 0 ? Number(parsed.slice(separator + 1).trim()) : NaN;
          if (!name || !Number.isInteger(modifier) || modifier < -20 || modifier > 30) {
            game.restResult.textContent = "Informe o alvo como Nome:+modificador de Sabedoria.";
            game.restResult.className = "result-line error";
            return;
          }
          updateActiveCharacter((active) => {
            if (!(active.monkActiveEffects || []).some((effect) => effect.id === "dragon-aspect" && effect.mode === "fear")) {
              throw new Error("Aspecto do Dragão com Presença Aterradora não está ativo.");
            }
            if (active.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
            const save = rollD20Test({ modifier, dc: getKiSaveDC(active), mode: "normal" });
            return {
              ...active,
              monkTurnState: { ...(active.monkTurnState || {}), bonusActionUsed: true },
              monkLastFeatureResult: name + ": resistência de Sabedoria " + save.total + " contra CD " +
                getKiSaveDC(active) + " — " + (save.success ? "resistiu ao medo" :
                  "fica Amedrontado por até 1 minuto, repetindo a resistência no fim de cada turno") + "."
            };
          }, "Presença Aterradora aplicada; sua ação bônus foi gasta.");
        }, Boolean(turn.bonusActionUsed));
      }
      return;
    }

    if (feature.id === "ascendant-dragon-audit-05" && subclassId === "ascendant-dragon") {
      addNote("Aspecto Ascendente: visão às cegas 3 m. Enquanto Aspecto do Dragão estiver ativo, inimigos que iniciarem o turno na aura sofrem dano igual ao bônus de proficiência do tipo escolhido.");
      return;
    }

    if (feature.id === "open-hand-level-11" && subclassId === "open-hand") {
      const sanctuary = (character.monkActiveEffects || []).some((effect) => effect.id === "open-hand-tranquility");
      addNote("Tranquilidade: após cada descanso longo, você recebe Santuário até o próximo descanso longo ou até o efeito terminar normalmente.");
      if (sanctuary) {
        addButton("Encerrar Tranquilidade / Santuário", () => updateActiveCharacter((active) => ({
          ...active,
          monkActiveEffects: (active.monkActiveEffects || []).filter((effect) => effect.id !== "open-hand-tranquility")
        }), "Tranquilidade encerrada."));
      }
      return;
    }

    if (character.monkLastFeatureResult &&
        ["four-elements","drunken-master","kensei","sun-soul","mercy","astral-self","long-death","ascendant-dragon"].includes(subclassId)) {
      addNote(character.monkLastFeatureResult);
    }
  }

  function renderGameFeatureLibrary(character) {
    game.featureList.replaceChildren();
    const characterClass = getSelectedCharacterClass(character);
    const subclass = getSelectedCharacterSubclass(character);
    const level = Number(character.level || 1);
    const selectedInvocationIds = characterClass?.id === "warlock" ? [...new Set([
      ...(character.invocationIds || []),
      ...getKnownWarlockInvocationIds(character.advancementChoices || {})
    ])] : [];
    const selectedInvocations = catalogs.features.filter((entry) =>
      entry.featureType === "warlock-invocation" &&
      selectedInvocationIds.includes(entry.id) &&
      Number(entry.minWarlockLevel || entry.level || 2) <= level
    );
    const features = [
      ...getUnlockedFeatures(characterClass, level, catalogs.features),
      ...getUnlockedSubclassFeatures(subclass, level, catalogs.features),
      ...selectedInvocations
    ].sort((a, b) => (a.level || 1) - (b.level || 1) || a.name.localeCompare(b.name, "pt-BR"));
    if (!features.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Nenhuma habilidade de classe ou subclasse cadastrada para este nível.";
      game.featureList.append(empty);
      return;
    }
    const appendWildMagicControls = (card, feature) => {
      const sorcererWild = feature.id === "wild-magic-level-1";
      const barbarianWild = feature.id === "wild-magic-barbarian-supp-01";
      const unstableBacklash = feature.id === "wild-magic-barbarian-supp-04";
      const barbarianTableFeature = unstableBacklash
        ? catalogs.features.find(entry => entry.id === "wild-magic-barbarian-supp-01")
        : null;
      const table = feature.wildMagicTable || barbarianTableFeature?.wildMagicTable;
      if (!Array.isArray(table) || !table.length) return;
      const controls = document.createElement("div");
      controls.className = "wild-magic-controls";
      const resultPanel = document.createElement("div");
      resultPanel.className = "wild-magic-result";
      const sides = sorcererWild ? 100 : 8;
      const controlled = level >= 14;
      const appendButton = (label, handler, parent = controls) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-secondary wild-magic-button";
        button.textContent = label;
        button.addEventListener("click",handler);
        parent.append(button);
      };
      const showEffect = (effect, roll, target) => {
        const title = document.createElement("strong");
        title.textContent = "Resultado " + roll + (target ? " · " + target : "") + ": " + (effect.name || "");
        const description = document.createElement("p");
        description.textContent = effect.description || "";
        resultPanel.replaceChildren(title,description);
      };
      const handleTableRoll = () => {
        try {
          const rolled = rollWildMagicTable(table,{
            sides,controlled,
            duplicateAllowsAny:(barbarianWild || unstableBacklash) && controlled
          });
          resultPanel.replaceChildren();
          if (rolled.results.length === 1) {
            showEffect(rolled.selected,rolled.rolls[0],"Surto");
            return;
          }
          const heading = document.createElement("strong");
          heading.textContent = "Dois resultados rolados · escolha qual efeito acontece";
          resultPanel.append(heading);
          rolled.results.forEach((entry,index)=>{
            const option = document.createElement("div");
            option.className="wild-magic-roll-option";
            const textLine=document.createElement("p");
            textLine.textContent="Dado "+entry.roll+" · "+entry.effect.name+": "+entry.effect.description;
            const choose=document.createElement("button");
            choose.type="button";
            choose.className="button button-secondary";
            choose.textContent="Escolher resultado "+(index+1);
            choose.addEventListener("click",()=>showEffect(entry.effect,entry.roll,"Escolhido"));
            option.append(textLine,choose);
            resultPanel.append(option);
          });
          if(rolled.mayChooseAny){
            const note=document.createElement("p");
            note.className="field-hint";
            note.textContent="Os dois dados foram iguais; Surto Controlado permite escolher qualquer efeito da tabela.";
            const select=document.createElement("select");
            select.setAttribute("aria-label","Escolher qualquer efeito da tabela");
            for(const entry of table){
              const option=document.createElement("option");
              option.value=entry.min;
              option.textContent=entry.min+" · "+entry.name;
              select.append(option);
            }
            const chooseAny=document.createElement("button");
            chooseAny.type="button";
            chooseAny.className="button button-secondary";
            chooseAny.textContent="Escolher outro efeito da tabela";
            chooseAny.addEventListener("click",()=>{
              const effect=table.find(entry=>Number(entry.min)===Number(select.value));
              if(effect)showEffect(effect,effect.name,"Escolha livre");
            });
            resultPanel.append(note,select,chooseAny);
          }
        } catch(error) {
          resultPanel.textContent=error.message;
          resultPanel.classList.add("error");
        }
      };
      if(sorcererWild){
        appendButton("Rolar gatilho de Surto (d20)",()=>{
          const result=rollWildMagicD20();
          resultPanel.classList.remove("error");
          resultPanel.replaceChildren();
          const line=document.createElement("p");
          line.textContent="d20: "+result.roll+" · "+(result.triggersSurge
            ? "Resultado 1: role na tabela de Surto de Magia Selvagem."
            : "Sem surto nesta rolagem. O Mestre decide quando pedir o teste.");
          resultPanel.append(line);
          if(result.triggersSurge){
            appendButton("Rolar agora a tabela d100",handleTableRoll,resultPanel);
          }
        });
        appendButton(controlled?"Rolar tabela d100 (Caos Controlado: 2 dados)":"Rolar tabela de Surto (d100)",handleTableRoll);
      }
      if(barbarianWild){
        appendButton(controlled?"Entrou em Fúria · rolar 2d8 (Surto Controlado)":"Entrou em Fúria · rolar Surto (d8)",handleTableRoll);
      }
      if(unstableBacklash){
        appendButton(controlled?"Reação Instável · rolar 2d8":"Reação Instável · rolar novo d8",handleTableRoll);
      }
      const tableDetails=document.createElement("details");
      tableDetails.className="wild-magic-table-details";
      const summary=document.createElement("summary");
      summary.textContent=sorcererWild?"Consultar tabela completa de Surto (d100)":"Consultar tabela completa de Surto (d8)";
      const tableList=document.createElement("div");
      tableList.className="wild-magic-table-list";
      for(const entry of table){
        const row=document.createElement("article");
        row.className="wild-magic-table-entry";
        const name=document.createElement("strong");
        name.textContent=entry.name;
        const description=document.createElement("p");
        description.textContent=entry.description || "";
        row.append(name,description);
        tableList.append(row);
      }
      tableDetails.append(summary,tableList);
      card.append(controls,resultPanel,tableDetails);
    };    for (const feature of features) {
      const card = document.createElement("article");
      card.className = "resource-rule-card feature-library-card";
      const title = document.createElement("strong");
      title.textContent = "Nível " + (feature.level || 1) + " · " + feature.name;
      const activation = document.createElement("span");
      activation.className = "feature-activation-label " + (feature.activationType || "passive");
      activation.textContent = feature.activationType === "active" ? "ATIVA" :
        feature.activationType === "choice" ? "ESCOLHA" : "PASSIVA";
      const description = document.createElement("p");
      description.textContent = feature.description || "Característica cadastrada sem descrição detalhada.";
      card.append(title, activation, description);
      if (feature.id === "warlock-invocation-cloak-of-flies") {
        const currentDamage = Math.max(0, getAbilityModifier(Number(character.abilityScores?.charisma ?? 10)));
        const note = document.createElement("p");
        note.className = "resource-rule-note";
        note.textContent = "Dano atual do Manto de Moscas: " + currentDamage +
          " de veneno por criatura que começar o turno na aura (raio de 1,5 m). Carisma 10 ou menor: 0 de dano.";
        card.append(note);
      }
      if (feature.id === "warlock-invocation-maddening-hex") {
        const currentDamage = Math.max(1, getAbilityModifier(Number(character.abilityScores?.charisma ?? 10)));
        const note = document.createElement("p");
        note.className = "resource-rule-note";
        note.textContent = "Dano atual da Maldição Enlouquecedora: " + currentDamage +
          " de dano psíquico ao alvo amaldiçoado e a cada criatura escolhida a até 1,5 m dele.";
        card.append(note);
      }
      if (feature.id === "warlock-invocation-rebuke-of-the-talisman") {
        const currentDamage = Number(character.proficiencyBonus || getProficiencyBonus(level));
        const note = document.createElement("p");
        note.className = "resource-rule-note";
        note.textContent = "Dano atual da Repreensão do Talismã: " + currentDamage +
          " de dano psíquico com sua reação; depois empurra o atacante até 3 m.";
        card.append(note);
      }
      if (feature.id === "warlock-invocation-lifedrinker") {
        const currentDamage = getLifedrinkerDamageBonus(character, { pactWeapon: true });
        const note = document.createElement("p");
        note.className = "resource-rule-note";
        note.textContent = "Bônus atual do Bebedor de Vida: +" + currentDamage +
          " de dano necrótico em cada acerto com a arma do pacto.";
        card.append(note);
      }
      if (feature.id === "warlock-invocation-armor-of-shadows") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-secondary";
        button.textContent = "Ativar Armadura de Sombras";
        button.addEventListener("click", () => {
          const active = findCharacter(selectedCharacterId);
          const wearingArmor = (active?.inventory || []).some((entry) => {
            if (!entry.equipped) return false;
            const item = getEquipmentItem(entry.itemId) || entry.snapshot || entry;
            return item?.category === "armor";
          });
          if (wearingArmor) {
            game.restResult.textContent = "Armadura de Sombras não funciona enquanto você usa armadura. Um escudo é permitido.";
            game.restResult.className = "result-line error";
            return;
          }
          const now = new Date();
          updateActiveCharacter((current) => ({
            ...current,
            activeSpellEffects: [
              ...(current.activeSpellEffects || []).filter((effect) => effect.spellId !== "mage-armor"),
              { spellId: "mage-armor", spellName: "Armadura Arcana (Armadura de Sombras)",
                startedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString() }
            ]
          }), "Armadura de Sombras ativada: CA base 13 + modificador de Destreza por 8 horas, sem gastar espaço de magia.");
        });
        card.append(button);
      }
      if (feature.id === "hexblade-level-1") {
        const weapons = (character.inventory || []).map((entry) => ({
          entry,
          item: getEquipmentItem(entry.itemId) || entry.snapshot || entry
        })).filter(({ item }) => item?.category === "weapon" &&
          item.handedness !== "two-handed" &&
          !(item.properties || []).some((property) => /duas m[aã]os|two-handed/i.test(String(property))));
        const weaponField = document.createElement("div");
        weaponField.className = "field";
        const weaponLabel = document.createElement("label");
        weaponLabel.textContent = "Arma escolhida para Guerreiro Hex (após descanso longo)";
        const weaponSelect = document.createElement("select");
        const emptyWeapon = document.createElement("option");
        emptyWeapon.value = "";
        emptyWeapon.textContent = "Escolha uma arma de uma mão ou versátil";
        weaponSelect.append(emptyWeapon);
        for (const { entry, item } of weapons) {
          const option = document.createElement("option");
          option.value = entry.instanceId;
          option.textContent = entry.name || item.name;
          weaponSelect.append(option);
        }
        weaponSelect.value = character.hexWarriorWeaponInstanceId || "";
        const saveWeapon = document.createElement("button");
        saveWeapon.type = "button";
        saveWeapon.className = "button button-secondary";
        saveWeapon.textContent = "Confirmar arma de Guerreiro Hex";
        saveWeapon.disabled = !weapons.length;
        saveWeapon.addEventListener("click", () => {
          const chosen = weapons.find(({ entry }) => entry.instanceId === weaponSelect.value);
          if (!chosen) {
            game.restResult.textContent = "Escolha uma arma válida do inventário.";
            game.restResult.className = "result-line error";
            return;
          }
          updateActiveCharacter((active) => ({
            ...active,
            hexWarriorWeaponInstanceId: chosen.entry.instanceId
          }), "Guerreiro Hex: " + (chosen.entry.name || chosen.item.name) +
            " escolhida. Use Carisma nas jogadas de ataque e dano com essa arma.");
        });
        weaponField.append(weaponLabel, weaponSelect, saveWeapon);
        const weaponNote = document.createElement("p");
        weaponNote.className = "resource-rule-note";
        weaponNote.textContent = "A arma escolhida não pode ter a propriedade Duas Mãos. Com o Pacto da Lâmina, Guerreiro Hex também permite usar Carisma com sua arma de pacto, inclusive armas de duas mãos.";
        card.append(weaponField, weaponNote);
      }
      if (feature.actionType) {
        const action = document.createElement("small");
        action.className = "resource-rule-note";
        action.textContent = "Ativação: " + feature.actionType;
        card.append(action);
      }
      if (feature.usage || feature.recovery) {
        const usage = document.createElement("small");
        usage.className = "resource-rule-note";
        usage.textContent = [feature.usage, feature.recovery ? "Recuperação: " + feature.recovery : ""].filter(Boolean).join(" · ");
        card.append(usage);
      }
      for (const choice of feature.choices || []) {
        const selectedId = character.subclassFeatureChoices?.[feature.id + ":" + choice.id];
        const selected = (choice.options || []).find((option) => option.id === selectedId);
        if (!selected) continue;
        const selectedLine = document.createElement("p");
        selectedLine.className = "resource-rule-note";
        selectedLine.textContent = (choice.label || choice.name || "Escolha") + ": " + selected.name +
          (selected.description ? " — " + selected.description : "");
        card.append(selectedLine);
      }
      if (feature.wildMagicRules) {
        const wildRule = document.createElement("small");
        wildRule.className = "resource-rule-note";
        wildRule.textContent = "Magias geradas pelo surto: não recebem Metamagia e não exigem concentração; duração normal da magia.";
        card.append(wildRule);
      }
      if (feature.source) {
        const source = document.createElement("small");
        source.className = "resource-rule-note";
        source.textContent = feature.source;
        card.append(source);
      }
      if (feature.id === "wild-magic-level-6") {
        const controls = document.createElement("div");
        controls.className = "wild-magic-controls";
        const targetLabel = document.createElement("label");
        targetLabel.textContent = "Criatura visível afetada";
        const targetInput = document.createElement("input");
        targetInput.type = "text";
        targetInput.maxLength = 80;
        targetInput.placeholder = "Nome da criatura";
        const directionLabel = document.createElement("label");
        directionLabel.textContent = "Aplicar o d4 como";
        const direction = document.createElement("select");
        direction.innerHTML = '<option value="bonus">Bônus (+1d4)</option><option value="penalty">Penalidade (−1d4)</option>';
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-secondary";
        button.textContent = "Usar Curvar a Sorte · gastar 2 PF";
        button.addEventListener("click", () => {
          const targetName = targetInput.value.trim();
          if (!targetName) {
            game.restResult.textContent = "Informe a criatura visível cujo resultado será alterado.";
            game.restResult.className = "result-line error";
            targetInput.focus();
            return;
          }
          let outcome = "";
          updateActiveCharacter(active => {
            const definitions = getCharacterResourceDefinitions(active);
            const definition = definitions.find(entry => entry.resource.id === "sorcery-points");
            if (!definition) throw new Error("Pontos de Feitiçaria não encontrados.");
            const state = getResourceStateForCharacter(active, definitions);
            const spent = spendResource({ ...active, resourceState: state }, definition.key, 2, definitions);
            const die = rollDice({ count: 1, sides: 4, modifier: 0 });
            const signed = direction.value === "penalty" ? -die.total : die.total;
            outcome = "Curvar a Sorte: use sua reação e aplique " + (signed > 0 ? "+" : "−") +
              Math.abs(signed) + " à jogada de " + targetName +
              " (ataque, teste de atributo ou resistência). O d4 foi " + die.total +
              ". O ajuste ocorre depois do d20 e antes dos efeitos.";
            return spent;
          }, "Curvar a Sorte usado: 2 Pontos de Feitiçaria gastos.");
          if (outcome) {
            game.restResult.textContent = outcome;
            game.restResult.className = "result-line";
          }
        });
        const hint = document.createElement("p");
        hint.className = "resource-rule-note";
        hint.textContent = "Reação quando outra criatura visível fizer um ataque, teste de atributo ou resistência; escolha somar ou subtrair o d4. O ajuste é feito após a rolagem do d20 e antes dos efeitos.";
        controls.append(targetLabel,targetInput,directionLabel,direction,button,hint);
        card.append(controls);
      }
      appendWildMagicControls(card,feature);
      appendMonkFeatureControls(card,feature,character);
      appendMonkSubclassFeatureControls(card,feature,character);
      game.featureList.append(card);
    }
    const classChoices = getAvailableClassChoices(characterClass, level)
      .filter((choice) => choice.type === "feature-choice");
    for (const choice of classChoices) {
      const selectedId = character.advancementChoices?.[choice.unlockedAtLevel]?.featureChoices?.[choice.id];
      const selected = (choice.options || []).find((option) => option.id === selectedId);
      if (!selected) continue;
      const card = document.createElement("article");
      card.className = "resource-rule-card feature-library-card";
      const title = document.createElement("strong");
      title.textContent = "Nível " + choice.unlockedAtLevel + " · " + choice.name + ": " + selected.name;
      const description = document.createElement("p");
      description.textContent = selected.description || "Opção de classe registrada na ficha.";
      card.append(title, description);
      game.featureList.append(card);
    }
    const selectedFeats = Object.entries(character.advancementChoices || {})
      .filter(([unlockedLevel, choice]) => Number(unlockedLevel) <= level && choice?.type === "feat" && choice.featId)
      .map(([unlockedLevel, choice]) => ({
        unlockedLevel: Number(unlockedLevel),
        choice,
        feat: catalogs.feats.find((entry) => entry.id === choice.featId)
      }))
      .filter((entry) => entry.feat);
    for (const entry of selectedFeats) {
      const card = document.createElement("article");
      card.className = "resource-rule-card feature-library-card";
      const title = document.createElement("strong");
      title.textContent = "Talento · " + entry.feat.name;
      const activation = document.createElement("span");
      activation.className = "feature-activation-label " + (entry.feat.activationType || "passive");
      activation.textContent = entry.feat.activationType === "active" ? "ATIVO" :
        entry.feat.activationType === "choice" ? "ESCOLHA" : "PASSIVO";
      const summary = document.createElement("p");
      summary.textContent = entry.feat.effectSummary || entry.feat.description;
      const description = document.createElement("p");
      description.textContent = entry.feat.description;
      card.append(title, activation, summary, description);
      if (entry.choice.featAbilityId && entry.feat.abilityScoreIncrease) {
        const ability = ABILITIES.find((item) => item.id === entry.choice.featAbilityId);
        if (ability) {
          const abilityLine = document.createElement("small");
          abilityLine.className = "resource-rule-note";
          abilityLine.textContent = "Aumento aplicado: +" + Number(entry.feat.abilityScoreIncrease.amount || 1) + " em " + ability.label + ".";
          card.append(abilityLine);
        }
      }
      if (entry.feat.actionType) {
        const action = document.createElement("small");
        action.className = "resource-rule-note";
        action.textContent = "Ativação: " + entry.feat.actionType;
        card.append(action);
      }
      if (entry.feat.source) {
        const source = document.createElement("small");
        source.className = "resource-rule-note";
        source.textContent = entry.feat.source;
        card.append(source);
      }
      game.featureList.append(card);
    }
    renderGameAttackEffects(character);
    if (characterClass?.id === "sorcerer") {
      const selectedIds = character.metamagicIds || getKnownMetamagicIds(character.advancementChoices || {});
      const availableOptions = getMetamagicMilestones(characterClass, level).flatMap(milestone => milestone.options || []);
      for (const id of selectedIds) {
        const optionData = availableOptions.find(option => option.id === id);
        if (!optionData) continue;
        const card = document.createElement("article");
        card.className = "resource-rule-card feature-library-card metamagic-game-card";
        const title = document.createElement("strong");
        title.textContent = "Metamagia · " + optionData.name;
        const description = document.createElement("p");
        description.textContent = optionData.description;
        const cost = document.createElement("small");
        cost.className = "resource-rule-note";
        cost.textContent = "Custo: " + (typeof optionData.cost === "number" ? optionData.cost + " Ponto(s) de Feitiçaria" : optionData.cost);
        card.append(title,description,cost);
        const usageNote=document.createElement("p");
        usageNote.className="resource-rule-note";
        usageNote.textContent="Ative durante a conjuração da magia. Este botão registra o gasto de Pontos de Feitiçaria; aplique o efeito descrito à magia e confira os requisitos/alvos. Normalmente só uma Metamagia afeta cada magia; Potencializada e Buscadora podem ser combinadas com outra opção.";
        card.append(usageNote);
        const button = document.createElement("button");
        button.type="button";
        button.className="button button-secondary";
        const isTwinned = optionData.id === "twinned-spell";
        let costInput = null;
        if(isTwinned){
          costInput=document.createElement("input");
          costInput.type="number";costInput.min="1";costInput.max="9";costInput.value="1";
          costInput.setAttribute("aria-label","Custo em Pontos de Feitiçaria, conforme o círculo da magia");
          card.append(costInput);
          const twinHint=document.createElement("small");
          twinHint.className="resource-rule-note";
          twinHint.textContent="Informe o círculo do espaço usado; truques custam 1 PF. A magia deve ter alcance diferente de Pessoal e não pode ser capaz de atingir mais de uma criatura nesse círculo.";
          card.append(twinHint);
        }
        const updateButton=()=>{
          const amount=isTwinned?Number(costInput.value):Number(optionData.cost);
          button.textContent=Number.isInteger(amount)&&amount>0?"Usar Metamagia · gastar "+amount+" PF":"Informe o custo";
          button.disabled=!Number.isInteger(amount)||amount<1||amount>Number(character.level||1);
        };
        if(costInput)costInput.addEventListener("input",updateButton);
        updateButton();
        button.addEventListener("click",()=>{
          const amount=isTwinned?Number(costInput.value):Number(optionData.cost);
          if(!Number.isInteger(amount)||amount<1) return;
          updateActiveCharacter(prepared=>{
            const definitions=getCharacterResourceDefinitions(prepared);
            const resource=definitions.find(item=>item.resource.id==="sorcery-points");
            if(!resource)throw new Error("Pontos de Feitiçaria não encontrados.");
            return spendResource(prepared,resource.key,amount,definitions);
          },"Metamagia "+optionData.name+" ativada; "+amount+" ponto(s) de feitiçaria gasto(s). Aplique o efeito à magia que está conjurando.");
        });
        card.append(button);
        game.featureList.append(card);
      }
    }
  }

  function renderGameRacialFeatures(character) {
    game.racialFeatureList.replaceChildren();
    const race = catalogs.races.find(entry => entry.id === character.raceId);
    const subrace = catalogs.subraces.find(entry => entry.id === character.subraceId);
    const ids = new Set(getRacialFeatureIds(race, subrace));
    const features = catalogs.features.filter(feature => ids.has(feature.id));
    if (!features.length) {
      const note = document.createElement("p");
      note.className = "field-hint";
      note.textContent = "Ainda não há características raciais detalhadas para esta raça/sub-raça no catálogo.";
      game.racialFeatureList.append(note);
      return;
    }
    for (const feature of features) {
      const card = document.createElement("article");
      card.className = "resource-rule-card";
      const title = document.createElement("strong");
      title.textContent = feature.name;
      const description = document.createElement("p");
      description.textContent = feature.description || "Característica racial cadastrada.";
      card.append(title, description);
      for (const choice of feature.choices || []) {
        const selectedId = character.raceFeatureChoices?.[choice.id];
        const selected = (choice.options || []).find(option => option.id === selectedId);
        const line = document.createElement("p");
        line.className = "resource-rule-note";
        line.textContent = selected
          ? (choice.label || "Escolha") + ": " + selected.name + (selected.description ? " — " + selected.description : "")
          : (choice.label || "Escolha") + ": não selecionada";
        card.append(line);
      }
      const racialResources = [...(feature.resources || []), ...(feature.resource ? [feature.resource] : [])];
      for (const resource of racialResources) {
        const status = document.createElement("p");
        status.className = "resource-rule-note";
        status.textContent = [
          resource.name || "Recurso racial",
          getResourceMaximum(resource, Number(character.level), character),
          getResourceRecovery(resource, Number(character.level)),
          resource.activation || "",
          resource.saveDC ? "CD: " + resource.saveDC : "",
          resource.duration || ""
        ].filter(Boolean).join(" · ");
        card.append(status);
        if (resource.notes) {
          const note = document.createElement("p");
          note.className = "resource-rule-note";
          note.textContent = resource.notes;
          card.append(note);
        }
      }
      if (feature.id === "aasimar-necrotic-shroud") {
        const active = (character.activeRacialEffects || []).find((effect) =>
          effect.featureId === "aasimar-necrotic-shroud" &&
          (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
        );
        const controls = document.createElement("div");
        controls.className = "resource-spend-controls";
        const state = document.createElement("p");
        state.className = "resource-rule-note";
        if (active) {
          state.textContent = "Manto Necrótico ativo até " +
            new Date(active.expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) +
            " · bônus disponível: " + (active.usedThisTurn ? "já usado neste turno" : "+" + Number(character.level || 1) + " de dano necrótico uma vez neste turno.");
          controls.append(state);
          if (active.usedThisTurn) {
            const reset = document.createElement("button");
            reset.type = "button";
            reset.className = "button button-secondary";
            reset.textContent = "Novo turno · liberar bônus necrótico";
            reset.addEventListener("click", () => updateActiveCharacter((current) => ({
              ...current,
              activeRacialEffects: (current.activeRacialEffects || []).map((effect) =>
                effect.featureId === "aasimar-necrotic-shroud"
                  ? { ...effect, usedThisTurn: false }
                  : effect
              )
            }), "Novo turno registrado: o bônus do Manto Necrótico está disponível novamente."));
            controls.append(reset);
          }
          const end = document.createElement("button");
          end.type = "button";
          end.className = "delete-button";
          end.textContent = "Encerrar Manto Necrótico";
          end.addEventListener("click", () => updateActiveCharacter((current) => ({
            ...current,
            activeRacialEffects: (current.activeRacialEffects || []).filter((effect) =>
              effect.featureId !== "aasimar-necrotic-shroud"
            )
          }), "Manto Necrótico encerrado."));
          controls.append(end);
        } else {
          const activate = document.createElement("button");
          activate.type = "button";
          activate.className = "button button-secondary";
          activate.textContent = "Ativar Manto Necrótico · 1 uso";
          const definitions = getCharacterResourceDefinitions(character);
          const definition = definitions.find((entry) => entry.resource.id === "aasimar-necrotic-shroud");
          const currentState = getResourceStateForCharacter(character, definitions);
          activate.disabled = Number(character.level || 1) < 3 ||
            !definition || Number(currentState[definition.key]?.remaining || 0) < 1;
          activate.addEventListener("click", () => {
            try {
              updateActiveCharacter((current) => {
                const freshDefinitions = getCharacterResourceDefinitions(current);
                const freshDefinition = freshDefinitions.find((entry) => entry.resource.id === "aasimar-necrotic-shroud");
                if (!freshDefinition) throw new Error("Recurso Manto Necrótico não encontrado.");
                const freshState = getResourceStateForCharacter(current, freshDefinitions);
                if (Number(freshState[freshDefinition.key]?.remaining || 0) < 1) {
                  throw new Error("Manto Necrótico já foi usado. Recupere-o em descanso longo.");
                }
                const spent = spendResource({ ...current, resourceState: freshState },
                  freshDefinition.key, 1, freshDefinitions);
                const started = new Date();
                return {
                  ...spent,
                  activeRacialEffects: [
                    ...(spent.activeRacialEffects || []).filter((effect) =>
                      effect.featureId !== "aasimar-necrotic-shroud"
                    ),
                    {
                      featureId: "aasimar-necrotic-shroud",
                      featureName: "Manto Necrótico",
                      usedThisTurn: false,
                      startedAt: started.toISOString(),
                      expiresAt: new Date(started.getTime() + 60 * 1000).toISOString()
                    }
                  ]
                };
              }, "Manto Necrótico ativado por 1 minuto. Uma vez por turno, um ataque ou magia que cause dano pode receber +" +
                Number(character.level || 1) + " de dano necrótico contra um único alvo atingido.");
            } catch (error) {
              game.restResult.textContent = error.message || "Não foi possível ativar o Manto Necrótico.";
              game.restResult.className = "result-line error";
            }
          });
          controls.append(activate);
          if (Number(character.level || 1) < 3) {
            const requirement = document.createElement("p");
            requirement.className = "resource-rule-note";
            requirement.textContent = "Desbloqueia no 3º nível.";
            controls.append(requirement);
          }
        }
        card.append(controls);
      }
      game.racialFeatureList.append(card);
    }
  }

  function renderConcentration(character) {
    const active = character.concentration;
    game.concentrationStatus.textContent = active
      ? "Concentrando em " + active.spellName + " · duração: " + active.duration
      : "Nenhuma magia exige concentração no momento.";
    game.endConcentration.disabled = !active;
    game.deathSave.disabled = Number(character.currentHp) !== 0 || Boolean(character.deathSaves?.dead || character.deathSaves?.stable);
    if (character.deathSaves?.dead) {
      game.deathSaveStatus.textContent = "O personagem morreu.";
    } else if (character.deathSaves?.stable) {
      game.deathSaveStatus.textContent = "Estável: três sucessos nos salvamentos contra morte.";
    } else if (Number(character.currentHp) === 0) {
      game.deathSaveStatus.textContent = "Salvamentos contra morte: " +
        Number(character.deathSaves?.successes || 0) + " sucessos · " +
        Number(character.deathSaves?.failures || 0) + " falhas.";
    } else {
      game.deathSaveStatus.textContent = "";
    }
  }

  function getEquippedWeaponProfile(character,entry,handMode="one") {
    const item=getEquipmentItem(entry.itemId)||entry;
    const properties=(item.properties||[]).map(value=>String(value).normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase());
    const finesse=properties.includes("acuidade");
    const ranged=item.attackType==="ranged";
    const strengthModifier=getAbilityModifier(Number(character.abilityScores?.strength??10));
    const dexterityModifier=getAbilityModifier(Number(character.abilityScores?.dexterity??10));
    const usesCharisma = isHexbladeWeaponUsingCharisma(character, entry);
    const restrictions = character?.classId === "monk" ? getMonkEquipmentRestrictions(character) : { wearingArmor: false, wieldingShield: false };
    const equippedWeapons = (character?.inventory || []).filter((owned) => owned.equipped &&
      (getEquipmentItem(owned.itemId) || owned.snapshot || owned).category === "weapon");
    const isSimpleMeleeMonkWeapon = item.attackType === "melee" &&
      item.weaponGroup === "simple" &&
      !properties.includes("duas maos") && !properties.includes("pesada");
    const kenseiWeaponIds = new Set(character?.monkKenseiWeaponIds || []);
    const isKenseiWeapon = kenseiWeaponIds.has(item.id);
    const isMonkWeapon = isKenseiWeapon || (item.attackType === "melee" &&
      (item.id === "shortsword" || isSimpleMeleeMonkWeapon));
    const onlyMonkWeapons = equippedWeapons.every((owned) => {
      const ownedItem = getEquipmentItem(owned.itemId) || owned.snapshot || owned;
      const ownedProperties = (ownedItem.properties || []).map((value) =>
        String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      );
      return kenseiWeaponIds.has(ownedItem.id) || (
        ownedItem.attackType === "melee" &&
        (ownedItem.id === "shortsword" || (ownedItem.weaponGroup === "simple" &&
          !ownedProperties.includes("duas maos") && !ownedProperties.includes("pesada")))
      );
    });

    const infusion=entry.infusion?.effects||{};
    const infusionAttack=Number(infusion.attackBonusAt10&&Number(character.level)>=10?infusion.attackBonusAt10:infusion.attackBonus||0);
    const infusionDamage=Number(infusion.damageBonusAt10&&Number(character.level)>=10?infusion.damageBonusAt10:infusion.damageBonus||0);
    const improvedPact=Boolean(entry.pactWeapon && hasWarlockInvocation(character, "improved-pact-weapon"));
    const itemAttackBonus=Number(item.attackBonus||0);
    const itemDamageBonus=Number(item.damageBonus||0);
    const hasExistingMagicBonus=itemAttackBonus>0||itemDamageBonus>0||infusionAttack>0||infusionDamage>0;
    const pactBonus=improvedPact&&!hasExistingMagicBonus?1:0;
    const sharpenEffect = (character?.monkActiveEffects || []).find((effect) =>
      effect.id === "sharpen-the-blade" && effect.weaponInstanceId === entry.instanceId &&
      (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
    );
    const sharpenBonus = sharpenEffect && !hasExistingMagicBonus ? Number(sharpenEffect.bonus || 0) : 0;
    const damage=item.handedness==="versatile"&&handMode==="two"&&item.versatileDamage?item.versatileDamage:(item.damage||"1");
    const martialArtsApplied = character?.classId === "monk" &&
      !restrictions.wearingArmor && !restrictions.wieldingShield && isMonkWeapon && onlyMonkWeapons;
    const martialArtsDie = martialArtsApplied ? getMartialArtsDie(Number(character.level || 1)) : "";
    const damageDie = /^(\d*)d(\d+)/i.exec(damage);
    const dieSides = damageDie ? Number(damageDie[2]) : 0;
    const martialArtsSides = martialArtsDie ? Number(martialArtsDie.slice(2)) : 0;
    const adjustedDamage = martialArtsApplied && dieSides < martialArtsSides
      ? damage.replace(/^(\d*)d\d+/i, martialArtsDie)
      : damage;
    const ability=usesCharisma?"charisma":martialArtsApplied?"dexterity":ranged?"dexterity":finesse?(dexterityModifier>strengthModifier?"dexterity":"strength"):"strength";
    const conditionalExtraDamage=entry.attuned
      ? String(entry.conditionalExtraDamageFormula||item.conditionalExtraDamageFormula||"").trim()
      : "";
    const modifierFormula=adjustedDamage+(conditionalExtraDamage? " + "+conditionalExtraDamage:"")+" + MOD";
    return {
      name:entry.name||item.name,
      itemInstanceId:entry.instanceId,
      ability,
      proficient:entry.pactWeapon||isKenseiWeapon||isWeaponProficient(getEquipmentClassProfile(getSelectedCharacterClass(character),getSelectedCharacterSubclass(character)),item),
      damageFormula:modifierFormula,
      damageType:item.damageType||"perfurante",
      flatAttackBonus:itemAttackBonus+infusionAttack+pactBonus+sharpenBonus,
      flatDamageBonus:itemDamageBonus+infusionDamage+pactBonus+sharpenBonus,
      handedness:handMode,
      pactWeapon:Boolean(entry.pactWeapon),
      range:item.range||"",
      attackType:item.attackType||"melee",
      martialArtsApplied
    };
  }

  function isHexbladeWeaponUsingCharisma(character, inventoryEntry) {
    if (character?.subclassId !== "hexblade" || !inventoryEntry) return false;
    const pactBoon = character.advancementChoices?.[3]?.featureChoices?.["warlock-pact-boon"] || "";
    return inventoryEntry.instanceId === character.hexWarriorWeaponInstanceId ||
      (pactBoon === "pact-of-blade" && Boolean(inventoryEntry.pactWeapon));
  }

  function renderAttackProfile(character) {
    const equippedWeapons=(character.inventory||[]).filter(entry=>entry.equipped&&(getEquipmentItem(entry.itemId)||entry).category==="weapon");
    const storedProfile=character.attackProfile||{};
    game.attackWeaponSelect.replaceChildren();
    const manual=document.createElement("option");
    manual.value="";
    manual.textContent="Ataque manual / desarmado";
    game.attackWeaponSelect.append(manual);
    for(const entry of equippedWeapons){
      const option=document.createElement("option");
      option.value=entry.instanceId;
      option.textContent=entry.name+(entry.pactWeapon?" · Arma do Pacto":"")+(entry.infusion?.name?" · "+entry.infusion.name:"");
      game.attackWeaponSelect.append(option);
    }
    let selectedEntry=equippedWeapons.find(entry=>entry.instanceId===storedProfile.itemInstanceId);
    if(!selectedEntry && character.hexWarriorWeaponInstanceId) {
      selectedEntry=equippedWeapons.find(entry=>entry.instanceId===character.hexWarriorWeaponInstanceId)||null;
    }
    if(!selectedEntry) selectedEntry=equippedWeapons.find(entry=>entry.pactWeapon)||equippedWeapons[0]||null;
    const astralArmsReady = character.classId === "monk" && character.subclassId === "astral-self" &&
      (character.monkActiveEffects || []).some((effect) =>
        ["astral-arms", "astral-awakened"].includes(effect.id) &&
        (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
      );
    if (astralArmsReady) selectedEntry = null;
    game.attackWeaponSelect.value=selectedEntry?.instanceId||"";
    let profile=selectedEntry
      ? getEquippedWeaponProfile(character,selectedEntry,storedProfile.handedness||"one")
      : (character.classId === "monk" ? getMonkUnarmedAttackProfile(character) :
        (storedProfile.itemInstanceId ? {
          name:"Ataque desarmado",ability:"strength",proficient:true,damageFormula:"1 + MOD",damageType:"contundente"
        } : (character.attackProfile||{
          name:"Ataque desarmado",ability:"strength",proficient:true,damageFormula:"1 + MOD",damageType:"contundente"
        })));
    const knownInvocationIds = character.classId === "warlock" ? [...new Set([
      ...(character.invocationIds || []),
      ...getKnownWarlockInvocationIds(character.advancementChoices || {})
    ])] : [];
    if(selectedEntry && selectedEntry.pactWeapon && profile.flatAttackBonus===0 && profile.flatDamageBonus===0 &&
      knownInvocationIds.includes("warlock-invocation-improved-pact-weapon")) {
      profile=getEquippedWeaponProfile(character,selectedEntry,storedProfile.handedness||"one");
    }
    if (selectedEntry && isHexbladeWeaponUsingCharisma(character, selectedEntry)) {
      profile.ability = "charisma";
    }
    const item=selectedEntry?getEquipmentItem(selectedEntry.itemId)||selectedEntry:null;
    const versatile=item?.handedness==="versatile"||Boolean(item?.versatileDamage);
    game.attackHandField.hidden=!versatile;
    if(versatile)game.attackHandMode.value=storedProfile.handedness==="two"?"two":"one";
    game.attackName.value=profile.name||"Ataque";
    game.attackAbility.value=profile.ability||"strength";
    game.attackDamage.value=profile.damageFormula||"1 + MOD";
    game.attackDamageType.value=profile.damageType||"contundente";
    game.attackProficient.checked=profile.proficient!==false;
    const astralAwakenedAttack = character.classId === "monk" && character.subclassId === "astral-self" &&
      profile.astralArmsActive && (character.monkActiveEffects || []).some((effect) => effect.id === "astral-awakened");
    const normalAttackCount = astralAwakenedAttack ? 3 :
      Math.max(getClassAttackCount(character.classId, Number(character.level || 1)), getWarlockPactWeaponAttackCount(character, profile));
    const replacementAttacks = character.classId === "monk" && character.monkTurnState?.attackActionUsed
      ? Number(character.monkAttackReplacementsRemaining || 0)
      : 0;
    const attackCount = replacementAttacks > 0 ? replacementAttacks : normalAttackCount;
    game.attackRoll.textContent = replacementAttacks > 0
      ? "Rolar " + attackCount + " ataque(s) restante(s)"
      : attackCount > 1 ? "Rolar " + attackCount + " ataques" : "Rolar ataque";
    const last=character.lastAttack||null;
    lastWeaponAttack=last;
    const damageAlreadyRolled = last?.damageTotal !== undefined && last?.damageTotal !== null;
    game.damageRoll.disabled = !last || last.hit === false || last.monkHealingOnly || damageAlreadyRolled;
    game.damageRoll.textContent = last?.monkHealingOnly ? "Sem ataque para rolar dano" :
      damageAlreadyRolled ? "Dano já rolado" :
      last?.attacks?.length > 1
        ? "Rolar danos dos " + last.attacks.length + " ataques"
        : last?.hit === null ? "Rolar dano (se acertou)" : "Rolar dano";
    if(last){game.attackResult.textContent=last.summary||"Último ataque: "+last.total;game.attackResult.className="result-line";}
  }

  function getAttackProfile() {
    const character=findCharacter(selectedCharacterId);
    const selectedEntry=character?.inventory?.find(entry=>entry.instanceId===game.attackWeaponSelect.value&&entry.equipped);
    if(selectedEntry) {
      const base = getEquippedWeaponProfile(character,selectedEntry,game.attackHandMode.value||"one");
      return {
        ...base,
        name:game.attackName.value.trim()||selectedEntry.name,
        ability:isHexbladeWeaponUsingCharisma(character, selectedEntry) ? "charisma" :
          (character?.classId === "monk" && base.martialArtsApplied ? "dexterity" : game.attackAbility.value),
        proficient:game.attackProficient.checked,
        damageFormula:character?.classId === "monk" && base.martialArtsApplied
          ? base.damageFormula
          : game.attackDamage.value.trim(),
        damageType:game.attackDamageType.value
      };
    }
    const manualProfile = {
      name:game.attackName.value.trim()||"Ataque",
      ability:game.attackAbility.value,
      proficient:game.attackProficient.checked,
      damageFormula:game.attackDamage.value.trim(),
      damageType:game.attackDamageType.value,
      flatAttackBonus:0,
      flatDamageBonus:0,
      itemInstanceId:""
    };
    if (character?.classId === "monk") {
      const martialArts = getMonkUnarmedAttackProfile(character);
      return { ...manualProfile, ...martialArts, name: manualProfile.name || martialArts.name };
    }
    return manualProfile;
  }


  function performWeaponAttack() {
    const character = findCharacter(selectedCharacterId);
    if (!character) return;
    const monkAttackReplacementsRemaining = Number(character.monkAttackReplacementsRemaining || 0);
    const monkAttackContinuation = character.classId === "monk" &&
      Boolean(character.monkTurnState?.attackActionUsed) && monkAttackReplacementsRemaining > 0;
    if (character.classId === "monk" &&
        (character.monkTurnState?.actionUsed || character.monkTurnState?.attackActionUsed) &&
        !monkAttackContinuation) {
      game.attackResult.textContent = "Sua ação Atacar já foi usada neste turno. Avance para o próximo turno antes de rolar novamente.";
      game.attackResult.className = "result-line error";
      return;
    }
    const profile = getAttackProfile();
    const abilityModifier = getAbilityModifier(Number(character.abilityScores?.[profile.ability] ?? 10));
    const proficiency = profile.proficient ? Number(character.proficiencyBonus || getProficiencyBonus(character.level)) : 0;
    const targetACValue = game.attackAC.value.trim();
    const targetAC = targetACValue ? Number(targetACValue) : null;
    if (targetAC !== null && (!Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100)) {
      game.attackResult.textContent = "Informe uma CA válida entre 0 e 100.";
      game.attackResult.className = "result-line error";
      return;
    }
    const attackBonus = abilityModifier + proficiency + Number(profile.flatAttackBonus || 0);
    const characterSubclass = getSelectedCharacterSubclass(character);
    const targetName = game.attackTargetName?.value.trim() || "";
    const curseBonuses = getHexbladeCurseBonuses(character, targetName);
    const classCriticalThreshold = characterSubclass?.id === "champion"
      ? (Number(character.level) >= 15 ? 18 : 19)
      : 20;
    const criticalThreshold = Math.min(classCriticalThreshold, curseBonuses.criticalThreshold);
    const lifedrinkerBonus = getLifedrinkerDamageBonus(character, profile);
    const astralAwakenedAttack = character.classId === "monk" && character.subclassId === "astral-self" &&
      Boolean(profile.astralArmsActive) && (character.monkActiveEffects || []).some((effect) =>
        effect.id === "astral-awakened" && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
      );
    const normalAttackCount = astralAwakenedAttack ? 3 :
      Math.max(getClassAttackCount(character.classId, Number(character.level || 1)), getWarlockPactWeaponAttackCount(character, profile));
    const attackCount = monkAttackContinuation ? monkAttackReplacementsRemaining : normalAttackCount;
    const shadowStepReady = character.classId === "monk" &&
      (profile.attackType === "melee" || !profile.itemInstanceId) &&
      (character.monkActiveEffects || []).some((effect) => effect.id === "shadow-step-advantage");
    const attackRolls = Array.from({ length: attackCount }, (_, index) => {
      const rollMode = shadowStepReady && index === 0 ? "advantage" : getRollMode();
      return { ...rollAttack({ attackBonus, targetAC, mode: rollMode, criticalThreshold }), rollMode };
    });
    const attackDetails = attackRolls.map((result, index) =>
      "Ataque " + (index + 1) + "/" + attackCount + ": d20 [" + result.rolls.join(", ") + "] " +
      (attackBonus >= 0 ? "+" : "−") + " " + Math.abs(attackBonus) + " = " + result.total +
      (targetAC === null ? " · compare com a CA do alvo" : " contra CA " + targetAC + ": " +
        (result.hit ? (result.critical ? "ACERTO CRÍTICO" : "ACERTO") : "ERRO"))
    );
    const hitCount = attackRolls.filter((result) => result.hit === true).length;
    const allMissed = attackRolls.every((result) => result.hit === false);
    const overallHit = hitCount > 0 ? true : allMissed ? false : null;
    const overallCritical = attackRolls.some((result) => result.critical);
    const summary = profile.name + (attackCount > 1 ? " · " + attackCount + " ataques" : "") +
      ": " + attackDetails.join(" ");
    const attackState = {
      name: profile.name,
      ability: profile.ability,
      proficient: profile.proficient,
      attackBonus,
      targetAC,
      natural: attackRolls[0].natural,
      rolls: attackRolls.flatMap((result) => result.rolls),
      total: attackRolls.map((result) => result.total).join(", "),
      hit: overallHit,
      critical: overallCritical,
      attacks: attackRolls.map((result) => ({
        natural: result.natural,
        rolls: result.rolls,
        total: result.total,
        hit: result.hit,
        critical: result.critical,
        rollMode: result.rollMode,
        damageFormula: profile.damageFormula
      })),
      rollMode: attackRolls[0].rollMode || getRollMode(),
      damageFormula: profile.damageFormula,
      damageType: profile.damageType,
      flatDamageBonus: Number(profile.flatDamageBonus || 0),
      itemInstanceId: profile.itemInstanceId || "",
      pactWeapon: Boolean(profile.pactWeapon),
      attackType: profile.attackType || "melee",
      monkTurnNumber: Number(character.monkTurnNumber || 0),
      unarmedStrike: character.classId === "monk" && !profile.itemInstanceId,
      astralArmsAttack: Boolean(profile.astralArmsActive),
      monkMartialArtsEligible: character.classId === "monk" &&
        getMonkUnarmedAttackProfile(character).martialArtsActive &&
        (profile.itemInstanceId ? Boolean(profile.martialArtsApplied) : true),
      targetName,
      hexbladeCurseDamageBonus: curseBonuses.damageBonus,
      lifedrinkerDamageBonus: overallHit === false ? 0 : lifedrinkerBonus,
      eldritchSmiteDamage: 0,
      summary
    };
    lastWeaponAttack = attackState;
    game.attackResult.textContent = summary;
    game.attackResult.className = "result-line";
    game.damageRoll.disabled = overallHit === false;
    game.damageRoll.textContent = attackCount > 1
      ? "Rolar danos dos " + attackCount + " ataques"
      : overallHit === null ? "Rolar dano (se acertou)" : "Rolar dano";
    updateActiveCharacter((active) => ({
      ...active,
      attackProfile: profile,
      lastAttack: attackState,
      ...(active.classId === "monk" ? {
        monkTurnState: { ...(active.monkTurnState || {}), attackActionUsed: true, actionUsed: true },
        monkAttackReplacementsRemaining: 0,
        monkActiveEffects: (active.monkActiveEffects || []).filter((effect) =>
          effect.id !== "shadow-step-advantage" && effect.id !== "shadow-invisibility"
        )
      } : {})
    }), "Jogada de ataque registrada.");
  }

  function rollLastAttackDamage() {
    const character = findCharacter(selectedCharacterId);
    const attack = character?.lastAttack || lastWeaponAttack;
    if (!character || !attack) return;
    if (attack.hit === false) {
      game.attackResult.textContent = "Todos os ataques erraram. Não há dano para rolar.";
      game.attackResult.className = "result-line";
      return;
    }
    if (attack.damageTotal !== undefined && attack.damageTotal !== null) {
      game.attackResult.textContent = "O dano desta sequência já foi rolado. Faça uma nova jogada de ataque para gerar outro resultado.";
      game.attackResult.className = "result-line";
      return;
    }
    try {
      const modifier = getAbilityModifier(Number(character.abilityScores?.[attack.ability] ?? 10));
      const normalizeName = (value) => String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase("pt-BR");
      const hexActive = character.concentration?.spellId === "hex";
      const hexTargetName = character.concentration?.targetName || "";
      const attackTargetName = attack.targetName || "";
      const hexMatchesTarget = hexActive &&
        (!hexTargetName || (attackTargetName && normalizeName(hexTargetName) === normalizeName(attackTargetName)));
      const activeShroud = (character.activeRacialEffects || []).find((effect) =>
        effect.featureId === "aasimar-necrotic-shroud" &&
        !effect.usedThisTurn &&
        (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
      );
      const shroudDamage = activeShroud ? Number(character.level || 1) : 0;
      const smiteAttackSelect = game.attackEffects?.querySelector("#damage-smite-attack");
      const smiteSlotSelect = game.attackEffects?.querySelector("#damage-smite-slot");
      const smiteAttackNumber = smiteAttackSelect?.value ? Number(smiteAttackSelect.value) : null;
      const smiteSlotLevel = smiteSlotSelect?.value ? Number(smiteSlotSelect.value) : null;
      let updated = character;
      if (smiteAttackNumber !== null) {
        if (!attack.pactWeapon || !hasWarlockInvocation(character, "eldritch-smite")) {
          throw new Error("Golpe Místico exige a invocação e um acerto com a Arma do Pacto.");
        }
        if (character.eldritchSmiteUsedThisTurn) {
          throw new Error("Golpe Místico já foi usado neste turno. Libere o próximo turno antes de usá-lo novamente.");
        }
        const attackSequence = (Array.isArray(attack.attacks) && attack.attacks.length ? attack.attacks : [attack]);
        const chosenHit = attackSequence[smiteAttackNumber - 1];
        if (!chosenHit || chosenHit.hit === false) {
          throw new Error("Golpe Místico só pode ser aplicado a um ataque que acertou.");
        }
        if (!Number.isInteger(smiteSlotLevel) || !Object.keys(character.spellSlots?.max || {})
          .map(Number)
          .some((level) => level === smiteSlotLevel &&
            Number(character.spellSlots.max[level] || 0) > Number(character.spellSlots.spent?.[level] || 0))) {
          throw new Error("Escolha um espaço de Magia de Pacto disponível para o Golpe Místico.");
        }
        updated = spendSpellSlot(character, smiteSlotLevel);
      }

      const damage = rollWeaponDamageSequence({
        attack,
        abilityModifier: modifier,
        applyHex: Boolean(hexMatchesTarget),
        shroudDamage,
        smiteAttackNumber,
        smiteSlotLevel
      });
      const kenseiShotActive = character.classId === "monk" && character.subclassId === "kensei" &&
        (character.monkActiveEffects || []).some((effect) => effect.id === "kensei-shot") &&
        (character.monkKenseiWeaponIds || []).includes(
          character.inventory?.find((entry) => entry.instanceId === attack.itemInstanceId)?.itemId
        ) &&
        getEquipmentItem(character.inventory?.find((entry) => entry.instanceId === attack.itemInstanceId)?.itemId)?.attackType === "ranged";
      if (kenseiShotActive) {
        for (const entry of damage.attacks) {
          const shot = rollDice({ count: 1, sides: 4 });
          entry.kenseiShotRoll = shot;
          entry.kenseiShotBonus = shot.total;
          entry.total += shot.total;
          damage.totalDamage += shot.total;
        }
      }
      const deftStrike = attack.monkKenseiDeftStrike;
      if (deftStrike) {
        const targetAttack = damage.attacks.find((entry) => entry.attackNumber === deftStrike.attackIndex + 1);
        if (!targetAttack) throw new Error("O acerto escolhido para Deft Strike não está mais disponível.");
        targetAttack.kenseiDeftStrikeRoll = deftStrike.roll;
        targetAttack.kenseiDeftStrikeBonus = Number(deftStrike.bonus || 0);
        targetAttack.total += targetAttack.kenseiDeftStrikeBonus;
        damage.totalDamage += targetAttack.kenseiDeftStrikeBonus;
      }
      const astralEmpowered = attack.monkAstralEmpoweredArms;
      if (astralEmpowered) {
        const targetAttack = damage.attacks.find((entry) => entry.attackNumber === astralEmpowered.attackIndex + 1);
        if (!targetAttack) throw new Error("O acerto escolhido para Braços Empoderados não está mais disponível.");
        targetAttack.astralEmpoweredRoll = astralEmpowered.roll;
        targetAttack.astralEmpoweredBonus = Number(astralEmpowered.bonus || 0);
        targetAttack.total += targetAttack.astralEmpoweredBonus;
        damage.totalDamage += targetAttack.astralEmpoweredBonus;
      }
      const mercyHarm = attack.monkMercyHarm;
      if (mercyHarm) {
        const targetAttack = damage.attacks.find((entry) => entry.attackNumber === mercyHarm.attackIndex + 1);
        if (!targetAttack) throw new Error("O acerto escolhido para Mão do Dano não está mais disponível.");
        targetAttack.monkMercyHarmRoll = mercyHarm.roll;
        targetAttack.monkMercyHarmBonus = Number(mercyHarm.bonus || 0);
        targetAttack.total += targetAttack.monkMercyHarmBonus;
        damage.totalDamage += targetAttack.monkMercyHarmBonus;
      }
      const fangsFireSnake = attack.monkFangsFireSnake;
      if (fangsFireSnake) {
        const targetAttack = damage.attacks.find((entry) => entry.attackNumber === fangsFireSnake.attackIndex + 1);
        if (!targetAttack) throw new Error("O acerto escolhido para as Presas da Serpente não está mais disponível.");
        targetAttack.monkFangsFireSnakeRoll = fangsFireSnake.roll;
        targetAttack.monkFangsFireSnakeBonus = Number(fangsFireSnake.bonus || 0);
        targetAttack.total += targetAttack.monkFangsFireSnakeBonus;
        damage.totalDamage += targetAttack.monkFangsFireSnakeBonus;
      }
      const activeEcadiaWeaponEffect = (updated.activeEcadiaEffects || []).find((effect) =>
        effect.touchId === "essencia-da-criacao" &&
        !effect.usedThisTurn &&
        (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
      );
      if (!damage.attacks.length) {
        game.attackResult.textContent = "Nenhum ataque acertou; não há dano para rolar.";
        game.attackResult.className = "result-line";
        return;
      }
      if (activeEcadiaWeaponEffect) {
        const essenceTouch = (catalogs.ecadia || []).flatMap((entry) => entry.touches || [])
          .find((touch) => touch.id === activeEcadiaWeaponEffect.touchId);
        const rollSpec = getEcadiaTouchRoll(essenceTouch, character.level);
        if (!rollSpec) throw new Error("A progressão de Essência da Criação não está configurada para este nível.");
        const essenceRoll = rollDamageFormula(rollSpec.formula, {
          modifier: rollSpec.modifier,
          critical: Boolean(damage.attacks[0].critical)
        });
        const firstHit = damage.attacks[0];
        firstHit.ecadiaDamageRoll = essenceRoll;
        firstHit.ecadiaDamage = essenceRoll.total;
        firstHit.ecadiaDamageType = activeEcadiaWeaponEffect.damageType;
        firstHit.ecadiaIgnoresResistance = Boolean(activeEcadiaWeaponEffect.ignoreResistance);
        firstHit.total += essenceRoll.total;
        damage.totalDamage += essenceRoll.total;
        updated = {
          ...updated,
          activeEcadiaEffects: (updated.activeEcadiaEffects || []).map((effect) =>
            effect.touchId === activeEcadiaWeaponEffect.touchId
              ? { ...effect, usedThisTurn: true }
              : effect
          )
        };
      }
      const formatRoll = (rolled) => (rolled?.rolls || [])
        .map((term) => term.count + "d" + term.sides + " [" + term.rolls.join(", ") + "]")
        .join(" + ");
      const damageLines = damage.attacks.map((entry) => {
        const parts = [
          "Ataque " + entry.attackNumber + (entry.critical ? " (crítico)" : "") + ": " +
          String(entry.formula || "").replace(/\bMOD\b/gi, "MOD (" + formatModifier(modifier) + ")") +
          " [" + formatRoll(entry.baseRoll) + "] = " + entry.baseDamage
        ];
        if (entry.equipmentBonus) parts.push("arma/equipamento +" + entry.equipmentBonus);
        if (entry.kenseiShotRoll) parts.push("Disparo Kensei +1d4 [" + entry.kenseiShotRoll.rolls.join(", ") + "] +" + entry.kenseiShotBonus);
        if (entry.kenseiDeftStrikeRoll) parts.push("Deft Strike +" + entry.kenseiDeftStrikeBonus + " [" + entry.kenseiDeftStrikeRoll.rolls.join(", ") + "]");
        if (entry.monkFangsFireSnakeRoll) parts.push("Presas da Serpente +" + entry.monkFangsFireSnakeBonus + " fogo [" + entry.monkFangsFireSnakeRoll.rolls.join(", ") + "]");
        if (entry.astralEmpoweredRoll) parts.push("Braços Empoderados +" + entry.astralEmpoweredBonus + " de força [" + entry.astralEmpoweredRoll.rolls.join(", ") + "]");
        if (entry.monkMercyHarmRoll) parts.push("Mão do Dano +" + entry.monkMercyHarmBonus + " necrótico [" + entry.monkMercyHarmRoll.rolls.join(", ") + "]");

        if (entry.curseBonus) parts.push("Maldição da Lâmina +" + entry.curseBonus);
        if (entry.lifedrinkerBonus) parts.push("Bebedor de Vida +" + entry.lifedrinkerBonus + " necrótico");
        if (entry.hexRoll) parts.push("Bruxaria " + (entry.critical ? "2d6" : "1d6") +
          " [" + formatRoll(entry.hexRoll) + "] necrótico +" + entry.hexDamage);
        if (entry.smiteRoll) parts.push("Golpe Místico " + (1 + smiteSlotLevel) + "d8" +
          (entry.critical ? " (dobrado no crítico)" : "") + " [" + formatRoll(entry.smiteRoll) +
          "] de força +" + entry.smiteDamage);
        if (entry.necroticShroud) parts.push("Manto Necrótico +" + entry.necroticShroud + " necrótico");
        if (entry.ecadiaDamageRoll) {
          parts.push("Essência da Criação [" + formatRoll(entry.ecadiaDamageRoll) + "] +" +
            entry.ecadiaDamage + " de dano " + entry.ecadiaDamageType +
            (entry.ecadiaIgnoresResistance ? " (ignora resistência)" : ""));
        }
        return parts.join(" · ") + " · subtotal: " + entry.total;
      });
      const totalText = "DANO · " + attack.name + ": " + damageLines.join(" | ") +
        " · TOTAL DOS ACERTOS: " + damage.totalDamage + ".";
      const updatedAttack = {
        ...attack,
        damageRolls: damage.attacks,
        damageTotal: damage.totalDamage,
        eldritchSmiteDamage: damage.smiteDamage
      };
      lastWeaponAttack = updatedAttack;
      updated = {
        ...updated,
        lastAttack: updatedAttack,
        monkActiveEffects: kenseiShotActive
          ? (updated.monkActiveEffects || []).filter((effect) => effect.id !== "kensei-shot")
          : (updated.monkActiveEffects || []),
        eldritchSmiteUsedThisTurn: damage.smiteApplied ? true : Boolean(updated.eldritchSmiteUsedThisTurn),
        activeRacialEffects: damage.shroudApplied
          ? (updated.activeRacialEffects || []).map((effect) =>
              effect.featureId === "aasimar-necrotic-shroud"
                ? { ...effect, usedThisTurn: true }
                : effect
            )
          : (updated.activeRacialEffects || [])
      };
      if (persistCharacter(updated)) {
        game.attackResult.textContent = totalText;
        game.attackResult.className = "result-line";
      }
    } catch (error) {
      game.attackResult.textContent = error.message || "Não foi possível rolar o dano.";
      game.attackResult.className = "result-line error";
    }
  }

  function applyDamageToActiveCharacter() {
    const character = findCharacter(selectedCharacterId);
    if (!character) return;
    const amount = Number(game.damageTaken.value);
    if (!Number.isInteger(amount) || amount < 0 || amount > 9999) {
      game.damageResult.textContent = "Informe uma quantidade de dano válida.";
      game.damageResult.className = "result-line error";
      return;
    }
    const damageType = game.damageType.value;
    const beforeHp = Number(character.currentHp || 0);
    const adjustment = game.damageAdjustment.value;
    const effectiveDamage = adjustment === "resistance"
      ? Math.floor(amount / 2)
      : adjustment === "vulnerability"
        ? amount * 2
        : adjustment === "immunity" ? 0 : amount;
    let updated = applyDamageToCharacter(character, effectiveDamage, damageType);
    const adjustmentLabel = adjustment === "resistance" ? " (resistência)" :
      adjustment === "vulnerability" ? " (vulnerabilidade)" :
        adjustment === "immunity" ? " (imunidade)" : "";
    const lines = ["Recebeu " + amount + " de dano " + damageType + adjustmentLabel +
      (effectiveDamage !== amount ? "; dano aplicado: " + effectiveDamage : "") +
      ". PV: " + updated.currentHp + "/" + updated.maxHp + "."];
    const massiveDamage = Number.isInteger(character.maxHp) && character.maxHp > 0 &&
      effectiveDamage >= character.maxHp + beforeHp && effectiveDamage > 0;
    if (character.classId === "monk" && character.subclassId === "long-death" &&
        character.monkAutoMasteryOfDeath && beforeHp > 0 && updated.currentHp === 0 &&
        effectiveDamage > 0 && !massiveDamage && !character.deathSaves?.dead) {
      const ki = getMonkKiStatus(character);
      if (ki.definition && Number(ki.state?.remaining || 0) >= 1) {
        const spent = spendResource({
          ...character,
          resourceState: getResourceStateForCharacter(character, ki.definitions)
        }, ki.definition.key, 1, ki.definitions);
        updated = {
          ...updated,
          resourceState: spent.resourceState,
          currentHp: 1,
          deathSaves: { successes: 0, failures: 0, stable: false, dead: false }
        };
        lines.push("Maestria da Morte automática: gastou 1 Ki e permaneceu com 1 PV.");
      } else {
        lines.push("Maestria da Morte automática não ativou: você não tinha Ki disponível.");
      }
    }
    if (updated.damageAbsorbedByTemporaryHp > 0) {
      lines.push(updated.damageAbsorbedByTemporaryHp + " de dano foram absorvidos pelos PV temporários; restam " + updated.temporaryHp + ".");
    }
    if (character.concentration && effectiveDamage > 0 && updated.currentHp > 0) {
      const dc = Math.max(10, Math.floor(effectiveDamage / 2));
      const result = runAbilityCheck(character, "constitution", "save", { dc });
      if (result) {
        const maintained = result.total >= dc;
        if (!maintained) updated.concentration = null;
        lines.push("Teste de concentração (CD " + dc + "): " + result.total + " — " + (maintained ? "concentração mantida" : "concentração perdida") + ".");
      }
    } else if (character.concentration && effectiveDamage > 0 && updated.currentHp === 0) {
      updated.concentration = null;
      lines.push("A concentração terminou porque o personagem ficou inconsciente.");
    }
    if (updated.currentHp === 0 && beforeHp > 0) {
      updated.deathSaves = { successes: 0, failures: 0, stable: false, dead: false };
    } else if (updated.currentHp === 0 && beforeHp === 0 && effectiveDamage > 0) {
      const previousFailures = Number(character.deathSaves?.failures || 0);
      const failures = previousFailures + (game.damageCritical.checked ? 2 : 1);
      updated.deathSaves = {
        successes: Number(character.deathSaves?.successes || 0),
        failures,
        stable: false,
        dead: failures >= 3
      };
      lines.push("Dano recebido a 0 PV: " + (game.damageCritical.checked ? "duas" : "uma") + " falha(s) adicional(is) no salvamento contra morte.");
    }
    if (massiveDamage && updated.currentHp === 0) {
      updated.deathSaves = { successes: 0, failures: 0, stable: false, dead: true };
      lines.push("Dano massivo: o personagem morreu instantaneamente.");
    }
    if (persistCharacter(updated)) {
      game.damageResult.textContent = lines.join(" ");
      game.damageResult.className = "result-line";
    }
  }

  function applyHealingToActiveCharacter() {
    const character = findCharacter(selectedCharacterId);
    if (!character) return;
    const amount = Number(game.healingAmount.value);
    if (!Number.isInteger(amount) || amount < 0 || amount > 9999) {
      game.healingResult.textContent = "Informe uma quantidade de cura válida.";
      game.healingResult.className = "result-line error";
      return;
    }
    try {
      const updated = applyHealingToCharacter(character, amount);
      const actual = updated.currentHp - Number(character.currentHp || 0);
      if (persistCharacter(updated)) {
        game.healingResult.textContent = "Cura aplicada: " + actual + " PV recuperados. Total: " + updated.currentHp + "/" + updated.maxHp + " PV.";
        game.healingResult.className = "result-line";
      }
    } catch (error) {
      game.healingResult.textContent = error.message || "Não foi possível aplicar a cura.";
      game.healingResult.className = "result-line error";
    }
  }

  function rollDeathSave() {
    const character = findCharacter(selectedCharacterId);
    if (!character || Number(character.currentHp) !== 0 || character.deathSaves?.dead) return;
    const result = rollD20Test({ modifier: 0, mode: "normal" });
    let successes = Number(character.deathSaves?.successes || 0);
    let failures = Number(character.deathSaves?.failures || 0);
    let updated = { ...character };
    const lines = ["Salvamento contra morte: d20 " + result.natural + "."];
    if (result.natural === 20) {
      updated.currentHp = 1;
      updated.deathSaves = { successes: 0, failures: 0, stable: false, dead: false };
      lines.push("20 natural: recupera 1 PV.");
    } else if (result.natural === 1) {
      failures += 2;
    } else if (result.natural >= 10) {
      successes += 1;
    } else {
      failures += 1;
    }
    if (result.natural !== 20) {
      const dead = failures >= 3;
      const stable = successes >= 3 && !dead;
      updated.deathSaves = { successes, failures, stable, dead };
      lines.push(successes + " sucesso(s), " + failures + " falha(s).");
      if (stable) lines.push("O personagem está estável.");
      if (dead) lines.push("Três falhas: o personagem morreu.");
    }
    if (persistCharacter(updated)) {
      game.deathSaveStatus.textContent = lines.join(" ");
      game.deathSaveStatus.className = "result-line";
    }
  }

  function getEquipmentItem(itemId) {
    return catalogs.equipment.find((item) => item.id === itemId) || null;
  }

  function formatItemWeight(value) {
    const weight = Number(value || 0);
    return Number.isInteger(weight) ? weight + " lb" : weight.toFixed(1).replace(".", ",") + " lb";
  }

  function formatGold(value) {
    return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(Number(value || 0)) + " PO";
  }

  function formatRarity(rarity) {
    const labels = {
      mundane: "Não mágico",
      common: "Comum",
      uncommon: "Incomum",
      rare: "Raro",
      "very-rare": "Muito raro",
      legendary: "Lendário",
      artifact: "Artefato",
      "epic-custom": "Épico (personalizado)",
      custom: "Personalizado / caseiro"
    };
    return labels[rarity] || "Não informado";
  }

  function getCurrentEditorClass() {
    return catalogs.classes.find((entry) => entry.id === classSelect.value) || null;
  }

  function getEquipmentClassProfile(characterClass, subclass = null) {
    if (!characterClass) return null;
    const bonus = subclass?.bonusProficiencies || {};
    const armorProficiencies = [...(characterClass.armorProficiencies || []), ...(bonus.armor || [])];
    const weaponProficiencies = [...(characterClass.weaponProficiencies || []), ...(bonus.weapons || [])];
    if (bonus.shields && !armorProficiencies.some((value) => /escudo/i.test(value))) {
      armorProficiencies.push("Escudos");
    }
    return { ...characterClass, armorProficiencies, weaponProficiencies };
  }

  function getBackgroundStartingItems(background) {
    return (background?.startingEquipment || [])
      .map((id) => getEquipmentItem(id))
      .filter(Boolean);
  }

  function getSelectedClassEquipmentEntry() {
    const characterClass = getCurrentEditorClass();
    return catalogs.classEquipment.find((entry) => entry.classId === characterClass?.id) || null;
  }

  function getClassEquipmentOptionItems(option) {
    return [...(option?.items || []), ...(option?.extraItems || [])].map((entry) =>
      typeof entry === "string" ? { itemId: entry, quantity: 1 } : { quantity: 1, ...entry }
    );
  }

  function isClassEquipmentOptionAllowed(option, equipmentClass) {
    const items = getClassEquipmentOptionItems(option);
    if (option.requiresArmorProficiency) {
      const armor = items.map((entry) => getEquipmentItem(entry.itemId)).find((item) => item?.category === "armor");
      if (armor && !isArmorAllowedForClass(equipmentClass, armor)) return false;
    }
    if (option.requiresWeaponProficiency) {
      const weapon = items.map((entry) => getEquipmentItem(entry.itemId)).find((item) => item?.category === "weapon");
      if (weapon && !isWeaponProficient(equipmentClass, weapon)) return false;
    }
    return true;
  }

  function getClassEquipmentChoiceOptions(choice, equipmentClass) {
    return (choice.itemIds || [])
      .map((id) => getEquipmentItem(id))
      .filter((item) => item && (item.category !== "weapon" || isWeaponProficient(equipmentClass, item)));
  }

  function renderClassStartingEquipment() {
    classStartingEquipmentList.replaceChildren();
    const characterClass = getCurrentEditorClass();
    const subclass = getSelectedSubclass();
    const equipmentClass = getEquipmentClassProfile(characterClass, subclass);
    const entry = getSelectedClassEquipmentEntry();
    if (!characterClass || !entry) {
      const note = document.createElement("p");
      note.className = "empty-state";
      note.textContent = "Escolha uma classe para ver as opções de equipamento inicial.";
      classStartingEquipmentList.append(note);
      return;
    }
    if (equipmentStartMode.value === "gold") {
      const note = document.createElement("p");
      note.className = "empty-state";
      note.textContent = "Modo de compra por ouro: os pacotes da classe e do antecedente não serão adicionados. Escolha seus itens no catálogo abaixo.";
      classStartingEquipmentList.append(note);
      return;
    }
    const source = document.createElement("p");
    source.className = "equipment-proficiency-note";
    source.textContent = entry.source + (characterClass.id === "artificer"
      ? " · O Artífice usa a lista de equipamento de Tasha's Cauldron of Everything."
      : " · Escolha uma opção em cada grupo.");
    classStartingEquipmentList.append(source);
    for (const group of entry.groups || []) {
      const selection = classEquipmentSelections[group.id] || { optionId: "", choiceItemIds: [] };
      const section = document.createElement("div");
      section.className = "class-equipment-group";
      const label = document.createElement("label");
      label.textContent = group.label;
      label.htmlFor = "class-equipment-" + group.id;
      const select = document.createElement("select");
      select.id = "class-equipment-" + group.id;
      select.dataset.groupId = group.id;
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Escolha uma alternativa";
      select.append(placeholder);
      const allowedOptions = (group.options || []).filter((option) => isClassEquipmentOptionAllowed(option, equipmentClass));
      for (const option of allowedOptions) {
        const node = document.createElement("option");
        node.value = option.id;
        node.textContent = option.label;
        select.append(node);
      }
      select.value = allowedOptions.some((option) => option.id === selection.optionId) ? selection.optionId : "";
      select.addEventListener("change", () => {
        classEquipmentSelections[group.id] = { optionId: select.value, choiceItemIds: [] };
        syncClassStartingEquipmentDraft();
        renderEquipmentEditor();
      });
      section.append(label, select);
      const selectedOption = allowedOptions.find((option) => option.id === select.value);
      if (selectedOption?.choices?.length) {
        selectedOption.choices.forEach((choice, index) => {
          const choiceLabel = document.createElement("label");
          choiceLabel.textContent = choice.label || "Escolha um item";
          choiceLabel.htmlFor = "class-equipment-" + group.id + "-choice-" + index;
          const choiceSelect = document.createElement("select");
          choiceSelect.id = choiceLabel.htmlFor;
          const empty = document.createElement("option");
          empty.value = "";
          empty.textContent = "Selecione o item";
          choiceSelect.append(empty);
          const available = getClassEquipmentChoiceOptions(choice, equipmentClass);
          for (const item of available) {
            const option = document.createElement("option");
            option.value = item.id;
            option.textContent = item.name + " · " + formatItemWeight(item.weight);
            choiceSelect.append(option);
          }
          const currentId = selection.choiceItemIds?.[index] || "";
          choiceSelect.value = available.some((item) => item.id === currentId) ? currentId : "";
          choiceSelect.disabled = available.length === 0;
          choiceSelect.addEventListener("change", () => {
            const nextSelection = { ...classEquipmentSelections[group.id] };
            const nextChoices = [...(nextSelection.choiceItemIds || [])];
            nextChoices[index] = choiceSelect.value;
            nextSelection.choiceItemIds = nextChoices;
            classEquipmentSelections[group.id] = nextSelection;
            syncClassStartingEquipmentDraft();
            renderEquipmentEditor();
          });
          section.append(choiceLabel, choiceSelect);
          if (!available.length) {
            const warning = document.createElement("small");
            warning.className = "result-line error";
            warning.textContent = "Nenhuma arma dessa lista coincide com as proficiências da classe.";
            section.append(warning);
          }
        });
      }
      const preview = document.createElement("small");
      preview.className = "equipment-choice-preview";
      preview.textContent = selectedOption
        ? "Selecionado: " + selectedOption.label
        : "Ainda não escolhido.";
      section.append(preview);
      classStartingEquipmentList.append(section);
    }
  }

  function isClassEquipmentSelectionComplete(entry) {
    return (entry?.groups || []).every((group) => {
      const selection = classEquipmentSelections[group.id];
      const option = group.options?.find((item) => item.id === selection?.optionId);
      if (!option) return false;
      if (!isClassEquipmentOptionAllowed(option, getEquipmentClassProfile(getCurrentEditorClass(), getSelectedSubclass()))) return false;
      return (option.choices || []).every((choice, index) => {
        const chosenId = selection.choiceItemIds?.[index];
        return getClassEquipmentChoiceOptions(choice, getEquipmentClassProfile(getCurrentEditorClass(), getSelectedSubclass()))
          .some((item) => item.id === chosenId);
      });
    });
  }

  function syncClassStartingEquipmentDraft() {
    if (equipmentStartMode.value !== "standard") return;
    equipmentDraft = equipmentDraft.filter((item) => item.source !== "class-starting");
    const entry = getSelectedClassEquipmentEntry();
    if (!entry) return;
    const equipmentClass = getEquipmentClassProfile(getCurrentEditorClass(), getSelectedSubclass());
    for (const group of entry.groups || []) {
      const selection = classEquipmentSelections[group.id];
      const option = group.options?.find((item) => item.id === selection?.optionId);
      if (!option || !isClassEquipmentOptionAllowed(option, equipmentClass)) continue;
      const selectedChoices = [];
      let choicesComplete = true;
      for (let index = 0; index < (option.choices || []).length; index += 1) {
        const choice = option.choices[index];
        const chosenId = selection.choiceItemIds?.[index];
        const chosenItem = getClassEquipmentChoiceOptions(choice, equipmentClass).find((item) => item.id === chosenId);
        if (!chosenItem) { choicesComplete = false; break; }
        selectedChoices.push({ itemId: chosenItem.id, quantity: Number(choice.quantity || 1) });
      }
      if (!choicesComplete) continue;
      const packageItems = [
        ...getClassEquipmentOptionItems(option),
        ...(selectedChoices || [])
      ];
      for (const entryItem of packageItems) {
        const item = getEquipmentItem(entryItem.itemId);
        if (!item) continue;
        const added = addEquipmentToInventory({ inventory: equipmentDraft }, item, Number(entryItem.quantity || 1));
        equipmentDraft = added.inventory.map((inventoryEntry, itemIndex) =>
          itemIndex === added.inventory.length - 1
            ? { ...inventoryEntry, source: "class-starting", classEquipmentGroup: group.id }
            : inventoryEntry
        );
        if (entryItem.equipped && ["armor", "shield"].includes(item.category)) {
          const id = equipmentDraft[equipmentDraft.length - 1].instanceId;
          equipmentDraft = equipInventoryItem({ inventory: equipmentDraft }, id, catalogs.equipment).inventory;
          equipmentDraft = equipmentDraft.map((inventoryEntry) =>
            inventoryEntry.instanceId === id ? { ...inventoryEntry, source: "class-starting", classEquipmentGroup: group.id } : inventoryEntry
          );
        }
      }
    }
  }

  function syncBackgroundEquipmentDraft() {
    if (equipmentStartMode.value !== "standard") return;
    const background = getSelectedBackground();
    equipmentDraft = equipmentDraft.filter((entry) => entry.source !== "background");
    if (background) {
      for (const item of getBackgroundStartingItems(background)) {
        const appended = addEquipmentToInventory({ inventory: equipmentDraft }, item, 1);
        equipmentDraft = appended.inventory.map((entry, index) =>
          index === appended.inventory.length - 1
            ? { ...entry, source: "background", backgroundId: background.id }
            : entry
        );
      }
    }
  }

  function addEquipmentToDraft(item, quantity = 1, containerId = null, source = "player", priceOverride = null) {
    const itemPrice = priceOverride === null ? Number(item.priceGp || 0) : Number(priceOverride);
    let purchaseCost = 0;
    if (equipmentStartMode.value === "gold" && source === "player") {
      if (itemPrice <= 0) {
        throw new Error("Este item não tem preço de compra cadastrado. Informe um preço em PO no campo de compra antes de adicioná-lo ao inventário.");
      }
      purchaseCost = itemPrice * quantity;
      const balance = Math.max(0, Number(startingGoldInput.value || 0) + backgroundGoldBonus);
      if (purchaseCost > balance) throw new Error("O personagem não tem ouro suficiente para comprar este item.");
    }
    const pricedItem = priceOverride === null ? item : { ...item, priceGp: itemPrice };
    const added = addEquipmentToInventory({ inventory: equipmentDraft }, pricedItem, quantity, containerId);
    equipmentDraft = added.inventory.map((entry, index) =>
      index === added.inventory.length - 1 ? { ...entry, source } : entry
    );
    if (purchaseCost > 0) {
      const budgetBalance = Math.max(0, Number(startingGoldInput.value || 0));
      const spentFromBudget = Math.min(budgetBalance, purchaseCost);
      const spentFromBackground = Math.max(0, purchaseCost - spentFromBudget);
      startingGoldInput.value = String(Math.round((budgetBalance - spentFromBudget) * 100) / 100);
      backgroundGoldBonus = Math.max(0, Math.round((backgroundGoldBonus - spentFromBackground) * 100) / 100);
    }
    renderEquipmentEditor();
  }

  function getEquipmentProficiencyStatus(item, equipmentClass) {
    if (!item || !equipmentClass) return { applies:false, proficient:null, allowed:true, label:"Escolha uma classe" };
    if (["armor", "shield"].includes(item.category)) {
      const proficient = isArmorProficient(equipmentClass, item);
      const allowed = isArmorAllowedForClass(equipmentClass, item);
      if (!proficient) return { applies:true, proficient:false, allowed:false, label:"Sem proficiência" };
      if (!allowed && equipmentClass.id === "druid" && item.material === "metal") {
        return { applies:true, proficient:true, allowed:false, label:"Druida · material metálico" };
      }
      return { applies:true, proficient:true, allowed:true, label:"Proficiente" };
    }
    if (item.category === "weapon") {
      const proficient = isWeaponProficient(equipmentClass, item);
      return { applies:true, proficient, allowed:proficient, label:proficient ? "Proficiente" : "Sem proficiência" };
    }
    return { applies:false, proficient:null, allowed:true, label:"Sem requisito de proficiência de classe" };
  }

  function getEquipmentEmoji(item) {
    if (item?.emoji) return item.emoji;
    if (item?.category === "weapon") return ({sword:"⚔️",bow:"🏹",crossbow:"🎯",axe:"🪓",bludgeon:"🔨",polearm:"🗡️",spear:"🔱",dagger:"🗡️",staff:"🪄",thrown:"🎯",other:"⚔️"})[item.weaponFamily] || "⚔️";
    return ({armor:"🦺",shield:"🛡️",consumable:"🧪",ammunition:"🏹",pack:"🎒",container:"👜",adventuring:"🧭",tool:"🧰",instrument:"🎵",gaming:"🎲",clothing:"🧥","magic-item":"✨"})[item?.category] || "📦";
  }

  function getWeaponHandling(item) {
    if (!item || item.category !== "weapon") return "";
    if (item.handedness === "two-handed") return "Exige duas mãos para atacar.";
    if (item.handedness === "versatile" || item.versatileDamage) return "Pode ser usada com uma mão (" + item.damage + ") ou duas mãos (" + (item.versatileDamage || "dano versátil não cadastrado") + ").";
    return "Pode ser usada com uma mão.";
  }

  function renderEquipmentItemPreview(container, item, equipmentClass) {
    container.replaceChildren();
    if (!item) {
      container.textContent = "Selecione um item para ver descrição, preço, peso, CA e proficiência.";
      return;
    }
    const title = document.createElement("strong");
    title.textContent = getEquipmentEmoji(item) + " " + item.name;
    const tags = document.createElement("div");
    tags.className = "equipment-preview-tags";
    const addTag = (label, warning = false) => {
      const tag = document.createElement("span");
      tag.className = "equipment-preview-tag" + (warning ? " warning" : "");
      tag.textContent = label;
      tags.append(tag);
    };
    addTag(Number(item.priceGp || 0) > 0 ? formatGold(item.priceGp) : "Preço a combinar");
    addTag(formatItemWeight(item.weight || 0));
    addTag(formatRarity(item.rarity));
    const status = getEquipmentProficiencyStatus(item, equipmentClass);
    if (status.applies) addTag(status.label, !status.allowed);
    if (item.category === "armor") {
      addTag("CA " + (item.dexterityCap === 0 ? item.acBase : item.acBase + " + DES" + (Number.isFinite(item.dexterityCap) ? " (máx. +" + item.dexterityCap + ")" : "")));
      if (item.strengthRequirement) addTag("Força mínima " + item.strengthRequirement, true);
      if (item.stealthDisadvantage) addTag("Desvantagem em Furtividade", true);
    }
    if (item.category === "shield") addTag("+" + Number(item.acBonus || 2) + " CA");
    if (item.category === "weapon" && item.damage) {
      addTag("Dano: " + item.damage + " " + (item.damageType || ""));
      if (item.handedness === "two-handed") addTag("Exige duas mãos");
      else if (item.handedness === "versatile" && item.versatileDamage) addTag("Uma mão: " + item.damage + " · Duas mãos: " + item.versatileDamage);
      else addTag("Uma mão");
      for (const property of (item.properties || [])) addTag(getEquipmentPropertyLabel(property));
      if (item.range) addTag("Alcance: " + item.range);
    }
    const handling = document.createElement("p");
    handling.className = "field-hint";
    handling.textContent = getWeaponHandling(item);
    const description = document.createElement("p");
    description.className = "field-hint";
    description.textContent = item.description || "Sem descrição adicional cadastrada.";
    container.append(title, tags);
    if (handling.textContent) container.append(handling);
    container.append(description);
    if (item.priceNote) {
      const priceNote = document.createElement("p");
      priceNote.className = "field-hint";
      priceNote.textContent = item.priceNote;
      container.append(priceNote);
    }
    if (status.applies && !status.allowed) {
      const warning = document.createElement("p");
      warning.className = "result-line error";
      warning.textContent = status.label === "Sem proficiência"
        ? "Você pode comprar e carregar o item, mas não é proficiente. A ficha mostra as penalidades de uso; sem proficiência em armadura ou escudo, também não pode conjurar magias."
        : "A regra tradicional do Druida impede o uso de armaduras e escudos metálicos.";
      container.append(warning);
    }
  }

  function renderEquipmentOptions() {
    const characterClass = getCurrentEditorClass();
    const equipmentClass = getEquipmentClassProfile(characterClass, getSelectedSubclass());
    const allowed = getPermittedArmor(equipmentClass, catalogs.equipment);
    const armorOptions = allowed.filter((item) => item.category === "armor");
    const shieldOptions = allowed.filter((item) => item.category === "shield");
    const currentArmor = equipmentDraft.find((entry) => entry.equipped && entry.category === "armor")?.itemId || "";
    const currentShield = equipmentDraft.find((entry) => entry.equipped && entry.category === "shield")?.itemId || "";
    const setOptions = (select, items, placeholder, selectedValue) => {
      select.replaceChildren();
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = placeholder;
      select.append(empty);
      for (const item of items) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name + " · " + formatGold(item.priceGp) + " · CA " +
          (item.dexterityCap === 0 ? item.acBase : item.acBase + " + DES" + (Number.isFinite(item.dexterityCap) ? " (máx. +" + item.dexterityCap + ")" : ""));
        select.append(option);
      }
      select.value = items.some((item) => item.id === selectedValue) ? selectedValue : "";
    };
    setOptions(startingArmorSelect, armorOptions, "Sem armadura", currentArmor);
    setOptions(startingShieldSelect, shieldOptions, "Sem escudo", currentShield);
    addStartingArmorButton.disabled = armorOptions.length === 0;
    addStartingShieldButton.disabled = shieldOptions.length === 0;
  }

  function renderEquipmentCatalogPicker() {
    const category = equipmentCategoryFilter.value;
    const rarity = equipmentRarityFilter.value;
    const search = equipmentSearch.value.trim().toLocaleLowerCase("pt-BR");
    const current = equipmentItemSelect.value;
    const equipmentClass = getEquipmentClassProfile(getCurrentEditorClass(), getSelectedSubclass());
    const visible = catalogs.equipment
      .filter((item) => {
        const status = getEquipmentProficiencyStatus(item, equipmentClass);
        return (category === "all" || item.category === category) &&
          (rarity === "all" || item.rarity === rarity) &&
          (!search || item.name.toLocaleLowerCase("pt-BR").includes(search)) &&
          (!equipmentOnlyProficient.checked || !status.applies || status.allowed);
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    equipmentItemSelect.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = visible.length ? visible.length + " item(ns) disponível(is)" : "Nenhum item corresponde aos filtros";
    equipmentItemSelect.append(placeholder);
    for (const item of visible) {
      const option = document.createElement("option");
      option.value = item.id;
      const status = getEquipmentProficiencyStatus(item, equipmentClass);
      option.textContent = item.name + " · " + formatGold(item.priceGp) + " · " + formatItemWeight(item.weight) + " · " + formatRarity(item.rarity) +
        (status.applies ? (status.allowed ? " · ✓ proficiente" : " · ⚠ " + status.label) : "");
      equipmentItemSelect.append(option);
    }
    if (visible.some((item) => item.id === current)) equipmentItemSelect.value = current;
    renderEquipmentItemPreview(equipmentItemPreview, catalogs.equipment.find((item) => item.id === equipmentItemSelect.value), equipmentClass);
  }

  function renderEquipmentContainers() {
    const selected = equipmentContainerSelect.value;
    equipmentContainerSelect.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = "Carregar consigo";
    equipmentContainerSelect.append(none);
    for (const entry of equipmentDraft) {
      if (!entry.containerCapacityLb) continue;
      const option = document.createElement("option");
      option.value = entry.instanceId;
      option.textContent = entry.name + " (" + entry.containerCapacityLb + " lb)";
      equipmentContainerSelect.append(option);
    }
    if ([...equipmentContainerSelect.options].some((option) => option.value === selected)) {
      equipmentContainerSelect.value = selected;
    }
  }

  function renderEquipmentDraftList() {
    equipmentDraftList.replaceChildren();
    for (const entry of equipmentDraft) {
      const item = getEquipmentItem(entry.itemId) || entry;
      const row = document.createElement("article");
      row.className = "equipment-inventory-row";
      const details = document.createElement("div");
      details.className = "equipment-inventory-details";
      const title = document.createElement("strong");
      title.textContent = entry.name + (entry.quantity > 1 ? " × " + entry.quantity : "");
      const meta = document.createElement("small");
      const parent = entry.containerId ? equipmentDraft.find((value) => value.instanceId === entry.containerId) : null;
      const equipmentClass = getEquipmentClassProfile(getCurrentEditorClass(), getSelectedSubclass());
      const proficiency = getEquipmentProficiencyStatus(item, equipmentClass);
      meta.textContent = [
        formatRarity(entry.rarity),
        formatItemWeight(entry.weight * entry.quantity),
        proficiency.applies ? (proficiency.allowed ? "✓ Proficiente" : "⚠ " + proficiency.label) : "",
        entry.equipped ? "Equipado" : "",
        entry.attuned ? "Sintonizado" : "",
        parent ? "Dentro de " + parent.name : ""
      ].filter(Boolean).join(" · ");
      details.append(title, meta);
      if (entry.containerCapacityLb) {
        const usage = getBagOfHoldingUsage(entry, equipmentDraft, catalogs.equipment);
        const load = document.createElement("small");
        load.className = "equipment-container-load";
        load.textContent = "Conteúdo: " + formatItemWeight(usage.weight) + " / " + usage.maxWeight + " lb · volume conhecido: " +
          usage.volume.toFixed(1).replace(/\.0$/, "") + " / " + usage.maxVolume + " pés³" +
          (usage.volume === 0 ? " (volumes não cadastrados não são somados)" : "") +
          (entry.itemId === "bag-of-holding" ? " · a bolsa pesa 15 lb; o conteúdo não aumenta a carga do personagem" : "");
        details.append(load);
      }
      row.append(details);
      const actions = document.createElement("div");
      actions.className = "equipment-row-actions";
      const canEquip = ["armor", "shield", "weapon"].includes(item.category) ||
        (item.category === "magic-item" && Boolean(item.equipmentSlot));
      if (canEquip) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "delete-button";
        toggle.textContent = entry.equipped ? "Guardar" : (item.category === "weapon" || item.equipmentSlot ? "Equipar / empunhar" : "Equipar");
        toggle.addEventListener("click", () => {
          if (entry.equipped) {
            equipmentDraft = equipmentDraft.map((value) => value.instanceId === entry.instanceId ? { ...value, equipped: false } : value);
          } else {
            equipmentDraft = equipInventoryItem({ inventory: equipmentDraft }, entry.instanceId, catalogs.equipment).inventory;
          }
          renderEquipmentEditor();
        });
        actions.append(toggle);
      }
      if ((entry.consumableEffect === "healing" || item.consumableEffect === "healing") && (entry.healingDice || item.healingDice)) {
        const useButton = document.createElement("button");
        useButton.type = "button";
        useButton.className = "delete-button";
        useButton.textContent = "Usar poção";
        useButton.disabled = Number(character.currentHp || 0) >= Number(character.maxHp || 0);
        useButton.title = useButton.disabled ? "Os pontos de vida já estão completos." : "Consumir uma unidade e aplicar a cura automaticamente.";
        useButton.addEventListener("click", () => useHealingPotion(entry));
        actions.append(useButton);
      } else if (item.consumable === true) {
        const useButton = document.createElement("button");
        useButton.type = "button";
        useButton.className = "delete-button";
        useButton.textContent = "Consumir";
        useButton.title = "Consome uma unidade e mostra o efeito cadastrado para aplicação na mesa.";
        useButton.addEventListener("click", () => useGeneralConsumable(entry));
        actions.append(useButton);
      }
      const storedPrice = Number(entry.priceGp || 0);
      const unitPrice = storedPrice > 0 ? storedPrice : Number(item.priceGp || 0);
      const saleRate = Math.max(0, Math.min(100, Number(game.saleRate.value || 50))) / 100;
      if (unitPrice > 0) {
        const sellButton = document.createElement("button");
        sellButton.type = "button";
        sellButton.className = "delete-button";
        sellButton.textContent = "Vender 1 · " + formatGold(Math.round(unitPrice * saleRate * 100) / 100);
        sellButton.addEventListener("click", () => {
          try {
            const budget=Number(startingGoldInput.value||0)+backgroundGoldBonus;
            const sale=sellInventoryItem({inventory:equipmentDraft,currency:{gp:budget}},entry.instanceId,1,catalogs.equipment,
              Math.max(0,Math.min(100,Number(game.saleRate.value||50)))/100);
            equipmentDraft=sale.character.inventory;
            startingGoldInput.value=String(Math.round((Number(startingGoldInput.value||0)+sale.proceeds)*100)/100);
            renderEquipmentEditor();
            game.shopResult.textContent="Vendido na edição: "+entry.name+" por "+formatGold(sale.proceeds)+
              ". Saldo atualizado: "+formatGold(Number(startingGoldInput.value||0)+backgroundGoldBonus)+".";
            game.shopResult.className="result-line";
          } catch(error) {
            game.shopResult.textContent=error.message||"Não foi possível vender este item.";
            game.shopResult.className="result-line error";
          }
        });
        actions.append(sellButton);
      }
      if (item.attunement || entry.attunementRequired) {
        const attune = document.createElement("button");
        attune.type = "button";
        attune.className = "delete-button";
        const attunedCount = equipmentDraft.filter(value => value.attuned).length;
        const attunementLimit = getAttunementLimit({classId:classSelect.value,level:Number(levelInput.value)});
        attune.textContent = entry.attuned ? "Desintonizar" : "Sintonizar (" + attunedCount + "/" + attunementLimit + ")";
        attune.addEventListener("click", () => {
          try {
            const updated = toggleItemAttunement({classId:classSelect.value,level:Number(levelInput.value),inventory:equipmentDraft},
              entry.instanceId,!entry.attuned);
            equipmentDraft=updated.inventory;
            renderEquipmentEditor();
          } catch(error) {
            feedback.textContent=error.message || "Não foi possível sintonizar este item.";
            feedback.className="feedback error";
          }
        });
        actions.append(attune);
      }
      const isBladePact = classSelect.value === "warlock" &&
        advancementChoices[3]?.featureChoices?.["warlock-pact-boon"] === "pact-of-blade";
      if (item.category === "weapon" && isBladePact) {
        const pactButton=document.createElement("button");
        pactButton.type="button";
        pactButton.className="delete-button";
        pactButton.textContent=entry.pactWeapon?"Arma do Pacto ✓":"Definir como Arma do Pacto";
        pactButton.addEventListener("click",()=>{
          equipmentDraft=equipmentDraft.map(value=>({...value,pactWeapon:value.instanceId===entry.instanceId?!entry.pactWeapon:false}));
          renderEquipmentEditor();
        });
        actions.append(pactButton);
      }
      const knownInfusionIds = classSelect.value === "artificer"
        ? getKnownInfusionIds(advancementChoices,Number(levelInput.value))
        : [];
      const availableInfusions=(catalogs.infusions||[]).filter(infusion=>
        knownInfusionIds.includes(infusion.id) && (infusion.targetCategories||[]).includes(item.category)
      );
      if(classSelect.value==="artificer" && entry.infusionId){
        const infused=document.createElement("small");
        infused.className="equipment-container-load";
        infused.textContent="Infusão ativa: "+(entry.infusion?.name||entry.infusionId)+". "+(entry.infusion?.description||"");
        details.append(infused);
        const removeInfusion=document.createElement("button");
        removeInfusion.type="button";
        removeInfusion.className="delete-button";
        removeInfusion.textContent="Remover infusão";
        removeInfusion.addEventListener("click",()=>{
          equipmentDraft=removeInfusionFromInventory({inventory:equipmentDraft},entry.instanceId).inventory;
          renderEquipmentEditor();
        });
        actions.append(removeInfusion);
      } else if(classSelect.value==="artificer" && availableInfusions.length && !item.magic) {
        const infusionField=document.createElement("div");
        infusionField.className="field";
        const infusionSelect=document.createElement("select");
        infusionSelect.setAttribute("aria-label","Escolher infusão para "+entry.name);
        const infusionPlaceholder=document.createElement("option");
        infusionPlaceholder.value="";
        infusionPlaceholder.textContent="Aplicar uma infusão...";
        infusionSelect.append(infusionPlaceholder);
        for(const infusion of availableInfusions){
          const option=document.createElement("option");
          option.value=infusion.id;
          option.textContent=infusion.name;
          infusionSelect.append(option);
        }
        const replicationSelect=document.createElement("select");
        replicationSelect.hidden=true;
        for(const optionData of (catalogs.infusions||[]).find(x=>x.id==="replicate-magic-item")?.replicationOptions||[]){
          const option=document.createElement("option");
          option.value=optionData.id;
          option.textContent=optionData.name+" · nível "+optionData.minLevel;
          replicationSelect.append(option);
        }
        infusionSelect.addEventListener("change",()=>{
          const chosen=availableInfusions.find(x=>x.id===infusionSelect.value);
          replicationSelect.hidden=!chosen?.effects?.replicateMagicItem;
        });
        const applyInfusion=document.createElement("button");
        applyInfusion.type="button";
        applyInfusion.className="delete-button";
        applyInfusion.textContent="Infundir item";
        applyInfusion.addEventListener("click",()=>{
          try{
            const chosen=availableInfusions.find(x=>x.id===infusionSelect.value);
            if(!chosen)throw new Error("Selecione uma receita de infusão.");
            const characterDraft={classId:"artificer",level:Number(levelInput.value),artificerInfusionIds:knownInfusionIds,inventory:equipmentDraft};
            const updated=applyInfusionToInventory(characterDraft,entry.instanceId,chosen,Number(levelInput.value),replicationSelect.value);
            equipmentDraft=updated.inventory;
            renderEquipmentEditor();
          }catch(error){
            feedback.textContent=error.message||"Não foi possível aplicar a infusão.";
            feedback.className="feedback error";
          }
        });
        infusionField.append(infusionSelect,replicationSelect,applyInfusion);
        actions.append(infusionField);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "delete-button";
      remove.textContent = "Remover";
      remove.addEventListener("click", () => {
        if (equipmentStartMode.value === "gold" && !["background", "class-starting"].includes(entry.source)) {
          const itemPrice = Number(entry.priceGp || getEquipmentItem(entry.itemId)?.priceGp || 0);
          startingGoldInput.value = String(Math.round((Number(startingGoldInput.value || 0) + itemPrice * Number(entry.quantity || 1)) * 100) / 100);
        }
        equipmentDraft = removeEquipmentFromInventory({ inventory: equipmentDraft }, entry.instanceId).inventory;
        renderEquipmentEditor();
      });
      actions.append(remove);
      row.append(actions);
      equipmentDraftList.append(row);
    }
    if (!equipmentDraft.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Nenhum item adicionado ainda.";
      equipmentDraftList.append(empty);
    }
  }

  function updateStartingGoldDisplay() {
    shopGoldBalanceOutput.textContent = formatGold(Math.max(0, Number(startingGoldInput.value || 0) + Number(backgroundGoldBonus || 0)));
    const characterClass = getCurrentEditorClass();
    const background = getSelectedBackground();
    if (equipmentStartMode.value === "gold") {
      if (editingCharacterId) {
        startingGoldNote.textContent = "Saldo atual da ficha: " + formatGold(startingGoldInput.value) + ". O bônus inicial do antecedente já está incorporado e não será aplicado novamente.";
      } else {
        const campaignBudget = Math.max(0, Number(startingGoldInput.value || 0));
        startingGoldNote.textContent = characterClass
          ? "Orçamento do Mestre / ouro rolado: " + formatGold(campaignBudget) +
            " + bônus do antecedente " + formatGold(backgroundGoldBonus) +
            " = " + formatGold(campaignBudget + backgroundGoldBonus) + " disponíveis. Fórmula da classe: " +
            (characterClass.startingWealth || "não cadastrada") + "."
          : "Escolha uma classe para ver a fórmula de ouro inicial.";
      }
      backgroundEquipmentSummary.textContent = editingCharacterId
        ? "Modo de compra: o saldo salvo foi preservado. O bônus de antecedente não será duplicado."
        : "Modo de compra: o pacote de equipamento do antecedente não é recebido; o bônus monetário de " +
          (background?.name || "antecedente") + " (" + Number(background?.startingGold || 0) + " PO) é somado ao orçamento da campanha.";
    } else {
      if (background && startingGoldInput.value === "") startingGoldInput.value = String(background.startingGold || 0);
      startingGoldNote.textContent = "Modo padrão: o ouro vem do antecedente. O pacote da classe é escolhido acima; o pacote do antecedente é adicionado automaticamente.";
      const items = getBackgroundStartingItems(background);
      backgroundEquipmentSummary.textContent = background
        ? "Pacote de " + background.name + ": " + items.map((item) => item.name).join(", ") + ". Inclui " + Number(background.startingGold || 0) + " PO."
        : "Escolha um antecedente para ver os itens e o ouro inicial.";
    }
  }

  function renderEquipmentEditor() {
    const characterClass = getCurrentEditorClass();
    const subclass = getSelectedSubclass();
    const equipmentClass = getEquipmentClassProfile(characterClass, subclass);
    classArmorProficiency.textContent = characterClass
      ? "Proficiências de " + characterClass.name + (subclass ? " / " + subclass.name : "") + ": " + ((equipmentClass.armorProficiencies || []).join(", ") || "nenhuma armadura ou escudo") +
        ". Armas: " + ((equipmentClass.weaponProficiencies || []).join(", ") || "nenhuma proficiência com armas") +
        (characterClass.id === "druid" ? ". O Druida não usa armaduras nem escudos de metal." : ".")
      : "Escolha uma classe para ver quais armaduras e escudos pode usar.";
    renderClassStartingEquipment();
    renderEquipmentOptions();
    renderEquipmentCatalogPicker();
    renderGameShopPicker(null);
    updateGameShopSummary(null);
    if (classSelect.value==="artificer" && Number(levelInput.value)>=11) {
      renderClassFeatureChoices(getCurrentEditorClass(),Number(levelInput.value));
    }
    renderEquipmentContainers();
    renderEquipmentDraftList();
    updateStartingGoldDisplay();
    const fakeCharacter = {
      classId: characterClass?.id || "",
      abilityScores: getFinalAbilityScores(),
      size: getSelectedRace()?.size || "Médio",
      inventory: equipmentDraft,
      currency: { gp: Math.max(0, Number(startingGoldInput.value || 0) + backgroundGoldBonus) }
    };
    const carried = calculateCarriedWeight(fakeCharacter, catalogs.equipment);
    const capacity = getCarryingCapacity(fakeCharacter);
    const ac = calculateArmorClass(fakeCharacter, catalogs.equipment, equipmentClass);
    equipmentPreviewACValue.textContent = String(ac.value);
    equipmentPreviewACFormula.textContent = ac.formula;
    equipmentPreviewACWarnings.textContent = ac.warnings.join(" ") || "Nenhuma penalidade de armadura ou escudo.";
    equipmentPreviewACWarnings.className = ac.warnings.length ? "result-line error" : "result-line";
    equipmentPreviewWeight.textContent = formatItemWeight(carried);
    equipmentPreviewCapacity.textContent = formatItemWeight(capacity);
    equipmentDraftSummary.textContent =
      "Itens comprados na loja" +
      " · Saldo disponível: " + formatGold(Math.max(0, Number(startingGoldInput.value || 0) + backgroundGoldBonus)) +
      " · Peso das moedas incluído (50 moedas = 1 lb).";
  }

  function addShopGold() {
    const amount = Number(shopGoldAddAmountInput.value);
    const current = Math.max(0, Number(startingGoldInput.value || 0) + Number(backgroundGoldBonus || 0));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 999999) {
      game.shopResult.textContent = "Digite uma quantidade de PO maior que zero e até 999.999 PO.";
      game.shopResult.className = "result-line error";
      return;
    }
    const nextBalance = Math.round((current + amount) * 100) / 100;
    if (nextBalance > 999999) {
      game.shopResult.textContent = "O saldo da loja não pode ultrapassar 999.999 PO.";
      game.shopResult.className = "result-line error";
      return;
    }
    startingGoldInput.value = String(nextBalance);
    backgroundGoldBonus = 0;
    shopGoldAddAmountInput.value = "";
    game.shopResult.textContent = "Adicionados " + formatGold(amount) + " à loja. Saldo disponível: " + formatGold(nextBalance) + ".";
    game.shopResult.className = "result-line";
    renderEquipmentEditor();
  }

  function rollClassStartingGold() {
    const characterClass = getCurrentEditorClass();
    if (!characterClass?.startingWealth) {
      feedback.textContent = "Escolha uma classe com fórmula de ouro inicial cadastrada.";
      feedback.className = "feedback error";
      return;
    }
    const match = /^(\d+)d(\d+)(?:[x×](\d+))?$/i.exec(characterClass.startingWealth.replace(/\s+/g, ""));
    if (!match) {
      feedback.textContent = "A fórmula de ouro inicial desta classe está inválida.";
      feedback.className = "feedback error";
      return;
    }
    const count = Number(match[1]);
    const sides = Number(match[2]);
    const multiplier = Number(match[3] || 1);
    const result = rollDice({ count, sides, modifier: 0 });
    const total = result.total * multiplier;
    equipmentStartMode.value = "gold";
    backgroundGoldBonus = 0;
    startingGoldInput.value = String(total);
    updateStartingGoldDisplay();
    startingGoldNote.textContent = characterClass.name + ": [" + result.rolls.join(" + ") + "] × " + multiplier + " = " + total + " PO.";
    renderEquipmentEditor();
  }

  const GAME_SHOP_CATEGORIES = [
    { id:"all", emoji:"🛍️", label:"Tudo" },
    { id:"armor", emoji:"🦺", label:"Armaduras" },
    { id:"shield", emoji:"🛡️", label:"Escudos" },
    { id:"weapon", emoji:"⚔️", label:"Armas" },
    { id:"consumable", emoji:"🧪", label:"Poções" },
    { id:"ammunition", emoji:"🏹", label:"Munição" },
    { id:"pack", emoji:"🎒", label:"Mochilas" },
    { id:"container", emoji:"👜", label:"Bolsas" },
    { id:"adventuring", emoji:"🧭", label:"Aventura" },
    { id:"tool", emoji:"🧰", label:"Ferramentas" },
    { id:"instrument", emoji:"🎵", label:"Instrumentos" },
    { id:"gaming", emoji:"🎲", label:"Jogos" },
    { id:"clothing", emoji:"🧥", label:"Roupas" },
    { id:"magic-item", emoji:"✨", label:"Itens mágicos" }
  ];

  const GAME_SHOP_FAMILIES = {
    weapon: [
      {id:"sword",label:"Espadas e lâminas",emoji:"⚔️"},{id:"bow",label:"Arcos e fundas",emoji:"🏹"},
      {id:"crossbow",label:"Bestas",emoji:"🎯"},{id:"axe",label:"Machados",emoji:"🪓"},
      {id:"bludgeon",label:"Clavas e martelos",emoji:"🔨"},{id:"polearm",label:"Armas de haste",emoji:"🗡️"},
      {id:"spear",label:"Lanças e tridentes",emoji:"🔱"},{id:"dagger",label:"Adagas",emoji:"🗡️"},
      {id:"staff",label:"Bordões e cajados",emoji:"🪄"},{id:"thrown",label:"Armas de arremesso",emoji:"🎯"},
      {id:"other",label:"Outras armas",emoji:"⚔️"}
    ],
    armor: [
      {id:"light",label:"Armaduras leves",emoji:"🥋"},{id:"medium",label:"Armaduras médias",emoji:"🦺"},
      {id:"heavy",label:"Armaduras pesadas",emoji:"🛡️"}
    ],
    consumable: [
      {id:"healing",label:"Poções de cura",emoji:"❤️"},{id:"potion",label:"Outras poções mágicas",emoji:"🧪"},
      {id:"oil",label:"Óleos mágicos",emoji:"🫗"},{id:"elixir",label:"Elixires",emoji:"✨"},
      {id:"mana",label:"Poções de mana (caseiras)",emoji:"🔷"},{id:"poison",label:"Venenos",emoji:"☠️"},
      {id:"ointment",label:"Pomadas",emoji:"🧴"},{id:"scroll",label:"Pergaminhos",emoji:"📜"},
      {id:"powder",label:"Pós mágicos",emoji:"🌫️"},{id:"other",label:"Outros consumíveis",emoji:"🧴"}
    ],
    "magic-item": [
      {id:"boots",label:"Botas e calçados",emoji:"🥾"},{id:"ring",label:"Anéis",emoji:"💍"},
      {id:"belt",label:"Cinturões",emoji:"🧷"},{id:"cloak",label:"Capas e mantos",emoji:"🧥"},
      {id:"amulet",label:"Amuletos e joias",emoji:"📿"},{id:"tattoo",label:"Tatuagens mágicas",emoji:"🌀"},
      {id:"book",label:"Livros e grimórios",emoji:"📚"},{id:"class-focus",label:"Focos de classe",emoji:"🔮"},
      {id:"instrument",label:"Instrumentos mágicos",emoji:"🎼"},{id:"wand",label:"Varinhas",emoji:"🪄"},
      {id:"rod",label:"Bastões",emoji:"🪄"},{id:"staff",label:"Cajados",emoji:"🪄"},
      {id:"robe",label:"Mantos e vestes",emoji:"🥻"},{id:"gloves",label:"Luvas e manoplas",emoji:"🧤"},
      {id:"eyes",label:"Óculos e olhos mágicos",emoji:"👁️"},{id:"head",label:"Chapéus e elmos",emoji:"🎩"},
      {id:"bracers",label:"Braceletes",emoji:"🛡️"},{id:"ioun-stone",label:"Pedras Iônicas",emoji:"💎"},
      {id:"figurine",label:"Estatuetas mágicas",emoji:"🗿"},{id:"token",label:"Plumas e símbolos",emoji:"🪶"},
      {id:"gem",label:"Gemas mágicas",emoji:"💎"},{id:"mount-gear",label:"Equipamento de montaria",emoji:"🐎"},
      {id:"saddle",label:"Selas e arreios",emoji:"🐎"},{id:"container",label:"Recipientes mágicos",emoji:"👜"},
      {id:"vehicle",label:"Veículos mágicos",emoji:"🛶"},{id:"scroll",label:"Pergaminhos mágicos",emoji:"📜"},
      {id:"powder",label:"Pós mágicos",emoji:"🌫️"},{id:"ointment",label:"Pomadas mágicas",emoji:"🧴"},
      {id:"adhesive",label:"Colas e solventes",emoji:"🧪"},{id:"artifact",label:"Artefatos",emoji:"💠"},
      {id:"wondrous",label:"Outros itens maravilhosos",emoji:"✨"}
    ]
  };

  function renderGameShopCategoryButtons() {
    const current = game.shopCategory.value || "all";
    game.shopCategories.replaceChildren();
    for (const category of GAME_SHOP_CATEGORIES) {
      const count = category.id === "all" ? catalogs.equipment.length :
        catalogs.equipment.filter((item) => item.category === category.id).length;
      if (!count && category.id !== "all") continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "game-shop-category-button" + (category.id === current ? " is-active" : "");
      button.setAttribute("aria-pressed",String(category.id === current));
      const emoji = document.createElement("span");
      emoji.className = "game-shop-category-emoji";
      emoji.textContent = category.emoji;
      const label = document.createElement("strong");
      label.textContent = category.label;
      const number = document.createElement("small");
      number.textContent = String(count);
      button.append(emoji,label,number);
      button.addEventListener("click",() => {
        game.shopCategory.value = category.id;
        game.shopFamily.value = "all";
        renderGameShopPicker(findCharacter(selectedCharacterId));
      });
      game.shopCategories.append(button);
    }
  }

  function renderGameShopFamilyOptions(category) {
    const options = GAME_SHOP_FAMILIES[category] || [];
    const previous = game.shopFamily.value || "all";
    game.shopFamily.replaceChildren();
    const all = document.createElement("option");
    all.value = "all";
    all.textContent = category === "weapon" ? "Todas as armas" :
      category === "armor" ? "Todos os tipos de armadura" :
        category === "magic-item" ? "Todos os itens mágicos" :
          category === "consumable" ? "Todos os consumíveis" : "Todos os tipos";
    game.shopFamily.append(all);
    for (const entry of options) {
      const option = document.createElement("option");
      option.value = entry.id;
      option.textContent = entry.emoji + " " + entry.label;
      game.shopFamily.append(option);
    }
    game.shopFamilyField.hidden = !options.length;
    game.shopFamily.value = options.some((entry) => entry.id === previous) ? previous : "all";
  }

  function getEquipmentPropertyLabel(property) {
    const labels = {
      acuidade:"Acuidade",leve:"Leve",arremesso:"Arremesso",municao:"Munição",recarga:"Recarga",
      pesada:"Pesada",alcance:"Alcance","duas maos":"Duas mãos",versatil:"Versátil",especial:"Especial"
    };
    const key = String(property || "").toLocaleLowerCase("pt-BR")
      .replaceAll("ã","a").replaceAll("á","a").replaceAll("é","e")
      .replaceAll("í","i").replaceAll("ó","o").replaceAll("ú","u").replaceAll("ç","c");
    return labels[key] || property;
  }

  function getEquipmentCardDetails(item) {
    if (!item) return [];
    const details = [];
    if (item.category === "weapon") {
      details.push("Tipo: " + (item.attackType === "ranged" ? "à distância" : "corpo a corpo"));
      if (item.damage) details.push("Dano base: " + item.damage + " " + (item.damageType || ""));
      if (item.handedness === "two-handed") details.push("Uso: duas mãos");
      else if (item.handedness === "versatile" || item.versatileDamage)
        details.push("Uso: 1 mão (" + item.damage + ") ou 2 mãos (" + (item.versatileDamage || "dano não cadastrado") + ")");
      else details.push("Uso: uma mão");
      if (item.properties?.length) details.push("Propriedades: " + item.properties.map(getEquipmentPropertyLabel).join(", "));
      if (item.range) details.push("Alcance: " + item.range);
      details.push("Ao acertar, some o modificador do atributo usado no ataque (geralmente FOR em corpo a corpo e DES à distância; Acuidade permite escolher FOR ou DES).");
    }
    if (item.category === "armor") {
      details.push("Categoria: " + (({light:"leve",medium:"média",heavy:"pesada"})[item.armorCategory] || "armadura"));
      details.push("CA: " + item.acBase + (item.dexterityCap === 0 ? "" : " + DES" + (Number.isFinite(item.dexterityCap) ? " (máx. +" + item.dexterityCap + ")" : "")));
      if (item.strengthRequirement) details.push("Força mínima: " + item.strengthRequirement);
      if (item.stealthDisadvantage) details.push("Desvantagem em Furtividade");
    }
    if (item.category === "shield") details.push("Bônus de CA: +" + Number(item.acBonus || 2));
    if (item.healingDice) details.push("Cura: " + item.healingDice.count + "d" + item.healingDice.sides + (item.healingDice.modifier ? " + " + item.healingDice.modifier : "") + " PV");
    if (item.consumableType === "mana" || item.consumableEffect === "mana") details.push("Poção caseira: efeito e preço negociados com o Mestre");
    if (item.attunement) details.push("Exige sintonia");
    if (item.attackBonus) details.push("Ataque +" + item.attackBonus);
    if (item.damageBonus) details.push("Dano +" + item.damageBonus);
    if (item.magicAcBonus) details.push("CA +" + item.magicAcBonus + " mágico");
    if (item.acBonus && item.category === "magic-item") details.push("CA +" + item.acBonus);
    if (item.englishName) details.push("Nome original: " + item.englishName);
    if (item.source) details.push(item.source);
    return details;
  }

  function renderGameShopPicker(character) {
    const search = game.shopSearch.value.trim().toLocaleLowerCase("pt-BR");
    const category = game.shopCategory.value;
    const rarity = game.shopRarity.value;
    renderGameShopCategoryButtons();
    renderGameShopFamilyOptions(category);
    const family = game.shopFamily.value || "all";
    const current = game.shopItemSelect.value;
    const characterClass = getCurrentEditorClass() || getSelectedCharacterClass(character);
    const subclass = getSelectedSubclass() || getSelectedCharacterSubclass(character);
    const equipmentClass = getEquipmentClassProfile(characterClass, subclass);
    const items = catalogs.equipment
      .filter((item) => {
        const status = getEquipmentProficiencyStatus(item, equipmentClass);
        const searchable = [item.name, item.englishName, ...(item.searchTerms || [])]
          .filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
        const consumableFamilyMatches = family === "all" ||
          (family === "healing" && Boolean(item.healingDice)) ||
          (family === "potion" && item.consumableType === "potion") ||
          (family === "oil" && item.consumableType === "oil") ||
          (family === "elixir" && item.consumableType === "elixir") ||
          (family === "mana" && (item.consumableType === "mana" || item.consumableEffect === "mana")) ||
          (family === "poison" && (item.consumableType === "poison" || /veneno|poison/i.test(item.id + " " + item.name))) ||
          (family === "other" && !["potion","oil","elixir","poison","mana"].includes(item.consumableType || "") && !item.healingDice);
        return (!search || searchable.includes(search)) &&
          (category === "all" || item.category === category) &&
          (rarity === "all" || item.rarity === rarity) &&
          (family === "all" || (category === "weapon" && item.weaponFamily === family) ||
            (category === "armor" && item.armorCategory === family) ||
            (category === "consumable" && consumableFamilyMatches) ||
            (category === "magic-item" && (item.magicFamily || "wondrous") === family)) &&
          (!game.shopUsableOnly.checked || !status.applies || status.allowed);
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    game.shopItemSelect.replaceChildren();
    game.shopResults.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = items.length ? items.length + " item(ns) — selecione para consultar" : "Nenhum item encontrado";
    game.shopItemSelect.append(placeholder);
    for (const item of items) {
      const status = getEquipmentProficiencyStatus(item, equipmentClass);
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name + " · " +
        (Number(item.priceGp || 0) > 0 ? formatGold(item.priceGp) : "preço a definir pelo Mestre") +
        " · " + formatItemWeight(item.weight) +
        (status.applies ? (status.allowed ? " · ✓ proficiente" : " · ⚠ " + status.label) : "");
      game.shopItemSelect.append(option);

      const card = document.createElement("article");
      card.className = "game-shop-item-card" + (item.id === current ? " is-selected" : "");
      card.setAttribute("role","option");
      card.setAttribute("aria-selected",String(item.id === current));
      const itemEmoji = document.createElement("span");
      itemEmoji.className = "game-shop-item-emoji";
      itemEmoji.textContent = getEquipmentEmoji(item);
      const title = document.createElement("strong");
      title.textContent = item.name;
      const price = document.createElement("small");
      price.className = "game-shop-item-price";
      price.textContent = Number(item.priceGp || 0) > 0 ? formatGold(item.priceGp) : "Preço a combinar";
      const meta = document.createElement("small");
      meta.textContent = [
        formatRarity(item.rarity), formatItemWeight(item.weight), status.applies ? status.label : "",
        ...getEquipmentCardDetails(item)
      ].filter(Boolean).join(" · ");
      const select = document.createElement("button");
      select.type = "button";
      select.className = item.id === current ? "button button-secondary" : "button button-primary";
      select.textContent = item.id === current ? "Selecionado" : "Selecionar";
      select.setAttribute("aria-pressed",String(item.id === current));
      select.addEventListener("click",() => {
        game.shopItemSelect.value = item.id;
        updateGameShopSummary(character);
        renderGameShopPicker(character);
      });
      card.append(itemEmoji,title,price,meta,select);
      game.shopResults.append(card);
    }
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "game-shop-empty";
      empty.textContent = "Nenhum item corresponde aos filtros. Altere a categoria, raridade ou busca.";
      game.shopResults.append(empty);
    }
    if (items.some((item) => item.id === current)) game.shopItemSelect.value = current;
    updateGameShopSummary(character);
  }

  function updateGameShopSummary(character = findCharacter(selectedCharacterId)) {
    const item = getEquipmentItem(game.shopItemSelect.value);
    const quantity = Number(game.shopQuantity.value || 1);
    const enteredPrice = game.shopPriceOverride.value.trim();
    const price = enteredPrice === "" ? Number(item?.priceGp || 0) : Number(enteredPrice);
    const balance = Math.max(0, Number(startingGoldInput.value || 0) + backgroundGoldBonus);
    const equipmentClass = getEquipmentClassProfile(getCurrentEditorClass() || getSelectedCharacterClass(character), getSelectedSubclass() || getSelectedCharacterSubclass(character));
    renderEquipmentItemPreview(game.shopItemPreview, item, equipmentClass);
    if (!item) {
      game.shopBuy.disabled = true;
      game.shopSummary.textContent = "Escolha uma categoria ou busque um item; depois selecione-o para consultar preço e total.";
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999 || !Number.isFinite(price) || price <= 0) {
      game.shopBuy.disabled = true;
      game.shopSummary.textContent = "Informe quantidade positiva e preço por unidade em PO. Itens sem cotação precisam de valor definido pelo Mestre.";
      return;
    }
    const total = Math.round(price * quantity * 100) / 100;
    game.shopBuy.disabled = total > balance;
    const remaining = Math.round((balance - total) * 100) / 100;
    game.shopSummary.textContent = "Preço unitário: " + formatGold(price) + " · Quantidade: " + quantity +
      " · Total: " + formatGold(total) + " · Saldo: " + formatGold(balance) +
      (total <= balance ? " · Após a compra: " + formatGold(remaining) : " · Faltam " + formatGold(total - balance) + ".");
  }

  function buyGameItem() {
    const item = getEquipmentItem(game.shopItemSelect.value);
    const quantity = Number(game.shopQuantity.value);
    const enteredPrice = game.shopPriceOverride.value.trim();
    const unitPrice = enteredPrice === "" ? Number(item?.priceGp || 0) : Number(enteredPrice);
    if (!item) {
      game.shopResult.textContent = "Selecione um item para comprar.";
      game.shopResult.className = "result-line error";
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      game.shopResult.textContent = "Informe quantidade e preço unitário válidos em PO.";
      game.shopResult.className = "result-line error";
      return;
    }
    const inputGold = Math.max(0, Number(startingGoldInput.value || 0));
    const backgroundGold = Math.max(0, Number(backgroundGoldBonus || 0));
    const balance = inputGold + backgroundGold;
    const total = Math.round(unitPrice * quantity * 100) / 100;
    if (total > balance) {
      game.shopResult.textContent = "Ouro insuficiente. Faltam " + formatGold(total - balance) + ".";
      game.shopResult.className = "result-line error";
      return;
    }
    try {
      const added = addEquipmentToInventory({ inventory: equipmentDraft }, { ...item, priceGp: unitPrice }, quantity);
      equipmentDraft = added.inventory.map((entry,index) => index === added.inventory.length - 1
        ? { ...entry, source:"shop", priceGp:unitPrice }
        : entry);
      const spentFromInput = Math.min(inputGold,total);
      startingGoldInput.value = String(Math.round((inputGold-spentFromInput)*100)/100);
      backgroundGoldBonus = 0;
      game.shopResult.textContent = quantity + " × " + item.name + " adicionado(s) à edição por " + formatGold(total) +
        ". Saldo restante: " + formatGold(Math.max(0,balance-total)) + ". Salve o personagem para confirmar a compra.";
      game.shopResult.className = "result-line";
      game.shopPriceOverride.value = "";
      game.shopQuantity.value = "1";
      renderEquipmentEditor();
      renderGameShopPicker(null);
      updateGameShopSummary(null);
    } catch (error) {
      game.shopResult.textContent = error.message || "Não foi possível adicionar o item à edição.";
      game.shopResult.className = "result-line error";
    }
  }

  function addEarnedGold() {
    const character = findCharacter(selectedCharacterId);
    const amount = Number(game.goldReward.value);
    if (!character || !Number.isFinite(amount) || amount <= 0 || amount > 999999) {
      game.equipmentResult.textContent = "Informe uma quantidade positiva e válida de PO recebidos.";
      game.equipmentResult.className = "result-line error";
      return;
    }
    const currency = { ...(character.currency || {}) };
    const balance = Number(currency.gp ?? character.gold ?? 0);
    currency.gp = Math.round((balance + amount) * 100) / 100;
    if (persistCharacter({ ...character, currency, gold: currency.gp })) {
      game.equipmentResult.textContent = "Recebidos " + formatGold(amount) + ". Novo saldo: " + formatGold(currency.gp) + ".";
      game.equipmentResult.className = "result-line";
      game.goldReward.value = "";
    }
  }

  function useGeneralConsumable(entry) {
    const character = findCharacter(selectedCharacterId);
    const currentEntry = character?.inventory?.find((item) => item.instanceId === entry.instanceId);
    const item = getEquipmentItem(entry.itemId) || entry;
    if (!character || !currentEntry || item.consumable !== true) return;
    try {
      const reduced = removeInventoryQuantity(character, entry.instanceId, 1);
      if (persistCharacter(reduced)) {
        game.shopResult.textContent = currentEntry.name + " consumido. Efeito cadastrado: " +
          (item.description || "consulte a descrição do item") +
          " O efeito foi registrado para aplicação na mesa; apenas poções de cura aplicam PV automaticamente.";
        game.shopResult.className = "result-line";
      }
    } catch (error) {
      game.shopResult.textContent = error.message || "Não foi possível consumir este item.";
      game.shopResult.className = "result-line error";
    }
  }

  function useHealingPotion(entry) {
    const character = findCharacter(selectedCharacterId);
    const currentEntry = character?.inventory?.find((item) => item.instanceId === entry.instanceId);
    const dice = currentEntry?.healingDice || getEquipmentItem(entry.itemId)?.healingDice;
    if (!character || !currentEntry || !dice) return;
    try {
      const roll = rollDice(dice);
      const healed = applyHealingToCharacter(character, roll.total);
      const reduced = removeInventoryQuantity(healed, entry.instanceId, 1);
      if (persistCharacter(reduced)) {
        game.shopResult.textContent = currentEntry.name + " usada: [" + roll.rolls.join(" + ") + "] + " +
          Number(dice.modifier || 0) + " = " + roll.total + " de cura. PV: " + reduced.currentHp + "/" + reduced.maxHp + ".";
        game.shopResult.className = "result-line";
      }
    } catch (error) {
      game.shopResult.textContent = error.message || "Não foi possível usar esta poção.";
      game.shopResult.className = "result-line error";
    }
  }

  function renderGameActiveSpellEffects(character) {
    if (!game.activeSpellEffects) return;
    game.activeSpellEffects.replaceChildren();
    const now = Date.now();
    const effects = (character.activeSpellEffects || []).filter((effect) => {
      return !effect.expiresAt || Date.parse(effect.expiresAt) > now;
    });
    const addEffect = (effect) => {
      const card = document.createElement("article");
      card.className = "resource-rule-card active-spell-effect-card";
      const title = document.createElement("strong");
      title.textContent = effect.spellName || (effect.spellId === "mage-armor" ? "Armadura Arcana" : "Coroa de Estrelas");
      const detail = document.createElement("p");
      detail.className = "resource-rule-note";
      if (effect.spellId === "mage-armor") {
        const characterClass = getSelectedCharacterClass(character);
        const subclass = getSelectedCharacterSubclass(character);
        const currentAC = calculateArmorClass(
          character,
          catalogs.equipment,
          getEquipmentClassProfile(characterClass, subclass)
        );
        detail.textContent = "Ativa: CA base 13 + modificador de Destreza. CA atual calculada: " +
          currentAC.value + ". Duração restante até 8 horas; termina ao vestir armadura ou ao encerrar o efeito.";
      } else if (effect.spellId === "crownofstars") {
        const remaining = Number(effect.remainingMotes || 0);
        detail.textContent = "Estrelas restantes: " + remaining + " de " +
          Number(effect.totalMotes || 7) + " · cada estrela: ação bônus, ataque mágico à distância e 4d12 de dano radiante. " +
          (remaining >= 4 ? "Emite luz plena em 9 m e penumbra por mais 9 m." :
            remaining > 0 ? "Emite penumbra em 9 m." : "Todas as estrelas foram lançadas; não há mais luz emitida.");
      } else {
        detail.textContent = effect.description || "Efeito mágico ativo.";
      }
      card.append(title, detail);

      if (effect.spellId === "crownofstars") {
        const controls = document.createElement("div");
        controls.className = "field-row";
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.textContent = "CA do alvo da estrela";
        const acInput = document.createElement("input");
        acInput.type = "number";
        acInput.min = "0";
        acInput.max = "100";
        acInput.placeholder = "CA do alvo";
        acInput.value = String(game.spellTargetAC.value || "");
        field.append(label, acInput);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-secondary";
        button.textContent = "Arremessar estrela · 4d12 radiante";
        button.disabled = Number(effect.remainingMotes || 0) <= 0;
        button.addEventListener("click", () => {
          const targetAC = Number(acInput.value);
          if (!acInput.value.trim() || !Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100) {
            game.attackResult.textContent = "Informe uma CA válida entre 0 e 100 para o alvo da estrela.";
            game.attackResult.className = "result-line error";
            return;
          }
          const active = findCharacter(selectedCharacterId);
          const liveEffect = active?.activeSpellEffects?.find((item) => item.spellId === "crownofstars");
          if (!active || !liveEffect || Number(liveEffect.remainingMotes || 0) <= 0 ||
              (liveEffect.expiresAt && Date.parse(liveEffect.expiresAt) <= Date.now())) {
            game.attackResult.textContent = "Coroa de Estrelas não está ativa ou não restam estrelas.";
            game.attackResult.className = "result-line error";
            return;
          }
          const characterClass = getSelectedCharacterClass(active);
          const subclass = getSelectedCharacterSubclass(active);
          const stats = getSpellcastingStats(active, characterClass, subclass);
          if (!stats) {
            game.attackResult.textContent = "Não foi possível calcular o bônus de ataque mágico.";
            game.attackResult.className = "result-line error";
            return;
          }
          const targetName = game.attackTargetName?.value.trim() || "";
          const curse = getHexbladeCurseBonuses(active, targetName);
          const shroud = (active.activeRacialEffects || []).find((item) =>
            item.featureId === "aasimar-necrotic-shroud" && !item.usedThisTurn &&
            (!item.expiresAt || Date.parse(item.expiresAt) > Date.now())
          );
          const shroudDamage = shroud ? Number(active.level || 1) : 0;
          const attack = rollAttack({
            attackBonus: stats.attackBonus, targetAC, mode: getRollMode(),
            criticalThreshold: curse.criticalThreshold
          });
          const lines = ["Coroa de Estrelas: d20 [" + attack.rolls.join(", ") + "] + " +
            stats.attackBonus + " = " + attack.total + " contra CA " + targetAC + ": " +
            (attack.hit ? (attack.critical ? "ACERTO CRÍTICO" : "ACERTO") : "ERRO") + "."];
          if (attack.hit) {
            const flatBonus = (curse.active ? curse.damageBonus : 0) + shroudDamage;
            const damage = rollDamageFormula("4d12", { modifier: flatBonus, critical: attack.critical });
            lines.push("Dano radiante: " + (attack.critical ? "8d12" : "4d12") +
              " [" + damage.rolls.map((item) => item.rolls.join(", ")).join(" + ") + "]" +
              (curse.active ? " + Maldição da Lâmina " + curse.damageBonus : "") +
              (shroudDamage ? " + Manto Necrótico " + shroudDamage + " necrótico" : "") +
              " = " + damage.total + ".");
          } else {
            lines.push("A estrela foi consumida, mas não causou dano porque o ataque errou.");
          }
          const remaining = Number(liveEffect.remainingMotes || 0) - 1;
          updateActiveCharacter((current) => ({
            ...current,
            activeSpellEffects: (current.activeSpellEffects || []).map((item) =>
              item.spellId === "crownofstars" ? { ...item, remainingMotes: remaining } : item
            ),
            activeRacialEffects: attack.hit && shroudDamage
              ? (current.activeRacialEffects || []).map((item) =>
                  item.featureId === "aasimar-necrotic-shroud"
                    ? { ...item, usedThisTurn: true }
                    : item
                )
              : (current.activeRacialEffects || [])
          }), "Uma estrela da Coroa de Estrelas foi consumida. Restam " + remaining + ".");
          game.attackResult.textContent = lines.join(" ");
          game.attackResult.className = "result-line";
        });
        controls.append(field, button);
        card.append(controls);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "delete-button";
      remove.textContent = "Encerrar efeito";
      remove.addEventListener("click", () => {
        updateActiveCharacter((current) => ({
          ...current,
          activeSpellEffects: (current.activeSpellEffects || []).filter((item) => item !== effect &&
            !(item.spellId === effect.spellId && item.startedAt === effect.startedAt))
        }), (effect.spellName || "Efeito mágico") + " encerrado.");
      });
      card.append(remove);
      game.activeSpellEffects.append(card);
    };
    for (const effect of effects) addEffect(effect);
    if (!effects.length) {
      const note = document.createElement("p");
      note.className = "game-muted";
      note.textContent = "Nenhum efeito mágico temporário ativo.";
      game.activeSpellEffects.append(note);
    }
  }

  function renderGameAttackEffects(character) {
    if (!game.attackEffects) return;
    game.attackEffects.replaceChildren();
    const attack = lastWeaponAttack || character.lastAttack;
    if (!attack || attack.hit === false) return;
    const attackSequence = (Array.isArray(attack.attacks) && attack.attacks.length ? attack.attacks : [attack])
      .map((entry, index) => ({ entry, attackNumber: index + 1 }))
      .filter(({ entry }) => entry.hit !== false);
    if (!attackSequence.length) return;

    const selectedIds = character.classId === "warlock" ? [...new Set([
      ...(character.invocationIds || []),
      ...getKnownWarlockInvocationIds(character.advancementChoices || {})
    ])] : [];
    const hasSmite = attack.pactWeapon && selectedIds.includes("warlock-invocation-eldritch-smite");
    const hasLifedrinker = attack.pactWeapon && getLifedrinkerDamageBonus(character, attack) > 0;
    const hasHex = character.concentration?.spellId === "hex";
    const hexTargetName = character.concentration?.targetName || "";
    const targetName = attack.targetName || "";
    const normalizeName = (value) => String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("pt-BR");
    const hexMatchesTarget = hasHex &&
      (!hexTargetName || (targetName && normalizeName(hexTargetName) === normalizeName(targetName)));
    const activeShroud = (character.activeRacialEffects || []).find((effect) =>
      effect.featureId === "aasimar-necrotic-shroud" &&
      !effect.usedThisTurn &&
      (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
    );
    const activeEcadiaWeaponEffect = (character.activeEcadiaEffects || []).find((effect) =>
      effect.touchId === "essencia-da-criacao" &&
      (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
    );
    const curseBonus = Number(attack.hexbladeCurseDamageBonus || 0);
    const alreadyRolled = attack.damageTotal !== undefined && attack.damageTotal !== null;
    if (!hasSmite && !hasLifedrinker && !hasHex && !activeShroud && !activeEcadiaWeaponEffect && !curseBonus) return;

    const card = document.createElement("article");
    card.className = "resource-rule-card";
    const title = document.createElement("strong");
    title.textContent = "Bônus automáticos na rolagem de dano";
    const note = document.createElement("p");
    note.className = "resource-rule-note";
    const abilityModifier = getAbilityModifier(Number(character.abilityScores?.[attack.ability] ?? 10));
    note.textContent = "Dano da arma inclui o modificador de " +
      (attack.ability === "charisma" ? "Carisma" : attack.ability === "strength" ? "Força" :
        attack.ability === "dexterity" ? "Destreza" : attack.ability) +
      " (" + formatModifier(abilityModifier) + ") em cada acerto.";
    card.append(title, note);

    if (hasLifedrinker) {
      const lifedrinker = document.createElement("p");
      lifedrinker.className = "resource-rule-note";
      lifedrinker.textContent = "Bebedor de Vida ativo: +" +
        getLifedrinkerDamageBonus(character, attack) +
        " de dano necrótico em CADA acerto com a Arma do Pacto.";
      card.append(lifedrinker);
    }
    if (curseBonus) {
      const curse = document.createElement("p");
      curse.className = "resource-rule-note";
      curse.textContent = "Maldição da Lâmina ativa no alvo: +" + curseBonus + " de dano em cada acerto.";
      card.append(curse);
    }
    if (hasHex) {
      const hex = document.createElement("p");
      hex.className = hexMatchesTarget ? "resource-rule-note" : "field-hint";
      hex.textContent = hexMatchesTarget
        ? "Bruxaria ativa no alvo: +1d6 de dano necrótico em CADA ataque que acertar" +
          " (2d6 se o ataque for crítico)."
        : "Bruxaria está ativa em " + (hexTargetName || "um alvo não registrado") +
          ". Informe o mesmo alvo em 'Nome do alvo' para somar o 1d6 automaticamente.";
      card.append(hex);
    }
    if (activeShroud) {
      const shroud = document.createElement("p");
      shroud.className = "resource-rule-note";
      shroud.textContent = "Manto Necrótico ativo: +" + Number(character.level || 1) +
        " de dano necrótico no PRIMEIRO ataque que acertar nesta rolagem (uma vez no turno).";
      card.append(shroud);
    }
    if (activeEcadiaWeaponEffect) {
      const essence = document.createElement("p");
      essence.className = "resource-rule-note";
      const essenceTouch = (catalogs.ecadia || []).flatMap((entry) => entry.touches || [])
        .find((touch) => touch.id === activeEcadiaWeaponEffect.touchId);
      const essenceFormula = getEcadiaTouchFormula(essenceTouch, character.level);
      essence.textContent = "Essência da Criação ativa: " + essenceFormula + " de dano " +
        activeEcadiaWeaponEffect.damageType + " no primeiro acerto do turno" +
        (activeEcadiaWeaponEffect.usedThisTurn ? " (já aplicado neste turno)." : ".") +
        (activeEcadiaWeaponEffect.ignoreResistance ? " Ignora resistência, não imunidade." : "");
      card.append(essence);
      if (activeEcadiaWeaponEffect.usedThisTurn) {
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "button button-secondary";
        reset.textContent = "Novo turno · liberar Essência da Criação";
        reset.addEventListener("click", () => updateActiveCharacter((current) => ({
          ...current,
          activeEcadiaEffects: (current.activeEcadiaEffects || []).map((effect) =>
            effect.touchId === activeEcadiaWeaponEffect.touchId ? { ...effect, usedThisTurn: false } : effect
          )
        }), "Novo turno registrado: Essência da Criação pode causar dano novamente."));
        card.append(reset);
      }
    }
    if (alreadyRolled) {
      const done = document.createElement("p");
      done.className = "resource-rule-note";
      done.textContent = "O dano desta sequência já foi rolado.";
      card.append(done);
    } else if (hasSmite) {
      const used = Boolean(character.eldritchSmiteUsedThisTurn);
      if (used) {
        const usedNote = document.createElement("p");
        usedNote.className = "resource-rule-note";
        usedNote.textContent = "Golpe Místico já foi usado neste turno.";
        card.append(usedNote);
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "button button-secondary";
        reset.textContent = "Novo turno · liberar Golpe Místico";
        reset.addEventListener("click", () => updateActiveCharacter((current) => ({
          ...current,
          eldritchSmiteUsedThisTurn: false
        }), "Novo turno registrado: Golpe Místico está disponível novamente."));
        card.append(reset);
      } else {
        const availableSlots = Object.keys(character.spellSlots?.max || {})
          .map(Number)
          .filter((level) => Number(character.spellSlots.max[level] || 0) >
            Number(character.spellSlots.spent?.[level] || 0))
          .sort((a, b) => a - b);
        const attackField = document.createElement("div");
        attackField.className = "field";
        const attackLabel = document.createElement("label");
        attackLabel.textContent = "Golpe Místico · ataque que recebe o dano adicional";
        const attackSelect = document.createElement("select");
        attackSelect.id = "damage-smite-attack";
        const none = document.createElement("option");
        none.value = "";
        none.textContent = "Não usar Golpe Místico nesta rolagem";
        attackSelect.append(none);
        for (const { attackNumber } of attackSequence) {
          const option = document.createElement("option");
          option.value = String(attackNumber);
          option.textContent = "Aplicar no ataque " + attackNumber;
          attackSelect.append(option);
        }
        attackField.append(attackLabel, attackSelect);
        const slotField = document.createElement("div");
        slotField.className = "field";
        const slotLabel = document.createElement("label");
        slotLabel.textContent = "Espaço de Magia de Pacto";
        const slotSelect = document.createElement("select");
        slotSelect.id = "damage-smite-slot";
        for (const level of availableSlots) {
          const option = document.createElement("option");
          option.value = String(level);
          option.textContent = level + "º círculo · " + (1 + level) + "d8 de força";
          slotSelect.append(option);
        }
        if (!availableSlots.length) {
          const option = document.createElement("option");
          option.value = "";
          option.textContent = "Nenhum espaço disponível";
          slotSelect.append(option);
          slotSelect.disabled = true;
          attackSelect.disabled = true;
        }
        slotField.append(slotLabel, slotSelect);
        const help = document.createElement("p");
        help.className = "resource-rule-note";
        help.textContent = "Golpe Místico só pode ser usado uma vez por turno. Escolha um ataque que acertou; a rolagem de dano gastará o espaço selecionado. Os dados dobram em acerto crítico.";
        card.append(attackField, slotField, help);
      }
    }
    game.attackEffects.append(card);
  }

  function renderGameEquipment(character) {
    const characterClass = getSelectedCharacterClass(character);
    const subclass = getSelectedCharacterSubclass(character);
    const equipmentClass = getEquipmentClassProfile(characterClass, subclass);
    const equipmentCharacter = {
      ...character,
      size: character.size || catalogs.races.find((race) => race.id === character.raceId)?.size || "Médio"
    };
    const ac = calculateArmorClass(equipmentCharacter, catalogs.equipment, equipmentClass);
    const carried = calculateCarriedWeight(equipmentCharacter, catalogs.equipment);
    const capacity = getCarryingCapacity(equipmentCharacter);
    const encumbrance = getEncumbrance(equipmentCharacter, carried, useVariantEncumbrance);
    game.acValue.textContent = String(ac.value);
    game.acFormula.textContent = ac.formula + " · " + ac.armorName + " · " + ac.shieldName;
    game.acWarnings.textContent = ac.warnings.join(" ") || "Nenhuma penalidade de armadura ou escudo.";
    game.acWarnings.className = ac.warnings.length ? "result-line error" : "result-line";
    renderGameActiveSpellEffects(character);
    game.carriedWeight.textContent = carried.toFixed(1).replace(/\.0$/, "");
    game.carryCapacity.textContent = capacity.toFixed(1).replace(/\.0$/, "");
    game.carryStatus.textContent = encumbrance.message + " Peso das moedas incluído (50 moedas = 1 lb).";
    game.encumbranceToggle.checked = useVariantEncumbrance;
    game.goldBalance.textContent = formatGold(character.currency?.gp ?? character.gold ?? 0);
    game.inventoryList.replaceChildren();
    for (const entry of character.inventory || []) {
      const row = document.createElement("article");
      row.className = "equipment-inventory-row";
      const details = document.createElement("div");
      details.className = "equipment-inventory-details";
      const title = document.createElement("strong");
      title.textContent = entry.name + (entry.quantity > 1 ? " × " + entry.quantity : "");
      const parent = (character.inventory || []).find((value) => value.instanceId === entry.containerId);
      const meta = document.createElement("small");
      const item = getEquipmentItem(entry.itemId) || entry;
      const proficiency = getEquipmentProficiencyStatus(item, equipmentClass);
      meta.textContent = [
        formatRarity(entry.rarity),
        formatItemWeight(entry.weight * entry.quantity),
        proficiency.applies ? (proficiency.allowed ? "✓ Proficiente" : "⚠ " + proficiency.label) : "",
        entry.equipped ? "Equipado" : "",
        parent ? "Dentro de " + parent.name : ""
      ].filter(Boolean).join(" · ");
      if (entry.infusion?.name) {
        const infusionLabel=document.createElement("small");
        infusionLabel.className="equipment-container-load";
        infusionLabel.textContent="Infusão ativa: "+entry.infusion.name;
        details.append(infusionLabel);
      }
      if (entry.pactWeapon) {
        const pactLabel=document.createElement("small");
        pactLabel.className="equipment-container-load";
        pactLabel.textContent="Arma do Pacto · proficiente automaticamente · considerada mágica para superar resistências" +
          (isHexbladeWeaponUsingCharisma(character, entry) ? " · usa Carisma nas jogadas de ataque e dano" : "");
        details.append(pactLabel);
      }
      if(character.spellStoringItem?.itemInstanceId===entry.instanceId){
        const stored=catalogs.spells.find(spell=>spell.id===character.spellStoringItem.spellId);
        const status=document.createElement("small");
        status.className="equipment-container-load";
        status.textContent="Item Armazenador: "+(stored?.name||"magia")+" · "+Number(character.spellStoringItem.remaining||0)+"/"+Number(character.spellStoringItem.maximum||0)+" usos restantes";
        details.append(status);
      }
      details.append(title, meta);
      if (entry.containerCapacityLb) {
        const usage = getBagOfHoldingUsage(entry, character.inventory, catalogs.equipment);
        const load = document.createElement("small");
        load.className = "equipment-container-load";
        load.textContent = "Conteúdo: " + formatItemWeight(usage.weight) + " / " + usage.maxWeight + " lb · volume conhecido: " +
          usage.volume.toFixed(1).replace(/\.0$/, "") + " / " + usage.maxVolume + " pés³" +
          (entry.itemId === "bag-of-holding" ? " · a bolsa pesa 15 lb; o conteúdo não aumenta a carga do personagem" : "");
        details.append(load);
      }
      row.append(details);
      const actions = document.createElement("div");
      actions.className = "equipment-row-actions";
      const canEquip = ["armor", "shield", "weapon"].includes(item.category) ||
        (item.category === "magic-item" && Boolean(item.equipmentSlot));
      if (item.category === "weapon" && hasWarlockPactBoon(character)) {
        const pactToggle = document.createElement("button");
        pactToggle.type = "button";
        pactToggle.className = "delete-button";
        pactToggle.textContent = entry.pactWeapon ? "Desmarcar Arma do Pacto" : "Definir como Arma do Pacto";
        pactToggle.title = "Escolhe esta arma como a única Arma do Pacto ativa. Invocações do Pacto da Lâmina passam a reconhecê-la.";
        pactToggle.addEventListener("click", () => {
          const nextInstanceId = entry.pactWeapon ? null : entry.instanceId;
          updateActiveCharacter((active) => setWarlockPactWeapon(active, nextInstanceId),
            nextInstanceId
              ? entry.name + " definida como sua Arma do Pacto. Os bônus e invocações aplicáveis serão calculados automaticamente."
              : "Arma do Pacto desmarcada.");
        });
        actions.append(pactToggle);
      }
      if (canEquip) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "delete-button";
        toggle.textContent = entry.equipped ? "Guardar" : (item.category === "weapon" || item.equipmentSlot ? "Equipar / empunhar" : "Equipar");
        toggle.addEventListener("click", () => {
          updateActiveCharacter((active) => ({
            ...active,
            inventory: entry.equipped
              ? active.inventory.map((value) => value.instanceId === entry.instanceId ? { ...value, equipped: false } : value)
              : equipInventoryItem(active, entry.instanceId, catalogs.equipment).inventory
          }), entry.equipped ? "Item desequipado." : "Item equipado.");
        });
        actions.append(toggle);
      }
      if (item.attunement || entry.attunementRequired) {
        const attune = document.createElement("button");
        attune.type = "button";
        attune.className = "delete-button";
        const count=character.inventory.filter(value=>value.attuned).length;
        const limit=getAttunementLimit(character);
        attune.textContent = entry.attuned ? "Desintonizar" : "Sintonizar ("+count+"/"+limit+")";
        attune.addEventListener("click", () => {
          try {
            updateActiveCharacter(active=>toggleItemAttunement(active,entry.instanceId,!entry.attuned),
              entry.attuned?"Sintonização removida.":"Item sintonizado.");
          } catch(error) {
            game.equipmentResult.textContent=error.message||"Limite de sintonização atingido.";
            game.equipmentResult.className="result-line error";
          }
        });
        actions.append(attune);
      }
      if(character.spellStoringItem?.itemInstanceId===entry.instanceId){
        const castStored=document.createElement("button");
        castStored.type="button";
        castStored.className="delete-button";
        castStored.textContent="Usar magia armazenada";
        castStored.disabled=Number(character.spellStoringItem.remaining||0)<=0;
        castStored.addEventListener("click",()=>useStoredSpellItem(entry));
        actions.append(castStored);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "delete-button";
      remove.textContent = "Remover";
      remove.addEventListener("click", () => {
        updateActiveCharacter((active) => removeEquipmentFromInventory(active, entry.instanceId), "Item removido do inventário.");
      });
      actions.append(remove);
      row.append(actions);
      game.inventoryList.append(row);
    }
    if (!(character.inventory || []).length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Este personagem ainda não possui itens cadastrados.";
      game.inventoryList.append(empty);
    }
  }

  function formatEcadiaDiceResult(result) {
    const dice = (result.rolls || []).map((term) =>
      term.count + "d" + term.sides + " [" + term.rolls.join(", ") + "]"
    ).join(" + ");
    const modifier = Number(result.modifier || 0);
    return dice + (modifier ? (modifier > 0 ? " + " : " − ") + Math.abs(modifier) : "") + " = " + result.total;
  }

  function renderEcadia(character) {
    const profile = character.ecadia || {};
    const marked = Boolean(profile.marked);
    const characterAccessGranted = isEcadiaAccessGranted(character);
    game.ecadiaNav.hidden = !characterAccessGranted;
    game.ecadiaMasterControls.hidden = !characterAccessGranted;
    game.ecadiaGiftList.replaceChildren();
    game.ecadiaManagedGifts.replaceChildren();
    game.ecadiaRemoveMark.disabled = !marked;
    if (!characterAccessGranted) {
      game.ecadiaCharacterSummary.textContent = "";
      game.ecadiaStatus.textContent = "";
      return;
    }

    const patrons = getEcadiaPatronsForCharacter(character, catalogs.ecadia || []);
    game.ecadiaPatron.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Selecione a entidade";
    game.ecadiaPatron.append(placeholder);
    for (const patron of patrons) {
      const option = document.createElement("option");
      option.value = patron.id;
      option.textContent = getEcadiaPatronDisplayName(patron);
      game.ecadiaPatron.append(option);
    }
    if (patrons.some((patron) => patron.id === profile.patronId)) game.ecadiaPatron.value = profile.patronId;
    game.ecadiaTouch.value = String(profile.touchLevel || "1");

    const selectedTouches = getEcadiaSelectedTouches(character, catalogs.ecadia || []);
    const markedPatron = (catalogs.ecadia || []).find((entry) => entry.id === profile.patronId);
    const markedPatronLabel = markedPatron
      ? getEcadiaPatronDisplayName(markedPatron)
      : (profile.patronName || "Entidade não identificada");
    game.ecadiaCharacterSummary.textContent = marked
      ? markedPatronLabel + " · Nível " + (profile.markLevel || profile.touchLevel || "1") +
        " da Marca · " + selectedTouches.length + " Toque(s) escolhido(s) · CD divina " + getEcadiaMarkSaveDC(character.level) +
        " (11 + bônus de proficiência) · cada Toque recupera no descanso longo."
      : "Este personagem ainda não recebeu uma Marca de Ecádia. Escolha a entidade e os Toques no Modo Edição.";

    for (const touch of selectedTouches) {
      const card = document.createElement("article");
      card.className = "ecadia-gift-card ecadia-touch-card";
      const title = document.createElement("strong");
      title.textContent = touch.name;
      const meta = document.createElement("small");
      meta.className = "ecadia-gift-meta";
      const maximum = getEcadiaTouchUsesMax(touch, character.level);
      const remaining = Math.min(maximum, Math.max(0, Number(profile.touchUses?.[touch.id] ?? maximum)));
      const actionLabel = touch.activation || "Ativação";
      const concentrationLabel = touch.concentration ? "concentração" : "sem concentração";
      meta.textContent = actionLabel + " · " + (touch.duration || "duração conforme descrição") + " · " + concentrationLabel +
        (touch.saveAbility ? " · CD divina " + getEcadiaMarkSaveDC(character.level) : "") +
        " · " + remaining + " / " + maximum + " usos (descanso longo)";
      const description = document.createElement("p");
      description.textContent = touch.description;
      card.append(title, meta, description);
      const activeWeaponEffect = touch.id === "essencia-da-criacao"
        ? (character.activeEcadiaEffects || []).find((effect) =>
            effect.touchId === touch.id && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
          )
        : null;
      if (activeWeaponEffect) {
        const state = document.createElement("p");
        state.className = "resource-rule-note";
        state.textContent = "Arma encantada com dano " + activeWeaponEffect.damageType + " até " +
          new Date(activeWeaponEffect.expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) +
          " · bônus " + (activeWeaponEffect.usedThisTurn ? "já aplicado neste turno" : "aguardando o primeiro acerto do turno") + ".";
        card.append(state);
        if (activeWeaponEffect.usedThisTurn) {
          const reset = document.createElement("button");
          reset.type = "button";
          reset.className = "button button-secondary";
          reset.textContent = "Novo turno · liberar Essência da Criação";
          reset.addEventListener("click", () => updateActiveCharacter((current) => ({
            ...current,
            activeEcadiaEffects: (current.activeEcadiaEffects || []).map((effect) =>
              effect.touchId === touch.id ? { ...effect, usedThisTurn: false } : effect
            )
          }), "Novo turno registrado: Essência da Criação pode causar dano novamente."));
          card.append(reset);
        }
      }

      if (touch.saveAbility) {
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        const abilityLabels = { strength: "Força", dexterity: "Destreza", constitution: "Constituição", intelligence: "Inteligência", wisdom: "Sabedoria", charisma: "Carisma" };
        label.textContent = "Bônus de resistência de " + (abilityLabels[touch.saveAbility] || touch.saveAbility) + " do alvo";
        const input = document.createElement("input");
        input.type = "number";
        input.min = "-20";
        input.max = "30";
        input.step = "1";
        input.value = "0";
        input.inputMode = "numeric";
        label.append(input);
        const hint = document.createElement("small");
        hint.className = "field-hint";
        hint.textContent = "CD da Marca: 11 + proficiência = " + getEcadiaMarkSaveDC(character.level) + ". O atributo de conjuração da classe não é usado.";
        field.append(label, hint);
        card.append(field);
        card._ecadiaSaveModifier = input;
      }

      if (touch.rollType === "damage-buff") {
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.textContent = "Tipo de dano da arma encantada";
        const select = document.createElement("select");
        for (const damageType of ["ácido", "frio", "fogo", "força", "elétrico", "necrótico", "radiante", "trovejante", "veneno", "psíquico"]) {
          const option = document.createElement("option");
          option.value = damageType;
          option.textContent = damageType.charAt(0).toLocaleUpperCase("pt-BR") + damageType.slice(1);
          select.append(option);
        }
        label.append(select);
        field.append(label);
        card.append(field);
        card._ecadiaDamageType = select;
      }

      if (touch.rollType === "dispel") {
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.textContent = "Círculo do efeito mágico";
        const select = document.createElement("select");
        for (let circle = 1; circle <= 9; circle++) {
          const option = document.createElement("option");
          option.value = String(circle);
          option.textContent = circle + "º círculo";
          select.append(option);
        }
        label.append(select);
        field.append(label);
        card.append(field);
        card.dataset.dispelCircle = "true";
        card._ecadiaDispelSelect = select;
      }

      const useButton = document.createElement("button");
      useButton.type = "button";
      useButton.className = "button button-primary";
      useButton.textContent = touch.rollType === "healing" ? "Registrar gatilho e rolar cura" :
        touch.rollType === "damage-buff" ? "Ativar arma por 1 minuto" :
          touch.rollType === "d6-pool" ? "Rolar reserva de d6" :
            touch.rollType === "d4-outcome" ? "Rolar Cara ou Coroa" :
              touch.rollType === "arcane-reserve" ? "Consultar pontos arcanos" :
                touch.rollType === "dispel" ? "Tentar desfazer efeito" :
                  touch.saveAbility ? "Rolar resistência do alvo" : "Ativar Toque";
      useButton.disabled = remaining < 1 || Boolean(activeWeaponEffect);
      useButton.addEventListener("click", () => {
        const active = findCharacter(selectedCharacterId);
        const activeTouch = (catalogs.ecadia || []).find((entry) => entry.id === active?.ecadia?.patronId)
          ?.touches?.find((entry) => entry.id === touch.id);
        if (!active || !activeTouch) return;
        try {
          const nextProfile = spendEcadiaTouch(active.ecadia, activeTouch, active.level);
          let nextCharacter = { ...active, ecadia: nextProfile };
          let message = activeTouch.name + ": ";
          const formula = getEcadiaTouchFormula(activeTouch, active.level);
          if (activeTouch.rollType === "damage-buff") {
            if (!formula) throw new Error("A progressão de dano desta habilidade ainda não está configurada.");
            const damageType = String(card._ecadiaDamageType?.value || "radiante");
            const startedAt = new Date();
            const effect = {
              touchId: activeTouch.id,
              touchName: activeTouch.name,
              damageType,
              startedAt: startedAt.toISOString(),
              expiresAt: new Date(startedAt.getTime() + 60 * 1000).toISOString(),
              usedThisTurn: false,
              ignoreResistance: Number(active.level) >= Number(activeTouch.ignoreResistanceAtLevel || 99)
            };
            nextCharacter = {
              ...nextCharacter,
              activeEcadiaEffects: [
                ...(nextCharacter.activeEcadiaEffects || []).filter((entry) => entry.touchId !== activeTouch.id),
                effect
              ]
            };
            message += "arma encantada por 1 minuto. O primeiro ataque com arma que acertar em cada turno causa " +
              formula + " de dano " + damageType + (active.level >= Number(activeTouch.ignoreResistanceAtLevel || 99)
                ? ", ignorando resistência (não imunidade)." : ".") +
              " O dado será rolado automaticamente no primeiro acerto; críticos dobram os dados.";
          } else if (activeTouch.saveAbility) {
            const saveModifier = Number(card._ecadiaSaveModifier?.value);
            if (!Number.isInteger(saveModifier) || saveModifier < -20 || saveModifier > 30) {
              throw new Error("Informe um bônus de resistência válido para o alvo, entre −20 e +30.");
            }
            const dc = getEcadiaMarkSaveDC(active.level);
            const savingThrow = rollD20Test({ modifier: saveModifier, dc });
            const abilityLabels = { strength: "Força", dexterity: "Destreza", constitution: "Constituição", intelligence: "Inteligência", wisdom: "Sabedoria", charisma: "Carisma" };
            message += "resistência de " + (abilityLabels[activeTouch.saveAbility] || activeTouch.saveAbility) +
              " do alvo: d20 [" + savingThrow.rolls.join(", ") + "] + " + saveModifier + " = " +
              savingThrow.total + " contra CD " + dc + " (8 + proficiência): " +
              (savingThrow.success ? "SUCESSO — o alvo resiste." : "FALHA — o elo é estabelecido.");
            if (!savingThrow.success && activeTouch.concentration) {
              nextCharacter = {
                ...nextCharacter,
                concentration: {
                  spellId: "ecadia-" + activeTouch.id,
                  spellName: activeTouch.name,
                  duration: activeTouch.duration || "até terminar",
                  targetName: "",
                  startedAt: new Date().toISOString()
                }
              };
              message += " Você está concentrando neste efeito.";
            }
          } else if (activeTouch.rollType === "healing") {
            const rollSpec = getEcadiaTouchRoll(activeTouch, active.level);
            if (!rollSpec) throw new Error("A progressão de cura desta habilidade ainda não está configurada.");
            const roll = rollDamageFormula(rollSpec.formula, { modifier: rollSpec.modifier });
            message += "cura " + formatEcadiaDiceResult(roll) + ".";
            const before = Math.max(0, Number(active.currentHp || 0));
            const maximumHp = Number.isInteger(active.maxHp) ? active.maxHp : before + roll.total;
            const after = Math.min(maximumHp, before + roll.total);
            nextCharacter = { ...nextCharacter, currentHp: after };
            message += " PV recuperados: " + (after - before) + " (" + before + " → " + after + ").";
          } else if (activeTouch.rollType === "d6-pool") {
            const pool = rollDice({ count: getProficiencyBonus(active.level), sides: 6 });
            message += "reserva de " + pool.count + "d6: [" + pool.rolls.join(", ") + "] = " + pool.total +
              ". Distribua no máximo um dado por criatura escolhida.";
          } else if (activeTouch.rollType === "d4-outcome") {
            const die = rollDice({ count: 1, sides: 4 });
            message += "d4 = " + die.total + " — " + ([2, 4].includes(die.total) ? "sucesso" : "fracasso") + ".";
          } else if (activeTouch.rollType === "dispel") {
            const circle = Number(card._ecadiaDispelSelect?.value || 1);
            const band = (activeTouch.dispelProgression || []).find((entry) => active.level <= entry.maxLevel);
            if (!band || circle > band.attempt) {
              throw new Error("Este efeito está acima do círculo que sua Marca consegue tentar encerrar.");
            }
            if (circle <= band.automatic) {
              message += "efeito de " + circle + "º círculo encerrado automaticamente.";
            } else {
              const dc = 10 + circle;
              const test = rollD20Test({ modifier: getProficiencyBonus(active.level), dc });
              message += "teste 1d20 [" + test.rolls.join(", ") + "] + " + test.modifier + " = " +
                test.total + " contra CD " + dc + ": " + (test.success ? "efeito encerrado" : "efeito não encerrado") + ".";
            }
          } else if (activeTouch.rollType === "arcane-reserve") {
            const points = getEcadiaProgressionValue(activeTouch.pointsByLevel, active.level);
            message += "você dispõe de " + points + " pontos arcanos para distribuir após o descanso longo. " +
              "O custo de cada espaço é igual ao seu círculo, até 8º; não cria espaços de 9º círculo.";
          } else {
            message += "Toque ativado. Consulte as condições, alcance, duração e efeitos descritos no cartão.";
          }
          if (!persistCharacter(nextCharacter)) return;
          game.ecadiaStatus.textContent = message;
          game.ecadiaStatus.className = "result-line";
        } catch (error) {
          game.ecadiaStatus.textContent = error.message || "Não foi possível ativar este Toque.";
          game.ecadiaStatus.className = "result-line error";
        }
      });
      card.append(useButton);
      game.ecadiaGiftList.append(card);
    }

    if (!marked) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = characterAccessGranted
        ? "Este personagem ainda não está marcado. Use a configuração do Mestre para conceder uma Marca."
        : "Nenhuma dádiva de Ecádia foi concedida a este personagem.";
      game.ecadiaGiftList.append(empty);
    }

    for (const gift of (marked ? (profile.gifts || []) : [])) {
      const card = document.createElement("article");
      card.className = "ecadia-gift-card";
      const title = document.createElement("strong");
      title.textContent = gift.name || "Dádiva sem nome";
      const meta = document.createElement("small");
      meta.className = "ecadia-gift-meta";
      const max = Math.max(0, Number(gift.usesMax || 0));
      const remaining = max === 0 ? null : Math.max(0, Number(gift.usesRemaining ?? max));
      const recoveryLabels = {
        short: "descanso curto",
        long: "descanso longo",
        "short-or-long": "descanso curto ou longo",
        never: "sem recuperação automática"
      };
      meta.textContent = (max === 0 ? "À vontade" : remaining + " / " + max + " usos") +
        " · " + (recoveryLabels[gift.recovery] || "recuperação não definida");
      card.append(title, meta);
      if (gift.description) {
        const description = document.createElement("p");
        description.textContent = gift.description;
        card.append(description);
      }
      const actionRow = document.createElement("div");
      actionRow.className = "ecadia-gift-actions";
      let targetACInput = null;
      if (gift.action === "attack") {
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.textContent = "CA do alvo";
        targetACInput = document.createElement("input");
        targetACInput.type = "number";
        targetACInput.min = "0";
        targetACInput.max = "100";
        targetACInput.placeholder = "Ex.: 15";
        label.append(targetACInput);
        field.append(label);
        actionRow.append(field);
      }
      const useButton = document.createElement("button");
      useButton.type = "button";
      useButton.className = "button button-primary";
      useButton.textContent = gift.action === "attack" ? "Rolar ataque e dano" :
        gift.action === "damage" ? "Rolar dano" :
          gift.action === "healing" ? "Rolar cura" : "Ativar dádiva";
      useButton.disabled = max > 0 && remaining < 1;
      useButton.addEventListener("click", () => {
        const active = findCharacter(selectedCharacterId);
        const activeGift = active?.ecadia?.gifts?.find((entry) => entry.id === gift.id);
        if (!active || !activeGift) return;
        try {
          const abilityModifier = getAbilityModifier(Number(active.abilityScores?.[activeGift.ability] ?? 10));
          let message = activeGift.name + ": ";
          if (activeGift.action === "attack") {
            const acText = targetACInput?.value.trim() || "";
            const ac = acText === "" ? null : Number(acText);
            if (!Number.isInteger(ac) || ac < 0 || ac > 100) {
              throw new Error("Informe a CA do alvo, de 0 a 100, para rolar o ataque.");
            }
            const attackBonus = abilityModifier +
              (activeGift.proficient ? Number(active.proficiencyBonus || getProficiencyBonus(active.level)) : 0);
            const attack = rollAttack({ attackBonus, targetAC: ac, mode: getRollMode() });
            message += "d20 [" + attack.rolls.join(", ") + "] " +
              (attackBonus >= 0 ? "+ " : "− ") + Math.abs(attackBonus) + " = " + attack.total +
              " contra CA " + ac + ": " + (attack.hit ? (attack.critical ? "ACERTO CRÍTICO" : "ACERTO") : "ERRO") + ".";
            if (attack.hit) {
              const damage = rollDamageFormula(activeGift.formula, { modifier: abilityModifier, critical: attack.critical });
              message += " Dano " + activeGift.damageType + ": " + formatEcadiaDiceResult(damage) + ".";
            }
          } else if (activeGift.action === "damage" || activeGift.action === "healing") {
            const roll = rollDamageFormula(activeGift.formula, { modifier: abilityModifier });
            message += (activeGift.action === "healing" ? "cura" : "dano " + (activeGift.damageType || "não especificado")) +
              ": " + formatEcadiaDiceResult(roll) + ".";
            if (activeGift.action === "healing") message += " Aplique o resultado ao alvo da dádiva.";
          } else {
            message += activeGift.description || "Efeito ativado.";
          }
          const nextProfile = spendEcadiaGift(active.ecadia, activeGift.id);
          if (!persistCharacter({ ...active, ecadia: nextProfile })) return;
          game.ecadiaStatus.textContent = message;
          game.ecadiaStatus.className = "result-line";
        } catch (error) {
          game.ecadiaStatus.textContent = error.message || "Não foi possível ativar esta dádiva.";
          game.ecadiaStatus.className = "result-line error";
        }
      });
      actionRow.append(useButton);
      card.append(actionRow);

      if (characterAccessGranted) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "delete-button";
        remove.textContent = "Remover dádiva";
        remove.addEventListener("click", () => {
          if (!isEcadiaAccessGranted(findCharacter(selectedCharacterId))) return;
          const active = findCharacter(selectedCharacterId);
          if (!active) return;
          const nextProfile = { ...(active.ecadia || {}), gifts: (active.ecadia?.gifts || []).filter((entry) => entry.id !== gift.id) };
          persistCharacter({ ...active, ecadia: nextProfile });
          game.ecadiaStatus.textContent = "Dádiva removida deste personagem.";
          game.ecadiaStatus.className = "result-line";
        });
        card.append(remove);
      }
      game.ecadiaGiftList.append(card);
    }
  }

  function renderGame() {
    const character = findCharacter(selectedCharacterId);
    if (!isEcadiaAccessGranted(character) && activeGameTab === "ecadia") setGameTab("home");
    if (!character) {
      game.empty.hidden = false;
      game.dashboard.hidden = true;
      game.ecadiaNav.hidden = true;
      return;
    }
    game.empty.hidden = true;
    game.dashboard.hidden = false;
    game.name.textContent = character.name;
    const ancestry = character.subraceName ? `${character.raceName} · ${character.subraceName}` : (character.raceName || "Raça não definida");
    const classSummary = character.subclassName ? `${character.className} · ${character.subclassName}` : (character.className || "Classe não definida");
    const backgroundSummary = character.backgroundName ? ` · ${character.backgroundName}` : "";
    game.summary.textContent = `Nível ${character.level} · ${ancestry} · ${classSummary}${backgroundSummary}`;
    renderCharacterSkillBonuses(character);
    renderAbilityTestControls(character);
    renderGameRacialFeatures(character);
    renderGameFeatureLibrary(character);
    renderResourceTracker(character);
    renderEcadia(character);
    renderAttackProfile(character);
    renderConcentration(character);
    game.currentHp.textContent = Number.isInteger(character.currentHp) ? String(character.currentHp) : "—";
    game.maxHp.textContent = Number.isInteger(character.maxHp) ? String(character.maxHp) : "PV máx. não definido";
    game.hpInput.value = Number.isInteger(character.currentHp) ? String(character.currentHp) : "";
    game.hpInput.max = Number.isInteger(character.maxHp) ? String(character.maxHp) : "9999";
    game.temporaryHp.textContent = String(Math.max(0, Number(character.temporaryHp || 0)));
    game.temporaryHpInput.value = String(Math.max(0, Number(character.temporaryHp || 0)));

    const hitDice = getHitDiceState(character);
    game.hitDice.textContent = `${hitDice.available} / ${hitDice.total}`;
    game.hitDiceNote.textContent = !hitDice.die
      ? "O dado de vida será exibido automaticamente quando uma classe com dado cadastrado for selecionada."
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
    renderSpellCasting(character);
    updateSpellSlotOptions();
    renderGameEquipment(character);
    setGameTab(activeGameTab);
    setSpellView(activeSpellView);
  }

  editModeButton.addEventListener("click", () => setMode("edit"));
  playModeButton.addEventListener("click", () => setMode("play"));
  cancelEditButton.addEventListener("click", resetEditor);
  classSelect.addEventListener("change", () => {
    updateClassChoiceSelection();
    subclassSelect.value = "";
    advancementChoices = {};
    subclassFeatureChoices = {};
    skillSelections.classSkills = [];
    skillSelections.expertise = {};
    skillSelections.subclassSkills = {};
    skillSelections.subclassLanguages = {};
    skillSelections.subclassTools = {};
    classEquipmentSelections = {};
    spellSelectionDraft = { cantripIds: [], knownSpellIds: [], preparedSpellIds: [], spellbookSpellIds: [] };
    mysticArcanumDraft = {};
    renderClassProgression(false);
    updateHitDieFromClass();
    renderSkillChoices();
    updateDerivedStats();
    syncClassStartingEquipmentDraft();
    syncBackgroundEquipmentDraft();
    renderEquipmentEditor();
  });
  subclassSelect.addEventListener("change", () => {
    spellSelectionDraft = { cantripIds: [], knownSpellIds: [], preparedSpellIds: [], spellbookSpellIds: [] };
    renderClassProgression(true);
    renderSkillChoices();
    updateDerivedStats();
    syncClassStartingEquipmentDraft();
    renderEquipmentEditor();
  });
  raceSelect.addEventListener("change", () => {
    const permitted = getEcadiaPatronsForCharacter({ raceId: raceSelect.value }, catalogs.ecadia || []);
    if (ecadiaDraft.patronId && !permitted.some((entry) => entry.id === ecadiaDraft.patronId)) {
      ecadiaDraft = { ...ecadiaDraft, patronId: "", selectedTouchIds: [] };
    }
    renderEditorEcadia();
    updateSubraceOptions();
    skillSelections.raceSkills = [];
    raceFeatureChoices = {};
    renderRacialBonusControls();
    renderRacialFeatures();
    renderSkillChoices();
    updateDerivedStats();
    renderEquipmentEditor();
  });
  subraceSelect.addEventListener("change", () => {
    raceFeatureChoices = {};
    renderRacialBonusControls();
    renderRacialFeatures();
    renderSkillChoices();
    updateDerivedStats();
    renderEquipmentEditor();
  });
  backgroundSelect.addEventListener("change", () => {
    renderSkillChoices();
    backgroundGoldBonus = 0;
    syncBackgroundEquipmentDraft();
    renderEquipmentEditor();
  });
  racialModeSelect.addEventListener("change", () => {
    renderRacialBonusControls();
    updateDerivedStats();
    renderEquipmentEditor();
  });
  equipmentStartMode.addEventListener("change", () => {
    equipmentStartMode.value = "gold";
    backgroundGoldBonus = 0;
    renderEquipmentEditor();
  });
  shopGoldAddButton.addEventListener("click", addShopGold);
  rollStartingGoldButton.addEventListener("click", rollClassStartingGold);
  for (const control of [equipmentCategoryFilter, equipmentRarityFilter]) {
    control.addEventListener("change", renderEquipmentCatalogPicker);
  }
  equipmentOnlyProficient.addEventListener("change", renderEquipmentCatalogPicker);
  equipmentItemSelect.addEventListener("change", renderEquipmentCatalogPicker);
  equipmentSearch.addEventListener("input", renderEquipmentCatalogPicker);

  addStartingArmorButton.addEventListener("click", () => {
    const item = getEquipmentItem(startingArmorSelect.value);
    if (!item) return;
    try {
      const existing = equipmentDraft.find((entry) => entry.itemId === item.id);
      if (existing) {
        equipmentDraft = equipInventoryItem({ inventory: equipmentDraft }, existing.instanceId, catalogs.equipment).inventory;
        renderEquipmentEditor();
      } else {
        addEquipmentToDraft(item, 1, null, "player");
        const added = equipmentDraft[equipmentDraft.length - 1];
        equipmentDraft = equipInventoryItem({ inventory: equipmentDraft }, added.instanceId, catalogs.equipment).inventory;
        renderEquipmentEditor();
      }
    } catch (error) {
      feedback.textContent = error.message || "Não foi possível equipar esta armadura.";
      feedback.className = "feedback error";
    }
  });
  addStartingShieldButton.addEventListener("click", () => {
    const item = getEquipmentItem(startingShieldSelect.value);
    if (!item) return;
    try {
      const existing = equipmentDraft.find((entry) => entry.itemId === item.id);
      if (existing) {
        equipmentDraft = equipInventoryItem({ inventory: equipmentDraft }, existing.instanceId, catalogs.equipment).inventory;
        renderEquipmentEditor();
      } else {
        addEquipmentToDraft(item, 1, null, "player");
        const added = equipmentDraft[equipmentDraft.length - 1];
        equipmentDraft = equipInventoryItem({ inventory: equipmentDraft }, added.instanceId, catalogs.equipment).inventory;
        renderEquipmentEditor();
      }
    } catch (error) {
      feedback.textContent = error.message || "Não foi possível equipar este escudo.";
      feedback.className = "feedback error";
    }
  });
  addEquipmentButton.addEventListener("click", () => {
    const item = getEquipmentItem(equipmentItemSelect.value);
    if (!item) {
      feedback.textContent = "Selecione um item do catálogo.";
      feedback.className = "feedback error";
      return;
    }
    try {
      const enteredPrice = equipmentItemPriceOverride.value.trim();
      const priceOverride = enteredPrice === "" ? null : Number(enteredPrice);
      if (priceOverride !== null && (!Number.isFinite(priceOverride) || priceOverride < 0)) {
        throw new Error("Informe um preço válido em PO.");
      }
      addEquipmentToDraft(item, Number(equipmentItemQuantity.value), equipmentContainerSelect.value || null, "player", priceOverride);
      equipmentItemPriceOverride.value = "";
      feedback.textContent = item.name + " adicionado ao inventário.";
      feedback.className = "feedback";
    } catch (error) {
      feedback.textContent = error.message || "Não foi possível adicionar o item.";
      feedback.className = "feedback error";
    }
  });
  addCustomEquipmentButton.addEventListener("click", () => {
    const name = customEquipmentName.value.trim();
    const weight = Number(customEquipmentWeight.value);
    const volumeFt3 = Number(customEquipmentVolume.value);
    const priceGp = Number(customEquipmentPrice.value);
    if (!name || !Number.isFinite(weight) || weight < 0 || !Number.isFinite(volumeFt3) || volumeFt3 < 0 || !Number.isFinite(priceGp) || priceGp < 0) {
      feedback.textContent = "Informe nome, peso e valor válidos para o item personalizado.";
      feedback.className = "feedback error";
      return;
    }
    const item = {
      id: "custom-" + createId(),
      name,
      category: "magic-item",
      weight,
      volumeFt3,
      priceGp,
      rarity: customEquipmentRarity.value,
      magic: customEquipmentRarity.value !== "mundane",
      equipmentSlot: customEquipmentSlot.value,
      acBonus: Number(customEquipmentACBonus.value || 0),
      attunement: customEquipmentAttunement.checked,
      source: "Homebrew / campanha"
    };
    try {
      addEquipmentToDraft(item);
      customEquipmentName.value = "";
      feedback.textContent = "Item personalizado adicionado.";
      feedback.className = "feedback";
    } catch (error) {
      feedback.textContent = error.message || "Não foi possível adicionar o item personalizado.";
      feedback.className = "feedback error";
    }
  });
  game.encumbranceToggle.addEventListener("change", () => {
    useVariantEncumbrance = game.encumbranceToggle.checked;
    const character = findCharacter(selectedCharacterId);
    if (character) renderGameEquipment(character);
  });
  game.shopSearch.addEventListener("input", () => {
    const character = findCharacter(selectedCharacterId);
    if (character) renderGameShopPicker(character);
  });
  for (const control of [game.shopCategory, game.shopFamily, game.shopRarity]) {
    control.addEventListener("change", () => {
      const character = findCharacter(selectedCharacterId);
      if (character) renderGameShopPicker(character);
    });
  }
  game.shopUsableOnly.addEventListener("change", () => {
    const character = findCharacter(selectedCharacterId);
    if (character) renderGameShopPicker(character);
  });
  for (const control of [game.shopItemSelect, game.shopQuantity, game.shopPriceOverride]) {
    control.addEventListener(control === game.shopItemSelect ? "change" : "input", () => updateGameShopSummary());
  }
  game.shopBuy.addEventListener("click", buyGameItem);
  game.goldAdd.addEventListener("click", addEarnedGold);
  game.saleRate.addEventListener("change", () => {
    const character = findCharacter(selectedCharacterId);
    if (character) renderGameEquipment(character);
  });

  for (const button of editorStepButtons) {
    button.addEventListener("click", () => setEditorStep(button.dataset.editorStep));
  }
  editorPreviousStep.addEventListener("click", () => {
    const visibleSteps = getVisibleEditorSteps();
    const index = visibleSteps.findIndex((step) => step.id === activeEditorStep);
    if (index > 0) setEditorStep(visibleSteps[index - 1].id);
  });
  editorNextStep.addEventListener("click", () => {
    const visibleSteps = getVisibleEditorSteps();
    const index = visibleSteps.findIndex((step) => step.id === activeEditorStep);
    if (index >= 0 && index < visibleSteps.length - 1) setEditorStep(visibleSteps[index + 1].id);
  });
  for (const button of gameTabButtons) {
    button.addEventListener("click", () => setGameTab(button.dataset.gameTab));
  }
  for (const button of spellViewButtons) {
    button.addEventListener("click", () => setSpellView(button.dataset.spellView));
  }
  game.quickDice.addEventListener("click", () => {
    setGameTab("combat");
    game.diceDisclosure.open = true;
    document.querySelector("#game-dice-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  game.spellSelect.addEventListener("change", () => {
    game.spellRitual.checked = false;
    const activeCharacter = findCharacter(selectedCharacterId);
    const selectedSpell = catalogs.spells.find((entry) => entry.id === game.spellSelect.value);
    const isRacial = Boolean(activeCharacter && getCharacterRacialSpellIds(activeCharacter).includes(selectedSpell?.id));
    const activeStats = activeCharacter && (isRacial
      ? getRacialSpellcastingStats(activeCharacter)
      : getSpellcastingStats(activeCharacter,
          catalogs.classes.find((entry) => entry.id === activeCharacter.classId),
          catalogs.subclasses.find((entry) => entry.id === activeCharacter.subclassId)));
    if (activeStats) {
      game.spellSelect.dataset.saveDc = String(activeStats.saveDc);
      game.spellSelect.dataset.attackBonus = String(activeStats.attackBonus);
      game.spellSelect.dataset.spellcastingModifier = String(activeStats.modifier);
    }
    renderSpellDetails();
    updateSpellSlotOptions();
  });
  game.spellSlotSelect.addEventListener("change", renderSpellDetails);
  game.spellRitual.addEventListener("change", updateSpellSlotOptions);
  game.spellSearch.addEventListener("input", () => {
    const character = findCharacter(selectedCharacterId);
    if (character) renderSpellManagement(character);
  });
  game.spellLevelFilter.addEventListener("change", renderSpellOptions);
  game.spellSchoolFilter.addEventListener("change", renderSpellOptions);
  game.spellCast.addEventListener("click", castSelectedSpell);
  game.attackWeaponSelect.addEventListener("change", () => {
    const character=findCharacter(selectedCharacterId);
    if(!character) return;
    const profile=getAttackProfile();
    updateActiveCharacter(active=>({...active,attackProfile:profile}),profile.itemInstanceId?"Arma equipada selecionada para combate.":"Ataque manual selecionado.");
  });
  game.attackHandMode.addEventListener("change", () => {
    const character=findCharacter(selectedCharacterId);
    if(!character || !game.attackWeaponSelect.value) return;
    const profile=getAttackProfile();
    updateActiveCharacter(active=>({...active,attackProfile:profile}),"Empunhadura da arma atualizada.");
  });
  game.attackRoll.addEventListener("click", performWeaponAttack);
  game.damageRoll.addEventListener("click", rollLastAttackDamage);
  game.applyDamage.addEventListener("click", applyDamageToActiveCharacter);
  game.applyHealing.addEventListener("click", applyHealingToActiveCharacter);
  game.endConcentration.addEventListener("click", () => updateActiveCharacter((character) => ({ ...character, concentration: null }), "Concentração encerrada."));
  game.deathSave.addEventListener("click", rollDeathSave);
  game.select.addEventListener("change", () => {
    selectedCharacterId = game.select.value || null;
    lastWeaponAttack = null;
    renderGame();
  });
  game.editButton.addEventListener("click", () => {
    if (selectedCharacterId) beginEdit(selectedCharacterId);
  });

  game.ecadiaMasterAccess.addEventListener("click", async () => {
    if (playView.hidden) {
      if (ecadiaDraftAccessGranted) {
        setEditorStep("ecadia");
        return;
      }
      const code = window.prompt("Código de acesso do Mestre para este personagem:");
      if (!code) return;
      try {
        if (!(await isEcadiaMasterCodeValid(code))) {
          window.alert("Código incorreto. A Marca de Ecádia continua bloqueada para este personagem.");
          return;
        }
        ecadiaDraftAccessGranted = true;
        renderEditorEcadia();
        setEditorStep("ecadia");
        feedback.textContent = "Ecádia liberada somente para esta ficha. Salve o personagem para registrar a autorização.";
        feedback.className = "feedback";
      } catch (error) {
        window.alert("Não foi possível validar o código neste navegador.");
      }
      return;
    }

    const character = findCharacter(selectedCharacterId);
    if (!character) {
      window.alert("Selecione um personagem salvo antes de liberar o acesso a Ecádia.");
      return;
    }
    if (isEcadiaAccessGranted(character)) {
      setGameTab("ecadia");
      game.ecadiaMasterControls.open = true;
      return;
    }
    const code = window.prompt("Código de acesso do Mestre para " + character.name + ":");
    if (!code) return;
    try {
      if (!(await isEcadiaMasterCodeValid(code))) {
        window.alert("Código incorreto. Ecádia continua bloqueada para " + character.name + ".");
        return;
      }
      const updated = {
        ...character,
        ecadia: { ...(character.ecadia || {}), accessGranted: true }
      };
      if (!persistCharacter(updated)) return;
      setGameTab("ecadia");
      game.ecadiaMasterControls.open = true;
      game.ecadiaStatus.textContent = "Acesso a Ecádia liberado somente para " + character.name + ". Cada personagem precisa de sua própria autorização.";
      game.ecadiaStatus.className = "result-line";
    } catch (error) {
      window.alert("Não foi possível validar o código neste navegador.");
    }
  });

  game.ecadiaMasterLock.addEventListener("click", () => {
    const character = findCharacter(selectedCharacterId);
    if (!isEcadiaAccessGranted(character)) return;
    game.ecadiaMasterControls.open = false;
    if (!persistCharacter({
      ...character,
      ecadia: { ...(character.ecadia || {}), accessGranted: false }
    })) return;
    if (editingCharacterId === character.id) {
      ecadiaDraftAccessGranted = false;
      renderEditorEcadia();
      setEditorStep(activeEditorStep === "ecadia" ? "identity" : activeEditorStep, false);
    }
    setGameTab("home");
    game.restResult.textContent = "Ecádia foi bloqueada somente para " + character.name + ". Os demais personagens mantêm suas próprias autorizações.";
    game.restResult.className = "result-line";
  });

  game.ecadiaSaveMark.addEventListener("click", () => {
    if (!isEcadiaAccessGranted(findCharacter(selectedCharacterId))) {
      game.ecadiaStatus.textContent = "Valide o código do Mestre para este personagem antes de conceder ou alterar Marcas.";
      game.ecadiaStatus.className = "result-line error";
      return;
    }
    const character = findCharacter(selectedCharacterId);
    if (!character) return;
    const patron = (catalogs.ecadia || []).find((entry) => entry.id === game.ecadiaPatron.value);
    const allowed = getEcadiaPatronsForCharacter(character, catalogs.ecadia || []);
    if (!patron || !allowed.some((entry) => entry.id === patron.id)) {
      game.ecadiaStatus.textContent = character.raceId === "tiefling"
        ? "Tieflings só podem receber uma Marca de um dos quatro Arcanjos Caídos."
        : "Escolha uma das divindades de Ecádia para conceder a Marca.";
      game.ecadiaStatus.className = "result-line error";
      return;
    }
    const touchLevel = String(game.ecadiaTouch.value || "1");
    updateActiveCharacter((active) => ({
      ...active,
      ecadia: {
        ...(active.ecadia || {}),
        marked: true,
        patronId: patron.id,
        patronName: patron.name,
        patronType: patron.type,
        touchLevel,
        touchName: touchLevel + "º Toque",
        gifts: Array.isArray(active.ecadia?.gifts) ? active.ecadia.gifts : []
      }
    }), "Marca de Ecádia concedida / atualizada.");
    game.ecadiaStatus.textContent = "Marca de " + getEcadiaPatronDisplayName(patron) + " · " + touchLevel + "º Toque registrada em " + character.name + ".";
    game.ecadiaStatus.className = "result-line";
    setGameTab("ecadia");
  });

  game.ecadiaRemoveMark.addEventListener("click", () => {
    if (!isEcadiaAccessGranted(findCharacter(selectedCharacterId))) {
      game.ecadiaStatus.textContent = "Valide o código do Mestre para este personagem antes de revogar a Marca.";
      game.ecadiaStatus.className = "result-line error";
      return;
    }
    const character = findCharacter(selectedCharacterId);
    if (!character?.ecadia?.marked) return;
    updateActiveCharacter((active) => ({
      ...active,
      ecadia: { ...(active.ecadia || {}), marked: false }
    }), "A Marca de Ecádia foi revogada. As dádivas cadastradas foram preservadas.");
    game.ecadiaStatus.textContent = "A Marca foi revogada; as dádivas continuam salvas, mas não ficam disponíveis para uso.";
    game.ecadiaStatus.className = "result-line";
    setGameTab(isEcadiaAccessGranted(findCharacter(selectedCharacterId)) ? "ecadia" : "home");
  });

  game.ecadiaAddGift.addEventListener("click", () => {
    const character = findCharacter(selectedCharacterId);
    if (!isEcadiaAccessGranted(character)) {
      game.ecadiaStatus.textContent = "Valide o código do Mestre para este personagem antes de cadastrar dádivas.";
      game.ecadiaStatus.className = "result-line error";
      return;
    }
    if (!character?.ecadia?.marked) {
      game.ecadiaStatus.textContent = "Conceda primeiro uma Marca ao personagem.";
      game.ecadiaStatus.className = "result-line error";
      return;
    }
    try {
      const gift = createEcadiaGift({
        id: createId(),
        name: game.ecadiaGiftName.value,
        description: game.ecadiaGiftDescription.value,
        action: game.ecadiaGiftAction.value,
        ability: game.ecadiaGiftAbility.value,
        formula: game.ecadiaGiftFormula.value,
        damageType: game.ecadiaGiftDamageType.value,
        proficient: game.ecadiaGiftProficient.checked,
        usesMax: Number(game.ecadiaGiftUses.value),
        recovery: game.ecadiaGiftRecovery.value
      });
      updateActiveCharacter((active) => ({
        ...active,
        ecadia: { ...(active.ecadia || {}), gifts: [...(active.ecadia?.gifts || []), gift] }
      }), "Dádiva adicionada à ficha.");
      game.ecadiaGiftName.value = "";
      game.ecadiaGiftDescription.value = "";
      game.ecadiaGiftFormula.value = "";
      game.ecadiaGiftUses.value = "1";
      game.ecadiaStatus.textContent = "A dádiva " + gift.name + " foi adicionada a " + character.name + ".";
      game.ecadiaStatus.className = "result-line";
      setGameTab("ecadia");
      game.ecadiaMasterControls.open = true;
    } catch (error) {
      game.ecadiaStatus.textContent = error.message || "Não foi possível cadastrar a dádiva.";
      game.ecadiaStatus.className = "result-line error";
    }
  });



  document.querySelectorAll(".ability-adjust").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.abilityId;
      const direction = Number(button.dataset.step);
      const current = Number(abilityInputs[id].value);
      const next = current + direction;
      if (next < 8 || next > 15) return;
      const candidate = { ...getBaseAbilityScores(), [id]: next };
      if (getPointBuyRemaining(candidate) < 0) {
        feedback.textContent = "Você não tem pontos suficientes para aumentar esse atributo.";
        feedback.className = "feedback error";
        return;
      }
      abilityInputs[id].value = String(next);
      feedback.textContent = "";
      feedback.className = "feedback";
      updateDerivedStats();
      renderEquipmentEditor();
    });
  });
  editorSpellSearch.addEventListener("input", renderEditorSpellSelection);
  levelInput.addEventListener("input", () => {
    renderClassProgression(true);
    renderRacialFeatures();
    renderSkillChoices();
    updateDerivedStats();
  });
  ecadiaEditorPatron.addEventListener("change", () => {
    ecadiaDraft = { ...ecadiaDraft, patronId: ecadiaEditorPatron.value, selectedTouchIds: [] };
    renderEditorEcadia();
  });
  ecadiaEditorLevel.addEventListener("change", () => {
    const markLevel = String(Math.max(1, Math.min(5, Number(ecadiaEditorLevel.value) || 1)));
    ecadiaDraft = {
      ...ecadiaDraft,
      markLevel,
      selectedTouchIds: ecadiaDraft.selectedTouchIds.slice(0, Number(markLevel))
    };
    renderEditorEcadia();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const level = Number(levelInput.value);
    const race = catalogs.races.find((entry) => entry.id === raceSelect.value);
    const raceSubraces = race ? getSubracesForRace(race, catalogs.subraces) : [];
    const selectedSubrace = raceSubraces.find((entry) => entry.id === subraceSelect.value);
    const characterClass = catalogs.classes.find((entry) => entry.id === classSelect.value);
    const background = getSelectedBackground();
    const selectedSubclass = catalogs.subclasses.find((entry) => entry.id === subclassSelect.value && entry.classId === characterClass?.id) || null;
    const baseAbilityScores = getBaseAbilityScores();
    const pointValidation = validatePointBuyScores(baseAbilityScores);
    const racialMode = racialModeSelect.value;
    const racialResult = resolveRacialAbilityBonuses(race, selectedSubrace, racialMode, racialAllocations);
    const racialScores = racialResult.valid
      ? applyRacialAbilityBonuses(baseAbilityScores, racialResult.bonuses)
      : baseAbilityScores;
    const levelBonuses = getLevelUpAbilityBonuses(level);
    const abilityScores = Object.fromEntries(ABILITIES.map(({ id }) => [id, Number(racialScores[id]) + Number(levelBonuses[id] || 0)]));
    const finalScoreValidation = validateFinalAbilityScores(abilityScores);
    const asiChoices = getAvailableClassChoices(characterClass, level)
      .filter((choice) => choice.type === "ability-score-improvement");
    const incompleteClassChoice = getAvailableClassChoices(characterClass, level).find((choice) =>
      choice.type === "feature-choice" && choice.required !== false && !advancementChoices[choice.unlockedAtLevel]?.featureChoices?.[choice.id]
    );
    const invocationCatalog = catalogs.features.filter((entry) => entry.featureType === "warlock-invocation");
    const invocationValidation = characterClass?.id === "warlock"
      ? validateWarlockInvocationSelections(characterClass, level, advancementChoices, invocationCatalog, {
          pactBoon: advancementChoices[3]?.featureChoices?.["warlock-pact-boon"] || "",
          selectedSpellIds: [
            ...(spellSelectionDraft.cantripIds || []),
            ...(spellSelectionDraft.knownSpellIds || []),
            ...(spellSelectionDraft.preparedSpellIds || []),
            ...(spellSelectionDraft.spellbookSpellIds || [])
          ],
          subclassIds: selectedSubclass?.id ? [selectedSubclass.id] : []
        })
      : { valid: true, errors: [] };
    const incompleteInvocationChoice = invocationValidation.valid ? null : invocationValidation.errors[0];
    const metamagicValidation = characterClass?.id === "sorcerer"
      ? validateMetamagicSelections(characterClass, level, advancementChoices)
      : { valid:true, errors:[] };
    const incompleteMetamagicChoice = metamagicValidation.valid ? null : metamagicValidation.errors[0];
    const infusionValidation = characterClass?.id === "artificer"
      ? validateInfusionSelections(level,advancementChoices,catalogs.infusions||[])
      : {valid:true,errors:[]};
    const incompleteInfusionChoice = infusionValidation.valid ? null : infusionValidation.errors[0];
    const existingStoredItem = findCharacter(editingCharacterId)?.spellStoringItem || {};
    const spellStoringDraft = advancementChoices[11]?.spellStoring || existingStoredItem;
    const hasSpellStoringDraft = Boolean(spellStoringDraft.itemInstanceId || spellStoringDraft.spellId);
    const spellStoringItem = equipmentDraft.find(entry=>entry.instanceId===spellStoringDraft.itemInstanceId);
    const spellStoringSpell = catalogs.spells.find(entry=>entry.id===spellStoringDraft.spellId);
    const spellStoringError = characterClass?.id==="artificer" && level>=11 && hasSpellStoringDraft
      ? validateSpellStoringChoice(spellStoringSpell,spellStoringItem,level)
      : "";
    const incompleteSpellStoring = Boolean(spellStoringError);
    const incompleteSubclassFeatureChoice = getUnlockedSubclassFeatures(selectedSubclass, level, catalogs.features)
      .flatMap((feature) => (feature.choices || []).map((choice) => ({ feature, choice })))
      .find(({ feature, choice }) => (choice.availableFromLevel || choice.level || feature.level || 1) <= level && choice.required !== false && !subclassFeatureChoices[feature.id + ":" + choice.id]);
    const incompleteBonusCantripChoice = (selectedSubclass?.bonusCantripChoices || [])
      .filter((choice) => Number(choice.level || 1) <= level && choice.required !== false)
      .find((choice) => {
        const selected = subclassFeatureChoices["bonus-cantrip:" + choice.id];
        return (Array.isArray(selected) ? selected.length : selected ? 1 : 0) !== Number(choice.count || 1);
      });
    const incompleteExpertise = (characterClass?.expertiseChoices || []).find((milestone) =>
      milestone.level <= level && (skillSelections.expertise?.[milestone.id] || []).length !== milestone.count
    );
    const activeSubclassSkillChoices = (selectedSubclass?.skillChoices || []).filter((choice) => (choice.level || 1) <= level);
    const incompleteSubclassSkillChoice = activeSubclassSkillChoices.find((choice) =>
      (skillSelections.subclassSkills?.[choice.id] || []).length !== choice.count
    );
    const activeSubclassLanguageChoices = (selectedSubclass?.languageChoices || []).filter((choice) => (choice.level || 1) <= level);
    const incompleteSubclassLanguageChoice = activeSubclassLanguageChoices.find((choice) =>
      (skillSelections.subclassLanguages?.[choice.id] || []).length !== choice.count
    );
    const activeSubclassToolChoices = (selectedSubclass?.toolChoices || []).filter((choice) => (choice.level || 1) <= level);
    const incompleteSubclassToolChoice = activeSubclassToolChoices.find((choice) =>
      (skillSelections.subclassTools?.[choice.id] || []).length !== choice.count
    );
    const expectedClassSkills = characterClass?.skillChoices?.count || 0;
    const expectedRaceSkills = getSelectedRace()?.skillChoices?.count || 0;
    const incompleteRaceChoice = expectedRaceSkills > 0 && (skillSelections.raceSkills || []).length !== expectedRaceSkills;
    const incompleteRaceFeature = getSelectedRaceFeatures().flatMap((feature) =>
      (feature.choices || []).map((choice) => ({ feature, choice }))
    ).find(({ choice }) =>
      (choice.availableFromLevel || 1) <= level && !raceFeatureChoices[choice.id]
    );
    const incompleteASI = asiChoices.find((choice) => {
      const selection = advancementChoices[choice.unlockedAtLevel];
      if (selection?.type === "asi") return !Array.isArray(selection.abilities) || selection.abilities.length !== 2 || selection.abilities.some((id) => !ABILITIES.some((ability) => ability.id === id));
      if (selection?.type === "feat") {
        const feat = catalogs.feats.find((entry) => entry.id === selection.featId);
        if (!feat) return true;
        const characterClassForFeat = catalogs.classes.find((entry) => entry.id === classSelect.value);
        const subclassForFeat = catalogs.subclasses.find((entry) => entry.id === subclassSelect.value);
        const featContext = {
          abilityScores: getFinalAbilityScores(),
          armorProficiencies: [
            ...(characterClassForFeat?.armorProficiencies || []),
            ...(subclassForFeat?.bonusProficiencies?.armor || []),
            ...(subclassForFeat?.bonusProficiencies?.shields ? ["Escudos"] : [])
          ],
          weaponProficiencies: [
            ...(characterClassForFeat?.weaponProficiencies || []),
            ...(subclassForFeat?.bonusProficiencies?.weapons || [])
          ],
          canCastSpells: Boolean(characterClassForFeat?.spellcasting || spellSelectionDraft.cantripIds?.length || spellSelectionDraft.knownSpellIds?.length),
          knownFeatIds: Object.entries(advancementChoices)
            .filter(([levelKey, value]) => Number(levelKey) !== Number(choice.unlockedAtLevel) && value?.type === "feat" && value.featId)
            .map(([, value]) => value.featId)
        };
        return getFeatEligibilityReasons(feat, featContext).length > 0 ||
          Boolean(feat.abilityScoreIncrease?.options?.length && !feat.abilityScoreIncrease.options.includes(selection.featAbilityId));
      }
      return true;
    });

    if (!name) {
      setEditorStep("identity", false);
      feedback.textContent = "Informe o nome do personagem.";
      feedback.className = "feedback error";
      nameInput.focus();
      return;
    }
    if (!Number.isInteger(level) || level < 1 || level > 20) {
      setEditorStep("identity", false);
      feedback.textContent = "O nível precisa ser um número inteiro entre 1 e 20.";
      feedback.className = "feedback error";
      levelInput.focus();
      return;
    }
    if (!background) {
      setEditorStep("identity", false);
      feedback.textContent = "Escolha um antecedente para receber as duas perícias correspondentes.";
      feedback.className = "feedback error";
      backgroundSelect.focus();
      return;
    }
    if (!pointValidation.valid) {
      setEditorStep("attributes", false);
      feedback.textContent = pointValidation.reason || "Confira a compra de pontos de atributo.";
      feedback.className = "feedback error";
      return;
    }
    if (characterClass && level >= (characterClass.subclassSelectionLevel || 3) && catalogs.subclasses.some((entry) => entry.classId === characterClass.id) && !selectedSubclass) {
      setEditorStep("class", false);
      feedback.textContent = `Escolha uma subclasse para ${characterClass.name}; ela é liberada no nível ${characterClass.subclassSelectionLevel || 3}.`;
      feedback.className = "feedback error";
      subclassSelect.focus();
      return;
    }
    if (characterClass && skillSelections.classSkills.length !== expectedClassSkills) {
      setEditorStep("skills", false);
      feedback.textContent = `Escolha ${expectedClassSkills} perícia(s) da classe.`;
      feedback.className = "feedback error";
      skillChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteRaceChoice) {
      setEditorStep("skills", false);
      feedback.textContent = `Escolha ${expectedRaceSkills} perícia(s) adicionais da raça.`;
      feedback.className = "feedback error";
      skillChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteSubclassSkillChoice) {
      setEditorStep("skills", false);
      feedback.textContent = `Complete a escolha de perícias de ${incompleteSubclassSkillChoice.name} (nível ${incompleteSubclassSkillChoice.level}).`;
      feedback.className = "feedback error";
      skillChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteSubclassLanguageChoice) {
      setEditorStep("skills", false);
      feedback.textContent = `Escolha ${incompleteSubclassLanguageChoice.count} idiomas em ${incompleteSubclassLanguageChoice.name}.`;
      feedback.className = "feedback error";
      subclassLanguageChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteSubclassToolChoice) {
      setEditorStep("skills", false);
      feedback.textContent = `Escolha ${incompleteSubclassToolChoice.count} ferramenta(s) em ${incompleteSubclassToolChoice.name}.`;
      feedback.className = "feedback error";
      subclassToolChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteExpertise) {
      setEditorStep("skills", false);
      feedback.textContent = `Complete a Especialização liberada no nível ${incompleteExpertise.level}: escolha ${incompleteExpertise.count} perícias já treinadas.`;
      feedback.className = "feedback error";
      expertiseChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteClassChoice) {
      setEditorStep("class", false);
      feedback.textContent = `Escolha uma opção para ${incompleteClassChoice.name} (nível ${incompleteClassChoice.unlockedAtLevel}).`;
      feedback.className = "feedback error";
      classFeatureChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteInfusionChoice) {
      setEditorStep("class",false);
      feedback.textContent = incompleteInfusionChoice.type === "count"
        ? "No nível " + incompleteInfusionChoice.level + ", escolha exatamente " + incompleteInfusionChoice.expected + " receita(s) de infusão."
        : incompleteInfusionChoice.type === "duplicate"
          ? "Cada receita de infusão só pode ser aprendida uma vez."
          : "Uma das receitas de infusão não está disponível neste nível.";
      feedback.className = "feedback error";
      classFeatureChoiceList.scrollIntoView({behavior:"smooth",block:"center"});
      return;
    }
    if (incompleteSpellStoring) {
      setEditorStep("class",false);
      feedback.textContent = spellStoringError;
      feedback.className = "feedback error";
      classFeatureChoiceList.scrollIntoView({behavior:"smooth",block:"center"});
      return;
    }
    if (incompleteMetamagicChoice) {
      setEditorStep("class", false);
      feedback.textContent = incompleteMetamagicChoice.type === "count"
        ? "No nível " + incompleteMetamagicChoice.level + ", escolha exatamente " + incompleteMetamagicChoice.expected + " opção(ões) de Metamagia."
        : incompleteMetamagicChoice.type === "duplicate"
          ? "Cada opção de Metamagia só pode ser escolhida uma vez."
          : "Uma opção de Metamagia selecionada não existe no catálogo.";
      feedback.className = "feedback error";
      classFeatureChoiceList.scrollIntoView({ behavior:"smooth", block:"center" });
      return;
    }
    if (incompleteInvocationChoice) {
      setEditorStep("class", false);
      feedback.textContent = incompleteInvocationChoice.type === "count"
        ? "No nível " + incompleteInvocationChoice.level + ", escolha exatamente " + incompleteInvocationChoice.expected + " invocação(ões) mística(s) do Bruxo."
        : incompleteInvocationChoice.type === "duplicate"
          ? "A mesma Invocação Mística não pode ser escolhida duas vezes."
          : "Uma Invocação Mística selecionada não atende aos pré-requisitos de nível, magia conhecida ou Dádiva do Pacto.";
      feedback.className = "feedback error";
      classFeatureChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteRaceFeature) {
      setEditorStep("class", false);
      feedback.textContent = `Escolha uma opção em "${incompleteRaceFeature.feature.name}" — ${incompleteRaceFeature.choice.label || "característica racial"} — antes de salvar.`;
      feedback.className = "feedback error";
      racialFeaturePanel.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteSubclassFeatureChoice) {
      setEditorStep("class", false);
      feedback.textContent = "Complete a escolha da característica " + incompleteSubclassFeatureChoice.feature.name + " antes de salvar.";
      feedback.className = "feedback error";
      classFeatureChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteBonusCantripChoice) {
      setEditorStep("class", false);
      feedback.textContent = "Complete a escolha de truque bônus: " + (incompleteBonusCantripChoice.label || "truques da subclasse") + ".";
      feedback.className = "feedback error";
      editorSpellSelectionPanel.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (incompleteASI) {
      setEditorStep("class", false);
      feedback.textContent = `Complete a escolha de aumento de atributo ou talento liberada no nível ${incompleteASI.unlockedAtLevel}.`;
      feedback.className = "feedback error";
      asiChoiceList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (race && isSubraceRequired(race, raceSubraces) && !selectedSubrace) {
      setEditorStep("identity", false);
      feedback.textContent = "Escolha uma sub-raça para a raça selecionada.";
      feedback.className = "feedback error";
      subraceSelect.focus();
      return;
    }
    if (!racialResult.valid) {
      setEditorStep("attributes", false);
      feedback.textContent = racialResult.reason;
      feedback.className = "feedback error";
      return;
    }
    if (!finalScoreValidation.valid) {
      setEditorStep("attributes", false);
      feedback.textContent = finalScoreValidation.reason;
      feedback.className = "feedback error";
      return;
    }

    const typedCurrentHp = readOptionalInteger(currentHpInput);
    if (Number.isNaN(typedCurrentHp) || (typedCurrentHp !== null && typedCurrentHp < 0)) {
      setEditorStep("review", false);
      feedback.textContent = "Os PV atuais precisam ser um número inteiro igual ou maior que zero.";
      feedback.className = "feedback error";
      currentHpInput.focus();
      return;
    }

    const previous = editingCharacterId ? findCharacter(editingCharacterId) : null;
    const ecadiaValidation = ecadiaDraftAccessGranted
      ? validateEcadiaMarkSelection({
          raceId: race?.id || "",
          patronId: ecadiaDraft.patronId,
          markLevel: Number(ecadiaDraft.markLevel),
          selectedTouchIds: ecadiaDraft.selectedTouchIds,
          patronCatalog: catalogs.ecadia || []
        })
      : { valid: true, marked: false, selectedTouchIds: [] };
    if (!ecadiaValidation.valid) {
      setEditorStep("ecadia", false);
      feedback.textContent = ecadiaValidation.reason;
      feedback.className = "feedback error";
      return;
    }
    const chosenEcadiaPatron = ecadiaValidation.marked ? ecadiaValidation.patron : null;
    const ecadiaProfile = !ecadiaDraftAccessGranted
      ? { ...(previous?.ecadia || {}), accessGranted: false }
      : chosenEcadiaPatron ? {
      ...(previous?.ecadia || {}),
      accessGranted: true,
      marked: true,
      patronId: chosenEcadiaPatron.id,
      patronName: chosenEcadiaPatron.name,
      patronType: chosenEcadiaPatron.type,
      markLevel: String(ecadiaValidation.markLevel),
      touchLevel: String(ecadiaValidation.markLevel),
      touchName: "Nível " + ecadiaValidation.markLevel + " da Marca",
      selectedTouchIds: [...ecadiaValidation.selectedTouchIds],
      touchUses: previous?.ecadia?.patronId === chosenEcadiaPatron.id ? { ...(previous.ecadia.touchUses || {}) } : {},
      gifts: Array.isArray(previous?.ecadia?.gifts) ? previous.ecadia.gifts : []
    } : {
      ...(previous?.ecadia || {}),
      accessGranted: true,
      marked: false,
      patronId: "",
      selectedTouchIds: [],
      touchUses: {}
    };
    const classEquipmentEntry = getSelectedClassEquipmentEntry();
    const hasStartedClassEquipmentChoices = Object.values(classEquipmentSelections).some((selection) => Boolean(selection?.optionId));
    const mustCompleteClassEquipment = equipmentStartMode.value === "standard" && classEquipmentEntry &&
      (!previous || previous.classEquipmentGenerated || previous.classId !== characterClass?.id || hasStartedClassEquipmentChoices);
    if (mustCompleteClassEquipment && !isClassEquipmentSelectionComplete(classEquipmentEntry)) {
      setEditorStep("equipment", false);
      const firstMissing = (classEquipmentEntry.groups || []).find((group) => {
        const selection = classEquipmentSelections[group.id];
        const option = group.options?.find((item) => item.id === selection?.optionId);
        if (!option) return true;
        return (option.choices || []).some((choice, index) => !selection.choiceItemIds?.[index]);
      });
      feedback.textContent = "Complete a escolha de equipamento inicial: " + (firstMissing?.label || "revise as opções da classe") + ".";
      feedback.className = "feedback error";
      classStartingEquipmentList.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const startingGold = Number(startingGoldInput.value || 0);
    if (!Number.isFinite(startingGold) || startingGold < 0 || startingGold > 999999) {
      setEditorStep("equipment", false);
      feedback.textContent = "O ouro inicial precisa ser um valor válido entre 0 e 999999 PO.";
      feedback.className = "feedback error";
      startingGoldInput.focus();
      return;
    }
    const inventory = [...equipmentDraft];
    const classHitDie = parseDie(characterClass?.hitDie);
    const maxHp = classHitDie
      ? calculateMaximumHitPoints({
          hitDie: classHitDie,
          level,
          constitutionModifier: getAbilityModifier(abilityScores.constitution)
        })
      : null;
    if (maxHp !== null && typedCurrentHp !== null && typedCurrentHp > maxHp) {
      feedback.textContent = "Os PV atuais não podem superar os PV máximos calculados.";
      feedback.className = "feedback error";
      currentHpInput.focus();
      return;
    }
    const currentHp = typedCurrentHp ?? (
      Number.isInteger(previous?.currentHp)
        ? (maxHp !== null ? Math.min(previous.currentHp, maxHp) : previous.currentHp)
        : maxHp
    );
    const spellSlotsMax = getSpellSlotsForCharacterLevel(characterClass, selectedSubclass, level);
    const spellSlotsSpent = Object.fromEntries(Object.entries(spellSlotsMax).map(([slotLevel, maximum]) => [
      slotLevel,
      Math.min(Number(previous?.spellSlots?.spent?.[slotLevel] || 0), Number(maximum || 0))
    ]));
    const mysticArcanum = {};
    if (characterClass?.id === "warlock") {
      for (const milestone of WARLOCK_MYSTIC_ARCANUM) {
        if (level < milestone.unlockedAtLevel) continue;
        const spellId = mysticArcanumDraft[String(milestone.spellLevel)];
        const spell = catalogs.spells.find((entry) => entry.id === spellId);
        if (spell && Number(spell.level) === milestone.spellLevel && (spell.classes || []).includes("warlock")) {
          mysticArcanum[String(milestone.spellLevel)] = spell.id;
        }
      }
    }
    const mysticArcanumSpent = Object.fromEntries(Object.entries(mysticArcanum).map(([tier, spellId]) => [
      tier,
      previous?.mysticArcanum?.[tier] === spellId && Boolean(previous?.mysticArcanumSpent?.[tier])
    ]));
    const spellSelection = {
      cantripIds: [...new Set(spellSelectionDraft.cantripIds || [])],
      knownSpellIds: [...new Set(spellSelectionDraft.knownSpellIds || [])],
      preparedSpellIds: [...new Set(spellSelectionDraft.preparedSpellIds || [])],
      spellbookSpellIds: [...new Set(spellSelectionDraft.spellbookSpellIds || [])]
    };
    const character = {
      ...(previous || {}),
      id: previous?.id || createId(),
      name,
      level,
      proficiencyBonus: getProficiencyBonus(level),
      baseAbilityScores,
      abilityScores,
      abilityModifiers: Object.fromEntries(ABILITIES.map(({ id }) => [id, getAbilityModifier(abilityScores[id])])),
      racialMode,
      racialAllocations: { ...racialAllocations },
      racialAbilityBonuses: racialResult.bonuses,
      raceId: race?.id || "",
      raceName: race?.name || "",
      ecadia: ecadiaProfile,
      raceFeatureChoices: { ...raceFeatureChoices },
      racialSpellIds: getSelectedRacialSpellIds(),
      racialSpellcastingAbility: getSelectedRacialSpellcastingAbility(),
      invocationIds: characterClass?.id === "warlock"
        ? getWarlockInvocationMilestones(characterClass, level)
          .flatMap((milestone) => advancementChoices[milestone.unlockedAtLevel]?.invocationIds || [])
        : [],
      metamagicIds: characterClass?.id === "sorcerer"
        ? getMetamagicMilestones(characterClass, level)
          .flatMap((milestone) => advancementChoices[milestone.unlockedAtLevel]?.metamagicIds || [])
        : [],
      artificerInfusionIds: characterClass?.id === "artificer"
        ? getKnownInfusionIds(advancementChoices,level)
        : (previous?.artificerInfusionIds || []),
      spellStoringItem: characterClass?.id === "artificer" && level>=11 && spellStoringItem && spellStoringSpell
        ? {
            itemInstanceId: spellStoringItem.instanceId,
            spellId: spellStoringSpell.id,
            maximum: getSpellStoringItemUses(getAbilityModifier(abilityScores.intelligence)),
            remaining: previous?.spellStoringItem?.itemInstanceId===spellStoringItem.instanceId &&
              previous?.spellStoringItem?.spellId===spellStoringSpell.id
                ? Math.min(Number(previous.spellStoringItem.remaining||0),getSpellStoringItemUses(getAbilityModifier(abilityScores.intelligence)))
                : getSpellStoringItemUses(getAbilityModifier(abilityScores.intelligence))
          }
        : null,
      subclassFeatureChoices: { ...subclassFeatureChoices },
      backgroundId: background?.id || "",
      backgroundName: background?.name || "",
      skillSelections: JSON.parse(JSON.stringify(skillSelections)),
      subraceId: selectedSubrace?.id || "",
      subraceName: selectedSubrace?.name || "",
      classId: characterClass?.id || "",
      className: characterClass?.name || "",
      subclassId: selectedSubclass?.id || "",
      subclassName: selectedSubclass?.name || "",
      advancementChoices: JSON.parse(JSON.stringify(advancementChoices)),
      maxHp,
      maxHpMode: "automatic",
      currentHp,
      hitDice: {
        total: level,
        spent: Math.min(previous?.hitDice?.spent || 0, level),
        die: classHitDie
      },
      spellSelection,
      mysticArcanum,
      mysticArcanumSpent,
      spellSlots: {
        max: spellSlotsMax,
        spent: spellSlotsSpent,
        recovery: characterClass?.spellcasting?.recovery || selectedSubclass?.spellcasting?.recovery || previous?.spellSlots?.recovery || "long"
      },
      attackProfile: previous?.attackProfile || { name: "Ataque desarmado", ability: "strength", proficient: true, damageFormula: "1 + MOD", damageType: "contundente" },
      inventory,
      equipmentMode: "gold",
      backgroundEquipmentGenerated: false,
      classEquipmentSelections: JSON.parse(JSON.stringify(classEquipmentSelections)),
      classEquipmentGenerated: false,
      gold: startingGold,
      currency: { cp: previous?.currency?.cp || 0, sp: previous?.currency?.sp || 0, ep: previous?.currency?.ep || 0, gp: startingGold, pp: previous?.currency?.pp || 0 },
      backgroundStartingGold: Number(background?.startingGold || 0),
      size: race?.size || race?.sizeCategory || "Medium",
      resourceState: {},
      createdAt: previous?.createdAt || new Date().toISOString(),
      schemaVersion: 12
    };
    character.resourceState = buildResourceState(character, getCharacterResourceDefinitions(character), previous?.resourceState || {});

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
  game.temporaryHpSave.addEventListener("click", () => {
    const value = Number(game.temporaryHpInput.value);
    if (!Number.isInteger(value) || value < 0 || value > 9999) {
      game.restResult.textContent = "Informe uma quantidade válida de PV temporários.";
      game.restResult.className = "result-line error";
      return;
    }
    updateActiveCharacter((current) => ({ ...current, temporaryHp: value }), "PV temporários atualizados. Eles não se acumulam com PV temporários anteriores.");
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
    updateActiveCharacter((character) => {
      const rested = completeShortRest(character);
      return { ...rested, ecadia: recoverEcadiaGifts(rested.ecadia, "short") };
    }, "Descanso curto concluído. Os recursos e as dádivas com recuperação curta foram restaurados.");
  });

  game.longRest.addEventListener("click", () => {
    const character = findCharacter(selectedCharacterId);
    const message = Number.isInteger(character?.maxHp)
      ? "Descanso longo concluído: PV restaurados, parte dos dados de vida recuperada, espaços de magia e dádivas renovados."
      : "Descanso longo concluído: dados de vida, espaços de magia e dádivas recuperados. Selecione uma classe para calcular os PV automaticamente.";
    updateActiveCharacter((current) => ({
      ...completeLongRest(current),
      ecadia: recoverEcadiaTouches(recoverEcadiaGifts(current.ecadia, "long")),
      mysticArcanumSpent: {},
      monkFeatureUses: [],
      monkDragonBreathUsesSpent: 0,
      monkDragonWingsSpent: 0,
      monkDragonPresenceSucceeded: false,
      monkTurnState: { attackActionUsed: false, actionUsed: false, bonusActionUsed: false, reactionUsed: false },
      monkActiveEffects: [
        ...(current.monkActiveEffects || []).filter((effect) =>
          effect.id !== "open-hand-tranquility" && effect.duration !== "turn" &&
          (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())),
        ...(current.classId === "monk" && current.subclassId === "open-hand" && Number(current.level || 1) >= 11
          ? [{ id: "open-hand-tranquility", name: "Tranquilidade · Santuário",
              description: "Efeito de Santuário até o próximo descanso longo ou até terminar antes.",
              duration: "long-rest" }]
          : [])
      ]
    }), message);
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

  renderEditorEcadia();
  setEditorStep("identity", false);
  updateHitDieFromClass();
  renderRacialBonusControls();
  renderRacialFeatures();
  renderClassProgression(false);
  renderSkillChoices();
  renderEquipmentEditor();
  refreshList();
  updateDerivedStats();
  renderGame();
}