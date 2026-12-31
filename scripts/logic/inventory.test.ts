import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController } from '../../src/player/controller.ts';
import { WorldManager } from '../../src/world/world.ts';
import { BlockType, GameMode } from '../../src/types/index.ts';

/** Minimal controller (mock canvas + DOM stub) — addToInventory only touches state. */
function makeController(): PlayerController {
  const canvas = { addEventListener() {}, focus() {}, requestPointerLock() { return Promise.resolve(); } };
  (globalThis as any).document = {
    activeElement: canvas, pointerLockElement: null,
    addEventListener() {}, getElementById() { return null; },
  };
  const world = new WorldManager({ seed: 21 });
  world.getChunk({ x: 0, z: 0 });
  const camera = new THREE.PerspectiveCamera();
  return new PlayerController(world, camera, { domElement: canvas } as any, {
    position: { x: 8.5, y: 80, z: 8.5 }, velocity: { x: 0, y: 0, z: 0 }, gamemode: GameMode.SURVIVAL,
  });
}

const logCount = (p: PlayerController) =>
  p.getState().inventory.slots.filter(s => s && s.type === BlockType.WOOD_LOG).reduce((n, s) => n + s.count, 0);

test('addToInventory decrements the source into an EMPTY slot (no dupe on first pickup)', () => {
  const player = makeController();
  const item = { type: BlockType.WOOD_LOG, count: 1 };
  assert.equal(player.addToInventory(item), true);
  assert.equal(item.count, 0, 'source must hit zero so collectDroppedItems removes the entity');
  assert.equal(logCount(player), 1);
});

test('addToInventory stacks onto an existing slot and decrements the source', () => {
  const player = makeController();
  player.addToInventory({ type: BlockType.WOOD_LOG, count: 3 });
  const item = { type: BlockType.WOOD_LOG, count: 5 };
  player.addToInventory(item);
  assert.equal(item.count, 0);
  assert.equal(logCount(player), 8);
});

test('addToInventory overflow into a second empty slot keeps the total exact', () => {
  const player = makeController();
  player.addToInventory({ type: BlockType.WOOD_LOG, count: 64 });
  const item = { type: BlockType.WOOD_LOG, count: 10 };
  player.addToInventory(item);
  assert.equal(item.count, 0);
  assert.equal(logCount(player), 74, '64-stack + 10 overflow, no loss and no dupe');
});

test('addToInventory reports false and leaves the source untouched when full', () => {
  const player = makeController();
  const slots = player.getState().inventory.slots;
  for (let i = 0; i < slots.length; i++) slots[i] = { type: BlockType.STONE, count: 64 };
  const item = { type: BlockType.WOOD_LOG, count: 3 };
  assert.equal(player.addToInventory(item), false);
  assert.equal(item.count, 3, 'nothing moved, source unchanged');
});
