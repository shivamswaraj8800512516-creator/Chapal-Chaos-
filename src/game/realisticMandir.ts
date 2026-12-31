/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Authentic Indian Temples matching the Reference Artwork:
 * - Gawn Mandir (Village/Rainy): Warm cream sandstone & terracotta-red pillars, ribbed Nagara shikhara,
 *   hanging brass bells, glowing golden seated Ganesh murti inside sanctum, rustic "Gawn Mandir" board.
 * - Sahar Mandir (City/Night): Grand white marble & bright gold multi-shikhara temple, marble & gold
 *   balustrades, green hedges & flowers, glowing Ganesh murti, rustic "Sahar Mandir" board.
 */

import * as THREE from 'three';

export type MandirVariant = 'gawn' | 'sahar';

let _omTex: THREE.CanvasTexture | null = null;
const _signTexCache: Record<string, THREE.CanvasTexture> = {};

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function getOmEmblemTexture(bgHex: string, ringHex: string): THREE.CanvasTexture {
  if (_omTex && bgHex === '#fdf3df') return _omTex;
  const [c, ctx] = makeCanvas(256, 160);
  ctx.clearRect(0, 0, 256, 160);

  // Subtle decorative background plaque
  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.moveTo(128, 12);
  ctx.lineTo(242, 146);
  ctx.lineTo(14, 146);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ringHex;
  ctx.lineWidth = 7;
  ctx.stroke();

  // Crisp vivid vermilion-red Om (ॐ) symbol
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 84px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ॐ', 128, 102);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  if (bgHex === '#fdf3df') _omTex = tex;
  return tex;
}

function getMandirSignTexture(line1: string, line2: string): THREE.CanvasTexture {
  const key = `${line1}_${line2}`;
  if (_signTexCache[key]) return _signTexCache[key];
  const [c, ctx] = makeCanvas(256, 144);
  const grad = ctx.createLinearGradient(0, 0, 0, 144);
  grad.addColorStop(0, '#9d5928');
  grad.addColorStop(0.5, '#83461d');
  grad.addColorStop(1, '#683414');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 144);

  ctx.strokeStyle = '#47210a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 136);

  ctx.strokeStyle = 'rgba(55, 22, 6, 0.28)';
  ctx.lineWidth = 2;
  for (let y = 24; y < 130; y += 26) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(248, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#fffdf7';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(line1, 128, 60);
  ctx.fillText(line2, 128, 110);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _signTexCache[key] = tex;
  return tex;
}

function createMandirSignboard(line1: string, line2: string): THREE.Group {
  const sign = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f3e19, roughness: 0.9 });
  const frontMat = new THREE.MeshStandardMaterial({ map: getMandirSignTexture(line1, line2), roughness: 0.8 });

  const board = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.48, 0.14), [
    woodMat,
    woodMat,
    woodMat,
    woodMat,
    frontMat,
    woodMat,
  ]);
  board.position.set(0, 1.38, 0);
  board.castShadow = true;
  sign.add(board);

  [-1.02, 1.02].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.42, 0.18), woodMat);
    post.position.set(px, 0.71, -0.02);
    post.castShadow = true;
    sign.add(post);
  });
  return sign;
}

function createBrassBell(brassMat: THREE.Material, ropeMat: THREE.Material, scale: number = 1): THREE.Group {
  const g = new THREE.Group();
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.52 * scale, 6), ropeMat);
  chain.position.y = -0.26 * scale;
  g.add(chain);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12 * scale, 10, 8), brassMat);
  cap.position.y = -0.52 * scale;
  g.add(cap);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * scale, 0.24 * scale, 0.34 * scale, 14), brassMat);
  body.position.y = -0.7 * scale;
  g.add(body);

  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.06 * scale, 8, 6), brassMat);
  clapper.position.y = -0.9 * scale;
  g.add(clapper);
  return g;
}

function createGoldenGaneshMurti(goldMat: THREE.Material, glowMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  // Pedestal lotus seat
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 0.24, 14), goldMat);
  seat.position.y = 0.12;
  g.add(seat);

  // Golden circular prabhamandal halo behind the idol
  const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.06, 20), glowMat);
  halo.rotation.x = Math.PI / 2;
  halo.position.set(0, 1.05, -0.22);
  g.add(halo);

  // Crossed legs base & plump seated torso
  const legs = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), goldMat);
  legs.scale.set(1.25, 0.52, 0.92);
  legs.position.set(0, 0.42, 0.06);
  g.add(legs);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), goldMat);
  torso.scale.set(1.02, 1.15, 0.88);
  torso.position.set(0, 0.86, 0.02);
  g.add(torso);

  // 4 arms (blessings & emblems)
  [-1, 1].forEach((side) => {
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.28, 4, 6), goldMat);
    upper.position.set(side * 0.42, 1.04, 0.0);
    upper.rotation.z = -side * 0.55;
    g.add(upper);

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.26, 4, 6), goldMat);
    lower.position.set(side * 0.36, 0.74, 0.14);
    lower.rotation.z = side * 0.45;
    lower.rotation.x = -0.35;
    g.add(lower);
  });

  // Elephant head + large fanning ears + curved trunk + golden mukut crown
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), goldMat);
  head.position.set(0, 1.32, 0.06);
  g.add(head);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), goldMat);
    ear.scale.set(0.35, 1.1, 0.75);
    ear.position.set(side * 0.25, 1.34, 0.02);
    ear.rotation.y = side * 0.35;
    g.add(ear);
  });

  const trunk = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.048, 8, 12, Math.PI * 0.95), goldMat);
  trunk.position.set(0.04, 1.15, 0.24);
  trunk.rotation.y = Math.PI / 2;
  trunk.rotation.z = -0.35;
  g.add(trunk);

  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 10), goldMat);
  crown.position.set(0, 1.66, 0.05);
  g.add(crown);

  return g;
}

function createCurvedNagaraShikhara(
  mainMat: THREE.Material,
  ribMat: THREE.Material,
  goldMat: THREE.Material,
  flagMat: THREE.Material,
  height: number,
  baseRadius: number,
  withFlag: boolean
): THREE.Group {
  const g = new THREE.Group();
  const tiers = 6;
  const tierH = height / tiers;

  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const tNext = (i + 1) / tiers;
    // Convex Nagara shikhara curve
    const r0 = baseRadius * Math.cos(t * Math.PI * 0.37);
    const r1 = baseRadius * Math.cos(tNext * Math.PI * 0.37);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, tierH + 0.06, 8), mainMat);
    seg.rotation.y = Math.PI / 8;
    seg.position.y = i * tierH + tierH * 0.5;
    seg.castShadow = true;
    g.add(seg);

    // Horizontal decorative stone band
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r1 * 1.03, r1 * 1.05, tierH * 0.16, 8), ribMat);
    band.rotation.y = Math.PI / 8;
    band.position.y = (i + 1) * tierH;
    g.add(band);
  }

  // 4 cardinal accent ribs rising cleanly up the tower slopes
  for (let r = 0; r < 4; r++) {
    const ang = (r * Math.PI) / 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(baseRadius * 0.24, height * 0.94, baseRadius * 0.24), ribMat);
    rib.position.set(Math.cos(ang) * baseRadius * 0.62, height * 0.48, Math.sin(ang) * baseRadius * 0.62);
    rib.rotation.z = Math.cos(ang) * 0.24;
    rib.rotation.x = -Math.sin(ang) * 0.24;
    g.add(rib);
  }

  // Ribbed Golden Amalaka + Kalash + Spire
  const topR = baseRadius * Math.cos(Math.PI * 0.37);
  const amalaka = new THREE.Mesh(new THREE.CylinderGeometry(topR * 1.05, topR * 1.05, 0.28, 12), goldMat);
  amalaka.position.y = height + 0.14;
  g.add(amalaka);

  const kalash = new THREE.Mesh(new THREE.SphereGeometry(topR * 0.64, 12, 10), goldMat);
  kalash.scale.set(1, 1.25, 1);
  kalash.position.y = height + 0.52;
  g.add(kalash);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(topR * 0.18, 0.72, 8), goldMat);
  spire.position.y = height + 1.04;
  g.add(spire);

  if (withFlag) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.65, 6), goldMat);
    pole.position.y = height + 1.75;
    g.add(pole);

    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(1.95, 0.46);
    flagShape.lineTo(0, 0.92);
    flagShape.closePath();
    const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), flagMat);
    flag.position.set(0.04, height + 1.62, 0);
    g.add(flag);
  }

  return g;
}

export function buildRealisticMandir(
  variant: MandirVariant,
  isLit: boolean = false,
  showSign: boolean = true
): THREE.Group {
  const isSahar = variant === 'sahar';
  const mandir = new THREE.Group();
  mandir.name = isSahar ? 'SaharMandir' : 'GawnMandir';

  // Authentic material palettes matching the two reference photos
  const wallMat = new THREE.MeshStandardMaterial({
    color: isSahar ? 0xf8fafc : 0xf4e3c3,
    roughness: isSahar ? 0.36 : 0.78,
    metalness: isSahar ? 0.06 : 0.02,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: isSahar ? 0xf1f5f9 : 0xe9d4b0,
    roughness: isSahar ? 0.45 : 0.84,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isSahar ? 0xf59e0b : 0xd94826,
    roughness: isSahar ? 0.25 : 0.65,
    metalness: isSahar ? 0.82 : 0.06,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: isSahar ? 0xeab308 : 0x7c532d,
    roughness: isSahar ? 0.3 : 0.88,
    metalness: isSahar ? 0.75 : 0.04,
  });
  const woodDoorMat = new THREE.MeshStandardMaterial({
    color: 0x5c2e14,
    roughness: 0.82,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.9,
    roughness: 0.18,
    emissive: 0x92400e,
    emissiveIntensity: isLit ? 0.35 : 0.14,
  });
  const murtiGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: isLit ? 1.15 : 0.65,
    roughness: 0.28,
    metalness: 0.45,
  });
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.52,
    side: THREE.DoubleSide,
  });
  const hedgeMat = new THREE.MeshStandardMaterial({
    color: isSahar ? 0x228b22 : 0x2e8b32,
    roughness: 0.84,
  });
  const potMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.88 });

  // 1. Raised Plinth Platform + Courtyard Railings + Front Steps (+Z direction)
  const plinthW = isSahar ? 10.6 : 9.6;
  const plinthD = isSahar ? 10.6 : 9.6;
  const plinthH = 0.92;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(plinthW, plinthH, plinthD), plinthMat);
  plinth.position.y = plinthH * 0.5;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  mandir.add(plinth);

  const plinthCap = new THREE.Mesh(new THREE.BoxGeometry(plinthW + 0.16, 0.14, plinthD + 0.16), accentMat);
  plinthCap.position.y = plinthH + 0.04;
  mandir.add(plinthCap);

  // 6 Wide Front Steps
  const stairW = isSahar ? 4.4 : 3.9;
  for (let s = 0; s < 6; s++) {
    const stepD = 1.9 - s * 0.28;
    const stepH = (plinthH / 6) * (s + 1);
    const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(stairW, plinthH / 6 + 0.02, stepD), plinthMat);
    stepMesh.position.set(0, stepH - plinthH / 12, plinthD * 0.5 + stepD * 0.5 - 0.1);
    stepMesh.receiveShadow = true;
    stepMesh.castShadow = true;
    mandir.add(stepMesh);
  }

  // Stair Cheek Walls & Finials
  [-stairW * 0.5 - 0.24, stairW * 0.5 + 0.24].forEach((cx) => {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.42, plinthH + 0.35, 1.95), plinthMat);
    cheek.position.set(cx, (plinthH + 0.35) * 0.5, plinthD * 0.5 + 0.88);
    cheek.castShadow = true;
    mandir.add(cheek);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.56, plinthH + 0.72, 0.56), plinthMat);
    post.position.set(cx, (plinthH + 0.72) * 0.5, plinthD * 0.5 + 1.68);
    mandir.add(post);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), accentMat);
    finial.position.set(cx, plinthH + 0.84, plinthD * 0.5 + 1.68);
    mandir.add(finial);
  });

  // Front & Side Courtyard Balustrade Railings
  const railY = plinthH + 0.45;
  const frontWingW = (plinthW - stairW - 0.9) * 0.5;
  [-1, 1].forEach((side) => {
    const wx = side * (stairW * 0.5 + 0.45 + frontWingW * 0.5);
    const fRail = new THREE.Mesh(new THREE.BoxGeometry(frontWingW, 0.12, 0.16), railMat);
    fRail.position.set(wx, railY + 0.26, plinthD * 0.5 - 0.22);
    mandir.add(fRail);

    for (let b = -1; b <= 1; b++) {
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.62, 6), railMat);
      bal.position.set(wx + b * (frontWingW * 0.32), plinthH + 0.34, plinthD * 0.5 - 0.22);
      mandir.add(bal);
    }

    // Side courtyard railings
    const sRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, plinthD - 0.8), railMat);
    sRail.position.set(side * (plinthW * 0.5 - 0.22), railY + 0.26, 0);
    mandir.add(sRail);

    // Corner green planters / hedges flanking the front steps
    if (isSahar) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.48, 0.85), plinthMat);
      box.position.set(side * (stairW * 0.5 + 1.75), 0.24, plinthD * 0.5 + 0.45);
      mandir.add(box);
      const hedge = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.58, 0.68), hedgeMat);
      hedge.position.set(side * (stairW * 0.5 + 1.75), 0.66, plinthD * 0.5 + 0.45);
      mandir.add(hedge);
    } else {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.32, 0.48, 10), potMat);
      pot.position.set(side * (stairW * 0.5 + 1.55), plinthH + 0.24, plinthD * 0.5 - 0.65);
      mandir.add(pot);
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), hedgeMat);
      bush.position.set(side * (stairW * 0.5 + 1.55), plinthH + 0.68, plinthD * 0.5 - 0.65);
      mandir.add(bush);
    }
  });

  // 2. Inner Sanctum (Garbhagriha) with Open Doorway + Lit Golden Ganesh Idol!
  const sanctumW = isSahar ? 6.6 : 6.2;
  const sanctumD = isSahar ? 5.2 : 4.8;
  const wallH = 4.25;
  const wallZ = -1.15;

  // Back wall + Left & Right side walls leaving front niche open
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(sanctumW, wallH, 0.72), wallMat);
  backWall.position.set(0, plinthH + wallH * 0.5, wallZ - sanctumD * 0.5 + 0.36);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  mandir.add(backWall);

  [-1, 1].forEach((side) => {
    const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.72, wallH, sanctumD), wallMat);
    sideW.position.set(side * (sanctumW * 0.5 - 0.36), plinthH + wallH * 0.5, wallZ);
    sideW.castShadow = true;
    sideW.receiveShadow = true;
    mandir.add(sideW);

    // Front doorway flanking cheeks
    const doorCheek = new THREE.Mesh(new THREE.BoxGeometry((sanctumW - 2.6) * 0.5, wallH, 0.68), wallMat);
    doorCheek.position.set(side * (1.3 + (sanctumW - 2.6) * 0.25), plinthH + wallH * 0.5, wallZ + sanctumD * 0.5 - 0.34);
    doorCheek.castShadow = true;
    mandir.add(doorCheek);
  });

  // Door lintel & dark carved wood doorway frame
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.05, 0.7), wallMat);
  lintel.position.set(0, plinthH + wallH - 0.52, wallZ + sanctumD * 0.5 - 0.34);
  mandir.add(lintel);

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.25, 0.8), woodDoorMat);
  doorFrame.position.set(0, plinthH + 1.62, wallZ + sanctumD * 0.5 - 0.36);
  // Carve visible recessed glowing backdrop inside doorway
  const innerBackdrop = new THREE.Mesh(
    new THREE.BoxGeometry(2.05, 2.95, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x3b1808,
      emissive: 0x9a3412,
      emissiveIntensity: isLit ? 0.55 : 0.28,
      roughness: 0.75,
    })
  );
  innerBackdrop.position.set(0, plinthH + 1.52, wallZ - 0.55);
  mandir.add(innerBackdrop);

  // Carved doorway arch surround (left, right, top)
  [-1.18, 1.18].forEach((dx) => {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.22, 0.32), woodDoorMat);
    jamb.position.set(dx, plinthH + 1.61, wallZ + sanctumD * 0.5 - 0.12);
    mandir.add(jamb);
  });
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.32, 0.34), goldMat);
  archTop.position.set(0, plinthH + 3.22, wallZ + sanctumD * 0.5 - 0.12);
  mandir.add(archTop);
  void doorFrame;

  // Glowing Golden Seated Ganesh Murti inside Sanctum!
  const murti = createGoldenGaneshMurti(goldMat, murtiGlowMat);
  murti.position.set(0, plinthH + 0.08, wallZ + 0.42);
  murti.scale.setScalar(1.06);
  mandir.add(murti);

  // 3. Mandapa Front Porch Pillars (4 pillars with bases, rings & capitals) + Brass Bells!
  const porchZ = 3.25;
  const pillarXs = isSahar ? [-3.75, -1.65, 1.65, 3.75] : [-3.55, -1.55, 1.55, 3.55];
  pillarXs.forEach((px) => {
    const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.68), accentMat);
    pBase.position.set(px, plinthH + 0.19, porchZ);
    mandir.add(pBase);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, wallH - 0.62, 12), wallMat);
    shaft.position.set(px, plinthH + wallH * 0.5, porchZ);
    shaft.castShadow = true;
    mandir.add(shaft);

    const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.06, 6, 12), accentMat);
    midRing.rotation.x = Math.PI / 2;
    midRing.position.set(px, plinthH + wallH * 0.55, porchZ);
    mandir.add(midRing);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.34, 0.7), accentMat);
    cap.position.set(px, plinthH + wallH - 0.17, porchZ);
    mandir.add(cap);
  });

  // Hanging Brass Bells (Center big bell + 2 side bells)
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });
  const centerBell = createBrassBell(goldMat, ropeMat, 1.05);
  centerBell.position.set(0, plinthH + wallH - 0.2, wallZ + sanctumD * 0.5 + 0.35);
  mandir.add(centerBell);

  [-2.65, 2.65].forEach((bx) => {
    const sBell = createBrassBell(goldMat, ropeMat, 0.82);
    sBell.position.set(bx, plinthH + wallH - 0.2, porchZ - 0.35);
    mandir.add(sBell);
  });

  // 4. Mandapa Cornice Roof + Triangular Front Gable Pediment with ॐ Emblem
  const roofY = plinthH + wallH;
  const roofW = isSahar ? 9.4 : 8.8;
  const roofD = isSahar ? 8.2 : 7.8;

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(roofW + 0.45, 0.34, roofD + 0.45), accentMat);
  cornice.position.set(0, roofY + 0.16, 0.4);
  cornice.castShadow = true;
  mandir.add(cornice);

  const upperSlab = new THREE.Mesh(new THREE.BoxGeometry(roofW - 0.35, 0.42, roofD - 0.35), wallMat);
  upperSlab.position.set(0, roofY + 0.5, 0.35);
  mandir.add(upperSlab);

  // Front Triangular Pediment Plaque with bold red ॐ (Om) symbol!
  const pedGeo = new THREE.ConeGeometry(2.35, 1.55, 4);
  pedGeo.rotateY(Math.PI / 4);
  const pedBacking = new THREE.Mesh(pedGeo, wallMat);
  pedBacking.scale.set(1.35, 1.0, 0.22);
  pedBacking.position.set(0, roofY + 1.15, porchZ + 0.38);
  mandir.add(pedBacking);

  const omPlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.45, 1.52),
    new THREE.MeshStandardMaterial({
      map: getOmEmblemTexture(isSahar ? '#f8fafc' : '#fdf3df', isSahar ? '#f59e0b' : '#dc2626'),
      transparent: true,
      alphaTest: 0.2,
      roughness: 0.6,
    })
  );
  omPlaque.position.set(0, roofY + 1.12, porchZ + 0.8);
  mandir.add(omPlaque);

  // 5. Central Nagara Shikhara + Side Urushringa Turrets (Sahar gets 4 grand side domes!)
  const mainShikhara = createCurvedNagaraShikhara(
    wallMat,
    accentMat,
    goldMat,
    flagMat,
    isSahar ? 6.2 : 5.4,
    isSahar ? 2.55 : 2.35,
    true
  );
  mainShikhara.position.set(0, roofY + 0.68, -0.75);
  mandir.add(mainShikhara);

  if (isSahar) {
    // Sahar Mandir: 4 grand white-and-gold Urushringa corner mini-shikharas matching the City reference photo
    [
      { x: -3.25, z: 1.5, h: 2.85, r: 1.05 },
      { x: 3.25, z: 1.5, h: 2.85, r: 1.05 },
      { x: -2.4, z: -1.9, h: 3.55, r: 1.25 },
      { x: 2.4, z: -1.9, h: 3.55, r: 1.25 },
    ].forEach((turret) => {
      const tMesh = createCurvedNagaraShikhara(wallMat, accentMat, goldMat, flagMat, turret.h, turret.r, false);
      tMesh.position.set(turret.x, roofY + 0.68, turret.z);
      mandir.add(tMesh);
    });
  } else {
    // Gawn Mandir: Two cute front corner terracotta & cream finials on roof corners
    [-3.6, 3.6].forEach((tx) => {
      const turret = createCurvedNagaraShikhara(wallMat, accentMat, goldMat, flagMat, 1.35, 0.52, false);
      turret.position.set(tx, roofY + 0.68, porchZ - 0.1);
      mandir.add(turret);
    });
  }

  // 6. Rustic Wooden Name Signboard ("Gawn Mandir" / "Sahar Mandir") matching the reference sheet!
  if (showSign) {
    const sign = createMandirSignboard(isSahar ? 'Sahar' : 'Gawn', 'Mandir');
    sign.position.set(-3.45, 0, plinthD * 0.5 + 1.55);
    mandir.add(sign);
  }

  return mandir;
}
