# Reverse-engineering status

## Evidence available

- The web project is a TypeScript, Three.js, and Vite game named Stonewild. Its source and local logic tests are available in this repository.
- The neighboring `minecraft-assets-26.4.1/` folder is a local 26.4.1 resource/data pack. Its metadata identifies release `26.4.1` and resource pack version `104.0`.
- I did not find the matching Minecraft client JAR in the project or the usual local installation locations. The resource pack contains art and data files, but not the Java implementation. Findings below describe the web project and the supplied resources; they do not claim verified runtime parity with Minecraft.

## Web-game architecture observed in source

| Area | Current implementation | Evidence |
| --- | --- | --- |
| Runtime | Browser animation loop renders continuously; gameplay advances in bounded 50 ms simulation steps. | `src/main.ts` |
| World storage | 16×16 chunks split into 16×16×16 sections. Each section stores block IDs in a `Uint16Array`; chunk columns keep height and biome maps. | `src/world/chunk.ts`, `src/types/index.ts` |
| Terrain | Seeded custom simplex-style noise drives height, temperature, humidity, caves, ores, trees, and structures. | `src/world/generator.ts` |
| Player | First-person input, collision, mining, placement, combat, hunger, fall damage, and Creative movement are handled by one controller. | `src/player/controller.ts`, `src/player/fall.ts` |
| Rendering | The renderer culls hidden voxel faces, groups meshes by chunk section and render category, and has hand-built geometry for selected decorative blocks. | `src/rendering/renderer.ts` |
| Inventory and crafting | Inventory capacity and shaped-recipe matching are implemented in a shared crafting engine; recipe definitions are project data. | `src/crafting/engine.ts`, `src/main.ts` |
| Other systems | Separate modules implement weather, food, trading, enchanting, combat, mobs, Nether/End regions, and persistence. | `src/weather.ts`, `src/food.ts`, `src/trading.ts`, `src/enchanting.ts`, `src/entities/combat.ts`, `src/mobs.ts`, `src/world/nether.ts`, `src/world/end.ts`, `src/world/persistence.ts` |

## Main fidelity limits found

- Block IDs are a fixed project enum. A placed block does not carry the complete Minecraft block-state property set, so rotations, connections, age, powered state, and many model variants cannot be represented exactly.
- Terrain generation is an independent noise model, not Minecraft's seeded density and biome pipeline. The Nether and End are implemented as custom regions in the same coordinate space.
- Redstone is a simplified local signal relaxation over x/z positions. Mob behavior is a small custom spawn, wander, and chase system.
- Complex vanilla block models, entities, lighting rules, loot tables, and all survival edge cases are not fully implemented. Matching textures alone does not supply those algorithms.
- The app's own logic tests verify its current implementation. They are not a comparison against the Minecraft client.

## Resource-pack integration added

- Vite development routes point directly at the neighboring resource pack. The files stay in that folder and are not copied into `public/` or the production `dist/` directory.
- The voxel atlas now uses 88 mapped resource-pack textures. Animated PNGs currently show their first square frame; the chest's three atlas tiles still use the generated fallback.
- Inventory icons use local item textures where available. The shield keeps its generated icon because the pack builds that item from layered assets.
- Eleven HUD sprites load from the pack, including the crosshair, hotbar, hearts, food, and experience bar.
- Sound effects resolve through the pack's `sounds.json` and load lazily. The route serves sound effects but excludes the music and record folders. Procedural sounds remain the fallback.
- Production builds continue to use generated textures, icons, and sound effects because the local pack is not bundled.

## Verification performed

- `npm run build` succeeds.
- `npm run test:logic` passes all 48 tests.
- Static checks found every mapped atlas, item, and HUD texture and all 22 selected sound-event file sets in the supplied pack.
- Local Vite requests returned PNG, JSON, and OGG content with the expected types.

## Remaining comparison evidence

To validate movement, block behavior, crafting, world generation, mobs, and timing against Minecraft 26.4.1, the next pass needs access to that matching client or an observable reference session. The resource folder alone can validate art and data mappings, not the client's executable logic.
