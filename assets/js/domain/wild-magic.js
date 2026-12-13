export function rollDie(sides, random = Math.random) {
  if (!Number.isInteger(sides) || sides < 2) throw new RangeError("O dado precisa ter pelo menos 2 lados.");
  const value = Number(random());
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError("A fonte aleatória deve retornar um número entre 0 e 1.");
  return Math.floor(value * sides) + 1;
}

function findTableEntry(table, roll) {
  return (table || []).find((entry) => Number(entry.min) <= roll && Number(entry.max) >= roll) || null;
}

export function rollWildMagicD20(random = Math.random) {
  const roll = rollDie(20, random);
  return { roll, triggersSurge: roll === 1 };
}

export function rollWildMagicTable(table, options = {}) {
  const {
    sides = 100,
    controlled = false,
    chooseIndex = 0,
    random = Math.random,
    duplicateAllowsAny = false
  } = options;
  if (!Array.isArray(table) || table.length === 0) throw new TypeError("A tabela de surto está vazia.");
  const rolls = [rollDie(sides, random)];
  if (controlled) rolls.push(rollDie(sides, random));
  const results = rolls.map((roll) => ({ roll, effect: findTableEntry(table, roll) }));
  if (results.some((result) => !result.effect)) throw new RangeError("A tabela não contém o resultado rolado.");
  const same = results.length === 2 && results[0].roll === results[1].roll;
  const selectedIndex = Math.max(0, Math.min(results.length - 1, Number(chooseIndex) || 0));
  return {
    sides,
    rolls,
    results,
    selectedIndex,
    selected: results[selectedIndex].effect,
    mayChooseAny: Boolean(duplicateAllowsAny && same)
  };
}
