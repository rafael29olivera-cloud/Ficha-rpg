function roundCoins(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function purchaseShopItem(character, item, quantity, unitPrice, options = {}) {
  if (!character || !item?.id) throw new TypeError("Personagem e item são obrigatórios.");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) throw new RangeError("Quantidade inválida.");
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new RangeError("O preço unitário deve ser maior que zero.");
  const currency = { ...(character.currency || {}) };
  const balance = Number(currency.gp ?? character.gold ?? 0);
  if (!Number.isFinite(balance) || balance < 0) throw new RangeError("Saldo de PO inválido.");
  const total = roundCoins(unitPrice * quantity);
  if (total > balance) throw new RangeError("Ouro insuficiente.");
  if (typeof options.addToInventory !== "function") throw new TypeError("É necessário fornecer a operação de inclusão no inventário.");
  const added = options.addToInventory(character, { ...item, priceGp: unitPrice }, quantity);
  const nextCurrency = { ...currency, gp: roundCoins(balance - total) };
  const transaction = {
    id: options.transactionId || "purchase-" + String(options.now ?? Date.now()),
    type: "purchase",
    itemId: item.id,
    itemName: item.name,
    quantity,
    unitPrice: roundCoins(unitPrice),
    total,
    currency: "gp",
    priceSource: options.priceSource || "catalog",
    createdAt: options.now ?? new Date().toISOString()
  };
  return {
    ...added,
    currency: nextCurrency,
    gold: nextCurrency.gp,
    shopTransactions: [...(character.shopTransactions || []), transaction]
  };
}

export function setShopGoldBalance(character, amount, options = {}) {
  if (!character) throw new TypeError("Personagem não encontrado.");
  if (!Number.isFinite(amount) || amount < 0 || amount > 99999999) throw new RangeError("O saldo deve ser um valor entre 0 e 99.999.999 PO.");
  const currency = { ...(character.currency || {}) };
  const previous = Number(currency.gp ?? character.gold ?? 0);
  const next = roundCoins(amount);
  const transaction = {
    id: options.transactionId || "adjustment-" + String(options.now ?? Date.now()),
    type: "gm-adjustment",
    currency: "gp",
    previousBalance: roundCoins(previous),
    newBalance: next,
    delta: roundCoins(next - previous),
    note: String(options.note || "Ajuste manual do Mestre"),
    createdAt: options.now ?? new Date().toISOString()
  };
  return {
    ...character,
    currency: { ...currency, gp: next },
    gold: next,
    shopTransactions: [...(character.shopTransactions || []), transaction]
  };
}
