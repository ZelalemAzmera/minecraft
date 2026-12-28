import * as THREE from 'three';
import { Vec3, PlayerState, GameMode, BlockType, ItemType, FaceDirection, ItemStack, Entity, EntityType } from '../types';
import { WorldManager } from '../world/world';
import { isSolidBlock, getBlockDefinition } from '../world/blocks';
import { findAttackTarget, getAttackDamage, rayAABB } from '../entities/combat';
import { damageMob } from '../mobs';
import { getFoodValue, canEat, applyFood } from '../food';
import { SavedPlayerState } from '../world/persistence';
import { TradingUI } from '../ui/tradingUI';
import { buildNetherPortal } from '../world/nether';
import { buildEndPortal } from '../world/end';
import { getSnowLayerHeight } from '../world/surfaces';
import { FallTracker } from './fall';
import { initAudio, playSfx } from '../audio';

/** Input state */
export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
  sneak: boolean;
  fly: boolean;
  mouseX: number;
  mouseY: number;
  leftClick: boolean;
  rightClick: boolean;
  middleClick: boolean;
  scrollUp: boolean;
  scrollDown: boolean;
  hotbarSlots: boolean[]; // 1-9 keys
  inventory: boolean;
  drop: boolean;
}

/** Default input state */
export const DEFAULT_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  sprint: false,
  sneak: false,
  fly: false,
  mouseX: 0,
  mouseY: 0,
  leftClick: false,
  rightClick: false,
  middleClick: false,
  scrollUp: false,
  scrollDown: false,
  hotbarSlots: new Array(9).fill(false),
  inventory: false,
  drop: false,
};

// Physics constants
const WALK_SPEED = 4.317; // blocks per second
const SPRINT_SPEED = 5.612;
const SNEAK_SPEED = 1.3;
const FLY_SPEED = 10.0;
const JUMP_VELOCITY = 8.5;
const GRAVITY = 24;
const TERMINAL_VELOCITY = -50;
const DRAG_AIR = 0.98;
const DRAG_GROUND = 0.6;
const DRAG_WATER = 0.8;
const DRAG_LAVA = 0.5;

/** Player controller */
export class PlayerController {
  private world: WorldManager;
  private camera: THREE.Camera;
  private renderer: THREE.WebGLRenderer;
  private input: InputState;
  private state: PlayerState;
  
  // Camera
  private pitch: number = 0;
  private yaw: number = 0;
  private sensitivity: number = 1.0;
  private lookDragDistance: number = 0;
  private cameraHeight: number = 1.62; // Eye height
  private cameraWidth: number = 0.6;
  // Physics advances at 20 Hz while the browser can render much faster. Keep
  // the last two simulation camera positions so rendering can blend between them.
  private previousCameraPosition = new THREE.Vector3();
  private currentCameraPosition = new THREE.Vector3();
  
  // Interaction
  private reachDistance: number = 5; // Survival reach
  private creativeReach: number = 6; // Creative reach
  private breakProgress: number = 0;
  private breakingBlock: { x: number; y: number; z: number } | null = null;
  private lastBreakTime: number = 0;
  private attackCooldown: number = 0;
  private hungerExhaustion: number = 0;
  private regenTimer: number = 0;
  private starvationTimer: number = 0;
  private voidTimer: number = 0;
  private hurtCooldown: number = 0;
  private fallTracker = new FallTracker();
  private stepSoundTimer: number = 0;
  
  // Bobbing
  private bobTimer: number = 0;
  private bobAmount: number = 0;
  private prevBobAmount: number = 0;
  
  // Callbacks
  private onBlockBreak?: (x: number, y: number, z: number, drops: ItemStack[]) => void;
  private onBlockPlace?: (x: number, y: number, z: number, type: BlockType) => void;
  private onBlockInteract?: (x: number, y: number, z: number, type: BlockType) => void;
  private onVillagerInteract?: (entity: Entity) => void;
  private onInventoryChange?: () => void;
  private onHealthChange?: (health: number) => void;
  private onHungerChange?: (hunger: number) => void;
  private onExperienceChange?: (exp: number, level: number) => void;
  private onMobKilled?: (type: number, drops: ItemStack[], experience: number) => void;
  private onAttack?: (damage: number, killed: boolean, type: number) => void;
  
  constructor(
    world: WorldManager,
    camera: THREE.Camera,
    renderer: THREE.WebGLRenderer,
    initialState?: Partial<PlayerState>,
    loadoutMode: string = 'none'
  ) {
    this.world = world;
    this.camera = camera;
    this.renderer = renderer;
    this.input = { ...DEFAULT_INPUT };
    
    this.state = {
      position: { x: 0, y: 80, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      health: 20,
      maxHealth: 20,
      hunger: 20,
      maxHunger: 20,
      saturation: 5,
      experience: 0,
      level: 0,
      gamemode: GameMode.SURVIVAL,
      selectedSlot: 0,
      inventory: {
        slots: new Array(36).fill(null),
        size: 36,
      },
      isGrounded: false,
      isSprinting: false,
      isSneaking: false,
      isFlying: false,
      flySpeed: FLY_SPEED,
      walkSpeed: WALK_SPEED,
      ...initialState,
    };
    
    // Normal survival starts empty. Explicit loadouts are selected only by an
    // initial URL scenario, never by runtime console/state mutation.
    if (loadoutMode === 'nether') {
      // Nether portal kit: craft flint and steel, build a frame, travel.
      this.state.inventory.slots[0] = { type: BlockType.OBSIDIAN, count: 12 };
      this.state.inventory.slots[1] = { type: ItemType.FLINT, count: 2 };
      this.state.inventory.slots[2] = { type: ItemType.IRON_INGOT, count: 2 };
      this.state.inventory.slots[3] = { type: BlockType.CRAFTING_TABLE, count: 1 };
      this.state.inventory.slots[4] = { type: BlockType.TORCH, count: 16 };
      this.state.inventory.slots[5] = { type: ItemType.COOKED_BEEF, count: 8 };
      this.state.inventory.slots[6] = { type: ItemType.IRON_PICKAXE, count: 1 };
    } else if (loadoutMode === 'end') {
      // End exploration kit: eyes of ender for the stronghold portal.
      this.state.inventory.slots[0] = { type: ItemType.EYE_OF_ENDER, count: 16 };
      this.state.inventory.slots[1] = { type: ItemType.COOKED_BEEF, count: 8 };
      this.state.inventory.slots[2] = { type: BlockType.TORCH, count: 32 };
      this.state.inventory.slots[3] = { type: ItemType.IRON_PICKAXE, count: 1 };
    } else if (loadoutMode === 'test') {
      this.state.inventory.slots[0] = { type: BlockType.DIRT, count: 64 };
      this.state.inventory.slots[1] = { type: BlockType.STONE, count: 64 };
      this.state.inventory.slots[2] = { type: BlockType.WOOD_PLANKS, count: 64 };
      this.state.inventory.slots[3] = { type: BlockType.CRAFTING_TABLE, count: 1 };
      this.state.inventory.slots[4] = { type: BlockType.TORCH, count: 64 };
      this.state.inventory.slots[5] = { type: BlockType.COBBLESTONE, count: 64 };
      this.state.inventory.slots[6] = { type: ItemType.IRON_PICKAXE, count: 1 };
      this.state.inventory.slots[7] = { type: ItemType.COOKED_BEEF, count: 16 };
      this.state.inventory.slots[8] = { type: ItemType.BUCKET, count: 1 };
      // Travel/trading materials kept out of the hotbar so hotbar-driven tests
      // are unaffected: nether portal kit plus trade currencies.
      this.state.inventory.slots[9] = { type: BlockType.OBSIDIAN, count: 12 };
      this.state.inventory.slots[10] = { type: ItemType.FLINT, count: 2 };
      this.state.inventory.slots[11] = { type: ItemType.IRON_INGOT, count: 2 };
      this.state.inventory.slots[12] = { type: ItemType.EMERALD, count: 16 };
      this.state.inventory.slots[13] = { type: ItemType.COAL, count: 24 };
    }
    
    // Set up pointer lock
    this.setupPointerLock();
    
    // Set initial position
    this.camera.position.set(
      this.state.position.x,
      this.state.position.y + this.cameraHeight,
      this.state.position.z
    );
    this.previousCameraPosition.copy(this.camera.position);
    this.currentCameraPosition.copy(this.camera.position);
  }
  
  /** Set up pointer lock for mouse look */
  private setupPointerLock(): void {
    const canvas = this.renderer.domElement;
    
    canvas.addEventListener('click', () => {
      canvas.focus();
      initAudio();
      document.getElementById('play-hint')?.classList.add('hidden');
      // Embedded browsers may reject pointer lock; focused-canvas mouse look still works.
      try {
        const request = canvas.requestPointerLock();
        if (request && typeof request.catch === 'function') request.catch(() => {});
      } catch { /* fallback mouse look below */ }
    });

    // Listen once. onMouseMove accepts pointer lock OR a focused canvas fallback.
    document.addEventListener('mousemove', this.onMouseMove.bind(this));
    
    // Keyboard events
    document.addEventListener('keydown', this.onKeyDown.bind(this));
    document.addEventListener('keyup', this.onKeyUp.bind(this));
    document.addEventListener('mousedown', this.onMouseDown.bind(this));
    document.addEventListener('mouseup', this.onMouseUp.bind(this));
    document.addEventListener('wheel', this.onWheel.bind(this));
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  
  /** Mouse move handler */
  private onMouseMove(event: MouseEvent): void {
    const canvas = this.renderer.domElement;
    const locked = document.pointerLockElement === canvas;
    // Embedded fallback: right-drag to look. This lets the player lift and re-drag
    // at screen edges instead of getting stuck when pointer lock is unavailable.
    if (!locked && (document.activeElement !== canvas || (event.buttons & 2) === 0)) return;
    if (!locked) this.lookDragDistance += Math.abs(event.movementX) + Math.abs(event.movementY);
    
    const sensitivity = 0.002 * this.sensitivity;
    this.yaw -= event.movementX * sensitivity;
    this.pitch -= event.movementY * sensitivity;
    
    // Clamp pitch
    this.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.pitch));
    
    // Update camera rotation
    this.updateCameraRotation();
  }
  
  /** Update camera rotation from yaw/pitch */
  private updateCameraRotation(): void {
    const quaternion = new THREE.Quaternion();
    quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    this.camera.quaternion.copy(quaternion);
    
    this.state.rotation.x = this.pitch;
    this.state.rotation.y = this.yaw;
  }
  
  /** Key down handler */
  private onKeyDown(event: KeyboardEvent): void {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    
    switch (event.code) {
      case 'KeyW': this.input.forward = true; break;
      case 'KeyS': this.input.backward = true; break;
      case 'KeyA': this.input.left = true; break;
      case 'KeyD': this.input.right = true; break;
      case 'Space': this.input.jump = true; break;
      case 'ShiftLeft': this.input.sprint = true; break;
      case 'ControlLeft': this.input.sneak = true; break;
      case 'KeyF': this.input.fly = true; break;
      case 'KeyE': this.input.inventory = true; break;
      case 'KeyQ': if (!event.repeat) this.input.drop = true; break;
      
      // Hotbar slots
      case 'Digit1': this.input.hotbarSlots[0] = true; this.selectSlot(0); break;
      case 'Digit2': this.input.hotbarSlots[1] = true; this.selectSlot(1); break;
      case 'Digit3': this.input.hotbarSlots[2] = true; this.selectSlot(2); break;
      case 'Digit4': this.input.hotbarSlots[3] = true; this.selectSlot(3); break;
      case 'Digit5': this.input.hotbarSlots[4] = true; this.selectSlot(4); break;
      case 'Digit6': this.input.hotbarSlots[5] = true; this.selectSlot(5); break;
      case 'Digit7': this.input.hotbarSlots[6] = true; this.selectSlot(6); break;
      case 'Digit8': this.input.hotbarSlots[7] = true; this.selectSlot(7); break;
      case 'Digit9': this.input.hotbarSlots[8] = true; this.selectSlot(8); break;
    }
  }
  
  /** Key up handler */
  private onKeyUp(event: KeyboardEvent): void {
    switch (event.code) {
      case 'KeyW': this.input.forward = false; break;
      case 'KeyS': this.input.backward = false; break;
      case 'KeyA': this.input.left = false; break;
      case 'KeyD': this.input.right = false; break;
      case 'Space': this.input.jump = false; break;
      case 'ShiftLeft': this.input.sprint = false; break;
      case 'ControlLeft': this.input.sneak = false; break;
      case 'KeyF': this.input.fly = false; break;
      case 'KeyE': this.input.inventory = false; break;
      case 'KeyQ': this.input.drop = false; break;
    }
  }
  
  /** Mouse down handler */
  private onMouseDown(event: MouseEvent): void {
    if (event.button === 0) this.input.leftClick = true;
    else if (event.button === 1) this.input.middleClick = true;
    else if (event.button === 2) {
      // Queue on release: a frame during right-drag must never place a block.
      this.input.rightClick = false;
      this.lookDragDistance = 0;
    }
  }
  
  /** Mouse up handler */
  private onMouseUp(event: MouseEvent): void {
    if (event.button === 0) this.input.leftClick = false;
    else if (event.button === 1) this.input.middleClick = false;
    // A short press/release is a one-shot action consumed by handleInteraction.
    // Holding still also works, but any meaningful drag is mouse-look only.
    if (event.button === 2) {
      this.input.rightClick = this.lookDragDistance <= 5;
      this.lookDragDistance = 0;
    }
  }
  
  /** Wheel handler */
  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    if (event.deltaY > 0) this.input.scrollDown = true;
    else if (event.deltaY < 0) this.input.scrollUp = true;
  }
  
  /** Clear one-shot actions when entering or leaving a modal UI. */
  clearTransientInput(): void {
    this.input.leftClick = false;
    this.input.rightClick = false;
    this.input.middleClick = false;
    this.lookDragDistance = 0;
    this.breakingBlock = null;
    this.breakProgress = 0;
  }

  /** Drop every held key/button (used when pausing, where key-up events can be lost). */
  clearAllInput(): void {
    const hotbarSlots = this.input.hotbarSlots;
    Object.assign(this.input, DEFAULT_INPUT);
    this.input.hotbarSlots = hotbarSlots.fill(false);
    this.clearTransientInput();
  }

  /** Mouse-look sensitivity multiplier (1 = default). */
  setSensitivity(multiplier: number): void {
    if (Number.isFinite(multiplier)) {
      this.sensitivity = Math.max(0.1, Math.min(5, multiplier));
    }
  }

  getSensitivity(): number {
    return this.sensitivity;
  }

  /** Select hotbar slot */
  selectSlot(slot: number): void {
    if (slot >= 0 && slot < 9) {
      this.state.selectedSlot = slot;
      this.onInventoryChange?.();
    }
  }
  
  /** Get selected item */
  getSelectedItem(): ItemStack | null {
    return this.state.inventory.slots[this.state.selectedSlot] ?? null;
  }
  
  /** Update player physics and position */
  update(deltaTime: number): void {
    this.hurtCooldown = Math.max(0, this.hurtCooldown - deltaTime);
    if (this.state.health <= 0) return; // dead until respawn
    if (this.input.drop) {
      this.dropSelectedItem();
      this.input.drop = false;
    }
    this.previousCameraPosition.copy(this.currentCameraPosition);
    // Handle sprint toggle
    if (this.input.sprint && this.state.isGrounded && !this.state.isSneaking && this.state.hunger > 6) {
      this.state.isSprinting = true;
    } else if (!this.input.forward || this.state.isSneaking || !this.state.isGrounded) {
      this.state.isSprinting = false;
    }
    
    // Handle flying toggle (creative/spectator)
    if (this.input.fly && (this.state.gamemode === GameMode.CREATIVE || this.state.gamemode === GameMode.SPECTATOR)) {
      this.state.isFlying = !this.state.isFlying;
      this.state.velocity.y = 0;
      this.input.fly = false; // Consume
    }
    
    // Handle gamemode-specific movement
    const wasGrounded = this.state.isGrounded;
    if (this.state.gamemode === GameMode.CREATIVE || this.state.gamemode === GameMode.SPECTATOR) {
      this.updateCreativeMovement(deltaTime);
    } else {
      this.updateSurvivalMovement(deltaTime);
    }

    // Fall damage: track the fall while airborne and hurt on a hard landing.
    this.fallTracker.update(this.state.velocity.y, this.state.isGrounded, deltaTime);
    if (!wasGrounded && this.state.isGrounded) {
      const fallDamage = this.fallTracker.takeLandedDamage();
      if (fallDamage > 0) this.damage(fallDamage, 'fall');
    }

    // Footstep clicks while walking on the ground.
    const horizontalSpeed = Math.hypot(this.state.velocity.x, this.state.velocity.z);
    if (this.state.isGrounded && horizontalSpeed > 0.5) {
      this.stepSoundTimer += deltaTime;
      if (this.stepSoundTimer >= 0.4) {
        this.stepSoundTimer = 0;
        const feetX = Math.floor(this.state.position.x);
        const feetY = Math.floor(this.state.position.y - 0.1);
        const feetZ = Math.floor(this.state.position.z);
        playSfx('step', this.world.getBlock(feetX, feetY, feetZ));
      }
    } else {
      this.stepSoundTimer = 0;
    }

    // Update world position
    this.world.setPlayerPosition(this.state.position);
    this.collectDroppedItems();
    
    // Update camera position
    this.updateCameraPosition(deltaTime);
    
    // Handle block breaking/placing, attacks, eating
    this.handleInteraction(deltaTime);
    this.updateVitals(deltaTime);
    
    // Handle hotbar scroll
    if (this.input.scrollUp) {
      this.selectSlot((this.state.selectedSlot - 1 + 9) % 9);
      this.input.scrollUp = false;
    }
    if (this.input.scrollDown) {
      this.selectSlot((this.state.selectedSlot + 1) % 9);
      this.input.scrollDown = false;
    }
    
    // Update bobbing
    this.updateBobbing(deltaTime);
  }
  
  /** Update movement for survival/adventure mode */
  private updateSurvivalMovement(deltaTime: number): void {
    const speed = this.getCurrentSpeed();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    
    // Get forward/right vectors from camera
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    
    right.crossVectors(forward, new THREE.Vector3(0, 1, 0));
    right.normalize();
    
    // Calculate movement input
    let moveX = 0, moveZ = 0;
    if (this.input.forward) moveZ += 1;
    if (this.input.backward) moveZ -= 1;
    if (this.input.left) moveX -= 1;
    if (this.input.right) moveX += 1;
    
    // Normalize diagonal movement
    if (moveX !== 0 && moveZ !== 0) {
      const len = Math.sqrt(moveX * moveX + moveZ * moveZ);
      moveX /= len;
      moveZ /= len;
    }
    
    // Accelerate toward a blocks-per-second target velocity. This is frame-rate independent.
    const moveVec = new THREE.Vector3();
    moveVec.addScaledVector(forward, moveZ);
    moveVec.addScaledVector(right, moveX);
    moveVec.multiplyScalar(speed);
    const responsiveness = this.state.isGrounded ? 20 : 5;
    const blend = 1 - Math.exp(-responsiveness * deltaTime);
    this.state.velocity.x += (moveVec.x - this.state.velocity.x) * blend;
    this.state.velocity.z += (moveVec.z - this.state.velocity.z) * blend;
    
    // Jump
    if (this.input.jump && this.state.isGrounded) {
      this.state.velocity.y = JUMP_VELOCITY;
      this.state.isGrounded = false;
    }
    
    // Gravity and terminal velocity, in blocks per second.
    this.state.velocity.y = Math.max(TERMINAL_VELOCITY, this.state.velocity.y - GRAVITY * deltaTime);
    
    // Integrate in bounded substeps so fast falls cannot tunnel through blocks.
    const maxMovement = Math.max(
      Math.abs(this.state.velocity.x),
      Math.abs(this.state.velocity.y),
      Math.abs(this.state.velocity.z),
    ) * deltaTime;
    const steps = Math.max(1, Math.ceil(maxMovement / 0.25));
    const stepTime = deltaTime / steps;
    for (let i = 0; i < steps; i++) {
      const previousPosition = { ...this.state.position };
      this.state.position.x += this.state.velocity.x * stepTime;
      this.state.position.y += this.state.velocity.y * stepTime;
      this.state.position.z += this.state.velocity.z * stepTime;
      this.resolveCollisions(previousPosition);
    }
  }
  
  /** Update movement for creative/spectator mode */
  private updateCreativeMovement(deltaTime: number): void {
    const speed = this.state.isFlying ? this.state.flySpeed : this.getCurrentSpeed();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    
    right.crossVectors(forward, up);
    right.normalize();
    
    let moveX = 0, moveY = 0, moveZ = 0;
    if (this.input.forward) moveZ += 1;
    if (this.input.backward) moveZ -= 1;
    if (this.input.left) moveX -= 1;
    if (this.input.right) moveX += 1;
    if (this.input.jump) moveY += 1;
    if (this.input.sneak) moveY -= 1;
    
    if (moveX !== 0 || moveZ !== 0) {
      const len = Math.sqrt(moveX * moveX + moveZ * moveZ);
      moveX /= len;
      moveZ /= len;
    }
    
    const moveVec = new THREE.Vector3();
    moveVec.addScaledVector(forward, moveZ);
    moveVec.addScaledVector(right, moveX);
    moveVec.addScaledVector(up, moveY);
    moveVec.multiplyScalar(speed);
    
    if (this.state.isFlying) {
      // No gravity, direct velocity
      this.state.velocity.x = moveVec.x;
      this.state.velocity.y = moveVec.y;
      this.state.velocity.z = moveVec.z;
    } else {
      this.state.velocity.x = moveVec.x;
      this.state.velocity.z = moveVec.z;
      if (moveY !== 0) this.state.velocity.y = moveVec.y;
    }
    
    // Apply drag when not flying
    if (!this.state.isFlying) {
      this.state.velocity.x *= DRAG_GROUND;
      this.state.velocity.z *= DRAG_GROUND;
    }
    
    const previousPosition = { ...this.state.position };
    this.state.position.x += this.state.velocity.x * deltaTime;
    this.state.position.y += this.state.velocity.y * deltaTime;
    this.state.position.z += this.state.velocity.z * deltaTime;
    
    if (!this.state.isFlying) {
      this.resolveCollisions(previousPosition);
    }
  }
  
  /** Get current movement speed */
  private getCurrentSpeed(): number {
    if (this.state.isSprinting) return SPRINT_SPEED;
    if (this.state.isSneaking) return SNEAK_SPEED;
    return WALK_SPEED;
  }
  
  /** Simple AABB collision resolution */
  private resolveCollisions(previousPosition: Vec3): void {
    const radius = 0.3;
    const height = 1.8;
    const feetY = this.state.position.y;
    const headY = this.state.position.y + height;
    
    const minX = Math.floor(this.state.position.x - radius);
    const maxX = Math.floor(this.state.position.x + radius);
    const minY = Math.floor(feetY);
    const maxY = Math.floor(headY);
    const minZ = Math.floor(this.state.position.z - radius);
    const maxZ = Math.floor(this.state.position.z + radius);
    
    this.state.isGrounded = false;
    
    // Y-axis collision (ground/ceiling)
    if (this.state.velocity.y < 0) {
      // A block beside the player's feet can overlap the X/Z radius while its
      // top is still above the player. Treating that as ground lets the player
      // climb tall walls, so only land on a surface crossed while falling.
      const firstGroundY = Math.floor(feetY);
      let landingTop: number | null = null;
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          // Check the block containing the feet and the one immediately below;
          // the latter also covers thin snow layers above the block top.
          for (let groundY = firstGroundY; groundY >= firstGroundY - 1; groundY--) {
            const block = this.world.getBlock(x, groundY, z);
            if (block === BlockType.AIR || !isSolidBlock(block)) continue;
            const top = groundY + 1 + getSnowLayerHeight(block, this.world.getBiome(x, z));
            // Snow sits slightly above the block top, so allow a fall that
            // starts at the base top to settle onto that thin surface too.
            if (previousPosition.y >= groundY + 1 - 1e-6 && feetY <= top + 1e-6 &&
                (landingTop === null || top > landingTop)) {
              landingTop = top;
            }
          }
        }
      }
      if (landingTop !== null) {
        this.state.position.y = landingTop;
        this.state.velocity.y = 0;
        this.state.isGrounded = true;
      }
    } else if (this.state.velocity.y > 0) {
      // Check ceiling
      const ceilingY = Math.floor(headY) + 1;
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const block = this.world.getBlock(x, maxY, z);
          if (block !== BlockType.AIR && isSolidBlock(block) && this.state.position.y + height > maxY) {
            this.state.position.y = maxY - height;
            this.state.velocity.y = 0;
            return;
          }
        }
      }
    }
    
    // Auto step-up: grounded players climb single-block ledges automatically.
    if (this.state.isGrounded && (this.state.velocity.x !== 0 || this.state.velocity.z !== 0)) {
      const aheadX = this.state.velocity.x !== 0
        ? (this.state.velocity.x > 0 ? Math.floor(this.state.position.x + radius + 0.05) : Math.floor(this.state.position.x - radius - 0.05))
        : Math.floor(this.state.position.x);
      const aheadZ = this.state.velocity.z !== 0
        ? (this.state.velocity.z > 0 ? Math.floor(this.state.position.z + radius + 0.05) : Math.floor(this.state.position.z - radius - 0.05))
        : Math.floor(this.state.position.z);
      const feetY = Math.floor(this.state.position.y);
      const ownX = Math.floor(this.state.position.x);
      const ownZ = Math.floor(this.state.position.z);
      const ahead = this.world.getBlock(aheadX, feetY, aheadZ);
      // Also require headroom in the player's own column, otherwise an
      // overhang would shove the player inside a solid block.
      if (ahead !== BlockType.AIR && isSolidBlock(ahead) &&
          !isSolidBlock(this.world.getBlock(aheadX, feetY + 1, aheadZ)) &&
          !isSolidBlock(this.world.getBlock(aheadX, feetY + 2, aheadZ)) &&
          !isSolidBlock(this.world.getBlock(ownX, feetY + 1, ownZ)) &&
          !isSolidBlock(this.world.getBlock(ownX, feetY + 2, ownZ))) {
        this.state.position.y = feetY + 1;
      }
    }

    // Y resolution above may have moved the feet out of the floor. Recompute the
    // horizontal body range, otherwise the supporting ground blocks lateral motion.
    const horizontalMinY = Math.floor(this.state.position.y + 1e-6);
    const horizontalMaxY = Math.floor(this.state.position.y + height - 1e-6);

    // X-axis collision
    if (this.state.velocity.x > 0) {
      for (let y = horizontalMinY; y <= horizontalMaxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const block = this.world.getBlock(maxX, y, z);
          if (block !== BlockType.AIR && isSolidBlock(block) && this.state.position.x + radius > maxX) {
            this.state.position.x = maxX - radius;
            this.state.velocity.x = 0;
          }
        }
      }
    } else if (this.state.velocity.x < 0) {
      for (let y = horizontalMinY; y <= horizontalMaxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const block = this.world.getBlock(minX, y, z);
          if (block !== BlockType.AIR && isSolidBlock(block) && this.state.position.x - radius < minX + 1) {
            this.state.position.x = minX + 1 + radius;
            this.state.velocity.x = 0;
          }
        }
      }
    }
    
    // X resolution can also change which columns the body actually overlaps.
    const zMinX = Math.floor(this.state.position.x - radius + 1e-6);
    const zMaxX = Math.floor(this.state.position.x + radius - 1e-6);

    // Z-axis collision
    if (this.state.velocity.z > 0) {
      for (let y = horizontalMinY; y <= horizontalMaxY; y++) {
        for (let x = zMinX; x <= zMaxX; x++) {
          const block = this.world.getBlock(x, y, maxZ);
          if (block !== BlockType.AIR && isSolidBlock(block) && this.state.position.z + radius > maxZ) {
            this.state.position.z = maxZ - radius;
            this.state.velocity.z = 0;
          }
        }
      }
    } else if (this.state.velocity.z < 0) {
      for (let y = horizontalMinY; y <= horizontalMaxY; y++) {
        for (let x = zMinX; x <= zMaxX; x++) {
          const block = this.world.getBlock(x, y, minZ);
          if (block !== BlockType.AIR && isSolidBlock(block) && this.state.position.z - radius < minZ + 1) {
            this.state.position.z = minZ + 1 + radius;
            this.state.velocity.z = 0;
          }
        }
      }
    }
  }
  
  /** Update camera position with bobbing */
  private updateCameraPosition(deltaTime: number): void {
    const bobOffset = this.calculateBobbing(deltaTime);
    this.currentCameraPosition.set(
      this.state.position.x,
      this.state.position.y + this.cameraHeight + bobOffset.y,
      this.state.position.z
    );
    this.camera.position.copy(this.currentCameraPosition);
  }

  /** Blend fixed-step camera positions for smooth rendering between physics ticks. */
  interpolateCamera(alpha: number): void {
    const blend = this.state.health <= 0 ? 1 : Math.max(0, Math.min(1, alpha));
    this.camera.position.lerpVectors(this.previousCameraPosition, this.currentCameraPosition, blend);
  }

  /** Snap both interpolation endpoints after a teleport or restored position. */
  private snapCameraPosition(position: Vec3): void {
    const cameraPosition = new THREE.Vector3(position.x, position.y + this.cameraHeight, position.z);
    this.previousCameraPosition.copy(cameraPosition);
    this.currentCameraPosition.copy(cameraPosition);
    this.camera.position.copy(cameraPosition);
  }
  
  /** Calculate view bobbing */
  private calculateBobbing(deltaTime: number): { x: number; y: number } {
    const speed = Math.sqrt(this.state.velocity.x ** 2 + this.state.velocity.z ** 2);
    const isMoving = speed > 0.01 && this.state.isGrounded;
    
    if (isMoving) {
      this.bobTimer += deltaTime * (this.state.isSprinting ? 15 : 10);
    } else {
      this.bobTimer = 0;
    }
    
    this.prevBobAmount = this.bobAmount;
    this.bobAmount = isMoving ? Math.sin(this.bobTimer) * 0.1 * (this.state.isSprinting ? 1.5 : 1) : 0;
    
    return { x: 0, y: this.bobAmount };
  }
  
  /** Update bobbing animation */
  private updateBobbing(deltaTime: number): void {
    // Handled in calculateBobbing
  }
  
  /** Handle block breaking/placing, entity attacks and eating */
  private handleInteraction(deltaTime: number): void {
    this.attackCooldown = Math.max(0, this.attackCooldown - deltaTime);
    const reach = this.state.gamemode === GameMode.CREATIVE ? this.creativeReach : this.reachDistance;
    const origin = new THREE.Vector3(
      this.state.position.x,
      this.state.position.y + this.cameraHeight,
      this.state.position.z
    );
    const direction = new THREE.Vector3();
    this.camera.getWorldDirection(direction);
    
    // Raycast
    const hit = this.world.raycast(origin, direction, reach);
    const blockDistance = hit
      ? rayAABB(origin, direction, reach, { minX: hit.x, minY: hit.y, minZ: hit.z, maxX: hit.x + 1, maxY: hit.y + 1, maxZ: hit.z + 1 }) ?? Infinity
      : Infinity;
    const target = findAttackTarget(this.world.getEntities(), origin, direction, reach);
    const entityInFront = target && target.distance <= blockDistance + 0.05 ? target : null;

    if (entityInFront && this.input.leftClick) {
      this.breakingBlock = null;
      this.breakProgress = 0;
      if (this.attackCooldown <= 0) {
        this.attackCooldown = 0.5;
        this.attackMob(entityInFront.entity, direction);
      }
    } else if (hit) {
      // Break block
      if (this.input.leftClick && !entityInFront) {
        this.handleBlockBreak(hit.x, hit.y, hit.z, deltaTime);
      } else {
        this.breakingBlock = null;
        this.breakProgress = 0;
      }
    } else {
      this.breakingBlock = null;
      this.breakProgress = 0;
    }
    
    // Right click: interact with villagers, block entities, eat food, or place a block.
    if (this.input.rightClick) {
      let consumed = false;
      const hitBlock = hit ? this.world.getBlock(hit.x, hit.y, hit.z) : BlockType.AIR;
      const isBlockEntity = hitBlock === BlockType.CHEST || 
                            hitBlock === BlockType.FURNACE || 
                            hitBlock === BlockType.CRAFTING_TABLE ||
                            hitBlock === BlockType.ENCHANTING_TABLE;
      const hitEntity = hit ? this.world.getBlockEntity(hit.x, hit.y, hit.z) : null;
      const selected = this.getSelectedItem();
      if (entityInFront && entityInFront.entity.type === EntityType.VILLAGER) {
        this.onVillagerInteract?.(entityInFront.entity);
        consumed = true;
      } else if (selected?.type === ItemType.FLINT_AND_STEEL && hit && hitBlock === BlockType.OBSIDIAN) {
        // Flint and steel lights a nether portal; orient the interior so the
        // player can walk in from the side they are facing.
        const axis = Math.abs(direction.z) > Math.abs(direction.x) ? 'x' : 'z';
        this.ignitePortal(hit.x, hit.y, hit.z, axis);
        consumed = true;
      } else if (selected?.type === ItemType.EYE_OF_ENDER && hit && hitBlock === BlockType.END_PORTAL_FRAME) {
        // An eye of ender placed on a frame lights the End portal and is consumed.
        buildEndPortal(this.world, hit.x, hit.y, hit.z);
        selected.count--;
        if (selected.count <= 0) this.state.inventory.slots[this.state.selectedSlot] = null;
        this.onInventoryChange?.();
        this.onBlockPlace?.(hit.x, hit.y + 1, hit.z, BlockType.END_PORTAL);
        consumed = true;
      } else if (hit && isBlockEntity && hitEntity) {
        this.onBlockInteract?.(hit.x, hit.y, hit.z, hitBlock);
        consumed = true;
      } else if (this.tryEatSelected()) {
        consumed = true;
      } else if (hit && !entityInFront) {
        const placePos = this.world.getPlacePosition(origin, direction, reach);
        if (placePos) this.handleBlockPlace(placePos.x, placePos.y, placePos.z);
        consumed = true;
      }
      this.input.rightClick = false;
    }
    
    // Middle click - pick block
    if (this.input.middleClick && hit) {
      this.pickBlock(hit.x, hit.y, hit.z);
      this.input.middleClick = false;
    }
  }

  /** Damage a mob in front of the player and award its drops. */
  private attackMob(entity: Entity, direction: THREE.Vector3): void {
    const damage = getAttackDamage(this.getSelectedItem());
    const horizontal = Math.hypot(direction.x, direction.z) || 1;
    const knockback = { x: (direction.x / horizontal) * 5.5, y: 0, z: (direction.z / horizontal) * 5.5 };
    const type = entity.type;
    const result = damageMob(this.world, entity, damage, knockback);
    this.hungerExhaustion += 0.1;
    this.onAttack?.(damage, result.killed, type);
    if (result.killed) {
      for (const drop of result.drops) this.spawnDroppedItem(drop, entity.position);
      if (result.experience > 0) this.addExperience(result.experience);
      this.onMobKilled?.(type, result.drops, result.experience);
    }
  }

  /** Light a nether portal whose floor sits on the ground below the clicked
   *  obsidian, so the interior is at walk-in height. */
  private ignitePortal(x: number, y: number, z: number, axis: 'x' | 'z' = 'z'): void {
    buildNetherPortal(this.world, x, y - 1, z, axis);
    this.onBlockPlace?.(x, y + 1, z, BlockType.NETHER_PORTAL);
    this.onInventoryChange?.();
  }

  /** Eat the selected food item when hunger is not full. */
  private tryEatSelected(): boolean {
    if (this.state.gamemode === GameMode.CREATIVE || this.state.gamemode === GameMode.SPECTATOR) return false;
    const item = this.getSelectedItem();
    if (!item) return false;
    const food = getFoodValue(item.type);
    if (!food || !canEat(this.state.hunger, this.state.maxHunger, item.type)) return false;
    const next = applyFood(this.state.hunger, this.state.saturation, this.state.maxHunger, food);
    this.state.hunger = next.hunger;
    this.state.saturation = next.saturation;
    item.count--;
    if (item.count <= 0) this.state.inventory.slots[this.state.selectedSlot] = null;
    playSfx('eat');
    this.onHungerChange?.(this.state.hunger);
    this.onInventoryChange?.();
    return true;
  }

  /** Passive hunger drain, regeneration and starvation (simulation seconds). */
  private updateVitals(deltaTime: number): void {
    if (this.state.gamemode === GameMode.CREATIVE || this.state.gamemode === GameMode.SPECTATOR) return;
    const moving = Math.hypot(this.state.velocity.x, this.state.velocity.z) > 0.5;
    const drainRate = moving ? (this.state.isSprinting ? 0.12 : 0.04) : 0.008;
    this.hungerExhaustion += drainRate * deltaTime;
    while (this.hungerExhaustion >= 1) {
      this.hungerExhaustion -= 1;
      if (this.state.saturation > 0) {
        this.state.saturation = Math.max(0, this.state.saturation - 1);
      } else if (this.state.hunger > 0) {
        this.state.hunger -= 1;
        this.onHungerChange?.(this.state.hunger);
      }
    }
    if (this.state.hunger >= 18 && this.state.health < this.state.maxHealth) {
      this.regenTimer += deltaTime;
      if (this.regenTimer >= 4) {
        this.regenTimer = 0;
        this.hungerExhaustion += 0.5;
        this.heal(1);
      }
    } else {
      this.regenTimer = 0;
    }
    if (this.state.hunger <= 0) {
      this.starvationTimer += deltaTime;
      if (this.starvationTimer >= 4) {
        this.starvationTimer = 0;
        this.damage(1, 'starvation');
      }
    } else {
      this.starvationTimer = 0;
    }
    // Falling into The End's void (or below the world) is fatal.
    if (this.state.position.y < -8) {
      this.voidTimer += deltaTime;
      if (this.voidTimer >= 1) {
        this.voidTimer = 0;
        this.damage(4, 'void');
      }
    } else {
      this.voidTimer = 0;
    }
  }
  
  /** Handle block breaking */
  private handleBlockBreak(x: number, y: number, z: number, deltaTime: number): void {
    const block = this.world.getBlock(x, y, z);
    if (block === BlockType.AIR) return;
    
    const def = getBlockDefinition(block);
    if (!def || def.hardness < 0) return; // Unbreakable
    
    // Check if same block as last tick
    if (this.breakingBlock && 
        this.breakingBlock.x === x && 
        this.breakingBlock.y === y && 
        this.breakingBlock.z === z) {
      // Continue breaking using the fixed simulation step.
      
      // Calculate break speed
      const tool = this.getSelectedItem();
      let speed = this.calculateBreakSpeed(block, tool);
      
      // Underwater/slow breaking modifiers would go here
      
      this.breakProgress += speed * deltaTime;
      
      if (this.breakProgress >= 1) {
        // Block broken
        const toolStats = this.getToolStats(tool);
        const drops = this.world.breakBlock(x, y, z, toolStats.type, toolStats.level);
        playSfx('break', block);
        this.onBlockBreak?.(x, y, z, drops);
        
        // Dropped items remain in the world until the player walks close enough.
        for (const drop of drops) {
          this.spawnDroppedItem(drop, { x: x + 0.5, y: y + 0.7, z: z + 0.5 });
        }
        
        this.breakingBlock = null;
        this.breakProgress = 0;
      }
    } else {
      // Start breaking new block
      this.breakingBlock = { x, y, z };
      this.breakProgress = 0;
    }
  }
  
  private getToolStats(tool: ItemStack | null): { type?: 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword'; level: number } {
    if (!tool) return { level: 0 };
    const id = Number(tool.type);
    if (id < ItemType.WOODEN_PICKAXE || id > ItemType.NETHERITE_SWORD) return { level: 0 };
    const group = Math.floor((id - ItemType.WOODEN_PICKAXE) / 5);
    const types = ['pickaxe', 'axe', 'shovel', 'hoe', 'sword'] as const;
    return { type: types[group], level: ((id - ItemType.WOODEN_PICKAXE) % 5) + 1 };
  }

  /** Calculate block break speed */
  private calculateBreakSpeed(block: BlockType, tool: ItemStack | null): number {
    const def = getBlockDefinition(block);
    if (!def) return 0;
    
    const hardness = def.hardness;
    if (hardness === 0) return 100; // Instant
    
    let speed = 1 / hardness;
    
    if (def.toolType) {
      const stats = this.getToolStats(tool);
      if (stats.type === def.toolType && stats.level >= (def.toolLevel ?? 0)) {
        speed *= 2 + stats.level;
      } else if ((def.toolLevel ?? 0) > 0) {
        speed /= 5;
      }
    }
    
    return speed; // Progress per second (hardness is expressed in seconds).
  }
  
  /** Handle block placing */
  private handleBlockPlace(x: number, y: number, z: number): void {
    const item = this.getSelectedItem();
    if (!item) return;
    
    // Check if placeable block
    const def = getBlockDefinition(item.type as BlockType);
    if (!def || !def.solid) return;
    
    // Check if space is empty
    const current = this.world.getBlock(x, y, z);
    if (current !== BlockType.AIR && isSolidBlock(current)) return;
    
    // Don't place inside player
    const playerFeet = { x: Math.floor(this.state.position.x), y: Math.floor(this.state.position.y), z: Math.floor(this.state.position.z) };
    const playerHead = { x: Math.floor(this.state.position.x), y: Math.floor(this.state.position.y + this.cameraHeight), z: Math.floor(this.state.position.z) };
    if ((x === playerFeet.x && y === playerFeet.y && z === playerFeet.z) ||
        (x === playerHead.x && y === playerHead.y && z === playerHead.z)) {
      return;
    }
    
    // Place block, then consume the item only when placement actually succeeded.
    if (!this.world.setBlock(x, y, z, item.type as BlockType)) return;
    playSfx('place', item.type as BlockType);
    if (this.state.gamemode !== GameMode.CREATIVE) {
      item.count--;
      if (item.count <= 0) {
        this.state.inventory.slots[this.state.selectedSlot] = null;
      }
    }
    this.onBlockPlace?.(x, y, z, item.type as BlockType);
    this.onInventoryChange?.();
  }
  
  /** Pick block (middle click) */
  private pickBlock(x: number, y: number, z: number): void {
    const block = this.world.getBlock(x, y, z);
    if (block === BlockType.AIR) return;
    
    // Find in inventory or add to selected slot
    const itemType = block;
    let found = false;
    
    for (let i = 0; i < 9; i++) {
      const slot = this.state.inventory.slots[i];
      if (slot && slot.type === itemType) {
        this.selectSlot(i);
        found = true;
        break;
      }
    }
    
    if (!found) {
      this.state.inventory.slots[this.state.selectedSlot] = { type: itemType, count: 64 };
      this.onInventoryChange?.();
    }
  }
  
  /** Add item to inventory */
  addToInventory(item: ItemStack): boolean {
    // Try to stack
    for (let i = 0; i < this.state.inventory.size; i++) {
      const slot = this.state.inventory.slots[i];
      if (slot && slot.type === item.type && slot.count < 64) {
        const space = 64 - slot.count;
        const add = Math.min(space, item.count);
        slot.count += add;
        item.count -= add;
        if (item.count === 0) {
          this.onInventoryChange?.();
          return true;
        }
      }
    }
    
    // Find empty slot
    for (let i = 0; i < this.state.inventory.size; i++) {
      if (!this.state.inventory.slots[i]) {
        this.state.inventory.slots[i] = { ...item };
        this.onInventoryChange?.();
        return true;
      }
    }
    
    return false; // Inventory full
  }

  /** Toss one item from the selected stack in front of the player. */
  private dropSelectedItem(): void {
    const selected = this.getSelectedItem();
    if (!selected || selected.count <= 0) return;
    const direction = new THREE.Vector3();
    this.camera.getWorldDirection(direction);
    this.spawnDroppedItem({ type: selected.type, count: 1 }, {
      x: this.state.position.x + direction.x * 0.65,
      y: this.state.position.y + this.cameraHeight * 0.72,
      z: this.state.position.z + direction.z * 0.65,
    }, { x: direction.x * 2.1, y: 2.2 + direction.y * 0.6, z: direction.z * 2.1 });
    selected.count--;
    if (selected.count <= 0) this.state.inventory.slots[this.state.selectedSlot] = null;
    this.onInventoryChange?.();
  }

  /** Spawn a small physical item stack with a gentle outward toss. */
  private spawnDroppedItem(item: ItemStack, position: Vec3, velocity?: Vec3): void {
    if (item.count <= 0) return;
    const angle = Math.random() * Math.PI * 2;
    this.world.spawnEntity({
      type: EntityType.ITEM,
      position: { ...position },
      velocity: velocity ?? { x: Math.cos(angle) * 1.1, y: 1.7, z: Math.sin(angle) * 1.1 },
      rotation: { x: 0, y: angle, z: 0 },
      health: 1,
      maxHealth: 1,
      onGround: false,
      age: 0,
      data: { itemType: item.type, count: item.count },
    });
  }

  /** Pick up nearby item stacks, leaving any unaccepted amount in the world. */
  private collectDroppedItems(): void {
    const pickupRadiusSq = 1.65 * 1.65;
    for (const entity of this.world.getEntities()) {
      if (entity.type !== EntityType.ITEM || entity.age < 8) continue;
      const dx = entity.position.x - this.state.position.x;
      const dy = entity.position.y - (this.state.position.y + 0.6);
      const dz = entity.position.z - this.state.position.z;
      if (dx * dx + dy * dy + dz * dz > pickupRadiusSq) continue;
      const type = Number(entity.data.itemType);
      const count = Math.max(0, Math.floor(Number(entity.data.count)));
      if (!Number.isFinite(type) || count <= 0) {
        this.world.removeEntity(entity.id);
        continue;
      }
      const remainder: ItemStack = { type: type as BlockType | ItemType, count };
      this.addToInventory(remainder);
      if (remainder.count <= 0) this.world.removeEntity(entity.id);
      else entity.data.count = remainder.count;
    }
  }
  
  /** Damage player */
  damage(amount: number, source?: string): void {
    if (this.state.gamemode === GameMode.CREATIVE || this.state.gamemode === GameMode.SPECTATOR) return;
    if (this.state.health <= 0) return;
    const environmental = source === 'starvation' || source === 'void';
    if (!environmental && this.hurtCooldown > 0) return;
    if (!environmental) this.hurtCooldown = 0.5;
    this.state.health = Math.max(0, this.state.health - amount);
    playSfx('hurt');
    this.onHealthChange?.(this.state.health);
    if (this.state.health <= 0) this.die();
  }

  /** Respawn at the given world spawn (full health and hunger). */
  respawn(spawn: Vec3 = this.world.getPlayerPosition()): void {
    this.state.health = this.state.maxHealth;
    this.state.hunger = this.state.maxHunger;
    this.state.saturation = 5;
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.state.position = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.state.isGrounded = false;
    this.hurtCooldown = 0;
    this.regenTimer = 0;
    this.starvationTimer = 0;
    this.voidTimer = 0;
    this.hungerExhaustion = 0;
    this.fallTracker.reset();
    this.clearAllInput();
    this.snapCameraPosition(spawn);
    this.onHealthChange?.(this.state.health);
    this.onHungerChange?.(this.state.hunger);
  }
  
  /** Heal player */
  heal(amount: number): void {
    this.state.health = Math.min(this.state.maxHealth, this.state.health + amount);
    this.onHealthChange?.(this.state.health);
  }
  
  /** Feed player */
  feed(food: number, saturation: number): void {
    this.state.hunger = Math.min(this.state.maxHunger, this.state.hunger + food);
    this.state.saturation = Math.min(this.state.hunger, this.state.saturation + saturation);
    this.onHungerChange?.(this.state.hunger);
  }
  
  /** Add experience */
  addExperience(amount: number): void {
    this.state.experience += amount;
    // Level up logic would go here
    this.onExperienceChange?.(this.state.experience, this.state.level);
  }
  
  /** Handle death: stay dead until the player clicks Respawn. */
  private die(): void {
    this.state.health = 0;
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.breakingBlock = null;
    this.breakProgress = 0;
    this.onHealthChange?.(0);
  }
  
  /** Get player state */
  getState(): PlayerState {
    return { ...this.state };
  }

  /** Snapshot of the player for persistence. */
  serializeState(): SavedPlayerState {
    return {
      position: { ...this.state.position },
      rotation: { x: this.pitch, y: this.yaw, z: 0 },
      health: this.state.health,
      hunger: this.state.hunger,
      saturation: this.state.saturation,
      experience: this.state.experience,
      level: this.state.level,
      selectedSlot: this.state.selectedSlot,
      inventory: this.state.inventory.slots.map(slot => slot ? { ...slot } : null),
    };
  }

  /** Restore a player snapshot loaded from storage. */
  applySavedState(saved: SavedPlayerState): void {
    this.state.position = { ...saved.position };
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, saved.rotation.x));
    this.yaw = saved.rotation.y;
    this.state.rotation.x = this.pitch;
    this.state.rotation.y = this.yaw;
    this.state.health = Math.max(1, Math.min(this.state.maxHealth, Math.floor(saved.health)));
    this.state.hunger = Math.max(0, Math.min(this.state.maxHunger, Math.floor(saved.hunger)));
    this.state.saturation = Math.max(0, Math.min(this.state.hunger, saved.saturation));
    this.state.experience = Math.max(0, Math.floor(saved.experience));
    this.state.level = Math.max(0, Math.floor(saved.level));
    this.state.selectedSlot = Math.max(0, Math.min(8, Math.floor(saved.selectedSlot)));
    const slots: (ItemStack | null)[] = new Array(this.state.inventory.size).fill(null);
    for (let i = 0; i < Math.min(slots.length, saved.inventory.length); i++) {
      const item = saved.inventory[i];
      slots[i] = item && item.count > 0 ? { ...item } : null;
    }
    this.state.inventory.slots = slots;
    this.state.isGrounded = false;
    this.hurtCooldown = 0;
    this.regenTimer = 0;
    this.starvationTimer = 0;
    this.hungerExhaustion = 0;
    this.updateCameraRotation();
    this.snapCameraPosition(this.state.position);
    this.onHealthChange?.(this.state.health);
    this.onHungerChange?.(this.state.hunger);
    this.onInventoryChange?.();
    this.onExperienceChange?.(this.state.experience, this.state.level);
  }
  
  /** Get camera */
  getCamera(): THREE.Camera {
    return this.camera;
  }
  
  /** Set callback for block break */
  setOnBlockBreak(callback: (x: number, y: number, z: number, drops: ItemStack[]) => void): void {
    this.onBlockBreak = callback;
  }
  
  /** Set callback for block place */
  setOnBlockPlace(callback: (x: number, y: number, z: number, type: BlockType) => void): void {
    this.onBlockPlace = callback;
  }
  
  /** Set callback for block interact (right-click) */
  setOnBlockInteract(callback: (x: number, y: number, z: number, type: BlockType) => void): void {
    this.onBlockInteract = callback;
  }

  /** Set callback for villager right-click (trading) */
  setOnVillagerInteract(callback: (entity: Entity) => void): void {
    this.onVillagerInteract = callback;
  }
  
  /** Set callback for inventory change */
  setOnInventoryChange(callback: () => void): void {
    this.onInventoryChange = callback;
  }
  
  /** Set callback for health change */
  setOnHealthChange(callback: (health: number) => void): void {
    this.onHealthChange = callback;
  }
  
  /** Set callback for hunger change */
  setOnHungerChange(callback: (hunger: number) => void): void {
    this.onHungerChange = callback;
  }
  
  /** Set callback for experience change */
  setOnExperienceChange(callback: (exp: number, level: number) => void): void {
    this.onExperienceChange = callback;
  }

  /** Set callback for killing a mob (type, drops, experience). */
  setOnMobKilled(callback: (type: number, drops: ItemStack[], experience: number) => void): void {
    this.onMobKilled = callback;
  }

  /** Set callback for hitting a mob. */
  setOnAttack(callback: (damage: number, killed: boolean, type: number) => void): void {
    this.onAttack = callback;
  }
  
  /** Set game mode */
  setGameMode(mode: GameMode): void {
    this.state.gamemode = mode;
    if (mode === GameMode.CREATIVE || mode === GameMode.SPECTATOR) {
      this.state.isFlying = true;
      this.state.health = this.state.maxHealth;
      this.state.hunger = this.state.maxHunger;
    } else {
      this.state.isFlying = false;
      this.state.velocity.y = 0;
    }
  }

  /** Set player position */
  setPosition(position: { x: number; y: number; z: number }): void {
    this.state.position = { ...position };
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.fallTracker.reset();
    this.snapCameraPosition(position);
  }
  
  /** Dispose */
  dispose(): void {
    document.removeEventListener('mousemove', this.onMouseMove.bind(this));
    document.removeEventListener('keydown', this.onKeyDown.bind(this));
    document.removeEventListener('keyup', this.onKeyUp.bind(this));
    document.removeEventListener('mousedown', this.onMouseDown.bind(this));
    document.removeEventListener('mouseup', this.onMouseUp.bind(this));
    document.removeEventListener('wheel', this.onWheel.bind(this));
  }
}
