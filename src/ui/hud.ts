import { PlayerState, GameMode, ItemStack, BlockType, ItemType, MAX_OXYGEN } from '../types';
import { getBlockDefinition, BLOCK_DEFINITIONS } from '../world/blocks';
import { getItemIcon } from './itemIcons';
import { getDurabilityFraction } from '../items/durability';
import { equippedArmorPoints } from '../player/armor';
import { UI_SPRITES } from './gameArt';

/** Keep the classic 182-pixel Java HUD proportional across common viewport sizes. */
function getHudScale(): number {
  return Math.max(1, Math.min(1.6, window.innerWidth / 850, window.innerHeight / 480));
}

/** Create HUD container */
export function createHUD(): HTMLElement {
  const container = document.createElement('div');
  container.id = 'minecraft-hud';
  container.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 100;
    font-family: 'Minecraft', 'Minecraftia', monospace;
    image-rendering: pixelated;
    --hud-scale: ${getHudScale()};
  `;
  window.addEventListener('resize', () => {
    container.style.setProperty('--hud-scale', String(getHudScale()));
  }, { passive: true });
  
  // Crosshair
  const crosshair = document.createElement('div');
  crosshair.id = 'crosshair';
  crosshair.style.cssText = `
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 15px;
    height: 15px;
    background-image: ${UI_SPRITES.crosshair};
    background-size: 15px 15px;
    image-rendering: pixelated;
    pointer-events: none;
  `;
  container.appendChild(crosshair);

  // First-person held item and sleeve, kept in the HUD so the selected stack
  // follows the same inventory state as the hotbar.
  const heldItem = document.createElement('div');
  heldItem.id = 'held-item';
  heldItem.style.cssText = `
    position: absolute;
    right: clamp(20px, 7vw, 110px);
    bottom: clamp(58px, 10.5vh, 100px);
    width: 124px;
    height: 142px;
    transform: scale(0.72);
    transform-origin: bottom right;
    display: none;
    image-rendering: pixelated;
    filter: drop-shadow(3px 4px 0 rgba(0,0,0,.45));
  `;
  const sleeve = document.createElement('div');
  sleeve.style.cssText = `
    position: absolute;
    right: 16px;
    bottom: -24px;
    width: 53px;
    height: 82px;
    background: linear-gradient(90deg, #365a85 0 18%, #4d75a5 18% 78%, #314d73 78%);
    border: 3px solid #222;
    box-sizing: border-box;
    transform: rotate(-18deg);
    transform-origin: bottom center;
  `;
  const hand = document.createElement('div');
  hand.style.cssText = `
    position: absolute;
    right: 31px;
    bottom: 40px;
    width: 42px;
    height: 42px;
    background: linear-gradient(135deg, #d8ad83 0 45%, #bd8d65 46% 100%);
    border: 3px solid #30251e;
    box-sizing: border-box;
    transform: rotate(-18deg);
  `;
  const heldIcon = document.createElement('div');
  heldIcon.id = 'held-item-icon';
  heldIcon.style.cssText = `
    position: absolute;
    right: 46px;
    bottom: 61px;
    width: 60px;
    height: 60px;
    background-position: center;
    background-size: contain;
    background-repeat: no-repeat;
    image-rendering: pixelated;
    transform: rotate(-16deg);
  `;
  heldItem.append(sleeve, hand, heldIcon);
  container.appendChild(heldItem);
  
  // Hotbar
  const hotbar = document.createElement('div');
  hotbar.id = 'hotbar';
  hotbar.style.cssText = `
    position: absolute;
    bottom: 20px;
    left: 50%;
    width: 182px;
    height: 22px;
    transform: translateX(-50%) scale(var(--hud-scale));
    transform-origin: bottom center;
    background: ${UI_SPRITES.hotbar} no-repeat left top / 182px 22px;
  `;

  const selection = document.createElement('div');
  selection.className = 'hotbar-selection';
  selection.style.cssText = `
    position: absolute;
    left: -1px;
    top: -1px;
    width: 24px;
    height: 23px;
    background: ${UI_SPRITES.hotbarSelection} no-repeat center / 24px 23px;
    pointer-events: none;
  `;
  hotbar.appendChild(selection);
  
  for (let i = 0; i < 9; i++) {
    const slot = document.createElement('div');
    slot.className = 'hotbar-slot';
    slot.dataset.slot = i.toString();
    slot.style.cssText = `position:absolute;top:1px;left:${1 + i * 20}px;width:20px;height:20px;`;
    
    // Item icon
    const icon = document.createElement('div');
    icon.className = 'slot-icon';
    icon.style.cssText = `
      position: absolute;
      left: 2px;
      top: 2px;
      width: 16px;
      height: 16px;
      background-size: 16px 16px;
      background-position: center;
      background-repeat: no-repeat;
      image-rendering: pixelated;
    `;
    slot.appendChild(icon);
    
    // Item count
    const count = document.createElement('span');
    count.className = 'slot-count';
    count.style.cssText = `
      position: absolute;
      bottom: -1px;
      right: 0;
      font-size: 8px;
      color: white;
      pointer-events: none;
      text-shadow: 1px 1px 0 #3f3f3f;
      line-height: 9px;
    `;
    slot.appendChild(count);

    // Durability bar (tools/weapons/armor): a thin fill along the slot bottom.
    // Width tracks the remaining fraction; color goes green -> yellow -> red.
    // Stays hidden for items that have no durability.
    const dur = document.createElement('div');
    dur.className = 'slot-durability';
    dur.style.cssText = 'position:absolute;bottom:0;left:2px;height:2px;width:0;background:#3fbc3f;pointer-events:none;display:none;';
    slot.appendChild(dur);

    hotbar.appendChild(slot);
  }
  
  container.appendChild(hotbar);
  
  // Health bar
  const placeholderHealthBar = document.createElement('div');
  placeholderHealthBar.id = 'health-bar';
  placeholderHealthBar.style.cssText = `
    position: absolute;
    bottom: 80px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 2px;
  `;
  
  for (let i = 0; i < 10; i++) {
    const heart = document.createElement('div');
    heart.className = 'heart';
    heart.dataset.index = i.toString();
    heart.style.cssText = `
      width: 18px;
      height: 18px;
      background-image: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><path d="M9 16.2c-1.2 0-2.4-.5-3.2-1.3C3.5 13.5 0 9.5 0 6c0-2.5 2-4.5 4.5-4.5S13.5 3.5 13.5 6c0 3.5-3.5 7.5-5.8 8.9-.8.8-2 1.3-3.2 1.3zm0-2.5c1.8 0 3.3-1.3 4.3-2.2C15.5 9.5 18 6.8 18 6c0-2.8-2.2-5-5-5S8 3.2 8 6c0 2.8 2.2 5 5 5 .8-.9 2.3-2.2 4.3-2.2z" fill="%23ff0000"/><path d="M9 16.2c-1.2 0-2.4-.5-3.2-1.3C3.5 13.5 0 9.5 0 6c0-2.5 2-4.5 4.5-4.5S13.5 3.5 13.5 6c0 3.5-3.5 7.5-5.8 8.9-.8.8-2 1.3-3.2 1.3zm0-2.5c1.8 0 3.3-1.3 4.3-2.2C15.5 9.5 18 6.8 18 6c0-2.8-2.2-5-5-5S8 3.2 8 6c0 2.8 2.2 5 5 5 .8-.9 2.3-2.2 4.3-2.2z" fill="%23ff0000" opacity="0.5"/></svg>');
    background-size: 18px 18px;
    background-repeat: no-repeat;
    image-rendering: pixelated;
    `;
    placeholderHealthBar.appendChild(heart);
  }
  
  container.appendChild(placeholderHealthBar);
  
  // Hunger bar
  const placeholderHungerBar = document.createElement('div');
  placeholderHungerBar.id = 'hunger-bar';
  placeholderHungerBar.style.cssText = `
    position: absolute;
    bottom: 100px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 2px;
  `;
  
  for (let i = 0; i < 10; i++) {
    const drumstick = document.createElement('div');
    drumstick.className = 'drumstick';
    drumstick.dataset.index = i.toString();
    drumstick.style.cssText = `
      width: 18px;
      height: 18px;
      background-image: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><path d="M14 4c0-1.5-1.2-2.7-2.7-2.7S8.6 2.5 8.6 4c0 1.2.8 2.2 1.9 2.5V12c0 1.5-1.2 2.7-2.7 2.7S4.6 13.5 4.6 12V6.5c1.1-.3 1.9-1.3 1.9-2.5C6.6 2.5 5.4 3.7 5.4 5.2c0 1.3 1.1 2.3 2.4 2.3s2.4-1 2.4-2.3c0-1.5-1.2-2.7-2.7-2.7zm0 2c0 1.1-.9 2-2 2s-2-.9-2-2c0-1.1.9-2 2-2s2 .9 2 2z" fill="%23a85a2a"/><path d="M14 4c0-1.5-1.2-2.7-2.7-2.7S8.6 2.5 8.6 4c0 1.2.8 2.2 1.9 2.5V12c0 1.5-1.2 2.7-2.7 2.7S4.6 13.5 4.6 12V6.5c1.1-.3 1.9-1.3 1.9-2.5C6.6 2.5 5.4 3.7 5.4 5.2c0 1.3 1.1 2.3 2.4 2.3s2.4-1 2.4-2.3c0-1.5-1.2-2.7-2.7-2.7zm0 2c0 1.1-.9 2-2 2s-2-.9-2-2c0-1.1.9-2 2-2s2 .9 2 2z" fill="%23a85a2a" opacity="0.5"/></svg>');
    background-size: 18px 18px;
    background-repeat: no-repeat;
    image-rendering: pixelated;
    `;
    placeholderHungerBar.appendChild(drumstick);
  }
  
  container.appendChild(placeholderHungerBar);

  // Replace the larger placeholder health and food rows with compact 9x9
  // pixel sprites at the two ends of the 182px status row.
  placeholderHealthBar.remove();
  placeholderHungerBar.remove();
  const statusRow = document.createElement('div');
  statusRow.id = 'status-row';
  statusRow.style.cssText = `
    position: absolute;
    bottom: 49px;
    left: 50%;
    width: 182px;
    height: 10px;
    transform: translateX(-50%) scale(var(--hud-scale));
    transform-origin: bottom center;
  `;
  const healthBar = document.createElement('div');
  healthBar.id = 'health-bar';
  healthBar.style.cssText = 'position:absolute;left:0;top:0;width:90px;height:9px;display:flex;gap:0;';
  for (let i = 0; i < 10; i++) {
    const heart = document.createElement('div');
    heart.className = 'heart';
    heart.dataset.index = i.toString();
    heart.style.cssText = `width:9px;height:9px;background:${UI_SPRITES.heartEmpty} no-repeat left top / 9px 9px;image-rendering:pixelated;`;
    healthBar.appendChild(heart);
  }
  const hungerBar = document.createElement('div');
  hungerBar.id = 'hunger-bar';
  hungerBar.style.cssText = 'position:absolute;right:0;top:0;width:90px;height:9px;display:flex;flex-direction:row-reverse;gap:0;';
  for (let i = 0; i < 10; i++) {
    const drumstick = document.createElement('div');
    drumstick.className = 'drumstick';
    drumstick.dataset.index = i.toString();
    drumstick.dataset.state = 'empty';
    drumstick.style.cssText = `width:9px;height:9px;background:${UI_SPRITES.foodEmpty} no-repeat left top / 9px 9px;image-rendering:pixelated;`;
    hungerBar.appendChild(drumstick);
  }
  statusRow.append(healthBar, hungerBar);
  container.appendChild(statusRow);
  
  // Oxygen (breath) bar (slice 1.6): sits above the hunger bar and is only
  // visible while breath is draining (underwater). Right-aligned to match.
  const oxygenBar = document.createElement('div');
  oxygenBar.id = 'oxygen-bar';
  oxygenBar.style.cssText = `
    position: absolute;
    bottom: 60px;
    left: 50%;
    width: 182px;
    height: 9px;
    transform: translateX(-50%) scale(var(--hud-scale));
    transform-origin: bottom center;
    display: flex;
    flex-direction: row-reverse;
    gap: 0;
    visibility: hidden;
  `;
  for (let i = 0; i < 10; i++) {
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.dataset.index = i.toString();
    bubble.dataset.state = 'empty';
    bubble.style.cssText = `width:9px;height:9px;background:${UI_SPRITES.bubbleEmpty} no-repeat left top / 9px 9px;image-rendering:pixelated;`;
    oxygenBar.appendChild(bubble);
  }
  container.appendChild(oxygenBar);
  
  // Experience bar
  const expBar = document.createElement('div');
  expBar.id = 'exp-bar';
  expBar.style.cssText = `
    position: absolute;
    bottom: 43px;
    left: 50%;
    transform: translateX(-50%);
    width: 182px;
    height: 5px;
    background: ${UI_SPRITES.experienceBackground} no-repeat left top / 182px 5px;
    overflow: hidden;
    image-rendering: pixelated;
  `;
  
  const expFill = document.createElement('div');
  expFill.id = 'exp-fill';
  expFill.style.cssText = `
    width: 0%;
    height: 100%;
    background: ${UI_SPRITES.experienceProgress} no-repeat left top / 182px 5px;
    transition: width 0.1s linear;
  `;
  expBar.appendChild(expFill);
  
  const expLevel = document.createElement('div');
  expLevel.id = 'exp-level';
  expLevel.style.cssText = `
    position: absolute;
    top: -20px;
    left: 50%;
    transform: translateX(-50%);
    color: #fff;
    font-size: 14px;
    text-shadow: 1px 1px 0 black;
    pointer-events: none;
  `;
  expLevel.textContent = '0';
  expBar.appendChild(expLevel);
  
  container.appendChild(expBar);
  
  // Armor bar (hidden by default)
  const armorBar = document.createElement('div');
  armorBar.id = 'armor-bar';
  armorBar.style.cssText = `
    position: absolute;
    bottom: 80px;
    right: 20px;
    display: none;
    gap: 2px;
    flex-direction: row-reverse;
  `;
  
  for (let i = 0; i < 10; i++) {
    const armor = document.createElement('div');
    armor.className = 'armor';
    armor.dataset.index = i.toString();
    armor.style.cssText = `
      width: 18px;
      height: 18px;
      background-image: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><path d="M9 1c-1.5 0-2.8 1.1-3.2 2.6C5.5 5.5 4 7.8 4 10.5c0 2.8 2.2 5 5 5s5-2.2 5-5c0-2.7-1.5-5-3.8-6.9C11.8 2.1 10.5 1 9 1zm0 2c1.1 0 2.1.7 2.5 1.7C13 5.5 14 7 14 9c0 1.8-1.2 3.4-2.9 4.1C9.8 12.2 9 11.5 9 10.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5c0 .8-.7 1.5-1.5 1.5H7.5c-.8 0-1.5-.7-1.5-1.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5c0 1-.8 1.7-1.9 2.2C6.2 12.4 5 10.8 5 9c0-2 1-3.5 2.5-4.3C8 2.7 9 2 9 2z" fill="%23b0b0b0"/><path d="M9 1c-1.5 0-2.8 1.1-3.2 2.6C5.5 5.5 4 7.8 4 10.5c0 2.8 2.2 5 5 5s5-2.2 5-5c0-2.7-1.5-5-3.8-6.9C11.8 2.1 10.5 1 9 1zm0 2c1.1 0 2.1.7 2.5 1.7C13 5.5 14 7 14 9c0 1.8-1.2 3.4-2.9 4.1C9.8 12.2 9 11.5 9 10.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5c0 .8-.7 1.5-1.5 1.5H7.5c-.8 0-1.5-.7-1.5-1.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5c0 1-.8 1.7-1.9 2.2C6.2 12.4 5 10.8 5 9c0-2 1-3.5 2.5-4.3C8 2.7 9 2 9 2z" fill="%23b0b0b0" opacity="0.5"/></svg>');
    background-size: 18px 18px;
    background-repeat: no-repeat;
    image-rendering: pixelated;
    `;
    armorBar.appendChild(armor);
  }
  
  container.appendChild(armorBar);
  
  // Debug overlay (F3)
  const debugOverlay = document.createElement('div');
  debugOverlay.id = 'debug-overlay';
  debugOverlay.style.cssText = `
    position: absolute;
    top: 10px;
    left: 10px;
    color: #fff;
    font-size: 14px;
    font-family: monospace;
    text-shadow: 1px 1px 0 black;
    pointer-events: none;
    display: none;
    line-height: 1.5;
    background: rgba(0,0,0,0.5);
    padding: 10px;
    border-radius: 4px;
  `;
  container.appendChild(debugOverlay);
  
  // Chat
  const chatContainer = document.createElement('div');
  chatContainer.id = 'chat-container';
  chatContainer.style.cssText = `
    position: absolute;
    bottom: 130px;
    left: 20px;
    width: 400px;
    max-height: 200px;
    overflow-y: auto;
    pointer-events: none;
  `;
  container.appendChild(chatContainer);
  
  // Chat input
  const chatInput = document.createElement('input');
  chatInput.id = 'chat-input';
  chatInput.type = 'text';
  chatInput.placeholder = 'Press T to chat...';
  chatInput.style.cssText = `
    position: absolute;
    bottom: 130px;
    left: 20px;
    width: 400px;
    padding: 8px 12px;
    background: rgba(0, 0, 0, 0.7);
    border: 1px solid #555;
    border-radius: 4px;
    color: white;
    font-size: 14px;
    font-family: inherit;
    display: none;
    outline: none;
  `;
  container.appendChild(chatInput);
  
  return container;
}

/** Update HUD based on player state */
export function updateHUD(state: PlayerState, container: HTMLElement): void {
  const heldItem = container.querySelector('#held-item') as HTMLElement | null;
  const heldIcon = container.querySelector('#held-item-icon') as HTMLElement | null;
  const selectedItem = state.inventory.slots[state.selectedSlot];
  if (heldItem && heldIcon) {
    heldItem.style.display = selectedItem ? 'block' : 'none';
    heldIcon.style.backgroundImage = selectedItem ? getItemIcon(selectedItem.type) : '';
  }

  // Update hotbar
  const hotbar = container.querySelector('#hotbar') as HTMLElement;
  if (hotbar) {
    const slots = hotbar.querySelectorAll('.hotbar-slot');
    const selection = hotbar.querySelector('.hotbar-selection') as HTMLElement | null;
    if (selection) selection.style.left = `${state.selectedSlot * 20 - 1}px`;
    slots.forEach((slot, index) => {
      const slotEl = slot as HTMLElement;
      const item = state.inventory.slots[index];
      const icon = slotEl.querySelector('.slot-icon') as HTMLElement;
      const count = slotEl.querySelector('.slot-count') as HTMLElement;
      
      const dur = slotEl.querySelector('.slot-durability') as HTMLElement | null;
      if (item) {
        icon.style.backgroundImage = getItemIcon(item.type);
        count.textContent = item.count > 1 ? item.count.toString() : '';
        if (dur) {
          const frac = getDurabilityFraction(item);
          if (frac !== null) {
            dur.style.display = 'block';
            dur.style.width = (frac * 16) + 'px';
            dur.style.background = frac > 0.5 ? '#3fbc3f' : frac > 0.2 ? '#d6b03f' : '#d63f3f';
          } else {
            dur.style.display = 'none';
          }
        }
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
        if (dur) dur.style.display = 'none';
      }
    });
  }
  
  // Update health
  const healthBar = container.querySelector('#health-bar') as HTMLElement;
  if (healthBar) {
    const hearts = healthBar.querySelectorAll('.heart');
    const health = Math.max(0, state.health);
    const maxHealth = state.maxHealth;
    const heartsFull = Math.floor(health / 2);
    const halfHeart = health % 2 === 1;
    const maxHearts = maxHealth / 2;
    
    hearts.forEach((heart, index) => {
      const heartEl = heart as HTMLElement;
      if (index >= maxHearts) {
        heartEl.style.display = 'none';
        return;
      }
      heartEl.style.display = 'block';
      if (index < heartsFull) {
        heartEl.style.backgroundImage = `${UI_SPRITES.heartFull}`;
      } else if (index === heartsFull && halfHeart) {
        heartEl.style.backgroundImage = `${UI_SPRITES.heartHalf}`;
      } else {
        heartEl.style.backgroundImage = `${UI_SPRITES.heartEmpty}`;
      }
    });
  }
  
  // Update hunger
  const hungerBar = container.querySelector('#hunger-bar') as HTMLElement;
  if (hungerBar) {
    const drumsticks = hungerBar.querySelectorAll('.drumstick');
    const hunger = Math.max(0, state.hunger);
    const full = Math.floor(hunger / 2);
    const half = hunger % 2 === 1;
    
    drumsticks.forEach((drumstick, index) => {
      const drumstickEl = drumstick as HTMLElement;
      if (index < full) {
        drumstickEl.style.backgroundImage = `${UI_SPRITES.foodFull}`;
        drumstickEl.dataset.state = 'full';
      } else if (index === full && half) {
        drumstickEl.style.backgroundImage = `${UI_SPRITES.foodHalf}`;
        drumstickEl.dataset.state = 'half';
      } else {
        drumstickEl.style.backgroundImage = `${UI_SPRITES.foodEmpty}`;
        drumstickEl.dataset.state = 'empty';
      }
    });
  }
  
  // Oxygen (breath) bubbles (slice 1.6): visible only while breath is draining.
  const oxygenBar = container.querySelector('#oxygen-bar') as HTMLElement;
  if (oxygenBar) {
    const oxygen = Math.max(0, Math.min(MAX_OXYGEN, state.oxygen ?? MAX_OXYGEN));
    const bubbles = oxygenBar.querySelectorAll('.bubble');
    const full = Math.round(oxygen);
    oxygenBar.style.visibility = oxygen < MAX_OXYGEN ? 'visible' : 'hidden';
    bubbles.forEach((bubble, index) => {
      const bubbleEl = bubble as HTMLElement;
      if (index < full) {
        bubbleEl.style.backgroundImage = `${UI_SPRITES.bubbleFull}`;
        bubbleEl.dataset.state = 'full';
      } else {
        bubbleEl.style.backgroundImage = `${UI_SPRITES.bubbleEmpty}`;
        bubbleEl.dataset.state = 'empty';
      }
    });
  }
  
  // Update experience
  const expFill = container.querySelector('#exp-fill') as HTMLElement;
  const expLevel = container.querySelector('#exp-level') as HTMLElement;
  if (expFill && expLevel) {
    // Simplified: experience as percentage to next level
    const expPercent = (state.experience % 100) / 100 * 100; // Placeholder
    expFill.style.width = `${expPercent}%`;
    expLevel.textContent = state.level.toString();
    const expBar = container.querySelector('#exp-bar') as HTMLElement | null;
    if (expBar) expBar.style.display = state.experience > 0 || state.level > 0 ? 'block' : 'none';
  }
  
  // Update armor bar: 10 icons, 2 armor points each; hidden when unequipped.
  const armorBar = container.querySelector('#armor-bar') as HTMLElement;
  if (armorBar) {
    const armorPoints = equippedArmorPoints(state.armor);
    if (armorPoints <= 0) {
      armorBar.style.display = 'none';
    } else {
      armorBar.style.display = 'flex';
      const armorIcons = armorBar.querySelectorAll('.armor');
      const fullIcons = Math.floor(armorPoints / 2);
      const halfIcon = armorPoints % 2 === 1;
      armorIcons.forEach((armorIcon, index) => {
        const el = armorIcon as HTMLElement;
        if (index < fullIcons) el.style.backgroundImage = UI_SPRITES.armorFull;
        else if (index === fullIcons && halfIcon) el.style.backgroundImage = UI_SPRITES.armorHalf;
        else el.style.backgroundImage = UI_SPRITES.armorEmpty;
      });
    }
  }
}

/** Update debug overlay */
export function updateDebugOverlay(
  state: PlayerState, 
  worldStats: { 
    chunksLoaded: number; 
    drawCalls: number; 
    triangles: number; 
    fps: number;
    msPerFrame: number;
  },
  container: HTMLElement
): void {
  const debug = container.querySelector('#debug-overlay') as HTMLElement;
  if (!debug) return;
  
  const chunkX = Math.floor(state.position.x / 16);
  const chunkZ = Math.floor(state.position.z / 16);
  const localX = ((state.position.x % 16) + 16) % 16;
  const localZ = ((state.position.z % 16) + 16) % 16;
  
  debug.innerHTML = `
    <div><strong>Stonewild Debug</strong></div>
    <div>XYZ: ${state.position.x.toFixed(2)} / ${state.position.y.toFixed(2)} / ${state.position.z.toFixed(2)}</div>
    <div>Chunk: ${chunkX} ${chunkZ} | Block: ${localX.toFixed(2)} ${state.position.y.toFixed(0)} ${localZ.toFixed(2)}</div>
    <div>Facing: ${getFacingDirection(state.rotation.y)}</div>
    <div>Biome: ${getBiomeName(state.position.x, state.position.z)}</div>
    <div>Light: ${state.position.y > 60 ? '15' : '0'} (sky) | 0 (block)</div>
    <div>Local Difficulty: 1.50</div>
    <div>---</div>
    <div>FPS: ${worldStats.fps} | ms: ${worldStats.msPerFrame.toFixed(2)}</div>
    <div>Chunks: ${worldStats.chunksLoaded} | Draw Calls: ${worldStats.drawCalls} | Tris: ${worldStats.triangles}</div>
    <div>Entities: 1 (player)</div>
    <div>Gamemode: ${GameMode[state.gamemode]}</div>
    <div>Health: ${state.health}/${state.maxHealth} | Hunger: ${state.hunger}/${state.maxHunger}</div>
  `;
}

/** Get facing direction name */
function getFacingDirection(yaw: number): string {
  const directions = ['South', 'South-West', 'West', 'North-West', 'North', 'North-East', 'East', 'South-East'];
  const index = Math.round((yaw + Math.PI) / (Math.PI / 4)) % 8;
  return directions[index < 0 ? index + 8 : index];
}

/** Get biome name (placeholder) */
function getBiomeName(x: number, z: number): string {
  return 'Plains'; // Would query world
}

/** Show/hide debug overlay */
export function toggleDebugOverlay(container: HTMLElement, show: boolean): void {
  const debug = container.querySelector('#debug-overlay') as HTMLElement;
  if (debug) {
    debug.style.display = show ? 'block' : 'none';
  }
}

/** Show/hide chat input */
export function toggleChatInput(container: HTMLElement, show: boolean): void {
  const input = container.querySelector('#chat-input') as HTMLInputElement;
  if (input) {
    input.style.display = show ? 'block' : 'none';
    if (show) input.focus();
  }
}

/** Add chat message */
export function addChatMessage(container: HTMLElement, message: string, type: 'system' | 'player' | 'whisper' = 'system'): void {
  const chatContainer = container.querySelector('#chat-container');
  if (!chatContainer) return;
  
  const msg = document.createElement('div');
  msg.style.cssText = `
    color: ${type === 'system' ? '#aaa' : type === 'whisper' ? '#ffaaaa' : '#fff'};
    font-size: 14px;
    text-shadow: 1px 1px 0 black;
    margin-bottom: 4px;
    padding: 2px 8px;
    background: rgba(0,0,0,0.3);
    border-radius: 3px;
    animation: fadeIn 0.2s ease-out;
  `;
  msg.textContent = message;
  chatContainer.appendChild(msg);
  
  // Limit messages
  while (chatContainer.children.length > 50) {
    chatContainer.removeChild(chatContainer.firstChild!);
  }
  
  // Auto-scroll
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

/** Show death screen */
export function showDeathScreen(container: HTMLElement, respawnCallback: () => void): void {
  const overlay = document.createElement('div');
  overlay.id = 'death-screen';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.9);
    color: white;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    pointer-events: auto;
    font-family: 'Minecraft', monospace;
  `;
  
  overlay.innerHTML = `
    <h1 style="font-size: 48px; margin: 0; text-shadow: 2px 2px 0 black;">You died!</h1>
    <p style="font-size: 24px; margin: 20px 0;">Game Over</p>
    <button id="respawn-btn" style="
      padding: 12px 32px;
      font-size: 20px;
      background: #333;
      border: 2px solid #555;
      color: white;
      cursor: pointer;
      font-family: inherit;
    ">Respawn</button>
    <button id="quit-btn" style="
      margin-top: 12px;
      padding: 12px 32px;
      font-size: 20px;
      background: #333;
      border: 2px solid #555;
      color: white;
      cursor: pointer;
      font-family: inherit;
    ">Title Screen</button>
  `;
  
  container.appendChild(overlay);
  
  overlay.querySelector('#respawn-btn')!.addEventListener('click', () => {
    overlay.remove();
    respawnCallback();
  });
  
  overlay.querySelector('#quit-btn')!.addEventListener('click', () => {
    // Would go to title screen
    location.reload();
  });
}

export interface PauseMenuSettings {
  fov: number;
  sensitivity: number;
  renderDistance: number;
  fullscreen: boolean;
}

export interface PauseMenuCallbacks {
  onResume: () => void;
  onQuit: () => void;
  settings: PauseMenuSettings;
  onSettingsChange: (patch: Partial<PauseMenuSettings>) => void;
}

/** Show pause menu with clickable buttons and a working settings panel. */
export function showPauseMenu(container: HTMLElement, callbacks: PauseMenuCallbacks): void {
  hidePauseMenu(container);
  const { settings } = callbacks;
  const overlay = document.createElement('div');
  overlay.id = 'pause-menu';
  // The HUD root has pointer-events: none so it never blocks gameplay; the
  // pause overlay must opt back in or its buttons cannot be clicked at all.
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.7);
    color: white;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    pointer-events: auto;
    font-family: 'Minecraft', monospace;
  `;
  
  overlay.innerHTML = `
    <style>
      #pause-menu .mc-menu-btn {
        padding: 12px 32px; font-size: 20px; background: #333; border: 2px solid #555;
        color: white; cursor: pointer; font-family: inherit; min-width: 220px;
      }
      #pause-menu .mc-menu-btn:hover, #pause-menu .mc-menu-btn:focus-visible {
        background: #4a4a4a; border-color: #9a9a9a; outline: none;
      }
      #pause-menu .mc-setting-row {
        display: flex; align-items: center; justify-content: space-between; gap: 24px;
        width: 100%; font-size: 16px; color: #ddd;
      }
      #pause-menu input[type="range"] {
        width: 210px; accent-color: #8ab84a; cursor: pointer; pointer-events: auto;
      }
    </style>
    <div id="pause-main" style="display: flex; flex-direction: column; align-items: center;">
      <h1 style="font-size: 48px; margin: 0 0 40px; text-shadow: 2px 2px 0 black;">Game Paused</h1>
      <div style="display: flex; flex-direction: column; gap: 16px; min-width: 220px;">
        <button id="resume-btn" class="mc-menu-btn" type="button">Back to Game</button>
        <button id="settings-btn" class="mc-menu-btn" type="button">Settings...</button>
        <button id="quit-btn" class="mc-menu-btn" type="button">Save and Quit to Title</button>
      </div>
      <p style="margin-top: 24px; color: #aaa; font-size: 13px;">Press Esc to resume</p>
    </div>
    <div id="pause-settings" style="display: none; flex-direction: column; align-items: center; gap: 14px; min-width: 420px; max-width: 90vw;">
      <h1 style="font-size: 40px; margin: 0 0 14px; text-shadow: 2px 2px 0 black;">Settings</h1>
      <div class="mc-setting-row">
        <label for="setting-fov">Field of View: <span id="setting-fov-value">${Math.round(settings.fov)}</span></label>
        <input id="setting-fov" type="range" min="50" max="110" step="1" value="${Math.round(settings.fov)}">
      </div>
      <div class="mc-setting-row">
        <label for="setting-sensitivity">Mouse Sensitivity: <span id="setting-sensitivity-value">${settings.sensitivity.toFixed(2)}</span></label>
        <input id="setting-sensitivity" type="range" min="0.25" max="3" step="0.05" value="${settings.sensitivity}">
      </div>
      <div class="mc-setting-row">
        <label for="setting-render-distance">Render Distance: <span id="setting-render-distance-value">${settings.renderDistance}</span> chunks</label>
        <input id="setting-render-distance" type="range" min="2" max="8" step="1" value="${settings.renderDistance}">
      </div>
      <button id="setting-fullscreen" class="mc-menu-btn" type="button" style="margin-top: 10px;">Toggle Fullscreen</button>
      <button id="settings-back-btn" class="mc-menu-btn" type="button">Done</button>
      <p style="margin-top: 6px; color: #aaa; font-size: 13px;">WASD move · Space jump · G mode · E inventory · Esc pause</p>
    </div>
  `;
  
  container.appendChild(overlay);
  
  const mainPanel = overlay.querySelector('#pause-main') as HTMLElement;
  const settingsPanel = overlay.querySelector('#pause-settings') as HTMLElement;
  const openSettings = () => {
    mainPanel.style.display = 'none';
    settingsPanel.style.display = 'flex';
  };
  const closeSettings = () => {
    settingsPanel.style.display = 'none';
    mainPanel.style.display = 'flex';
  };
  
  overlay.querySelector('#resume-btn')!.addEventListener('click', () => {
    callbacks.onResume();
  });
  
  overlay.querySelector('#settings-btn')!.addEventListener('click', openSettings);
  overlay.querySelector('#settings-back-btn')!.addEventListener('click', closeSettings);
  overlay.querySelector('#quit-btn')!.addEventListener('click', () => {
    callbacks.onQuit();
  });
  overlay.querySelector('#setting-fullscreen')!.addEventListener('click', () => {
    callbacks.onSettingsChange({ fullscreen: !document.fullscreenElement });
  });
  
  const bindRange = (id: string, valueId: string, format: (value: number) => string, apply: (value: number) => Partial<PauseMenuSettings>) => {
    const input = overlay.querySelector(`#${id}`) as HTMLInputElement;
    const valueLabel = overlay.querySelector(`#${valueId}`) as HTMLElement;
    input.addEventListener('input', () => {
      const value = Number(input.value);
      valueLabel.textContent = format(value);
      callbacks.onSettingsChange(apply(value));
    });
  };
  bindRange('setting-fov', 'setting-fov-value', value => String(Math.round(value)), value => ({ fov: value }));
  bindRange('setting-sensitivity', 'setting-sensitivity-value', value => value.toFixed(2), value => ({ sensitivity: value }));
  bindRange('setting-render-distance', 'setting-render-distance-value', value => String(Math.round(value)), value => ({ renderDistance: value }));
}

/** If the settings page is open in the pause menu, return to the main page. */
export function closeSettingsPanel(container: HTMLElement): boolean {
  const settingsPanel = container.querySelector('#pause-settings') as HTMLElement | null;
  const mainPanel = container.querySelector('#pause-main') as HTMLElement | null;
  if (!settingsPanel || settingsPanel.style.display === 'none') return false;
  settingsPanel.style.display = 'none';
  if (mainPanel) mainPanel.style.display = 'flex';
  return true;
}

/** Hide pause menu */
export function hidePauseMenu(container: HTMLElement): void {
  const menu = container.querySelector('#pause-menu');
  if (menu) menu.remove();
}
