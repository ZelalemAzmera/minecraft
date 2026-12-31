process.env.SCENARIO = 'combat';
process.env.GAME_URL = process.env.COMBAT_URL || 'http://localhost:3011/?seed=4459656&loadout=test&time=13000&hunger=10&fresh=1';
process.env.PLAYTEST_OUT = process.env.COMBAT_OUT || testTmpPath('minecraft-combat-playtest');
import { testTmpPath } from './test-paths.mjs';
await import('./test-e2e.mjs');
