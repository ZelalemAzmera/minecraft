import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType, World } from '../../src/types';
import { WorldGenerator } from '../../src/world/generator';
import {
  END_START, END_CENTER_X, END_CENTER_Z, END_ISLAND_RADIUS, END_SURFACE,
  endSurfaceHeight, endPillarPositions, buildEndPortal, findEndPortalNear, travelToEndPortal,
} from '../../src/world/end';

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

test('End island surface is bounded, domed and void outside the radius', () => {
  const center = endSurfaceHeight(END_CENTER_X, END_CENTER_Z);
  assert.ok(center > 55 && center <= END_SURFACE + 2, `center height ${center}`);
  const mid = endSurfaceHeight(END_CENTER_X + 70, END_CENTER_Z);
  assert.ok(mid < center, 'island should dome downward toward the rim');
  const rim = endSurfaceHeight(END_CENTER_X + END_ISLAND_RADIUS - 2, END_CENTER_Z);
  assert.ok(rim < mid && rim > 30, `rim height ${rim}`);
  assert.equal(endSurfaceHeight(END_CENTER_X + END_ISLAND_RADIUS + 50, END_CENTER_Z), -1);
  assert.equal(endSurfaceHeight(END_CENTER_X, END_CENTER_Z + END_ISLAND_RADIUS + 50), -1);
});

test('End pillars sit on the island ring', () => {
  const pillars = endPillarPositions();
  assert.equal(pillars.length, 6);
  for (const p of pillars) {
    const dist = Math.hypot(p.x - END_CENTER_X, p.z - END_CENTER_Z);
    assert.ok(dist < END_ISLAND_RADIUS, `pillar at ${dist} should be on the island`);
    assert.ok(endSurfaceHeight(p.x, p.z) > 0);
  }
});

test('buildEndPortal creates frames, lit interior and stand position', () => {
  const world = mockWorld([{ x: 5, y: 65, z: 5, type: BlockType.STONE }]);
  const result = buildEndPortal(world, 5, 64, 5);
  const get = (x: number, y: number, z: number) => world.getBlock(x, y, z);
  for (let d = -1; d <= 2; d++) {
    assert.equal(get(5, 64, 5 + d), BlockType.END_PORTAL_FRAME, `bottom row dz=${d}`);
    assert.equal(get(5, 68, 5 + d), BlockType.END_PORTAL_FRAME, `top row dz=${d}`);
  }
  for (let h = 0; h < 3; h++) {
    assert.equal(get(5, 65 + h, 4), BlockType.END_PORTAL_FRAME, `side dz=-1 h=${h}`);
    assert.equal(get(5, 65 + h, 7), BlockType.END_PORTAL_FRAME, `side dz=+2 h=${h}`);
    assert.equal(get(5, 65 + h, 5), BlockType.END_PORTAL);
    assert.equal(get(5, 65 + h, 6), BlockType.END_PORTAL);
  }
  assert.equal(get(5, 65, 5), BlockType.END_PORTAL);
  assert.deepEqual(result.standAt, { x: 5.5, y: 65, z: 6.0 });
});

test('findEndPortalNear locates portals and travelToEndPortal reuses or builds', () => {
  const world = mockWorld([{ x: 300, y: 66, z: -40, type: BlockType.END_PORTAL }]);
  const found = findEndPortalNear(world, 302, -41, 64, 8);
  assert.ok(found);
  assert.deepEqual(found, { x: 300.5, y: 66, z: -39.5 });
  const travel = travelToEndPortal(world, 302, -41, 64);
  assert.equal(travel.built, false);
  assert.deepEqual(travel.standAt, { x: 300.5, y: 66, z: -39.5 });

  const empty = mockWorld();
  const built = travelToEndPortal(empty, 10, 60, 64);
  assert.equal(built.built, true);
  assert.equal(empty.getBlock(10, 65, 60), BlockType.END_PORTAL);
});

test('End chunks generate the island, void and obsidian pillars', () => {
  const gen = new WorldGenerator(4459656);
  assert.equal(gen.isEndArea(END_START + 100), true);
  assert.equal(gen.isNetherArea(END_START + 100), false);
  const centerChunk = gen.generateChunk({ x: Math.floor(END_CENTER_X / 16), z: Math.floor(END_CENTER_Z / 16) });
  const worldX = centerChunk.position.x * 16;
  const worldZ = centerChunk.position.z * 16;
  // Island core: end stone up to the surface height.
  let endStone = 0;
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
    const surface = gen.getEndSurfaceY(worldX + x, worldZ + z);
    if (surface > 0) {
      assert.notEqual(centerChunk.getBlock(x, surface, z), BlockType.AIR);
      for (let y = surface; y > surface - 3; y--) {
        if (centerChunk.getBlock(x, y, z) === BlockType.END_STONE) endStone++;
      }
    } else {
      assert.equal(centerChunk.getBlock(x, 40, z), BlockType.AIR, 'void columns stay empty');
    }
  }
  assert.ok(endStone > 100, `expected end stone body, got ${endStone}`);

  // A pillar chunk contains an obsidian column.
  const pillar = endPillarPositions()[0];
  const pillarChunk = gen.generateChunk({ x: Math.floor(pillar.x / 16), z: Math.floor(pillar.z / 16) });
  const lx = pillar.x - pillarChunk.position.x * 16;
  const lz = pillar.z - pillarChunk.position.z * 16;
  let obsidian = 0;
  for (let y = 40; y < 110; y++) if (pillarChunk.getBlock(lx, y, lz) === BlockType.OBSIDIAN) obsidian++;
  assert.ok(obsidian > 20, `expected obsidian pillar, got ${obsidian}`);
});

test('stronghold position is deterministic, near spawn and stamps portal frames', () => {
  const gen = new WorldGenerator(4459656);
  const room = gen.getStrongholdPosition();
  assert.ok(room, 'stronghold should exist for this seed');
  const dist = Math.hypot(room!.cx, room!.cz);
  assert.ok(dist >= 36 && dist <= 96, `stronghold at ${dist} blocks`);
  assert.ok(room!.groundY >= 63 && room!.groundY <= 100);
  assert.deepEqual(gen.getStrongholdPosition(), room);

  const chunk = gen.generateChunk({ x: Math.floor(room!.cx / 16), z: Math.floor(room!.cz / 16) });
  const lx = room!.cx - chunk.position.x * 16;
  const lz = room!.cz - chunk.position.z * 16;
  let frames = 0;
  for (let dz = -2; dz <= 2; dz++) {
    if (chunk.getBlock(lx, room!.groundY, lz + dz) === BlockType.END_PORTAL_FRAME) frames++;
  }
  assert.equal(frames, 4, `expected 4 portal frames, got ${frames}`);
  assert.equal(chunk.getBlock(lx, room!.groundY + 1, lz), BlockType.AIR, 'room interior should be open');
  assert.equal(chunk.getBlock(lx, room!.groundY, lz - 3), BlockType.STONE_BRICKS, 'room floor');
  assert.equal(chunk.getBlock(lx, room!.groundY + 1, lz - 4), BlockType.AIR, 'platform sides stay open');
  assert.equal(chunk.getBlock(lx - 4, room!.groundY + 1, lz - 4), BlockType.STONE_BRICKS, 'corner pillar');
});
