/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

// Cached shared materials & procedural canvas textures
let _texturesInitialized = false;
let _paverTexture: THREE.CanvasTexture;
let _mudTexture: THREE.CanvasTexture;
let _sarsonTexture: THREE.CanvasTexture;
let _cartoonGrassTexture: THREE.CanvasTexture;
let _cartoonDirtTexture: THREE.CanvasTexture;
let _signTexture: THREE.CanvasTexture;

export function initProceduralTextures() {
  if (_texturesInitialized) return;
  _texturesInitialized = true;

  // 1. Street paver texture
  const c1 = document.createElement('canvas');
  c1.width = 256;
  c1.height = 256;
  const ctx1 = c1.getContext('2d')!;
  ctx1.fillStyle = '#6b7280';
  ctx1.fillRect(0, 0, 256, 256);
  ctx1.strokeStyle = '#4b5563';
  ctx1.lineWidth = 4;
  for (let y = 0; y < 256; y += 32) {
    const offset = (y / 32) % 2 === 0 ? 0 : 32;
    for (let x = -32; x < 288; x += 64) {
      ctx1.strokeRect(x + offset, y, 64, 32);
      ctx1.fillStyle = (x + y) % 64 === 0 ? '#788190' : '#5f6775';
      ctx1.fillRect(x + offset + 2, y + 2, 60, 28);
    }
  }
  _paverTexture = new THREE.CanvasTexture(c1);
  _paverTexture.wrapS = THREE.RepeatWrapping;
  _paverTexture.wrapT = THREE.RepeatWrapping;
  _paverTexture.repeat.set(12, 12);
  _paverTexture.colorSpace = THREE.SRGBColorSpace;

  // 2. Mud texture
  const c2 = document.createElement('canvas');
  c2.width = 256;
  c2.height = 256;
  const ctx2 = c2.getContext('2d')!;
  ctx2.fillStyle = '#5c4033';
  ctx2.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rad = Math.random() * 6 + 2;
    ctx2.fillStyle = Math.random() > 0.5 ? '#4a3328' : '#6d4c3d';
    ctx2.beginPath();
    ctx2.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx2.fill();
  }
  _mudTexture = new THREE.CanvasTexture(c2);
  _mudTexture.wrapS = THREE.RepeatWrapping;
  _mudTexture.wrapT = THREE.RepeatWrapping;
  _mudTexture.repeat.set(10, 10);
  _mudTexture.colorSpace = THREE.SRGBColorSpace;

  // 3. Sarson (Mustard yellow flowers)
  const c3 = document.createElement('canvas');
  c3.width = 256;
  c3.height = 256;
  const ctx3 = c3.getContext('2d')!;
  ctx3.fillStyle = '#2d5a27';
  ctx3.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 200; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    ctx3.fillStyle = Math.random() > 0.3 ? '#ffd700' : '#ffea00';
    ctx3.beginPath();
    ctx3.arc(rx, ry, Math.random() * 5 + 3, 0, Math.PI * 2);
    ctx3.fill();
  }
  _sarsonTexture = new THREE.CanvasTexture(c3);
  _sarsonTexture.wrapS = THREE.RepeatWrapping;
  _sarsonTexture.wrapT = THREE.RepeatWrapping;
  _sarsonTexture.repeat.set(8, 8);
  _sarsonTexture.colorSpace = THREE.SRGBColorSpace;

  // 4. Cartoon Lush Green Grass with subtle stylized daisies
  const c4 = document.createElement('canvas');
  c4.width = 256;
  c4.height = 256;
  const ctx4 = c4.getContext('2d')!;
  ctx4.fillStyle = '#4ade80'; // Bright cartoon green
  ctx4.fillRect(0, 0, 256, 256);
  // Soft grass patches
  for (let i = 0; i < 120; i++) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    ctx4.fillStyle = Math.random() > 0.5 ? '#22c55e' : '#86efac';
    ctx4.beginPath();
    ctx4.arc(gx, gy, Math.random() * 12 + 6, 0, Math.PI * 2);
    ctx4.fill();
  }
  // Cartoon flowers
  for (let i = 0; i < 40; i++) {
    const fx = Math.random() * 256;
    const fy = Math.random() * 256;
    ctx4.fillStyle = Math.random() > 0.5 ? '#fef08a' : '#fbcfe8';
    ctx4.beginPath();
    ctx4.arc(fx, fy, 3, 0, Math.PI * 2);
    ctx4.fill();
    ctx4.fillStyle = '#f59e0b';
    ctx4.beginPath();
    ctx4.arc(fx, fy, 1.2, 0, Math.PI * 2);
    ctx4.fill();
  }
  _cartoonGrassTexture = new THREE.CanvasTexture(c4);
  _cartoonGrassTexture.wrapS = THREE.RepeatWrapping;
  _cartoonGrassTexture.wrapT = THREE.RepeatWrapping;
  _cartoonGrassTexture.repeat.set(14, 14);
  _cartoonGrassTexture.colorSpace = THREE.SRGBColorSpace;

  // 5. Cartoon Dirt Path
  const c5 = document.createElement('canvas');
  c5.width = 256;
  c5.height = 256;
  const ctx5 = c5.getContext('2d')!;
  ctx5.fillStyle = '#d97706'; // Warm ochre earth
  ctx5.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    ctx5.fillStyle = Math.random() > 0.5 ? '#b45309' : '#f59e0b';
    ctx5.beginPath();
    ctx5.arc(Math.random() * 256, Math.random() * 256, Math.random() * 10 + 4, 0, Math.PI * 2);
    ctx5.fill();
  }
  _cartoonDirtTexture = new THREE.CanvasTexture(c5);
  _cartoonDirtTexture.wrapS = THREE.RepeatWrapping;
  _cartoonDirtTexture.wrapT = THREE.RepeatWrapping;
  _cartoonDirtTexture.repeat.set(8, 8);
  _cartoonDirtTexture.colorSpace = THREE.SRGBColorSpace;

  // 6. Shop sign texture
  const c6 = document.createElement('canvas');
  c6.width = 512;
  c6.height = 128;
  const ctx6 = c6.getContext('2d')!;
  ctx6.fillStyle = '#d90429';
  ctx6.fillRect(0, 0, 512, 128);
  ctx6.strokeStyle = '#ffd166';
  ctx6.lineWidth = 8;
  ctx6.strokeRect(4, 4, 504, 120);
  ctx6.fillStyle = '#fff';
  ctx6.font = 'bold 36px sans-serif';
  ctx6.textAlign = 'center';
  ctx6.textBaseline = 'middle';
  ctx6.fillText('SHARMA JI CHAI & SWEETS', 256, 64);
  _signTexture = new THREE.CanvasTexture(c6);
  _signTexture.colorSpace = THREE.SRGBColorSpace;
}

export function getPaverTexture() {
  initProceduralTextures();
  return _paverTexture;
}

export function getMudTexture() {
  initProceduralTextures();
  return _mudTexture;
}

export function getSarsonTexture() {
  initProceduralTextures();
  return _sarsonTexture;
}

export function getCartoonGrassTexture() {
  initProceduralTextures();
  return _cartoonGrassTexture;
}

export function getCartoonDirtTexture() {
  initProceduralTextures();
  return _cartoonDirtTexture;
}

export function getSignTexture() {
  initProceduralTextures();
  return _signTexture;
}

// -------------------------------------------------------------
// 1. Procedural Player: The Turbo Flying Hawai Chappal Glider
// -------------------------------------------------------------
export function createPlayerGlider(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'PlayerGlider';

  // Part 1: White Rubber Sole (Footbed foundation)
  const soleGeo = new THREE.BoxGeometry(1.2, 0.16, 2.4);
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f4,
    roughness: 0.8,
    metalness: 0.05,
  });
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.y = 0.08;
  sole.castShadow = true;
  sole.receiveShadow = true;
  group.add(sole);

  // Part 2: Blue Grip Insole Pad
  const padGeo = new THREE.BoxGeometry(1.1, 0.04, 2.3);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8, // Classic Hawai blue
    roughness: 0.5,
    metalness: 0.1,
  });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.y = 0.18;
  group.add(pad);

  // Part 3: Front Toe Post
  const toePegGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.35, 8);
  const strapMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.4,
    metalness: 0.2,
  });
  const toePeg = new THREE.Mesh(toePegGeo, strapMat);
  toePeg.position.set(0, 0.35, -0.6);
  group.add(toePeg);

  // Part 4 & 5: V-Shaped Blue Rubber Straps
  const strapGeoL = new THREE.BoxGeometry(0.12, 0.05, 1.1);
  const strapL = new THREE.Mesh(strapGeoL, strapMat);
  strapL.position.set(-0.35, 0.32, -0.1);
  strapL.rotation.set(-0.25, 0.4, 0.3);
  group.add(strapL);

  const strapR = new THREE.Mesh(strapGeoL, strapMat);
  strapR.position.set(0.35, 0.32, -0.1);
  strapR.rotation.set(-0.25, -0.4, -0.3);
  group.add(strapR);

  // Part 6 & 7: Twin Turbo Rocket Boosters (Heel Mount)
  const thrusterGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.7, 12);
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.3,
    metalness: 0.85,
  });
  const thrusterL = new THREE.Mesh(thrusterGeo, thrusterMat);
  thrusterL.rotation.x = Math.PI / 2;
  thrusterL.position.set(-0.45, 0.22, 1.25);
  group.add(thrusterL);

  const thrusterR = new THREE.Mesh(thrusterGeo, thrusterMat);
  thrusterR.rotation.x = Math.PI / 2;
  thrusterR.position.set(0.45, 0.22, 1.25);
  group.add(thrusterR);

  // Part 8 & 9: Glowing Exhaust Nozzles
  const nozzleGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.15, 12);
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0xff4500,
    emissive: 0xff3b00,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  const nozzleL = new THREE.Mesh(nozzleGeo, nozzleMat);
  nozzleL.rotation.x = Math.PI / 2;
  nozzleL.position.set(-0.45, 0.22, 1.6);
  group.add(nozzleL);

  const nozzleR = new THREE.Mesh(nozzleGeo, nozzleMat);
  nozzleR.rotation.x = Math.PI / 2;
  nozzleR.position.set(0.45, 0.22, 1.6);
  group.add(nozzleR);

  // Part 10: Pilot Figure (Mohalla Kid Hero)
  const kidGroup = new THREE.Group();
  kidGroup.position.set(0, 0.3, 0.2);

  const torsoGeo = new THREE.BoxGeometry(0.45, 0.55, 0.3);
  const torsoMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
  const torso = new THREE.Mesh(torsoGeo, torsoMat);
  torso.position.y = 0.4;
  kidGroup.add(torso);

  const headGeo = new THREE.SphereGeometry(0.2, 12, 12);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd49b6a, roughness: 0.6 });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 0.8;
  kidGroup.add(head);

  const hairGeo = new THREE.ConeGeometry(0.15, 0.2, 8);
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.set(0, 1.0, -0.05);
  hair.rotation.x = -0.3;
  kidGroup.add(hair);

  const scarfGeo = new THREE.BoxGeometry(0.5, 0.1, 0.8);
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.8 });
  const scarf = new THREE.Mesh(scarfGeo, scarfMat);
  scarf.position.set(0, 0.65, 0.45);
  scarf.rotation.x = 0.2;
  kidGroup.add(scarf);

  group.add(kidGroup);

  return group;
}

// -------------------------------------------------------------
// 2. Procedural Indian Auto Rickshaw (Yellow & Green)
// -------------------------------------------------------------
export function createAutoRickshaw(): THREE.Group {
  const auto = new THREE.Group();
  auto.name = 'AutoRickshaw';

  const greenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.35, metalness: 0.3 });
  const chassisGeo = new THREE.BoxGeometry(1.6, 0.6, 2.8);
  const chassis = new THREE.Mesh(chassisGeo, greenMat);
  chassis.position.y = 0.65;
  chassis.castShadow = true;
  auto.add(chassis);

  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.7, metalness: 0.05 });
  const roofGeo = new THREE.BoxGeometry(1.62, 0.75, 2.2);
  const roof = new THREE.Mesh(roofGeo, yellowMat);
  roof.position.set(0, 1.5, 0.2);
  roof.castShadow = true;
  auto.add(roof);

  const hoodGeo = new THREE.BoxGeometry(1.2, 0.5, 0.9);
  const hood = new THREE.Mesh(hoodGeo, yellowMat);
  hood.position.set(0, 1.05, -1.1);
  hood.rotation.x = 0.4;
  auto.add(hood);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.1,
    metalness: 0.9,
    transparent: true,
    opacity: 0.6,
  });
  const glassGeo = new THREE.PlaneGeometry(1.1, 0.6);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(0, 1.35, -0.8);
  glass.rotation.x = -0.3;
  auto.add(glass);

  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);

  const frontWheel = new THREE.Mesh(wheelGeo, wheelMat);
  frontWheel.rotation.z = Math.PI / 2;
  frontWheel.position.set(0, 0.32, -1.1);
  auto.add(frontWheel);

  const rearWheelL = new THREE.Mesh(wheelGeo, wheelMat);
  rearWheelL.rotation.z = Math.PI / 2;
  rearWheelL.position.set(-0.85, 0.32, 0.85);
  auto.add(rearWheelL);

  const rearWheelR = new THREE.Mesh(wheelGeo, wheelMat);
  rearWheelR.rotation.z = Math.PI / 2;
  rearWheelR.position.set(0.85, 0.32, 0.85);
  auto.add(rearWheelR);

  const lightGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.1, 10);
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfef08a,
    emissiveIntensity: 1.0,
  });
  const headlight = new THREE.Mesh(lightGeo, lightMat);
  headlight.rotation.x = Math.PI / 2;
  headlight.position.set(0, 0.95, -1.56);
  auto.add(headlight);

  const bumperGeo = new THREE.BoxGeometry(1.5, 0.22, 0.08);
  const bumperMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
  const bumper = new THREE.Mesh(bumperGeo, bumperMat);
  bumper.position.set(0, 0.45, 1.45);
  auto.add(bumper);

  return auto;
}

// -------------------------------------------------------------
// 3. Procedural Aunty with Belan (Rolling Pin)
// -------------------------------------------------------------
export function createAunty(sareeColor: number = 0xbe185d): THREE.Group {
  const aunty = new THREE.Group();
  aunty.name = 'AuntyNPC';

  const sareeMat = new THREE.MeshStandardMaterial({ color: sareeColor, roughness: 0.8 });
  const skirtGeo = new THREE.CylinderGeometry(0.35, 0.55, 1.1, 12);
  const skirt = new THREE.Mesh(skirtGeo, sareeMat);
  skirt.position.y = 0.55;
  skirt.castShadow = true;
  aunty.add(skirt);

  const torsoGeo = new THREE.BoxGeometry(0.5, 0.55, 0.35);
  const torsoMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
  const torso = new THREE.Mesh(torsoGeo, torsoMat);
  torso.position.y = 1.35;
  aunty.add(torso);

  const headGeo = new THREE.SphereGeometry(0.22, 12, 12);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.6 });
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.8;
  aunty.add(head);

  const bunGeo = new THREE.SphereGeometry(0.14, 10, 10);
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const bun = new THREE.Mesh(bunGeo, hairMat);
  bun.position.set(0, 1.9, -0.18);
  aunty.add(bun);

  const armGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.45, 8);
  const arm = new THREE.Mesh(armGeo, skinMat);
  arm.position.set(0.38, 1.3, 0.15);
  arm.rotation.x = -Math.PI / 4;
  aunty.add(arm);

  const belanMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
  const belanGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.65, 8);
  const belan = new THREE.Mesh(belanGeo, belanMat);
  belan.name = 'belanWeapon';
  belan.position.set(0.42, 1.45, 0.4);
  belan.rotation.x = Math.PI / 3;
  belan.rotation.z = 0.2;
  aunty.add(belan);

  return aunty;
}

// -------------------------------------------------------------
// 4. Procedural Uncle / Sharma Ji (Lungi & Gamchha)
// -------------------------------------------------------------
export function createUncle(lungiColor: number = 0x0284c7): THREE.Group {
  const uncle = new THREE.Group();
  uncle.name = 'UncleNPC';

  const lungiMat = new THREE.MeshStandardMaterial({ color: lungiColor, roughness: 0.85 });
  const lungiGeo = new THREE.CylinderGeometry(0.32, 0.42, 1.15, 12);
  const lungi = new THREE.Mesh(lungiGeo, lungiMat);
  lungi.position.y = 0.58;
  lungi.castShadow = true;
  uncle.add(lungi);

  const banyanMat = new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.9 });
  const banyanGeo = new THREE.BoxGeometry(0.48, 0.58, 0.32);
  const banyan = new THREE.Mesh(banyanGeo, banyanMat);
  banyan.position.y = 1.38;
  uncle.add(banyan);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 });
  const headGeo = new THREE.SphereGeometry(0.22, 12, 12);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.82;
  uncle.add(head);

  const stacheGeo = new THREE.BoxGeometry(0.18, 0.05, 0.06);
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const stache = new THREE.Mesh(stacheGeo, blackMat);
  stache.position.set(0, 1.76, 0.22);
  uncle.add(stache);

  const gamchhaMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 });
  const gamchhaGeo = new THREE.TorusGeometry(0.22, 0.06, 8, 16);
  const gamchha = new THREE.Mesh(gamchhaGeo, gamchhaMat);
  gamchha.position.set(0, 1.66, 0.05);
  gamchha.rotation.x = Math.PI / 2;
  uncle.add(gamchha);

  const paperMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.8 });
  const paperGeo = new THREE.BoxGeometry(0.3, 0.4, 0.05);
  const paper = new THREE.Mesh(paperGeo, paperMat);
  paper.position.set(0.36, 1.25, 0.2);
  paper.rotation.y = -0.4;
  uncle.add(paper);

  return uncle;
}

// -------------------------------------------------------------
// 5. Procedural Tommy (Indie Street Dog)
// -------------------------------------------------------------
export function createStreetDog(): THREE.Group {
  const dog = new THREE.Group();
  dog.name = 'TommyDog';

  const furMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.8 });

  const bodyGeo = new THREE.BoxGeometry(0.36, 0.36, 0.75);
  const body = new THREE.Mesh(bodyGeo, furMat);
  body.position.y = 0.42;
  body.castShadow = true;
  dog.add(body);

  const headGeo = new THREE.BoxGeometry(0.26, 0.26, 0.32);
  const head = new THREE.Mesh(headGeo, furMat);
  head.position.set(0, 0.62, -0.42);
  dog.add(head);

  const snoutGeo = new THREE.BoxGeometry(0.16, 0.14, 0.2);
  const snout = new THREE.Mesh(snoutGeo, darkMat);
  snout.position.set(0, 0.58, -0.62);
  dog.add(snout);

  const earGeo = new THREE.ConeGeometry(0.08, 0.16, 4);
  const earL = new THREE.Mesh(earGeo, furMat);
  earL.position.set(-0.12, 0.8, -0.38);
  dog.add(earL);

  const earR = new THREE.Mesh(earGeo, furMat);
  earR.position.set(0.12, 0.8, -0.38);
  dog.add(earR);

  const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.32, 6);
  const positions = [
    [-0.14, 0.16, -0.22],
    [0.14, 0.16, -0.22],
    [-0.14, 0.16, 0.22],
    [0.14, 0.16, 0.22],
  ];
  positions.forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(x, y, z);
    dog.add(leg);
  });

  const tailGeo = new THREE.CylinderGeometry(0.04, 0.03, 0.35, 6);
  const tail = new THREE.Mesh(tailGeo, furMat);
  tail.name = 'dogTail';
  tail.position.set(0, 0.55, 0.45);
  tail.rotation.x = -0.8;
  dog.add(tail);

  return dog;
}

// -------------------------------------------------------------
// 6. Procedural Desi Cow / Nandi
// -------------------------------------------------------------
export function createDesiCow(): THREE.Group {
  const cow = new THREE.Group();
  cow.name = 'DesiCow';

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.5, metalness: 0.3 });

  const bodyGeo = new THREE.BoxGeometry(0.9, 1.0, 1.8);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 1.05;
  body.castShadow = true;
  cow.add(body);

  const humpGeo = new THREE.SphereGeometry(0.35, 10, 10);
  const hump = new THREE.Mesh(humpGeo, bodyMat);
  hump.position.set(0, 1.62, -0.35);
  cow.add(hump);

  const headGeo = new THREE.BoxGeometry(0.5, 0.55, 0.65);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(0, 1.38, -1.05);
  cow.add(head);

  // Golden Bell around neck
  const bellMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.8, roughness: 0.2 });
  const bellGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.16, 8);
  const bell = new THREE.Mesh(bellGeo, bellMat);
  bell.position.set(0, 0.95, -0.85);
  cow.add(bell);

  const hornGeo = new THREE.ConeGeometry(0.08, 0.38, 6);
  const hornL = new THREE.Mesh(hornGeo, hornMat);
  hornL.position.set(-0.25, 1.74, -1.05);
  hornL.rotation.z = 0.4;
  cow.add(hornL);

  const hornR = new THREE.Mesh(hornGeo, hornMat);
  hornR.position.set(0.25, 1.74, -1.05);
  hornR.rotation.z = -0.4;
  cow.add(hornR);

  const legGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.65, 8);
  const legCoords = [
    [-0.32, 0.32, -0.6],
    [0.32, 0.32, -0.6],
    [-0.32, 0.32, 0.6],
    [0.32, 0.32, 0.6],
  ];
  legCoords.forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(x, y, z);
    cow.add(leg);
  });

  return cow;
}

// -------------------------------------------------------------
// 7. Cartoon Goat / Bakri
// -------------------------------------------------------------
export function createCartoonGoat(): THREE.Group {
  const goat = new THREE.Group();
  goat.name = 'CartoonGoat';

  const furMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }); // Warm brown
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.4 });

  const bodyGeo = new THREE.BoxGeometry(0.45, 0.5, 0.8);
  const body = new THREE.Mesh(bodyGeo, furMat);
  body.position.y = 0.55;
  goat.add(body);

  const headGeo = new THREE.BoxGeometry(0.25, 0.28, 0.35);
  const head = new THREE.Mesh(headGeo, furMat);
  head.position.set(0, 0.8, -0.4);
  goat.add(head);

  // Tiny horns
  const hornGeo = new THREE.ConeGeometry(0.04, 0.2, 6);
  const h1 = new THREE.Mesh(hornGeo, hornMat);
  h1.position.set(-0.08, 1.0, -0.38);
  h1.rotation.x = -0.4;
  goat.add(h1);

  const h2 = new THREE.Mesh(hornGeo, hornMat);
  h2.position.set(0.08, 1.0, -0.38);
  h2.rotation.x = -0.4;
  goat.add(h2);

  // Floppy ears
  const earGeo = new THREE.BoxGeometry(0.18, 0.05, 0.08);
  const ear = new THREE.Mesh(earGeo, furMat);
  ear.position.set(0, 0.88, -0.38);
  goat.add(ear);

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.35, 6);
  [[-0.15, -0.25], [0.15, -0.25], [-0.15, 0.25], [0.15, 0.25]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(x, 0.18, z);
    goat.add(leg);
  });

  return goat;
}

// -------------------------------------------------------------
// 8. Cartoon Banyan / Peepal Tree (Puffy Clouds 3D Style)
// -------------------------------------------------------------
export function createCartoonBanyanTree(scale: number = 1.0): THREE.Group {
  const tree = new THREE.Group();
  tree.name = 'CartoonBanyanTree';

  // Twisted Wood Trunk
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x603813, // Warm chocolate bark
    roughness: 0.9,
  });
  const trunkGeo = new THREE.CylinderGeometry(0.7 * scale, 1.2 * scale, 5 * scale, 8);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 2.5 * scale;
  trunk.castShadow = true;
  tree.add(trunk);

  // Big Puffy Cartoon Foliage Clusters (Lime & Emerald)
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6 });
  const leafMat3 = new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.6 });

  const foliageClusters = [
    { x: 0, y: 5.8 * scale, z: 0, r: 2.8 * scale, mat: leafMat1 },
    { x: -1.8 * scale, y: 5.2 * scale, z: 1.2 * scale, r: 2.2 * scale, mat: leafMat2 },
    { x: 1.8 * scale, y: 5.0 * scale, z: -1.0 * scale, r: 2.1 * scale, mat: leafMat3 },
    { x: 1.2 * scale, y: 5.4 * scale, z: 1.6 * scale, r: 2.0 * scale, mat: leafMat1 },
    { x: -1.4 * scale, y: 5.6 * scale, z: -1.5 * scale, r: 2.3 * scale, mat: leafMat2 },
    { x: 0, y: 7.2 * scale, z: 0, r: 1.8 * scale, mat: leafMat3 },
  ];

  foliageClusters.forEach((c) => {
    const sphereGeo = new THREE.SphereGeometry(c.r, 12, 12);
    const sphere = new THREE.Mesh(sphereGeo, c.mat);
    sphere.position.set(c.x, c.y, c.z);
    sphere.castShadow = true;
    tree.add(sphere);
  });

  // Hanging aerial roots
  const rootGeo = new THREE.CylinderGeometry(0.06 * scale, 0.04 * scale, 3.2 * scale, 6);
  const r1 = new THREE.Mesh(rootGeo, trunkMat);
  r1.position.set(-1.6 * scale, 2.8 * scale, 0.8 * scale);
  tree.add(r1);

  const r2 = new THREE.Mesh(rootGeo, trunkMat);
  r2.position.set(1.4 * scale, 2.6 * scale, -0.6 * scale);
  tree.add(r2);

  return tree;
}

// -------------------------------------------------------------
// 9. Cartoon Village Temple / Mandir (Shikhar, Bell & Flag)
// -------------------------------------------------------------
export function createCartoonTemple(): THREE.Group {
  const mandir = new THREE.Group();
  mandir.name = 'CartoonMandir';

  // Red stone platform (Chabutra)
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.8 });
  const baseGeo = new THREE.BoxGeometry(9, 0.8, 9);
  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.position.y = 0.4;
  base.castShadow = true;
  mandir.add(base);

  // Steps
  const stepGeo = new THREE.BoxGeometry(3.5, 0.4, 1.4);
  const step = new THREE.Mesh(stepGeo, stoneMat);
  step.position.set(0, 0.2, 4.8);
  mandir.add(step);

  // White / Golden Sanctum Walls
  const sanctumMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.6 });
  const sanctumGeo = new THREE.BoxGeometry(6.5, 4.5, 6.5);
  const sanctum = new THREE.Mesh(sanctumGeo, sanctumMat);
  sanctum.position.y = 3.0;
  sanctum.castShadow = true;
  mandir.add(sanctum);

  // 4 Pillars at porch
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
  const pillarGeo = new THREE.CylinderGeometry(0.24, 0.28, 4.2, 10);
  const pL = new THREE.Mesh(pillarGeo, pillarMat);
  pL.position.set(-2.6, 2.9, 3.8);
  mandir.add(pL);

  const pR = new THREE.Mesh(pillarGeo, pillarMat);
  pR.position.set(2.6, 2.9, 3.8);
  mandir.add(pR);

  // High Stepped Conical Shikhar (Tower)
  const shikharMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 });
  const shikharGeo = new THREE.ConeGeometry(3.4, 5.5, 4);
  const shikhar = new THREE.Mesh(shikharGeo, shikharMat);
  shikhar.position.y = 7.8;
  shikhar.rotation.y = Math.PI / 4;
  shikhar.castShadow = true;
  mandir.add(shikhar);

  // Golden Kalash on top
  const kalashMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.9, roughness: 0.1 });
  const kalashGeo = new THREE.SphereGeometry(0.35, 10, 10);
  const kalash = new THREE.Mesh(kalashGeo, kalashMat);
  kalash.position.y = 10.8;
  mandir.add(kalash);

  // Fluttering Saffron Triangular Flag (Dhwaja)
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5, side: THREE.DoubleSide });
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(1.6, 0.4);
  flagShape.lineTo(0, 0.8);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape);
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0.05, 10.9, 0);
  flag.rotation.y = Math.PI / 2;
  mandir.add(flag);

  // Brass Temple Bell (Ghanti)
  const bellMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.85, roughness: 0.2 });
  const bellGeo = new THREE.CylinderGeometry(0.14, 0.28, 0.4, 10);
  const bell = new THREE.Mesh(bellGeo, bellMat);
  bell.position.set(0, 4.4, 3.8);
  mandir.add(bell);

  return mandir;
}

// -------------------------------------------------------------
// 10. Cartoon Village Stone Well / Kuaan
// -------------------------------------------------------------
export function createCartoonWell(): THREE.Group {
  const well = new THREE.Group();
  well.name = 'CartoonWell';

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });

  // Circular Stone Wall
  const wallGeo = new THREE.CylinderGeometry(1.6, 1.8, 1.2, 16);
  const wall = new THREE.Mesh(wallGeo, stoneMat);
  wall.position.y = 0.6;
  wall.castShadow = true;
  well.add(wall);

  // Deep Water disc
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.1, metalness: 0.5 });
  const waterGeo = new THREE.CircleGeometry(1.3, 16);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.5;
  well.add(water);

  // Upright Wooden Gallows
  const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8);
  const postL = new THREE.Mesh(postGeo, woodMat);
  postL.position.set(-1.2, 1.7, 0);
  well.add(postL);

  const postR = new THREE.Mesh(postGeo, woodMat);
  postR.position.set(1.2, 1.7, 0);
  well.add(postR);

  // Top beam
  const beamGeo = new THREE.BoxGeometry(2.6, 0.15, 0.15);
  const beam = new THREE.Mesh(beamGeo, woodMat);
  beam.position.set(0, 2.7, 0);
  well.add(beam);

  // Pulley (Girni)
  const pulleyGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.1, 12);
  const pulley = new THREE.Mesh(pulleyGeo, woodMat);
  pulley.rotation.z = Math.PI / 2;
  pulley.position.set(0, 2.5, 0);
  well.add(pulley);

  // Metal Bucket
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 });
  const bucketGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.35, 10);
  const bucket = new THREE.Mesh(bucketGeo, bucketMat);
  bucket.position.set(0, 1.6, 0);
  well.add(bucket);

  return well;
}

// -------------------------------------------------------------
// 11. Cartoon Bullock Cart / Bail-Gadi
// -------------------------------------------------------------
export function createCartoonBullockCart(): THREE.Group {
  const cart = new THREE.Group();
  cart.name = 'BullockCart';

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });

  // Chassis Bed
  const bedGeo = new THREE.BoxGeometry(2.2, 0.2, 3.4);
  const bed = new THREE.Mesh(bedGeo, woodMat);
  bed.position.y = 1.1;
  bed.castShadow = true;
  cart.add(bed);

  // Side Railings
  const railGeo = new THREE.BoxGeometry(0.1, 0.6, 3.4);
  const railL = new THREE.Mesh(railGeo, woodMat);
  railL.position.set(-1.05, 1.45, 0);
  cart.add(railL);

  const railR = new THREE.Mesh(railGeo, woodMat);
  railR.position.set(1.05, 1.45, 0);
  cart.add(railR);

  // Big Spoked Wooden Wheels
  const wheelGeo = new THREE.CylinderGeometry(1.0, 1.0, 0.18, 16);
  const wL = new THREE.Mesh(wheelGeo, wheelMat);
  wL.rotation.z = Math.PI / 2;
  wL.position.set(-1.25, 1.0, 0);
  wL.castShadow = true;
  cart.add(wL);

  const wR = new THREE.Mesh(wheelGeo, wheelMat);
  wR.rotation.z = Math.PI / 2;
  wR.position.set(1.25, 1.0, 0);
  wR.castShadow = true;
  cart.add(wR);

  // Piles of Golden Straw on cart
  const strawMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.95 });
  const strawGeo = new THREE.DodecahedronGeometry(0.9);
  const straw = new THREE.Mesh(strawGeo, strawMat);
  straw.position.set(0, 1.8, -0.2);
  cart.add(straw);

  return cart;
}

// -------------------------------------------------------------
// 12. Cartoon Boundary Perimeter Fence with Colorful Buntings
// -------------------------------------------------------------
export function createPerimeterFence(width: number): THREE.Group {
  const fence = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const flagColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0xec4899];

  const postCount = Math.floor(width / 4);
  for (let i = 0; i <= postCount; i++) {
    const x = -width / 2 + i * 4;
    const postGeo = new THREE.BoxGeometry(0.25, 1.8, 0.25);
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set(x, 0.9, 0);
    fence.add(post);

    // Colorful triangle bunting on top
    if (i < postCount) {
      const col = flagColors[i % flagColors.length];
      const flagMat = new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide });
      const fGeo = new THREE.ConeGeometry(0.3, 0.5, 3);
      const f = new THREE.Mesh(fGeo, flagMat);
      f.rotation.z = Math.PI;
      f.position.set(x + 2, 1.4, 0);
      fence.add(f);
    }
  }

  // Horizontal rails
  const railGeo = new THREE.BoxGeometry(width, 0.12, 0.1);
  const r1 = new THREE.Mesh(railGeo, woodMat);
  r1.position.set(0, 0.6, 0);
  fence.add(r1);

  const r2 = new THREE.Mesh(railGeo, woodMat);
  r2.position.set(0, 1.2, 0);
  fence.add(r2);

  return fence;
}

// -------------------------------------------------------------
// 13. Procedural Handpump (Gaon Mode)
// -------------------------------------------------------------
export function createDesiHandpump(): THREE.Group {
  const hp = new THREE.Group();
  hp.name = 'DesiHandpump';

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x166534,
    roughness: 0.4,
    metalness: 0.8,
  });

  const baseGeo = new THREE.CylinderGeometry(1.4, 1.5, 0.2, 16);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.1;
  base.receiveShadow = true;
  hp.add(base);

  const bodyGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.5, 12);
  const body = new THREE.Mesh(bodyGeo, ironMat);
  body.position.y = 0.85;
  body.castShadow = true;
  hp.add(body);

  const spoutGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.55, 8);
  const spout = new THREE.Mesh(spoutGeo, ironMat);
  spout.position.set(0, 0.95, -0.4);
  spout.rotation.x = Math.PI / 3;
  hp.add(spout);

  const handleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.3, 8);
  const handle = new THREE.Mesh(handleGeo, ironMat);
  handle.position.set(0, 1.45, 0.65);
  handle.rotation.x = -0.5;
  hp.add(handle);

  return hp;
}

// -------------------------------------------------------------
// 14. Procedural Chai Stall / Tapri
// -------------------------------------------------------------
export function createChaiTapri(): THREE.Group {
  const stall = new THREE.Group();
  stall.name = 'ChaiTapri';

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.9, roughness: 0.2 });

  const tableGeo = new THREE.BoxGeometry(2.4, 1.0, 1.2);
  const table = new THREE.Mesh(tableGeo, woodMat);
  table.position.y = 0.5;
  table.castShadow = true;
  stall.add(table);

  const kettleGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.45, 12);
  const kettle = new THREE.Mesh(kettleGeo, steelMat);
  kettle.position.set(-0.6, 1.22, 0);
  stall.add(kettle);

  const trayGeo = new THREE.BoxGeometry(0.8, 0.08, 0.6);
  const tray = new THREE.Mesh(trayGeo, steelMat);
  tray.position.set(0.4, 1.04, 0);
  stall.add(tray);

  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.8 });
  const canopyGeo = new THREE.BoxGeometry(2.8, 0.15, 1.8);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 2.5, 0);
  canopy.rotation.x = 0.1;
  stall.add(canopy);

  const pillarGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6);
  const p1 = new THREE.Mesh(pillarGeo, woodMat);
  p1.position.set(-1.2, 1.5, -0.6);
  stall.add(p1);

  const p2 = new THREE.Mesh(pillarGeo, woodMat);
  p2.position.set(1.2, 1.5, -0.6);
  stall.add(p2);

  return stall;
}

// -------------------------------------------------------------
// 15. Procedural Mohalla House / Haveli (City & Night Mode)
// -------------------------------------------------------------
export function createMohallaHouse(colorHex: number, height: number = 8): THREE.Group {
  const house = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.85,
    metalness: 0.05,
  });

  const bldgGeo = new THREE.BoxGeometry(6, height, 6);
  const bldg = new THREE.Mesh(bldgGeo, wallMat);
  bldg.position.y = height / 2;
  bldg.castShadow = true;
  bldg.receiveShadow = true;
  house.add(bldg);

  const parapetGeo = new THREE.BoxGeometry(6.2, 0.7, 6.2);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7 });
  const parapet = new THREE.Mesh(parapetGeo, trimMat);
  parapet.position.y = height + 0.35;
  house.add(parapet);

  const tankGeo = new THREE.CylinderGeometry(0.65, 0.65, 1.1, 12);
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.2 });
  const tank = new THREE.Mesh(tankGeo, tankMat);
  tank.position.set(1.5, height + 1.25, 1.5);
  tank.castShadow = true;
  house.add(tank);

  const windowMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3 });
  for (let floorY = 2.5; floorY < height - 1; floorY += 2.8) {
    const winGeo = new THREE.BoxGeometry(1.2, 1.4, 0.15);
    const win1 = new THREE.Mesh(winGeo, windowMat);
    win1.position.set(-1.6, floorY, 3.05);
    house.add(win1);

    const win2 = new THREE.Mesh(winGeo, windowMat);
    win2.position.set(1.6, floorY, 3.05);
    house.add(win2);
  }

  const clothMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.9 });
  const clothGeo = new THREE.BoxGeometry(2.4, 0.8, 0.05);
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0, height + 0.6, -1.8);
  cloth.rotation.z = 0.08;
  house.add(cloth);

  return house;
}

// -------------------------------------------------------------
// 16. Procedural Gaon Jhopdi (Village Mud Hut)
// -------------------------------------------------------------
export function createVillageHut(thatchColor: number = 0xd97706): THREE.Group {
  const hut = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xb45309, // Rich warm clay
    roughness: 0.95,
  });
  const wallGeo = new THREE.BoxGeometry(5.2, 3.4, 4.6);
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.y = 1.7;
  wall.castShadow = true;
  wall.receiveShadow = true;
  hut.add(wall);

  // Thatched Straw Roof (Curved pyramidal cartoon look)
  const roofMat = new THREE.MeshStandardMaterial({
    color: thatchColor,
    roughness: 0.9,
  });
  const roofGeo = new THREE.ConeGeometry(4.4, 2.4, 4);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 4.4;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  hut.add(roof);

  // Wooden Doorway
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
  const doorGeo = new THREE.BoxGeometry(1.3, 2.3, 0.2);
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, 1.15, 2.35);
  hut.add(door);

  return hut;
}

// -------------------------------------------------------------
// 17. Procedural Flying Chappal Projectile
// -------------------------------------------------------------
export function createChappalMesh(type: 'hawai' | 'rocket' | 'triple' | 'bomb'): THREE.Group {
  const group = new THREE.Group();

  let soleColor = 0xf8fafc;
  let strapColor = 0x2563eb;

  if (type === 'rocket') {
    soleColor = 0xffedd5;
    strapColor = 0xdc2626;
  } else if (type === 'triple') {
    soleColor = 0xecfdf5;
    strapColor = 0x059669;
  } else if (type === 'bomb') {
    soleColor = 0xfef08a;
    strapColor = 0xb91c1c;
  }

  const soleGeo = new THREE.BoxGeometry(0.35, 0.06, 0.7);
  const soleMat = new THREE.MeshStandardMaterial({
    color: soleColor,
    roughness: 0.5,
  });
  const sole = new THREE.Mesh(soleGeo, soleMat);
  group.add(sole);

  const strapMat = new THREE.MeshStandardMaterial({
    color: strapColor,
    roughness: 0.4,
    metalness: 0.2,
  });
  const strapGeo = new THREE.TorusGeometry(0.12, 0.025, 6, 8);
  const strap = new THREE.Mesh(strapGeo, strapMat);
  strap.position.set(0, 0.06, -0.08);
  strap.rotation.x = Math.PI / 2;
  group.add(strap);

  if (type === 'rocket') {
    const flameGeo = new THREE.ConeGeometry(0.1, 0.35, 8);
    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xff4500,
      emissive: 0xff3b00,
      emissiveIntensity: 1.5,
    });
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(0, 0, 0.45);
    flame.rotation.x = -Math.PI / 2;
    group.add(flame);
  } else if (type === 'bomb') {
    const fuseGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6);
    const fuseMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff0000, emissiveIntensity: 2.0 });
    const fuse = new THREE.Mesh(fuseGeo, fuseMat);
    fuse.position.set(0, 0.12, 0.2);
    group.add(fuse);
  }

  return group;
}

// -------------------------------------------------------------
// 18. City / Night Street Lamp (with toggleable bulb emissive)
// -------------------------------------------------------------
export function createStreetLamp(isLit: boolean = false): THREE.Group {
  const group = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 6.2, 8), poleMat);
  pole.position.y = 3.1;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), poleMat);
  arm.position.set(0.65, 6.0, 0);
  group.add(arm);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: isLit ? 0xfef08a : 0x94a3b8,
    emissive: isLit ? 0xfbbf24 : 0x000000,
    emissiveIntensity: isLit ? 2.4 : 0,
    roughness: 0.2,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), bulbMat);
  bulb.position.set(1.3, 5.8, 0);
  bulb.name = 'lampBulb';
  group.add(bulb);

  return group;
}

// -------------------------------------------------------------
// 19. Desi Electric Transformer Pole (sparks on Bijli Gul!)
// -------------------------------------------------------------
export function createTransformerPole(): THREE.Group {
  const group = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.4 });
  const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.2, 8), poleMat);
  poleL.position.set(-0.9, 3.6, 0);
  group.add(poleL);

  const poleR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.2, 8), poleMat);
  poleR.position.set(0.9, 3.6, 0);
  group.add(poleR);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.2), poleMat);
  bar.position.set(0, 4.4, 0);
  group.add(bar);

  const boxMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 1.1), boxMat);
  box.position.set(0, 5.15, 0);
  group.add(box);

  const warnMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.3 });
  const warn = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.06), warnMat);
  warn.position.set(0, 5.15, 0.58);
  group.add(warn);

  return group;
}

// -------------------------------------------------------------
// 20. Village Sarson (Mustard) Field Patch
// -------------------------------------------------------------
export function createSarsonPatch(w: number, d: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, d);
  const mat = new THREE.MeshStandardMaterial({
    map: getSarsonTexture(),
    roughness: 0.88,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  mesh.receiveShadow = true;
  return mesh;
}

// -------------------------------------------------------------
// 21. Floating Mid-Air Power-Up Rotating Beacon
// -------------------------------------------------------------
export function createPowerUpMesh(colorHex: string): THREE.Group {
  const group = new THREE.Group();

  const orbGeo = new THREE.OctahedronGeometry(0.95, 1);
  const orbMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 1.15,
    roughness: 0.15,
    metalness: 0.45,
  });
  const orb = new THREE.Mesh(orbGeo, orbMat);
  orb.name = 'powerOrb';
  group.add(orb);

  const ringGeo = new THREE.TorusGeometry(1.42, 0.11, 8, 22);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 0.85,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.name = 'powerRing';
  group.add(ring);

  // Beacon light pillar visible from the sky
  const beamGeo = new THREE.CylinderGeometry(0.28, 0.65, 9.0, 10, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = -2.8;
  group.add(beam);

  return group;
}

// -------------------------------------------------------------
// 22. Golden VIP Target Halo
// -------------------------------------------------------------
export function createVipHalo(): THREE.Group {
  const group = new THREE.Group();
  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    metalness: 0.8,
    roughness: 0.1,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 8, 20), haloMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.15;
  group.add(ring);

  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 6, 16), haloMat);
  crown.rotation.x = Math.PI / 2;
  crown.position.y = 2.65;
  group.add(crown);

  return group;
}

// -------------------------------------------------------------
// 23. Red LPG Gas Cylinder (explodes in a chain reaction!)
// -------------------------------------------------------------
export function createLPGCylinder(): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.5 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.2, 12), darkMat);
  base.position.y = 0.1;
  group.add(base);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.35, 14), redMat);
  body.position.y = 0.85;
  group.add(body);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
  dome.position.y = 1.5;
  group.add(dome);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.495, 0.495, 0.14, 14),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  stripe.position.y = 1.05;
  group.add(stripe);

  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.26, 8, 1, true), darkMat);
  guard.position.y = 2.02;
  group.add(guard);

  return group;
}

// -------------------------------------------------------------
// 24. Golden Samosa Bonus Target
// -------------------------------------------------------------
export function createGoldenSamosa(): THREE.Group {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.05,
    metalness: 0.72,
    roughness: 0.18,
  });
  const samosa = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.75, 3), goldMat);
  samosa.rotation.z = Math.PI * 0.15;
  group.add(samosa);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.4, 0.1, 6, 20),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  // Soft vertical golden light beam so health Samosas stand out clearly across the map
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.48, 7.5, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    })
  );
  beam.position.y = -2.0;
  group.add(beam);

  return group;
}

// -------------------------------------------------------------
// 25. Festive Indian Mela Arch Gate
// -------------------------------------------------------------
export function createMelaArch(): THREE.Group {
  const group = new THREE.Group();
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.45 });
  const bulbColors = [0xfef08a, 0x38bdf8, 0xfb7185, 0x4ade80];

  [-6, 6].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.5, 1.1), pillarMat);
    pillar.position.set(px, 4.25, 0);
    group.add(pillar);
  });

  const beam = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.6, 1.4), topMat);
  beam.position.set(0, 8.6, 0);
  group.add(beam);

  for (let i = 0; i < 9; i++) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 8),
      new THREE.MeshBasicMaterial({ color: bulbColors[i % bulbColors.length] })
    );
    bulb.position.set(-5.6 + i * 1.4, 7.6, 0.8);
    group.add(bulb);
  }

  return group;
}

// Helper: Procedural painted signboard texture for Mela stalls & rides
function makeMelaSignTexture(label: string, bgColor: string, textColor: string = '#ffffff'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = textColor;
  ctx.font = 'bold 28px Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -------------------------------------------------------------
// 26. Giant Indian Mela Ferris Wheel (Bada Jhula!)
// -------------------------------------------------------------
export function createFerrisWheel(): {
  group: THREE.Group;
  wheelGroup: THREE.Group;
  gondolas: THREE.Group[];
} {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.45, roughness: 0.4 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.35,
    metalness: 0.5,
    roughness: 0.3,
  });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

  // Heavy base platform
  const platform = new THREE.Mesh(new THREE.BoxGeometry(11, 0.7, 9), baseMat);
  platform.position.y = 0.35;
  group.add(platform);

  // Twin A-frame support legs
  const legGeo = new THREE.CylinderGeometry(0.28, 0.42, 16.5, 8);
  [-2.7, 2.7].forEach((zOff) => {
    const legL = new THREE.Mesh(legGeo, steelMat);
    legL.position.set(-3.4, 7.6, zOff);
    legL.rotation.z = -0.22;
    group.add(legL);

    const legR = new THREE.Mesh(legGeo, steelMat);
    legR.position.set(3.4, 7.6, zOff);
    legR.rotation.z = 0.22;
    group.add(legR);
  });

  // Central hub axle
  const hubY = 14.8;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 6.2, 12), rimMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = hubY;
  group.add(axle);

  // Rotating Wheel Group
  const wheelGroup = new THREE.Group();
  wheelGroup.position.y = hubY;
  group.add(wheelGroup);

  const radius = 11.2;
  const rimGeo = new THREE.TorusGeometry(radius, 0.24, 8, 32);
  [-1.9, 1.9].forEach((zOff) => {
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.z = zOff;
    wheelGroup.add(rim);
  });

  const gondolaColors = [0xff006e, 0x06d6a0, 0x38bdf8, 0xfbbf24, 0xa855f7, 0xf97316];
  const gondolas: THREE.Group[] = [];
  const count = 12;

  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const gx = Math.cos(ang) * radius;
    const gy = Math.sin(ang) * radius;

    // Twin radial spokes
    [-1.9, 1.9].forEach((zOff) => {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, radius, 6), steelMat);
      spoke.position.set(gx * 0.5, gy * 0.5, zOff);
      spoke.rotation.z = ang - Math.PI / 2;
      wheelGroup.add(spoke);
    });

    // Crossbar & hanging gondola cabin
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.0, 6), rimMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(gx, gy, 0);
    wheelGroup.add(bar);

    const gondola = new THREE.Group();
    gondola.position.set(gx, gy, 0);

    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6), steelMat);
    hanger.position.y = -0.65;
    gondola.add(hanger);

    const cabColor = gondolaColors[i % gondolaColors.length];
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 1.35, 2.2),
      new THREE.MeshStandardMaterial({ color: cabColor, roughness: 0.45 })
    );
    cabin.position.y = -1.65;
    gondola.add(cabin);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 0.65, 4),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 })
    );
    roof.position.y = -0.82;
    roof.rotation.y = Math.PI / 4;
    gondola.add(roof);

    wheelGroup.add(gondola);
    gondolas.push(gondola);
  }

  return { group, wheelGroup, gondolas };
}

// -------------------------------------------------------------
// 27. Merry-Go-Round (Chakri Carousel)
// -------------------------------------------------------------
export function createMerryGoRound(): {
  group: THREE.Group;
  rotorGroup: THREE.Group;
  horses: THREE.Group[];
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.65, 24), baseMat);
  base.position.y = 0.32;
  group.add(base);

  const rotorGroup = new THREE.Group();
  group.add(rotorGroup);

  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(6.6, 6.8, 0.35, 24),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.45 })
  );
  deck.position.y = 0.78;
  rotorGroup.add(deck);

  const centerPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.15, 5.2, 14), goldMat);
  centerPillar.position.y = 3.4;
  rotorGroup.add(centerPillar);

  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(7.1, 2.8, 16),
    new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.4 })
  );
  canopy.position.y = 6.9;
  rotorGroup.add(canopy);

  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.5, 8), goldMat);
  finial.position.y = 8.9;
  rotorGroup.add(finial);

  const horseColors = [0xffffff, 0xfb7185, 0x38bdf8, 0xfbbf24, 0x4ade80, 0xf472b6, 0xa78bfa, 0xf97316];
  const horses: THREE.Group[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = 4.9;
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.1, 8), goldMat);
    pole.position.set(px, 3.4, pz);
    rotorGroup.add(pole);

    const horse = new THREE.Group();
    horse.position.set(px, 2.0, pz);
    horse.rotation.y = -a;

    const hMat = new THREE.MeshStandardMaterial({ color: horseColors[i % horseColors.length], roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 1.3), hMat);
    horse.add(body);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 0.36), hMat);
    neck.position.set(0, 0.45, 0.45);
    neck.rotation.x = -0.35;
    horse.add(neck);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.55), goldMat);
    saddle.position.y = 0.28;
    horse.add(saddle);

    rotorGroup.add(horse);
    horses.push(horse);
  }

  return { group, rotorGroup, horses };
}

// -------------------------------------------------------------
// 28. Colombus / Naav Jhula (Pirate Boat Swing)
// -------------------------------------------------------------
export function createPirateSwing(): {
  group: THREE.Group;
  swingPivot: THREE.Group;
} {
  const group = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.45, roughness: 0.4 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.3 });

  const pivotY = 12.2;
  const legGeo = new THREE.CylinderGeometry(0.24, 0.36, 13.4, 8);
  [-2.6, 2.6].forEach((zOff) => {
    const l1 = new THREE.Mesh(legGeo, legMat);
    l1.position.set(-3.2, 6.2, zOff);
    l1.rotation.z = -0.25;
    group.add(l1);
    const l2 = new THREE.Mesh(legGeo, legMat);
    l2.position.set(3.2, 6.2, zOff);
    l2.rotation.z = 0.25;
    group.add(l2);
  });

  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 6.2, 10), goldMat);
  topBar.rotation.x = Math.PI / 2;
  topBar.position.y = pivotY;
  group.add(topBar);

  const swingPivot = new THREE.Group();
  swingPivot.position.y = pivotY;
  group.add(swingPivot);

  [-1.3, 1.3].forEach((zOff) => {
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9.8, 6), goldMat);
    armL.position.set(-1.4, -4.7, zOff);
    armL.rotation.z = -0.25;
    swingPivot.add(armL);
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9.8, 6), goldMat);
    armR.position.set(1.4, -4.7, zOff);
    armR.rotation.z = 0.25;
    swingPivot.add(armR);
  });

  // Colorful curved Naav / Dragon boat hull
  const boatMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.4 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.65, 2.8), boatMat);
  hull.position.y = -9.4;
  swingPivot.add(hull);

  const prowL = new THREE.Mesh(new THREE.ConeGeometry(1.35, 3.2, 4), goldMat);
  prowL.rotation.z = Math.PI / 2;
  prowL.position.set(-5.7, -8.3, 0);
  swingPivot.add(prowL);

  const prowR = new THREE.Mesh(new THREE.ConeGeometry(1.35, 3.2, 4), goldMat);
  prowR.rotation.z = -Math.PI / 2;
  prowR.position.set(5.7, -8.3, 0);
  swingPivot.add(prowR);

  return { group, swingPivot };
}

// -------------------------------------------------------------
// 29. Maut Ka Kuan (Well of Death + Stunt Bike!)
// -------------------------------------------------------------
export function createMautKaKuan(): {
  group: THREE.Group;
  bikePivot: THREE.Group;
} {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.35 });

  // Outer conical/cylindrical wooden arena wall (radius 9.2, height 7.5)
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(9.6, 7.6, 7.4, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85, side: THREE.DoubleSide })
  );
  wall.position.y = 3.7;
  group.add(wall);

  const floor = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 0.3, 24), woodMat);
  floor.position.y = 0.15;
  group.add(floor);

  const topRim = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.32, 8, 28), trimMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = 7.4;
  group.add(topRim);

  // Overhead Maut Ka Kuan signboard arch
  const signTex = makeMelaSignTexture('MAUT KA KUAN', '#b91c1c', '#fef08a');
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 2.0, 0.45),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0x220000 })
  );
  signBoard.position.set(0, 9.2, 9.4);
  group.add(signBoard);

  [-4.0, 4.0].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.6, 8), goldMat);
    post.position.set(px, 8.2, 9.4);
    group.add(post);
  });

  // Stunt Motorcycle orbiting inside the well!
  const bikePivot = new THREE.Group();
  group.add(bikePivot);

  const bike = new THREE.Group();
  bike.position.set(8.3, 4.2, 0);
  bike.rotation.z = Math.PI / 2.25; // banked vertically on the wall!

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.55, 1.8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.5, roughness: 0.3 })
  );
  bike.add(body);
  const wheelGeo = new THREE.TorusGeometry(0.36, 0.1, 6, 12);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
  const wF = new THREE.Mesh(wheelGeo, tireMat);
  wF.rotation.y = Math.PI / 2;
  wF.position.set(0, -0.3, 0.72);
  bike.add(wF);
  const wB = new THREE.Mesh(wheelGeo, tireMat);
  wB.rotation.y = Math.PI / 2;
  wB.position.set(0, -0.3, -0.72);
  bike.add(wB);

  const rider = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.3 })
  );
  rider.position.set(0, 0.65, -0.1);
  bike.add(rider);

  bikePivot.add(bike);
  return { group, bikePivot };
}

// -------------------------------------------------------------
// 30. Indian Mela Mithai Stall (Jalebi, Gulab Jamun, Rasgulla, Barfi, Chaat, Kulfi)
// -------------------------------------------------------------
export function createMithaiStall(label: string, accentColorHex: number): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
  const counterMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
  const roofMat = new THREE.MeshStandardMaterial({ color: accentColorHex, roughness: 0.5 });

  // Stall counter
  const counter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.35, 2.4), counterMat);
  counter.position.set(0, 0.68, 0.3);
  group.add(counter);

  // Back wall
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.6, 0.25), woodMat);
  backWall.position.set(0, 1.8, -1.3);
  group.add(backWall);

  // Corner poles + awning canopy
  [-2.7, 2.7].forEach((px) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.8, 8), woodMat);
    pole.position.set(px, 1.9, 1.35);
    group.add(pole);
  });

  const awning = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.3, 3.6), roofMat);
  awning.position.set(0, 3.7, 0.15);
  awning.rotation.x = 0.16;
  group.add(awning);

  // Painted signboard
  const bgCss = `#${new THREE.Color(accentColorHex).getHexString()}`;
  const signTex = makeMelaSignTexture(label, bgCss, '#ffffff');
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 1.0, 0.18),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  sign.position.set(0, 4.35, 1.35);
  group.add(sign);

  // 3D Mithai Trays & Sweet Pyramids on the counter
  const trayMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.2 });
  const sweetColors = [0xf97316, 0x7c2d12, 0xf8fafc, 0xfde047, 0xec4899];
  [-1.5, 0, 1.5].forEach((tx, idx) => {
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.1, 14), trayMat);
    tray.position.set(tx, 1.41, 0.35);
    group.add(tray);

    const sweetMat = new THREE.MeshStandardMaterial({
      color: sweetColors[(idx + label.length) % sweetColors.length],
      roughness: 0.35,
    });
    for (let s = 0; s < 4; s++) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), sweetMat);
      const a = (s / 3) * Math.PI * 2;
      ball.position.set(
        tx + (s === 3 ? 0 : Math.cos(a) * 0.22),
        1.56 + (s === 3 ? 0.24 : 0),
        0.35 + (s === 3 ? 0 : Math.sin(a) * 0.22)
      );
      group.add(ball);
    }
  });

  return group;
}

// -------------------------------------------------------------
// 31. Mela Activity Booth (Balloon Shoot, Ring Toss, Magic Show)
// -------------------------------------------------------------
export function createMelaActivityBooth(
  title: string,
  kind: 'balloon' | 'ring' | 'magic'
): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const colorHex = kind === 'balloon' ? '#db2777' : kind === 'ring' ? '#0284c7' : '#7c3aed';

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.1, 3.0), frameMat);
  base.position.set(0, 0.55, 0);
  group.add(base);

  const backdrop = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 4.2, 0.3),
    new THREE.MeshStandardMaterial({ color: kind === 'magic' ? 0x312e81 : 0x0f172a, roughness: 0.7 })
  );
  backdrop.position.set(0, 2.6, -1.35);
  group.add(backdrop);

  const signTex = makeMelaSignTexture(title, colorHex, '#ffd166');
  const sign = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.15, 0.2), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 4.9, -1.1);
  group.add(sign);

  if (kind === 'balloon') {
    const bCols = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 5; c++) {
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 8, 8),
          new THREE.MeshStandardMaterial({ color: bCols[(r + c) % bCols.length], roughness: 0.25 })
        );
        b.position.set(-2.0 + c * 1.0, 2.2 + r * 1.0, -1.05);
        group.add(b);
      }
    }
  } else if (kind === 'ring') {
    const pegMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5, roughness: 0.3 });
    for (let i = 0; i < 6; i++) {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.7, 8), pegMat);
      peg.position.set(-2.0 + i * 0.8, 1.45, 0.2);
      group.add(peg);
    }
  } else {
    const hat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.9, 12),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.3 })
    );
    hat.position.set(0, 1.65, 0);
    group.add(hat);
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.08, 14),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 })
    );
    brim.position.set(0, 1.2, 0);
    group.add(brim);
  }

  return group;
}

// -------------------------------------------------------------
// 32. Floating 3D Mela Balloon
// -------------------------------------------------------------
export function createFloatingBalloon(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 10, 10),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.22, metalness: 0.1 })
  );
  sphere.scale.y = 1.18;
  group.add(sphere);

  const str = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 2.2, 4),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  );
  str.position.y = -1.7;
  group.add(str);
  return group;
}

// -------------------------------------------------------------
// 33. Fluffy 3D Sky Cloud (Badal Hazard)
// -------------------------------------------------------------
export function createSkyCloud(isStormy: boolean = false): THREE.Group {
  const group = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: isStormy ? 0x64748b : 0xf8fafc,
    roughness: 0.9,
    metalness: 0.02,
  });

  const puffs = [
    { x: 0, y: 0.35, z: 0, r: 1.35 },
    { x: -1.15, y: 0.05, z: 0.15, r: 1.05 },
    { x: 1.2, y: 0.08, z: -0.1, r: 1.08 },
    { x: -0.4, y: 0.2, z: 0.85, r: 0.9 },
    { x: 0.45, y: 0.2, z: -0.82, r: 0.88 },
  ];
  puffs.forEach((p) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(p.r, 10, 10), cloudMat);
    m.position.set(p.x, p.y, p.z);
    m.scale.y = 0.72;
    group.add(m);
  });

  return group;
}

// -------------------------------------------------------------
// 34. Animated 3D Flying Bird (Pakshi Hazard)
// -------------------------------------------------------------
export function createFlyingBird(): THREE.Group {
  const group = new THREE.Group();
  const bodyColor = Math.random() > 0.5 ? 0x1e293b : 0x7c2d12;
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.65 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), bodyMat);
  body.scale.set(0.95, 0.75, 1.55);
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), bodyMat);
  head.position.set(0, 0.18, 0.56);
  group.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 6), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.15, 0.82);
  group.add(beak);

  const wingGeo = new THREE.BoxGeometry(1.15, 0.08, 0.42);
  const wingLPivot = new THREE.Group();
  wingLPivot.name = 'wingL';
  wingLPivot.position.set(-0.22, 0.1, 0.05);
  const wingLMesh = new THREE.Mesh(wingGeo, wingMat);
  wingLMesh.position.x = -0.58;
  wingLPivot.add(wingLMesh);
  group.add(wingLPivot);

  const wingRPivot = new THREE.Group();
  wingRPivot.name = 'wingR';
  wingRPivot.position.set(0.22, 0.1, 0.05);
  const wingRMesh = new THREE.Mesh(wingGeo, wingMat);
  wingRMesh.position.x = 0.58;
  wingRPivot.add(wingRMesh);
  group.add(wingRPivot);

  return group;
}




