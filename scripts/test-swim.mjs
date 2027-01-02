process.env.SCENARIO = 'swim';
process.env.GAME_URL = process.env.SWIM_URL || 'http://localhost:3011/?seed=4459656&loadout=swim&fresh=1';
process.env.PLAYTEST_OUT = process.env.SWIM_OUT || testTmpPath('minecraft-swim-playtest');
import { testTmpPath } from './test-paths.mjs';
await import('./test-e2e.mjs');
