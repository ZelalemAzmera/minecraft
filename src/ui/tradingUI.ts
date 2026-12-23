import { Inventory, ItemStack, Entity, ItemType, BlockType } from '../types';
import { getItemIcon } from './itemIcons';
import {
  VILLAGER_TRADES, TradeDefinition, TradeOfferState, normalizeOfferState, executeTrade,
  canAffordTrade, isTradeSoldOut, getTradeUses, countItem,
} from '../trading';

const ITEM_LABELS: Record<number, string> = {
  [ItemType.WHEAT]: 'Wheat',
  [ItemType.COAL]: 'Coal',
  [ItemType.EMERALD]: 'Emerald',
  [ItemType.BREAD]: 'Bread',
  [ItemType.IRON_PICKAXE]: 'Iron Pickaxe',
  [ItemType.DIAMOND]: 'Diamond',
  [BlockType.TORCH]: 'Torch',
  [BlockType.OBSIDIAN]: 'Obsidian',
  [BlockType.ENCHANTING_TABLE]: 'Enchanting Table',
  [BlockType.STONE]: 'Stone',
  [BlockType.DIRT]: 'Dirt',
  [BlockType.GRASS]: 'Grass Block',
  [BlockType.COBBLESTONE]: 'Cobblestone',
  [BlockType.WOOD_PLANKS]: 'Oak Planks',
  [BlockType.WOOD_LOG]: 'Oak Log',
  [BlockType.CRAFTING_TABLE]: 'Crafting Table',
  [BlockType.FURNACE]: 'Furnace',
  [BlockType.CHEST]: 'Chest',
  [ItemType.COOKED_BEEF]: 'Cooked Beef',
  [ItemType.IRON_INGOT]: 'Iron Ingot',
  [ItemType.STICK]: 'Stick',
};

export function getItemLabel(type: number): string {
  return ITEM_LABELS[type] ?? `Item ${type}`;
}

function makeIcon(type: number, size: number): HTMLElement {
  const icon = document.createElement('div');
  icon.className = 'trade-icon';
  icon.style.cssText = `width:${size}px;height:${size}px;background-image:${getItemIcon(type)};background-size:${size}px ${size}px;background-position:center;background-repeat:no-repeat;image-rendering:pixelated;`;
  return icon;
}

/** Villager trading screen: offer list on the left, player inventory on the right. */
export class TradingUI {
  private container: HTMLElement;
  private inventory: Inventory;
  private state: TradeOfferState;
  private entity: Entity;
  private onClose?: () => void;
  private onChange?: () => void;
  private onTrade?: (output: ItemStack, xp: number) => void;
  private statusEl: HTMLElement;
  private closed = false;

  constructor(entity: Entity, inventory: Inventory) {
    this.entity = entity;
    this.inventory = inventory;
    this.state = normalizeOfferState(entity.data.offers);
    // Keep usage counters on the villager so they persist with its entity data.
    entity.data.offers = this.state;
    this.statusEl = document.createElement('div');
    this.statusEl.id = 'trade-status';
    this.statusEl.style.cssText = 'color:#ddd;font-size:13px;min-height:18px;text-align:center;';
    this.container = this.createElement();
    document.body.appendChild(this.container);
    this.update();
  }

  setOnClose(cb: () => void): void { this.onClose = cb; }
  setOnChange(cb: () => void): void { this.onChange = cb; }
  setOnTrade(cb: (output: ItemStack, xp: number) => void): void { this.onTrade = cb; }

  private createElement(): HTMLElement {
    const overlay = document.createElement('div');
    overlay.id = 'trading-ui';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;z-index:200;font-family:monospace;';
    const panel = document.createElement('div');
    panel.style.cssText = 'background:rgba(30,30,30,0.96);border:2px solid #555;border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:14px;min-width:660px;box-shadow:0 0 30px rgba(0,0,0,0.8);';
    const title = document.createElement('h2');
    title.textContent = 'Villager Trading';
    title.style.cssText = 'margin:0;color:#fff;text-shadow:1px 1px 0 black;font-size:24px;';
    panel.appendChild(title);

    const content = document.createElement('div');
    content.style.cssText = 'display:flex;gap:18px;align-items:flex-start;';

    // Offers list
    const offers = document.createElement('div');
    offers.id = 'trade-offers';
    offers.style.cssText = 'display:flex;flex-direction:column;gap:6px;max-height:360px;overflow-y:auto;padding-right:4px;';
    for (const trade of VILLAGER_TRADES) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'trade-row';
      row.dataset.trade = trade.id;
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 8px;background:#2a2a2a;border:1px solid #555;border-radius:4px;color:#fff;cursor:pointer;font-family:inherit;font-size:13px;text-align:left;min-width:320px;';
      const input = document.createElement('span');
      input.className = 'trade-input';
      input.style.cssText = 'display:flex;align-items:center;gap:4px;min-width:92px;';
      input.appendChild(makeIcon(trade.inputs[0].type, 22));
      const inLabel = document.createElement('span');
      inLabel.textContent = `${trade.inputs[0].count}x ${getItemLabel(trade.inputs[0].type)}`;
      input.appendChild(inLabel);
      row.appendChild(input);
      const arrow = document.createElement('span');
      arrow.textContent = '→';
      arrow.style.cssText = 'color:#9a9a9a;';
      row.appendChild(arrow);
      const output = document.createElement('span');
      output.className = 'trade-output';
      output.style.cssText = 'display:flex;align-items:center;gap:4px;flex:1;';
      output.appendChild(makeIcon(trade.output.type, 22));
      const outLabel = document.createElement('span');
      outLabel.textContent = `${trade.output.count}x ${getItemLabel(trade.output.type)}`;
      output.appendChild(outLabel);
      row.appendChild(output);
      const uses = document.createElement('span');
      uses.className = 'trade-uses';
      uses.style.cssText = 'color:#aaa;font-size:11px;white-space:nowrap;';
      row.appendChild(uses);
      row.addEventListener('click', () => this.handleTrade(trade));
      offers.appendChild(row);
    }
    content.appendChild(offers);

    // Player inventory (display)
    const invWrap = document.createElement('div');
    invWrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(9,40px);grid-template-rows:repeat(3,40px);gap:3px;background:rgba(0,0,0,0.3);padding:6px;border-radius:4px;border:1px solid #444;';
    const hot = document.createElement('div');
    hot.style.cssText = 'display:grid;grid-template-columns:repeat(9,40px);gap:3px;background:rgba(0,0,0,0.3);padding:6px;border-radius:4px;border:1px solid #444;';
    for (let i = 0; i < 36; i++) {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.target = 'player';
      slot.dataset.index = String(i);
      slot.style.cssText = 'width:36px;height:36px;background:rgba(255,255,255,0.05);border:1px solid #444;border-radius:3px;display:flex;align-items:center;justify-content:center;position:relative;';
      if (i < 9) slot.style.border = '2px solid #666';
      const icon = document.createElement('div');
      icon.className = 'slot-icon';
      icon.style.cssText = 'width:28px;height:28px;background-size:28px 28px;background-position:center;background-repeat:no-repeat;image-rendering:pixelated;';
      slot.appendChild(icon);
      const count = document.createElement('span');
      count.className = 'slot-count';
      count.style.cssText = 'position:absolute;bottom:0;right:2px;font-size:11px;color:white;text-shadow:1px 1px 0 black;';
      slot.appendChild(count);
      (i < 9 ? hot : grid).appendChild(slot);
    }
    invWrap.appendChild(grid);
    invWrap.appendChild(hot);
    content.appendChild(invWrap);
    panel.appendChild(content);

    panel.appendChild(this.statusEl);

    const closeBtn = document.createElement('button');
    closeBtn.id = 'trade-close-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close (E)';
    closeBtn.style.cssText = 'padding:9px 20px;background:#c00;border:none;color:white;cursor:pointer;font-size:15px;border-radius:4px;align-self:center;';
    closeBtn.addEventListener('click', () => this.close());
    panel.appendChild(closeBtn);

    overlay.appendChild(panel);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.close(); });
    return overlay;
  }

  private handleTrade(trade: TradeDefinition): void {
    const result = executeTrade(this.inventory, this.state, trade);
    if (result.ok) {
      const inputText = trade.inputs.map(i => `${i.count}x ${getItemLabel(i.type)}`).join(' + ');
      this.statusEl.textContent = `Traded ${inputText} for ${result.output.count}x ${getItemLabel(result.output.type)}.`;
      this.onChange?.();
      this.onTrade?.(result.output, result.xp);
    } else if (result.reason === 'sold_out') {
      this.statusEl.textContent = 'That trade is sold out.';
    } else if (result.reason === 'missing_inputs') {
      this.statusEl.textContent = 'You do not have the required items.';
    } else {
      this.statusEl.textContent = 'Your inventory is full.';
    }
    this.update();
  }

  update(): void {
    if (this.closed) return;
    for (const trade of VILLAGER_TRADES) {
      const row = this.container.querySelector(`.trade-row[data-trade="${trade.id}"]`) as HTMLElement | null;
      if (!row) continue;
      const soldOut = isTradeSoldOut(this.state, trade);
      const affordable = canAffordTrade(this.inventory, trade);
      row.style.opacity = soldOut ? '0.4' : (affordable ? '1' : '0.72');
      row.style.borderColor = affordable && !soldOut ? '#8ab84a' : '#555';
      const uses = row.querySelector('.trade-uses') as HTMLElement | null;
      if (uses) {
        const left = Math.max(0, trade.maxUses - getTradeUses(this.state, trade));
        uses.textContent = soldOut ? 'Sold out' : `${left} left`;
      }
    }
    const slots = this.container.querySelectorAll('.slot');
    slots.forEach((el) => {
      const slotEl = el as HTMLElement;
      const index = parseInt(slotEl.dataset.index || '0', 10);
      const item = this.inventory.slots[index] ?? null;
      const icon = slotEl.querySelector('.slot-icon') as HTMLElement;
      const count = slotEl.querySelector('.slot-count') as HTMLElement;
      if (item) {
        icon.style.backgroundImage = getItemIcon(item.type);
        count.textContent = item.count > 1 ? String(item.count) : '';
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
      }
    });
  }

  /** Total count of an item in the player's inventory (display/read helper). */
  count(type: ItemStack['type']): number {
    return countItem(this.inventory, type);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.container.parentElement) this.container.parentElement.removeChild(this.container);
    this.onChange?.();
    this.onClose?.();
  }
}
