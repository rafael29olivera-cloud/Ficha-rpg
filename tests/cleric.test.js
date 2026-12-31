import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getSpellsForCharacter, getSpellSelectionLimits } from "../assets/js/domain/spells.js";

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const classes = readJson("../data/classes.json").entries;
const subclasses = readJson("../data/subclasses.json").entries;
const spells = readJson("../data/spells.json").entries;
const cleric = classes.find((entry) => entry.id === "cleric");

const expectedDomains = {
  life: [["bless", "cure-wounds"], ["lesser-restoration", "spiritual-weapon"], ["beacon-of-hope", "revivify"], ["death-ward", "guardian-of-faith"], ["mass-cure-wounds", "raise-dead"]],
  light: [["burning-hands", "faerie-fire"], ["flaming-sphere", "scorching-ray"], ["daylight", "fireball"], ["guardian-of-faith", "wall-of-fire"], ["flame-strike", "scrying"]],
  nature: [["animal-friendship", "speak-with-animals"], ["barkskin", "spike-growth"], ["plant-growth", "wind-wall"], ["dominate-beast", "grasping-vine"], ["insect-plague", "tree-stride"]],
  tempest: [["fog-cloud", "thunderwave"], ["gust-of-wind", "shatter"], ["call-lightning", "sleet-storm"], ["control-water", "ice-storm"], ["destructive-wave", "insect-plague"]],
  trickery: [["charm-person", "disguise-self"], ["mirror-image", "pass-without-trace"], ["blink", "dispel-magic"], ["dimension-door", "polymorph"], ["dominate-person", "modify-memory"]],
  war: [["divine-favor", "shield-of-faith"], ["magic-weapon", "spiritual-weapon"], ["crusaders-mantle", "spirit-guardians"], ["freedom-of-movement", "stoneskin"], ["flame-strike", "hold-monster"]],
  forge: [["identify", "searing-smite"], ["heat-metal", "magic-weapon"], ["elemental-weapon", "protection-from-energy"], ["fabricate", "wall-of-fire"], ["animate-objects", "creation"]],
  grave: [["bane", "false-life"], ["gentle-repose", "ray-of-enfeeblement"], ["revivify", "vampiric-touch"], ["blight", "death-ward"], ["antilife-shell", "raise-dead"]],
  "order-domain": [["command", "heroism"], ["hold-person", "zone-of-truth"], ["mass-healing-word", "slow"], ["compulsion", "locate-creature"], ["commune", "dominate-person"]],
  "peace-domain": [["heroism", "sanctuary"], ["aid", "warding-bond"], ["beacon-of-hope", "sending"], ["aura-of-purity", "resilient-sphere"], ["greater-restoration", "rarys-telepathic-bond"]],
  "twilight-domain": [["faerie-fire", "sleep"], ["moonbeam", "see-invisibility"], ["aura-of-vitality", "leomunds-tiny-hut"], ["aura-of-life", "greater-invisibility"], ["circle-of-power", "mislead"]]
};
const unlockLevels = [1, 3, 5, 7, 9];

test("Clérigo mantém progressão completa de 1 a 20 e tabela de espaços", () => {
  assert.equal(cleric.levels.length, 20);
  assert.deepEqual(cleric.levels.map((entry) => entry.level), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.equal(cleric.hitDie, "d8");
  assert.equal(cleric.spellcasting.ability, "wisdom");
  assert.deepEqual(cleric.spellcasting.slotsByCharacterLevel["20"], {"1":4,"2":3,"3":3,"4":3,"5":3,"6":2,"7":2,"8":1,"9":1});
  const features = readJson("../data/features.json").entries;
  assert.match(features.find((entry) => entry.id === "cleric-level-10").description, /se a intervenção ocorrer, você não pode usar esta característica novamente por 7 dias/i);
  assert.match(features.find((entry) => entry.id === "cleric-level-20").description, /7 dias/i);
  assert.doesNotMatch(features.find((entry) => entry.id === "cleric-level-20").description, /após um descanso longo/i);
});

test("os seis domínios PHB que estavam sem listas agora têm dez magias sempre preparadas", () => {
  for (const [domainId, groups] of Object.entries(expectedDomains)) {
    const domain = subclasses.find((entry) => entry.id === domainId && entry.classId === "cleric");
    assert.ok(domain, `Domínio ausente: ${domainId}`);
    assert.deepEqual(domain.alwaysPreparedSpells.map((row) => row.level), unlockLevels);
    assert.deepEqual(domain.alwaysPreparedSpells.flatMap((row) => row.spellIds), groups.flat());
    for (const id of groups.flat()) assert.ok(spells.some((spell) => spell.id === id), `Magia ausente: ${id}`);
  }
});

test("magias de domínio fora da lista-base do Clérigo aparecem como sempre preparadas", () => {
  for (const [domainId, groups] of Object.entries(expectedDomains)) {
    const domain = subclasses.find((entry) => entry.id === domainId && entry.classId === "cleric");
    for (let index = 0; index < unlockLevels.length; index++) {
      const level = unlockLevels[index];
      const character = {
        classId: "cleric",
        subclassId: domainId,
        level,
        spellSlots: { max: cleric.spellcasting.slotsByCharacterLevel[String(level)], spent: {} }
      };
      const availableIds = new Set(getSpellsForCharacter(spells, character, domain).map((spell) => spell.id));
      for (let prior = 0; prior <= index; prior++) {
        for (const spellId of groups[prior]) assert.ok(availableIds.has(spellId), `${domainId}: ${spellId} deveria estar disponível no nível ${level}`);
      }
      if (index < unlockLevels.length - 1) {
        for (const spellId of groups[index + 1]) assert.ok(!availableIds.has(spellId), `${domainId}: ${spellId} foi liberada antes do nível correto`);
      }
    }
  }
});

test("preparação normal do Clérigo usa Sabedoria + nível, mínimo de uma magia", () => {
  const rule = readJson("../data/spellcasting-rules.json").entries.find((entry) => entry.id === "cleric");
  assert.equal(getSpellSelectionLimits(rule, { level: 5, abilityScores: { wisdom: 16 } }).prepared, 8);
  assert.equal(getSpellSelectionLimits(rule, { level: 1, abilityScores: { wisdom: 8 } }).prepared, 1);
});
