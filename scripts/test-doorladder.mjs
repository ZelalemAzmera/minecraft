process.env.SCENARIO = 'doorladder';
process.env.GAME_URL = process.env.DOORLADDER_URL || 'http://localhost:3011/?seed=4459656&loadout=doorladder&fresh=1';
process.env.PLAYTEST_OUT = process.env.DOORLADDER_OUT || testTmpPath('minecraft-doorladder-playtest');
import { testTmpPath } from './test-paths.mjs';
await import('./test-e2e.mjs');
