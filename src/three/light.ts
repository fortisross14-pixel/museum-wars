/* ============================================================
   LIGHT — one set-up for the museum and for the little pictures,
   so a thing looks the same in the shop as it does in the room.
   ============================================================ */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** full daylight: the sun, the sky's share, and what the room itself gives back */
export const DAY = { sun: 3.1, sky: 0.62, room: 0.42 };

export function studio(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: THREE.HemisphereLight, sun: THREE.DirectionalLight) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // bright marble keeps its shading instead of burning out, and colours stay as they were mixed
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  scene.environment = pm.fromScene(room, 0.04).texture;
  scene.environmentIntensity = DAY.room;
  room.dispose(); pm.dispose();
  sky.color.set(0xf4f7ff); sky.groundColor.set(0xcdb9a2); sky.intensity = DAY.sky;
  sun.color.set(0xfff0d8); sun.intensity = DAY.sun;
}
