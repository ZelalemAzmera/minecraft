process.env.SCENARIO = 'end';
process.env.GAME_URL = process.env.END_URL || 'http://localhost:3011/?seed=4459656&loadout=end&time=6000&fresh=1';
process.env.PLAYTEST_OUT = process.env.END_OUT || 'C:/Users/zelal/AppData/Local/Temp/opencode/minecraft-end-playtest';
await import('./test-e2e.mjs');
