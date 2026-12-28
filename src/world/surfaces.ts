import { BiomeType, BlockType } from '../types';

/** Blocks whose exposed tops receive the one-layer snowfall used by the world renderer. */
export const SNOW_COVERED_SURFACE_BLOCKS = new Set<BlockType>([
  BlockType.GRASS,
  BlockType.DIRT,
  BlockType.STONE,
  BlockType.COBBLESTONE,
  BlockType.GRAVEL,
]);

/** A thin one eighth block snow layer keeps snowy slopes walkable. */
export function getSnowLayerHeight(block: BlockType, biome: BiomeType): number {
  if (biome !== BiomeType.SNOWY_TUNDRA && biome !== BiomeType.SNOWY_TAIGA) return 0;
  if (!SNOW_COVERED_SURFACE_BLOCKS.has(block)) return 0;
  return 0.125;
}
