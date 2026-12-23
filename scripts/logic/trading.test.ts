import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VILLAGER_TRADES, createOfferState, executeTrade, canAffordTrade, countItem, normalizeOfferState, getTradeUses,
} from '../../src/trading';
import { Inventory, ItemStack, ItemType, BlockType } from '../../src/types';

function inv(...stacks: (ItemStack | null)[]): Inventory {
  const slots: (ItemStack | null)[] = new Array(36).fill(null);
  for (let i = 0; i < stacks.length; i++) slots[i] = stacks[i] ? { ...stacks[i]! } : null;
  return { slots, size: 36 };
}

const trade = (id: string) => VILLAGER_TRADES.find(t => t.id === id)!;

test('trade ids are unique and every trade is well-formed', () => {
  const ids = new Set(VILLAGER_TRADES.map(t => t.id));
  assert.equal(ids.size, VILLAGER_TRADES.length);
  for (const t of VILLAGER_TRADES) {
    assert.ok(t.inputs.length > 0 && t.inputs.every(i => i.count > 0 && i.type > 0));
    assert.ok(t.output.count > 0 && t.output.type > 0);
    assert.ok(t.maxUses > 0 && t.xp > 0);
  }
});

test('selling coal earns an emerald which buys bread', () => {
  const inventory = inv({ type: ItemType.COAL, count: 30 }, { type: BlockType.STONE, count: 5 });
  const state = createOfferState();
  assert.equal(canAffordTrade(inventory, trade('coal-to-emerald')), true);
  const result = executeTrade(inventory, state, trade('coal-to-emerald'));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.output, { type: ItemType.EMERALD, count: 1 });
    assert.equal(result.xp, 2);
  }
  assert.equal(countItem(inventory, ItemType.COAL), 18);
  assert.equal(countItem(inventory, ItemType.EMERALD), 1);
  assert.equal(getTradeUses(state, trade('coal-to-emerald')), 1);

  const bread = executeTrade(inventory, state, trade('emerald-to-bread'));
  assert.equal(bread.ok, true);
  assert.equal(countItem(inventory, ItemType.EMERALD), 0);
  assert.equal(countItem(inventory, ItemType.BREAD), 6);
  assert.equal(getTradeUses(state, trade('emerald-to-bread')), 1);
});

test('trades reject missing inputs, sold-out offers and full inventories without side effects', () => {
  const poor = inv({ type: ItemType.COAL, count: 11 });
  const state = createOfferState();
  const missing = executeTrade(poor, state, trade('coal-to-emerald'));
  assert.deepEqual(missing, { ok: false, reason: 'missing_inputs' });
  assert.equal(countItem(poor, ItemType.COAL), 11);
  assert.equal(getTradeUses(state, trade('coal-to-emerald')), 0);

  // Only one enchanting table is ever sold.
  const rich = inv({ type: ItemType.EMERALD, count: 20 });
  const first = executeTrade(rich, state, trade('emerald-to-enchanting-table'));
  assert.equal(first.ok, true);
  const second = executeTrade(rich, state, trade('emerald-to-enchanting-table'));
  assert.deepEqual(second, { ok: false, reason: 'sold_out' });
  assert.equal(countItem(rich, ItemType.EMERALD), 12);

  // Full inventory: inputs must not be consumed when the output cannot fit.
  const full = inv({ type: ItemType.EMERALD, count: 5 }, { type: BlockType.STONE, count: 64 }, { type: BlockType.DIRT, count: 64 });
  while (full.slots.every(s => s !== null) === false) {
    const idx = full.slots.findIndex(s => s === null);
    if (idx < 0) break;
    full.slots[idx] = { type: BlockType.DIRT, count: 64 };
  }
  const fullState = createOfferState();
  const blocked = executeTrade(full, fullState, trade('emerald-to-bread'));
  assert.deepEqual(blocked, { ok: false, reason: 'inventory_full' });
  assert.equal(countItem(full, ItemType.EMERALD), 5);
  assert.equal(getTradeUses(fullState, trade('emerald-to-bread')), 0);
});

test('inputs can be spread across several stacks', () => {
  const inventory = inv({ type: ItemType.EMERALD, count: 2 }, null, { type: ItemType.EMERALD, count: 2 }, { type: ItemType.EMERALD, count: 2 });
  const state = createOfferState();
  const result = executeTrade(inventory, state, trade('emerald-to-diamond'));
  assert.equal(result.ok, true);
  assert.equal(countItem(inventory, ItemType.EMERALD), 1);
  assert.equal(countItem(inventory, ItemType.DIAMOND), 1);
});

test('offer state normalization drops junk values', () => {
  assert.deepEqual(normalizeOfferState(null), { uses: {} });
  assert.deepEqual(normalizeOfferState({ uses: { 'coal-to-emerald': 3, bad: -1, x: 'nope' } }), { uses: { 'coal-to-emerald': 3 } });
  const state = normalizeOfferState({ uses: { 'emerald-to-bread': 99 } });
  const result = executeTrade(inv({ type: ItemType.EMERALD, count: 5 }), state, trade('emerald-to-bread'));
  assert.deepEqual(result, { ok: false, reason: 'sold_out' });
});
