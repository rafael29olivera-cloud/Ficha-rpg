import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyFeatureDetails } from "../assets/js/domain/feature-details.js";
import { getSpellsForCharacter } from "../assets/js/domain/spells.js";

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const normalize = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const baseSpellNames = {
  0: ["Acid Splash","Booming Blade","Create Bonfire","Dancing Lights","Fire Bolt","Frostbite","Green-Flame Blade","Guidance","Light","Lightning Lure","Mage Hand","Magic Stone","Mending","Message","Poison Spray","Prestidigitation","Ray of Frost","Resistance","Shocking Grasp","Spare the Dying","Sword Burst","Thorn Whip","Thunderclap"],
  1: ["Absorb Elements","Alarm","Catapult","Cure Wounds","Detect Magic","Disguise Self","Expeditious Retreat","Faerie Fire","False Life","Feather Fall","Grease","Identify","Jump","Longstrider","Purify Food and Drink","Sanctuary","Snare","Tasha's Caustic Brew"],
  2: ["Aid","Alter Self","Arcane Lock","Blur","Continual Flame","Darkvision","Enhance Ability","Enlarge/Reduce","Heat Metal","Invisibility","Lesser Restoration","Levitate","Magic Mouth","Magic Weapon","Protection from Poison","Pyrotechnics","Rope Trick","See Invisibility","Skywrite","Spider Climb","Web"],
  3: ["Blink","Catnap","Create Food and Water","Dispel Magic","Elemental Weapon","Flame Arrows","Fly","Glyph of Warding","Haste","Intellect Fortress","Protection from Energy","Revivify","Tiny Servant","Water Breathing","Water Walk"],
  4: ["Arcane Eye","Elemental Bane","Fabricate","Freedom of Movement","Leomund's Secret Chest","Mordenkainen's Faithful Hound","Mordenkainen's Private Sanctum","Otiluke's Resilient Sphere","Stone Shape","Stoneskin","Summon Construct"],
  5: ["Animate Objects","Bigby's Hand","Creation","Greater Restoration","Skill Empowerment","Transmute Rock","Wall of Stone"]
};

test("a lista básica do Artífice 2014 contém 95 magias nos círculos corretos", async () => {
  const catalog = await readJson("../data/spells.json");
  const byEnglish = new Map(catalog.entries.map(spell => [normalize(spell.englishName), spell]));
  let count = 0;
  for (const [level, names] of Object.entries(baseSpellNames)) {
    for (const name of names) {
      const spell = byEnglish.get(normalize(name));
      assert.ok(spell, "Magia ausente: " + name);
      assert.equal(spell.level, Number(level), "Círculo incorreto: " + name);
      assert.ok(spell.classes.includes("artificer"), "Artífice não listado em " + name);
      count += 1;
    }
  }
  assert.equal(count, 95);
});

test("o Artífice usa Inteligência, preparação por metade do nível e progressão correta de truques", async () => {
  const classes = await readJson("../data/classes.json");
  const rules = await readJson("../data/spellcasting-rules.json");
  const artificer = classes.entries.find(entry => entry.id === "artificer");
  const rule = rules.entries.find(entry => entry.id === "artificer" && entry.type === "class");
  assert.ok(artificer);
  assert.equal(artificer.spellcasting.ability, "intelligence");
  assert.equal(rule.mode, "prepared");
  assert.equal(rule.prepared.ability, "intelligence");
  assert.equal(rule.prepared.levelDivisor, 2);
  assert.equal(rule.cantripsKnownByLevel["1"], 2);
  assert.equal(rule.cantripsKnownByLevel["10"], 3);
  assert.equal(rule.cantripsKnownByLevel["14"], 4);
  assert.deepEqual(artificer.spellcasting.slotsByCharacterLevel["5"], {"1":4,"2":2});
  assert.deepEqual(artificer.spellcasting.slotsByCharacterLevel["17"], {"1":4,"2":3,"3":3,"4":3,"5":1});
});

test("as quatro especializações fornecem dez magias sempre preparadas nos níveis corretos", async () => {
  const subclasses = await readJson("../data/subclasses.json");
  const spells = await readJson("../data/spells.json");
  const spellIds = new Set(spells.entries.map(spell => spell.id));
  for (const id of ["alchemist","armorer","artillerist","battle-smith"]) {
    const entry = subclasses.entries.find(subclass => subclass.id === id);
    assert.ok(entry, "Especialização ausente: " + id);
    assert.deepEqual(entry.alwaysPreparedSpells.map(row => row.level), [3,5,9,13,17]);
    assert.equal(entry.alwaysPreparedSpells.reduce((sum,row)=>sum+row.spellIds.length,0),10);
    for (const row of entry.alwaysPreparedSpells) for (const spellId of row.spellIds) {
      assert.ok(spellIds.has(spellId), id + " referencia magia inexistente: " + spellId);
    }
  }
});

test("as explicações cobrem as vinte características centrais e as dezesseis características de especialização", async () => {
  const features = await readJson("../data/features.json");
  const details = await readJson("../data/artificer-feature-details.json");
  const featureIds = new Set(features.entries.map(feature => feature.id));
  assert.equal(details.entries.length, 36);
  for (const detail of details.entries) {
    assert.ok(featureIds.has(detail.id), "Característica sem vínculo: " + detail.id);
    assert.ok(detail.description.length > 120, "Descrição curta demais: " + detail.id);
    assert.doesNotMatch(detail.description, /^Artífice: /);
  }
  for (let level = 1; level <= 20; level += 1) {
    assert.ok(details.entries.some(entry => entry.id === "artificer-level-" + level), "Nível sem explicação: " + level);
  }
});

test("a aplicação das explicações preserva identidade, ativação e características sem complemento", () => {
  const features = [
    {id:"artificer-level-2",name:"Infundir Item",description:"resumo antigo",level:2,activationType:"active"},
    {id:"unmodified",name:"Outra habilidade",description:"texto original"}
  ];
  const updated = applyFeatureDetails(features, [
    {id:"artificer-level-2",description:"Explicação detalhada da infusão."}
  ]);
  assert.equal(updated[0].description,"Explicação detalhada da infusão.");
  assert.equal(updated[0].name,"Infundir Item");
  assert.equal(updated[0].activationType,"active");
  assert.equal(updated[1].description,"texto original");
});


test("o filtro real do motor disponibiliza as 95 magias do Artífice e as 10 sempre preparadas de cada especialização", async () => {
  const catalog = await readJson("../data/spells.json");
  const classes = await readJson("../data/classes.json");
  const subclasses = await readJson("../data/subclasses.json");
  const artificer = classes.entries.find(entry => entry.id === "artificer");
  const character = {
    classId: "artificer",
    level: 20,
    abilityScores: { intelligence: 20 },
    spellSlots: { max: artificer.spellcasting.slotsByCharacterLevel["20"], spent: {} }
  };
  const baseSpells = getSpellsForCharacter(catalog.entries, character);
  assert.equal(baseSpells.length, 95);
  assert.equal(baseSpells.filter(spell => spell.classes.includes("artificer")).length, 95);

  for (const subclassId of ["alchemist","armorer","artillerist","battle-smith"]) {
    const subclass = subclasses.entries.find(entry => entry.id === subclassId);
    const available = getSpellsForCharacter(catalog.entries, { ...character, subclassId }, subclass);
    const alwaysPrepared = subclass.alwaysPreparedSpells.flatMap(row => row.spellIds);
    for (const spellId of alwaysPrepared) {
      assert.ok(available.some(spell => spell.id === spellId), subclassId + " não disponibilizou " + spellId);
    }
    assert.equal(available.length, 105, subclassId + " deve mostrar 95 magias básicas e 10 sempre preparadas");
  }
});
