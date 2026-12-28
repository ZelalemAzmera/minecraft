# Stonewild

Stonewild is an original, single-player voxel sandbox made with TypeScript, Three.js, and WebGL. Its terrain and game logic are implemented by this project. During local development, mapped block, item, and HUD textures plus sound effects load directly from the neighboring `../minecraft-assets-26.4.1/` resource folder. Vite serves those files without copying them into this repository or the production build. The production build keeps the generated texture, icon, and sound fallbacks.

## Run it

Install the build tools once, then start the local development server:

```sh
npm install
npm run dev
```

Open the local address printed by Vite. To make a static production build:

```sh
npm run build
npm run preview
```

The build is written to `dist/` and can be served by any static file server. The game uses browser WebGL, Web Audio, and local storage; it has no multiplayer or backend service. Directly opening the source `index.html` with `file://` is not supported because the TypeScript modules need Vite to bundle them.

## Controls

| Input | Action |
| --- | --- |
| Click the game | Capture the mouse and start playing |
| Mouse | Look around |
| WASD | Move |
| Space | Jump; rise while flying in Creative |
| Left Shift | Sprint |
| Left Control | Sneak |
| Left mouse | Mine blocks or attack a creature |
| Right mouse | Place a block or use the targeted object |
| Middle mouse | Copy the targeted block into the hotbar |
| 1–9 or mouse wheel | Select a hotbar slot |
| E | Open or close inventory and crafting |
| Q | Drop one item from the selected stack |
| G | Switch between Survival and Creative |
| F | Toggle flight while in Creative |
| F3 | Show or hide the performance and world overlay |
| F11 | Toggle fullscreen |
| Esc | Pause, resume, or close the current screen |

The pause menu has sliders for field of view, mouse sensitivity, and render distance. Inventory slots support drag and right-click actions. Use a crafting table for the 3×3 recipe grid; the player inventory has a 2×2 grid. Furnaces have input, fuel, and output slots.

## Included systems

- 16×16 terrain chunks with a 256-block vertical range, seeded procedural terrain, caves, trees, waterways, and biome surfaces.
- Plains, forest, taiga, swamp, desert, savanna, jungle, badlands, snowy, mountain, mushroom, ocean, river, and beach regions, plus Nether and End dimensions.
- Face-culled chunk-section meshes, a pixel texture atlas, directional face shading, translucent water and glass, and a target-block outline. Local development uses mapped Minecraft block textures when the neighboring resource folder is present; animated textures currently display their first frame.
- First-person movement, collision, jumping, sprinting, sneaking, mining progress, block placement preview, survival damage, hunger, and respawning.
- Survival and Creative modes, a 9-slot hotbar, a 36-slot inventory, original crafting recipes, tools, furnaces, item drops, and nearby item pickup.
- Passive and hostile creatures, villagers and trading, enchanting, redstone devices, portals, weather, and a day/night cycle.
- Autosaves and world edits in browser local storage, plus pause and display settings.
- Local Minecraft sound effects in development, with short Web Audio fallbacks after the first user gesture.

## Known limits

- Chunk faces are culled, but the mesh builder does not combine coplanar faces with greedy meshing and has no far-distance LOD. Render distance is adjustable from 2 to 8 chunks; frame rate depends on the browser, GPU, and selected distance.
- Water is translucent and slows the player, but it does not simulate flowing currents or animated surface waves.
- Dropped item entities are temporary and are not saved when the page closes. Inventory items and placed world edits are saved.
- Armor protection, third-person view, text chat, and console commands are not implemented. Mobile touch controls and multiplayer are also outside this desktop build.
- Some decorative and redstone blocks have simplified geometry and interactions. The core loop is intended to be mining, crafting, exploring, and building.

## Project layout

- `src/world/` — chunk storage, terrain generation, dimensions, and persistence
- `src/player/` — input, movement, collision, and block interaction
- `src/rendering/` — voxel meshes, entities, and particles
- `src/ui/` — HUD, inventory, crafting, trading, and block screens
- `src/audio.ts` — local sound effects and procedural browser fallback
