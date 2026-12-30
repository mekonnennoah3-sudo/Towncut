import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { BackdropId, WeatherType } from '../types';

export interface TownEnvironment {
  group: THREE.Group;
  weatherGroup: THREE.Group;
  waterMesh: THREE.Mesh | null;
  waterTexture: THREE.CanvasTexture | null;
  disposables: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture>;
  animatedProps: Array<{
    mesh: THREE.Object3D;
    baseY: number;
    phase: number;
    speed: number;
    spin?: number;
  }>;
  fogColor: THREE.Color;
  fogDensity: number;
  skyTop: string;
  skyBottom: string;
}

function makeSkyTexture(top: string, bottom: string, variant: 'mist' | 'stars' | 'day'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, top);
  grad.addColorStop(0.58, bottom);
  grad.addColorStop(1, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  if (variant === 'mist') {
    // Soft atmospheric twilight mist bands matching the moody pine-forest sky
    for (let i = 0; i < 14; i += 1) {
      const y = 110 + i * 26 + ((i * 19) % 18);
      const band = ctx.createLinearGradient(0, y - 34, 0, y + 34);
      band.addColorStop(0, 'rgba(182,204,230,0)');
      band.addColorStop(0.5, i % 2 === 0 ? 'rgba(182,204,230,0.085)' : 'rgba(116,144,180,0.075)');
      band.addColorStop(1, 'rgba(182,204,230,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, y - 34, 512, 68);
    }
  } else if (variant === 'stars') {
    for (let i = 0; i < 70; i += 1) {
      const sx = ((i * 197 + 41) % 496) + 8;
      const sy = ((i * 89 + 19) % 260) + 12;
      const sz = i % 6 === 0 ? 4 : 2;
      ctx.fillStyle = i % 4 === 0 ? 'rgba(255,250,220,0.82)' : 'rgba(226,238,255,0.65)';
      ctx.fillRect(sx, sy, sz, sz);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCobblestoneTexture(isMisty: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Weathered dusty concrete base (like GreenBroRants town square)
  ctx.fillStyle = isMisty ? '#8D8E8C' : '#A6A49C';
  ctx.fillRect(0, 0, 512, 512);

  // Fine mineral grain / dirt noise
  for (let i = 0; i < 3200; i += 1) {
    const x = (i * 173 + 29) % 512;
    const y = (i * 311 + 57) % 512;
    const s = (i % 3) + 2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(25,28,36,0.055)';
    ctx.fillRect(x, y, s, s);
  }

  // Scattered rectangular inset stone pavers
  const paverCols = 6;
  const paverRows = 6;
  const cellW = 512 / paverCols;
  const cellH = 512 / paverRows;
  for (let r = 0; r < paverRows; r += 1) {
    for (let c = 0; c < paverCols; c += 1) {
      const seed = (r * 31 + c * 17) % 11;
      if (seed % 3 !== 0 && seed % 4 !== 1) continue;
      const offsetX = r % 2 === 0 ? 6 : 22;
      const px = (c * cellW + offsetX) % (512 - 48);
      const py = r * cellH + 10 + (seed % 5) * 3;
      const pw = 36 + (seed % 4) * 10;
      const ph = 24 + (seed % 3) * 8;

      const shade = isMisty
        ? seed % 2 === 0
          ? 'rgba(72,76,84,0.34)'
          : 'rgba(110,114,120,0.28)'
        : seed % 2 === 0
          ? 'rgba(105,100,92,0.28)'
          : 'rgba(130,126,118,0.24)';

      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,42,48,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Subtle large plaza tile seams
  ctx.strokeStyle = 'rgba(40,44,50,0.12)';
  ctx.lineWidth = 2;
  for (let g = 0; g <= 512; g += 128) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeWoodSidingTexture(baseColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal clapboard seams
  for (let y = 0; y < 256; y += 24) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(0, y + 2, 256, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrossWindowTexture(isLit: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  if (isLit) {
    const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 80);
    grad.addColorStop(0, '#FFFDF0');
    grad.addColorStop(0.65, '#FEF3B5');
    grad.addColorStop(1, '#E7D184');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = '#4B637E';
  }
  ctx.fillRect(0, 0, 128, 128);

  // Crisp cross-pane mullion grid (like GreenBroRants cottage windows!)
  ctx.fillStyle = '#243447';
  ctx.fillRect(58, 0, 12, 128);
  ctx.fillRect(0, 58, 128, 12);
  ctx.strokeStyle = '#1D2939';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 118, 118);

  // Diagonal lattice shimmer inside warm window
  if (isLit) {
    ctx.strokeStyle = 'rgba(36,52,71,0.38)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(128, 128);
    ctx.moveTo(128, 0);
    ctx.lineTo(0, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2C82B5';
  ctx.fillRect(0, 0, 512, 512);

  // Stylized translucent caustic waves & white foam arcs
  for (let i = 0; i < 48; i += 1) {
    const x = (i * 97) % 512;
    const y = (i * 61) % 512;
    const r = 24 + (i % 5) * 14;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(220,248,255,0.42)' : 'rgba(130,218,250,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r * 0.55, 0.15, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSignTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F97352';
  ctx.beginPath();
  ctx.roundRect(12, 12, 744, 232, 26);
  ctx.fill();

  ctx.strokeStyle = '#FFF7ED';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(26, 26, 716, 204, 18);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 84px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase().slice(0, 18), 384, 130, 660);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrowdFaceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#E5BE9E';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle rosy brow shadow
  const grad = ctx.createRadialGradient(64, 52, 6, 64, 52, 46);
  grad.addColorStop(0, 'rgba(130,82,64,0.28)');
  grad.addColorStop(1, 'rgba(130,82,64,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Expressive dark dot-oval eyes
  ctx.fillStyle = '#141418';
  ctx.beginPath();
  ctx.ellipse(42, 54, 7, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(86, 54, 7, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bold shocked red "O" mouth matching the background crowd in reference!
  ctx.fillStyle = '#DC2626';
  ctx.strokeStyle = '#141418';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(64, 88, 10, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrowdSweaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#E7C836';
  ctx.fillRect(0, 0, 128, 128);

  // Vertical ribbed knit texture
  for (let x = 0; x < 128; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.09)';
    ctx.fillRect(x, 0, 2, 128);
  }
  // Dark blue twin sweater stripes near waist (matches oar2.jpg!)
  ctx.fillStyle = '#1F2F4C';
  ctx.fillRect(0, 88, 128, 12);
  ctx.fillRect(0, 106, 128, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBlockyHouse(
  w: number,
  h: number,
  d: number,
  wallColor: string,
  roofColor: string,
  isLit: boolean,
  winTex: THREE.CanvasTexture,
  disposables: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture>
): THREE.Group {
  const house = new THREE.Group();
  const wallTex = makeWoodSidingTexture(wallColor);
  disposables.push(wallTex);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.88, metalness: 0.02 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.82, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#263447', roughness: 0.8 });
  const winMat = new THREE.MeshStandardMaterial({
    map: winTex,
    emissive: isLit ? new THREE.Color('#E9D17A') : new THREE.Color('#000000'),
    emissiveMap: isLit ? winTex : null,
    emissiveIntensity: isLit ? 0.92 : 0,
    roughness: 0.35,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  house.add(body);

  // Pitched gabled roof with subtle overhang
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w * 0.58, 0);
  roofShape.lineTo(0, h * 0.56);
  roofShape.lineTo(w * 0.58, 0);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d + 0.65, bevelEnabled: false });
  roofGeo.translate(0, 0, -(d + 0.65) / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = h - 0.05;
  roof.castShadow = true;
  house.add(roof);

  // Gable ridge trim beam
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, d + 0.72), trimMat);
  ridge.position.set(0, h + h * 0.54, 0);
  house.add(ridge);

  // Wooden door
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 1.8, 0.14),
    new THREE.MeshStandardMaterial({ color: '#283242', roughness: 0.82 })
  );
  door.position.set(0, 0.9, d / 2 + 0.04);
  house.add(door);

  // Cross-pane mullion cottage windows
  const addWindow = (wx: number, wy: number, size = 1.04) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(size + 0.18, size + 0.24, 0.1), trimMat);
    frame.position.set(wx, wy, d / 2 + 0.03);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(size, size + 0.06), winMat);
    glass.position.set(wx, wy, d / 2 + 0.09);
    house.add(frame, glass);
  };

  addWindow(-w * 0.28, h * 0.52);
  addWindow(w * 0.28, h * 0.52);
  if (h > 4.2) {
    addWindow(0, h * 0.94, 0.86);
  }

  return house;
}

function buildPineTree(height: number, colorHex: string): THREE.Group {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#2C333F', roughness: 0.94 });
  const needleMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.9,
    flatShading: true,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, height, 6), trunkMat);
  trunk.position.y = height / 2;
  tree.add(trunk);

  // Layered slender spruce/pine boughs starting high up like the forest in oar2.jpg
  const layers = 7;
  const startY = height * 0.34;
  const topY = height * 0.98;
  for (let i = 0; i < layers; i += 1) {
    const t = i / (layers - 1);
    const ly = startY + t * (topY - startY);
    const radius = (1 - t * 0.72) * (1.85 + (i % 2) * 0.28);
    const bough = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.8 - t * 0.55, 7), needleMat);
    bough.position.y = ly;
    bough.rotation.y = i * 0.85;
    tree.add(bough);
  }

  return tree;
}

function buildStylizedTree(foliageColor: string): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 2.2, 0.56),
    new THREE.MeshStandardMaterial({ color: '#5A3C26', roughness: 0.9 })
  );
  trunk.position.y = 1.1;
  trunk.castShadow = true;

  const crownMat = new THREE.MeshStandardMaterial({ color: foliageColor, roughness: 0.8, flatShading: true });
  const low = new THREE.Mesh(new THREE.DodecahedronGeometry(1.32, 0), crownMat);
  low.position.y = 2.9;
  low.castShadow = true;
  const high = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), crownMat);
  high.position.set(0.18, 4.05, -0.1);
  high.castShadow = true;
  tree.add(trunk, low, high);
  return tree;
}

function buildStreetLamp(isLit: boolean): THREE.Group {
  const lamp = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: '#394B63', roughness: 0.65, metalness: 0.35 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 8), poleMat);
  pole.position.y = 2.6;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 0.12), poleMat);
  arm.position.set(0.4, 5.1, 0);
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.24, 0.32),
    new THREE.MeshBasicMaterial({ color: isLit ? '#FEF3B5' : '#E2E8F0' })
  );
  bulb.position.set(0.84, 4.98, 0);
  lamp.add(pole, arm, bulb);
  return lamp;
}

function buildCrowdRow(
  disposables: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture>
): THREE.Group {
  const crowdGroup = new THREE.Group();
  const faceTex = makeCrowdFaceTexture();
  const sweaterTex = makeCrowdSweaterTexture();
  disposables.push(faceTex, sweaterTex);

  const skinMat = new THREE.MeshStandardMaterial({ color: '#E5BE9E', roughness: 0.56 });
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.54 });
  const sweaterMat = new THREE.MeshStandardMaterial({ map: sweaterTex, roughness: 0.88 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: '#E7C836', roughness: 0.88 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1F2A3E', roughness: 0.82 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#191B20', roughness: 0.32, metalness: 0.08 });

  const torsoGeo = new RoundedBoxGeometry(0.92, 0.96, 0.48, 2, 0.03);
  const headGeo = new RoundedBoxGeometry(0.76, 0.72, 0.72, 2, 0.09);
  const faceGeo = new THREE.PlaneGeometry(0.62, 0.58);
  const armGeo = new RoundedBoxGeometry(0.36, 0.78, 0.36, 2, 0.03);
  const legGeo = new RoundedBoxGeometry(0.4, 0.94, 0.4, 2, 0.03);
  const hairCapGeo = new RoundedBoxGeometry(0.82, 0.24, 0.8, 2, 0.04);
  const tuftGeo = new THREE.ConeGeometry(0.14, 0.26, 4);

  disposables.push(
    skinMat,
    faceMat,
    sweaterMat,
    sleeveMat,
    pantsMat,
    hairMat,
    torsoGeo,
    headGeo,
    faceGeo,
    armGeo,
    legGeo,
    hairCapGeo,
    tuftGeo
  );

  const rows = [
    { z: -3.7, xs: [-5.6, -4.1, -2.6, -1.25, 1.25, 2.6, 4.1, 5.6] },
    { z: -5.2, xs: [-6.8, -5.2, -3.5, -1.9, -0.4, 1.1, 2.7, 4.3, 5.9] },
    { z: -6.8, xs: [-7.5, -5.9, -4.2, -2.6, -1.0, 0.6, 2.2, 3.8, 5.4, 7.0] },
  ];

  rows.forEach((row, rIdx) => {
    row.xs.forEach((x, i) => {
      const fig = new THREE.Group();
      const jitterX = Math.sin(rIdx * 7 + i * 3.1) * 0.14;
      const jitterZ = Math.cos(rIdx * 5 + i * 2.7) * 0.12;
      const scaleH = 0.96 + ((i + rIdx) % 3) * 0.03;
      fig.position.set(x + jitterX, 0, row.z + jitterZ);
      fig.scale.set(1, scaleH, 1);

      const torso = new THREE.Mesh(torsoGeo, sweaterMat);
      torso.position.y = 1.42;
      const lArm = new THREE.Mesh(armGeo, sleeveMat);
      lArm.position.set(-0.66, 1.46, 0);
      const rArm = new THREE.Mesh(armGeo, sleeveMat);
      rArm.position.set(0.66, 1.46, 0);
      const lLeg = new THREE.Mesh(legGeo, pantsMat);
      lLeg.position.set(-0.22, 0.47, 0);
      const rLeg = new THREE.Mesh(legGeo, pantsMat);
      rLeg.position.set(0.22, 0.47, 0);

      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 2.26;
      const face = new THREE.Mesh(faceGeo, faceMat);
      face.position.set(0, 2.25, 0.365);

      const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
      hairCap.position.set(0, 2.58, -0.02);

      // Spiky dark tufts silhouette
      for (let s = -1; s <= 1; s += 1) {
        const tuft = new THREE.Mesh(tuftGeo, hairMat);
        tuft.position.set(s * 0.24, 2.68, 0.16);
        tuft.rotation.x = 0.45;
        tuft.rotation.z = -s * 0.28;
        fig.add(tuft);
      }

      fig.add(torso, lArm, rArm, lLeg, rLeg, head, face, hairCap);
      crowdGroup.add(fig);
    });
  });

  return crowdGroup;
}

function buildMusicalNote(color = '#FDE047'): THREE.Group {
  const note = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: '#F59E0B',
    emissiveIntensity: 0.72,
    roughness: 0.25,
    metalness: 0.2,
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), mat);
  head.scale.set(1.25, 0.9, 0.6);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), mat);
  stem.position.set(0.2, 0.34, 0);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), mat);
  flag.position.set(0.34, 0.66, 0);
  note.add(head, stem, flag);
  return note;
}

export function buildTownEnvironment(
  backdrop: BackdropId,
  weather: WeatherType,
  options?: { signText?: string; lanterns?: boolean; crowd?: boolean }
): TownEnvironment {
  const group = new THREE.Group();
  const weatherGroup = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [];
  const animatedProps: TownEnvironment['animatedProps'] = [];

  const isMistyVillage = backdrop === 'midnight_mystery';
  const isRankPlaza = backdrop === 'rank_plaza';
  const isNight = isMistyVillage || backdrop === 'diner_neon' || backdrop === 'rooftop_storm';

  const skyTop = isMistyVillage
    ? '#415B7E'
    : isRankPlaza
      ? '#4A9DF0'
      : backdrop === 'diner_neon'
        ? '#1A1C46'
        : backdrop === 'rooftop_storm'
          ? '#1C2536'
          : backdrop === 'mansion_sunset'
            ? '#7C2D12'
            : backdrop === 'school_hallway'
              ? '#CBD5E1'
              : '#5D8FB8';

  const skyBottom = isMistyVillage
    ? '#6E89AA'
    : isRankPlaza
      ? '#C2E4FF'
      : backdrop === 'diner_neon'
        ? '#3B2F63'
        : backdrop === 'rooftop_storm'
          ? '#3E4F66'
          : backdrop === 'mansion_sunset'
            ? '#E98A4A'
            : backdrop === 'school_hallway'
              ? '#E2E8F0'
              : '#B8D4EA';

  const fogColor = new THREE.Color(
    isMistyVillage
      ? '#5D7797'
      : isRankPlaza
        ? '#B8DCF8'
        : backdrop === 'diner_neon'
          ? '#2B2852'
          : backdrop === 'rooftop_storm'
            ? '#283548'
            : backdrop === 'mansion_sunset'
              ? '#BD6B47'
              : backdrop === 'school_hallway'
                ? '#CBD5E1'
                : '#9EC0DB'
  );

  const fogDensity =
    weather === 'fog'
      ? 0.058
      : isMistyVillage
        ? 0.042
        : isRankPlaza
          ? 0.012
          : isNight
            ? 0.032
            : 0.018;

  // Sky backdrop plane
  const skyTex = makeSkyTexture(
    skyTop,
    skyBottom,
    isMistyVillage ? 'mist' : isNight ? 'stars' : 'day'
  );
  disposables.push(skyTex);
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(92, 48),
    new THREE.MeshBasicMaterial({ map: skyTex, fog: false })
  );
  skyPlane.position.set(0, 14, -28);
  group.add(skyPlane);

  const litWinTex = makeCrossWindowTexture(true);
  const darkWinTex = makeCrossWindowTexture(false);
  disposables.push(litWinTex, darkWinTex);

  if (backdrop === 'school_hallway') {
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 256;
    floorCanvas.height = 256;
    const fCtx = floorCanvas.getContext('2d')!;
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        fCtx.fillStyle = (x + y) % 2 === 0 ? '#E2E8F0' : '#334155';
        fCtx.fillRect(x * 64, y * 64, 64, 64);
      }
    }
    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(8, 6);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(floorTex);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 32),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#E8EDF4', roughness: 0.85 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(42, 10, 0.5), wallMat);
    backWall.position.set(0, 5, -5.5);
    backWall.receiveShadow = true;
    group.add(backWall);

    const lockerMat = new THREE.MeshStandardMaterial({ color: '#2F5596', roughness: 0.45, metalness: 0.22 });
    const slitMat = new THREE.MeshStandardMaterial({ color: '#1A315B', roughness: 0.5 });
    for (let x = -9; x <= 9; x += 1.2) {
      const l = new THREE.Mesh(new RoundedBoxGeometry(1.08, 4.1, 0.85, 2, 0.03), lockerMat);
      l.position.set(x, 2.05, -4.8);
      l.castShadow = true;
      l.receiveShadow = true;
      group.add(l);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.06), slitMat);
      slit.position.set(x, 3.3, -4.35);
      group.add(slit);
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.32, 0.08),
        new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.7, roughness: 0.25 })
      );
      handle.position.set(x + 0.34, 2.1, -4.34);
      group.add(handle);
    }

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.2, 0.7),
      new THREE.MeshBasicMaterial({ color: '#FFFBEB' })
    );
    bar.position.set(0, 7.6, -1.5);
    group.add(bar);
  } else {
    // Weathered cobblestone town square (replaces cartoonish crosswalk street!)
    const cobbleTex = makeCobblestoneTexture(isMistyVillage || isNight);
    disposables.push(cobbleTex);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(88, 66),
      new THREE.MeshStandardMaterial({
        map: cobbleTex,
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    group.add(ground);

    if (backdrop === 'diner_neon') {
      const diner = buildBlockyHouse(9.5, 4.4, 5.4, '#3A4A63', '#8B2635', true, litWinTex, disposables);
      diner.position.set(0, 0, -10.5);
      group.add(diner);
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(9.8, 0.45, 1.8),
        new THREE.MeshStandardMaterial({ color: '#B91C1C', roughness: 0.65 })
      );
      awning.position.set(0, 3.0, -7.4);
      group.add(awning);
    } else if (backdrop === 'mansion_sunset') {
      const mansion = buildBlockyHouse(11.5, 6.2, 6.2, '#E9DEC9', '#5E2C1B', true, litWinTex, disposables);
      mansion.position.set(0, 0, -11);
      group.add(mansion);
      const colMat = new THREE.MeshStandardMaterial({ color: '#F1EAE0', roughness: 0.55 });
      [-3.6, -1.8, 1.8, 3.6].forEach((cx) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), colMat);
        col.position.set(cx, 2.6, -7.6);
        group.add(col);
      });
    } else if (backdrop === 'rooftop_storm') {
      const bColors = ['#222F42', '#1B2636', '#2A384D'];
      const bPositions = [-11, -7.5, -4, 0, 4.2, 8.2, 12];
      bPositions.forEach((bx, idx) => {
        const bh = 8 + (idx % 3) * 4.5;
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, bh, 3.4),
          new THREE.MeshStandardMaterial({ color: bColors[idx % bColors.length], roughness: 0.85 })
        );
        b.position.set(bx, bh / 2, -13 - (idx % 2) * 3);
        group.add(b);
        for (let wy = 2; wy < bh - 1; wy += 1.6) {
          for (let wx = -0.9; wx <= 0.9; wx += 0.9) {
            if ((wy + idx + Math.abs(wx * 2)) % 2 > 0.5) {
              const w = new THREE.Mesh(
                new THREE.PlaneGeometry(0.36, 0.48),
                new THREE.MeshBasicMaterial({ color: '#FEF3B5' })
              );
              w.position.set(bx + wx, wy, -11.25 - (idx % 2) * 3);
              group.add(w);
            }
          }
        }
      });
    } else if (isRankPlaza) {
      // Iconic bright orange-gold "THE RANKER" machine + rainbow rank lanes (Ashyyy reference!)
      const machine = new THREE.Group();
      const goldBodyMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.35, metalness: 0.14 });
      const trimMat = new THREE.MeshStandardMaterial({ color: '#FDE047', roughness: 0.28, metalness: 0.22 });
      const baseMat = new THREE.MeshStandardMaterial({ color: '#9A3412', roughness: 0.55 });
      const darkMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.32 });

      const panel = new THREE.Mesh(new RoundedBoxGeometry(6.8, 5.2, 1.4, 3, 0.14), goldBodyMat);
      panel.position.y = 2.8;
      panel.castShadow = true;
      panel.receiveShadow = true;
      machine.add(panel);

      // Left & right cylindrical framing pillars
      [-3.45, 3.45].forEach((px) => {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 5.6, 12), trimMat);
        pillar.position.set(px, 2.8, 0.4);
        machine.add(pillar);
      });

      // Glowing marquee light bulbs across top arch
      const bulbColors = ['#FDE047', '#F472B6', '#38BDF8', '#4ADE80', '#FB923C'];
      for (let i = -2; i <= 2; i += 1) {
        const bulb = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.55, 0.35),
          new THREE.MeshBasicMaterial({ color: bulbColors[i + 2] })
        );
        bulb.position.set(i * 1.1, 5.65, 0.55);
        machine.add(bulb);
      }

      // Dual circular analog gauge dials with red indicator needles
      [-2.15, 2.15].forEach((dx, idx) => {
        const dialRing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 0.95, 0.18, 20),
          new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.45 })
        );
        dialRing.rotation.x = Math.PI / 2;
        dialRing.position.set(dx, 3.55, 0.72);
        const dialFace = new THREE.Mesh(
          new THREE.CircleGeometry(0.82, 20),
          new THREE.MeshBasicMaterial({ color: '#FEFCE8' })
        );
        dialFace.position.set(dx, 3.55, 0.82);
        const needle = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.62, 0.04),
          new THREE.MeshBasicMaterial({ color: '#DC2626' })
        );
        needle.position.set(dx, 3.68, 0.84);
        needle.rotation.z = idx === 0 ? 0.35 : -0.42;
        machine.add(dialRing, dialFace, needle);
      });

      // Central glowing dark rank display screen with crisp "?" glyph
      const screenCanvas = document.createElement('canvas');
      screenCanvas.width = 256;
      screenCanvas.height = 128;
      const sCtx = screenCanvas.getContext('2d')!;
      sCtx.fillStyle = '#0B1020';
      sCtx.beginPath();
      sCtx.roundRect(0, 0, 256, 128, 24);
      sCtx.fill();
      sCtx.fillStyle = '#E9D5FF';
      sCtx.font = '900 92px "Bricolage Grotesque", sans-serif';
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      sCtx.fillText('?', 128, 68);
      const screenTex = new THREE.CanvasTexture(screenCanvas);
      screenTex.colorSpace = THREE.SRGBColorSpace;
      disposables.push(screenTex);

      const screenFrame = new THREE.Mesh(new RoundedBoxGeometry(2.1, 1.15, 0.2, 2, 0.1), darkMat);
      screenFrame.position.set(0, 4.15, 0.74);
      const screenPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(1.88, 0.94),
        new THREE.MeshBasicMaterial({ map: screenTex })
      );
      screenPlane.position.set(0, 4.15, 0.85);
      machine.add(screenFrame, screenPlane);

      // Center sun halo disc behind hero head
      const haloDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.15, 24),
        new THREE.MeshBasicMaterial({ color: '#FDE68A' })
      );
      haloDisc.position.set(0, 2.25, 0.73);
      machine.add(haloDisc);

      // Front wooden platform step
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.42, 1.1), baseMat);
      step.position.set(0, 0.21, 1.1);
      machine.add(step);

      machine.position.set(0, 0, -4.4);
      group.add(machine);

      // Color-coded rainbow rank lane stripes across plaza floor (v2_2.jpg!)
      const laneColors = ['#FACC15', '#A855F7', '#38BDF8', '#22C55E', '#64748B'];
      laneColors.forEach((col, i) => {
        const lane = new THREE.Mesh(
          new THREE.PlaneGeometry(24, 0.62),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.68 })
        );
        lane.rotation.x = -Math.PI / 2;
        lane.position.set(0, 0.012, -1.6 + i * 0.78);
        lane.receiveShadow = true;
        group.add(lane);
      });

      // Bright pastel town houses behind the plaza
      const townHouses = [
        { x: -9.5, z: -10.5, wall: '#FEF3C7', roof: '#EA580C' },
        { x: 9.5, z: -10.5, wall: '#FCE7F3', roof: '#9333EA' },
        { x: -14.2, z: -7.5, wall: '#DCFCE7', roof: '#16A34A' },
        { x: 14.2, z: -7.5, wall: '#E0F2FE', roof: '#2563EB' },
      ];
      townHouses.forEach((th) => {
        const house = buildBlockyHouse(4.6, 4.2, 4.2, th.wall, th.roof, false, darkWinTex, disposables);
        house.position.set(th.x, 0, th.z);
        group.add(house);
      });
    } else {
      // Misty slate-blue gabled cottages framing the village square (exact mood of oar2.jpg!)
      const palettes = isMistyVillage
        ? [
            { wall: '#31445C', roof: '#223145' },
            { wall: '#3B506B', roof: '#283A50' },
            { wall: '#2B3E56', roof: '#1F2E42' },
            { wall: '#3F5470', roof: '#29394E' },
          ]
        : [
            { wall: '#C7BDA8', roof: '#465B73' },
            { wall: '#D1C7B6', roof: '#516375' },
            { wall: '#B8C1CC', roof: '#3D5066' },
            { wall: '#C9B9A6', roof: '#57463F' },
          ];
      const xs = [-11.8, -5.8, -0.2, 5.4, 11.2];
      xs.forEach((hx, i) => {
        const pal = palettes[i % palettes.length];
        const h = buildBlockyHouse(
          4.8,
          i % 2 === 0 ? 4.8 : 4.1,
          4.4,
          pal.wall,
          pal.roof,
          isNight || i % 2 === 0,
          isNight || i % 2 === 0 ? litWinTex : darkWinTex,
          disposables
        );
        h.position.set(hx, 0, -10.8 - (i % 2) * 1.4);
        h.rotation.y = (i - 2) * 0.08;
        group.add(h);
      });
    }

    // Tall towering pine/spruce forest silhouettes rising into the blue mist!
    if (backdrop !== 'rooftop_storm') {
      const pineColor = isMistyVillage ? '#273C54' : backdrop === 'mansion_sunset' ? '#364A32' : '#355A4A';
      const pinePositions: Array<[number, number, number]> = [
        [-10.2, -13.5, 13.5],
        [-7.4, -15.8, 16.0],
        [-4.2, -13.8, 14.2],
        [-1.8, -16.5, 17.5],
        [1.9, -15.0, 15.8],
        [4.5, -13.4, 14.0],
        [7.6, -15.4, 16.8],
        [10.8, -13.8, 13.2],
        [-12.8, -10.2, 12.2],
        [12.4, -10.8, 12.6],
      ];
      pinePositions.forEach(([px, pz, ph]) => {
        const pine = buildPineTree(ph, pineColor);
        pine.position.set(px, 0, pz);
        group.add(pine);
      });

      // Occasional closer leafy tree on sunny day_street
      if (backdrop === 'day_street') {
        [-7.8, 7.6].forEach((tx) => {
          const t = buildStylizedTree('#478052');
          t.position.set(tx, 0, -7.8);
          group.add(t);
        });
      }
    }

    // Distant foggy mountain ridges behind the pine forest
    const mtnMat = new THREE.MeshStandardMaterial({
      color: isMistyVillage ? '#384E6B' : isNight ? '#213046' : '#647C94',
      roughness: 0.96,
      flatShading: true,
    });
    [-16, -5.5, 5.5, 16].forEach((mx, i) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(10.5, 13 + (i % 2) * 5, 4), mtnMat);
      cone.position.set(mx, 5.4, -22.5);
      cone.rotation.y = Math.PI * 0.25;
      group.add(cone);
    });

    // Subtle vintage street lamps flanking the square
    [-6.6, 6.6].forEach((lx, idx) => {
      const lamp = buildStreetLamp(isNight);
      lamp.position.set(lx, 0, -7.2);
      if (idx === 1) lamp.rotation.y = Math.PI;
      group.add(lamp);
    });
  }

  // Synchronized uniformed background crowd (default ON for midnight_mystery!)
  const showCrowd =
    options?.crowd !== undefined
      ? options.crowd
      : backdrop === 'midnight_mystery' && weather !== 'water';
  if (showCrowd) {
    const crowd = buildCrowdRow(disposables);
    group.add(crowd);
  }

  // Optional glowing neon street sign
  if (options?.signText && options.signText.trim().length > 0) {
    const signTex = makeSignTexture(options.signText.trim());
    disposables.push(signTex);
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.9, 0.28),
      [
        new THREE.MeshBasicMaterial({ color: '#7C2D12' }),
        new THREE.MeshBasicMaterial({ color: '#7C2D12' }),
        new THREE.MeshBasicMaterial({ color: '#7C2D12' }),
        new THREE.MeshBasicMaterial({ color: '#7C2D12' }),
        new THREE.MeshBasicMaterial({ map: signTex }),
        new THREE.MeshBasicMaterial({ color: '#7C2D12' }),
      ]
    );
    signBoard.position.set(0, 5.2, -3.5);
    group.add(signBoard);
  }

  // Optional hanging string lanterns
  if (options?.lanterns) {
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-6.2, 4.7, -3.2),
      new THREE.Vector3(-2.5, 3.85, -2.5),
      new THREE.Vector3(0, 3.6, -2.3),
      new THREE.Vector3(2.5, 3.85, -2.5),
      new THREE.Vector3(6.2, 4.7, -3.2),
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 24, 0.035, 6, false),
      new THREE.MeshBasicMaterial({ color: '#1F2937' })
    );
    group.add(cable);

    const lanternMat = new THREE.MeshStandardMaterial({
      color: '#F97316',
      emissive: '#EA580C',
      emissiveIntensity: 0.9,
      roughness: 0.35,
    });
    for (let i = 1; i <= 7; i += 1) {
      const pt = cableCurve.getPoint(i / 8);
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), lanternMat);
      l.scale.set(0.95, 1.25, 0.95);
      l.position.set(pt.x, pt.y - 0.38, pt.z);
      group.add(l);
      animatedProps.push({ mesh: l, baseY: l.position.y, phase: i * 0.9, speed: 2.2 });
    }
  }

  // Weather & rising stylized water overlay (inspired by "The Counting" f3.jpg!)
  group.add(weatherGroup);
  let waterMesh: THREE.Mesh | null = null;
  let waterTexture: THREE.CanvasTexture | null = null;

  if (weather === 'water') {
    waterTexture = makeWaterTexture();
    disposables.push(waterTexture);
    waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 34),
      new THREE.MeshStandardMaterial({
        map: waterTexture,
        color: '#4DA9DC',
        transparent: true,
        opacity: 0.72,
        roughness: 0.22,
        metalness: 0.12,
      })
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 1.68;
    group.add(waterMesh);
  } else if (weather === 'music_notes') {
    for (let i = 0; i < 12; i += 1) {
      const note = buildMusicalNote(i % 2 === 0 ? '#FFE066' : '#FBBF24');
      const col = (i % 4) - 1.5;
      const row = Math.floor(i / 4);
      note.position.set(col * 1.15, 3.4 + row * 1.05, -0.5 + (i % 3) * 0.35);
      note.scale.setScalar(0.95);
      weatherGroup.add(note);
      animatedProps.push({
        mesh: note,
        baseY: note.position.y,
        phase: i * 0.7,
        speed: 3.1,
        spin: i % 2 === 0 ? 0.8 : -0.8,
      });
    }
  } else if (weather === 'rain') {
    const dropMat = new THREE.MeshBasicMaterial({ color: '#CBE4FF', transparent: true, opacity: 0.55 });
    const dropGeo = new THREE.BoxGeometry(0.03, 0.7, 0.03);
    for (let i = 0; i < 48; i += 1) {
      const d = new THREE.Mesh(dropGeo, dropMat);
      d.position.set(((i * 7) % 18) - 9, ((i * 3) % 9) + 0.5, ((i * 5) % 8) - 4);
      d.rotation.z = 0.14;
      weatherGroup.add(d);
    }
  } else if (weather === 'snow') {
    const sMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const sGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    for (let i = 0; i < 36; i += 1) {
      const s = new THREE.Mesh(sGeo, sMat);
      s.position.set(((i * 5.3) % 16) - 8, ((i * 2.1) % 8) + 0.5, ((i * 3.7) % 7) - 3);
      weatherGroup.add(s);
    }
  } else if (weather === 'sparkles') {
    const spMat = new THREE.MeshBasicMaterial({ color: '#FEF08A' });
    const spGeo = new THREE.OctahedronGeometry(0.16, 0);
    for (let i = 0; i < 20; i += 1) {
      const sp = new THREE.Mesh(spGeo, spMat);
      sp.position.set(((i * 3.9) % 12) - 6, 1.2 + (i % 5) * 0.9, ((i * 2.7) % 6) - 3);
      weatherGroup.add(sp);
      animatedProps.push({ mesh: sp, baseY: sp.position.y, phase: i * 1.1, speed: 2.6, spin: 2.2 });
    }
  } else if (weather === 'confetti') {
    const colors = ['#FF5A1F', '#FFE03D', '#38BDF8', '#10B981', '#F472B6'];
    const cGeo = new THREE.BoxGeometry(0.18, 0.1, 0.04);
    for (let i = 0; i < 34; i += 1) {
      const cm = new THREE.Mesh(cGeo, new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }));
      cm.position.set(((i * 4.1) % 14) - 7, 1 + ((i * 2.3) % 7), ((i * 3.1) % 6) - 3);
      weatherGroup.add(cm);
    }
  }

  return {
    group,
    weatherGroup,
    waterMesh,
    waterTexture,
    disposables,
    animatedProps,
    fogColor,
    fogDensity,
    skyTop,
    skyBottom,
  };
}
