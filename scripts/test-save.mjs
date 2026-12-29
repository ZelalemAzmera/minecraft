process.env.SCENARIO = 'save';
process.env.GAME_URL = process.env.SAVE_URL || 'http://localhost:3011/?seed=4459656&loadout=test&time=6000&hunger=10&fresh=1';
process.env.PLAYTEST_OUT = process.env.SAVE_OUT || testTmpPath('minecraft-save-playtest');
import { testTmpPath } from './test-paths.mjs';
await import('./test-e2e.mjs');
