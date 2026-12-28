import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController } from '../../src/player/controller.ts';
import { WorldManager } from '../../src/world/world.ts';
import { BlockType, GameMode } from '../../src/types/index.ts';

test('camera interpolation blends between fixed-step player positions', () => {
  const canvas = {
    addEventListener() {},
    focus() {},
    requestPointerLock() { return Promise.resolve(); },
  };
  (globalThis as any).document = {
    activeElement: canvas,
    pointerLockElement: null,
    addEventListener() {},
    getElementById() { return null; },
  };

  const world = new WorldManager({ seed: 18 });
  world.getChunk({ x: 0, z: 0 });
  const camera = new THREE.PerspectiveCamera();
  const player = new PlayerController(world, camera, { domElement: canvas } as any, {
    position: { x: 8.5, y: 80, z: 8.5 },
    velocity: { x: 0, y: 0, z: 0 },
    gamemode: GameMode.CREATIVE,
  });
  (player as any).input.forward = true;

  player.update(0.05);
  const next = camera.position.clone();
  player.interpolateCamera(0);
  const previous = camera.position.clone();
  player.interpolateCamera(0.5);
  const midpoint = camera.position.clone();
  player.interpolateCamera(1);
  const current = camera.position.clone();

  assert.ok(previous.distanceTo(next) > 0.1, 'the simulation tick should move the camera');
  assert.ok(current.distanceTo(next) < 1e-9, 'alpha 1 should show the latest simulation position');
  assert.ok(midpoint.distanceTo(previous.clone().lerp(next, 0.5)) < 1e-9,
    'alpha 0.5 should place the camera halfway between ticks');
});

test('survival W/S follow the camera and a wall stops only forward motion', () => {
  const listeners = new Map<string, Function>();
  const canvas = {
    id: 'game-canvas',
    addEventListener(type: string, listener: Function) { listeners.set(type, listener); },
    focus() {},
    requestPointerLock() { return Promise.resolve(); },
  };
  (globalThis as any).document = {
    activeElement: canvas,
    pointerLockElement: null,
    addEventListener() {},
    getElementById() { return null; },
  };

  const world = new WorldManager({ seed: 19 });
  world.getChunk({ x: 0, z: 0 });
  for (let x = 4; x <= 13; x++) {
    for (let z = 4; z <= 14; z++) {
      for (let y = 76; y <= 90; y++) world.setBlock(x, y, z, BlockType.AIR);
      world.setBlock(x, 75, z, BlockType.STONE);
    }
  }
  // A full-height wall north of the player; forward should stop at z = 7.3.
  for (let x = 7; x <= 9; x++) {
    for (let y = 76; y <= 78; y++) world.setBlock(x, y, 6, BlockType.STONE);
  }

  const camera = new THREE.PerspectiveCamera();
  const player = new PlayerController(world, camera, { domElement: canvas } as any, {
    position: { x: 8.5, y: 76, z: 8.5 },
    velocity: { x: 0, y: 0, z: 0 },
  });
  const input = (player as any).input;
  player.update(0.05);
  assert.equal(player.getState().isGrounded, true);

  input.forward = true;
  for (let tick = 0; tick < 20; tick++) player.update(0.05);
  input.forward = false;
  const forwardPosition = { ...player.getState().position };
  assert.ok(Math.abs(forwardPosition.x - 8.5) < 1e-6, `sideways ejection: ${forwardPosition.x}`);
  assert.ok(forwardPosition.z >= 7.29 && forwardPosition.z < 7.8,
    `forward did not stop at the north wall: ${forwardPosition.z}`);

  input.backward = true;
  for (let tick = 0; tick < 20; tick++) player.update(0.05);
  input.backward = false;
  const backwardPosition = player.getState().position;
  assert.ok(backwardPosition.z > forwardPosition.z + 2,
    `S did not move away from the wall: ${forwardPosition.z} -> ${backwardPosition.z}`);
  assert.ok(Math.abs(backwardPosition.x - 8.5) < 1e-6, `backward sideways ejection: ${backwardPosition.x}`);
});

test('solid walls stop movement even when the player starts slightly overlapped', () => {
  const listeners = new Map<string, Function>();
  const canvas = {
    id: 'game-canvas',
    addEventListener(type: string, listener: Function) { listeners.set(type, listener); },
    focus() {},
    requestPointerLock() { return Promise.resolve(); },
  };
  (globalThis as any).document = {
    activeElement: canvas,
    pointerLockElement: null,
    addEventListener() {},
    getElementById() { return null; },
  };
  const world = new WorldManager({ seed: 21 });
  world.getChunk({ x: 0, z: 0 });
  for (let x = 4; x <= 10; x++) {
    for (let z = 4; z <= 10; z++) {
      for (let y = 76; y <= 80; y++) world.setBlock(x, y, z, BlockType.AIR);
      world.setBlock(x, 75, z, BlockType.STONE);
    }
  }
  for (let y = 76; y <= 78; y++) world.setBlock(9, y, 8, BlockType.STONE);
  const player = new PlayerController(world, new THREE.PerspectiveCamera(), { domElement: canvas } as any, {
    position: { x: 8.75, y: 76, z: 8.5 },
    velocity: { x: 0, y: 0, z: 0 },
  });
  (player as any).input.right = true;
  for (let tick = 0; tick < 20; tick++) player.update(0.05);
  assert.ok(player.getState().position.x <= 8.70001, `passed through wall: ${player.getState().position.x}`);
});
