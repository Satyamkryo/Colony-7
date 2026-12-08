// Colony 7 — game entry. Boots the town directly (no WORLD TEST button);
// the title screen + dive own the canvas until the town takes over (Parts 4–5).
import * as THREE from 'three';
import { DEV } from './config';
import { runRedisRiskTest } from './risk-redis';
import { setupPerfTest } from './risk-perf';
import { startTown } from './world-test';

const canvas = document.getElementById('bg') as HTMLCanvasElement;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
const renderer = new THREE.WebGLRenderer({ antialias: true, canvas });

// Resize handler
window.addEventListener('resize', () => {
  const { innerWidth, innerHeight } = window;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

if (DEV) {
  void runRedisRiskTest();
  setupPerfTest(scene, renderer);
}
startTown(scene, renderer, camera);
