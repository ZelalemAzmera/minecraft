import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType, World } from '../../src/types';
import { WorldGenerator, Noise2D } from '../../src/world/generator';
import {
  NETHER_START, NETHER_CEILING, NETHER_LAVA_LEVEL, netherSurfaceHeight,
  fortressForCell, buildNetherPortal, findPortalNear, travelToPortal, hash2,
} from '../../src/world/nether';

/** Minimal in-memory World for portal construction tests. */
function mockWorld(initial: Array<{ x: number; y: number; z: number; type: BlockType }> = []): World & { blocks: Map<string, BlockType> } {
  const blocks = new Map<string, BlockType>();
  for (const b of initial) blocks.set(`${b.x},${b.y},${b.z}`, b.type);
  return {
    blocks,
    getBlock(x: number, y: number, z: number): BlockType { return blocks.get(`${x},${y},${z}`) ?? BlockType.AIR; },
    setBlock(x: number, y: number, z: number, type: BlockType): boolean {
      const key = `${x},${y},${z}`;
      if ((blocks.get(key) ?? BlockType.AIR) === type) return false;
      blocks.set(key, type);
      return true;
    },
    getBlockEntity() { return null; },
    setBlockEntity() {},
    getBiome() { return 0 as never; },
    getLightLevel() { return 15; },
    getSkyLight() { return 15; },
    getBlockLight() { return 0; },
  };
}

test('hash2 is deterministic and spread across 0..1', () => {
  assert.equal(hash2(3, 7, 11), hash2(3, 7, 11));
  assert.notEqual(hash2(3, 7, 11), hash2(4, 7, 11));
  let min = 1, max = 0;
  for (let i = 0; i < 500; i++) {
    const v = hash2(i, i * 3 + 1, 77);
    assert.ok(v >= 0 && v < 1);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  assert.ok(max - min > 0.5, 'hash should spread across the range');
});

test('nether surface height is deterministic and bounded', () => {
  const gen = new WorldGenerator(4459656);
  // The generator exposes the pure height function through its nether noise.
  const h1 = gen.getNetherSurfaceY(12345, -678);
  const h2 = gen.getNetherSurfaceY(12345, -678);
  assert.equal(h1, h2);
  assert.ok(h1 >= 24 && h1 <= 104, `height ${h1} out of bounds`);
  // Direct module function agrees with a fresh noise of the same seed.
  const direct = netherSurfaceHeight(12345, -678, new Noise2D(4459656 + 12));
  assert.equal(h1, direct);
});

test('fortress placement is deterministic and covers a subset of cells', () => {
  const a = fortressForCell(12345, -678);
  const b = fortressForCell(12345, -678);
  assert.deepEqual(a, b);
  let withFortress = 0;
  for (let cx = 0; cx < 40; cx++) {
    for (let cz = 0; cz < 40; cz++) {
      if (fortressForCell(cx * 384 + 10, cz * 384 + 10)) withFortress++;
    }
  }
  assert.ok(withFortress > 100 && withFortress < 1500, `${withFortress} fortress cells`);
});

test('buildNetherPortal creates the frame, interior and stand position', () => {
  const world = mockWorld([
    // Terrain that must be cleared above the ground.
    { x: 100, y: 66, z: 50, type: BlockType.STONE },
    { x: 101, y: 67, z: 51, type: BlockType.NETHERRACK },
  ]);
  const result = buildNetherPortal(world, 100, 65, 50, 'z');
  const get = (x: number, y: number, z: number) => world.getBlock(x, y, z);

  // Bottom frame row sits at ground level; top row four blocks higher.
  for (let dz = -1; dz <= 2; dz++) {
    assert.equal(get(100, 65, 50 + dz), BlockType.OBSIDIAN, `bottom row dz=${dz}`);
    assert.equal(get(100, 69, 50 + dz), BlockType.OBSIDIAN, `top row dz=${dz}`);
  }
  // Side columns span the three interior levels.
  for (let h = 0; h < 3; h++) {
    assert.equal(get(100, 66 + h, 49), BlockType.OBSIDIAN, `side dz=-1 h=${h}`);
    assert.equal(get(100, 66 + h, 52), BlockType.OBSIDIAN, `side dz=+2 h=${h}`);
  }
  // Interior lit at walk-in height.
  for (let h = 0; h < 3; h++) {
    assert.equal(get(100, 66 + h, 50), BlockType.NETHER_PORTAL);
    assert.equal(get(100, 66 + h, 51), BlockType.NETHER_PORTAL);
  }
  // Terrain above the ground cleared.
  assert.equal(get(101, 67, 51), BlockType.AIR);
  // Standing position inside the interior at walk-in height.
  assert.deepEqual(result.standAt, { x: 100.5, y: 66, z: 51.0 });
  assert.equal(result.built, true);
});

test('findPortalNear locates an existing portal and travelToPortal reuses it', () => {
  const world = mockWorld([
    { x: 200, y: 68, z: 300, type: BlockType.NETHER_PORTAL },
  ]);
  const found = findPortalNear(world, 202, 301, 66, 8);
  assert.ok(found);
  assert.deepEqual(found, { x: 200.5, y: 68, z: 300.5 });

  const travel = travelToPortal(world, 202, 301, 66, 'z');
  assert.equal(travel.built, false);
  assert.deepEqual(travel.standAt, { x: 200.5, y: 68, z: 300.5 });

  // Without an existing portal it builds a new one.
  const empty = mockWorld();
  const built = travelToPortal(empty, 10, 60, 64, 'z');
  assert.equal(built.built, true);
  assert.equal(empty.getBlock(10, 65, 60), BlockType.NETHER_PORTAL);
});

test('nether chunks generate bedrock, netherrack and a bounded surface', () => {
  const gen = new WorldGenerator(4459656);
  const chunkX = Math.floor(NETHER_START / 16) + 3;
  const chunk = gen.generateChunk({ x: chunkX, z: 1 });
  assert.ok(chunk.position.x * 16 >= NETHER_START);

  // Bedrock floor and ceiling.
  assert.equal(chunk.getBlock(4, 0, 4), BlockType.BEDROCK);
  assert.equal(chunk.getBlock(4, NETHER_CEILING, 4), BlockType.BEDROCK);
  // Netherrack body exists.
  let netherrack = 0;
  let lava = 0;
  for (let x = 0; x < 16; x++) {
    for (let z = 0; z < 16; z++) {
      const surface = chunk.getHeight(x, z);
      assert.ok(surface >= 24 && surface <= 104, `surface ${surface} out of bounds`);
      for (let y = 1; y <= surface; y++) {
        if (chunk.getBlock(x, y, z) === BlockType.NETHERRACK) netherrack++;
      }
      for (let y = surface + 1; y <= NETHER_LAVA_LEVEL; y++) {
        if (chunk.getBlock(x, y, z) === BlockType.LAVA) lava++;
      }
    }
  }
  assert.ok(netherrack > 1000, `expected netherrack body, got ${netherrack}`);
  assert.ok(lava >= 0);

  // Overworld chunks stay nether-free.
  const overworld = gen.generateChunk({ x: 0, z: 0 });
  for (let x = 0; x < 16; x += 4) {
    for (let z = 0; z < 16; z += 4) {
      for (let y = 1; y < 120; y += 7) {
        assert.notEqual(overworld.getBlock(x, y, z), BlockType.NETHERRACK);
      }
    }
  }
});

test('nether fortress stamping places nether bricks near fortress cells', () => {
  const gen = new WorldGenerator(4459656);
  // Find a chunk inside a fortress cell by scanning deterministic cells.
  let stamped = false;
  for (let cellX = 0; cellX < 6 && !stamped; cellX++) {
    for (let cellZ = 0; cellZ < 6 && !stamped; cellZ++) {
      const fortress = fortressForCell(cellX * 384 + 192, cellZ * 384 + 192);
      if (!fortress) continue;
      const chunkX = Math.floor((NETHER_START + fortress.cx) / 16);
      const chunk = gen.generateChunk({ x: chunkX, z: Math.floor(fortress.cz / 16) });
      for (let x = 0; x < 16 && !stamped; x++) {
        for (let z = 0; z < 16 && !stamped; z++) {
          for (let y = 30; y < 100; y++) {
            if (chunk.getBlock(x, y, z) === BlockType.NETHER_BRICKS) { stamped = true; break; }
          }
        }
      }
    }
  }
  assert.ok(stamped, 'expected nether brick fortress blocks');
});
