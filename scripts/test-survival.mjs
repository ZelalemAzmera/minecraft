process.env.SCENARIO = 'survival';
process.env.GAME_URL = process.env.SURVIVAL_URL || 'http://localhost:3011/?seed=4459656&fresh=1';
process.env.PLAYTEST_OUT = process.env.SURVIVAL_OUT || 'C:/Users/zelal/AppData/Local/Temp/opencode/minecraft-survival-playtest';
await import('./test-e2e.mjs');
