import { ItemStack, BlockType, ItemType, BlockEntity, Inventory } from '../types';
import { BLOCK_DEFINITIONS } from '../world/blocks';
import { CRAFTING_RECIPES } from './inventory';
import { addItem, canAddItem, canAddItems, consumeIngredients, findMatchingRecipe } from '../crafting/engine';

type SlotTarget = 'player' | 'block';

const ITEM_COLORS: Record<number, string> = {
  [BlockType.AIR]: 'transparent', [BlockType.GRASS]: '#5d9b3b', [BlockType.DIRT]: '#8b6b42',
  [BlockType.STONE]: '#7a7a7a', [BlockType.COBBLESTONE]: '#6b6b6b', [BlockType.WOOD_PLANKS]: '#c19a6b',
  [BlockType.WOOD_LOG]: '#8b5a2b', [BlockType.LEAVES]: '#2d6b1e', [BlockType.SAND]: '#e8d8a8',
  [BlockType.WATER]: '#3a7bd5', [BlockType.BEDROCK]: '#1a1a1a', [BlockType.COAL_ORE]: '#3a3a3a',
  [BlockType.IRON_ORE]: '#8b6b4a', [BlockType.GOLD_ORE]: '#d4a82a', [BlockType.DIAMOND_ORE]: '#3ac8d4',
  [BlockType.CRAFTING_TABLE]: '#8b6b42', [BlockType.FURNACE]: '#6b5b4a', [BlockType.CHEST]: '#8b5a2b',
  [BlockType.TORCH]: '#ffaa00', [BlockType.REDSTONE_ORE]: '#8b2a2a', [BlockType.REDSTONE_BLOCK]: '#ff0000',
  [BlockType.GLASS]: '#a8d0e8', [BlockType.GLOWSTONE]: '#ffff8a', [BlockType.TNT]: '#d42a2a',
  [BlockType.OBSIDIAN]: '#1a0a2a', [ItemType.DIAMOND]: '#3ac8d4', [ItemType.IRON_INGOT]: '#c8c8d8',
  [ItemType.GOLD_INGOT]: '#e8c84a', [ItemType.COAL]: '#3a3a3a', [ItemType.STICK]: '#8b6b42',
  [ItemType.COOKED_BEEF]: '#8b3a2a', [ItemType.BREAD]: '#d4b88a', [ItemType.BUCKET]: '#888888',
  [ItemType.WATER_BUCKET]: '#3a7bd5', [ItemType.LAVA_BUCKET]: '#ff6a00', [ItemType.IRON_PICKAXE]: '#c8c8d8',
  [ItemType.IRON_AXE]: '#c8c8d8', [ItemType.IRON_SHOVEL]: '#c8c8d8', [ItemType.IRON_SWORD]: '#c8c8d8',
};

function itemIcon(type: number): string {
  const color = ITEM_COLORS[type] || '#ff00ff';
  return `linear-gradient(135deg, ${color} 0%, ${color} 100%)`;
}

function shade(color: string, amount: number): string {
  const hex = color.replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(hex.substr(0, 2), 16) + amount));
  const g = Math.max(0, Math.min(255, parseInt(hex.substr(2, 2), 16) + amount));
  const b = Math.max(0, Math.min(255, parseInt(hex.substr(4, 2), 16) + amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function makeSlot(index: number, target: SlotTarget, onClick: (i: number, e: MouseEvent) => void, onRightClick: (i: number, e: MouseEvent) => void): HTMLElement {
  const slot = document.createElement('div');
  slot.className = 'slot';
  slot.dataset.index = String(index);
  slot.dataset.target = target;
  slot.style.cssText = 'width:40px;height:40px;background:rgba(255,255,255,0.05);border:1px solid #444;border-radius:3px;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer;';
  if (index < 9 && target === 'player') slot.style.border = '2px solid #666';
  const icon = document.createElement('div');
  icon.className = 'slot-icon';
  icon.style.cssText = 'width:32px;height:32px;background-size:32px 32px;background-position:center;background-repeat:no-repeat;image-rendering:pixelated;';
  slot.appendChild(icon);
  const count = document.createElement('span');
  count.className = 'slot-count';
  count.style.cssText = 'position:absolute;bottom:1px;right:2px;font-size:11px;color:white;text-shadow:1px 1px 0 black;';
  slot.appendChild(count);
  slot.addEventListener('click', (e) => onClick(index, e));
  slot.addEventListener('contextmenu', (e) => { e.preventDefault(); onRightClick(index, e); });
  return slot;
}

/** Base class for block entity UIs */
export abstract class BlockEntityUI {
  protected container: HTMLElement;
  protected blockEntity: BlockEntity;
  protected playerInventory: Inventory;
  protected draggedItem: ItemStack | null = null;
  protected dragSource: { type: SlotTarget; index: number } | null = null;
  protected onClose?: () => void;
  protected onChange?: () => void;
  protected closed: boolean = false;

  constructor(blockEntity: BlockEntity, playerInventory: Inventory) {
    this.blockEntity = blockEntity;
    this.playerInventory = playerInventory;
    this.container = this.createElement();
    document.body.appendChild(this.container);
  }

  protected abstract createElement(): HTMLElement;
  abstract update(): void;
  protected abstract getBlockSlot(index: number): ItemStack | null;
  protected abstract setBlockSlot(index: number, item: ItemStack | null): void;

  setOnClose(cb: () => void): void { this.onClose = cb; }
  setOnChange(cb: () => void): void { this.onChange = cb; }

  protected getItemsToReturn(): ItemStack[] {
    return this.draggedItem ? [this.draggedItem] : [];
  }

  close(): void {
    if (this.closed) return;
    const returning = this.getItemsToReturn();
    if (!canAddItems(this.playerInventory, returning)) {
      this.update();
      return;
    }
    for (const item of returning) addItem(this.playerInventory, item);
    this.closed = true;
    this.draggedItem = null;
    if (this.container.parentElement) this.container.parentElement.removeChild(this.container);
    document.body.style.cursor = 'default';
    this.onChange?.();
    this.onClose?.();
  }

  protected canStack(a: ItemStack, b: ItemStack): boolean {
    return a.type === b.type && a.damage === b.damage;
  }

  protected getSlot(target: SlotTarget, index: number): ItemStack | null {
    return target === 'player' ? this.playerInventory.slots[index] : this.getBlockSlot(index);
  }

  protected setSlot(target: SlotTarget, index: number, item: ItemStack | null): void {
    if (target === 'player') this.playerInventory.slots[index] = item;
    else this.setBlockSlot(index, item);
  }

  protected onSlotClick(target: SlotTarget, index: number, e: MouseEvent): void {
    const slot = this.getSlot(target, index);
    if (e.shiftKey) {
      const other: SlotTarget = target === 'player' ? 'block' : 'player';
      if (slot) this.transferTo(target, other, slot, index);
    } else if (this.draggedItem) {
      if (!slot || this.canStack(slot, this.draggedItem)) this.placeDragged(target, index);
    } else if (slot) {
      this.pickup(target, index, slot);
    }
    this.update();
  }

  protected onSlotRightClick(target: SlotTarget, index: number, e: MouseEvent): void {
    const slot = this.getSlot(target, index);
    if (this.draggedItem) {
      if (!slot || (this.canStack(slot, this.draggedItem) && slot.count < 64)) this.placeSingle(target, index);
    } else if (slot) {
      this.pickupHalf(target, index, slot);
    }
    this.update();
  }

  private pickup(target: SlotTarget, index: number, item: ItemStack): void {
    this.draggedItem = { ...item };
    this.dragSource = { type: target, index };
    this.setSlot(target, index, null);
    this.updateCursor();
  }

  private pickupHalf(target: SlotTarget, index: number, item: ItemStack): void {
    const half = Math.ceil(item.count / 2);
    this.draggedItem = { type: item.type, count: half, damage: item.damage };
    this.dragSource = { type: target, index };
    item.count -= half;
    if (item.count <= 0) this.setSlot(target, index, null);
    this.updateCursor();
  }

  private placeDragged(target: SlotTarget, index: number): void {
    if (!this.draggedItem) return;
    const slot = this.getSlot(target, index);
    if (slot && this.canStack(slot, this.draggedItem)) {
      const move = Math.min(64 - slot.count, this.draggedItem.count);
      slot.count += move;
      this.draggedItem.count -= move;
    } else if (!slot) {
      this.setSlot(target, index, this.draggedItem);
      this.draggedItem = null;
    }
    if (this.draggedItem && this.draggedItem.count <= 0) this.draggedItem = null;
    this.updateCursor();
  }

  private placeSingle(target: SlotTarget, index: number): void {
    if (!this.draggedItem) return;
    const slot = this.getSlot(target, index);
    if (slot && this.canStack(slot, this.draggedItem) && slot.count < 64) {
      slot.count++; this.draggedItem.count--;
    } else if (!slot) {
      this.setSlot(target, index, { type: this.draggedItem.type, count: 1, damage: this.draggedItem.damage });
      this.draggedItem.count--;
    }
    if (this.draggedItem && this.draggedItem.count <= 0) this.draggedItem = null;
    this.updateCursor();
  }

  private transferTo(from: SlotTarget, to: SlotTarget, item: ItemStack, sourceIndex: number): void {
    const destinationSize = to === 'player'
      ? this.playerInventory.slots.length
      : ((this.blockEntity.data.inventory as (ItemStack | null)[] | undefined)?.length ?? 0);
    // Fill existing stacks first.
    for (let i = 0; i < destinationSize && item.count > 0; i++) {
      const dst = this.getSlot(to, i);
      if (dst && this.canStack(dst, item) && dst.count < 64) {
        const move = Math.min(64 - dst.count, item.count);
        dst.count += move;
        item.count -= move;
      }
    }
    for (let i = 0; i < destinationSize && item.count > 0; i++) {
      if (!this.getSlot(to, i)) {
        const moved = Math.min(64, item.count);
        this.setSlot(to, i, { ...item, count: moved });
        item.count -= moved;
      }
    }
    this.setSlot(from, sourceIndex, item.count > 0 ? item : null);
    this.onChange?.();
  }

  protected updateCursor(): void {
    document.body.style.cursor = this.draggedItem ? 'grabbing' : 'default';
  }

  protected buildPlayerInventory(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
    const main = document.createElement('div');
    main.style.cssText = 'display:grid;grid-template-columns:repeat(9,44px);grid-template-rows:repeat(3,44px);gap:4px;background:rgba(0,0,0,0.3);padding:8px;border-radius:4px;border:1px solid #444;';
    for (let i = 9; i < 36; i++) main.appendChild(makeSlot(i, 'player', (idx, e) => this.onSlotClick('player', idx, e), (idx, e) => this.onSlotRightClick('player', idx, e)));
    wrap.appendChild(main);
    const hot = document.createElement('div');
    hot.style.cssText = 'display:grid;grid-template-columns:repeat(9,44px);gap:4px;background:rgba(0,0,0,0.3);padding:8px;border-radius:4px;border:1px solid #444;';
    for (let i = 0; i < 9; i++) hot.appendChild(makeSlot(i, 'player', (idx, e) => this.onSlotClick('player', idx, e), (idx, e) => this.onSlotRightClick('player', idx, e)));
    wrap.appendChild(hot);
    return wrap;
  }

  protected refreshSlots(): void {
    const slots = this.container.querySelectorAll('.slot');
    slots.forEach((el) => {
      const slotEl = el as HTMLElement;
      const target = slotEl.dataset.target as SlotTarget;
      const index = parseInt(slotEl.dataset.index || '0');
      const item = this.getSlot(target, index);
      const icon = slotEl.querySelector('.slot-icon') as HTMLElement;
      const count = slotEl.querySelector('.slot-count') as HTMLElement;
      if (item) {
        icon.style.backgroundImage = itemIcon(item.type);
        count.textContent = item.count > 1 ? String(item.count) : '';
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
      }
    });
  }

  protected makePanel(title: string, width: number): { overlay: HTMLElement; panel: HTMLElement; content: HTMLElement } {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;z-index:200;font-family:monospace;';
    const panel = document.createElement('div');
    panel.style.cssText = `background:rgba(30,30,30,0.95);border:2px solid #555;border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:16px;min-width:${width}px;box-shadow:0 0 30px rgba(0,0,0,0.8);`;
    const h = document.createElement('h2');
    h.textContent = title;
    h.style.cssText = 'margin:0;color:#fff;text-shadow:1px 1px 0 black;font-size:24px;';
    panel.appendChild(h);
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;gap:16px;';
    panel.appendChild(content);
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close (E)';
    closeBtn.style.cssText = 'padding:10px 20px;background:#c00;border:none;color:white;cursor:pointer;font-size:16px;border-radius:4px;align-self:center;';
    closeBtn.addEventListener('click', () => this.close());
    panel.appendChild(closeBtn);
    overlay.appendChild(panel);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.close(); });
    // E/Escape are owned by the game shell; avoid stale document listeners.
    return { overlay, panel, content };
  }

  protected static readonly SLOT_CSS = 'width:40px;height:40px;';
}

/** Chest UI - 27 slots */
export class ChestUI extends BlockEntityUI {
  createElement(): HTMLElement {
    const { overlay, content } = this.makePanel('Chest', 600);
    const chest = document.createElement('div');
    chest.style.cssText = 'display:grid;grid-template-columns:repeat(9,44px);grid-template-rows:repeat(3,44px);gap:4px;background:rgba(0,0,0,0.3);padding:8px;border-radius:4px;border:1px solid #444;';
    for (let i = 0; i < 27; i++) chest.appendChild(makeSlot(i, 'block', (idx, e) => this.onSlotClick('block', idx, e), (idx, e) => this.onSlotRightClick('block', idx, e)));
    const col = document.createElement('div');
    col.style.cssText = 'display:flex;flex-direction:column;gap:16px;';
    col.appendChild(chest);
    col.appendChild(this.buildPlayerInventory());
    content.appendChild(col);
    return overlay;
  }
  protected getBlockSlot(index: number): ItemStack | null { return (this.blockEntity.data.inventory as ItemStack[] | undefined)?.[index] ?? null; }
  protected setBlockSlot(index: number, item: ItemStack | null): void {
    if (!this.blockEntity.data.inventory) this.blockEntity.data.inventory = [];
    const inv = this.blockEntity.data.inventory as (ItemStack | null)[];
    while (inv.length <= index) inv.push(null);
    inv[index] = item;
    this.onChange?.();
  }
  update(): void { this.refreshSlots(); }
}

/** Furnace UI - 3 slots + progress bars */
export class FurnaceUI extends BlockEntityUI {
  private fuelBar: HTMLElement | null = null;
  private progressBar: HTMLElement | null = null;

  createElement(): HTMLElement {
    const { overlay, content } = this.makePanel('Furnace', 400);
    const col = document.createElement('div');
    col.style.cssText = 'display:flex;flex-direction:column;gap:16px;align-items:center;';
    const area = document.createElement('div');
    area.style.cssText = 'display:flex;flex-direction:column;gap:12px;align-items:center;';

    const top = document.createElement('div');
    top.style.cssText = 'display:flex;align-items:center;gap:16px;';
    top.appendChild(this.makeFurnaceSlot(0, 'Input'));
    const progWrap = document.createElement('div');
    progWrap.style.cssText = 'width:60px;height:20px;background:rgba(0,0,0,0.5);border:1px solid #444;border-radius:4px;position:relative;overflow:hidden;';
    this.progressBar = document.createElement('div');
    this.progressBar.style.cssText = 'height:100%;background:linear-gradient(90deg,#ff6b00,#ffaa00);width:0%;';
    progWrap.appendChild(this.progressBar);
    top.appendChild(progWrap);
    top.appendChild(this.makeFurnaceSlot(2, 'Output'));
    area.appendChild(top);

    const bottom = document.createElement('div');
    bottom.style.cssText = 'display:flex;align-items:center;gap:16px;';
    bottom.appendChild(this.makeFurnaceSlot(1, 'Fuel'));
    const fuelWrap = document.createElement('div');
    fuelWrap.style.cssText = 'width:20px;height:80px;background:rgba(0,0,0,0.5);border:1px solid #444;border-radius:4px;position:relative;';
    this.fuelBar = document.createElement('div');
    this.fuelBar.style.cssText = 'width:100%;background:linear-gradient(0deg,#ff6b00,#ffaa00);height:0%;position:absolute;bottom:0;';
    fuelWrap.appendChild(this.fuelBar);
    bottom.appendChild(fuelWrap);
    area.appendChild(bottom);
    col.appendChild(area);
    col.appendChild(this.buildPlayerInventory());
    content.appendChild(col);
    return overlay;
  }

  private makeFurnaceSlot(index: number, label: string): HTMLElement {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;';
    const slot = makeSlot(index, 'block', (idx, e) => this.onSlotClick('block', idx, e), (idx, e) => this.onSlotRightClick('block', idx, e));
    slot.style.border = '2px solid #444';
    wrap.appendChild(slot);
    const lbl = document.createElement('span');
    lbl.textContent = label;
    lbl.style.cssText = 'color:#aaa;font-size:11px;';
    wrap.appendChild(lbl);
    return wrap;
  }

  protected getBlockSlot(index: number): ItemStack | null { return (this.blockEntity.data.inventory as ItemStack[] | undefined)?.[index] ?? null; }
  protected setBlockSlot(index: number, item: ItemStack | null): void {
    if (!this.blockEntity.data.inventory) this.blockEntity.data.inventory = [];
    const inv = this.blockEntity.data.inventory as (ItemStack | null)[];
    while (inv.length <= index) inv.push(null);
    inv[index] = item;
    this.onChange?.();
  }

  update(): void {
    this.refreshSlots();
    if (this.fuelBar) {
      const t = (this.blockEntity.data.fuelTime as number) || 0;
      const m = (this.blockEntity.data.maxFuelTime as number) || 1;
      this.fuelBar.style.height = `${Math.min(100, (t / m) * 100)}%`;
    }
    if (this.progressBar) {
      const t = (this.blockEntity.data.cookTime as number) || 0;
      const m = (this.blockEntity.data.maxCookTime as number) || 1;
      this.progressBar.style.width = `${Math.min(100, (t / m) * 100)}%`;
    }
  }
}

/** Crafting Table UI - 3x3 grid + result */
export class CraftingTableUI extends BlockEntityUI {
  private craftingGrid: (ItemStack | null)[][] = [[null, null, null], [null, null, null], [null, null, null]];
  private craftingResult: ItemStack | null = null;

  createElement(): HTMLElement {
    const { overlay, content } = this.makePanel('Crafting Table', 600);
    const left = document.createElement('div');
    left.style.cssText = 'display:flex;flex-direction:column;gap:12px;align-items:center;';
    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,48px);grid-template-rows:repeat(3,48px);gap:4px;background:rgba(0,0,0,0.3);padding:8px;border-radius:4px;border:1px solid #444;';
    for (let i = 0; i < 9; i++) grid.appendChild(makeSlot(i, 'block', (idx, e) => this.onSlotClick('block', idx, e), (idx, e) => this.onSlotRightClick('block', idx, e)));
    left.appendChild(grid);
    const res = document.createElement('div');
    res.id = 'crafting-result';
    res.style.cssText = 'width:48px;height:48px;background:rgba(0,0,0,0.3);border:2px dashed #666;border-radius:4px;display:flex;align-items:center;justify-content:center;position:relative;';
    const ri = document.createElement('div');
    ri.className = 'result-icon';
    ri.style.cssText = 'width:40px;height:40px;background-size:40px 40px;background-position:center;background-repeat:no-repeat;';
    res.appendChild(ri);
    res.addEventListener('click', () => { this.takeResult(false); });
    res.addEventListener('contextmenu', (e) => { e.preventDefault(); this.takeResult(true); });
    left.appendChild(res);
    content.appendChild(left);
    content.appendChild(this.buildPlayerInventory());
    return overlay;
  }

  private takeResult(_half: boolean): void {
    if (!this.craftingResult || !canAddItem(this.playerInventory, this.craftingResult)) return;
    addItem(this.playerInventory, this.craftingResult);
    consumeIngredients(this.craftingGrid);
    this.updateCraftingResult();
    this.onChange?.();
    this.update();
  }

  private updateCraftingResult(): void {
    const recipe = findMatchingRecipe(this.craftingGrid, CRAFTING_RECIPES);
    this.craftingResult = recipe ? { ...recipe.result } : null;
  }

  protected getItemsToReturn(): ItemStack[] {
    const items = super.getItemsToReturn();
    for (const row of this.craftingGrid) for (const item of row) if (item) items.push(item);
    return items;
  }

  protected getBlockSlot(index: number): ItemStack | null {
    if (index < 0 || index > 8 || !this.craftingGrid || !this.craftingGrid[Math.floor(index / 3)]) return null;
    return this.craftingGrid[Math.floor(index / 3)][index % 3] ?? null;
  }
  protected setBlockSlot(index: number, item: ItemStack | null): void {
    if (index >= 0 && index <= 8) { this.craftingGrid[Math.floor(index / 3)][index % 3] = item; this.updateCraftingResult(); }
    this.onChange?.();
  }

  update(): void {
    this.refreshSlots();
    const res = this.container.querySelector('#crafting-result') as HTMLElement | null;
    if (res) {
      const icon = res.querySelector('.result-icon') as HTMLElement;
      if (this.craftingResult) { icon.style.backgroundImage = itemIcon(this.craftingResult.type); res.style.borderColor = '#0f0'; }
      else { icon.style.backgroundImage = ''; res.style.borderColor = '#666'; }
    }
  }
}

export function createBlockEntityUI(blockEntity: BlockEntity, playerInventory: Inventory): BlockEntityUI | null {
  let ui: BlockEntityUI | null = null;
  switch (blockEntity.type) {
    case BlockType.CHEST: ui = new ChestUI(blockEntity, playerInventory); break;
    case BlockType.FURNACE: ui = new FurnaceUI(blockEntity, playerInventory); break;
    case BlockType.CRAFTING_TABLE: ui = new CraftingTableUI(blockEntity, playerInventory); break;
    default: return null;
  }
  // Base constructor no longer triggers update(); run it after subclass state is initialized.
  ui.update();
  return ui;
}
