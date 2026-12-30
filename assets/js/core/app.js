import { loadCatalogs } from "./catalogs.js";
import { loadCharacters, saveCharacters } from "./storage.js";
import { fillSelect, renderSavedCharacters, updateSavedCount } from "../ui/render.js";
import { getSubracesForRace, isSubraceRequired } from "../domain/races.js";
import { ABILITIES, getAbilityModifier, formatModifier, isValidAbilityScore } from "../domain/abilities.js";
import { getProficiencyBonus, calculateMaximumHitPoints, getUnlockedFeatures, getUnlockedSubclassFeatures, getAvailableClassChoices } from "../domain/progression.js";
import { getMartialArtsDie, getMonkMovementSpeedFeet, getKiSaveDC, getClassAttackCount, feetToMeters } from "../domain/monk.js";
import { getBattleMasterSuperiorityDiceMaximum, getBattleMasterSuperiorityDie, getEchoUnleashIncarnationMaximum } from "../domain/fighter.js";
import { MONK_ELEMENTAL_DISCIPLINES, getMonkElementalDisciplineSlots, getMonkElementalSpellKiLimit, validateMonkElementalDisciplines, getMonkElementalDiscipline } from "../domain/monk-subclasses.js";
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
    const subclass = getSelectedSubclass();
    const monkTraditionSkills = classSelect.value === "monk"
      ? ({
          "drunken-master": ["performance"],
          mercy: ["insight", "medicine"]
        }[subclass?.id] || [])
      : [];
    return new Set([...(background?.skillProficiencies || []), ...racial, ...monkTraditionSkills]);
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
    const character = findCharacter(selectedCharacterId);
    const selectedMode = game.rollMode.value || "normal";
    if (character?.classId === "monk" && character.subclassId === "drunken-master" &&
        character.monkCancelDisadvantageNextRoll && selectedMode === "disadvantage") return "normal";
    return selectedMode;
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
    const rollMode = getRollMode();
    const result = rollD20Test({ modifier, mode: rollMode, dc });
    if (character.classId === "monk" && character.monkCancelDisadvantageNextRoll) {
      updateActiveCharacter((active) => ({ ...active, monkCancelDisadvantageNextRoll: false }),
        "Sorte do Bêbado consumida: a desvantagem desta jogada foi cancelada.");
    }
    if (kind === "initiative" && character.classId === "fighter" &&
        ((character.subclassId === "battle-master" && Number(character.level || 1) >= 15) ||
         (character.subclassId === "echo-knight" && Number(character.level || 1) >= 18))) {
      const definitions = getCharacterResourceDefinitions(character);
      const targetResourceId = character.subclassId === "battle-master" ? "superiority-dice" : "unleash-incarnation";
      const definition = definitions.find((entry) => entry.resource?.id === targetResourceId);
      const state = definition ? getResourceStateForCharacter(character, definitions)[definition.key] : null;
      if (definition && state && Number(state.remaining || 0) === 0) {
        updateActiveCharacter((active) => {
          const currentDefinitions = getCharacterResourceDefinitions(active);
          const currentDefinition = currentDefinitions.find((entry) => entry.resource?.id === targetResourceId);
          if (!currentDefinition) return active;
          const currentState = getResourceStateForCharacter(active, currentDefinitions);
          const remaining = Number(currentState[currentDefinition.key]?.remaining || 0);
          if (remaining > 0) return active;
          const recovered = {
            ...currentState[currentDefinition.key],
            spent: Math.max(0, Number(currentState[currentDefinition.key]?.spent || 0) - 1),
            remaining: Math.min(Number(currentState[currentDefinition.key]?.maximum || 0), 1)
          };
          return {
            ...active,
            resourceState: { ...currentState, [currentDefinition.key]: recovered }
          };
        }, character.subclassId === "battle-master"
          ? "Implacável: ao rolar iniciativa sem dados de superioridade, recuperou um dado."
          : "Legião de Um: ao rolar iniciativa sem usos de Incorporação Liberada, recuperou um uso.");
      }
    }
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
        character.classId === "fighter" && Number(character.level || 1) >= 9) {
      const definitions = getCharacterResourceDefinitions(character);
      const definition = definitions.find((entry) => entry.resource?.id === "indomitable");
      const state = definition ? getResourceStateForCharacter(character, definitions)[definition.key] : null;
      const reroll = document.createElement("button");
      reroll.type = "button";
      reroll.className = "button button-secondary";
      reroll.textContent = "Indomável · gastar 1 uso e repetir a resistência";
      reroll.disabled = !state || Number(state.remaining || 0) < 1;
      reroll.addEventListener("click", () => {
        let newResult = null;
        updateActiveCharacter((active) => {
          const currentDefinitions = getCharacterResourceDefinitions(active);
          const currentDefinition = currentDefinitions.find((entry) => entry.resource?.id === "indomitable");
          if (!currentDefinition) throw new Error("Recurso Indomável não encontrado.");
          const currentState = getResourceStateForCharacter(active, currentDefinitions);
          if (Number(currentState[currentDefinition.key]?.remaining || 0) < 1) {
            throw new Error("Você não tem usos de Indomável restantes.");
          }
          const spent = spendResource({ ...active, resourceState: currentState }, currentDefinition.key, 1, currentDefinitions);
          newResult = rollD20Test({ modifier, mode: "normal", dc });
          return {
            ...spent,
            fighterLastFeatureResult: "Indomável: nova resistência de " + ability.label + " — " +
              formatTestResult("Resultado", newResult) + "."
          };
        }, "Indomável usado. Você deve aceitar o novo resultado.");
        const updated = findCharacter(selectedCharacterId);
        game.checkResult.textContent = updated?.fighterLastFeatureResult || formatTestResult("Indomável", newResult);
        game.checkResult.className = "result-line";
        game.diceResult.textContent = game.checkResult.textContent;
      });
      game.checkResult.append(document.createTextNode(" "), reroll);
    }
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
    const tools = [...(characterClass?.toolProficiencies || []), ...(bonusProficiencies.tools || []),
      ...(character.classId === "monk" && character.subclassId === "drunken-master" ? ["Suprimentos de cervejeiro"] : []),
      ...(character.classId === "monk" && character.subclassId === "mercy" ? ["Kit de herbalismo"] : [])];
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
    const monkTraditionSkills = character.classId === "monk"
      ? ({
          "drunken-master": ["performance"],
          mercy: ["insight", "medicine"]
        }[character.subclassId] || [])
      : [];
    const proficient = new Set([
      ...(background?.skillProficiencies || []),
      ...racialSkills,
      ...(character.skillSelections?.classSkills || []),
      ...(character.skillSelections?.raceSkills || []),
      ...subclassSkills,
      ...monkTraditionSkills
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
    const kenseiIds = new Set(character?.subclassId === "kensei" ? (character.monkKenseiWeaponIds || []) : []);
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
    const effectActive = (id) => (character?.monkActiveEffects || []).some((effect) =>
      effect.id === id && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
    );
    const astralArmsActive = character?.subclassId === "astral-self" && effectActive("astral-arms");
    const astralAbility = astralArmsActive ? "wisdom" : martialArtsActive ? "dexterity" : "strength";
    const dragonTypes = ["ácido", "frio", "fogo", "elétrico", "veneno"];
    const dragonType = character?.subclassId === "ascendant-dragon" && dragonTypes.includes(character.monkDragonDamageType)
      ? character.monkDragonDamageType : "contundente";
    const fangsActive = character?.subclassId === "four-elements" && effectActive("four-elements-fangs");
    return {
      name: astralArmsActive ? "Golpe desarmado · Braços Astrais" : "Golpe desarmado",
      ability: astralAbility,
      proficient: true,
      damageFormula: martialArtsActive ? getMartialArtsDie(level) + " + MOD" : "1 + MOD",
      attackType: "melee",
      damageType: astralArmsActive ? "força" : fangsActive ? "fogo" : dragonType,
      itemInstanceId: "",
      flatAttackBonus: 0,
      flatDamageBonus: 0,
      martialArtsActive,
      astralArmsActive,
      reachBonusFeet: astralArmsActive ? 5 : fangsActive ? 10 : 0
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
    if (!Number.isInteger(count) || count < 1) throw new Error("Quantidade de ataques inválida.");
    const turn = character.monkTurnState || {};
    if (options.requireAttackAction && !turn.attackActionUsed) throw new Error("Use primeiro a ação Atacar neste turno.");
    if (options.reaction ? turn.reactionUsed : turn.bonusActionUsed) {
      throw new Error(options.reaction ? "Sua reação já foi usada neste turno." : "Sua ação bônus já foi usada neste turno.");
    }
    if (options.requireMartialArtsAttack && !character.lastAttack?.monkMartialArtsEligible) {
      throw new Error("A ação Atacar precisa incluir um golpe desarmado ou uma arma de monge.");
    }
    const profile = options.profile || (options.useCurrentWeapon ? getAttackProfile() : getMonkUnarmedAttackProfile(character));
    const targetACValue = game.attackAC.value.trim();
    const targetAC = targetACValue ? Number(targetACValue) : null;
    if (targetAC !== null && (!Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100)) throw new Error("Informe uma CA válida entre 0 e 100.");
    const ki = kiCost > 0 ? getMonkKiStatus(character) : null;
    if (kiCost > 0 && (!ki?.definition || Number(ki.state?.remaining || 0) < kiCost)) throw new Error("Você não tem pontos de Ki suficientes.");
    const targetName = game.attackTargetName?.value.trim() || "";
    const targetNames = Array.isArray(options.targetNames) ? options.targetNames.map((name) => String(name || "").trim()) : [];
    if (options.requireDifferentTargets &&
        (targetNames.length !== count || targetNames.some((name) => !name) ||
          new Set(targetNames.map((name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase())).size !== count)) {
      throw new Error("Frenesi Embriagado exige um alvo diferente e identificado para cada ataque.");
    }
    const healingStrikes = Math.max(0, Math.min(count, Number(options.healingStrikes || 0)));
    const healingRolls = Array.from({ length: healingStrikes }, () => rollDice({
      count: 1,
      sides: Number(getMartialArtsDie(Number(character.level || 1)).slice(2)),
      modifier: getAbilityModifier(Number(character.abilityScores?.wisdom ?? 10))
    }));
    const healingTotal = healingRolls.reduce((sum, roll) => sum + Math.max(0, roll.total), 0);
    const attackCount = count - healingStrikes;
    const abilityModifier = getAbilityModifier(Number(character.abilityScores?.[profile.ability] ?? 10));
    const proficiency = Number(profile.proficient ? (character.proficiencyBonus || getProficiencyBonus(character.level)) : 0);
    const attackBonus = abilityModifier + proficiency + Number(profile.flatAttackBonus || 0);
    const attacks = Array.from({ length: attackCount }, (_, index) => {
      const rollMode = options.rollMode || getRollMode();
      return {
        ...rollAttack({ attackBonus, targetAC, mode: rollMode }),
        rollMode,
        targetName: targetNames[index] || targetName
      };
    });
    const hitCount = attacks.filter((attack) => attack.hit === true).length;
    const allMissed = attacks.length > 0 && attacks.every((attack) => attack.hit === false);
    const hit = attacks.length === 0 ? null : hitCount > 0 ? true : allMissed ? false : null;
    const technique = options.flurryTechnique ||
      (label === "Rajada de Golpes" && character.subclassId === "open-hand" ? character.monkOpenHandTechnique : null);
    const techniqueModifier = Number(options.flurrySaveModifier ?? character.monkOpenHandSaveModifier ?? 0);
    const techniqueResults = technique && ["prone", "push", "no-reactions"].includes(technique)
      ? attacks.filter((attack) => attack.hit === true).map((attack) => {
          if (technique === "no-reactions") return (attack.targetName || "Alvo") + ": não pode usar reações até o fim do próximo turno.";
          const save = rollD20Test({
            modifier: techniqueModifier,
            dc: getKiSaveDC(character),
            mode: "normal"
          });
          const ability = technique === "prone" ? "Destreza" : "Força";
          const effect = technique === "prone"
            ? (save.success ? "evita cair" : "cai no chão")
            : (save.success ? "evita ser empurrado" : "é empurrado até 4,5 m");
          return (attack.targetName || "Alvo") + ": resistência de " + ability + " " + save.total +
            " contra CD " + getKiSaveDC(character) + " — " + effect + ".";
        }) : [];
    const turnNumber = Number(character.monkTurnNumber || 0);
    const summary = label + " · " + attackCount + " ataque(s)" +
      (healingStrikes ? " · " + healingStrikes + " Mão(s) da Cura: +" + healingTotal + " PV para " + (options.healingTargetName || "alvo tocado") : "") +
      ": " + attacks.map((attack, index) =>
        "Ataque " + (index + 1) + (attack.targetName ? " vs. " + attack.targetName : "") +
        ": d20 [" + attack.rolls.join(", ") + "] + " + attackBonus + " = " + attack.total +
        (targetAC === null ? " (compare com a CA)" : " contra CA " + targetAC + ": " +
          (attack.critical ? "crítico" : attack.hit ? "acerto" : "erro"))
      ).join(" | ") + (techniqueResults.length ? " · " + techniqueResults.join(" | ") : "") +
      (Number(profile.reachBonusFeet || 0) > 0 ? " · alcance aumentado em " + feetToMeters(Number(profile.reachBonusFeet)) + " m" : "");
    const attackState = {
      name: label,
      ability: profile.ability,
      proficient: Boolean(profile.proficient),
      attackBonus,
      targetAC,
      rollMode: attacks[0]?.rollMode || options.rollMode || getRollMode(),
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
      unarmedStrike: options.unarmedStrike !== false && !profile.itemInstanceId,
      attackType: profile.attackType || "melee",
      monkBonusAction: !options.reaction,
      reaction: Boolean(options.reaction),
      monkTurnNumber: turnNumber,
      monkFlurryTechnique: technique || null,
      monkFlurryTechniqueResults: techniqueResults,
      astralArmsAttack: Boolean(profile.astralArmsActive),
      kenseiWeapon: Boolean(profile.kenseiWeapon),
      targetName,
      targetNames,
      summary
    };
    lastWeaponAttack = attackState;
    updateActiveCharacter((active) => {
      const freshTurn = active.monkTurnState || {};
      if (options.requireAttackAction && !freshTurn.attackActionUsed) throw new Error("Use primeiro a ação Atacar neste turno.");
      if (options.reaction ? freshTurn.reactionUsed : freshTurn.bonusActionUsed) {
        throw new Error(options.reaction ? "Sua reação já foi usada neste turno." : "Sua ação bônus já foi usada neste turno.");
      }
      if (options.requireMartialArtsAttack && !active.lastAttack?.monkMartialArtsEligible) {
        throw new Error("A ação Atacar precisa incluir um golpe desarmado ou uma arma de monge.");
      }
      let updated = active;
      if (kiCost > 0) {
        const definitions = getCharacterResourceDefinitions(active);
        const definition = definitions.find((entry) => entry.kind === "class" && entry.resource.id === "ki");
        if (!definition) throw new Error("Pontos de Ki não estão disponíveis para este personagem.");
        updated = spendResource({ ...active, resourceState: getResourceStateForCharacter(active, definitions) }, definition.key, kiCost, definitions);
      }
      const nextEffects = [...(updated.monkActiveEffects || [])];
      if (active.subclassId === "drunken-master" && active.level >= 3 &&
          (label === "Rajada de Golpes" || label === "Frenesi Embriagado")) {
        nextEffects.push({
          id: "drunken-technique",
          name: "Técnica do Bêbado",
          description: "Desengajar e +3 m de deslocamento até o fim do turno.",
          duration: "turn"
        });
      }
      const targetIsSelf = options.healingTargetName && String(options.healingTargetName).trim().toLocaleLowerCase("pt-BR") ===
        String(active.name || "").trim().toLocaleLowerCase("pt-BR");
      let healed = updated;
      if (healingStrikes && targetIsSelf) healed = applyHealingToCharacter(updated, healingTotal);
      return {
        ...healed,
        lastAttack: attackState,
        ...(healingStrikes ? {
          monkLastFeatureResult: healingStrikes + " golpe(s) da Rajada substituído(s) por Mão da Cura: " +
            healingRolls.map((roll) => roll.rolls[0] + " + Sabedoria").join(" / ") +
            " = " + healingTotal + " PV para " + (options.healingTargetName || "alvo tocado") + "."
        } : {}),
        monkTurnState: {
          ...freshTurn,
          bonusActionUsed: options.reaction ? Boolean(freshTurn.bonusActionUsed) : true,
          reactionUsed: options.reaction ? true : Boolean(freshTurn.reactionUsed)
        },
        monkActiveEffects: nextEffects,
        monkCancelDisadvantageNextRoll: false
      };
    }, label + (kiCost ? ": " + kiCost + " ponto(s) de Ki gasto(s)." : " usado."));
  }

  function appendMonkFeatureControls(card, feature, character) {
    if (character?.classId !== "monk") return;
    const level = Number(character.level || 1);
    const turn = character.monkTurnState || {};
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
    const addNumberInput = (labelText, value, min = 0, max = 9999) => {
      const input = document.createElement("input");
      input.type = "number";
      input.min = String(min);
      input.max = String(max);
      input.value = String(value);
      input.setAttribute("aria-label", labelText);
      const label = document.createElement("label");
      label.textContent = labelText + " · ";
      label.append(input);
      card.append(label);
      return input;
    };

    if (feature.id === "monk-level-1") {
      const profile = getMonkUnarmedAttackProfile(character);
      addNote("Dado de Artes Marciais: " + getMartialArtsDie(level) + ". " +
        (profile.martialArtsActive
          ? "Você pode usar Destreza nos ataques e danos de golpes desarmados e armas de monge."
          : "Artes Marciais fica suspensa enquanto você usa armadura ou escudo."));
      addButton("Ataque bônus de Artes Marciais · 1 golpe desarmado", () =>
        performMonkBonusAttackSequence(1, "Ataque bônus de Artes Marciais", 0, {
          requireAttackAction: true,
          requireMartialArtsAttack: true
        }),
        !turn.attackActionUsed || Boolean(turn.bonusActionUsed));
      return;
    }

    if (feature.id === "monk-level-2") {
      const restrictions = getMonkEquipmentRestrictions(character);
      const race = catalogs.races.find((entry) => entry.id === character.raceId);
      const baseSpeed = Number(race?.speed || 30);
      const movement = getMonkMovementSpeedFeet(baseSpeed, level, restrictions);
      const ki = getMonkKiStatus(character);
      const remaining = Number(ki.state?.remaining || 0);
      addNote("Movimento sem Armadura: +" + feetToMeters(movement.bonusFeet) + " m; deslocamento total " +
        feetToMeters(movement.totalFeet) + " m" +
        (restrictions.wearingArmor || restrictions.wieldingShield ? " (bônus suspenso por armadura ou escudo)." : "."));
      addNote("Ki: " + (ki.state ? ki.state.remaining + " / " + ki.state.maximum + " disponíveis" : "indisponível") +
        " · CD de resistência " + getKiSaveDC(character) + " · recupera em descanso curto ou longo.");
      let mercyHealingStrikes = null;
      let mercyHealingTarget = null;
      if (character.subclassId === "mercy" && level >= 3) {
        mercyHealingStrikes = document.createElement("select");
        mercyHealingStrikes.setAttribute("aria-label", "Golpes da Rajada substituídos por Mão da Cura");
        for (let count = 0; count <= (level >= 11 ? 2 : 1); count += 1) {
          const option = document.createElement("option");
          option.value = String(count);
          option.textContent = count + " golpe(s) substituído(s) por cura";
          mercyHealingStrikes.append(option);
        }
        mercyHealingTarget = document.createElement("input");
        mercyHealingTarget.type = "text";
        mercyHealingTarget.maxLength = 80;
        mercyHealingTarget.placeholder = "Nome da criatura tocada para curar";
        mercyHealingTarget.setAttribute("aria-label", "Alvo da Mão da Cura na Rajada");
        card.append(mercyHealingStrikes, mercyHealingTarget);
      }
      addButton("Rajada de Golpes · 1 Ki · 2 ataques", () =>
        performMonkBonusAttackSequence(2, "Rajada de Golpes", 1, {
          requireAttackAction: true,
          healingStrikes: Number(mercyHealingStrikes?.value || 0),
          healingTargetName: mercyHealingTarget?.value.trim() || ""
        }),
        !turn.attackActionUsed || Boolean(turn.bonusActionUsed) || remaining < 1);
      addButton("Defesa Paciente · 1 Ki · ação bônus: Esquiva", () => {
        updateActiveCharacter((active) => {
          const state = active.monkTurnState || {};
          if (state.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 1) throw new Error("Você não tem Ki suficiente.");
          const updated = spendResource({
            ...active,
            resourceState: getResourceStateForCharacter(active, fresh.definitions)
          }, fresh.definition.key, 1, fresh.definitions);
          return {
            ...updated,
            monkTurnState: { ...state, bonusActionUsed: true },
            monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "patient-defense"),
              { id: "patient-defense", name: "Defesa Paciente", description: "Você está sob o efeito da ação Esquiva até o início do seu próximo turno.", duration: "turn" }]
          };
        }, "Defesa Paciente ativada. 1 Ki gasto; aplique os benefícios da ação Esquiva.");
      }, Boolean(turn.bonusActionUsed) || remaining < 1);

      const stepChoice = document.createElement("select");
      stepChoice.setAttribute("aria-label", "Efeito do Passo do Vento");
      for (const [value, labelText] of [["dash", "Disparada"], ["disengage", "Desengajar"]]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = labelText;
        stepChoice.append(option);
      }
      const stepLabel = document.createElement("label");
      stepLabel.textContent = "Passo do Vento · efeito: ";
      stepLabel.append(stepChoice);
      card.append(stepLabel);
      addButton("Ativar Passo do Vento · 1 Ki", () => {
        updateActiveCharacter((active) => {
          const state = active.monkTurnState || {};
          if (state.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 1) throw new Error("Você não tem Ki suficiente.");
          const updated = spendResource({
            ...active,
            resourceState: getResourceStateForCharacter(active, fresh.definitions)
          }, fresh.definition.key, 1, fresh.definitions);
          const effectText = stepChoice.value === "dash"
            ? "Disparada como ação bônus; distância de salto dobrada até o fim do turno."
            : "Desengajar como ação bônus; distância de salto dobrada até o fim do turno.";
          const wingUses = Number(active.monkDragonWingsSpent || 0);
          const wingMaximum = Number(active.proficiencyBonus || getProficiencyBonus(active.level || 1));
          const gainsWings = active.subclassId === "ascendant-dragon" && Number(active.level || 1) >= 6 && wingUses < wingMaximum;
          return {
            ...updated,
            monkDragonWingsSpent: gainsWings ? wingUses + 1 : wingUses,
            monkTurnState: { ...state, bonusActionUsed: true },
            monkActiveEffects: [
              ...(active.monkActiveEffects || []).filter((effect) => effect.id !== "step-of-wind" && effect.id !== "dragon-wings"),
              { id: "step-of-wind", name: "Passo do Vento", description: effectText, duration: "turn" },
              ...(gainsWings ? [{ id: "dragon-wings", name: "Asas Desdobradas", description: "Voo igual ao deslocamento de caminhada até o fim do turno.", duration: "turn" }] : [])
            ]
          };
        }, "Passo do Vento ativado. 1 Ki gasto; distância de salto dobrada até o fim do turno.");
      }, Boolean(turn.bonusActionUsed) || remaining < 1);

      addButton("Novo turno · restaurar ações e reação", () => {
        updateActiveCharacter((active) => ({
          ...active,
          monkTurnNumber: Number(active.monkTurnNumber || 0) + 1,
          monkTurnState: { attackActionUsed: false, actionUsed: false, bonusActionUsed: false, reactionUsed: false },
          monkActiveEffects: (active.monkActiveEffects || []).filter((effect) => effect.duration !== "turn")
        }), "Novo turno do Monge: ações, ação bônus e reação restauradas.");
      });
      for (const effect of character.monkActiveEffects || []) {
        if (!["patient-defense", "step-of-wind", "empty-body"].includes(effect.id)) continue;
        addNote("Efeito ativo · " + effect.name + ": " + effect.description);
      }
      return;
    }

    if (feature.id === "monk-level-3") {
      const incoming = addNumberInput("Dano do ataque à distância recebido", 10);
      addButton("Aparar Projéteis · usar reação", () => {
        const amount = Number(incoming.value);
        if (!Number.isInteger(amount) || amount < 0) throw new Error("Informe um dano inteiro válido.");
        const active = findCharacter(selectedCharacterId);
        if (active?.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada neste turno.");
        const dex = getAbilityModifier(Number(character.abilityScores?.dexterity ?? 10));
        const roll = rollDice({ count: 1, sides: 10 });
        const reduction = Math.max(0, roll.total + dex + level);
        const remainingDamage = Math.max(0, amount - reduction);
        const outcome = "Aparar Projéteis: 1d10 (" + roll.total + ") + Destreza (" +
          formatModifier(dex) + ") + nível (" + level + ") = redução de " + reduction +
          ". Dano restante: " + remainingDamage + "." +
          (remainingDamage === 0 ? " Você pode gastar 1 Ki para agarrar e arremessar o projétil." : "");
        updateActiveCharacter((current) => {
          if (current.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada neste turno.");
          return {
            ...current,
            monkTurnState: { ...(current.monkTurnState || {}), reactionUsed: true },
            monkLastDeflectResult: outcome,
            monkLastDeflectCatchable: remainingDamage === 0
          };
        }, outcome + " Reação gasta.");
      }, Boolean(turn.reactionUsed));
      if (character.monkLastDeflectResult) addNote(character.monkLastDeflectResult);
      if (character.monkLastDeflectCatchable) {
        const ki = getMonkKiStatus(character);
        addButton("Agarrar e arremessar o projétil · 1 Ki", () => {
          updateActiveCharacter((active) => {
            if (!active.monkLastDeflectCatchable) throw new Error("O projétil não está mais disponível.");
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
            if (targetAC !== null && (!Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100)) {
              throw new Error("Informe uma CA válida entre 0 e 100.");
            }
            const attack = rollAttack({ attackBonus, targetAC, mode: getRollMode() });
            const targetName = game.attackTargetName?.value.trim() || "";
            const resultText = "Projétil arremessado: d20 [" + attack.rolls.join(", ") + "] + " +
              attackBonus + " = " + attack.total +
              (targetAC === null ? " (compare com a CA do alvo)" :
                " contra CA " + targetAC + ": " + (attack.hit ? "acerto; role o dano" : "erro")) +
              ". Alcance 6/18 m.";
            const attackState = {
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
                damageFormula: "1d6 + MOD",
                targetName
              }],
              damageFormula: "1d6 + MOD",
              damageType: "perfurante",
              flatDamageBonus: 0,
              itemInstanceId: "",
              unarmedStrike: false,
              attackType: "ranged",
              targetName,
              summary: resultText
            };
            lastWeaponAttack = attackState;
            return {
              ...updated,
              lastAttack: attackState,
              monkLastDeflectCatchable: false,
              monkLastDeflectResult: resultText
            };
          }, "Projétil arremessado como parte da mesma reação. 1 Ki gasto.");
        }, Number(ki.state?.remaining || 0) < 1);
      }
      return;
    }

    if (feature.id === "monk-level-4") {
      const fallDamage = addNumberInput("Dano da queda", 20);
      addButton("Queda Lenta · usar reação", () => {
        const amount = Number(fallDamage.value);
        if (!Number.isInteger(amount) || amount < 0) throw new Error("Informe um dano inteiro válido.");
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada neste turno.");
          const reduction = 5 * Number(active.level || 1);
          const remaining = Math.max(0, amount - reduction);
          const result = "Queda Lenta: reduziu " + reduction + " de dano; você recebe " + remaining + ".";
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), reactionUsed: true },
            monkLastSlowFallResult: result
          };
        }, "Queda Lenta resolvida. Reação gasta.");
      }, Boolean(turn.reactionUsed));
      if (character.monkLastSlowFallResult) addNote(character.monkLastSlowFallResult);
      return;
    }

    if (feature.id === "monk-level-5") {
      const target = document.createElement("input");
      target.type = "text";
      target.maxLength = 80;
      target.placeholder = "Nome do alvo atingido";
      target.setAttribute("aria-label", "Alvo do Golpe Atordoante");
      const label = document.createElement("label");
      label.textContent = "Alvo atingido · ";
      label.append(target);
      card.append(label);
      const ki = getMonkKiStatus(character);
      addButton("Golpe Atordoante · gastar 1 Ki", () => {
        const targetName = target.value.trim() || character.lastAttack?.targetName || "";
        if (!targetName) throw new Error("Informe o alvo atingido.");
        updateActiveCharacter((active) => {
          const attack = active.lastAttack;
          if (!attack || attack.hit !== true || attack.attackType !== "melee") {
            throw new Error("Golpe Atordoante exige um acerto confirmado com ataque corpo a corpo.");
          }
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 1) throw new Error("Você não tem Ki suficiente.");
          const spent = spendResource({
            ...active,
            resourceState: getResourceStateForCharacter(active, fresh.definitions)
          }, fresh.definition.key, 1, fresh.definitions);
          return {
            ...spent,
            monkPendingStun: { targetName, saveDC: getKiSaveDC(active), createdAt: new Date().toISOString() }
          };
        }, "Golpe Atordoante aplicado a " + targetName + ". O alvo deve fazer resistência de Constituição contra CD " + getKiSaveDC(character) + ".");
      }, Number(ki.state?.remaining || 0) < 1);
      if (character.monkPendingStun) {
        addNote("Golpe Atordoante pendente em " + character.monkPendingStun.targetName +
          ": resistência de Constituição contra CD " + character.monkPendingStun.saveDC +
          ". Em falha, fica atordoado até o fim do seu próximo turno.");
      }
      return;
    }

    if (feature.id === "monk-level-6") {
      addNote("Golpes com Ki: seus ataques desarmados contam como mágicos para superar resistência e imunidade a ataques não mágicos.");
      return;
    }
    if (feature.id === "monk-level-7") {
      addNote("Evasão: em efeitos que permitem resistência de Destreza para sofrer metade do dano, você sofre zero em sucesso e metade em falha.");
      addButton("Quietude da Mente · encerrar Amedrontado ou Enfeitiçado", () => {
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          return {
            ...active,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Quietude da Mente: sua ação foi usada para encerrar em si Amedrontado ou Enfeitiçado."
          };
        }, "Quietude da Mente usada. Sua ação foi gasta.");
      }, Boolean(turn.actionUsed));
      return;
    }
    if (feature.id === "monk-level-9") {
      addNote("Movimento sem Armadura aprimorado: durante seu turno, você pode correr por superfícies verticais e sobre líquidos sem cair durante o movimento.");
      return;
    }
    if (feature.id === "monk-level-10") {
      addNote("Pureza Corporal: imunidade a doenças e venenos.");
      return;
    }
    if (feature.id === "monk-level-13") {
      addNote("Língua do Sol e da Lua: compreende todos os idiomas falados e pode ser compreendido por qualquer criatura que conheça ao menos um idioma.");
      return;
    }
    if (feature.id === "monk-level-14") {
      addNote("Alma de Diamante: proficiência em todos os testes de resistência. Ao falhar em um teste, você pode gastar 1 Ki para repeti-lo.");
      return;
    }
    if (feature.id === "monk-level-15") {
      addNote("Corpo Atemporal: não sofre efeitos da velhice e não precisa de alimento ou água; ainda precisa respirar.");
      return;
    }

    if (feature.id === "monk-level-18") {
      const ki = getMonkKiStatus(character);
      const remaining = Number(ki.state?.remaining || 0);
      const emptyBodyActive = (character.monkActiveEffects || []).some((effect) =>
        effect.id === "empty-body" && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
      );
      if (emptyBodyActive) {
        addButton("Encerrar Corpo Vazio", () => updateActiveCharacter((active) => ({
          ...active,
          monkActiveEffects: (active.monkActiveEffects || []).filter((effect) => effect.id !== "empty-body")
        }), "Corpo Vazio encerrado."));
      } else {
        addButton("Corpo Vazio · ação · 4 Ki", () => {
          updateActiveCharacter((active) => {
            if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
            const fresh = getMonkKiStatus(active);
            if (!fresh.definition || Number(fresh.state?.remaining || 0) < 4) throw new Error("Você precisa de 4 pontos de Ki.");
            const spent = spendResource({
              ...active,
              resourceState: getResourceStateForCharacter(active, fresh.definitions)
            }, fresh.definition.key, 4, fresh.definitions);
            return {
              ...spent,
              monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
              monkActiveEffects: [...(active.monkActiveEffects || []).filter((effect) => effect.id !== "empty-body"),
                { id: "empty-body", name: "Corpo Vazio", description: "Invisível por 1 minuto e resistente a todo dano, exceto força.", duration: "minute" }]
            };
          }, "Corpo Vazio ativado por 1 minuto. 4 Ki gastos e ação consumida.");
        }, Boolean(turn.actionUsed) || remaining < 4);
      }
      addButton("Projeção Astral · ação · 8 Ki", () => {
        updateActiveCharacter((active) => {
          if (active.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
          const fresh = getMonkKiStatus(active);
          if (!fresh.definition || Number(fresh.state?.remaining || 0) < 8) throw new Error("Você precisa de 8 pontos de Ki.");
          const spent = spendResource({
            ...active,
            resourceState: getResourceStateForCharacter(active, fresh.definitions)
          }, fresh.definition.key, 8, fresh.definitions);
          return {
            ...spent,
            monkTurnState: { ...(active.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Projeção Astral conjurada sobre você mesmo, sem componentes materiais; você não pode levar outras criaturas."
          };
        }, "Projeção Astral iniciada sobre você mesmo. 8 Ki gastos e ação consumida.");
      }, Boolean(turn.actionUsed) || remaining < 8);
      return;
    }
    if (feature.id === "monk-level-20") {
      addNote("Eu Perfeito: quando você rola iniciativa sem nenhum ponto de Ki, recupera automaticamente até 4 pontos.");
    }
  }

  function performMonkSunBoltSequence(count, label, bonusAction = false) {
    const character = findCharacter(selectedCharacterId);
    if (!character || character.classId !== "monk" || character.subclassId !== "sun-soul") return;
    const turn = character.monkTurnState || {};
    if (bonusAction) {
      if (!turn.attackActionUsed || turn.bonusActionUsed) throw new Error("Raio Solar adicional exige a ação Atacar concluída e ação bônus disponível.");
    } else if (turn.actionUsed || turn.attackActionUsed) {
      throw new Error("Sua ação Atacar já foi usada neste turno.");
    }
    if (bonusAction) {
      const ki = getMonkKiStatus(character);
      if (!ki.definition || Number(ki.state?.remaining || 0) < 1) throw new Error("Você precisa de 1 ponto de Ki.");
    }
    const targetACValue = game.attackAC.value.trim();
    const targetAC = targetACValue ? Number(targetACValue) : null;
    if (targetAC !== null && (!Number.isInteger(targetAC) || targetAC < 0 || targetAC > 100)) throw new Error("Informe uma CA válida.");
    const attackBonus = getAbilityModifier(Number(character.abilityScores?.dexterity ?? 10)) +
      Number(character.proficiencyBonus || getProficiencyBonus(character.level));
    const rolls = Array.from({ length: count }, () => rollAttack({ attackBonus, targetAC, mode: getRollMode() }));
    const hitCount = rolls.filter((roll) => roll.hit === true).length;
    const allMissed = rolls.every((roll) => roll.hit === false);
    const targetName = game.attackTargetName?.value.trim() || "";
    const formula = getMartialArtsDie(Number(character.level || 1)) + " + MOD";
    const summary = label + ": " + rolls.map((roll, index) =>
      "Raio " + (index + 1) + " d20 [" + roll.rolls.join(", ") + "] + " + attackBonus + " = " + roll.total +
      (targetAC === null ? " (compare com a CA)" : " vs CA " + targetAC + ": " + (roll.critical ? "crítico" : roll.hit ? "acerto" : "erro"))
    ).join(" · ") + " · alcance 9 m · dano radiante " + formula + ".";
    const state = {
      name: label,
      ability: "dexterity",
      proficient: true,
      attackBonus,
      targetAC,
      natural: rolls[0]?.natural ?? null,
      rolls: rolls.flatMap((roll) => roll.rolls),
      total: rolls.map((roll) => roll.total).join(", "),
      hit: hitCount ? true : allMissed ? false : null,
      critical: rolls.some((roll) => roll.critical),
      attacks: rolls.map((roll) => ({
        natural: roll.natural, rolls: roll.rolls, total: roll.total, hit: roll.hit,
        critical: roll.critical, damageFormula: formula, targetName
      })),
      damageFormula: formula,
      damageType: "radiante",
      flatDamageBonus: 0,
      itemInstanceId: "",
      attackType: "ranged",
      unarmedStrike: false,
      sunBolt: true,
      targetName,
      monkBonusAction: bonusAction,
      monkTurnNumber: Number(character.monkTurnNumber || 0),
      summary
    };
    lastWeaponAttack = state;
    updateActiveCharacter((active) => {
      let updated = active;
      if (bonusAction) {
        const defs = getCharacterResourceDefinitions(active);
        const ki = defs.find((entry) => entry.kind === "class" && entry.resource.id === "ki");
        if (!ki) throw new Error("Pontos de Ki indisponíveis.");
        updated = spendResource({ ...active, resourceState: getResourceStateForCharacter(active, defs) }, ki.key, 1, defs);
      }
      return {
        ...updated,
        lastAttack: state,
        monkTurnState: {
          ...(updated.monkTurnState || {}),
          ...(bonusAction ? { bonusActionUsed: true } : { attackActionUsed: true, actionUsed: true })
        },
        monkCancelDisadvantageNextRoll: false
      };
    }, summary + (bonusAction ? " 1 Ki gasto." : ""));
  }

  function appendMonkSubclassFeatureControls(card, feature, character) {
    if (character?.classId !== "monk" || !character.subclassId) return;
    const subclassId = character.subclassId;
    const level = Number(character.level || 1);
    const turn = character.monkTurnState || {};
    const effects = character.monkActiveEffects || [];
    const active = (id) => effects.some((effect) => effect.id === id &&
      (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
    const note = (message) => {
      const p = document.createElement("p");
      p.className = "resource-rule-note";
      p.textContent = message;
      card.append(p);
    };
    const button = (label, handler, disabled = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button button-secondary";
      b.textContent = label;
      b.disabled = Boolean(disabled);
      b.addEventListener("click", () => {
        try { handler(); }
        catch (error) {
          game.restResult.textContent = error.message || "Não foi possível usar esta característica.";
          game.restResult.className = "result-line error";
        }
      });
      card.append(b);
      return b;
    };
    const input = (label, value = "", type = "text", min = null, max = null) => {
      const element = document.createElement("input");
      element.type = type;
      element.value = String(value);
      if (min !== null) element.min = String(min);
      if (max !== null) element.max = String(max);
      element.setAttribute("aria-label", label);
      const wrapper = document.createElement("label");
      wrapper.textContent = label + " · ";
      wrapper.append(element);
      card.append(wrapper);
      return element;
    };
    const select = (label, options, selected = "") => {
      const element = document.createElement("select");
      element.setAttribute("aria-label", label);
      for (const entry of options) {
        const opt = document.createElement("option");
        opt.value = entry.value;
        opt.textContent = entry.label;
        element.append(opt);
      }
      if (selected) element.value = selected;
      const wrapper = document.createElement("label");
      wrapper.textContent = label + " · ";
      wrapper.append(element);
      card.append(wrapper);
      return element;
    };
    const kiStatus = () => getMonkKiStatus(findCharacter(selectedCharacterId) || character);
    const spendKi = (current, amount) => {
      if (!Number.isInteger(amount) || amount < 1) throw new Error("Custo de Ki inválido.");
      const defs = getCharacterResourceDefinitions(current);
      const def = defs.find((entry) => entry.kind === "class" && entry.resource.id === "ki");
      const state = getResourceStateForCharacter(current, defs);
      if (!def || Number(state[def.key]?.remaining || 0) < amount) throw new Error("Pontos de Ki insuficientes.");
      return spendResource({ ...current, resourceState: state }, def.key, amount, defs);
    };
    const target = (label = "Alvo") => input(label, "");
    const saveModifier = (label) => input(label, 0, "number", -20, 30);

    // CAMINHO DA MÃO ABERTA
    if (subclassId === "open-hand" && feature.id === "open-hand-level-3") {
      const technique = select("Técnica aplicada aos acertos da Rajada", [
        { value: "prone", label: "Derrubar · resistência de Destreza" },
        { value: "push", label: "Empurrar · resistência de Força" },
        { value: "no-reactions", label: "Impedir reações · sem resistência" }
      ], character.monkOpenHandTechnique || "prone");
      const modifier = saveModifier("Modificador de resistência do alvo");
      modifier.value = String(Number(character.monkOpenHandSaveModifier || 0));
      button("Salvar técnica da Mão Aberta", () => updateActiveCharacter((active) => ({
        ...active, monkOpenHandTechnique: technique.value, monkOpenHandSaveModifier: Number(modifier.value) || 0
      }), "Técnica da Mão Aberta salva; será aplicada aos golpes que acertarem na Rajada."));
      note("A técnica não aumenta o custo da Rajada: continua custando 1 Ki.");
      return;
    }
    if (subclassId === "open-hand" && feature.id === "open-hand-level-6") {
      const used = (character.monkFeatureUses || []).includes("open-hand-wholeness-of-body");
      button("Integridade Corporal · recuperar " + (3 * level) + " PV", () => {
        updateActiveCharacter((current) => {
          if ((current.monkFeatureUses || []).includes("open-hand-wholeness-of-body")) throw new Error("Já usada desde o último descanso longo.");
          return {
            ...applyHealingToCharacter(current, 3 * Number(current.level || 1)),
            monkFeatureUses: [...(current.monkFeatureUses || []), "open-hand-wholeness-of-body"]
          };
        }, "Integridade Corporal usada. PV restaurados.");
      }, used);
      note("Recupera PV iguais a 3 × nível de Monge. Uma vez por descanso longo; sem custo de Ki.");
      return;
    }
    if (subclassId === "open-hand" && feature.id === "open-hand-level-11") {
      note("Tranquilidade: o descanso longo concede Santuário automaticamente até terminar normalmente ou até seu próximo descanso longo.");
      note(character.monkTranquilityActive ? "Santuário de Tranquilidade está ativo." : "Será ativado automaticamente no próximo descanso longo.");
      return;
    }
    if (subclassId === "open-hand" && feature.id === "open-hand-level-17") {
      const pending = character.monkQuiveringPalm || null;
      if (!pending) {
        const who = target("Criatura atingida com golpe desarmado");
        button("Estabelecer Palma Vibrante · 3 Ki", () => {
          const name = who.value.trim() || character.lastAttack?.targetName || "";
          if (!name) throw new Error("Informe a criatura atingida.");
          updateActiveCharacter((current) => {
            if (!current.lastAttack || current.lastAttack.hit !== true || !current.lastAttack.unarmedStrike) throw new Error("Palma Vibrante exige um golpe desarmado que acertou.");
            return { ...spendKi(current, 3), monkQuiveringPalm: { targetName: name, saveDC: getKiSaveDC(current), createdAt: new Date().toISOString() } };
          }, "Palma Vibrante estabelecida em " + name + ". Você poderá encerrar as vibrações com uma ação.");
        }, Number(kiStatus().state?.remaining || 0) < 3);
      } else {
        const modifier = saveModifier("Modificador de Constituição do alvo");
        const samePlane = select("Você e o alvo estão no mesmo plano?", [{ value: "yes", label: "Sim" }, { value: "no", label: "Não" }], "yes");
        button("Encerrar vibrações · ação", () => {
          if (samePlane.value !== "yes") throw new Error("Você e o alvo precisam estar no mesmo plano.");
          const save = rollD20Test({ modifier: Number(modifier.value) || 0, dc: Number(pending.saveDC), mode: "normal" });
          const damage = save.success ? rollDice({ count: 10, sides: 10 }) : null;
          const result = pending.targetName + ": Constituição " + save.total + " contra CD " + pending.saveDC + ". " +
            (save.success ? "Sucesso: " + damage.total + " de dano necrótico (10d10)." : "Falha: PV reduzidos a 0.");
          updateActiveCharacter((current) => ({
            ...current, monkQuiveringPalm: null,
            monkTurnState: { ...(current.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: result
          }), result);
        }, Boolean(turn.actionUsed));
      }
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      return;
    }

    // CAMINHO DA SOMBRA
    if (subclassId === "shadow" && feature.id === "shadow-level-3") {
      const spell = select("Arte das Sombras", [
        { value: "darkness", label: "Escuridão · concentração · 10 min" },
        { value: "darkvision", label: "Visão no Escuro · 8 h" },
        { value: "pass-without-trace", label: "Passos sem Pegadas · concentração · 1 h" },
        { value: "silence", label: "Silêncio · concentração · 10 min" }
      ]);
      button("Conjurar Arte das Sombras · 2 Ki", () => {
        const names = { darkness: "Escuridão", darkvision: "Visão no Escuro", "pass-without-trace": "Passos sem Pegadas", silence: "Silêncio" };
        updateActiveCharacter((current) => {
          if (current.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada.");
          const spent = spendKi(current, 2);
          const concentration = ["darkness", "pass-without-trace", "silence"].includes(spell.value);
          return {
            ...spent,
            monkTurnState: { ...(current.monkTurnState || {}), actionUsed: true },
            monkActiveEffects: [...(current.monkActiveEffects || []).filter((effect) => effect.id !== "shadow-arts"),
              { id: "shadow-arts", name: names[spell.value], description: "Conjurada sem componentes materiais." + (concentration ? " Exige concentração." : ""), duration: "spell" }]
          };
        }, names[spell.value] + " conjurada pelas Artes das Sombras. 2 Ki gastos; sem componentes materiais.");
      }, Boolean(turn.actionUsed) || Number(kiStatus().state?.remaining || 0) < 2);
      note("Você também aprende o truque Ilusão Menor. As magias da lista custam 2 Ki e usam uma ação.");
      if (effects.some((effect) => effect.id === "shadow-arts")) note("Efeito ativo: " + effects.find((effect) => effect.id === "shadow-arts").name + ".");
      return;
    }
    if (subclassId === "shadow" && feature.id === "shadow-level-6") {
      const origin = select("Ponto de partida em penumbra ou escuridão?", [{ value: "yes", label: "Sim" }, { value: "no", label: "Não" }]);
      const dest = select("Destino visível, desocupado e em penumbra ou escuridão?", [{ value: "yes", label: "Sim" }, { value: "no", label: "Não" }]);
      button("Passo das Sombras · teleporte até 18 m", () => {
        if (origin.value !== "yes" || dest.value !== "yes") throw new Error("Partida e destino precisam cumprir os requisitos de penumbra/escuridão.");
        updateActiveCharacter((current) => {
          if (current.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
          return {
            ...current,
            monkTurnState: { ...(current.monkTurnState || {}), bonusActionUsed: true },
            monkActiveEffects: [...(current.monkActiveEffects || []).filter((effect) => effect.id !== "shadow-step-advantage"),
              { id: "shadow-step-advantage", name: "Passo das Sombras", description: "Vantagem no primeiro ataque corpo a corpo deste turno.", duration: "turn" }]
          };
        }, "Passo das Sombras usado. Teleporte até 18 m; vantagem no primeiro ataque corpo a corpo deste turno.");
      }, Boolean(turn.bonusActionUsed));
      return;
    }
    if (subclassId === "shadow" && feature.id === "shadow-level-11") {
      const inDarkness = select("Você está em penumbra ou escuridão?", [{ value: "yes", label: "Sim" }, { value: "no", label: "Não" }]);
      button(active("shadow-invisibility") ? "Encerrar Manto das Sombras" : "Manto das Sombras · invisibilidade", () => {
        if (!active("shadow-invisibility") && inDarkness.value !== "yes") throw new Error("Manto das Sombras exige penumbra ou escuridão.");
        updateActiveCharacter((current) => ({
          ...current,
          monkTurnState: active("shadow-invisibility") ? (current.monkTurnState || {}) : { ...(current.monkTurnState || {}), actionUsed: true },
          monkActiveEffects: (current.monkActiveEffects || []).filter((effect) => effect.id !== "shadow-invisibility")
            .concat(active("shadow-invisibility") ? [] : [{ id: "shadow-invisibility", name: "Manto das Sombras", description: "Invisível até atacar, conjurar magia ou entrar em luz plena.", duration: "conditional" }])
        }), active("shadow-invisibility") ? "Manto das Sombras encerrado." : "Manto das Sombras ativado.");
      }, Boolean(turn.actionUsed) && !active("shadow-invisibility"));
      return;
    }
    if (subclassId === "shadow" && feature.id === "shadow-level-17") {
      const trigger = select("Outra criatura foi atingida por um ataque a até 1,5 m de você?", [{ value: "yes", label: "Sim" }, { value: "no", label: "Não" }]);
      note("Oportunista: use sua reação para realizar um ataque corpo a corpo contra a criatura atingida.");
      button("Oportunista · ataque de reação", () => {
        if (trigger.value !== "yes") throw new Error("É necessário que outra criatura tenha sido atingida por um ataque próximo de você.");
        performMonkBonusAttackSequence(1, "Oportunista", 0, { reaction: true, useCurrentWeapon: true, unarmedStrike: false });
      }, Boolean(turn.reactionUsed));
      return;
    }

    // CAMINHO DOS QUATRO ELEMENTOS
    if (subclassId === "four-elements" && feature.id.startsWith("four-elements-level-")) {
      const chosen = [...new Set(character.monkElementalDisciplines || [])];
      const slots = getMonkElementalDisciplineSlots(level);
      const current = chosen.map((id) => getMonkElementalDiscipline(id)).filter(Boolean);
      note("Sintonia Elemental é sempre conhecida. Disciplinas extras: " + chosen.length + "/" + slots + ".");
      note(current.map((entry) => entry.name + " (" + entry.kiCost + " Ki)").join(" · ") || "Nenhuma disciplina adicional escolhida.");
      const replace = select("Disciplina a substituir", [
        { value: "", label: "Não substituir" },
        ...current.map((entry) => ({ value: entry.id, label: entry.name }))
      ]);
      const available = MONK_ELEMENTAL_DISCIPLINES.filter((entry) =>
        entry.id !== "elemental-attunement" && entry.minLevel <= level && !chosen.includes(entry.id)
      );
      const add = select("Nova disciplina", available.map((entry) => ({
        value: entry.id, label: entry.name + " · " + entry.kiCost + " Ki"
      })));
      button("Salvar disciplina", () => {
        const entry = getMonkElementalDiscipline(add.value);
        if (!entry) throw new Error("Escolha uma disciplina liberada.");
        updateActiveCharacter((currentCharacter) => {
          const ids = [...new Set(currentCharacter.monkElementalDisciplines || [])];
          if (replace.value) {
            const index = ids.indexOf(replace.value);
            if (index < 0) throw new Error("A disciplina a substituir não está selecionada.");
            ids.splice(index, 1, entry.id);
          } else {
            if (ids.length >= getMonkElementalDisciplineSlots(Number(currentCharacter.level || 1))) {
              throw new Error("Todas as escolhas foram preenchidas; selecione uma para substituir.");
            }
            ids.push(entry.id);
          }
          const validation = validateMonkElementalDisciplines(ids, Number(currentCharacter.level || 1));
          if (!validation.valid) throw new Error(validation.reason);
          return { ...currentCharacter, monkElementalDisciplines: ids };
        }, "Disciplina elemental salva.");
      }, !available.length);
      const known = [{ id: "elemental-attunement", name: "Sintonia Elemental", kiCost: 0 }, ...current];
      const use = select("Usar disciplina", known.map((entry) => ({
        value: entry.id, label: entry.name + " · " + entry.kiCost + " Ki"
      })));
      const extra = input("Ki adicional para ampliar efeito", 0, "number", 0, Number(kiStatus().state?.remaining || 0));
      const saveMod = saveModifier("Modificador de resistência do alvo");
      const targetName = target("Nome do alvo ou descrição da área");
      button("Usar disciplina elemental", () => {
        const entry = getMonkElementalDiscipline(use.value) || known.find((item) => item.id === use.value);
        if (!entry) throw new Error("Disciplina não encontrada.");
        const added = Number(extra.value || 0);
        if (!Number.isInteger(added) || added < 0) throw new Error("Ki adicional inválido.");
        if (entry.id === "fangs-of-the-fire-snake") {
          updateActiveCharacter((currentCharacter) => ({
            ...spendKi(currentCharacter, 1),
            monkActiveEffects: [...(currentCharacter.monkActiveEffects || []).filter((effect) => effect.id !== "four-elements-fangs"),
              { id: "four-elements-fangs", name: "Presas da Serpente de Fogo", description: "+3 m de alcance e dano de fogo nos golpes desarmados até o fim do turno.", duration: "turn" }]
          }), "Presas da Serpente de Fogo: 1 Ki gasto. +3 m de alcance e dano de fogo até o fim do turno.");
          return;
        }
        const spellLimit = entry.kind === "spell" ? getMonkElementalSpellKiLimit(level) : 0;
        if (entry.kind === "spell" && (level < 5 && added > 0 || entry.kiCost + added > spellLimit && added > 0)) {
          throw new Error("O limite de Ki adicional para magias elementais neste nível é " + spellLimit + ".");
        }
        if (!["spell", "damage"].includes(entry.kind) && added > 0) throw new Error("Esta disciplina não aceita Ki adicional.");
        const total = entry.kiCost + added;
        let result = "";
        updateActiveCharacter((currentCharacter) => {
          if (entry.activation === "action" && currentCharacter.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada.");
          const spent = total ? spendKi(currentCharacter, total) : currentCharacter;
          if (entry.kind === "damage") {
            const diceCount = 3 + added;
            const rolled = rollDice({ count: diceCount, sides: 10 });
            const save = rollD20Test({ modifier: Number(saveMod.value) || 0, dc: getKiSaveDC(currentCharacter), mode: "normal" });
            const amount = save.success ? Math.floor(rolled.total / 2) : rolled.total;
            result = entry.name + " contra " + (targetName.value.trim() || "alvo") + ": " + diceCount + "d10 = " + rolled.total +
              "; resistência CD " + getKiSaveDC(currentCharacter) + " = " + save.total +
              (save.success ? ", sucesso, metade (" + amount + ")" : ", falha, dano (" + amount + ")") + ". " + (entry.notes || "");
          } else {
            result = entry.name + ": conjure " + (entry.spell || "efeito ambiental") +
              " pela disciplina, sem componentes materiais; aplique duração, alcance e área da descrição oficial. Total de Ki: " + total + ".";
          }
          return {
            ...spent,
            monkTurnState: entry.activation === "action" ? { ...(spent.monkTurnState || {}), actionUsed: true } : (spent.monkTurnState || {}),
            monkLastFeatureResult: result
          };
        }, result || entry.name + " usado. " + total + " Ki gastos.");
      }, (turn.actionUsed && ["action"].includes((getMonkElementalDiscipline(use.value) || {}).activation)) ||
        !known.some((entry) => entry.id === use.value) ||
        Number(kiStatus().state?.remaining || 0) < ((getMonkElementalDiscipline(use.value) || {}).kiCost || 0));
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      note("A ficha registra Ki, CD e rolagens; o Mestre ainda confirma alcance, áreas, alvos e efeitos espaciais das disciplinas.");
      return;
    }

    // MESTRE BÊBADO
    if (subclassId === "drunken-master" && feature.id === "drunken-master-supp-01") {
      note("Proficiências: Atuação e suprimentos de cervejeiro. Técnica do Bêbado: quando usa Rajada de Golpes, recebe Desengajar e +3 m de deslocamento até o fim do turno.");
      return;
    }
    if (subclassId === "drunken-master" && feature.id === "drunken-master-supp-02") {
      note("Levantar-se do chão custa apenas 1,5 m de deslocamento. Redirecionar Ataque: quando um ataque corpo a corpo erra você, use reação e 1 Ki para redirecioná-lo a outra criatura a até 1,5 m.");
      const total = input("Total da jogada de ataque que errou você", 10, "number", 1, 100);
      const ac = input("CA do novo alvo", 10, "number", 0, 100);
      const attacker = target("Atacante original");
      const victim = target("Outra criatura atingida");
      button("Redirecionar Ataque · reação · 1 Ki", () => {
        if (!attacker.value.trim() || !victim.value.trim() || attacker.value.trim().toLowerCase() === victim.value.trim().toLowerCase()) {
          throw new Error("Informe atacante e alvo diferente.");
        }
        const attackTotal = Number(total.value);
        const victimAC = Number(ac.value);
        const monkAC = calculateArmorClass(character, catalogs.equipment, getSelectedCharacterClass(character)).value;
        if (!Number.isInteger(attackTotal) || !Number.isInteger(victimAC) ||
            attackTotal >= monkAC || attackTotal < victimAC) {
          throw new Error("O mesmo total precisa ser menor que sua CA (" + monkAC +
            ") e igual ou maior que a CA do novo alvo (" + victimAC + ").");
        }
        updateActiveCharacter((currentCharacter) => ({
          ...spendKi(currentCharacter, 1),
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), reactionUsed: true },
          monkLastFeatureResult: "Ataque redirecionado: " + total.value + " contra CA " + ac.value + " de " + victim.value.trim() + "."
        }), "Ataque redirecionado. 1 Ki e reação gastos.");
      }, Boolean(turn.reactionUsed) || Number(kiStatus().state?.remaining || 0) < 1);
      return;
    }
    if (subclassId === "drunken-master" && feature.id === "drunken-master-supp-03") {
      note("Sorte do Bêbado: quando tiver desvantagem em ataque, teste ou resistência, gaste 2 Ki para cancelar a desvantagem daquela jogada.");
      button("Cancelar desvantagem na próxima jogada · 2 Ki", () => updateActiveCharacter((currentCharacter) => ({
        ...spendKi(currentCharacter, 2), monkCancelDisadvantageNextRoll: true
      }), "Sorte do Bêbado preparada para a próxima jogada."), Boolean(character.monkCancelDisadvantageNextRoll) || Number(kiStatus().state?.remaining || 0) < 2);
      if (character.monkCancelDisadvantageNextRoll) note("Cancelamento de desvantagem preparado.");
      return;
    }
    if (subclassId === "drunken-master" && feature.id === "drunken-master-supp-04") {
      const names = Array.from({ length: 5 }, (_, index) => input("Alvo do ataque " + (index + 1), ""));
      note("Frenesi Embriagado: depois de ativar Rajada de Golpes, pode realizar até três ataques adicionais, totalizando cinco ataques. Cada ataque deve ter um alvo diferente; o custo total permanece 1 Ki.");
      button("Frenesi Embriagado · cinco ataques · 1 Ki", () => performMonkBonusAttackSequence(5, "Frenesi Embriagado", 1, {
        requireAttackAction: true,
        requireDifferentTargets: true,
        targetNames: names.map((entry) => entry.value)
      }), !turn.attackActionUsed || Boolean(turn.bonusActionUsed) || Number(kiStatus().state?.remaining || 0) < 1);
      return;
    }

    // KENSEI
    if (subclassId === "kensei" && feature.id === "kensei-supp-01") {
      const weapons = (catalogs.equipment || []).filter((item) => {
        if (item?.category !== "weapon") return false;
        const properties = (item.properties || []).map((value) => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
        return !properties.includes("pesada") && !properties.includes("especial");
      }).map((item) => ({ item }));
      const selected = new Set(character.monkKenseiWeaponIds || []);
      const melee = select("Arma Kensei corpo a corpo", [{ value: "", label: "Escolha arma corpo a corpo" },
        ...weapons.filter(({ item }) => item.attackType === "melee").map(({ item }) => ({ value: item.id, label: item.name }))]);
      const ranged = select("Arma Kensei à distância", [{ value: "", label: "Escolha arma à distância" },
        ...weapons.filter(({ item }) => item.attackType === "ranged").map(({ item }) => ({ value: item.id, label: item.name }))]);
      note("Armas Kensei atuais: " + [...selected].map((id) => weapons.find(({ item }) => item.id === id)?.item.name || id).join(", "));
      button("Salvar escolhas Kensei", () => {
        updateActiveCharacter((currentCharacter) => {
          const ids = new Set(currentCharacter.monkKenseiWeaponIds || []);
          if (!melee.value || !ranged.value || melee.value === ranged.value) throw new Error("Escolha uma arma corpo a corpo e outra à distância.");
          if (ids.size && (ids.size < 2 || !ids.has(melee.value) || !ids.has(ranged.value))) {
            throw new Error("As armas iniciais já foram escolhidas. Use os cartões dos níveis 6, 11 e 17 para escolhas adicionais ou substituições.");
          }
          if (!ids.size) { ids.add(melee.value); ids.add(ranged.value); }
          return { ...currentCharacter, monkKenseiWeaponIds: [...ids] };
        }, "Armas Kensei salvas. Elas passam a contar como armas de Monge.");
      }, weapons.length < 2);
      return;
    }
    if (subclassId === "kensei" && feature.id === "kensei-supp-02") {
      note("Aparar Ágil: depois de fazer ataque desarmado como parte da ação Atacar, enquanto mantém arma Kensei corpo a corpo na mão, recebe +2 CA até o início do próximo turno.");
      button("Ativar Aparar Ágil · +2 CA", () => {
        const hasMelee = (character.inventory || []).some((owned) => owned.equipped &&
          (character.monkKenseiWeaponIds || []).includes(owned.itemId) &&
          (getEquipmentItem(owned.itemId) || owned.snapshot || owned).attackType === "melee");
        if (!character.lastAttack?.unarmedStrike || !character.lastAttack?.monkMartialArtsEligible || !hasMelee) {
          throw new Error("Faça um ataque desarmado na ação Atacar enquanto mantém arma Kensei corpo a corpo.");
        }
        updateActiveCharacter((currentCharacter) => ({
          ...currentCharacter,
          monkActiveEffects: [...(currentCharacter.monkActiveEffects || []).filter((effect) => effect.id !== "agile-parry"),
            { id: "agile-parry", name: "Aparar Ágil", description: "+2 CA até o início do próximo turno.", duration: "turn" }]
        }), "Aparar Ágil ativado: +2 CA.");
      }, !character.lastAttack?.unarmedStrike);
      return;
    }
    if (subclassId === "kensei" && feature.id === "kensei-supp-03") {
      note("Disparo Kensei: ação bônus, +1d4 de dano nos acertos à distância com arma Kensei até o fim do turno.");
      button("Ativar Disparo Kensei · ação bônus", () => updateActiveCharacter((currentCharacter) => {
        if (currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
        return {
          ...currentCharacter,
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), bonusActionUsed: true },
          monkActiveEffects: [...(currentCharacter.monkActiveEffects || []).filter((effect) => effect.id !== "kensei-shot"),
            { id: "kensei-shot", name: "Disparo Kensei", description: "+1d4 em acertos à distância com arma Kensei.", duration: "turn" }]
        };
      }, "Disparo Kensei ativado."), Boolean(turn.bonusActionUsed));
      return;
    }
    if (subclassId === "kensei" && feature.id === "kensei-supp-04") {
      const chosen = character.monkKenseiWeaponIds || [];
      const choices = catalogs.equipment.filter((item) => item.category === "weapon" &&
        !chosen.includes(item.id) &&
        !(item.properties || []).some((property) => ["pesada", "especial"].includes(
          String(property).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        )));
      const replace = select("Arma Kensei a substituir (opcional)", [
        { value: "", label: "Adicionar nova escolha" },
        ...chosen.map((id) => ({ value: id, label: "Substituir " + (getEquipmentItem(id)?.name || id) }))
      ]);
      const added = select("Nova arma Kensei", choices.map((item) => ({ value: item.id, label: item.name })));
      button("Salvar escolha adicional do 6º nível", () => {
        const ids = [...(character.monkKenseiWeaponIds || [])];
        if (!added.value) throw new Error("Escolha uma arma válida.");
        if (replace.value) {
          const index = ids.indexOf(replace.value);
          if (index < 0) throw new Error("A arma a substituir não está selecionada.");
          ids.splice(index, 1, added.value);
        } else {
          if (ids.length >= 3) throw new Error("A escolha adicional do 6º nível já foi preenchida; selecione uma arma para substituir.");
          ids.push(added.value);
        }
        if (new Set(ids).size !== ids.length) throw new Error("A arma escolhida já está na lista.");
        updateActiveCharacter((currentCharacter) => ({ ...currentCharacter, monkKenseiWeaponIds: ids }),
          "Escolha adicional do Kensei salva. Total de armas Kensei: " + ids.length + ".");
      }, !choices.length);
      note("Uma Arma com a Lâmina: suas armas Kensei contam como mágicas. Deft Strike: uma vez por turno, ao acertar com arma Kensei, 1 Ki adiciona um dado de Artes Marciais ao dano; o botão aparece após o acerto.");
      return;
    }
    if (subclassId === "kensei" && feature.id === "kensei-supp-05") {
      const chosen = character.monkKenseiWeaponIds || [];
      const choices = catalogs.equipment.filter((item) => item.category === "weapon" &&
        !chosen.includes(item.id) &&
        !(item.properties || []).some((property) => ["pesada", "especial"].includes(
          String(property).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        )));
      const replace = select("Arma Kensei a substituir (opcional)", [
        { value: "", label: "Adicionar nova escolha" },
        ...chosen.map((id) => ({ value: id, label: "Substituir " + (getEquipmentItem(id)?.name || id) }))
      ]);
      const added = select("Nova arma Kensei", choices.map((item) => ({ value: item.id, label: item.name })));
      button("Salvar escolha adicional do 11º nível", () => {
        const ids = [...(character.monkKenseiWeaponIds || [])];
        if (!added.value) throw new Error("Escolha uma arma válida.");
        if (replace.value) {
          const index = ids.indexOf(replace.value);
          if (index < 0) throw new Error("A arma a substituir não está selecionada.");
          ids.splice(index, 1, added.value);
        } else {
          if (ids.length >= 4) throw new Error("A escolha adicional do 11º nível já foi preenchida; selecione uma arma para substituir.");
          ids.push(added.value);
        }
        if (new Set(ids).size !== ids.length) throw new Error("A arma escolhida já está na lista.");
        updateActiveCharacter((currentCharacter) => ({ ...currentCharacter, monkKenseiWeaponIds: ids }),
          "Escolha adicional do Kensei salva. Total de armas Kensei: " + ids.length + ".");
      }, !choices.length);
      const weapons = (character.inventory || []).filter((owned) => (character.monkKenseiWeaponIds || []).includes(owned.itemId));
      const weapon = select("Arma Kensei para afiar", weapons.map((owned) => ({ value: owned.instanceId, label: owned.name || owned.itemId })));
      const cost = input("Pontos de Ki (1 a 3)", 1, "number", 1, 3);
      note("Afiar a Lâmina: ação bônus; +1 a +3 em ataques e danos por 1 minuto. Não funciona em arma que já tenha bônus mágico de ataque/dano.");
      button("Afiar a Lâmina", () => {
        const amount = Number(cost.value);
        const owned = weapons.find((entry) => entry.instanceId === weapon.value);
        if (!owned) throw new Error("Escolha uma arma Kensei.");
        const item = getEquipmentItem(owned.itemId) || owned.snapshot || owned;
        const infusionEffects = owned.infusion?.effects || {};
        const alreadyEnhanced = Number(item.attackBonus || 0) > 0 || Number(item.damageBonus || 0) > 0 ||
          Number(infusionEffects.attackBonusAt10 && Number(character.level) >= 10 ? infusionEffects.attackBonusAt10 : infusionEffects.attackBonus || 0) > 0 ||
          Number(infusionEffects.damageBonusAt10 && Number(character.level) >= 10 ? infusionEffects.damageBonusAt10 : infusionEffects.damageBonus || 0) > 0;
        if (alreadyEnhanced) throw new Error("Afiar a Lâmina não funciona em arma mágica ou infundida que já concede bônus de ataque/dano.");
        if (!Number.isInteger(amount) || amount < 1 || amount > 3) throw new Error("Escolha de 1 a 3 Ki.");
        updateActiveCharacter((currentCharacter) => {
          if (currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
          return {
            ...spendKi(currentCharacter, amount),
            monkTurnState: { ...(currentCharacter.monkTurnState || {}), bonusActionUsed: true },
            monkActiveEffects: [...(currentCharacter.monkActiveEffects || []).filter((effect) => effect.id !== "sharpen-the-blade"),
              { id: "sharpen-the-blade", name: "Afiar a Lâmina", weaponInstanceId: weapon.value, bonus: amount,
                expiresAt: new Date(Date.now() + 60000).toISOString(), description: "+" + amount + " em ataque e dano por 1 minuto." }]
          };
        }, "Afiar a Lâmina: +" + amount + " em ataque e dano, 1 minuto. " + amount + " Ki gastos.");
      }, Boolean(turn.bonusActionUsed) || Number(kiStatus().state?.remaining || 0) < 1);
      return;
    }
    if (subclassId === "kensei" && feature.id === "kensei-supp-06") {
      const chosen = character.monkKenseiWeaponIds || [];
      const choices = catalogs.equipment.filter((item) => item.category === "weapon" &&
        !chosen.includes(item.id) &&
        !(item.properties || []).some((property) => ["pesada", "especial"].includes(
          String(property).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        )));
      const replace = select("Arma Kensei a substituir (opcional)", [
        { value: "", label: "Adicionar nova escolha" },
        ...chosen.map((id) => ({ value: id, label: "Substituir " + (getEquipmentItem(id)?.name || id) }))
      ]);
      const added = select("Nova arma Kensei", choices.map((item) => ({ value: item.id, label: item.name })));
      button("Salvar escolha adicional do 17º nível", () => {
        const ids = [...(character.monkKenseiWeaponIds || [])];
        if (!added.value) throw new Error("Escolha uma arma válida.");
        if (replace.value) {
          const index = ids.indexOf(replace.value);
          if (index < 0) throw new Error("A arma a substituir não está selecionada.");
          ids.splice(index, 1, added.value);
        } else {
          if (ids.length >= 5) throw new Error("A escolha adicional do 17º nível já foi preenchida; selecione uma arma para substituir.");
          ids.push(added.value);
        }
        if (new Set(ids).size !== ids.length) throw new Error("A arma escolhida já está na lista.");
        updateActiveCharacter((currentCharacter) => ({ ...currentCharacter, monkKenseiWeaponIds: ids }),
          "Escolha adicional do Kensei salva. Total de armas Kensei: " + ids.length + ".");
      }, !choices.length);
      const attack = character.lastAttack;
      const misses = (attack?.attacks || []).map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => entry.hit === false && attack?.kenseiWeapon && attack.monkTurnNumber === Number(character.monkTurnNumber || 0));
      note("Precisão Infalível: uma vez por turno, repita um ataque que errou com arma Kensei, desde que não tenha desvantagem.");
      if (misses.length) {
        const chosen = select("Ataque que errou", misses.map(({ entry, index }) => ({ value: String(index), label: "Ataque " + (index + 1) + " · " + entry.total })));
        button("Usar Precisão Infalível", () => {
          updateActiveCharacter((currentCharacter) => {
            const originalAttack = currentCharacter.lastAttack;
            if (!originalAttack?.kenseiWeapon || originalAttack.monkTurnNumber !== Number(currentCharacter.monkTurnNumber || 0)) throw new Error("O ataque não foi feito neste turno com arma Kensei.");
            if (currentCharacter.monkTurnState?.kenseiUnerringUsed) throw new Error("Precisão Infalível já usada.");
            const index = Number(chosen.value);
            const items = [...originalAttack.attacks];
            const missed = items[index];
            if (!missed || missed.hit !== false || missed.rollMode === "disadvantage") throw new Error("Escolha um ataque que errou e não foi feito com desvantagem.");
            const reroll = rollAttack({ attackBonus: originalAttack.attackBonus, targetAC: originalAttack.targetAC, mode: missed.rollMode || originalAttack.rollMode || "normal" });
            items[index] = { ...missed, natural: reroll.natural, rolls: reroll.rolls, total: reroll.total, hit: reroll.hit, critical: reroll.critical };
            const hit = items.some((entry) => entry.hit === true) ? true : items.every((entry) => entry.hit === false) ? false : null;
            return {
              ...currentCharacter,
              lastAttack: { ...originalAttack, attacks: items, hit, critical: items.some((entry) => entry.critical), damageTotal: null,
                summary: originalAttack.summary + " · Precisão Infalível: " + reroll.total },
              monkTurnState: { ...(currentCharacter.monkTurnState || {}), kenseiUnerringUsed: true }
            };
          }, "Precisão Infalível: ataque repetido.");
        }, Boolean(turn.kenseiUnerringUsed));
      }
      return;
    }

    // ALMA SOLAR
    if (subclassId === "sun-soul" && feature.id === "sun-soul-supp-01") {
      note("Raio Solar Radiante: ataque mágico à distância, alcance 9 m, usa Destreza + proficiência e causa dado de Artes Marciais + Destreza de dano radiante. Dois raios adicionais como ação bônus custam 1 Ki após a ação Atacar.");
      button("Raio Solar · ação Atacar", () => performMonkSunBoltSequence(getClassAttackCount("monk", level), "Raio Solar Radiante", false),
        Boolean(turn.actionUsed) || Boolean(turn.attackActionUsed));
      button("Dois Raios Solares adicionais · ação bônus · 1 Ki", () => performMonkSunBoltSequence(2, "Raios Solares adicionais", true),
        !turn.attackActionUsed || Boolean(turn.bonusActionUsed) || Number(kiStatus().state?.remaining || 0) < 1);
      return;
    }
    if (subclassId === "sun-soul" && feature.id === "sun-soul-supp-02") {
      const spellLimit = getMonkElementalSpellKiLimit(level);
      const extra = input("Ki adicional para ampliar Mãos Flamejantes", 0, "number", 0, Math.max(0, spellLimit - 2));
      const modifier = saveModifier("Modificador de resistência de Destreza do alvo");
      note("Golpe Solar Abrasador: após a ação Atacar, ação bônus e 2 Ki. Cada Ki adicional aumenta o círculo de Mãos Flamejantes em um; o total gasto não pode exceder metade do nível de Monge.");
      button("Conjurar Mãos Flamejantes · ação bônus", () => {
        if (!turn.attackActionUsed || turn.bonusActionUsed) throw new Error("Use a ação Atacar e mantenha a ação bônus disponível.");
        const added = Number(extra.value);
        const totalCost = 2 + added;
        if (!Number.isInteger(added) || added < 0 || totalCost > getMonkElementalSpellKiLimit(level)) {
          throw new Error("Ki total excede o limite de " + getMonkElementalSpellKiLimit(level) + " pontos deste nível.");
        }
        const roll = rollDice({ count: 3 + added, sides: 6 });
        const save = rollD20Test({ modifier: Number(modifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" });
        const damage = save.success ? Math.floor(roll.total / 2) : roll.total;
        updateActiveCharacter((currentCharacter) => ({
          ...spendKi(currentCharacter, totalCost),
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), bonusActionUsed: true },
          monkLastFeatureResult: "Mãos Flamejantes: " + (3 + added) + "d6 = " + roll.total +
            "; resistência de Destreza " + save.total + " contra CD " + getKiSaveDC(currentCharacter) +
            (save.success ? " — sucesso, metade (" + damage + ")" : " — falha, " + damage + " de fogo") + ". Confira o cone."
        }), "Golpe Solar Abrasador usado. " + totalCost + " Ki gastos.");
      }, !turn.attackActionUsed || Boolean(turn.bonusActionUsed) || Number(kiStatus().state?.remaining || 0) < 2);
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      return;
    }
    if (subclassId === "sun-soul" && feature.id === "sun-soul-supp-03") {
      const extra = input("Ki adicional (0 a 3)", 0, "number", 0, 3);
      const modifier = saveModifier("Modificador de resistência de Constituição do alvo");
      const area = target("Alvos ou ponto da explosão");
      note("Explosão Solar Abrasadora: ação, alcance 45 m, raio 6 m. Base 2d6 radiante; cada Ki adicional (até 3) acrescenta 2d6. Sucesso na resistência significa zero dano.");
      button("Arremessar Explosão Solar · ação", () => {
        if (turn.actionUsed) throw new Error("Sua ação já foi usada.");
        const added = Number(extra.value);
        if (!Number.isInteger(added) || added < 0 || added > 3) throw new Error("Escolha 0 a 3 Ki adicionais.");
        const roll = rollDice({ count: 2 + 2 * added, sides: 6 });
        const save = rollD20Test({ modifier: Number(modifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" });
        updateActiveCharacter((currentCharacter) => ({
          ...(added ? spendKi(currentCharacter, added) : currentCharacter),
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), actionUsed: true },
          monkLastFeatureResult: "Explosão Solar em " + (area.value.trim() || "área escolhida") + ": " + (2 + 2 * added) +
            "d6 radiante = " + roll.total + "; Constituição " + save.total + " vs CD " + getKiSaveDC(currentCharacter) +
            (save.success ? " — sucesso, sem dano." : " — falha, " + roll.total + " de dano.") + " Alcance 45 m, raio 6 m."
        }), "Explosão Solar Abrasadora usada. " + added + " Ki adicionais gastos.");
      }, Boolean(turn.actionUsed) || Number(kiStatus().state?.remaining || 0) < Number(extra.value || 0));
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      return;
    }
    if (subclassId === "sun-soul" && feature.id === "sun-soul-supp-04") {
      note("Escudo Solar: aura de luz plena 9 m e penumbra por mais 9 m. Quando uma criatura acerta você com ataque corpo a corpo, sua reação causa 5 + Sabedoria de dano radiante.");
      button(active("sun-shield") ? "Apagar Escudo Solar" : "Acender Escudo Solar · ação bônus", () => updateActiveCharacter((currentCharacter) => ({
        ...currentCharacter,
        monkTurnState: active("sun-shield") ? (currentCharacter.monkTurnState || {}) : { ...(currentCharacter.monkTurnState || {}), bonusActionUsed: true },
        monkActiveEffects: (currentCharacter.monkActiveEffects || []).filter((effect) => effect.id !== "sun-shield")
          .concat(active("sun-shield") ? [] : [{ id: "sun-shield", name: "Escudo Solar", description: "Luz plena 9 m e penumbra por mais 9 m.", duration: "until-disabled" }])
      }), active("sun-shield") ? "Escudo Solar apagado." : "Escudo Solar aceso."),
      Boolean(turn.bonusActionUsed) && !active("sun-shield"));
      if (active("sun-shield")) button("Escudo Solar · reação", () => updateActiveCharacter((currentCharacter) => {
        if (currentCharacter.monkTurnState?.reactionUsed) throw new Error("Sua reação já foi usada.");
        return {
          ...currentCharacter,
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), reactionUsed: true },
          monkLastFeatureResult: "Escudo Solar causa " + (5 + getAbilityModifier(Number(currentCharacter.abilityScores?.wisdom ?? 10))) + " de dano radiante ao atacante."
        };
      }, "Escudo Solar: reação usada."), Boolean(turn.reactionUsed));
      return;
    }

    // MISERICÓRDIA
    if (subclassId === "mercy" && feature.id === "mercy-supp-01") {
      note("Instrumentos da Misericórdia: proficiência em Intuição, Medicina e kit de herbalismo; recebe uma máscara especial.");
      return;
    }
    if (subclassId === "mercy" && feature.id === "mercy-supp-02") {
      const targetName = target("Criatura tocada para curar");
      note("Mão da Cura: ação, 1 Ki; cura um dado de Artes Marciais + Sabedoria. Ao usar Rajada, pode substituir um ataque pela cura sem Ki.");
      button("Mão da Cura · ação · 1 Ki", () => {
        const amount = Math.max(0, rollDice({ count: 1, sides: Number(getMartialArtsDie(level).slice(2)) }).total +
          getAbilityModifier(Number(character.abilityScores?.wisdom ?? 10)));
        const who = targetName.value.trim() || character.name || "alvo tocado";
        updateActiveCharacter((currentCharacter) => {
          if (currentCharacter.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada.");
          const spent = spendKi(currentCharacter, 1);
          const self = who.toLowerCase() === String(currentCharacter.name || "").toLowerCase();
          return {
            ...(self ? applyHealingToCharacter(spent, amount) : spent),
            monkTurnState: { ...(spent.monkTurnState || {}), actionUsed: true },
            monkLastFeatureResult: "Mão da Cura: " + amount + " PV para " + who + "."
          };
        }, "Mão da Cura usada. 1 Ki gasto; cura " + amount + " PV em " + who + ".");
      }, Boolean(turn.actionUsed) || Number(kiStatus().state?.remaining || 0) < 1);
      return;
    }
    if (subclassId === "mercy" && feature.id === "mercy-supp-03") {
      note("Mão do Dano: uma vez por turno, ao acertar com golpe desarmado, gaste 1 Ki para somar dado de Artes Marciais + Sabedoria de dano necrótico. O botão aparecerá após o acerto.");
      return;
    }
    if (subclassId === "mercy" && feature.id === "mercy-supp-04") {
      note("Toque do Médico: Mão da Cura também pode encerrar doença, Cego, Surdo, Paralisado, Envenenado ou Atordoado. Mão do Dano também envenena o alvo até o fim do seu próximo turno.");
      return;
    }
    if (subclassId === "mercy" && feature.id === "mercy-supp-05") {
      note("Rajada de Cura e Dano: ao usar Rajada, pode substituir cada ataque por Mão da Cura sem Ki; Mão do Dano pode ser usada na Rajada sem Ki, mas continua limitada a uma vez por turno.");
      return;
    }
    if (subclassId === "mercy" && feature.id === "mercy-supp-06") {
      const who = target("Criatura morta nas últimas 24 horas");
      const used = (character.monkFeatureUses || []).includes("mercy-ultimate");
      button("Mão da Misericórdia Suprema · 5 Ki", () => {
        const name = who.value.trim();
        if (!name) throw new Error("Informe a criatura a ressuscitar.");
        const roll = rollDice({ count: 4, sides: 10, modifier: getAbilityModifier(Number(character.abilityScores?.wisdom ?? 10)) });
        updateActiveCharacter((currentCharacter) => {
          if ((currentCharacter.monkFeatureUses || []).includes("mercy-ultimate")) throw new Error("Já usada desde o último descanso longo.");
          if (currentCharacter.monkTurnState?.actionUsed) throw new Error("Sua ação já foi usada.");
          return {
            ...spendKi(currentCharacter, 5),
            monkTurnState: { ...(currentCharacter.monkTurnState || {}), actionUsed: true },
            monkFeatureUses: [...(currentCharacter.monkFeatureUses || []), "mercy-ultimate"],
            monkLastFeatureResult: name + " ressuscitado com " + roll.total + " PV (4d10 + Sabedoria). Confirme que morreu há no máximo 24 horas."
          };
        }, "Mão da Misericórdia Suprema: 5 Ki gastos; " + name + " retorna com " + roll.total + " PV.");
      }, Boolean(turn.actionUsed) || used || Number(kiStatus().state?.remaining || 0) < 5);
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      return;
    }

    // EU ASTRAL
    if (subclassId === "astral-self" && feature.id === "astral-self-supp-01") {
      note("Braços do Eu Astral: ação bônus, 1 Ki, 10 minutos. Golpes desarmados usam Sabedoria, causam dano de força e ganham +1,5 m de alcance. Ao manifestar, cada criatura visível escolhida a até 3 m faz resistência de Destreza ou sofre 2 dados de Artes Marciais de força (metade no sucesso).");
      const targets = Array.from({ length: 5 }, (_, index) => ({
        name: input("Criatura " + (index + 1) + " na área de 3 m", ""),
        modifier: input("Modificador de resistência de Destreza · criatura " + (index + 1), 0, "number", -20, 30)
      }));
      button(active("astral-arms") ? "Encerrar Braços Astrais" : "Manifestar Braços Astrais · 1 Ki · ação bônus", () => {
        updateActiveCharacter((currentCharacter) => {
          const hasArms = (currentCharacter.monkActiveEffects || []).some((effect) =>
            effect.id === "astral-arms" && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
          );
          if (hasArms) return {
            ...currentCharacter,
            monkActiveEffects: (currentCharacter.monkActiveEffects || []).filter((effect) => effect.id !== "astral-arms")
          };
          if (currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
          const spent = spendKi(currentCharacter, 1);
          const damageRoll = rollDice({ count: 2, sides: Number(getMartialArtsDie(Number(currentCharacter.level || 1)).slice(2)) });
          const results = targets.filter((entry) => entry.name.value.trim()).map((entry) => {
            const save = rollD20Test({
              modifier: Number(entry.modifier.value) || 0,
              dc: getKiSaveDC(currentCharacter),
              mode: "normal"
            });
            const damage = save.success ? Math.floor(damageRoll.total / 2) : damageRoll.total;
            return entry.name.value.trim() + ": Destreza " + save.total + " contra CD " + getKiSaveDC(currentCharacter) +
              (save.success ? " — sucesso, metade (" + damage + ")" : " — falha, " + damage) + " de dano de força.";
          });
          return {
            ...spent,
            monkTurnState: { ...(spent.monkTurnState || {}), bonusActionUsed: true },
            monkActiveEffects: [...(spent.monkActiveEffects || []).filter((effect) => effect.id !== "astral-arms"),
              { id: "astral-arms", name: "Braços do Eu Astral", description: "Usa Sabedoria, dano de força e alcance +1,5 m.",
                expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString() }],
            monkLastFeatureResult: "Braços Astrais manifestados: 1 Ki, ação bônus e duração de 10 minutos." +
              (results.length ? " Explosão inicial: " + damageRoll.total + " de força antes da resistência; " + results.join(" · ") : "")
          };
        }, active("astral-arms") ? "Braços Astrais encerrados." : "Braços Astrais manifestados. 1 Ki gasto.");
      }, Boolean(turn.bonusActionUsed) && !active("astral-arms") ||
        Number(kiStatus().state?.remaining || 0) < 1 && !active("astral-arms"));
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      return;
    }
    if (subclassId === "astral-self" && feature.id === "astral-self-supp-02") {
      note("Visagem do Eu Astral: ação bônus, 1 Ki, 10 minutos; vê na escuridão mágica e não mágica a 36 m, ganha vantagem em Intuição e Intimidação e comunicação/voz especial.");
      button(active("astral-visage") ? "Encerrar Visagem Astral" : "Manifestar Visagem Astral · 1 Ki", () => updateActiveCharacter((currentCharacter) => {
        if (!active("astral-visage") && currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
        const spent = active("astral-visage") ? currentCharacter : spendKi(currentCharacter, 1);
        const next = (spent.monkActiveEffects || []).filter((effect) => effect.id !== "astral-visage");
        if (!active("astral-visage")) next.push({
          id: "astral-visage", name: "Visagem do Eu Astral", description: "Visão no escuro 36 m; vantagem em Intuição/Intimidação; voz e comunicação ampliadas.",
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString()
        });
        return {
          ...spent,
          monkActiveEffects: next,
          monkTurnState: !active("astral-visage") ? { ...(spent.monkTurnState || {}), bonusActionUsed: true } : (spent.monkTurnState || {})
        };
      }, active("astral-visage") ? "Visagem Astral encerrada." : "Visagem Astral manifestada; 1 Ki gasto."),
      Boolean(turn.bonusActionUsed) && !active("astral-visage") || Number(kiStatus().state?.remaining || 0) < 1 && !active("astral-visage"));
      return;
    }
    if (subclassId === "astral-self" && feature.id === "astral-self-supp-03") {
      note("Corpo do Eu Astral: ação bônus, 1 Ki, duração de 10 minutos; exige Braços e Visagem ativos. Enquanto os três estão manifestados, Defletir Energia usa reação para reduzir dano ácido, frio, fogo, força, elétrico ou trovejante em 1d10 + Sabedoria; uma vez por turno, Braços Empoderados adiciona um dado de Artes Marciais a um acerto dos braços.");
      button(active("astral-body") ? "Encerrar Corpo Astral" : "Manifestar Corpo Astral · 1 Ki · ação bônus", () => {
        updateActiveCharacter((currentCharacter) => {
          const currentEffects = currentCharacter.monkActiveEffects || [];
          const hasArms = currentEffects.some((effect) => effect.id === "astral-arms" && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
          const hasVisage = currentEffects.some((effect) => effect.id === "astral-visage" && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
          const hasBody = currentEffects.some((effect) => effect.id === "astral-body" && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
          if (hasBody) return { ...currentCharacter, monkActiveEffects: currentEffects.filter((effect) => effect.id !== "astral-body") };
          if (!hasArms || !hasVisage) throw new Error("Manifestar Braços e Visagem antes do Corpo Astral.");
          if (currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
          const spent = spendKi(currentCharacter, 1);
          return {
            ...spent,
            monkTurnState: { ...(spent.monkTurnState || {}), bonusActionUsed: true },
            monkActiveEffects: [...(spent.monkActiveEffects || []).filter((effect) => effect.id !== "astral-body"),
              { id: "astral-body", name: "Corpo do Eu Astral", description: "Defletir Energia e Braços Empoderados disponíveis.", expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString() }]
          };
        }, active("astral-body") ? "Corpo Astral encerrado." : "Corpo Astral manifestado; 1 Ki gasto.");
      }, Boolean(turn.bonusActionUsed) && !active("astral-body") || Number(kiStatus().state?.remaining || 0) < 1 && !active("astral-body"));
      const type = select("Tipo de dano a defletir", ["ácido","frio","fogo","força","elétrico","trovejante"].map((value) => ({ value, label: value })));
      const damage = input("Dano recebido", 10, "number", 0, 9999);
      button("Defletir Energia · reação", () => {
        if (!active("astral-body")) throw new Error("Manifestar Braços e Visagem para ativar Corpo Astral.");
        if (turn.reactionUsed) throw new Error("Sua reação já foi usada.");
        const roll = rollDice({ count: 1, sides: 10 });
        const reduction = Math.max(1, roll.total + getAbilityModifier(Number(character.abilityScores?.wisdom ?? 10)));
        updateActiveCharacter((currentCharacter) => ({
          ...currentCharacter,
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), reactionUsed: true },
          monkLastFeatureResult: "Defletir Energia (" + type.value + "): redução " + reduction + "; dano restante " + Math.max(0, Number(damage.value) - reduction) + "."
        }), "Defletir Energia usado; confira o dano restante.");
      }, Boolean(turn.reactionUsed) || !active("astral-body"));
      return;
    }
    if (subclassId === "astral-self" && feature.id === "astral-self-supp-04") {
      note("Eu Astral Desperto: ação bônus, 5 Ki, 10 minutos; manifesta braços, visagem e corpo, recebe +2 CA e três ataques na ação Atacar se todos forem com os braços.");
      button("Despertar Eu Astral · 5 Ki", () => updateActiveCharacter((currentCharacter) => {
        if (currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
        const spent = spendKi(currentCharacter, 5);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
        return {
          ...spent,
          monkTurnState: { ...(spent.monkTurnState || {}), bonusActionUsed: true },
          monkActiveEffects: [
            ...(spent.monkActiveEffects || []).filter((effect) => !["astral-arms","astral-visage","astral-body","astral-awakened"].includes(effect.id)),
            ...["astral-arms","astral-visage","astral-body","astral-awakened"].map((id) => ({
              id, name: "Eu Astral Desperto", description: "+2 CA; três ataques na ação Atacar usando braços astrais.", expiresAt
            }))
          ]
        };
      }, "Eu Astral Desperto ativado por 10 minutos; 5 Ki gastos."), Boolean(turn.bonusActionUsed) || Number(kiStatus().state?.remaining || 0) < 5);
      return;
    }

    // LONGA MORTE
    if (subclassId === "long-death" && feature.id === "long-death-audit-01") {
      note("Toque da Morte: ao reduzir uma criatura a 0 PV a até 1,5 m, recebe PV temporários iguais a Sabedoria + nível de Monge (mínimo 1).");
      button("Registrar Toque da Morte", () => {
        const temp = Math.max(1, getAbilityModifier(Number(character.abilityScores?.wisdom ?? 10)) + level);
        updateActiveCharacter((currentCharacter) => ({
          ...currentCharacter, temporaryHp: Math.max(Number(currentCharacter.temporaryHp || 0), temp),
          monkLastFeatureResult: "Toque da Morte: +" + temp + " PV temporários."
        }), "Toque da Morte: " + temp + " PV temporários.");
      });
      return;
    }
    if (subclassId === "long-death" && feature.id === "long-death-audit-02") {
      const modifier = saveModifier("Modificador de resistência de Sabedoria");
      const count = input("Número de criaturas visíveis a até 9 m", 1, "number", 1, 50);
      note("Hora da Ceifa: ação; criaturas que falhem em resistência de Sabedoria ficam Amedrontadas até o fim do próximo turno.");
      button("Usar Hora da Ceifa · ação", () => {
        const amount = Number(count.value);
        if (turn.actionUsed) throw new Error("Sua ação já foi usada.");
        if (!Number.isInteger(amount) || amount < 1 || amount > 50) throw new Error("Informe de 1 a 50 alvos.");
        const results = Array.from({ length: amount }, (_, index) => {
          const save = rollD20Test({ modifier: Number(modifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" });
          return "Alvo " + (index + 1) + ": " + save.total + (save.success ? " resistiu" : " Amedrontado");
        });
        updateActiveCharacter((currentCharacter) => ({
          ...currentCharacter,
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), actionUsed: true },
          monkLastFeatureResult: "Hora da Ceifa · CD " + getKiSaveDC(currentCharacter) + ": " + results.join(" · ")
        }), "Hora da Ceifa usada. Aplique Amedrontado aos alvos que falharam.");
      }, Boolean(turn.actionUsed));
      return;
    }
    if (subclassId === "long-death" && feature.id === "long-death-audit-03") {
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = Boolean(character.monkAutoMasteryOfDeath);
      const label = document.createElement("label");
      label.append(toggle, document.createTextNode(" Gastar 1 Ki automaticamente para permanecer com 1 PV"));
      card.append(label);
      button("Salvar preferência de Maestria da Morte", () => updateActiveCharacter((currentCharacter) => ({
        ...currentCharacter, monkAutoMasteryOfDeath: toggle.checked
      }), toggle.checked ? "Maestria da Morte automática ativada." : "Maestria da Morte automática desativada."));
      note("O efeito não exige ação. Dano massivo ainda pode causar morte instantânea.");
      return;
    }
    if (subclassId === "long-death" && feature.id === "long-death-audit-04") {
      const cost = input("Ki a gastar (1 a 10)", 1, "number", 1, 10);
      const modifier = saveModifier("Modificador de resistência de Constituição");
      const who = target("Criatura tocada");
      note("Toque da Longa Morte: ação, alcance de toque; 2d10 necrótico por Ki; resistência de Constituição reduz à metade.");
      button("Usar Toque da Longa Morte", () => {
        const amount = Number(cost.value);
        if (!Number.isInteger(amount) || amount < 1 || amount > 10) throw new Error("Escolha de 1 a 10 Ki.");
        if (turn.actionUsed) throw new Error("Sua ação já foi usada.");
        const roll = rollDice({ count: amount * 2, sides: 10 });
        const save = rollD20Test({ modifier: Number(modifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" });
        const damage = save.success ? Math.floor(roll.total / 2) : roll.total;
        updateActiveCharacter((currentCharacter) => ({
          ...spendKi(currentCharacter, amount),
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), actionUsed: true },
          monkLastFeatureResult: "Toque da Longa Morte em " + (who.value.trim() || "alvo") + ": " + (amount * 2) +
            "d10 = " + roll.total + "; Constituição " + save.total + " vs CD " + getKiSaveDC(currentCharacter) +
            (save.success ? " — sucesso, metade (" + damage + ")" : " — falha, dano (" + damage + ")") + "."
        }), "Toque da Longa Morte usado; " + amount + " Ki gastos.");
      }, Boolean(turn.actionUsed) || Number(kiStatus().state?.remaining || 0) < Number(cost.value || 1));
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      return;
    }

    // DRAGÃO ASCENDENTE
    if (subclassId === "ascendant-dragon" && feature.id === "ascendant-dragon-audit-01") {
      const type = select("Tipo de dano dracônico", ["contundente","ácido","frio","fogo","elétrico","veneno"].map((value) => ({ value, label: value })), character.monkDragonDamageType || "fogo");
      button("Salvar tipo de dano dracônico", () => updateActiveCharacter((currentCharacter) => ({
        ...currentCharacter, monkDragonDamageType: type.value
      }), "Tipo de dano dracônico definido: " + type.value + "."));
      note("Discípulo Dracônico: aprende Dracônico; pode converter o tipo dos golpes desarmados em ácido, frio, fogo, elétrico ou veneno. Presença Dracônica usa reação para repetir teste de Intimidação ou Persuasão falho; uma falha repetida mantém o recurso, um sucesso consome até descanso longo.");
      const skill = select("Teste de Carisma", [{ value: "intimidation", label: "Intimidação" }, { value: "persuasion", label: "Persuasão" }]);
      const modifier = input("Modificador total do teste", 0, "number", -20, 30);
      const dc = input("CD original do teste", 15, "number", 0, 100);
      button("Presença Dracônica · repetir teste · reação", () => {
        if (turn.reactionUsed || character.monkDragonPresenceUsed) throw new Error("Reação indisponível ou uso já consumido.");
        const reroll = rollD20Test({ modifier: Number(modifier.value) || 0, dc: Number(dc.value), mode: "normal" });
        updateActiveCharacter((currentCharacter) => ({
          ...currentCharacter,
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), reactionUsed: true },
          monkDragonPresenceUsed: reroll.success || Boolean(currentCharacter.monkDragonPresenceUsed),
          monkLastFeatureResult: skill.value + ": repetição " + reroll.total + (reroll.success ? " — sucesso; uso consumido até descanso longo." : " — falha; ainda pode tentar novamente.")
        }), "Presença Dracônica usada; confira o resultado.");
      }, Boolean(turn.reactionUsed) || Boolean(character.monkDragonPresenceUsed));
      return;
    }
    if (subclassId === "ascendant-dragon" && feature.id === "ascendant-dragon-audit-02") {
      const shape = select("Formato do Sopro", [{ value: "cone", label: "Cone de 6 m" }, { value: "line", label: "Linha de 9 m × 1,5 m" }]);
      const type = select("Tipo de dano", ["ácido","frio","fogo","elétrico","veneno"].map((value) => ({ value, label: value })), character.monkDragonDamageType || "fogo");
      const modifier = saveModifier("Modificador de resistência de Destreza");
      let augmentBreath = null;
      if (level >= 17) {
        augmentBreath = document.createElement("input");
        augmentBreath.type = "checkbox";
        const augmentLabel = document.createElement("label");
        augmentLabel.append(augmentBreath, document.createTextNode(" Ampliar Sopro · +1 Ki · área maior e 4 dados"));
        card.append(augmentLabel);
      }
      const used = Number(character.monkDragonBreathUsesSpent || 0);
      const maximum = Number(character.proficiencyBonus || getProficiencyBonus(level));
      const freeUses = Math.max(0, maximum - used);
      note("Sopro do Dragão substitui um ataque da ação Atacar. Usos gratuitos: " + used + "/" + maximum + " por descanso longo; após esgotar, cada uso custa 2 Ki. Dano: 2 dados de Artes Marciais (3 no nível 11+).");
      button("Sopro do Dragão · substituir um ataque", () => {
        if (turn.actionUsed || turn.attackActionUsed) throw new Error("Escolha o Sopro antes de iniciar a ação Atacar.");
        const enhanced = Boolean(augmentBreath?.checked);
        const die = Number(getMartialArtsDie(level).slice(2));
        const dice = enhanced ? 4 : level >= 11 ? 3 : 2;
        const roll = rollDice({ count: dice, sides: die });
        const save = rollD20Test({ modifier: Number(modifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" });
        const damage = save.success ? Math.floor(roll.total / 2) : roll.total;
        const cost = (freeUses > 0 ? 0 : 2) + (enhanced ? 1 : 0);
        updateActiveCharacter((currentCharacter) => ({
          ...(cost ? spendKi(currentCharacter, cost) : currentCharacter),
          monkDragonBreathUsesSpent: freeUses > 0 ? Number(currentCharacter.monkDragonBreathUsesSpent || 0) + 1 : Number(currentCharacter.monkDragonBreathUsesSpent || 0),
          monkDragonDamageType: type.value,
          monkDragonBreathResult: "Sopro do Dragão (" + shape.value + ", " + type.value + "): " + dice + "d" + die + " = " + roll.total +
            "; Destreza " + save.total + " vs CD " + getKiSaveDC(currentCharacter) +
            (save.success ? " — sucesso, metade (" + damage + ")" : " — falha, dano (" + damage + ")") + "." +
            (enhanced ? " Sopro ampliado: cone 18 m ou linha 27 m." : ""),
          monkTurnState: { ...(currentCharacter.monkTurnState || {}), actionUsed: true, attackActionUsed: true },
          monkAttackReplacementsRemaining: Math.max(0, getClassAttackCount("monk", Number(currentCharacter.level || 1)) - 1)
        }), "Sopro do Dragão usado. " + (cost ? cost + " Ki gastos." : "Uso gratuito gasto.") +
          (level >= 5 ? " Há um ataque da ação Atacar ainda disponível." : ""));
      }, Boolean(turn.actionUsed) || Boolean(turn.attackActionUsed) ||
        Number(kiStatus().state?.remaining || 0) < ((freeUses <= 0 ? 2 : 0) + (augmentBreath?.checked ? 1 : 0)));
      if (character.monkDragonBreathResult) note(character.monkDragonBreathResult);
      return;
    }
    if (subclassId === "ascendant-dragon" && feature.id === "ascendant-dragon-audit-03") {
      const used = Number(character.monkDragonWingsSpent || 0);
      const maximum = Number(character.proficiencyBonus || getProficiencyBonus(level));
      note("Asas Desdobradas: ao usar Passo do Vento, ganha voo igual ao deslocamento de caminhada até o fim do turno. Usos: " + used + "/" + maximum + " por descanso longo. O Ki é o custo de Passo do Vento.");
      if (active("dragon-wings")) note("Asas espectrais ativas: voo igual ao deslocamento de caminhada até o fim do turno.");
      return;
    }
    if (subclassId === "ascendant-dragon" && feature.id === "ascendant-dragon-audit-04") {
      const mode = select("Aspecto do Dragão", [
        { value: "fear", label: "Presença Aterradora" },
        { value: "resistance", label: "Resistência Elemental" }
      ], character.monkActiveEffects?.find((effect) => effect.id === "dragon-aspect")?.mode || "fear");
      const type = select("Tipo de dano para resistência", ["ácido","frio","fogo","elétrico","veneno"].map((value) => ({ value, label: value })),
        character.monkDragonDamageType || "fogo");
      const fearModifier = saveModifier("Modificador de resistência de Sabedoria");
      const fearTarget = target("Alvo da Presença Aterradora (até 9 m)");
      const furyNames = input("Alvos da Fúria Explosiva (separados por vírgula)", "");
      const furyModifier = saveModifier("Modificador de resistência de Destreza dos alvos");
      const furyType = select("Dano da Fúria Explosiva", ["ácido","frio","fogo","elétrico","veneno"].map((value) => ({ value, label: value })), type.value);
      const existingAspect = character.monkActiveEffects?.find((effect) => effect.id === "dragon-aspect" &&
        (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
      const freeUsed = Boolean(character.monkDragonAspectFreeUsed);
      const cost = freeUsed ? 3 : 0;
      if (existingAspect) {
        note("Aspecto do Dragão ativo: aura de 9 m, duração de até 1 minuto. Modo atual: " +
          (existingAspect.mode === "fear" ? "Presença Aterradora" : "Resistência a " + existingAspect.damageType) + ".");
        if (existingAspect.mode === "fear") {
          button("Presença Aterradora · escolher alvo · ação bônus", () => {
            const name = fearTarget.value.trim();
            if (!name) throw new Error("Informe uma criatura dentro da aura de 9 m.");
            const save = rollD20Test({ modifier: Number(fearModifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" });
            updateActiveCharacter((currentCharacter) => {
              if (currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
              return {
                ...currentCharacter,
                monkTurnState: { ...(currentCharacter.monkTurnState || {}), bonusActionUsed: true },
                monkLastFeatureResult: "Presença Aterradora contra " + name + ": Sabedoria " + save.total +
                  " contra CD " + getKiSaveDC(currentCharacter) + (save.success ? " — resistiu." : " — Amedrontado por até 1 minuto; pode repetir a resistência ao fim de cada turno.")
              };
            }, "Presença Aterradora aplicada a " + name + ".");
          }, Boolean(turn.bonusActionUsed));
        }
        if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
        return;
      }
      note("Aspecto do Dragão: ação bônus, aura de 9 m por 1 minuto. Uma ativação gratuita por descanso longo; ativações adicionais custam 3 Ki.");
      note("Presença Aterradora pode escolher um alvo ao ativar e, nos turnos seguintes, escolher outro alvo com uma ação bônus. Resistência elemental protege você e aliados na aura.");
      button("Ativar Aspecto do Dragão" + (cost ? " · 3 Ki" : " · gratuito"), () => {
        const fearName = fearTarget.value.trim();
        if (mode.value === "fear" && !fearName) throw new Error("Informe uma criatura a até 9 m para a Presença Aterradora.");
        const fearSave = mode.value === "fear"
          ? rollD20Test({ modifier: Number(fearModifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" })
          : null;
        const furyTargets = level >= 17
          ? [...new Set(furyNames.value.split(",").map((name) => name.trim()).filter(Boolean))]
          : [];
        const furyRoll = furyTargets.length ? rollDice({ count: 3, sides: 10 }) : null;
        const furyResults = furyRoll ? furyTargets.map((name) => {
          const save = rollD20Test({ modifier: Number(furyModifier.value) || 0, dc: getKiSaveDC(character), mode: "normal" });
          return name + ": Destreza " + save.total + " contra CD " + getKiSaveDC(character) +
            (save.success ? " — resistiu." : " — falhou, " + furyRoll.total + " de dano " + furyType.value + ".");
        }) : [];
        const result = [
          mode.value === "fear"
            ? "Presença Aterradora contra " + fearName + ": Sabedoria " + fearSave.total + " contra CD " + getKiSaveDC(character) +
              (fearSave.success ? " — resistiu." : " — Amedrontado por até 1 minuto; repete o teste ao fim de cada turno.")
            : "Você e aliados a até 9 m recebem resistência a " + type.value + " por até 1 minuto.",
          ...(furyResults.length ? ["Fúria Explosiva (3d10 " + furyType.value + "): " + furyResults.join(" · ")] : [])
        ].join(" ");
        updateActiveCharacter((currentCharacter) => {
          if (currentCharacter.monkTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
          const spent = cost ? spendKi(currentCharacter, cost) : currentCharacter;
          return {
            ...spent,
            monkDragonAspectFreeUsed: true,
            monkTurnState: { ...(spent.monkTurnState || {}), bonusActionUsed: true },
            monkActiveEffects: [...(spent.monkActiveEffects || []).filter((effect) => effect.id !== "dragon-aspect"),
              { id: "dragon-aspect", name: "Aspecto do Dragão", mode: mode.value, damageType: type.value,
                description: mode.value === "fear" ? "Aura de 9 m: Presença Aterradora." : "Aura de 9 m: resistência a " + type.value + ".", duration: "minute" }],
            monkLastFeatureResult: result
          };
        }, "Aspecto do Dragão ativado. " + (cost ? "3 Ki gastos." : "Uso gratuito gasto.") +
          (furyResults.length ? " Fúria Explosiva resolvida na ativação." : ""));
      }, Boolean(turn.bonusActionUsed) || (cost > 0 && Number(kiStatus().state?.remaining || 0) < cost));
      return;
    }
        if (subclassId === "ascendant-dragon" && feature.id === "ascendant-dragon-audit-05") {
      note("Aspecto Ascendente: visão às cegas 3 m. Sopro Ampliado: ao usar Sopro do Dragão, +1 Ki transforma a área em cone de 18 m ou linha de 27 m e aumenta o dano para 4 dados de Artes Marciais. Fúria Explosiva: é resolvida automaticamente na ativação do Aspecto do Dragão; cada criatura nomeada deve falhar em Destreza para sofrer 3d10 do tipo elemental escolhido.");
      if (character.monkLastFeatureResult) note(character.monkLastFeatureResult);
      return;
    }
  }  function appendFighterFeatureControls(card, feature, character) {
    if (character?.classId !== "fighter") return;
    const level = Number(character.level || 1);
    const turn = character.fighterTurnState || {};
    const note = (message) => {
      const p = document.createElement("p");
      p.className = "resource-rule-note";
      p.textContent = message;
      card.append(p);
    };
    const button = (label, handler, disabled = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button button-secondary";
      b.textContent = label;
      b.disabled = Boolean(disabled);
      b.addEventListener("click", () => {
        try { handler(); }
        catch (error) {
          game.restResult.textContent = error.message || "Não foi possível usar esta característica.";
          game.restResult.className = "result-line error";
        }
      });
      card.append(b);
      return b;
    };
    const resource = (id) => {
      const definitions = getCharacterResourceDefinitions(findCharacter(selectedCharacterId) || character);
      const definition = definitions.find((entry) => entry.resource?.id === id);
      const state = definition
        ? getResourceStateForCharacter(findCharacter(selectedCharacterId) || character, definitions)[definition.key]
        : null;
      return { definition, state, definitions };
    };
    const spend = (current, id, amount = 1) => {
      const definitions = getCharacterResourceDefinitions(current);
      const definition = definitions.find((entry) => entry.resource?.id === id);
      if (!definition) throw new Error("Recurso " + id + " não encontrado.");
      const state = getResourceStateForCharacter(current, definitions);
      if (Number(state[definition.key]?.remaining || 0) < amount) {
        throw new Error("Usos insuficientes de " + (definition.resource.name || id) + ".");
      }
      return spendResource({ ...current, resourceState: state }, definition.key, amount, definitions);
    };

    if (feature.id === "fighter-level-1") {
      const secondWind = resource("second-wind");
      note("Segundo Fôlego: ação bônus; recupera 1d10 + " + level + " PV. " +
        (secondWind.state ? secondWind.state.remaining + "/" + secondWind.state.maximum + " uso(s) restante(s)." : "Recurso indisponível."));
      button("Usar Segundo Fôlego · 1d10 + " + level + " PV", () => {
        let recovered = 0;
        updateActiveCharacter((current) => {
          if (current.fighterTurnState?.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
          const roll = rollDice({ count: 1, sides: 10, modifier: Number(current.level || 1) });
          recovered = roll.total;
          const healed = applyHealingToCharacter(spend(current, "second-wind"), recovered);
          return {
            ...healed,
            fighterTurnState: { ...(current.fighterTurnState || {}), bonusActionUsed: true },
            fighterLastFeatureResult: "Segundo Fôlego: 1d10 (" + roll.rolls[0] + ") + " +
              Number(current.level || 1) + " = " + recovered + " PV potenciais; cura efetiva: " +
              (healed.currentHp - Number(current.currentHp || 0)) + "."
          };
        }, "Segundo Fôlego usado. Recuperação rolada: " + recovered + " PV.");
      }, !secondWind.state || Number(secondWind.state.remaining || 0) < 1 || Boolean(turn.bonusActionUsed));
      if (character.fighterLastFeatureResult) note(character.fighterLastFeatureResult);
      button("Novo turno do Guerreiro · restaurar ações e reação", () => updateActiveCharacter((current) => ({
        ...current,
        fighterTurnNumber: Number(current.fighterTurnNumber || 0) + 1,
        fighterTurnState: {
          attackActionsTaken: 0,
          actionsGrantedBySurge: 0,
          actionSurgeUsedThisTurn: false,
          bonusActionUsed: false,
          reactionUsed: false
        }
      }), "Novo turno do Guerreiro: ações, ação bônus e reação restauradas."));
      return;
    }

    if (feature.id === "fighter-level-2") {
      const surge = resource("action-surge");
      const extraActions = Number(turn.actionsGrantedBySurge || 0);
      const actionsTaken = Number(turn.attackActionsTaken || 0);
      note("Surto de Ação: ganha uma ação adicional neste turno. " +
        (surge.state ? surge.state.remaining + "/" + surge.state.maximum + " uso(s) restante(s)." : "Recurso indisponível.") +
        (level >= 17 ? " No nível 17, são dois usos por descanso curto ou longo, mas somente um por turno." : ""));
      note("Ações Atacar já realizadas neste turno: " + actionsTaken + ". Ações adicionais concedidas por Surto: " + extraActions + ".");
      button("Ativar Surto de Ação · liberar uma ação adicional", () => updateActiveCharacter((current) => {
        const state = current.fighterTurnState || {};
        if (state.actionSurgeUsedThisTurn) throw new Error("Surto de Ação só pode ser usado uma vez por turno.");
        const spent = spend(current, "action-surge");
        return {
          ...spent,
          fighterTurnState: {
            ...state,
            actionSurgeUsedThisTurn: true,
            actionsGrantedBySurge: Number(state.actionsGrantedBySurge || 0) + 1
          }
        };
      }, "Surto de Ação ativado: uma ação adicional liberada neste turno. Use a ação Atacar novamente, se desejar."),
      !surge.state || Number(surge.state.remaining || 0) < 1 || Boolean(turn.actionSurgeUsedThisTurn));
      return;
    }

    if (feature.id === "fighter-level-9" || feature.id === "fighter-level-13" || feature.id === "fighter-level-17") {
      const indomitable = resource("indomitable");
      note("Indomável: quando falhar em um teste de resistência, pode repetir a jogada e deve usar o novo resultado. Não adiciona o nível de Guerreiro ao teste (regra de 2014). " +
        (indomitable.state ? indomitable.state.remaining + "/" + indomitable.state.maximum + " uso(s) restante(s)." : "Recurso indisponível."));
      return;
    }

    if (feature.id === "fighter-level-5") {
      note("Ataque Extra: a partir do 5º nível, duas jogadas de ataque na ação Atacar.");
      return;
    }
    if (feature.id === "fighter-level-11") {
      note("Ataque Extra aprimorado: três jogadas de ataque na ação Atacar.");
      return;
    }
    if (feature.id === "fighter-level-17") {
      note("Surto de Ação aprimorado: dois usos entre descansos curtos ou longos, mas somente um por turno. Indomável: três usos por descanso longo.");
      return;
    }
    if (feature.id === "fighter-level-20") {
      note("Ataque Extra aprimorado: quatro jogadas de ataque sempre que usar a ação Atacar. Surto de Ação pode liberar uma segunda ação Atacar no mesmo turno.");
      return;
    }

    if (character.subclassId === "echo-knight" && feature.id === "echo-knight-audit-01") {
      const echo = character.fighterEchoState || { active: false, count: 0 };
      const maximumEchos = level >= 18 ? 2 : 1;
      note("Manifestar Eco: ação bônus; cria uma imagem translúcida em espaço desocupado que você veja a até 4,5 m. CA 14 + proficiência, 1 PV, imunidade a condições. Pode mover o eco até 9 m sem ação.");
      note(echo.active
        ? "Eco ativo: " + Number(echo.count || 1) + " manifestação(ões). CA " + (14 + Number(character.proficiencyBonus || getProficiencyBonus(level))) + "; 1 PV cada."
        : "Nenhum Eco está manifestado.");
      button(echo.active ? "Dissipar Eco · ação bônus" : "Manifestar Eco · ação bônus", () => updateActiveCharacter((current) => {
        const currentTurn = current.fighterTurnState || {};
        if (currentTurn.bonusActionUsed) throw new Error("Sua ação bônus já foi usada neste turno.");
        const active = Boolean(current.fighterEchoState?.active);
        return {
          ...current,
          fighterEchoState: active
            ? { active: false, count: 0, hp: 0, remoteView: false }
            : { active: true, count: Number(current.level || 1) >= 18 ? 2 : 1, hp: 1, ac: 14 + Number(current.proficiencyBonus || getProficiencyBonus(current.level || 1)), remoteView: false },
          fighterTurnState: { ...currentTurn, bonusActionUsed: true }
        };
      }, echo.active ? "Eco dissipado." : "Eco manifestado. Lembre-se de posicioná-lo em um espaço desocupado a até 4,5 m."),
      Boolean(turn.bonusActionUsed));
      if (echo.active) {
        button("Trocar de lugar com o Eco · ação bônus · 4,5 m de movimento", () => updateActiveCharacter((current) => {
          const state = current.fighterTurnState || {};
          if (state.bonusActionUsed) throw new Error("Sua ação bônus já foi usada.");
          if (!current.fighterEchoState?.active) throw new Error("Nenhum Eco ativo.");
          return {
            ...current,
            fighterTurnState: { ...state, bonusActionUsed: true },
            fighterLastFeatureResult: "Você e o Eco trocaram de lugar. O custo foi 4,5 m do deslocamento."
          };
        }, "Troca de lugar com o Eco realizada."),
        Boolean(turn.bonusActionUsed));
        const moved = document.createElement("p");
        moved.className = "resource-rule-note";
        moved.textContent = "O Eco pode ser movido mentalmente até 9 m sem ação. Quando você usa a ação Atacar, cada ataque pode partir do seu espaço ou do espaço do Eco; confirme o posicionamento na mesa.";
        card.append(moved);
      }
      if (character.fighterLastFeatureResult) note(character.fighterLastFeatureResult);
      return;
    }

    if (character.subclassId === "echo-knight" && feature.id === "echo-knight-audit-02") {
      const incarnation = resource("unleash-incarnation");
      const uses = incarnation.state?.remaining ?? 0;
      const pending = Boolean(character.fighterEchoIncarnationPending);
      note("Incorporação Liberada: quando realiza a ação Atacar, pode fazer um ataque corpo a corpo adicional a partir da posição do Eco. Usos iguais ao modificador de Constituição (mínimo 1), recuperados em descanso longo.");
      note("Incorporação Liberada: " + uses + "/" + (incarnation.state?.maximum || getEchoUnleashIncarnationMaximum(Number(character.abilityScores?.constitution ?? 10))) +
        " uso(s) restante(s)." + (pending ? " O ataque adicional está preparado para a próxima ação Atacar." : ""));
      button(pending ? "Cancelar ataque adicional do Eco" : "Preparar Incorporação Liberada · +1 ataque corpo a corpo", () => {
        if (pending) {
          updateActiveCharacter((current) => ({ ...current, fighterEchoIncarnationPending: false }), "Ataque adicional do Eco cancelado.");
          return;
        }
        if (!character.fighterEchoState?.active) throw new Error("Manifeste o Eco antes de usar Incorporação Liberada.");
        const profile = getAttackProfile();
        if (profile.attackType !== "melee") throw new Error("Incorporação Liberada exige um ataque corpo a corpo. Selecione uma arma corpo a corpo.");
        if (!incarnation.state || Number(incarnation.state.remaining || 0) < 1) throw new Error("Você não tem usos de Incorporação Liberada.");
        updateActiveCharacter((current) => ({
          ...current,
          fighterEchoIncarnationPending: true
        }), "Incorporação Liberada preparada. A próxima ação Atacar fará um ataque adicional a partir do Eco.");
      }, !pending && (!echoActive(character) || uses < 1));
      return;
    }

    if (character.subclassId === "echo-knight" && feature.id === "echo-knight-audit-03") {
      note("Avatar do Eco: ação para ver e ouvir pelos sentidos do Eco; você fica cego e surdo em relação ao próprio corpo. Dura até 10 minutos e permite que o Eco se afaste até 300 m.");
      button(character.fighterEchoState?.remoteView ? "Encerrar Avatar do Eco" : "Ativar Avatar do Eco · ação", () => updateActiveCharacter((current) => {
        if (!current.fighterEchoState?.active) throw new Error("Manifeste o Eco primeiro.");
        if (current.fighterTurnState?.actionUsed) throw new Error("Sua ação já foi usada neste turno.");
        return {
          ...current,
          fighterTurnState: { ...(current.fighterTurnState || {}), actionUsed: true },
          fighterEchoState: { ...(current.fighterEchoState || {}), remoteView: !current.fighterEchoState?.remoteView }
        };
      }, character.fighterTurnState?.actionUsed && !character.fighterEchoState?.remoteView));
      return;
    }

    if (character.subclassId === "battle-master" && feature.id === "battle-master-level-3") {
      const superiority = resource("superiority-dice");
      const die = getBattleMasterSuperiorityDie(level);
      const maximum = getBattleMasterSuperiorityDiceMaximum(level);
      note("Superioridade em Combate: aprende 3 manobras no nível 3, mais 2 nos níveis 7, 10 e 15. Só pode usar uma manobra por ataque.");
      note("Dados de Superioridade: " + (superiority.state?.remaining ?? maximum) + "/" + maximum +
        " disponíveis · dado atual " + (die || "—") + " · recupera todos em descanso curto ou longo.");
      if (level >= 10) note("Superioridade Aprimorada: d10 desde o nível 10.");
      if (level >= 18) note("Inimigo Superior: seus dados de superioridade agora são d12.");
      return;
    }
    if (character.subclassId === "battle-master" && feature.id === "battle-master-level-10") {
      note("Superioridade Aprimorada: seus dados de superioridade passam a ser d10. O tamanho aumenta para d12 no nível 18.");
      return;
    }
    if (character.subclassId === "battle-master" && feature.id === "battle-master-level-15") {
      note("Implacável: quando rola iniciativa sem nenhum dado de superioridade restante, recupera automaticamente um dado de superioridade.");
      return;
    }
    if (character.subclassId === "battle-master" && feature.id === "battle-master-level-18") {
      const superiority = resource("superiority-dice");
      note("Inimigo Superior: dados de superioridade d12. Dados disponíveis: " +
        (superiority.state?.remaining ?? getBattleMasterSuperiorityDiceMaximum(level)) + "/" +
        getBattleMasterSuperiorityDiceMaximum(level) + ".");
      return;
    }
  }

  function echoActive(character) {
    return Boolean(character?.fighterEchoState?.active);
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
      appendFighterFeatureControls(card,feature,character);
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
    const properties=(item.properties||[]).map(value=>String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase());
    const finesse=properties.includes("acuidade");
    const ranged=item.attackType==="ranged";
    const strengthModifier=getAbilityModifier(Number(character.abilityScores?.strength??10));
    const dexterityModifier=getAbilityModifier(Number(character.abilityScores?.dexterity??10));
    const usesCharisma = isHexbladeWeaponUsingCharisma(character, entry);
    const restrictions = character?.classId === "monk" ? getMonkEquipmentRestrictions(character) : { wearingArmor: false, wieldingShield: false };
    const kenseiWeaponIds = new Set(character?.subclassId === "kensei" ? (character.monkKenseiWeaponIds || []) : []);
    const isKenseiWeapon = kenseiWeaponIds.has(item.id);
    const isSimpleMeleeMonkWeapon = item.attackType === "melee" &&
      item.weaponGroup === "simple" &&
      !properties.includes("duas maos") && !properties.includes("pesada");
    const isMonkWeapon = isKenseiWeapon || item.id === "shortsword" || isSimpleMeleeMonkWeapon;
    const equippedWeapons = (character?.inventory || []).filter((owned) => owned.equipped &&
      (getEquipmentItem(owned.itemId) || owned.snapshot || owned).category === "weapon");
    const onlyMonkWeapons = equippedWeapons.every((owned) => {
      const ownedItem = getEquipmentItem(owned.itemId) || owned.snapshot || owned;
      const ownedProperties = (ownedItem.properties || []).map((value) =>
        String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      );
      return kenseiWeaponIds.has(ownedItem.id) || ownedItem.id === "shortsword" ||
        (ownedItem.attackType === "melee" && ownedItem.weaponGroup === "simple" &&
          !ownedProperties.includes("duas maos") && !ownedProperties.includes("pesada"));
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
      martialArtsApplied,
      kenseiWeapon:isKenseiWeapon
    };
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
        proficient:character?.classId === "monk" ? base.proficient : game.attackProficient.checked,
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
    const monkTurn = character.monkTurnState || {};
    const remainingBreathAttack = character.classId === "monk" && monkTurn.attackActionUsed &&
      Number(character.monkAttackReplacementsRemaining || 0) > 0;
    const fighterTurn = character.classId === "fighter" ? (character.fighterTurnState || {}) : {};
    const fighterAttackActionsTaken = Number(fighterTurn.attackActionsTaken || 0);
    const fighterActionsAllowed = 1 + Number(fighterTurn.actionsGrantedBySurge || 0);
    if (character.classId === "fighter" && fighterAttackActionsTaken >= fighterActionsAllowed) {
      game.attackResult.textContent = fighterTurn.actionsGrantedBySurge
        ? "Você já usou as ações Atacar disponíveis neste turno. Surto de Ação não pode ser usado novamente no mesmo turno."
        : "Sua ação Atacar já foi usada neste turno. Use Surto de Ação para liberar outra ação ou avance para o próximo turno.";
      game.attackResult.className = "result-line error";
      return;
    }
    if (character.classId === "monk" &&
        (monkTurn.actionUsed || monkTurn.attackActionUsed) && !remainingBreathAttack) {
      game.attackResult.textContent = "Sua ação Atacar já foi usada neste turno. Avance para o próximo turno antes de rolar novamente.";
      game.attackResult.className = "result-line error";
      return;
    }
    const profile = getAttackProfile();
    const echoIncarnation = character.classId === "fighter" &&
      character.subclassId === "echo-knight" && Boolean(character.fighterEchoIncarnationPending);
    let echoResource = null;
    if (echoIncarnation) {
      if (!character.fighterEchoState?.active) {
        game.attackResult.textContent = "Incorporação Liberada exige que seu Eco esteja manifestado.";
        game.attackResult.className = "result-line error";
        return;
      }
      if (profile.attackType !== "melee") {
        game.attackResult.textContent = "Incorporação Liberada exige um ataque corpo a corpo. Selecione uma arma corpo a corpo.";
        game.attackResult.className = "result-line error";
        return;
      }
      const definitions = getCharacterResourceDefinitions(character);
      const definition = definitions.find((entry) => entry.resource?.id === "unleash-incarnation");
      const state = getResourceStateForCharacter(character, definitions);
      echoResource = definition ? { definition, state: state[definition.key], definitions } : null;
      if (!echoResource?.state || Number(echoResource.state.remaining || 0) < 1) {
        game.attackResult.textContent = "Você não tem usos restantes de Incorporação Liberada.";
        game.attackResult.className = "result-line error";
        return;
      }
    }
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
    const astralAwakened = character.classId === "monk" && character.subclassId === "astral-self" &&
      !profile.itemInstanceId && Boolean(profile.astralArmsActive) &&
      (character.monkActiveEffects || []).some((effect) => effect.id === "astral-awakened" &&
        (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
    const classAttackCount = Math.max(
      getClassAttackCount(character.classId, Number(character.level || 1)),
      getWarlockPactWeaponAttackCount(character, profile)
    );
    const attackCount = (remainingBreathAttack
      ? Number(character.monkAttackReplacementsRemaining || 0)
      : astralAwakened ? 3 : classAttackCount) + (echoIncarnation ? 1 : 0);
    const rollMode = getRollMode();
    const attackRolls = Array.from({ length: attackCount }, (_, index) => ({
      ...rollAttack({ attackBonus, targetAC, mode: rollMode, criticalThreshold }),
      rollMode,
      echoAttack: echoIncarnation && index === attackCount - 1
    }));
    const attackDetails = attackRolls.map((result, index) =>
      (result.echoAttack ? "Ataque do Eco" : "Ataque " + (index + 1)) + "/" + attackCount +
      ": d20 [" + result.rolls.join(", ") + "] " +
      (attackBonus >= 0 ? "+" : "−") + " " + Math.abs(attackBonus) + " = " + result.total +
      (targetAC === null ? " · compare com a CA do alvo" : " contra CA " + targetAC + ": " +
        (result.hit ? (result.critical ? "ACERTO CRÍTICO" : "ACERTO") : "ERRO"))
    );
    const hitCount = attackRolls.filter((result) => result.hit === true).length;
    const allMissed = attackRolls.every((result) => result.hit === false);
    const overallHit = hitCount > 0 ? true : allMissed ? false : null;
    const overallCritical = attackRolls.some((result) => result.critical);
    const reachText = Number(profile.reachBonusFeet || 0) > 0
      ? " · alcance corpo a corpo aumentado em " + feetToMeters(Number(profile.reachBonusFeet)) + " m"
      : "";
    const summary = (remainingBreathAttack ? "Ataque restante após Sopro do Dragão · " : profile.name + " · ") +
      attackCount + (attackCount > 1 ? " ataques: " : " ataque: ") + attackDetails.join(" ") + reachText +
      (echoIncarnation ? " · Incorporação Liberada: +1 ataque corpo a corpo a partir do Eco." : "");
    const monkTurnNumber = Number(character.monkTurnNumber || 0);
    const attackState = {
      name: remainingBreathAttack ? "Ataque restante após Sopro do Dragão" : profile.name,
      reachBonusFeet: Number(profile.reachBonusFeet || 0),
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
        echoAttack: Boolean(result.echoAttack),
        damageFormula: profile.damageFormula
      })),
      rollMode,
      damageFormula: profile.damageFormula,
      damageType: profile.damageType,
      flatDamageBonus: Number(profile.flatDamageBonus || 0),
      itemInstanceId: profile.itemInstanceId || "",
      pactWeapon: Boolean(profile.pactWeapon),
      attackType: profile.attackType || "melee",
      unarmedStrike: character.classId === "monk" && !profile.itemInstanceId,
      astralArmsAttack: Boolean(profile.astralArmsActive),
      kenseiWeapon: Boolean(profile.kenseiWeapon),
      monkTurnNumber,
      monkMartialArtsEligible: character.classId === "monk" &&
        getMonkUnarmedAttackProfile(character).martialArtsActive &&
        (profile.itemInstanceId ? Boolean(profile.martialArtsApplied) : true),
      fighterTurnNumber: Number(character.fighterTurnNumber || 0),
      fighterActionIndex: fighterAttackActionsTaken + 1,
      fighterSurgeAction: character.classId === "fighter" && fighterAttackActionsTaken > 0,
      echoIncarnation,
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
    updateActiveCharacter((active) => {
      let updated = active;
      if (echoIncarnation) {
        const definitions = getCharacterResourceDefinitions(active);
        const definition = definitions.find((entry) => entry.resource?.id === "unleash-incarnation");
        if (!definition) throw new Error("Recurso Incorporação Liberada não encontrado.");
        updated = spendResource({
          ...active,
          resourceState: getResourceStateForCharacter(active, definitions)
        }, definition.key, 1, definitions);
      }
      return {
        ...updated,
        attackProfile: profile,
        lastAttack: attackState,
        ...(active.classId === "fighter" ? {
          fighterTurnState: {
            ...(active.fighterTurnState || {}),
            actionUsed: true,
            attackActionsTaken: Number(active.fighterTurnState?.attackActionsTaken || 0) + 1
          },
          fighterEchoIncarnationPending: false
        } : {}),
        ...(active.classId === "monk" ? {
          monkTurnState: {
            ...(active.monkTurnState || {}),
            attackActionUsed: true,
            actionUsed: true,
            monkTurnNumber
          },
          monkAttackReplacementsRemaining: remainingBreathAttack ? 0 : Number(active.monkAttackReplacementsRemaining || 0),
          monkCancelDisadvantageNextRoll: false,
          monkActiveEffects: (active.monkActiveEffects || []).filter((effect) =>
            effect.id !== "shadow-step-advantage" && effect.id !== "shadow-invisibility"
          )
        } : {})
      };
    }, remainingBreathAttack ? "Ataque restante após Sopro do Dragão registrado." :
      echoIncarnation ? "Ataque Atacar registrado com +1 ataque do Eco; 1 uso de Incorporação Liberada gasto." :
      character.classId === "fighter" && fighterAttackActionsTaken > 0 ? "Segunda ação Atacar do Surto de Ação registrada." :
      "Jogada de ataque registrada.");
  }

  function rollLastAttackDamage() {
    const character = findCharacter(selectedCharacterId);
    const attack = lastWeaponAttack || character?.lastAttack;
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
      const pendingMonkRiders = Array.isArray(character.monkPendingDamageRiders) ? character.monkPendingDamageRiders : [];
      const kenseiShotActive = character.classId === "monk" && character.subclassId === "kensei" &&
        Boolean(attack.kenseiWeapon) && attack.attackType === "ranged" &&
        (character.monkActiveEffects || []).some((effect) => effect.id === "kensei-shot" &&
          (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
      for (const entry of damage.attacks) {
        const chosenRiders = pendingMonkRiders.filter((rider) => Number(rider.attackNumber) === Number(entry.attackNumber));
        for (const rider of chosenRiders) {
          const match = /^(\d*)d(\d+)(?:\s*\+\s*MOD)?$/i.exec(String(rider.detail?.formula || "1d4"));
          if (!match) continue;
          const count = Math.max(1, Number(match[1] || 1));
          const sides = Number(match[2]);
          const riderModifier = rider.detail?.ability
            ? getAbilityModifier(Number(character.abilityScores?.[rider.detail.ability] ?? 10))
            : 0;
          const roll = rollDice({ count: count * (entry.critical ? 2 : 1), sides, modifier: riderModifier });
          entry.monkRiderRolls = entry.monkRiderRolls || [];
          entry.monkRiderRolls.push({
            type: rider.type,
            formula: rider.detail.formula,
            roll,
            damageType: rider.detail.damageType || attack.damageType || "contundente"
          });
          entry.total += roll.total;
          damage.totalDamage += roll.total;
        }
        if (kenseiShotActive && attack.attackType === "ranged" && attack.kenseiWeapon) {
          const roll = rollDice({ count: entry.critical ? 2 : 1, sides: 4 });
          entry.kenseiShotRoll = roll;
          entry.total += roll.total;
          damage.totalDamage += roll.total;
        }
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
        if (entry.curseBonus) parts.push("Maldição da Lâmina +" + entry.curseBonus);
        if (entry.lifedrinkerBonus) parts.push("Bebedor de Vida +" + entry.lifedrinkerBonus + " necrótico");
        if (entry.hexRoll) parts.push("Bruxaria " + (entry.critical ? "2d6" : "1d6") +
          " [" + formatRoll(entry.hexRoll) + "] necrótico +" + entry.hexDamage);
        if (entry.smiteRoll) parts.push("Golpe Místico " + (1 + smiteSlotLevel) + "d8" +
          (entry.critical ? " (dobrado no crítico)" : "") + " [" + formatRoll(entry.smiteRoll) +
          "] de força +" + entry.smiteDamage);
        for (const rider of entry.monkRiderRolls || []) {
          parts.push(rider.type + " [" + formatRoll(rider.roll) + "] +" + rider.roll.total + " " + rider.damageType);
        }
        if (entry.kenseiShotRoll) parts.push("Disparo Kensei +" + entry.kenseiShotRoll.total + " [" + formatRoll(entry.kenseiShotRoll) + "] dano da arma");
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
        monkPendingDamageRiders: [],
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
    const massiveDamage = Number.isInteger(character.maxHp) && character.maxHp > 0 &&
      effectiveDamage >= character.maxHp + beforeHp && effectiveDamage > 0;
    const adjustmentLabel = adjustment === "resistance" ? " (resistência)" :
      adjustment === "vulnerability" ? " (vulnerabilidade)" :
        adjustment === "immunity" ? " (imunidade)" : "";
    const lines = ["Recebeu " + amount + " de dano " + damageType + adjustmentLabel +
      (effectiveDamage !== amount ? "; dano aplicado: " + effectiveDamage : "") +
      ". PV: " + updated.currentHp + "/" + updated.maxHp + "."];
    if (character.classId === "monk" && character.subclassId === "long-death" &&
        Number(character.level || 1) >= 11 && character.monkAutoMasteryOfDeath &&
        beforeHp > 0 && updated.currentHp === 0 && !massiveDamage && effectiveDamage > 0) {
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
        lines.push("Maestria da Morte automática: 1 Ki gasto; você permanece com 1 PV.");
      } else {
        lines.push("Maestria da Morte não ativou: não há 1 Ki disponível.");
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
    const monkEffectActive = (id) => (character.monkActiveEffects || []).some((effect) =>
      effect.id === id && (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now())
    );
    const monkRiderPossible = character.classId === "monk" && [
      ["mercy", Boolean(attack.unarmedStrike) && Number(character.level || 1) >= 3 && !character.monkTurnState?.mercyHarmUsed],
      ["kensei", Boolean(attack.kenseiWeapon) && !character.monkTurnState?.deftStrikeUsed],
      ["astral-self", Boolean(attack.astralArmsAttack) &&
        (monkEffectActive("astral-body") || monkEffectActive("astral-awakened")) &&
        !character.monkTurnState?.astralEmpoweredUsed],
      ["four-elements", Boolean(attack.unarmedStrike) && monkEffectActive("four-elements-fangs")]
    ].some(([id,available]) => id === character.subclassId && available);
    const kenseiShotActive = character.classId === "monk" && character.subclassId === "kensei" &&
      Boolean(attack.kenseiWeapon) && attack.attackType === "ranged" &&
      (character.monkActiveEffects || []).some((effect) => effect.id === "kensei-shot" &&
        (!effect.expiresAt || Date.parse(effect.expiresAt) > Date.now()));
    if (!hasSmite && !hasLifedrinker && !hasHex && !activeShroud && !activeEcadiaWeaponEffect &&
        !curseBonus && !monkRiderPossible && !kenseiShotActive) return;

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

    if (monkRiderPossible || kenseiShotActive) {
      const monkNote = document.createElement("p");
      monkNote.className = "resource-rule-note";
      monkNote.textContent = "Características de tradição que aumentam o dano podem ser escolhidas por acerto abaixo. Os custos de Ki são debitados imediatamente.";
      card.append(monkNote);
      const hitChoices = attackSequence.map(({ entry, attackNumber }) => ({
        value: String(attackNumber),
        label: "Ataque " + attackNumber + " · " + (entry.targetName || attack.targetName || "alvo") +
          " · total " + entry.total
      }));
      const appendMonkRider = (label, type, cost, usedFlag, detail) => {
        const targetSelect = document.createElement("select");
        targetSelect.setAttribute("aria-label", "Ataque que recebe " + label);
        for (const optionData of hitChoices) {
          const option = document.createElement("option");
          option.value = optionData.value;
          option.textContent = optionData.label;
          targetSelect.append(option);
        }
        const use = document.createElement("button");
        use.type = "button";
        use.className = "button button-secondary";
        use.textContent = label + (cost ? " · " + cost + " Ki" : "");
        use.addEventListener("click", () => {
          try {
            updateActiveCharacter((current) => {
              const state = current.monkTurnState || {};
              if (usedFlag && state[usedFlag]) throw new Error(label + " já foi usado neste turno.");
              let updated = current;
              if (cost > 0) {
                const definitions = getCharacterResourceDefinitions(current);
                const kiDef = definitions.find((entry) => entry.kind === "class" && entry.resource.id === "ki");
                if (!kiDef) throw new Error("Pontos de Ki não disponíveis.");
                updated = spendResource({ ...current, resourceState: getResourceStateForCharacter(current, definitions) },
                  kiDef.key, cost, definitions);
              }
              return {
                ...updated,
                monkPendingDamageRiders: [
                  ...(updated.monkPendingDamageRiders || []).filter((rider) => rider.type !== type),
                  { type, attackNumber: Number(targetSelect.value), detail }
                ],
                monkTurnState: usedFlag ? { ...(updated.monkTurnState || {}), [usedFlag]: true } : (updated.monkTurnState || {})
              };
            }, label + " preparado para o ataque " + targetSelect.value + (cost ? "; " + cost + " Ki gastos." : "."));
          } catch (error) {
            game.attackResult.textContent = error.message || "Não foi possível aplicar o bônus.";
            game.attackResult.className = "result-line error";
          }
        });
        card.append(targetSelect, use);
      };
      const turn = character.monkTurnState || {};
      if (character.subclassId === "mercy" && attack.unarmedStrike && !turn.mercyHarmUsed && Number(character.level || 1) >= 3) {
        const freeFlurry = Number(character.level || 1) >= 11 && /Rajada|Frenesi/.test(attack.name || "");
        appendMonkRider("Mão do Dano · +dado de Artes Marciais + Sabedoria necrótico",
          "mercy-harm", freeFlurry ? 0 : 1, "mercyHarmUsed",
          { formula: getMartialArtsDie(Number(character.level || 1)) + " + MOD", ability: "wisdom", damageType: "necrótico" });
      }
      if (character.subclassId === "kensei" && attack.kenseiWeapon && !turn.deftStrikeUsed) {
        appendMonkRider("Deft Strike · +dado de Artes Marciais",
          "kensei-deft-strike", 1, "deftStrikeUsed",
          { formula: getMartialArtsDie(Number(character.level || 1)), damageType: attack.damageType || "da arma" });
      }
      if (character.subclassId === "astral-self" && attack.astralArmsAttack &&
          (monkEffectActive("astral-body") || monkEffectActive("astral-awakened")) && !turn.astralEmpoweredUsed) {
        appendMonkRider("Braços Empoderados · +dado de Artes Marciais",
          "astral-empowered-arms", 0, "astralEmpoweredUsed",
          { formula: getMartialArtsDie(Number(character.level || 1)), damageType: "força" });
      }
      if (character.subclassId === "four-elements" && attack.unarmedStrike && monkEffectActive("four-elements-fangs")) {
        appendMonkRider("Presas da Serpente · +1d10 fogo", "four-elements-fangs", 1, null,
          { formula: "1d10", damageType: "fogo" });
      }
      if (kenseiShotActive) {
        const shot = document.createElement("p");
        shot.className = "resource-rule-note";
        shot.textContent = "Disparo Kensei ativo: +1d4 do tipo da arma em cada acerto à distância desta rolagem.";
        card.append(shot);
      }
      const pending = character.monkPendingDamageRiders || [];
      if (pending.length) {
        const status = document.createElement("p");
        status.className = "resource-rule-note";
        status.textContent = "Bônus aguardando rolagem de dano: " + pending.map((rider) => rider.type + " no ataque " + rider.attackNumber).join(" · ");
        card.append(status);
      }
    }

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
    updateActiveCharacter((current) => {
      const rested = completeLongRest(current);
      const tranquility = current.classId === "monk" && current.subclassId === "open-hand" &&
        Number(current.level || 1) >= 11;
      return {
        ...rested,
        ecadia: recoverEcadiaTouches(recoverEcadiaGifts(current.ecadia, "long")),
        mysticArcanumSpent: {},
        monkFeatureUses: [],
        monkTurnNumber: Number(current.monkTurnNumber || 0) + 1,
        monkTurnState: { attackActionUsed: false, actionUsed: false, bonusActionUsed: false, reactionUsed: false },
        monkActiveEffects: tranquility ? [{
          id: "open-hand-tranquility",
          name: "Tranquilidade",
          description: "Efeito de Santuário ativo até o próximo descanso longo ou até terminar normalmente.",
          duration: "until-long-rest"
        }] : [],
        monkTranquilityActive: tranquility,
        monkDragonBreathUsesSpent: 0,
        monkDragonWingsSpent: 0,
        monkDragonPresenceUsed: false,
        monkDragonAspectFreeUsed: false,
        monkCancelDisadvantageNextRoll: false,
        monkPendingDamageRiders: [],
        monkQuiveringPalm: null,
        monkPendingStun: null
      };
    }, message);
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