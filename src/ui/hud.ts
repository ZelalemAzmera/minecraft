import { PlayerState, GameMode, ItemStack, BlockType, ItemType } from '../types';
import { getBlockDefinition, BLOCK_DEFINITIONS } from '../world/blocks';

/** HUD element positions */
const HUD_SCALE = 1; // Can be adjusted for UI scale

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
  `;
  
  // Crosshair
  const crosshair = document.createElement('div');
  crosshair.id = 'crosshair';
  crosshair.style.cssText = `
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 16px;
    height: 16px;
    background-image: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect x="7" y="0" width="2" height="7" fill="white"/><rect x="7" y="9" width="2" height="7" fill="white"/><rect x="0" y="7" width="7" height="2" fill="white"/><rect x="9" y="7" width="7" height="2" fill="white"/><rect x="7" y="7" width="2" height="2" fill="black"/></svg>');
    background-size: 16px 16px;
    pointer-events: none;
  `;
  container.appendChild(crosshair);
  
  // Hotbar
  const hotbar = document.createElement('div');
  hotbar.id = 'hotbar';
  hotbar.style.cssText = `
    position: absolute;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 4px;
    padding: 4px;
    background: rgba(0, 0, 0, 0.5);
    border-radius: 4px;
    border: 2px solid #333;
    box-shadow: 0 0 10px rgba(0,0,0,0.5);
  `;
  
  for (let i = 0; i < 9; i++) {
    const slot = document.createElement('div');
    slot.className = 'hotbar-slot';
    slot.dataset.slot = i.toString();
    slot.style.cssText = `
      width: 40px;
      height: 40px;
      background: rgba(0, 0, 0, 0.5);
      border: 2px solid #555;
      border-radius: 3px;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
    `;
    
    // Slot number
    const number = document.createElement('span');
    number.className = 'slot-number';
    number.textContent = (i + 1) % 10 === 0 ? '10' : ((i + 1) % 10).toString();
    number.style.cssText = `
      position: absolute;
      top: 1px;
      left: 2px;
      font-size: 10px;
      color: #aaa;
      pointer-events: none;
      text-shadow: 1px 1px 0 black;
    `;
    slot.appendChild(number);
    
    // Item icon
    const icon = document.createElement('div');
    icon.className = 'slot-icon';
    icon.style.cssText = `
      width: 32px;
      height: 32px;
      background-size: 32px 32px;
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
      bottom: 1px;
      right: 2px;
      font-size: 12px;
      color: white;
      pointer-events: none;
      text-shadow: 1px 1px 0 black;
    `;
    slot.appendChild(count);
    
    hotbar.appendChild(slot);
  }
  
  container.appendChild(hotbar);
  
  // Health bar
  const healthBar = document.createElement('div');
  healthBar.id = 'health-bar';
  healthBar.style.cssText = `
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
    healthBar.appendChild(heart);
  }
  
  container.appendChild(healthBar);
  
  // Hunger bar
  const hungerBar = document.createElement('div');
  hungerBar.id = 'hunger-bar';
  hungerBar.style.cssText = `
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
    hungerBar.appendChild(drumstick);
  }
  
  container.appendChild(hungerBar);
  
  // Experience bar
  const expBar = document.createElement('div');
  expBar.id = 'exp-bar';
  expBar.style.cssText = `
    position: absolute;
    bottom: 70px;
    left: 50%;
    transform: translateX(-50%);
    width: 182px;
    height: 5px;
    background: rgba(0, 0, 0, 0.5);
    border: 1px solid #333;
    border-radius: 3px;
    overflow: hidden;
  `;
  
  const expFill = document.createElement('div');
  expFill.id = 'exp-fill';
  expFill.style.cssText = `
    width: 0%;
    height: 100%;
    background: linear-gradient(90deg, #00ff00, #00cc00);
    border-radius: 2px;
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
    display: flex;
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
  // Update hotbar
  const hotbar = container.querySelector('#hotbar') as HTMLElement;
  if (hotbar) {
    const slots = hotbar.querySelectorAll('.hotbar-slot');
    slots.forEach((slot, index) => {
      const slotEl = slot as HTMLElement;
      const item = state.inventory.slots[index];
      const icon = slotEl.querySelector('.slot-icon') as HTMLElement;
      const count = slotEl.querySelector('.slot-count') as HTMLElement;
      
      // Selected slot highlight
      if (index === state.selectedSlot) {
        slotEl.style.borderColor = '#fff';
        slotEl.style.boxShadow = '0 0 10px rgba(255,255,255,0.5), inset 0 0 10px rgba(255,255,255,0.2)';
      } else {
        slotEl.style.borderColor = '#555';
        slotEl.style.boxShadow = 'none';
      }
      
      if (item) {
        icon.style.backgroundImage = getItemIcon(item.type);
        count.textContent = item.count > 1 ? item.count.toString() : '';
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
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
      if (index < heartsFull) {
        heartEl.style.opacity = '1';
        heartEl.style.filter = 'none';
      } else if (index === heartsFull && halfHeart) {
        heartEl.style.opacity = '1';
        heartEl.style.filter = 'brightness(0.5)';
      } else {
        heartEl.style.opacity = '0.3';
        heartEl.style.filter = 'grayscale(1)';
      }
      
      // Hide extra hearts if max health < 20
      if (index >= maxHearts) {
        heartEl.style.display = 'none';
      } else {
        heartEl.style.display = 'block';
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
        drumstickEl.style.opacity = '1';
        drumstickEl.style.filter = 'none';
      } else if (index === full && half) {
        drumstickEl.style.opacity = '1';
        drumstickEl.style.filter = 'brightness(0.5)';
      } else {
        drumstickEl.style.opacity = '0.3';
        drumstickEl.style.filter = 'grayscale(1)';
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
  }
  
  // Update armor (placeholder)
  const armorBar = container.querySelector('#armor-bar') as HTMLElement;
  if (armorBar) {
    // Would show armor durability
    armorBar.style.display = 'none'; // Hide for now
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
    <div><strong>Minecraft Replica Debug</strong></div>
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

/** Get item icon as CSS background-image */
function getItemIcon(type: BlockType | ItemType): string {
  // In a real implementation, this would use a texture atlas
  // For now, return a colored square based on block type
  const colors: Record<number, string> = {
    [BlockType.AIR]: 'transparent',
    [BlockType.GRASS]: '#5d9b3b',
    [BlockType.DIRT]: '#8b6b42',
    [BlockType.STONE]: '#7a7a7a',
    [BlockType.COBBLESTONE]: '#6b6b6b',
    [BlockType.WOOD_PLANKS]: '#c19a6b',
    [BlockType.WOOD_LOG]: '#8b5a2b',
    [BlockType.LEAVES]: '#2d6b1e',
    [BlockType.SAND]: '#e8d8a8',
    [BlockType.WATER]: '#3a7bd5',
    [BlockType.BEDROCK]: '#1a1a1a',
    [BlockType.COAL_ORE]: '#3a3a3a',
    [BlockType.IRON_ORE]: '#8b6b4a',
    [BlockType.GOLD_ORE]: '#d4a82a',
    [BlockType.DIAMOND_ORE]: '#3ac8d4',
    [BlockType.CRAFTING_TABLE]: '#8b6b42',
    [BlockType.FURNACE]: '#6b5b4a',
    [BlockType.CHEST]: '#8b5a2b',
    [BlockType.TORCH]: '#ffaa00',
    [BlockType.REDSTONE_ORE]: '#8b2a2a',
    [BlockType.REDSTONE_BLOCK]: '#ff0000',
    [BlockType.GLASS]: '#a8d0e8',
    [BlockType.GLOWSTONE]: '#ffff8a',
    [BlockType.TNT]: '#d42a2a',
    [BlockType.OBSIDIAN]: '#1a0a2a',
    [BlockType.END_STONE]: '#e8d8c8',
    [BlockType.NETHERRACK]: '#8b3a2a',
    [BlockType.SOUL_SAND]: '#a87a6a',
    [BlockType.QUARTZ_BLOCK]: '#f0e0d0',
    [ItemType.STICK]: '#8b5a2b',
    [ItemType.COAL]: '#3a3a3a',
    [ItemType.IRON_INGOT]: '#c8c8d8',
    [ItemType.GOLD_INGOT]: '#e8c84a',
    [ItemType.DIAMOND]: '#3ac8d4',
    [ItemType.REDSTONE]: '#d52f2f',
    [ItemType.WOODEN_PICKAXE]: '#a77b48',
    [ItemType.STONE_PICKAXE]: '#888888',
    [ItemType.IRON_PICKAXE]: '#c8c8d8',
    [ItemType.DIAMOND_PICKAXE]: '#3ac8d4',
    [ItemType.WOODEN_AXE]: '#a77b48',
    [ItemType.STONE_AXE]: '#888888',
    [ItemType.IRON_AXE]: '#c8c8d8',
    [ItemType.DIAMOND_AXE]: '#3ac8d4',
    [ItemType.WOODEN_SWORD]: '#a77b48',
    [ItemType.STONE_SWORD]: '#888888',
    [ItemType.IRON_SWORD]: '#c8c8d8',
    [ItemType.DIAMOND_SWORD]: '#3ac8d4',
    [ItemType.COOKED_BEEF]: '#8b3a2a',
    [ItemType.BREAD]: '#d4b88a',
    [ItemType.BUCKET]: '#888888',
    [ItemType.WATER_BUCKET]: '#3a7bd5',
    [ItemType.LAVA_BUCKET]: '#ff6a00',
  };
  
  const color = colors[type] || '#8a8a8a';
  return `linear-gradient(45deg, ${color} 0%, ${adjustColor(color, -20)} 100%)`;
}

/** Adjust color brightness */
function adjustColor(color: string, amount: number): string {
  const hex = color.replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(hex.substr(0, 2), 16) + amount));
  const g = Math.max(0, Math.min(255, parseInt(hex.substr(2, 2), 16) + amount));
  const b = Math.max(0, Math.min(255, parseInt(hex.substr(4, 2), 16) + amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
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

/** Show pause menu */
export function showPauseMenu(container: HTMLElement, resumeCallback: () => void, quitCallback: () => void): void {
  const overlay = document.createElement('div');
  overlay.id = 'pause-menu';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.7);
    color: white;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    font-family: 'Minecraft', monospace;
  `;
  
  overlay.innerHTML = `
    <h1 style="font-size: 48px; margin: 0 0 40px; text-shadow: 2px 2px 0 black;">Game Paused</h1>
    <div style="display: flex; flex-direction: column; gap: 16px; min-width: 200px;">
      <button id="resume-btn" style="padding: 12px 32px; font-size: 20px; background: #333; border: 2px solid #555; color: white; cursor: pointer; font-family: inherit;">Back to Game</button>
      <button id="settings-btn" style="padding: 12px 32px; font-size: 20px; background: #333; border: 2px solid #555; color: white; cursor: pointer; font-family: inherit;">Settings...</button>
      <button id="quit-btn" style="padding: 12px 32px; font-size: 20px; background: #333; border: 2px solid #555; color: white; cursor: pointer; font-family: inherit;">Save and Quit to Title</button>
    </div>
  `;
  
  container.appendChild(overlay);
  
  overlay.querySelector('#resume-btn')!.addEventListener('click', () => {
    overlay.remove();
    resumeCallback();
  });
  
  overlay.querySelector('#quit-btn')!.addEventListener('click', () => {
    overlay.remove();
    quitCallback();
  });
}

/** Hide pause menu */
export function hidePauseMenu(container: HTMLElement): void {
  const menu = container.querySelector('#pause-menu');
  if (menu) menu.remove();
}