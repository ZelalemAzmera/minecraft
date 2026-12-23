import { Inventory, ItemStack, ItemType, BlockType } from './types';
import { addItem, canAddItem } from './crafting/engine';

export interface TradeInput {
  type: ItemStack['type'];
  count: number;
}

export interface TradeDefinition {
  id: string;
  inputs: TradeInput[];
  output: ItemStack;
  maxUses: number;
  xp: number;
}

/** Per-villager trade usage counters, stored on the villager entity. */
export interface TradeOfferState {
  uses: Record<string, number>;
}

/** Trades offered by every village trader, in display order. */
export const VILLAGER_TRADES: TradeDefinition[] = [
  { id: 'wheat-to-emerald', inputs: [{ type: ItemType.WHEAT, count: 10 }], output: { type: ItemType.EMERALD, count: 1 }, maxUses: 16, xp: 2 },
  { id: 'coal-to-emerald', inputs: [{ type: ItemType.COAL, count: 12 }], output: { type: ItemType.EMERALD, count: 1 }, maxUses: 12, xp: 2 },
  { id: 'emerald-to-bread', inputs: [{ type: ItemType.EMERALD, count: 1 }], output: { type: ItemType.BREAD, count: 6 }, maxUses: 16, xp: 1 },
  { id: 'emerald-to-torches', inputs: [{ type: ItemType.EMERALD, count: 1 }], output: { type: BlockType.TORCH, count: 8 }, maxUses: 12, xp: 1 },
  { id: 'emerald-to-iron-pickaxe', inputs: [{ type: ItemType.EMERALD, count: 3 }], output: { type: ItemType.IRON_PICKAXE, count: 1 }, maxUses: 3, xp: 4 },
  { id: 'emerald-to-obsidian', inputs: [{ type: ItemType.EMERALD, count: 2 }], output: { type: BlockType.OBSIDIAN, count: 1 }, maxUses: 8, xp: 3 },
  { id: 'emerald-to-diamond', inputs: [{ type: ItemType.EMERALD, count: 5 }], output: { type: ItemType.DIAMOND, count: 1 }, maxUses: 3, xp: 6 },
  { id: 'emerald-to-enchanting-table', inputs: [{ type: ItemType.EMERALD, count: 8 }], output: { type: BlockType.ENCHANTING_TABLE, count: 1 }, maxUses: 1, xp: 8 },
];

export function createOfferState(): TradeOfferState {
  return { uses: {} };
}

/** Validate/normalize an offer state loaded from entity data. */
export function normalizeOfferState(raw: unknown): TradeOfferState {
  const state = createOfferState();
  if (!raw || typeof raw !== 'object') return state;
  const uses = (raw as Record<string, unknown>).uses;
  if (uses && typeof uses === 'object') {
    for (const [id, value] of Object.entries(uses as Record<string, unknown>)) {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) state.uses[id] = Math.floor(n);
    }
  }
  return state;
}

export function getTradeUses(state: TradeOfferState, trade: TradeDefinition): number {
  return Math.max(0, Math.floor(Number(state.uses[trade.id] ?? 0)));
}

export function isTradeSoldOut(state: TradeOfferState, trade: TradeDefinition): boolean {
  return getTradeUses(state, trade) >= trade.maxUses;
}

export function countItem(inventory: Inventory, type: ItemStack['type']): number {
  return inventory.slots.reduce((n, slot) => n + (slot && slot.type === type ? slot.count : 0), 0);
}

export function canAffordTrade(inventory: Inventory, trade: TradeDefinition): boolean {
  return trade.inputs.every(input => countItem(inventory, input.type) >= input.count);
}

function removeItem(inventory: Inventory, type: ItemStack['type'], count: number): void {
  let remaining = count;
  for (let i = inventory.slots.length - 1; i >= 0 && remaining > 0; i--) {
    const slot = inventory.slots[i];
    if (!slot || slot.type !== type) continue;
    const take = Math.min(slot.count, remaining);
    slot.count -= take;
    remaining -= take;
    if (slot.count <= 0) inventory.slots[i] = null;
  }
}

export type TradeResult =
  | { ok: true; output: ItemStack; xp: number }
  | { ok: false; reason: 'sold_out' | 'missing_inputs' | 'inventory_full' };

/** Execute one trade: consume inputs and deliver the output when it all fits. */
export function executeTrade(inventory: Inventory, state: TradeOfferState, trade: TradeDefinition): TradeResult {
  if (isTradeSoldOut(state, trade)) return { ok: false, reason: 'sold_out' };
  if (!canAffordTrade(inventory, trade)) return { ok: false, reason: 'missing_inputs' };
  // Simulate on a copy first so a full inventory never eats the inputs.
  const simulated: Inventory = { size: inventory.size, slots: inventory.slots.map(s => s ? { ...s } : null) };
  for (const input of trade.inputs) removeItem(simulated, input.type, input.count);
  if (!canAddItem(simulated, trade.output)) return { ok: false, reason: 'inventory_full' };
  for (const input of trade.inputs) removeItem(inventory, input.type, input.count);
  addItem(inventory, trade.output);
  state.uses[trade.id] = getTradeUses(state, trade) + 1;
  return { ok: true, output: { ...trade.output }, xp: trade.xp };
}
