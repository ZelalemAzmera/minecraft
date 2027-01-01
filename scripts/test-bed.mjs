process.env.SCENARIO = 'bed';
process.env.GAME_URL = process.env.BED_URL || 'http://localhost:3011/?seed=4459656&loadout=bed&time=13000&fresh=1';
process.env.PLAYTEST_OUT = process.env.BED_OUT || testTmpPath('minecraft-bed-playtest');
import { testTmpPath } from './test-paths.mjs';
await import('./test-e2e.mjs');
