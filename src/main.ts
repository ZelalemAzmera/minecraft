import * as THREE from 'three';
import { WorldManager, WorldConfig } from './world/world';
import { BlockRenderer } from './rendering/renderer';
import { MobRenderer } from './rendering/entities';
import { PlayerController } from './player/controller';
import { createHUD, updateHUD, updateDebugOverlay, toggleDebugOverlay, addChatMessage, showDeathScreen, showPauseMenu, hidePauseMenu, closeSettingsPanel, PauseMenuSettings } from './ui/hud';
import { shouldPauseOnPointerUnlock, shouldIgnoreEscapeAfterUnlock } from './ui/pausePolicy';
import { InventoryUI } from './ui/inventory';
import { createBlockEntityUI, BlockEntityUI } from './ui/blockEntityUI';
import { TradingUI } from './ui/tradingUI';
import { EnchantingUI } from './ui/enchantingUI';
import { redstoneSim } from './redstone';
import { updateMobs, isNight } from './mobs';
import { HOSTILE_TYPES } from './entities/combat';
import { PlayerState, GameMode, BlockType, Vec3, ItemStack, FaceDirection, ChunkPos, Entity } from './types';
import { parseWorldSave, serializeWorldSave, SAVE_STORAGE_KEY, WorldSave } from './world/persistence';
import { ParticleSystem } from './rendering/particles';
import { playSfx } from './audio';
import { initialWeather, advanceWeather, weatherSkyFactor, WeatherState } from './weather';
import { getItemIconColor } from './ui/itemIcons';
import { NETHER_START, NETHER_LAVA_LEVEL, travelToPortal } from './world/nether';
import { END_CENTER_X, END_CENTER_Z, END_START, travelToEndPortal } from './world/end';
import { worldToChunkPos } from './world/chunk';
import { getBlockDefinition, isSolidBlock } from './world/blocks';
import { inject } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';

// Vercel Web Analytics + Speed Insights. Only enable on real Vercel hosts:
// the SDKs probe endpoints (e.g. POST /speed-insights/vitals) that do not
// exist on localhost or in the CDP test harness, and their failures surface
// as console errors that break the scenario gates.
const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
if (hostname.endsWith('.vercel.app')) {
  inject();
  injectSpeedInsights();
}

const SIMULATION_STEP = 1 / 20;
const MAX_SIMULATION_STEPS = 5;
const AUTOSAVE_INTERVAL_MS = 15000;

/** Game class - main entry point */
export class Game {
  private canvas!: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  
  private world!: WorldManager;
  private blockRenderer!: BlockRenderer;
  private mobRenderer!: MobRenderer;
  private player!: PlayerController;
  private redstoneTimer: number = 0;
  private simulationAccumulator: number = 0;
  
  private hudContainer!: HTMLElement;
  private inventoryUI: InventoryUI | null = null;
private blockEntityUI: BlockEntityUI | null = null;
private blockEntityOpen: boolean = false;
  
  private clock!: THREE.Clock;
  private lastTime: number = 0;
  private fps: number = 60;
  private frameCount: number = 0;
  private fpsUpdateTime: number = 0;
  
  // State
  private isRunning: boolean = false;
  private isPaused: boolean = false;
  private debugMode: boolean = false;
  private inventoryOpen: boolean = false;
  // Pointer-lock / pause bookkeeping. Browsers consume Escape to release
  // pointer lock, so losing the lock unexpectedly is treated as pressing Esc.
  private everHadPointerLock: boolean = false;
  private expectedPointerUnlock: boolean = false;
  private expectedPointerUnlockTimer: number | null = null;
  private lastUnlockPauseAt: number = 0;
  private deathScreenOpen: boolean = false;
  private spawnPosition: Vec3 = { x: 0, y: 80, z: 0 };
  /** Bed spawn point (slice 1.4): set by sleeping, persisted in the save. */
  private playerSpawnPoint: Vec3 | null = null;

  // Persistence
  private seed: number = 0;
  private loadedSave: WorldSave | null = null;
  private worldReady: boolean = false;
  private lastAutosaveAt: number = 0;

  // Polish: particles, weather and sound
  private particles!: ParticleSystem;
  private weather: WeatherState = initialWeather();
  private rainParticleTimer: number = 0;

  // Dimension portal travel
  private portalCooldown: number = 0;
  // The player must step out of a portal before it can trigger again, so
  // arriving inside a portal never ping-pongs straight back.
  private portalArmed: boolean = true;
  private dragonSpawned: boolean = false;
  
  // Settings
  private settings = {
    renderDistance: 5,
    fov: 70,
    sensitivity: 1.0,
    vsync: true,
    fullscreen: false,
  };
  
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.loadStoredSettings();
    
    this.initThreeJS();
    this.initWorld();
    this.initRenderer();
    this.initPlayer();
    this.initHUD();
    this.initEventListeners();
    
    this.start();
  }

  /** Load persisted options (FOV, mouse sensitivity, render distance). */
  private loadStoredSettings(): void {
    try {
      const raw = localStorage.getItem('minecraft-replica-settings');
      if (!raw) return;
      const stored = JSON.parse(raw) as Partial<PauseMenuSettings>;
      if (Number.isFinite(stored.fov)) this.settings.fov = Math.max(50, Math.min(110, Math.round(stored.fov!)));
      if (Number.isFinite(stored.sensitivity)) this.settings.sensitivity = Math.max(0.25, Math.min(3, stored.sensitivity!));
      if (Number.isFinite(stored.renderDistance)) this.settings.renderDistance = Math.max(2, Math.min(8, Math.round(stored.renderDistance!)));
    } catch { /* storage unavailable (private mode / embedded) */ }
  }

  private saveStoredSettings(): void {
    try {
      localStorage.setItem('minecraft-replica-settings', JSON.stringify({
        fov: this.settings.fov,
        sensitivity: this.settings.sensitivity,
        renderDistance: this.settings.renderDistance,
      }));
    } catch { /* storage unavailable */ }
  }

  /** Apply changed options immediately and persist them. */
  private applySettings(patch: Partial<typeof this.settings> & Partial<PauseMenuSettings>): void {
    if ('fov' in patch && Number.isFinite(patch.fov)) {
      this.settings.fov = Math.max(50, Math.min(110, Math.round(patch.fov!)));
      this.camera.fov = this.settings.fov;
      this.camera.updateProjectionMatrix();
    }
    if ('sensitivity' in patch && Number.isFinite(patch.sensitivity)) {
      this.settings.sensitivity = Math.max(0.25, Math.min(3, patch.sensitivity!));
      this.player.setSensitivity(this.settings.sensitivity);
    }
    if ('renderDistance' in patch && Number.isFinite(patch.renderDistance)) {
      this.settings.renderDistance = this.world.setRenderDistance(patch.renderDistance!);
    }
    if ('fullscreen' in patch && patch.fullscreen !== undefined) {
      const wantFullscreen = !!patch.fullscreen;
      const isFullscreen = document.fullscreenElement === this.canvas;
      if (wantFullscreen !== isFullscreen) this.toggleFullscreen();
    }
    this.saveStoredSettings();
  }
  
  /** Initialize Three.js */
  private initThreeJS(): void {
    // Let the browser choose the GPU first. A forced high-performance adapter
    // can fail on laptops, remote desktops and browsers with hybrid graphics.
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'default',
      });
    } catch (defaultError) {
      // Some browser/driver combinations expose only the low-power adapter.
      try {
        this.renderer = new THREE.WebGLRenderer({
          canvas: this.canvas,
          antialias: false,
          alpha: false,
          powerPreference: 'low-power',
        });
      } catch {
        throw defaultError;
      }
    }
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = false; // Disable for performance
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    
    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb); // Sky blue
    this.scene.fog = new THREE.Fog(0x87ceeb, 10, 256);
    
    // Camera
    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      window.innerWidth / window.innerHeight,
      0.05, // Near
      512   // Far
    );
    
    // Lighting
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.2);
    sunLight.position.set(100, 200, 100);
    sunLight.castShadow = false;
    this.scene.add(sunLight);
    
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    this.scene.add(ambientLight);
    
    // Moon light (for night)
    const moonLight = new THREE.DirectionalLight(0xaaaaee, 0.1);
    moonLight.position.set(-100, 150, -100);
    this.scene.add(moonLight);
    
    // Store lights for time updates
    (this.scene as any).sunLight = sunLight;
    (this.scene as any).moonLight = moonLight;
  }
  
  /** Initialize world, auto-loading a stored save unless `?fresh=1` was requested. */
  private initWorld(): void {
    const params = new URLSearchParams(window.location.search);
    const seedParam = params.get('seed');
    const fresh = params.get('fresh') === '1';
    let save: WorldSave | null = null;
    if (!fresh) {
      try {
        save = parseWorldSave(localStorage.getItem(SAVE_STORAGE_KEY));
      } catch { save = null; }
    }
    let seed: number;
    if (seedParam !== null && Number.isFinite(Number(seedParam))) {
      seed = Number(seedParam);
      // An explicit different seed never loads an unrelated save.
      if (save && save.seed !== seed) save = null;
    } else if (save) {
      seed = save.seed;
    } else {
      seed = Date.now();
    }
    this.seed = seed;
    const config: Partial<WorldConfig> = {
      seed,
      renderDistance: this.settings.renderDistance,
      simulationDistance: 4,
      generateStructures: true,
    };
    
    this.world = new WorldManager(config);
    if (save) {
      this.loadedSave = save;
      this.world.loadSave(save);
      this.playerSpawnPoint = save.spawnPoint ?? null;
    } else {
      // Initial scenario configuration only; browser tests never mutate time at runtime.
      const timeParam = Number(params.get('time'));
      if (Number.isFinite(timeParam)) this.world.setTimeOfDay(Math.max(0, Math.min(23999, Math.floor(timeParam))));
    }
  }
  
  /** Initialize block renderer */
  private initRenderer(): void {
    this.blockRenderer = new BlockRenderer(this.scene, this.camera, this.renderer);
    this.mobRenderer = new MobRenderer(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.world.onChunkLifecycle((pos, loaded) => {
      if (!loaded) this.blockRenderer.removeChunk(pos);
      this.invalidateChunkAndNeighbors(pos);
    });
  }

  private invalidateChunkAndNeighbors(pos: ChunkPos): void {
    const chunks = (this.world as any).chunks as Map<string, any>;
    const offsets = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dx, dz] of offsets) {
      const chunk = chunks.get(`${pos.x + dx},${pos.z + dz}`);
      if (chunk) chunk.dirty = true;
    }
  }
  
  /** Initialize player controller */
  private initPlayer(): void {
    const params = new URLSearchParams(window.location.search);
    const loadoutMode = params.get('loadout') ?? 'none';
    // Initial scenario parameter for the food test: starts hungry, never mutated at runtime.
    const hungerParam = Number(params.get('hunger'));
    const initialState = params.has('hunger') && Number.isFinite(hungerParam)
      ? { hunger: Math.max(0, Math.min(20, Math.floor(hungerParam))), saturation: 0 }
      : undefined;
    this.player = new PlayerController(this.world, this.camera, this.renderer, initialState, loadoutMode);
    this.player.setSensitivity(this.settings.sensitivity);
    
    // Set up callbacks
    this.player.setOnBlockBreak((x, y, z, drops) => {
      const color = drops.length > 0 ? getItemIconColor(drops[0].type) : '#c8c8c8';
      this.particles.spawnBurst(x + 0.5, y + 0.5, z + 0.5, color);
      addChatMessage(this.hudContainer, `Broke block at ${x}, ${y}, ${z}`, 'system');
    });
    
    this.player.setOnBlockPlace((x, y, z, type) => {
      // Block placed
    });
    
    this.player.setOnBlockInteract((x, y, z, type) => {
      if (type === BlockType.BED) {
        this.trySleep(x, y, z);
        return;
      }
      if (type === BlockType.OAK_DOOR) {
        this.toggleDoor(x, y, z);
        return;
      }
      this.openBlockEntityUI(type, x, y, z);
    });

    this.player.setOnVillagerInteract((entity) => {
      this.openTradingUI(entity);
    });
    
    this.player.setOnInventoryChange(() => {
      this.updateHUD();
    });
    
    this.player.setOnHealthChange((health) => {
      this.updateHUD();
      if (health <= 0 && !this.deathScreenOpen) {
        this.deathScreenOpen = true;
        this.onDeath();
      }
    });
    
    this.player.setOnHungerChange((hunger) => {
      this.updateHUD();
    });
    
    this.player.setOnOxygenChange((_oxygen) => {
      this.updateHUD();
    });
    
    this.player.setOnExperienceChange((exp, level) => {
      this.updateHUD();
    });

    this.player.setOnToolBroke((itemName) => {
      addChatMessage(this.hudContainer, itemName + ' broke!', 'system');
    });

    this.player.setOnMobKilled((type, drops, experience) => {
      const names: Record<number, string> = {
        1: 'Zombie', 2: 'Skeleton', 3: 'Creeper', 4: 'Spider', 5: 'Enderman',
        6: 'Cow', 7: 'Pig', 8: 'Sheep', 9: 'Chicken', 10: 'Villager',
        28: 'Wither Skeleton', 29: 'Blaze', 30: 'Magma Cube', 32: 'Ghast',
        33: 'Ender Dragon',
      };
      const dropped = drops.map(d => `${d.count}x ${d.type}`).join(', ');
      addChatMessage(this.hudContainer, `Killed ${names[type] ?? 'mob'}${dropped ? ` (+${dropped}, +${experience} XP)` : ''}`, 'system');
    });
  }
  
  /** Initialize HUD */
  private initHUD(): void {
    this.hudContainer = createHUD();
    document.body.appendChild(this.hudContainer);
    
    // Initial HUD update
    this.updateHUD();
  }
  
  /** Initialize event listeners */
  private initEventListeners(): void {
    // Window resize
    window.addEventListener('resize', () => this.onResize());
    
    // Fullscreen
    document.addEventListener('fullscreenchange', () => {
      this.settings.fullscreen = document.fullscreenElement === this.canvas;
    });
    
    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Ignore typing in text fields, but keep Escape working while a menu
      // slider/button has focus.
      const textEntry = e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button'].includes(e.target.type));
      if (textEntry) return;
      
      switch (e.key) {
        case 'Escape':
          if (this.blockEntityOpen) {
            this.closeBlockEntityUI();
          } else if (this.inventoryOpen) {
            this.closeInventory();
          } else if (this.isPaused && closeSettingsPanel(this.hudContainer)) {
            // Esc on the settings page returns to the main pause page.
          } else if (shouldIgnoreEscapeAfterUnlock(performance.now(), this.lastUnlockPauseAt)) {
            // Same key press that just released pointer lock; the menu was
            // already opened by the pointer-lock handler.
          } else {
            this.togglePause();
          }
          break;
        case 'e':
        case 'E':
          if (!this.isPaused) {
            if (this.blockEntityOpen) this.closeBlockEntityUI();
            else this.toggleInventory();
          }
          break;
        case 'f3':
        case 'F3':
          this.debugMode = !this.debugMode;
          toggleDebugOverlay(this.hudContainer, this.debugMode);
          break;
        case 'f11':
        case 'F11':
          e.preventDefault();
          this.toggleFullscreen();
          break;
        case 'g':
        case 'G':
          if (!e.repeat && !this.isPaused) {
            const nextMode = this.player.getState().gamemode === GameMode.CREATIVE ? GameMode.SURVIVAL : GameMode.CREATIVE;
            this.player.setGameMode(nextMode);
            addChatMessage(this.hudContainer, `Mode: ${nextMode === GameMode.CREATIVE ? 'Creative' : 'Survival'}`, 'system');
            this.updateHUD();
          }
          break;
        case '1': case '2': case '3': case '4': case '5':
        case '6': case '7': case '8': case '9':
          // Hotbar selection handled by player controller
          break;
      }
    });
    
    // Prevent context menu
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Track pointer lock: the browser consumes the first Escape press to
    // release the mouse, so an unexpected unlock opens the pause menu.
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (locked) {
        this.everHadPointerLock = true;
        this.expectedPointerUnlock = false;
        if (this.worldReady) document.getElementById('play-hint')?.classList.add('hidden');
        return;
      }
      const expected = this.expectedPointerUnlock;
      this.expectedPointerUnlock = false;
      if (this.expectedPointerUnlockTimer !== null) {
        window.clearTimeout(this.expectedPointerUnlockTimer);
        this.expectedPointerUnlockTimer = null;
      }
      if (expected) return;
      if (shouldPauseOnPointerUnlock({
        everLocked: this.everHadPointerLock,
        expected,
        isPaused: this.isPaused,
        uiOpen: this.inventoryOpen || this.blockEntityOpen,
        isRunning: this.isRunning,
      })) {
        this.lastUnlockPauseAt = performance.now();
        this.togglePause();
      }
    });

    // Persist the world when the tab is hidden, reloaded or closed.
    window.addEventListener('beforeunload', () => { this.saveGame(); });
    window.addEventListener('pagehide', () => { this.saveGame(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.saveGame();
    });
  }
  
  /** Start game loop */
  private start(): void {
    this.isRunning = true;
    showStartupHint('Loading world…', 'Preparing nearby terrain');
    // Pointer lock can be denied in embedded browsers. Keep a click-to-focus
    // path available there, but do not let an early click hide the loading UI.
    this.canvas.addEventListener('click', () => {
      if (this.worldReady) document.getElementById('play-hint')?.classList.add('hidden');
    });
    
    // Initialize world asynchronously
    this.world.initialize().then(() => {
      this.clock = new THREE.Clock();
      this.clock.start();
      
      // World spawn is always the original generated spawn (used for respawns);
      // a loaded save restores the player's own position and stats instead.
      this.spawnPosition = this.world.getSpawnPosition();
      const savedPlayer = this.loadedSave?.player ?? null;
      if (savedPlayer) {
        this.player.applySavedState(savedPlayer);
        if (this.loadedSave) {
          this.weather.raining = this.loadedSave.raining;
          this.weather.thundering = this.loadedSave.thundering;
        }
      } else {
        this.player.setPosition(this.world.getPlayerPosition());
      }
      this.world.setPlayerPosition(this.player.getState().position);
      this.worldReady = true;
      this.lastAutosaveAt = performance.now();
      this.updateHUD();
      if (document.pointerLockElement === this.canvas) {
        document.getElementById('play-hint')?.classList.add('hidden');
      } else {
        showStartupHint('Click to play', '', true);
      }
      
      // Force first frame to have small deltaTime
      this.clock.getDelta(); // Reset deltaTime
      
      this.animate();
    }).catch(err => {
      console.error('World initialization failed:', err);
      showStartupHint('World failed to load', 'Reload the page to try again');
    });
  }
  
  /** Main animation loop */
  private animate = (): void => {
    if (!this.isRunning) return;
    
    requestAnimationFrame(this.animate);
    
    const deltaTime = Math.min(this.clock.getDelta(), 0.1); // Cap at 100ms to avoid huge physics steps
    const elapsedTime = this.clock.getElapsedTime();
    
    // Calculate FPS
    this.frameCount++;
    if (elapsedTime - this.fpsUpdateTime >= 1) {
      this.fps = this.frameCount;
      this.frameCount = 0;
      this.fpsUpdateTime = elapsedTime;
    }
    
    const uiOpen = this.inventoryOpen || this.blockEntityOpen;
    if (!this.isPaused) {
      this.simulationAccumulator = Math.min(this.simulationAccumulator + deltaTime, SIMULATION_STEP * MAX_SIMULATION_STEPS);
      let steps = 0;
      while (this.simulationAccumulator >= SIMULATION_STEP && steps < MAX_SIMULATION_STEPS) {
        this.simulate(SIMULATION_STEP, !uiOpen);
        this.simulationAccumulator -= SIMULATION_STEP;
        steps++;
      }
    } else {
      this.simulationAccumulator = 0;
    }

    // Autosave while playing (pausing and unloading also save explicitly).
    if (this.worldReady && !this.isPaused && performance.now() - this.lastAutosaveAt >= AUTOSAVE_INTERVAL_MS) {
      this.lastAutosaveAt = performance.now();
      this.saveGame();
    }
    
    // Keep an open block-entity UI (e.g. furnace progress) live between ticks.
    if (this.blockEntityUI) this.blockEntityUI.update();

    // Physics runs at a fixed 20 Hz. Blend the camera toward the next tick so
    // movement and walk bobbing stay smooth at the browser's render rate.
    this.player.interpolateCamera(this.isPaused || uiOpen
      ? 1
      : this.simulationAccumulator / SIMULATION_STEP);
    
    // Render block meshes
    this.blockRenderer.render(elapsedTime);
    
    // Render scene
    this.renderer.render(this.scene, this.camera);
    
    // Update HUD
    this.updateHUD(elapsedTime);
    
    // Update debug overlay
    if (this.debugMode) {
      updateDebugOverlay(this.player.getState(), {
        chunksLoaded: this.world.getLoadedChunkCount(),
        drawCalls: this.blockRenderer.stats.drawCalls,
        triangles: this.blockRenderer.stats.triangles,
        fps: this.fps,
        msPerFrame: deltaTime * 1000,
      }, this.hudContainer);
    }
  };
  
  /** Advance gameplay by one deterministic 50 ms simulation tick. */
  private simulate(deltaTime: number, playerActive: boolean = true): void {
    // World keeps ticking while an inventory/furnace UI is open so furnaces can
    // smelt; player movement and hostile mobs pause while the UI is up.
    if (playerActive) {
      this.player.update(deltaTime);
      this.updateBlockHighlight();
    }
    this.world.update(deltaTime);
    this.checkPortalTravel(deltaTime);

    // Weather cycles independently of the day/night clock.
    this.weather = advanceWeather(this.weather, deltaTime, Math.random);
    this.world.setRaining(this.weather.raining);
    this.world.setThundering(this.weather.thundering);
    if (this.weather.raining) {
      this.rainParticleTimer += deltaTime;
      if (this.rainParticleTimer >= 0.6) {
        this.rainParticleTimer = 0;
        const p = this.player.getState().position;
        this.particles.spawnRain(p.x, p.y, p.z, 30);
      }
    }
    this.particles.update(deltaTime);

    this.redstoneTimer += deltaTime;
    if (this.redstoneTimer >= 0.25) {
      redstoneSim.update(this.world);
      this.redstoneTimer = 0;
    }

    if (playerActive) {
      updateMobs(this.world, {
        getPlayerPosition: () => this.player.getState().position,
        damagePlayer: (amount: number, source?: number) => this.player.damage(amount, source !== undefined ? `mob:${source}` : undefined),
      }, deltaTime);
    }
    this.mobRenderer.update(this.world.getEntities());
    this.updateChunkMeshes();
    this.updateSky();
  }

  /** Teleport the player between dimensions via portal blocks. */
  private checkPortalTravel(deltaTime: number): void {
    this.portalCooldown = Math.max(0, this.portalCooldown - deltaTime);
    const state = this.player.getState();
    const pos = state.position;
    const fx = Math.floor(pos.x);
    const fy = Math.floor(pos.y);
    const fz = Math.floor(pos.z);
    const feetBlock = this.world.getBlock(fx, fy, fz);
    const feetIsPortal = feetBlock === BlockType.NETHER_PORTAL || feetBlock === BlockType.END_PORTAL;
    if (!feetIsPortal) {
      // Stepping out re-arms the portal for the next trip.
      this.portalArmed = true;
      return;
    }
    if (!this.portalArmed || this.portalCooldown > 0) return;
    if (this.inventoryOpen || this.blockEntityOpen || this.deathScreenOpen) return;
    if (state.health <= 0) return;

    const inNether = this.world.isNetherArea(pos.x);
    const inEnd = this.world.isEndArea(pos.x);
    const usingEndPortal = feetBlock === BlockType.END_PORTAL;

    let destX: number;
    let destZ: number;
    let surfaceY: number;
    let destination: 'overworld' | 'nether' | 'end';
    if (usingEndPortal) {
      if (inEnd) {
        // End -> Overworld uses the 1:32 coordinate ratio.
        destX = (fx - END_CENTER_X) * 32;
        destZ = fz * 32;
        destination = 'overworld';
        surfaceY = this.world.getSurfaceY(destX, destZ);
      } else {
        // Overworld -> End: land on the island (never in the void). Rounded so
        // negative Overworld coordinates map onto the island too.
        destX = END_CENTER_X + Math.round(fx / 32);
        destZ = Math.round(fz / 32);
        destination = 'end';
        surfaceY = this.world.getEndSurfaceY(destX, destZ);
        if (surfaceY < 0) {
          destX = END_CENTER_X;
          destZ = END_CENTER_Z;
          surfaceY = this.world.getEndSurfaceY(destX, destZ);
        }
      }
    } else if (inNether) {
      // Nether -> Overworld uses the 1:8 coordinate ratio (matching the offset
      // applied when travelling into the Nether).
      destX = (fx - NETHER_START - 2048) * 8;
      destZ = fz * 8;
      destination = 'overworld';
      surfaceY = this.world.getSurfaceY(destX, destZ);
    } else {
      // Offset the 1:8 mapping so negative Overworld coordinates still land
      // inside the Nether band (and round-trip back near home).
      destX = Math.min(NETHER_START + 2048 + Math.floor(fx / 8), END_START - 512);
      destZ = Math.floor(fz / 8);
      destination = 'nether';
      // Never drop the arrival platform into a lava lake.
      surfaceY = Math.max(this.world.getNetherSurfaceY(destX, destZ), NETHER_LAVA_LEVEL + 4);
    }

    // Generate the destination chunk so portal search/build sees real terrain.
    this.world.getChunk(worldToChunkPos(destX, destZ));
    const result = usingEndPortal || destination === 'end'
      ? travelToEndPortal(this.world, destX, destZ, Math.max(surfaceY, 1))
      : travelToPortal(this.world, destX, destZ, surfaceY, 'z');
    if (destination === 'nether' && result.built) {
      // Lay a netherrack apron around a freshly built arrival portal so the
      // player can step off without falling into lava or the void.
      const { x: pcx, z: pcz, groundY } = result.centre;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const b = this.world.getBlock(pcx + dx, groundY, pcz + dz);
          if (b === BlockType.AIR || b === BlockType.LAVA) {
            this.world.setBlock(pcx + dx, groundY, pcz + dz, BlockType.NETHERRACK);
          }
        }
      }
    }
    this.player.setPosition(result.standAt);
    this.world.setPlayerPosition(this.player.getState().position);
    this.portalCooldown = 2.5;
    this.portalArmed = false;
    playSfx('portal');

    if (destination === 'end' && !this.dragonSpawned) {
      this.dragonSpawned = true;
      const dragonSurface = this.world.getEndSurfaceY(destX, destZ);
      this.world.spawnEntity({
        type: 33, // EntityType.ENDER_DRAGON
        position: { x: destX + 0.5, y: Math.max(dragonSurface, 40) + 18, z: destZ + 20.5 },
        velocity: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        health: 200,
        maxHealth: 200,
        onGround: false,
        age: 0,
        data: { attackTimer: 0, hurtTime: 0 },
      });
      addChatMessage(this.hudContainer, 'The Ender Dragon spreads its wings...', 'system');
    }
    addChatMessage(this.hudContainer,
      destination === 'end' ? 'Entered The End.'
        : destination === 'nether' ? 'Entered the Nether.'
          : 'Returned to the Overworld.',
      'system');
  }

  /** Outline the block the player is actually aiming at. */
  private updateBlockHighlight(): void {
    const position = this.player.getState().position;
    const origin = new THREE.Vector3(position.x, position.y + 1.62, position.z);
    const direction = new THREE.Vector3();
    this.camera.getWorldDirection(direction);
    const hit = this.world.raycast(origin, direction, 5);
    if (hit) this.blockRenderer.showHighlight(hit, hit.face as FaceDirection);
    else this.blockRenderer.hideHighlight();

    const selected = this.player.getSelectedItem();
    const definition = selected ? getBlockDefinition(selected.type as BlockType) : undefined;
    const placement = selected && definition?.solid ? this.world.getPlacePosition(origin, direction, 5) : null;
    if (placement && !isSolidBlock(this.world.getBlock(placement.x, placement.y, placement.z))) {
      this.blockRenderer.showPlacementPreview(placement);
    } else {
      this.blockRenderer.hidePlacementPreview();
    }
  }

  /** Update chunk meshes */
  private updateChunkMeshes(): void {
    // Get loaded chunks and update their meshes
    // In a real implementation, this would be more efficient
    // For now, update all loaded chunks
    const chunks = (this.world as any).chunks as Map<string, any>;
    if (chunks) {
      for (const chunk of chunks.values()) {
        // Check if chunk or any section is meshDirty
        let needsUpdate = chunk.dirty;
        if (!needsUpdate && chunk.sections) {
          for (const section of chunk.sections) {
            if (section && section.meshDirty) {
              needsUpdate = true;
              break;
            }
          }
        }
        if (needsUpdate) {
          this.blockRenderer.updateChunk(chunk, this.world);
          // Mark sections as no longer meshDirty after update
          if (chunk.sections) {
            for (const section of chunk.sections) {
              if (section) section.meshDirty = false;
            }
          }
          chunk.dirty = false;
        }
      }
    }
  }
  
  /** Update sky and lighting based on time */
  private updateSky(): void {
    const timeOfDay = this.world.getTimeOfDay();
    const dayProgress = timeOfDay / 24000;
    
    // Sun position
    // Minecraft time: 0 sunrise, 6000 noon, 12000 sunset, 18000 midnight.
    const sunAngle = dayProgress * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    
    const sunLight = (this.scene as any).sunLight;
    const moonLight = (this.scene as any).moonLight;
    
    if (sunLight) {
      sunLight.position.set(sunX * 100, sunHeight * 200, 100);
      sunLight.intensity = Math.max(0, sunHeight) * 1.2 + 0.1;
      sunLight.color.setHSL(0.1, 0.5, 0.5 + Math.max(0, sunHeight) * 0.3);
    }
    
    if (moonLight) {
      moonLight.position.set(-sunX * 100, -sunHeight * 150, -100);
      moonLight.intensity = Math.max(0, -sunHeight) * 0.2 + 0.05;
    }
    
    // Sky color
    const skyColor = new THREE.Color();
    if (sunHeight > 0.2) {
      // Day
      skyColor.setHSL(0.55, 0.7, 0.7 + sunHeight * 0.2);
    } else if (sunHeight > -0.2) {
      // Sunset/sunrise
      const t = (sunHeight + 0.2) / 0.4;
      skyColor.setHSL(0.05, 0.8, 0.4 + t * 0.3);
    } else {
      // Night
      skyColor.setHSL(0.65, 0.3, 0.1);
    }
    
    // Storms darken the sky and dim the sun/moon.
    const weatherFactor = weatherSkyFactor(this.weather);
    if (sunLight) sunLight.intensity *= weatherFactor;
    if (moonLight) moonLight.intensity *= weatherFactor;
    if (this.weather.raining) {
      skyColor.lerp(new THREE.Color(this.weather.thundering ? 0x4a5058 : 0x6a7078), 0.5);
    }

    this.scene.background = skyColor;
    if (this.scene.fog) {
      this.scene.fog.color = skyColor;
    }
  }
  
  /** Update HUD */
  private updateHUD(elapsedTime?: number): void {
    updateHUD(this.player.getState(), this.hudContainer);
  }
  
  /** Toggle pause menu */
  private togglePause(): void {
    this.isPaused = !this.isPaused;
    this.player.clearAllInput();
    
    if (this.isPaused) {
      this.saveGame();
      showPauseMenu(this.hudContainer, {
        onResume: () => this.togglePause(),
        onQuit: () => this.quitToTitle(),
        settings: {
          fov: this.settings.fov,
          sensitivity: this.settings.sensitivity,
          renderDistance: this.settings.renderDistance,
          fullscreen: this.settings.fullscreen,
        },
        onSettingsChange: (patch) => this.applySettings(patch),
      });
      this.exitPointerLockIntentionally();
    } else {
      this.lastUnlockPauseAt = 0;
      hidePauseMenu(this.hudContainer);
      this.canvas.focus({ preventScroll: true });
      this.requestPointerLock();
    }
  }

  /** Ask the browser for pointer lock; embedded browsers may reject it. */
  private requestPointerLock(): void {
    try {
      const request = this.canvas.requestPointerLock();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch { /* embedded fallback: right-drag mouse look */ }
  }

  /** Leave pointer lock because the game itself is opening a UI or pausing. */
  private exitPointerLockIntentionally(): void {
    if (document.pointerLockElement !== this.canvas) return;
    this.expectedPointerUnlock = true;
    if (this.expectedPointerUnlockTimer !== null) window.clearTimeout(this.expectedPointerUnlockTimer);
    // Safety net in case no pointerlockchange event is delivered for our request.
    this.expectedPointerUnlockTimer = window.setTimeout(() => {
      this.expectedPointerUnlock = false;
      this.expectedPointerUnlockTimer = null;
    }, 500);
    document.exitPointerLock();
  }
  
  /** Toggle inventory */
  private toggleInventory(): void {
    if (this.inventoryOpen) {
      this.closeInventory();
    } else {
      this.openInventory();
    }
  }
  
  /** Open inventory */
  private openInventory(): void {
    this.player.clearTransientInput();
    this.inventoryOpen = true;
    this.inventoryUI = new InventoryUI(this.player.getState().inventory, this.player.getState().armor);
    this.inventoryUI.setOnClose(() => {
      this.inventoryOpen = false;
      this.inventoryUI = null;
      this.canvas.focus({ preventScroll: true });
    });
    this.inventoryUI.setOnChange(() => {
      this.updateHUD();
    });
    this.exitPointerLockIntentionally();
  }
  
  /** Close inventory */
  private closeInventory(): void {
    if (this.inventoryUI) {
      this.inventoryUI.close();
      this.inventoryUI = null;
    }
    this.inventoryOpen = false;
    this.player.clearTransientInput();
    // Return keyboard and right-drag mouse-look focus to the game canvas when
    // the UI closes by keyboard, without requiring an extra click.
    this.canvas.focus({ preventScroll: true });
    this.requestPointerLock();
  }

  /** Open block entity UI (chest, furnace, crafting table, enchanting table) */
  private openBlockEntityUI(blockType: BlockType, x: number, y: number, z: number): void {
    if (this.blockEntityOpen) return;
    
    // Enchanting table has a special UI
    if (blockType === BlockType.ENCHANTING_TABLE) {
      this.openEnchantingUI(x, y, z);
      return;
    }
    
    const blockEntity = this.world.getBlockEntity(x, y, z);
    if (!blockEntity) return;
    
    // Initialize inventory if needed
    if (!blockEntity.data.inventory) {
      let size = 0;
      switch (blockType) {
        case BlockType.CHEST:
          size = 27;
          break;
        case BlockType.FURNACE:
          size = 3;
          break;
        case BlockType.CRAFTING_TABLE:
          size = 9;
          break;
        default:
          return;
      }
      blockEntity.data.inventory = new Array(size).fill(null);
    }
    
    this.player.clearTransientInput();
    this.blockEntityOpen = true;
    this.blockEntityUI = createBlockEntityUI(blockEntity, this.player.getState().inventory);
    
    if (!this.blockEntityUI) return;
    
    this.blockEntityUI.setOnClose(() => {
      this.blockEntityOpen = false;
      this.blockEntityUI = null;
      this.canvas.focus({ preventScroll: true });
      this.requestPointerLock();
    });
    this.blockEntityUI.setOnChange(() => {
      this.updateHUD();
    });
    this.exitPointerLockIntentionally();
  }
  
  /** Open enchanting table UI */
  private openEnchantingUI(x: number, y: number, z: number): void {
    this.player.clearTransientInput();
    this.blockEntityOpen = true;
    const playerState = this.player.getState();
    const enchantingUI = new EnchantingUI(playerState.inventory, this.world, x, y, z, playerState.level);
    enchantingUI.setOnClose(() => {
      this.blockEntityOpen = false;
      this.canvas.focus({ preventScroll: true });
      this.requestPointerLock();
    });
    enchantingUI.setOnChange(() => {
      this.updateHUD();
    });
    this.exitPointerLockIntentionally();
  }
  
  /** Close block entity UI */
  private closeBlockEntityUI(): void {
    if (this.blockEntityUI) {
      this.blockEntityUI.close();
      this.blockEntityUI = null;
    }
    this.blockEntityOpen = false;
    this.player.clearTransientInput();
    this.canvas.focus({ preventScroll: true });
    this.requestPointerLock();
  }
  
  /** Open villager trading UI */
  private openTradingUI(entity: Entity): void {
    if (this.blockEntityOpen || this.inventoryOpen || this.deathScreenOpen) return;
    this.player.clearTransientInput();
    this.blockEntityOpen = true; // reuse the same lock-out flag
    const tradingUI = new TradingUI(entity, this.player.getState().inventory);
    tradingUI.setOnClose(() => {
      this.blockEntityOpen = false;
      this.canvas.focus({ preventScroll: true });
      this.requestPointerLock();
    });
    tradingUI.setOnChange(() => {
      this.updateHUD();
    });
    tradingUI.setOnTrade((output, xp) => {
      this.player.addExperience(xp);
    });
    this.exitPointerLockIntentionally();
  }
  
  /** Handle player death */
  private onDeath(): void {
    this.player.clearAllInput();
    this.exitPointerLockIntentionally();
    showDeathScreen(this.hudContainer, () => {
      this.deathScreenOpen = false;
      // A bed spawn point (slice 1.4) takes priority over the world spawn.
      this.player.respawn(this.playerSpawnPoint ?? this.spawnPosition);
      this.canvas.focus({ preventScroll: true });
      this.requestPointerLock();
      this.updateHUD();
    });
  }

  /** Toggle a door's open/closed state (slice 1.5). Open doors are passable
   *  and render as a thin panel; the state persists through saves. */
  private toggleDoor(x: number, y: number, z: number): void {
    const state = this.world.getBlockState(x, y, z) ?? { facing: 0 };
    state.open = !(state.open === true);
    this.world.setBlockState(x, y, z, state);
    playSfx('place');
  }

  /** Sleep in a bed: night only, no monsters nearby; sets the spawn point to
   *  the tile the player stood on and skips the world to morning. */
  private trySleep(x: number, y: number, z: number): void {
    void x; void y; void z; // The bed position itself is not part of the state.
    const timeOfDay = this.world.getTimeOfDay();
    if (!isNight(timeOfDay)) {
      addChatMessage(this.hudContainer, 'You can only sleep at night.', 'system');
      return;
    }
    const p = this.player.getState().position;
    const monstersNearby = this.world.getEntities().some(e =>
      HOSTILE_TYPES.has(e.type) &&
      Math.hypot(e.position.x - p.x, e.position.y - p.y, e.position.z - p.z) <= 12);
    if (monstersNearby) {
      addChatMessage(this.hudContainer, 'You may not rest now, there are monsters nearby.', 'system');
      return;
    }
    this.playerSpawnPoint = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    this.world.setTimeOfDay(2200); // Morning (daytime starts at 2000).
    addChatMessage(this.hudContainer, 'Sleep well - spawn point set!', 'system');
    this.saveGame(); // Persist immediately so the spawn survives a refresh.
  }
  
  /** Toggle fullscreen */
  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      this.canvas.requestFullscreen().catch(console.error);
    } else {
      document.exitFullscreen();
    }
  }
  
  /** Persist the world and player to localStorage. Returns true on success. */
  saveGame(): boolean {
    if (!this.worldReady) return false;
    try {
      const json = serializeWorldSave({
        seed: this.seed,
        savedAt: Date.now(),
        timeOfDay: this.world.getTimeOfDay(),
        dayTime: this.world.getDayTime(),
        moonPhase: this.world.getMoonPhase(),
        raining: this.world.isRaining(),
        thundering: this.world.isThundering(),
        edits: this.world.serializeEdits(),
        blockEntities: this.world.serializeBlockEntities(),
        player: this.player.serializeState(),
        spawnPoint: this.playerSpawnPoint,
        blockStates: this.world.serializeBlockStates(),
      });
      localStorage.setItem(SAVE_STORAGE_KEY, json);
      return true;
    } catch (err) {
      console.warn('Failed to save world:', err);
      return false;
    }
  }

  /** Save the world and quit to the title screen (reloads into the saved world). */
  private quitToTitle(): void {
    this.saveGame();
    const url = new URL(window.location.href);
    // Drop scenario-only parameters so the reload auto-loads the save.
    for (const key of ['fresh', 'loadout', 'time', 'hunger']) url.searchParams.delete(key);
    if (!url.searchParams.has('seed')) url.searchParams.set('seed', String(this.seed));
    this.stop();
    window.location.href = url.toString();
  }
  
  /** Handle window resize */
  private onResize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    
    this.renderer.setSize(width, height);
  }
  
  /** Stop game */
  stop(): void {
    this.isRunning = false;
    
    // Cleanup
    this.blockRenderer.dispose();
    this.mobRenderer.dispose();
    this.particles?.dispose();
    this.player.dispose();
    this.hudContainer.remove();
    
    if (this.inventoryUI) {
      this.inventoryUI.close();
    }
  }
  
  /** Get player state */
  getPlayerState() {
    return this.player.getState();
  }
  
  /** Get world */
  getWorld() {
    return this.world;
  }
}

/** Initialize game when DOM is ready */
let game: Game | null = null;

function showStartupHint(title: string, status: string, showControls = false): void {
  const hint = document.getElementById('play-hint');
  const titleElement = document.getElementById('play-hint-title');
  const statusElement = document.getElementById('play-hint-status');
  const controls = document.getElementById('play-controls') as HTMLElement | null;
  if (!hint || !titleElement || !statusElement || !controls) return;
  titleElement.textContent = title;
  statusElement.textContent = status;
  statusElement.hidden = !status;
  controls.hidden = !showControls;
  hint.classList.remove('hidden');
}

export function initGame(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  if (!canvas) {
    console.error('Canvas element not found');
    return;
  }
  
  try {
    game = new Game(canvas);
  } catch (error) {
    console.error('Game startup failed:', error);
    const detail = error instanceof Error ? error.message : String(error);
    if (/WebGLRenderer: Error creating WebGL context/i.test(detail)) {
      showStartupHint('WebGL is unavailable', 'Enable Chrome graphics acceleration, relaunch Chrome, then reload this page');
    } else {
      showStartupHint('Game could not start', detail.slice(0, 140) || 'Check the browser console');
    }
    return;
  }
  
  // Expose for debugging
  (window as any).game = game;
}

// Auto-init if not in module context
if (typeof window !== 'undefined' && document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initGame);
} else if (typeof window !== 'undefined') {
  initGame();
}
