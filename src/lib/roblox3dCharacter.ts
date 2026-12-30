import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {
  CharacterExpression,
  CharacterPose,
  OverheadColor,
  SceneCastMember,
  TownCharacter,
} from '../types';

export interface RiggedRobloxCharacter {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  faceCanvas: HTMLCanvasElement;
  faceTexture: THREE.CanvasTexture;
  faceCtx: CanvasRenderingContext2D;
  lastExpression: string;
  lastBlink: boolean;
  overheadSprite: THREE.Sprite | null;
  speechSprite: THREE.Sprite | null;
  baseScale: number;
  isTall: boolean;
}

const OVERHEAD_STYLES: Record<OverheadColor, { bg: string; border: string; text: string }> = {
  red: { bg: '#DC2626', border: '#FCA5A5', text: '#FFFFFF' },
  gold: { bg: '#F59E0B', border: '#FEF08A', text: '#1C1917' },
  green: { bg: '#10B981', border: '#A7F3D0', text: '#052E16' },
  blue: { bg: '#2563EB', border: '#93C5FD', text: '#FFFFFF' },
  purple: { bg: '#9333EA', border: '#E9D5FF', text: '#FFFFFF' },
  white: { bg: '#F8FAFC', border: '#CBD5E1', text: '#0F172A' },
};

function drawFaceOnCanvas(
  ctx: CanvasRenderingContext2D,
  skinColor: string,
  expression: CharacterExpression,
  blink: boolean
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle plastic warmth & gentle edge shading
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const eyeY = h * 0.43;
  const leftX = w * 0.36;
  const rightX = w * 0.64;
  const mouthY = h * 0.69;

  // Soft worried brownish-rosy shadow halos behind eyes/brows (iconic GreenBroRants touch!)
  if (expression === 'shocked' || expression === 'scared' || expression === 'sad' || expression === 'neutral') {
    [leftX, rightX].forEach((ex) => {
      const shade = ctx.createRadialGradient(ex, eyeY - 4, 4, ex, eyeY - 4, 34);
      shade.addColorStop(0, 'rgba(110,64,52,0.34)');
      shade.addColorStop(1, 'rgba(110,64,52,0)');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(ex, eyeY - 4, 34, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  ctx.strokeStyle = '#141316';
  ctx.fillStyle = '#141316';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Eyes & eyebrows
  if (expression === 'wink') {
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(leftX - 17, eyeY - 4);
    ctx.quadraticCurveTo(leftX, eyeY + 12, leftX + 17, eyeY - 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(rightX, eyeY, 12, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(rightX - 4, eyeY - 5, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(rightX - 18, eyeY - 34);
    ctx.quadraticCurveTo(rightX, eyeY - 44, rightX + 18, eyeY - 32);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(leftX - 16, eyeY - 26);
    ctx.lineTo(leftX + 16, eyeY - 26);
    ctx.stroke();
  } else if (expression === 'hum') {
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(leftX - 18, eyeY + 4);
    ctx.quadraticCurveTo(leftX, eyeY + 12, leftX + 18, eyeY + 4);
    ctx.moveTo(rightX - 18, eyeY + 4);
    ctx.quadraticCurveTo(rightX, eyeY + 12, rightX + 18, eyeY + 4);
    ctx.stroke();
  } else if (blink) {
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(leftX - 16, eyeY);
    ctx.lineTo(leftX + 16, eyeY);
    ctx.moveTo(rightX - 16, eyeY);
    ctx.lineTo(rightX + 16, eyeY);
    ctx.stroke();
  } else if (expression === 'shocked' || expression === 'scared') {
    // Expressive tall dark oval cartoon eyes + curved worry eyebrows (matches oar2.jpg!)
    ctx.fillStyle = '#141316';
    [leftX, rightX].forEach((ex) => {
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 2, 13, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    // Tilted worried comic brows
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(leftX - 18, eyeY - 28);
    ctx.quadraticCurveTo(leftX - 2, eyeY - 32, leftX + 14, eyeY - 40);
    ctx.moveTo(rightX - 14, eyeY - 40);
    ctx.quadraticCurveTo(rightX + 2, eyeY - 32, rightX + 18, eyeY - 28);
    ctx.stroke();
  } else if (expression === 'rich') {
    ctx.fillStyle = '#D97706';
    ctx.font = '800 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('$', leftX, eyeY);
    ctx.fillText('$', rightX, eyeY);
  } else if (expression === 'smirk' || expression === 'happy') {
    // Bold half-lidded amused eyes matching f3.jpg!
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 6;
    [leftX, rightX].forEach((ex) => {
      ctx.beginPath();
      ctx.arc(ex, eyeY + 2, 15, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#141316';
      ctx.beginPath();
      ctx.arc(ex, eyeY + 5, 7, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
    });
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(leftX - 18, eyeY - 22);
    ctx.lineTo(leftX + 15, eyeY - 24);
    ctx.moveTo(rightX - 15, eyeY - 24);
    ctx.lineTo(rightX + 18, eyeY - 22);
    ctx.stroke();
  } else {
    const eyeH = expression === 'taped' ? 9 : 16;
    ctx.fillStyle = '#141316';
    [leftX, rightX].forEach((ex) => {
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 12, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
      if (eyeH > 11) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 3.5, eyeY - 4.5, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#141316';
      }
    });

    ctx.lineWidth = 8;
    if (expression === 'angry') {
      ctx.beginPath();
      ctx.moveTo(leftX - 18, eyeY - 30);
      ctx.lineTo(leftX + 16, eyeY - 18);
      ctx.moveTo(rightX - 16, eyeY - 18);
      ctx.lineTo(rightX + 18, eyeY - 30);
      ctx.stroke();
    } else if (expression === 'sad') {
      ctx.beginPath();
      ctx.moveTo(leftX - 18, eyeY - 24);
      ctx.lineTo(leftX + 15, eyeY - 36);
      ctx.moveTo(rightX - 15, eyeY - 36);
      ctx.lineTo(rightX + 18, eyeY - 24);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(leftX - 16, eyeY - 25);
      ctx.lineTo(leftX + 15, eyeY - 25);
      ctx.moveTo(rightX - 15, eyeY - 25);
      ctx.lineTo(rightX + 16, eyeY - 25);
      ctx.stroke();
    }
  }

  // Tear drops if sad
  if (expression === 'sad') {
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(leftX, eyeY + 26, 7, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(rightX, eyeY + 26, 7, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouths (bold black ink outline + bright red open interior like oar2.jpg & f3.jpg!)
  ctx.strokeStyle = '#141316';
  ctx.fillStyle = '#141316';
  ctx.lineWidth = 9;
  if (expression === 'taped') {
    ctx.fillStyle = '#CBD5E1';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 5;
    ctx.fillRect(w * 0.14, mouthY - 22, w * 0.72, 42);
    ctx.strokeRect(w * 0.14, mouthY - 22, w * 0.72, 42);
  } else if (expression === 'wavy') {
    // Classic nervous squiggly frown mouth matching Ashyyy Rank hero!
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(w * 0.3, mouthY + 4);
    ctx.lineTo(w * 0.38, mouthY - 6);
    ctx.lineTo(w * 0.46, mouthY + 6);
    ctx.lineTo(w * 0.54, mouthY - 6);
    ctx.lineTo(w * 0.62, mouthY + 6);
    ctx.lineTo(w * 0.7, mouthY - 4);
    ctx.stroke();
  } else if (expression === 'wink') {
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, mouthY, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 6;
    ctx.stroke();
  } else if (expression === 'shocked' || expression === 'scared') {
    // Classic wide flat-bottom rounded "D" alarm mouth with bright red tongue fill!
    ctx.fillStyle = '#E11D2E';
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(w * 0.37, mouthY + 12);
    ctx.quadraticCurveTo(w * 0.37, mouthY - 20, w * 0.5, mouthY - 20);
    ctx.quadraticCurveTo(w * 0.63, mouthY - 20, w * 0.63, mouthY + 12);
    ctx.quadraticCurveTo(w * 0.5, mouthY + 17, w * 0.37, mouthY + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'happy' || expression === 'rich' || expression === 'smirk') {
    // Wide cheerful open red mouth (matches f3.jpg!)
    ctx.fillStyle = '#E11D2E';
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, mouthY - 12);
    ctx.lineTo(w * 0.66, mouthY - 12);
    ctx.quadraticCurveTo(w * 0.64, mouthY + 28, w * 0.5, mouthY + 28);
    ctx.quadraticCurveTo(w * 0.36, mouthY + 28, w * 0.34, mouthY - 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'angry' || expression === 'sad') {
    ctx.beginPath();
    ctx.arc(w * 0.5, mouthY + 20, 22, Math.PI + 0.25, -0.25);
    ctx.stroke();
  } else if (expression === 'hum') {
    ctx.beginPath();
    ctx.moveTo(w * 0.41, mouthY);
    ctx.quadraticCurveTo(w * 0.5, mouthY + 8, w * 0.59, mouthY);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#DC2626';
    ctx.strokeStyle = '#141316';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, mouthY, 11, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function addFabricKnitOverlay(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Subtle vertical knit / woven texture seen across sweaters & hoodies in reference!
  for (let x = 0; x < w; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(0,0,0,0.065)' : 'rgba(255,255,255,0.065)';
    ctx.fillRect(x, 0, 2, h);
  }
  for (let y = 0; y < h; y += 24) {
    ctx.fillStyle = 'rgba(0,0,0,0.03)';
    ctx.fillRect(0, y, w, 2);
  }
}

function createTorsoTexture(char: TownCharacter): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = char.shirtColor;
  ctx.fillRect(0, 0, 256, 256);

  const outfit = char.outfitStyle || (char.hairStyle === 'hoodie' ? 'hoodie' : 'casual');

  if (outfit === 'striped_sweater') {
    addFabricKnitOverlay(ctx, 256, 256);
    // Iconic twin dark navy sweater stripes near hem (oar2.jpg & f1.jpg!)
    ctx.fillStyle = '#1F2F4C';
    ctx.fillRect(0, 178, 256, 20);
    ctx.fillRect(0, 212, 256, 18);
    // Ribbed crew neckline
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(128, 8, 56, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (outfit === 'hoodie') {
    addFabricKnitOverlay(ctx, 256, 256);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(128, 12);
    ctx.lineTo(128, 248);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(120, 0, 16, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(102, 26, 6, 36);
    ctx.fillRect(148, 26, 6, 36);
  } else if (outfit === 'suit') {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(86, 0);
    ctx.lineTo(170, 0);
    ctx.lineTo(128, 146);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(120, 20);
    ctx.lineTo(136, 20);
    ctx.lineTo(144, 150);
    ctx.lineTo(128, 182);
    ctx.lineTo(112, 150);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0F1117';
    ctx.fillRect(0, 224, 256, 32);
  } else if (outfit === 'pajamas') {
    addFabricKnitOverlay(ctx, 256, 256);
    ctx.fillStyle = '#15803D';
    for (let x = 0; x < 256; x += 36) {
      ctx.fillRect(x, 0, 18, 256);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(124, 0, 8, 256);
  } else if (outfit === 'mayor') {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(96, 0);
    ctx.lineTo(160, 0);
    ctx.lineTo(128, 120);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(228, 10);
    ctx.lineTo(28, 256);
    ctx.stroke();

    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.arc(92, 178, 24, 0, Math.PI * 2);
    ctx.fill();
  } else if (outfit === 'uniform') {
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.arc(76, 86, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 206, 256, 26);
    ctx.fillStyle = '#EAB308';
    ctx.fillRect(110, 206, 36, 26);
  } else if (outfit === 'dress') {
    addFabricKnitOverlay(ctx, 256, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let y = 0; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 32) {
        if ((x + y) % 64 === 0) ctx.fillRect(x, y, 16, 16);
      }
    }
    ctx.fillStyle = 'rgba(15,23,42,0.3)';
    ctx.fillRect(0, 198, 256, 24);
  } else {
    addFabricKnitOverlay(ctx, 256, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(88, 0, 80, 18);
  }

  if (char.chestLabel && char.chestLabel.trim().length > 0) {
    ctx.fillStyle = '#FFFDF5';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 6;
    ctx.fillRect(68, 84, 120, 74);
    ctx.strokeRect(68, 84, 120, 74);
    ctx.fillStyle = '#111827';
    ctx.font = '800 50px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char.chestLabel.slice(0, 6), 128, 124);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSleeveTexture(color: string, addCuff: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  addFabricKnitOverlay(ctx, 128, 128);

  if (addCuff) {
    ctx.fillStyle = '#E6E9EC';
    ctx.fillRect(0, 110, 128, 18);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, 108, 128, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPantsTexture(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  addFabricKnitOverlay(ctx, 128, 128);

  // Subtle brushed denim highlight + cuffed white sock/hem trim (matches oar2.jpg!)
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.06)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#DCE2E8';
  ctx.fillRect(0, 106, 128, 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBadgeSprite(text: string, palette: { bg: string; border: string; text: string }): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);

  // Detect Rank Badge format like "S 2", "A 412", "F 3412", "C 908" (Ashyyy style!)
  const rankMatch = text.trim().match(/^([SABCDF\?])\s+(\d+|[\?]+)$/i);
  if (rankMatch) {
    const letter = rankMatch[1].toUpperCase();
    const num = rankMatch[2];
    const bw = 380;
    const bh = 90;
    const x = (512 - bw) / 2;
    const y = (128 - bh) / 2;

    ctx.fillStyle = palette.bg;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 45);
    ctx.fill();
    ctx.stroke();

    // Circular letter emblem on left
    const cr = 34;
    const cx = x + 48;
    const cy = 64;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.text;
    ctx.font = '900 46px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, cx, cy + 2);

    ctx.font = '900 50px "Bricolage Grotesque", sans-serif';
    ctx.fillText(num, x + bw * 0.62, 66, bw * 0.56);
  } else {
    ctx.font = '800 54px "Bricolage Grotesque", sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = Math.min(480, Math.max(180, tw + 72));
    const bh = 86;
    const x = (512 - bw) / 2;
    const y = (128 - bh) / 2;

    ctx.fillStyle = palette.bg;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 65, bw - 36);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.2, 0.55, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function makeSpeechSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 148);

  ctx.font = '700 42px "DM Sans", sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = Math.min(480, Math.max(180, tw + 68));
  const bh = 88;
  const x = (512 - bw) / 2;
  const y = 14;

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, 26);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(238, y + bh - 3);
  ctx.lineTo(256, y + bh + 24);
  ctx.lineTo(274, y + bh - 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, y + bh / 2 + 2, bw - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.45, 0.72, 1);
  sprite.renderOrder = 21;
  return sprite;
}

function buildAlienHood(headGroup: THREE.Group) {
  // Cute lime-green 3-eyed plush alien hood matching oar2.jpg!
  const greenMat = new THREE.MeshStandardMaterial({ color: '#6DB61C', roughness: 0.82, metalness: 0.02 });
  const seamMat = new THREE.MeshStandardMaterial({ color: '#2F4D0D', roughness: 0.9 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.25 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.2 });

  // Main rounded plush dome hugging the Roblox head
  const hoodCap = new THREE.Mesh(SphereGeometryHalf(), greenMat);
  hoodCap.scale.set(0.62, 0.62, 0.56);
  hoodCap.position.set(0, 0.58, -0.02);
  hoodCap.castShadow = true;
  headGroup.add(hoodCap);

  // Plush collar cuff wrapping around forehead & sides
  const brim = new THREE.Mesh(new RoundedBoxGeometry(0.98, 0.22, 0.92, 3, 0.08), greenMat);
  brim.position.set(0, 0.72, 0);
  headGroup.add(brim);

  // Curved dark smile seam above face opening
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.04), seamMat);
  seam.position.set(0, 0.74, 0.45);
  headGroup.add(seam);

  // Side cheek ear-flaps hanging beside the Roblox head
  [-0.49, 0.49].forEach((sx) => {
    const flap = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.68, 0.36, 2, 0.06), greenMat);
    flap.position.set(sx, 0.4, 0.06);
    flap.rotation.z = sx < 0 ? 0.08 : -0.08;
    flap.castShadow = true;
    headGroup.add(flap);

    // Pointed flared alien ears on left/right
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.52, 8), greenMat);
    ear.position.set(sx * 1.48, 0.74, 0.02);
    ear.rotation.z = sx < 0 ? 1.25 : -1.25;
    headGroup.add(ear);
  });

  // Back plush hood wall
  const back = new THREE.Mesh(new RoundedBoxGeometry(0.96, 0.72, 0.28, 3, 0.08), greenMat);
  back.position.set(0, 0.45, -0.34);
  headGroup.add(back);

  // Three big glossy white cartoon eyes with black pupils
  const eyeConfigs = [
    { x: -0.29, y: 0.94, z: 0.35, r: 0.145, ry: -0.32 },
    { x: 0, y: 0.99, z: 0.42, r: 0.165, ry: 0 },
    { x: 0.29, y: 0.94, z: 0.35, r: 0.145, ry: 0.32 },
  ];
  eyeConfigs.forEach((ec) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(ec.r, 14, 14), whiteMat);
    eye.scale.set(1.0, 1.1, 0.62);
    eye.position.set(ec.x, ec.y, ec.z);
    eye.rotation.y = ec.ry;

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(ec.r * 0.42, 10, 10), pupilMat);
    pupil.scale.set(1, 1, 0.5);
    pupil.position.set(ec.x, ec.y, ec.z + ec.r * 0.52);
    headGroup.add(eye, pupil);
  });

  // Cute antenna with round plush ball on top
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.38, 8), greenMat);
  stem.position.set(0, 1.26, 0.04);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), greenMat);
  ball.position.set(0, 1.48, 0.04);
  headGroup.add(stem, ball);
}

function SphereGeometryHalf(): THREE.BufferGeometry {
  return new THREE.SphereGeometry(0.92, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65);
}

function buildMessySpikyHair(headGroup: THREE.Group, hairMat: THREE.MeshStandardMaterial) {
  // Base dark hair dome hugging crown tightly
  const hairCap = new THREE.Mesh(new RoundedBoxGeometry(0.88, 0.24, 0.84, 3, 0.06), hairMat);
  hairCap.position.set(0, 0.75, -0.02);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Back hair layer
  const back = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.44, 0.2, 2, 0.05), hairMat);
  back.position.set(0, 0.56, -0.34);
  headGroup.add(back);

  // Messy layered spiky tufts across front bangs & crown (matches oar2.jpg & f3.jpg!)
  const tuftGeo = new THREE.ConeGeometry(0.16, 0.34, 4);
  const bangs = [
    [-0.31, 0.82, 0.24, 0.58, 0.36],
    [-0.14, 0.86, 0.32, 0.64, 0.14],
    [0.05, 0.88, 0.33, 0.68, -0.08],
    [0.24, 0.84, 0.28, 0.62, -0.32],
  ];
  bangs.forEach(([x, y, z, rx, rz]) => {
    const t = new THREE.Mesh(tuftGeo, hairMat);
    t.position.set(x, y, z);
    t.rotation.set(rx, 0, rz);
    t.castShadow = true;
    headGroup.add(t);
  });

  // Crown angled spikes
  const crown = [
    [-0.24, 0.92, -0.06, -0.32, 0.42],
    [0.02, 0.94, 0.02, -0.2, 0.05],
    [0.24, 0.91, -0.08, -0.28, -0.45],
    [-0.36, 0.8, -0.14, -0.45, 0.75],
    [0.36, 0.8, -0.14, -0.45, -0.75],
  ];
  crown.forEach(([x, y, z, rx, rz]) => {
    const t = new THREE.Mesh(tuftGeo, hairMat);
    t.scale.set(1.15, 0.9, 1.15);
    t.position.set(x, y, z);
    t.rotation.set(rx, 0.35, rz);
    headGroup.add(t);
  });
}

export function buildRobloxCharacter(
  char: TownCharacter,
  member: SceneCastMember
): RiggedRobloxCharacter {
  const root = new THREE.Group();
  const build = char.bodyBuild || 'normal';
  const defaultBuildScale = build === 'tiny' ? 0.72 : build === 'buff' ? 1.18 : 1.0;
  const baseScale = char.scale ? Math.max(0.65, Math.min(2.15, char.scale)) : defaultBuildScale;
  const isTall = baseScale >= 1.4;
  const isBuff = build === 'buff';
  root.scale.setScalar(baseScale);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({
    color: char.skinColor,
    roughness: 0.48,
    metalness: 0.02,
  });

  const torsoTex = createTorsoTexture(char);
  const sleeveTex = createSleeveTexture(
    char.shirtColor,
    char.outfitStyle === 'striped_sweater' || char.outfitStyle === 'hoodie'
  );
  const pantsTex = createPantsTexture(char.pantsColor);

  const torsoBaseMat = new THREE.MeshStandardMaterial({
    map: sleeveTex,
    roughness: 0.84,
    metalness: 0.02,
  });
  const torsoFrontMat = new THREE.MeshStandardMaterial({
    map: torsoTex,
    roughness: 0.84,
    metalness: 0.02,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsTex,
    roughness: 0.8,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: char.hairColor,
    roughness: 0.3,
    metalness: 0.08,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: '#191E28',
    roughness: 0.72,
    metalness: 0.06,
  });

  // Crisp ground contact shadow under feet
  const shadowGeo = new THREE.CircleGeometry(0.64, 24);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Classic crisp sharp-beveled R6 proportions (less puffy, more Roblox Studio!)
  const legGeo = new RoundedBoxGeometry(0.43, 0.92, 0.44, 2, 0.032);
  const shoeGeo = new RoundedBoxGeometry(0.44, 0.14, 0.48, 2, 0.02);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.225, 0.92, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.y = -0.46;
  leftLeg.castShadow = true;
  leftLeg.receiveShadow = true;
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(0, -0.85, 0.02);
  leftLegPivot.add(leftLeg, leftShoe);
  bodyGroup.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.225, 0.92, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.y = -0.46;
  rightLeg.castShadow = true;
  rightLeg.receiveShadow = true;
  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.position.set(0, -0.85, 0.02);
  rightLegPivot.add(rightLeg, rightShoe);
  bodyGroup.add(rightLegPivot);

  if (char.outfitStyle === 'dress') {
    const skirtGeo = new THREE.CylinderGeometry(0.44, 0.62, 0.56, 8);
    const skirt = new THREE.Mesh(skirtGeo, torsoBaseMat);
    skirt.position.y = 0.78;
    skirt.castShadow = true;
    bodyGroup.add(skirt);
  }

  // Sharp-beveled R6 Torso with optional hilarious oversized BUFF chest (Odd Blox style!)
  const torsoW = isBuff ? 1.56 : 0.92;
  const torsoD = isBuff ? 0.96 : 0.5;
  const torsoGeo = new RoundedBoxGeometry(torsoW, isBuff ? 1.12 : 0.98, torsoD, isBuff ? 3 : 2, isBuff ? 0.22 : 0.038);
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoBaseMat);
  torsoMesh.position.y = isBuff ? 1.48 : 1.41;
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyGroup.add(torsoMesh);

  if (isBuff) {
    // Exaggerated twin pectoral muscle cushions + giant deltoid shoulder globes!
    const pecGeo = new RoundedBoxGeometry(0.72, 0.56, 0.42, 3, 0.2);
    const lPec = new THREE.Mesh(pecGeo, torsoBaseMat);
    lPec.position.set(-0.36, 1.66, 0.42);
    const rPec = lPec.clone();
    rPec.position.x = 0.36;
    bodyGroup.add(lPec, rPec);
  } else {
    const printGeo = new THREE.PlaneGeometry(0.86, 0.92);
    const printMesh = new THREE.Mesh(printGeo, torsoFrontMat);
    printMesh.position.set(0, 1.41, 0.254);
    bodyGroup.add(printMesh);
  }

  // Optional chunky metallic silver boss chain draped across chest!
  if (char.accessory === 'chain') {
    const chainMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.2, metalness: 0.88 });
    const chain = new THREE.Mesh(new THREE.TorusGeometry(isBuff ? 0.56 : 0.38, 0.055, 8, 20, Math.PI), chainMat);
    chain.position.set(0, isBuff ? 1.88 : 1.76, isBuff ? 0.56 : 0.28);
    chain.rotation.z = Math.PI;
    bodyGroup.add(chain);
  }

  // Articulated R6 arms with optional giant muscular bicep deltoids
  const armSleeveGeo = isBuff
    ? new RoundedBoxGeometry(0.58, 0.86, 0.62, 3, 0.22)
    : new RoundedBoxGeometry(0.4, 0.76, 0.4, 2, 0.032);
  const handGeo = isBuff
    ? new RoundedBoxGeometry(0.46, 0.28, 0.46, 2, 0.08)
    : new RoundedBoxGeometry(0.39, 0.22, 0.39, 2, 0.028);

  const buildArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (isBuff ? 1.06 : 0.67), isBuff ? 1.84 : 1.79, 0);
    if (isBuff) {
      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), torsoBaseMat);
      delt.position.set(0, -0.02, 0);
      pivot.add(delt);
    }
    const sleeve = new THREE.Mesh(armSleeveGeo, torsoBaseMat);
    sleeve.position.y = isBuff ? -0.38 : -0.31;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = isBuff ? -0.9 : -0.78;
    hand.castShadow = true;
    pivot.add(sleeve, hand);
    bodyGroup.add(pivot);
    return pivot;
  };

  const leftArmPivot = buildArm(-1);
  const rightArmPivot = buildArm(1);

  const extraNeck = char.neckLength || (isTall ? 0.42 : 0);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.92 + extraNeck, 0);
  bodyGroup.add(headGroup);

  if (extraNeck > 0.05) {
    const neckGeo = new RoundedBoxGeometry(0.32, extraNeck + 0.16, 0.32, 2, 0.05);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.set(0, -extraNeck * 0.46, 0);
    neck.castShadow = true;
    headGroup.add(neck);
  }

  // Classic gently-beveled Roblox head
  const headGeo = new RoundedBoxGeometry(0.84, 0.78, 0.78, 3, 0.12);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.y = 0.4;
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Expressive decal face
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  const faceCtx = faceCanvas.getContext('2d')!;
  drawFaceOnCanvas(faceCtx, char.skinColor, member.expression, false);
  const faceTexture = new THREE.CanvasTexture(faceCanvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTexture,
    roughness: 0.46,
    metalness: 0.02,
  });
  const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.62), faceMat);
  facePlane.position.set(0, 0.38, 0.394);
  headGroup.add(facePlane);

  // Hair & Hats
  if (char.hairStyle === 'alien_hood') {
    buildAlienHood(headGroup);
  } else if (char.hairStyle === 'tophat') {
    const brimMat = new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.45, metalness: 0.1 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.08, 16), brimMat);
    brim.position.y = 0.8;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.68, 16), brimMat);
    crown.position.y = 1.14;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.35, 0.11, 16),
      new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.3, metalness: 0.4 })
    );
    band.position.y = 0.89;
    headGroup.add(brim, crown, band);
  } else if (char.hairStyle === 'police') {
    const capMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.45, metalness: 0.08 });
    const top = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.28, 0.88, 2, 0.06), capMat);
    top.position.y = 0.86;
    const visor = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.07, 0.32, 2, 0.02), capMat);
    visor.position.set(0, 0.72, 0.42);
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.16, 0.06),
      new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.25, metalness: 0.75 })
    );
    badge.position.set(0, 0.85, 0.44);
    headGroup.add(top, visor, badge);
  } else if (char.hairStyle === 'spiky' || char.hairStyle === 'short' || char.hairStyle === 'hoodie') {
    buildMessySpikyHair(headGroup, hairMat);
  } else if (char.hairStyle === 'bob' || char.hairStyle === 'long') {
    const len = char.hairStyle === 'long' ? 0.92 : 0.58;
    const hairTop = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.26, 0.88, 3, 0.08), hairMat);
    hairTop.position.set(0, 0.76, -0.02);
    const sideGeo = new RoundedBoxGeometry(0.22, len, 0.64, 2, 0.05);
    const leftSide = new THREE.Mesh(sideGeo, hairMat);
    leftSide.position.set(-0.42, 0.72 - len / 2, -0.04);
    const rightSide = new THREE.Mesh(sideGeo, hairMat);
    rightSide.position.set(0.42, 0.72 - len / 2, -0.04);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.88, len, 0.22, 2, 0.05), hairMat);
    back.position.set(0, 0.72 - len / 2, -0.36);
    headGroup.add(hairTop, leftSide, rightSide, back);
  } else if (char.hairStyle === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.48, metalness: 0.05 });
    const dome = new THREE.Mesh(new RoundedBoxGeometry(0.88, 0.28, 0.84, 3, 0.09), capMat);
    dome.position.set(0, 0.76, 0);
    const bill = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.07, 0.36, 2, 0.02), capMat);
    bill.position.set(0, 0.67, 0.45);
    headGroup.add(dome, bill);
  }

  // Accessories
  if (char.accessory === 'headband') {
    const band = new THREE.Mesh(
      new RoundedBoxGeometry(0.89, 0.11, 0.82, 2, 0.03),
      new THREE.MeshStandardMaterial({ color: '#FF5A1F', roughness: 0.4, metalness: 0.05 })
    );
    band.position.set(0, 0.67, 0.02);
    headGroup.add(band);
  } else if (char.accessory === 'crown' || char.hairStyle === 'crown') {
    const goldMat = new THREE.MeshStandardMaterial({ color: '#FBBF24', roughness: 0.22, metalness: 0.82 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.16, 6), goldMat);
    base.position.y = 0.94;
    for (let i = 0; i < 6; i += 1) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 4), goldMat);
      const a = (i / 6) * Math.PI * 2;
      spike.position.set(Math.cos(a) * 0.28, 1.09, Math.sin(a) * 0.28);
      headGroup.add(spike);
    }
    headGroup.add(base);
  } else if (char.accessory === 'glasses') {
    const frameMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.3, metalness: 0.4 });
    const lFrame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.04), frameMat);
    lFrame.position.set(-0.17, 0.42, 0.41);
    const rFrame = lFrame.clone();
    rFrame.position.x = 0.17;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.04), frameMat);
    bridge.position.set(0, 0.42, 0.41);
    headGroup.add(lFrame, rFrame, bridge);
  } else if (char.accessory === 'headphones') {
    const bandMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.35, metalness: 0.3 });
    const cupMat = new THREE.MeshStandardMaterial({ color: '#FF5A1F', roughness: 0.32, metalness: 0.2 });
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.055, 8, 20, Math.PI), bandMat);
    arc.position.y = 0.45;
    const lCup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12), cupMat);
    lCup.rotation.z = Math.PI / 2;
    lCup.position.set(-0.46, 0.42, 0);
    const rCup = lCup.clone();
    rCup.position.x = 0.46;
    headGroup.add(arc, lCup, rCup);
  } else if (char.accessory === 'halo') {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.045, 10, 28),
      new THREE.MeshBasicMaterial({ color: '#FEF08A' })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 1.15;
    headGroup.add(halo);
  } else if (char.accessory === 'bow') {
    const bowMat = new THREE.MeshStandardMaterial({ color: '#F472B6', roughness: 0.4 });
    const l = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.16, 0.12, 2, 0.05), bowMat);
    l.position.set(-0.14, 0.92, 0.08);
    const r = l.clone();
    r.position.x = 0.14;
    headGroup.add(l, r);
  }

  let overheadSprite: THREE.Sprite | null = null;
  if (member.overheadTag && member.overheadTag.trim().length > 0) {
    const pal = OVERHEAD_STYLES[member.overheadColor] || OVERHEAD_STYLES.gold;
    overheadSprite = makeBadgeSprite(member.overheadTag.trim(), pal);
    overheadSprite.position.set(0, 3.22 + extraNeck, 0);
    bodyGroup.add(overheadSprite);
  }

  let speechSprite: THREE.Sprite | null = null;
  if (member.speechBubble && member.speechBubble.trim().length > 0) {
    speechSprite = makeSpeechSprite(member.speechBubble.trim());
    speechSprite.position.set(0.35, (overheadSprite ? 3.88 : 3.35) + extraNeck, 0.15);
    bodyGroup.add(speechSprite);
  }

  return {
    root,
    bodyGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    faceCanvas,
    faceTexture,
    faceCtx,
    lastExpression: member.expression,
    lastBlink: false,
    overheadSprite,
    speechSprite,
    baseScale,
    isTall,
  };
}

export function animateRobloxCharacter(
  rig: RiggedRobloxCharacter,
  char: TownCharacter,
  pose: CharacterPose,
  expression: CharacterExpression,
  t: number,
  seed: number
) {
  const blink =
    expression !== 'shocked' &&
    expression !== 'scared' &&
    expression !== 'wink' &&
    expression !== 'hum' &&
    Math.sin(t * 1.9 + seed * 5.7) > 0.97;

  if (blink !== rig.lastBlink || expression !== rig.lastExpression) {
    drawFaceOnCanvas(rig.faceCtx, char.skinColor, expression, blink);
    rig.faceTexture.needsUpdate = true;
    rig.lastBlink = blink;
    rig.lastExpression = expression;
  }

  let bodyY = 0;
  let bodyRotZ = 0;
  let bodyRotX = 0;
  let headRotX = Math.sin(t * 2.1 + seed) * 0.04;
  let headRotY = Math.sin(t * 1.3 + seed) * 0.05;
  let lArmX = 0.06;
  let rArmX = -0.06;
  let lArmZ = -0.08;
  let rArmZ = 0.08;
  let lLegX = 0;
  let rLegX = 0;

  if (pose === 'idle') {
    bodyY = Math.sin(t * 2.8 + seed) * 0.03;
    lArmX = Math.sin(t * 2.2 + seed) * 0.05;
    rArmX = -Math.sin(t * 2.2 + seed) * 0.05;
  } else if (pose === 'walk') {
    const s = Math.sin(t * 7.2 + seed);
    bodyY = Math.abs(s) * 0.08;
    lLegX = s * 0.65;
    rLegX = -s * 0.65;
    lArmX = -s * 0.58;
    rArmX = s * 0.58;
    bodyRotZ = s * 0.04;
  } else if (pose === 'wave') {
    bodyY = Math.sin(t * 3.4 + seed) * 0.04;
    rArmZ = 2.45 + Math.sin(t * 11) * 0.22;
    rArmX = -0.25;
    headRotY = Math.sin(t * 3) * 0.1;
  } else if (pose === 'shocked') {
    bodyY = Math.abs(Math.sin(t * 9 + seed)) * 0.08;
    lArmX = -1.65;
    rArmX = -1.65;
    lArmZ = -0.45 + Math.sin(t * 16 + seed) * 0.06;
    rArmZ = 0.45 - Math.sin(t * 16 + seed) * 0.06;
    headRotX = -0.08 + Math.sin(t * 18 + seed) * 0.03;
  } else if (pose === 'jump') {
    const j = Math.abs(Math.sin(t * 5.2 + seed));
    bodyY = j * 0.72;
    lArmZ = -2.3;
    rArmZ = 2.3;
    lLegX = -0.25 * j;
    rLegX = 0.25 * j;
  } else if (pose === 'cry') {
    bodyY = Math.sin(t * 12) * 0.02;
    bodyRotX = 0.18;
    lArmX = -1.9;
    rArmX = -1.9;
    lArmZ = 0.22;
    rArmZ = -0.22;
    headRotX = 0.2 + Math.sin(t * 14) * 0.04;
  } else if (pose === 'point') {
    rArmX = -1.52;
    rArmZ = 0.15;
    bodyRotZ = -0.04;
    headRotY = 0.12;
  } else if (pose === 'shrug') {
    lArmZ = -0.92;
    rArmZ = 0.92;
    lArmX = -0.28;
    rArmX = -0.28;
    bodyY = Math.sin(t * 4) * 0.04;
    headRotY = Math.sin(t * 2.5) * 0.15;
  } else if (pose === 'dance') {
    const d = Math.sin(t * 8.5 + seed);
    bodyY = Math.abs(d) * 0.28;
    bodyRotZ = d * 0.18;
    lArmZ = -2.1 + d * 0.65;
    rArmZ = 2.1 + d * 0.65;
    lLegX = d * 0.55;
    rLegX = -d * 0.55;
  } else if (pose === 'hide') {
    // Dramatic startled crouch/kneel look matching oar2.jpg!
    bodyY = -0.45;
    bodyRotX = 0.22;
    lArmX = -1.35;
    rArmX = -1.35;
    lArmZ = -0.22;
    rArmZ = 0.22;
    lLegX = -1.1;
    rLegX = -1.1;
  }

  rig.bodyGroup.position.y = bodyY;
  rig.bodyGroup.rotation.set(bodyRotX, 0, bodyRotZ);
  rig.headGroup.rotation.set(headRotX, headRotY, 0);
  rig.leftArmPivot.rotation.set(lArmX, 0, lArmZ);
  rig.rightArmPivot.rotation.set(rArmX, 0, rArmZ);
  rig.leftLegPivot.rotation.set(lLegX, 0, 0);
  rig.rightLegPivot.rotation.set(rLegX, 0, 0);

  if (rig.overheadSprite) {
    rig.overheadSprite.position.y =
      3.25 + (rig.isTall ? 0.42 : 0) + Math.sin(t * 3.2 + seed) * 0.08;
  }
}
