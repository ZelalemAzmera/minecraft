import { Inventory, ItemStack } from '../types';
import { getItemIcon } from './itemIcons';
import { TradingUI } from './tradingUI';
import { generateEnchantmentOptions, EnchantmentOption, calculateXPCost, canEnchant, applyEnchantment, countBookshelves, getItemEnchantability } from '../enchanting';

/** Enchanting table UI: item slot + lapis slot + 3 enchantment options on the right. */
export class EnchantingUI {
  private container: HTMLElement;
  private inventory: Inventory;
  private onClose?: () => void;
  private onChange?: () => void;
  private tableX: number;
  private tableY: number;
  private tableZ: number;
  private itemSlot: ItemStack | null = null;
  private lapisSlot: ItemStack | null = null;
  private options: EnchantmentOption[] = [];
  private bookshelves: number;
  private xpLevel: number;
  private closed = false;

  constructor(inventory: Inventory, world: any, x: number, y: number, z: number, xpLevel: number) {
    this.inventory = inventory;
    this.tableX = x;
    this.tableY = y;
    this.tableZ = z;
    this.xpLevel = xpLevel;
    this.bookshelves = countBookshelves(world, x, y, z);
    this.container = this.createElement();
    document.body.appendChild(this.container);
    this.updateOptions();
  }

  setOnClose(cb: () => void): void { this.onClose = cb; }
  setOnChange(cb: () => void): void { this.onChange = cb; }

  private createElement(): HTMLElement {
    const overlay = document.createElement('div');
    overlay.id = 'enchanting-ui';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;z-index:200;font-family:monospace;';
    const panel = document.createElement('div');
    panel.style.cssText = 'background:rgba(30,30,30,0.96);border:2px solid #555;border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:14px;min-width:640px;box-shadow:0 0 30px rgba(0,0,0,0.8);';
    const title = document.createElement('h2');
    title.textContent = 'Enchanting Table';
    title.style.cssText = 'margin:0;color:#fff;text-shadow:1px 1px 0 black;font-size:24px;';
    panel.appendChild(title);

    const content = document.createElement('div');
    content.style.cssText = 'display:flex;gap:18px;align-items:flex-start;';

    // Left side: slots
    const left = document.createElement('div');
    left.style.cssText = 'display:flex;flex-direction:column;gap:12px;align-items:center;';
    
    // Item slot
    const itemWrap = document.createElement('div');
    itemWrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;';
    const itemLabel = document.createElement('span');
    itemLabel.textContent = 'Item';
    itemLabel.style.cssText = 'color:#aaa;font-size:11px;';
    itemWrap.appendChild(itemLabel);
    const itemSlot = document.createElement('div');
    itemSlot.className = 'enchant-slot';
    itemSlot.dataset.slot = 'item';
    itemSlot.style.cssText = 'width:56px;height:56px;background:rgba(0,0,0,0.3);border:2px solid #444;border-radius:4px;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer;';
    itemSlot.innerHTML = '<div class="slot-icon" style="width:48px;height:48px;background-size:48px 48px;background-position:center;background-repeat:no-repeat;image-rendering:pixelated;"></div><span class="slot-count" style="position:absolute;bottom:0;right:2px;font-size:11px;color:white;text-shadow:1px 1px 0 black;"></span>';
    itemSlot.addEventListener('click', () => this.handleSlotClick('item'));
    itemWrap.appendChild(itemSlot);
    left.appendChild(itemWrap);

    // Lapis slot
    const lapisWrap = document.createElement('div');
    lapisWrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;';
    const lapisLabel = document.createElement('span');
    lapisLabel.textContent = 'Lapis Lazuli';
    lapisLabel.style.cssText = 'color:#aaa;font-size:11px;';
    lapisWrap.appendChild(lapisLabel);
    const lapisSlot = document.createElement('div');
    lapisSlot.className = 'enchant-slot';
    lapisSlot.dataset.slot = 'lapis';
    lapisSlot.style.cssText = 'width:56px;height:56px;background:rgba(0,0,0,0.3);border:2px solid #444;border-radius:4px;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer;';
    lapisSlot.innerHTML = '<div class="slot-icon" style="width:48px;height:48px;background-size:48px 48px;background-position:center;background-repeat:no-repeat;image-rendering:pixelated;"></div><span class="slot-count" style="position:absolute;bottom:0;right:2px;font-size:11px;color:white;text-shadow:1px 1px 0 black;"></span>';
    lapisSlot.addEventListener('click', () => this.handleSlotClick('lapis'));
    lapisWrap.appendChild(lapisSlot);
    left.appendChild(lapisWrap);

    // Bookshelves indicator
    const bookshelfInfo = document.createElement('div');
    bookshelfInfo.id = 'enchant-bookshelves';
    bookshelfInfo.style.cssText = 'color:#8ab84a;font-size:13px;text-align:center;margin-top:8px;';
    left.appendChild(bookshelfInfo);

    // XP level display
    const xpInfo = document.createElement('div');
    xpInfo.id = 'enchant-xp';
    xpInfo.style.cssText = 'color:#ffaa00;font-size:13px;text-align:center;';
    left.appendChild(xpInfo);

    content.appendChild(left);

    // Right side: enchantment options
    const right = document.createElement('div');
    right.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
    const optLabel = document.createElement('span');
    optLabel.textContent = 'Enchantments';
    optLabel.style.cssText = 'color:#fff;font-size:14px;margin-bottom:4px;';
    right.appendChild(optLabel);
    
    const optionsContainer = document.createElement('div');
    optionsContainer.id = 'enchant-options';
    optionsContainer.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
    for (let i = 0; i < 3; i++) {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = 'enchant-option';
      opt.dataset.index = String(i);
      opt.style.cssText = 'padding:10px 14px;background:#2a2a2a;border:1px solid #555;border-radius:4px;color:#fff;cursor:pointer;font-family:inherit;font-size:13px;text-align:left;display:flex;align-items:center;gap:10px;min-width:280px;';
      opt.innerHTML = '<div class="opt-icon" style="width:36px;height:36px;background-size:36px 36px;background-position:center;background-repeat:no-repeat;image-rendering:pixelated;"></div><span class="opt-text" style="flex:1;">No item</span><span class="opt-cost" style="color:#ffaa00;font-size:12px;"></span>';
      opt.addEventListener('click', () => this.handleEnchant(i));
      optionsContainer.appendChild(opt);
    }
    right.appendChild(optionsContainer);
    content.appendChild(right);

    panel.appendChild(content);

    // Player inventory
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
      slot.addEventListener('click', () => this.handlePlayerSlotClick(i));
      (i < 9 ? hot : grid).appendChild(slot);
    }
    invWrap.appendChild(grid);
    invWrap.appendChild(hot);
    panel.appendChild(invWrap);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close (E)';
    closeBtn.style.cssText = 'padding:9px 20px;background:#c00;border:none;color:white;cursor:pointer;font-size:15px;border-radius:4px;align-self:center;';
    closeBtn.addEventListener('click', () => this.close());
    panel.appendChild(closeBtn);

    overlay.appendChild(panel);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.close(); });
    return overlay;
  }

  private updateOptions(): void {
    this.options = [];
    if (this.itemSlot) {
      const enchantability = getItemEnchantability(this.itemSlot.type);
      this.options = generateEnchantmentOptions(this.itemSlot.type, enchantability, this.bookshelves, this.xpLevel, this.lapisSlot?.count ?? 0);
    }
    this.update();
  }

  private handleSlotClick(slot: 'item' | 'lapis'): void {
    // Clicking the item/lapis slot with an empty hand does nothing.
    // The actual item movement is done via player inventory clicks.
    // This just focuses the slot visually.
  }

  private handlePlayerSlotClick(index: number): void {
    const item = this.inventory.slots[index];
    if (!item) return;

    // Try to put into item slot if it's a valid enchantable item
    if (this.itemSlot === null && this.isEnchantable(item.type)) {
      this.itemSlot = { ...item };
      this.inventory.slots[index] = null;
      this.updateOptions();
    } else if (this.lapisSlot === null && item.type === 211) { // LAPIS_LAZULI = 211
      this.lapisSlot = { ...item };
      this.inventory.slots[index] = null;
      this.updateOptions();
    } else if (this.itemSlot && item.type === this.itemSlot.type && this.itemSlot.count < 64) {
      // Stack with existing item
      const space = 64 - this.itemSlot.count;
      const move = Math.min(space, item.count);
      this.itemSlot.count += move;
      item.count -= move;
      if (item.count <= 0) this.inventory.slots[index] = null;
      this.updateOptions();
    } else if (this.lapisSlot && item.type === 211 && this.lapisSlot.count < 64) {
      const space = 64 - this.lapisSlot.count;
      const move = Math.min(space, item.count);
      this.lapisSlot.count += move;
      item.count -= move;
      if (item.count <= 0) this.inventory.slots[index] = null;
      this.updateOptions();
    }
    this.onChange?.();
  }

  private isEnchantable(type: number): boolean {
    // Tools, weapons, armor, bow, fishing rod, shield, trident, crossbow
    if (type >= 100 && type <= 124) return true; // tools/weapons
    if (type >= 400 && type <= 423) return true; // armor
    if (type === 129 || type === 130 || type === 131 || type === 126 || type === 128 || type === 125) return true; // bow, crossbow, trident, fishing rod, shield, shears
    return false;
  }

  private handleEnchant(index: number): void {
    if (index >= this.options.length) return;
    const option = this.options[index];
    if (!this.itemSlot || !this.lapisSlot) return;
    if (!canEnchant(this.xpLevel, this.lapisSlot.count, option, this.bookshelves)) return;

    // Deduct XP
    const cost = calculateXPCost(option, this.bookshelves);
    this.xpLevel -= cost;

    // Deduct lapis
    this.lapisSlot.count -= option.level;
    if (this.lapisSlot.count <= 0) this.lapisSlot = null;

    // Apply enchantment
    this.itemSlot = applyEnchantment(this.itemSlot, option);

    this.updateOptions();
    this.onChange?.();
  }

  update(): void {
    if (this.closed) return;

    // Update item slot display
    const itemSlotEl = this.container.querySelector('.enchant-slot[data-slot="item"]') as HTMLElement;
    if (itemSlotEl) {
      const icon = itemSlotEl.querySelector('.slot-icon') as HTMLElement;
      const count = itemSlotEl.querySelector('.slot-count') as HTMLElement;
      if (this.itemSlot) {
        icon.style.backgroundImage = getItemIcon(this.itemSlot.type);
        count.textContent = this.itemSlot.count > 1 ? String(this.itemSlot.count) : '';
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
      }
    }

    // Update lapis slot display
    const lapisSlotEl = this.container.querySelector('.enchant-slot[data-slot="lapis"]') as HTMLElement;
    if (lapisSlotEl) {
      const icon = lapisSlotEl.querySelector('.slot-icon') as HTMLElement;
      const count = lapisSlotEl.querySelector('.slot-count') as HTMLElement;
      if (this.lapisSlot) {
        icon.style.backgroundImage = getItemIcon(this.lapisSlot.type);
        count.textContent = this.lapisSlot.count > 1 ? String(this.lapisSlot.count) : '';
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
      }
    }

    // Bookshelves and XP
    const bsEl = this.container.querySelector('#enchant-bookshelves');
    if (bsEl) bsEl.textContent = `Bookshelves: ${this.bookshelves}/15`;
    const xpEl = this.container.querySelector('#enchant-xp');
    if (xpEl) xpEl.textContent = `Your Level: ${this.xpLevel}`;

    // Enchantment options
    for (let i = 0; i < 3; i++) {
      const optEl = this.container.querySelector(`.enchant-option[data-index="${i}"]`) as HTMLButtonElement | null;
      if (!optEl) continue;
      if (i < this.options.length) {
        const opt = this.options[i];
        const cost = calculateXPCost(opt, this.bookshelves);
        const affordable = canEnchant(this.xpLevel, this.lapisSlot?.count ?? 0, opt, this.bookshelves);
        optEl.style.opacity = affordable ? '1' : '0.5';
        optEl.style.borderColor = affordable ? '#8ab84a' : '#555';
        optEl.disabled = !affordable;
        const icon = optEl.querySelector('.opt-icon') as HTMLElement;
        icon.style.backgroundImage = getItemIcon(opt.enchantment.id.includes('protection') ? 43 : 205); // placeholder
        const text = optEl.querySelector('.opt-text') as HTMLElement;
        text.textContent = `${opt.enchantment.name} ${this.romanNumeral(opt.level)}`;
        const costEl = optEl.querySelector('.opt-cost') as HTMLElement;
        costEl.textContent = `${cost} XP + ${opt.level} Lapis`;
      } else {
        optEl.style.opacity = '0.3';
        optEl.style.borderColor = '#444';
        optEl.disabled = true;
        const icon = optEl.querySelector('.opt-icon') as HTMLElement;
        icon.style.backgroundImage = '';
        const text = optEl.querySelector('.opt-text') as HTMLElement;
        text.textContent = 'No item';
        const costEl = optEl.querySelector('.opt-cost') as HTMLElement;
        costEl.textContent = '';
      }
    }

    // Player inventory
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

  private romanNumeral(num: number): string {
    const romans = ['', 'I', 'II', 'III', 'IV', 'V'];
    return romans[num] || String(num);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    // Return items to inventory
    if (this.itemSlot) {
      let remaining = this.itemSlot.count;
      for (let i = 0; i < this.inventory.slots.length && remaining > 0; i++) {
        const slot = this.inventory.slots[i];
        if (!slot) {
          this.inventory.slots[i] = { ...this.itemSlot, count: Math.min(remaining, 64) };
          remaining -= Math.min(remaining, 64);
        } else if (slot.type === this.itemSlot.type && slot.count < 64) {
          const move = Math.min(64 - slot.count, remaining);
          slot.count += move;
          remaining -= move;
        }
      }
    }
    if (this.lapisSlot) {
      let remaining = this.lapisSlot.count;
      for (let i = 0; i < this.inventory.slots.length && remaining > 0; i++) {
        const slot = this.inventory.slots[i];
        if (!slot) {
          this.inventory.slots[i] = { ...this.lapisSlot, count: Math.min(remaining, 64) };
          remaining -= Math.min(remaining, 64);
        } else if (slot.type === this.lapisSlot.type && slot.count < 64) {
          const move = Math.min(64 - slot.count, remaining);
          slot.count += move;
          remaining -= move;
        }
      }
    }
    if (this.container.parentElement) this.container.parentElement.removeChild(this.container);
    this.onChange?.();
    this.onClose?.();
  }
}
