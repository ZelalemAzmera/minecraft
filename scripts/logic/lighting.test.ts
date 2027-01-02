import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType } from '../../src/types';
import {
  computeSectionLighting, lightBrightness, dayLightFactor, lightIndex,
  MAX_LIGHT, LIGHT_SECTION_SIZE as S,
} from '../../src/world/lighting';

const STONE = BlockType.STONE;
const AIR = BlockType.AIR;
const TORCH = BlockType.TORCH;

/** Build a 16^3 air section with an optional block setter, plus mock accessors. */
function makeSection(place?: (x: number, y: number, z: number) => BlockType | null) {
  const grid = new Uint16Array(S * S * S).fill(AIR);
  if (place) {
    for (let y = 0; y < S; y++)
      for (let z = 0; z < S; z++)
        for (let x = 0; x < S; x++) {
          const t = place(x, y, z);
          if (t !== null && t !== undefined) grid[lightIndex(x, y, z)] = t;
        }
  }
  const getBlock = (x: number, y: number, z: number): BlockType => grid[lightIndex(x, y, z)] as BlockType;
  const isOpaque = (type: BlockType): boolean => type === STONE;
  const luminosity = (type: BlockType): number => (type === TORCH ? 14 : 0);
  const allSky = (): boolean => true;
  return { grid, getBlock, isOpaque, luminosity, allSky };
}

test('open sky-lit section is fully lit at full strength', () => {
  const s = makeSection();
  const { blockLight, skyLight } = computeSectionLighting({
    getBlock: s.getBlock, isOpaque: s.isOpaque, luminosity: s.luminosity, hasSkyAccess: s.allSky,
  });
  // Every cell sees the sky; sky light flows down at full strength.
  assert.equal(skyLight[lightIndex(0, S - 1, 0)], MAX_LIGHT);
  assert.equal(skyLight[lightIndex(8, 8, 8)], MAX_LIGHT);
  assert.equal(skyLight[lightIndex(15, 0, 15)], MAX_LIGHT);
  // No light sources -> no block light.
  assert.equal(blockLight[lightIndex(8, 8, 8)], 0);
});

test('an opaque ceiling darkens the cells below it (cave)', () => {
  // Stone slab across the whole section at y=8; sky access above.
  const s = makeSection((x, y, z) => (y === 8 ? STONE : null));
  const { skyLight } = computeSectionLighting({
    getBlock: s.getBlock, isOpaque: s.isOpaque, luminosity: s.luminosity, hasSkyAccess: s.allSky,
  });
  assert.equal(skyLight[lightIndex(4, S - 1, 4)], MAX_LIGHT, 'above the slab is lit');
  assert.equal(skyLight[lightIndex(4, 9, 4)], MAX_LIGHT, 'just above the slab is lit');
  // The slab itself receives neighbour light (its top faces the sky).
  assert.equal(skyLight[lightIndex(4, 8, 4)], MAX_LIGHT, 'slab receives sky light');
  // Below the sealed slab is a dark cave.
  assert.equal(skyLight[lightIndex(4, 7, 4)], 0, 'below the slab is dark');
  assert.equal(skyLight[lightIndex(4, 0, 4)], 0, 'deep below is dark');
});

test('a column without sky access is dark even at the top', () => {
  const s = makeSection();
  const noSky = (): boolean => false;
  const { skyLight } = computeSectionLighting({
    getBlock: s.getBlock, isOpaque: s.isOpaque, luminosity: s.luminosity, hasSkyAccess: noSky,
  });
  assert.equal(skyLight[lightIndex(8, S - 1, 8)], 0, 'no sky access -> no sky light');
});

test('block light radiates from an emitter and decays by one per step', () => {
  // Torch at the centre column; measure the falloff along +x.
  const cx = 8, cy = 8, cz = 8;
  const s = makeSection((x, y, z) => (x === cx && y === cy && z === cz ? TORCH : null));
  const { blockLight } = computeSectionLighting({
    getBlock: s.getBlock, isOpaque: s.isOpaque, luminosity: s.luminosity, hasSkyAccess: s.allSky,
  });
  assert.equal(blockLight[lightIndex(cx, cy, cz)], 14, 'emitter cell at its luminosity');
  assert.equal(blockLight[lightIndex(cx + 1, cy, cz)], 13, 'one step away decays by 1');
  assert.equal(blockLight[lightIndex(cx + 2, cy, cz)], 12, 'two steps away decays by 2');
  assert.equal(blockLight[lightIndex(cx, cy + 1, cz)], 13, 'radiates up too');
  assert.equal(blockLight[lightIndex(cx, cy, cz + 1)], 13, 'radiates along z too');
});

test('light does not conduct through opaque blocks', () => {
  // Torch at x=4, a stone wall at x=6; x=5 (between) is lit, x=7+ is blocked.
  const s = makeSection((x, y, z) => {
    if (x === 4 && y === 8 && z === 8) return TORCH;
    if (x === 6) return STONE;
    return null;
  });
  const { blockLight } = computeSectionLighting({
    getBlock: s.getBlock, isOpaque: s.isOpaque, luminosity: s.luminosity, hasSkyAccess: s.allSky,
  });
  assert.ok(blockLight[lightIndex(5, 8, 8)] > 0, 'cell before the wall is lit');
  assert.equal(blockLight[lightIndex(7, 8, 8)], 0, 'cell behind the wall stays dark (no conduct)');
});

test('opaque blocks receive the brightest neighbouring light for rendering', () => {
  // Torch next to a stone block; the stone should render lit (receive light).
  const s = makeSection((x, y, z) => {
    if (x === 4 && y === 8 && z === 8) return TORCH;
    if (x === 5 && y === 8 && z === 8) return STONE;
    return null;
  });
  const { blockLight } = computeSectionLighting({
    getBlock: s.getBlock, isOpaque: s.isOpaque, luminosity: s.luminosity, hasSkyAccess: s.allSky,
  });
  const stoneLight = blockLight[lightIndex(5, 8, 8)];
  assert.ok(stoneLight > 0, 'stone beside a torch receives light');
  // The receive pass gives the solid the brightest neighbouring light (the
  // torch cell itself), so it renders lit rather than black.
  assert.equal(stoneLight, blockLight[lightIndex(4, 8, 8)], 'receives the torch-cell light level');
});

test('lightBrightness maps 0..15 to an ambient-floored 0..1 ramp', () => {
  assert.ok(lightBrightness(0) > 0, 'unlit is dark but not invisible');
  assert.ok(lightBrightness(0) < 0.15, 'unlit floor is small');
  assert.equal(lightBrightness(MAX_LIGHT), 1, 'full light is fully bright');
  assert.ok(lightBrightness(7) > lightBrightness(0));
  assert.ok(lightBrightness(8) > lightBrightness(7), 'monotonic');
  assert.ok(lightBrightness(15) >= lightBrightness(8));
});

test('dayLightFactor is full at noon, moonlit at night, ramped at dawn/dusk', () => {
  assert.equal(dayLightFactor(6000), 1, 'midday');
  const night = dayLightFactor(0);
  assert.equal(dayLightFactor(2000), night, 'dawn edge meets the night floor');
  assert.equal(dayLightFactor(10000), night, 'dusk edge meets the night floor');
  assert.ok(night > 0.2 && night < 0.35, 'night is a dim moonlight floor');
  assert.ok(dayLightFactor(2500) > night && dayLightFactor(2500) < 1, 'dawn ramps up');
  assert.ok(dayLightFactor(9500) > night && dayLightFactor(9500) < 1, 'dusk ramps down');
  assert.equal(dayLightFactor(15000), night, 'deep night');
});