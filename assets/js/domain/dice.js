const VALID_DICE = new Set([4, 6, 8, 10, 12, 20, 100]);

export function rollDie(sides) {
  if (!VALID_DICE.has(sides)) throw new RangeError("Tipo de dado não suportado.");
  if (globalThis.crypto?.getRandomValues) {
    const range = 0x100000000;
    const limit = range - (range % sides);
    const values = new Uint32Array(1);
    let value;
    do {
      globalThis.crypto.getRandomValues(values);
      value = values[0];
    } while (value >= limit);
    return (value % sides) + 1;
  }
  return Math.floor(Math.random() * sides) + 1;
}

export function rollDice({ count = 1, sides = 20, modifier = 0 } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new RangeError("A quantidade de dados deve ficar entre 1 e 100.");
  }
  if (!VALID_DICE.has(sides)) throw new RangeError("Tipo de dado não suportado.");
  if (!Number.isInteger(modifier) || modifier < -1000 || modifier > 1000) {
    throw new RangeError("Modificador inválido.");
  }
  const rolls = Array.from({ length: count }, () => rollDie(sides));
  return { count, sides, modifier, rolls, diceTotal: rolls.reduce((sum, value) => sum + value, 0), total: rolls.reduce((sum, value) => sum + value, modifier) };
}