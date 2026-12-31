process.env.SCENARIO = 'nether';
process.env.GAME_URL = process.env.NETHER_URL || 'http://localhost:3011/?seed=4459656&loadout=nether&time=6000&fresh=1';
process.env.PLAYTEST_OUT = process.env.NETHER_OUT || testTmpPath('minecraft-nether-playtest');
import { testTmpPath } from './test-paths.mjs';
await import('./test-e2e.mjs');
