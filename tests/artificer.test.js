import test from "node:test";
import assert from "node:assert/strict";
import { applyInfusionToInventory } from "../assets/js/domain/artificer.js";

const weaponInfusion = {
  id: "enhanced-weapon",
  name: "Arma Aprimorada",
  minLevel: 2,
  targetCategories: ["weapon"],
  effects: { attackBonus: 1, damageBonus: 1 }
};

const replicateInfusion = {
  id: "replicate-magic-item",
  name: "Replicar Item Mágico",
  minLevel: 2,
  targetCategories: ["container"],
  effects: { replicateMagicItem: true },
  replicationOptions: [
    { id: "bag-of-holding", name: "Bolsa de Armazenamento", minLevel: 2 },
    { id: "cap-of-water-breathing", name: "Capuz de Respiração Aquática", minLevel: 2 }
  ]
};

function character(inventory = [], infusionIds = ["enhanced-weapon", "replicate-magic-item"]) {
  return { classId: "artificer", level: 6, artificerInfusionIds: infusionIds, inventory };
}

test("a mesma infusão não pode ficar ativa em dois objetos", () => {
  const first = applyInfusionToInventory(character([
    { instanceId: "weapon-1", category: "weapon", magic: false },
    { instanceId: "weapon-2", category: "weapon", magic: false }
  ]), "weapon-1", weaponInfusion, 6);

  assert.throws(
    () => applyInfusionToInventory(first, "weapon-2", weaponInfusion, 6),
    /já está aplicada a outro objeto/
  );
});

test("Replicar Item Mágico permite receitas diferentes em objetos distintos", () => {
  const first = applyInfusionToInventory(character([
    { instanceId: "container-1", category: "container", magic: false },
    { instanceId: "container-2", category: "container", magic: false }
  ]), "container-1", replicateInfusion, 6, "bag-of-holding");

  const second = applyInfusionToInventory(
    first,
    "container-2",
    replicateInfusion,
    6,
    "cap-of-water-breathing"
  );

  assert.equal(second.inventory[0].replicationOptionId, "bag-of-holding");
  assert.equal(second.inventory[1].replicationOptionId, "cap-of-water-breathing");
});

test("a mesma réplica não pode ficar ativa em dois objetos", () => {
  const first = applyInfusionToInventory(character([
    { instanceId: "container-1", category: "container", magic: false },
    { instanceId: "container-2", category: "container", magic: false }
  ]), "container-1", replicateInfusion, 6, "bag-of-holding");

  assert.throws(
    () => applyInfusionToInventory(first, "container-2", replicateInfusion, 6, "bag-of-holding"),
    /Você já possui esta réplica ativa/
  );
});
