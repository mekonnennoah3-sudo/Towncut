import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CAPTION_STYLES } from '../data/presets';
import type { CaptionStyle, Episode, StoryScene } from '../types';
import {
  animateRobloxCharacter,
  buildRobloxCharacter,
  type RiggedRobloxCharacter,
} from './roblox3dCharacter';
import { buildTownEnvironment, type TownEnvironment } from './roblox3dWorld';

const _targetVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class Roblox3DStage {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private pmrem: THREE.PMREMGenerator;
  private envTex: THREE.Texture;

  private env: TownEnvironment | null = null;
  private rigs: Array<{ rig: RiggedRobloxCharacter; memberIndex: number; charId: string }> = [];
  private activeSceneKey = '';
  private activeEpisodeId = '';
  private currentSceneRef: StoryScene | null = null;
  private currentEpisodeRef: Episode | null = null;
  public readonly isSoftwareGl: boolean;

  constructor(width: number, height: number) {
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);

    // Zero-dependency procedural studio environment map for crisp toy-plastic bevel highlights
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;

    // Balanced warm/cool 3-point lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xaad0ff, 0x3b3348, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    this.keyLight.position.set(6, 12, 10);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 1024;
    this.keyLight.shadow.mapSize.height = 1024;
    this.keyLight.shadow.camera.left = -12;
    this.keyLight.shadow.camera.right = 12;
    this.keyLight.shadow.camera.top = 12;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 38;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    this.rimLight.position.set(-7, 7, -6);
    this.scene.add(this.rimLight);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  private clearActiveScene() {
    if (this.env) {
      this.scene.remove(this.env.group);
      this.env.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
      this.env.disposables.forEach((d) => d.dispose());
      this.env = null;
    }

    this.rigs.forEach(({ rig }) => {
      this.scene.remove(rig.root);
      rig.faceTexture.dispose();
      rig.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (!mat) return;
            const stdMat = mat as THREE.MeshStandardMaterial;
            if (stdMat.map && stdMat.map !== rig.faceTexture) {
              stdMat.map.dispose();
            }
            mat.dispose();
          });
        }
        if ((obj as THREE.Sprite).isSprite) {
          const s = obj as THREE.Sprite;
          s.material.map?.dispose();
          s.material.dispose();
        }
      });
    });
    this.rigs = [];
  }

  ensureScene(episode: Episode, sceneData: StoryScene) {
    const key = JSON.stringify({
      ep: episode.id,
      s: sceneData.id,
      b: sceneData.backdrop,
      w: sceneData.weather,
      sg: sceneData.signText,
      tt: sceneData.titleTag,
      lt: sceneData.lanterns,
      cr: sceneData.crowd,
      cast: sceneData.cast,
      chars: episode.characters.map((c) => `${c.id}:${c.shirtColor}:${c.hairStyle}:${c.accessory}:${c.outfitStyle}:${c.bodyBuild}:${c.chestLabel}:${c.scale}`),
    });

    if (key === this.activeSceneKey && episode.id === this.activeEpisodeId) {
      this.currentSceneRef = sceneData;
      this.currentEpisodeRef = episode;
      return;
    }

    this.clearActiveScene();
    this.activeSceneKey = key;
    this.activeEpisodeId = episode.id;
    this.currentSceneRef = sceneData;
    this.currentEpisodeRef = episode;

    // Build 3D town environment
    this.env = buildTownEnvironment(sceneData.backdrop, sceneData.weather, {
      signText: sceneData.signText,
      lanterns: sceneData.lanterns,
      crowd: sceneData.crowd,
    });
    this.scene.add(this.env.group);
    this.scene.fog = new THREE.FogExp2(this.env.fogColor, this.env.fogDensity);
    this.scene.background = this.env.fogColor;

    // Calibrate atmospheric lighting per backdrop
    const isMistyVillage = sceneData.backdrop === 'midnight_mystery';
    const isNight =
      isMistyVillage ||
      sceneData.backdrop === 'diner_neon' ||
      sceneData.backdrop === 'rooftop_storm';
    if (sceneData.backdrop === 'rank_plaza') {
      this.keyLight.color.setHex(0xfff7e6);
      this.keyLight.intensity = 2.15;
      this.hemiLight.color.setHex(0xcbe8ff);
      this.hemiLight.groundColor.setHex(0x9a8c76);
      this.hemiLight.intensity = 1.12;
      this.rimLight.color.setHex(0xffffff);
      this.rimLight.intensity = 0.7;
    } else if (sceneData.backdrop === 'mansion_sunset') {
      this.keyLight.color.setHex(0xffb878);
      this.keyLight.intensity = 1.95;
      this.hemiLight.color.setHex(0xfdba74);
      this.hemiLight.groundColor.setHex(0x4a2a24);
      this.hemiLight.intensity = 0.88;
      this.rimLight.color.setHex(0xfde68a);
      this.rimLight.intensity = 0.65;
    } else if (isMistyVillage) {
      // Moody dusty slate-blue daylight-dusk forest look matching GreenBroRants!
      this.keyLight.color.setHex(0xfff5e8);
      this.keyLight.intensity = 1.62;
      this.hemiLight.color.setHex(0x8faac9);
      this.hemiLight.groundColor.setHex(0x4a4d52);
      this.hemiLight.intensity = 1.05;
      this.rimLight.color.setHex(0xa8c6ea);
      this.rimLight.intensity = 0.78;
    } else if (isNight) {
      this.keyLight.color.setHex(0xffefd6);
      this.keyLight.intensity = 1.55;
      this.hemiLight.color.setHex(0x7ca2d6);
      this.hemiLight.groundColor.setHex(0x282638);
      this.hemiLight.intensity = 0.92;
      this.rimLight.color.setHex(0x7bb4f2);
      this.rimLight.intensity = 0.95;
    } else {
      this.keyLight.color.setHex(0xfff9ee);
      this.keyLight.intensity = 1.95;
      this.hemiLight.color.setHex(0xb8d4ea);
      this.hemiLight.groundColor.setHex(0x555c52);
      this.hemiLight.intensity = 0.98;
      this.rimLight.color.setHex(0xe8f1fa);
      this.rimLight.intensity = 0.6;
    }

    // Build 3D Roblox cast
    const charMap = new Map(episode.characters.map((c) => [c.id, c]));
    sceneData.cast.forEach((member, idx) => {
      const char = charMap.get(member.characterId) || episode.characters[0];
      if (!char) return;
      const rig = buildRobloxCharacter(char, member);

      // Map normalized x (0.18..0.82) to crisp 3D street X coordinates (-3.8..3.8)
      const worldX = (member.x - 0.5) * (sceneData.cast.length > 2 ? 7.6 : 6.4);
      const worldZ = member.z ?? (idx % 2 === 0 ? 0.5 : 0.15);
      rig.root.position.set(worldX, 0, worldZ);

      if (member.facing === 'left') {
        rig.root.rotation.y = -0.58;
      } else if (member.facing === 'right') {
        rig.root.rotation.y = 0.58;
      } else {
        rig.root.rotation.y = 0;
      }

      this.scene.add(rig.root);
      this.rigs.push({ rig, memberIndex: idx, charId: char.id });
    });
  }

  private applyCamera(sceneData: StoryScene, elapsed: number, duration: number, isVertical: boolean) {
    const p = Math.max(0, Math.min(1, elapsed / Math.max(0.5, duration)));
    const cam = this.camera;
    const focusRig = this.rigs[0]?.rig;
    const hasTall = this.rigs.some((r) => r.rig.isTall);

    let fx = focusRig ? focusRig.root.position.x : 0;
    let fy = focusRig ? (focusRig.isTall ? 3.1 : 1.7) : 1.7;
    let fz = focusRig ? focusRig.root.position.z : 0;

    // Average group center for group shots
    if (this.rigs.length > 1 && sceneData.camera !== 'hero_closeup') {
      fx = this.rigs.reduce((a, r) => a + r.rig.root.position.x, 0) / this.rigs.length;
      fy = hasTall ? 2.55 : 1.65;
    }

    const baseDist = isVertical ? 9.8 : 8.4;

    if (sceneData.camera === 'hero_closeup') {
      const closeDist = isVertical ? 3.65 : 3.9;
      const targetY = focusRig ? (focusRig.isTall ? 4.4 : 2.32) : 2.3;
      cam.position.set(
        fx + Math.sin(elapsed * 0.6) * 0.14,
        targetY + 0.08,
        fz + closeDist - p * 0.35
      );
      _targetVec.set(fx, targetY, fz);
      cam.lookAt(_targetVec);
    } else if (sceneData.camera === 'low_angle') {
      cam.position.set(fx - 0.6 + p * 0.8, 0.95, fz + baseDist * 0.92);
      _targetVec.set(fx, hasTall ? 3.1 : 2.2, fz);
      cam.lookAt(_targetVec);
    } else if (sceneData.camera === 'group_react') {
      const gDist = isVertical ? 8.6 : 7.2;
      cam.position.set(fx, 1.95, gDist - p * 0.4);
      _targetVec.set(fx, 1.72, 0);
      cam.lookAt(_targetVec);
    } else if (sceneData.camera === 'zoom_in') {
      cam.position.set(fx, 2.05, baseDist - p * 2.1);
      _targetVec.set(fx, fy, fz);
      cam.lookAt(_targetVec);
    } else if (sceneData.camera === 'zoom_out') {
      cam.position.set(fx, 2.1 + p * 0.4, baseDist - 2.2 + p * 2.6);
      _targetVec.set(fx, fy, fz);
      cam.lookAt(_targetVec);
    } else if (sceneData.camera === 'pan_left') {
      cam.position.set(fx + (0.5 - p) * 3.8, 2.1, baseDist * 0.92);
      _targetVec.set(fx + (0.5 - p) * 1.4, fy, fz);
      cam.lookAt(_targetVec);
    } else if (sceneData.camera === 'pan_right') {
      cam.position.set(fx + (p - 0.5) * 3.8, 2.1, baseDist * 0.92);
      _targetVec.set(fx + (p - 0.5) * 1.4, fy, fz);
      cam.lookAt(_targetVec);
    } else if (sceneData.camera === 'shake') {
      const decay = Math.max(0.22, 1 - p * 0.65);
      const sx = Math.sin(elapsed * 42) * 0.24 * decay;
      const sy = Math.cos(elapsed * 35) * 0.16 * decay;
      cam.position.set(fx + sx, 1.85 + sy, baseDist * 0.85 - p * 0.8);
      _targetVec.set(fx, fy, fz);
      cam.lookAt(_targetVec);
    } else {
      // wide_street or static
      cam.position.set(fx + Math.sin(elapsed * 0.35) * 0.22, 2.15, baseDist);
      _targetVec.set(fx, fy, fz);
      cam.lookAt(_targetVec);
    }
  }

  private drawCaptionsOverlay(
    ctx: CanvasRenderingContext2D,
    sceneData: StoryScene,
    progress: number,
    w: number,
    h: number,
    styleId: CaptionStyle
  ) {
    const words = sceneData.narration.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    const isVertical = h > w;
    const style = CAPTION_STYLES.find((s) => s.id === styleId) || CAPTION_STYLES[0];
    const activeIdx = Math.min(words.length - 1, Math.floor(progress * words.length));

    ctx.save();
    if (styleId === 'single_yellow') {
      // Crisp, tight lower-center single-word golden yellow caption matching GreenBroRants!
      const raw = words[activeIdx].replace(/[.,!?;:"']+$/g, '').toLowerCase();
      const wordProgress = progress * words.length - activeIdx;
      const pop = wordProgress < 0.14 ? 1 + (1 - wordProgress / 0.14) * 0.14 : 1.0;

      const fontSize = Math.round(isVertical ? w * 0.088 : h * 0.084);
      ctx.font = `800 ${fontSize}px "Bricolage Grotesque", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.translate(w / 2, isVertical ? h * 0.72 : h * 0.8);
      ctx.scale(pop, pop);

      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = Math.max(6, fontSize * 0.16);
      ctx.shadowOffsetY = Math.max(2, fontSize * 0.06);

      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(8, fontSize * 0.22);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.96)';
      ctx.strokeText(raw, 0, 0);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#FFD82B';
      ctx.fillText(raw, 0, 0);
    } else {
      // Energetic 3-5 word phrase captions
      const chunkSize = isVertical ? 3 : 5;
      const chunkIdx = Math.floor(activeIdx / chunkSize);
      const start = chunkIdx * chunkSize;
      const chunk = words.slice(start, start + chunkSize);
      const highlightLower = (sceneData.captionHighlight || '').toLowerCase();

      const fontSize = Math.round(isVertical ? w * 0.072 : h * 0.074);
      ctx.font = `800 ${fontSize}px "Bricolage Grotesque", sans-serif`;
      ctx.textBaseline = 'middle';
      const gap = fontSize * 0.28;
      const widths = chunk.map((word) => ctx.measureText(word.toUpperCase()).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + gap * (chunk.length - 1);
      const scaleDown = totalW > w * 0.86 ? (w * 0.86) / totalW : 1;

      ctx.translate(w / 2, isVertical ? h * 0.8 : h * 0.85);
      ctx.scale(scaleDown, scaleDown);
      let cursorX = -totalW / 2;

      chunk.forEach((rawWord, idx) => {
        const wordIdx = start + idx;
        const upper = rawWord.toUpperCase();
        const isActive = wordIdx === activeIdx;
        const clean = rawWord.toLowerCase().replace(/[^a-z0-9$]/g, '');
        const isKey = highlightLower.length > 0 && clean.length > 2 && highlightLower.includes(clean);
        const ww = widths[idx];

        ctx.save();
        ctx.translate(cursorX + ww / 2, 0);
        if (isActive) ctx.scale(1.12, 1.12);
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(8, fontSize * 0.2);
        ctx.strokeStyle = 'rgba(0,0,0,0.92)';
        ctx.strokeText(upper, 0, 0);
        ctx.fillStyle = isActive || isKey ? style.highlightHex : style.baseHex;
        ctx.fillText(upper, 0, 0);
        ctx.restore();

        cursorX += ww + gap;
      });
    }
    ctx.restore();
  }

  renderToCanvas(
    targetCanvas: HTMLCanvasElement,
    episode: Episode,
    sceneData: StoryScene,
    elapsed: number,
    duration: number
  ) {
    const w = targetCanvas.width;
    const h = targetCanvas.height;
    if (
      this.renderer.domElement.width !== w ||
      this.renderer.domElement.height !== h
    ) {
      this.resize(w, h);
    }

    this.ensureScene(episode, sceneData);

    // Animate 3D characters
    const charMap = new Map(episode.characters.map((c) => [c.id, c]));
    this.rigs.forEach(({ rig, memberIndex, charId }) => {
      const member = sceneData.cast[memberIndex];
      const char = charMap.get(charId) || episode.characters[0];
      if (!member || !char) return;
      animateRobloxCharacter(rig, char, member.pose, member.expression, elapsed, memberIndex + 1);
    });

    // Animate weather / floating music notes / lanterns
    if (this.env) {
      this.env.animatedProps.forEach((p) => {
        p.mesh.position.y = p.baseY + Math.sin(elapsed * p.speed + p.phase) * 0.22;
        if (p.spin) p.mesh.rotation.y = elapsed * p.spin + p.phase;
      });

      if (sceneData.weather === 'rain') {
        this.env.weatherGroup.children.forEach((child, i) => {
          child.position.y = ((9.5 - (elapsed * 14 + i * 0.7)) % 9.5 + 9.5) % 9.5;
        });
      } else if (sceneData.weather === 'snow') {
        this.env.weatherGroup.children.forEach((child, i) => {
          child.position.y = ((8.5 - (elapsed * 1.4 + i * 0.6)) % 8.5 + 8.5) % 8.5;
          child.position.x += Math.sin(elapsed * 1.5 + i) * 0.002;
        });
      } else if (sceneData.weather === 'confetti') {
        this.env.weatherGroup.children.forEach((child, i) => {
          child.position.y = ((8 - (elapsed * 2.2 + i * 0.5)) % 8 + 8) % 8;
          child.rotation.x = elapsed * 2.5 + i;
          child.rotation.y = elapsed * 2 + i;
        });
      }

      if (this.env.waterMesh && this.env.waterTexture) {
        this.env.waterTexture.offset.x = (elapsed * 0.08) % 1;
        this.env.waterTexture.offset.y = Math.sin(elapsed * 0.7) * 0.04;
        this.env.waterMesh.position.y = 1.66 + Math.sin(elapsed * 2.1) * 0.06;
      }
    }

    this.applyCamera(sceneData, elapsed, duration, h > w);
    this.renderer.render(this.scene, this.camera);

    // Composite WebGL 3D frame + sharp captions onto the display/recording canvas
    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(this.renderer.domElement, 0, 0, w, h);

    // Subtle bottom readability gradient (very light so the cobblestone square stays crisp)
    const scrim = ctx.createLinearGradient(0, h * 0.7, 0, h);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, 'rgba(10,14,22,0.34)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, h * 0.7, w, h * 0.3);

    const progress = Math.max(0, Math.min(1, elapsed / Math.max(0.5, duration)));
    this.drawCaptionsOverlay(ctx, sceneData, progress, w, h, episode.captionStyle);

    // Optional bold top-of-frame meme label (e.g. "DAD", "BOSS", "PANIC" — Odd Blox style!)
    if (sceneData.titleTag && sceneData.titleTag.trim().length > 0) {
      const label = sceneData.titleTag.trim().toUpperCase().slice(0, 14);
      const isVertical = h > w;
      const fontSize = Math.round(isVertical ? w * 0.125 : h * 0.115);
      ctx.save();
      ctx.font = `900 ${fontSize}px "Bricolage Grotesque", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(10, fontSize * 0.22);
      ctx.strokeStyle = '#000000';
      const y = isVertical ? h * 0.11 : h * 0.13;
      ctx.strokeText(label, w / 2, y, w * 0.9);
      ctx.fillStyle = label === 'BOSS' ? '#FFFFFF' : '#FFE026';
      ctx.fillText(label, w / 2, y, w * 0.9);
      ctx.restore();
    }

    // Snappy fade-in cut
    if (elapsed < 0.14) {
      ctx.fillStyle = `rgba(6,8,14,${1 - elapsed / 0.14})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  renderThumbnail(targetCanvas: HTMLCanvasElement, episode: Episode) {
    const heroScene =
      episode.scenes.find((s) => s.camera === 'low_angle') ||
      episode.scenes[Math.min(2, episode.scenes.length - 1)] ||
      episode.scenes[0];
    if (!heroScene) return;

    const thumbScene: StoryScene = {
      ...heroScene,
      backdrop: episode.youtubeKit.thumbnailBackdrop || heroScene.backdrop,
      camera: 'wide_street',
    };
    this.renderToCanvas(targetCanvas, { ...episode, captionStyle: 'single_yellow' }, thumbScene, 0.85, 5);

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;
    const w = targetCanvas.width;
    const h = targetCanvas.height;

    // Clear lower caption by redrawing raw WebGL frame + bold YouTube thumbnail text
    ctx.drawImage(this.renderer.domElement, 0, 0, w, h);

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(6,10,20,0.42)');
    grad.addColorStop(0.5, 'rgba(6,10,20,0.08)');
    grad.addColorStop(1, 'rgba(6,10,20,0.68)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const sub = (episode.youtubeKit.thumbnailSubtext || 'IN THIS TOWN...').toUpperCase();
    ctx.save();
    ctx.font = `800 ${Math.round(h * 0.068)}px "Bricolage Grotesque", sans-serif`;
    const sw = ctx.measureText(sub).width + 44;
    const sh = h * 0.11;
    ctx.fillStyle = '#FF5A1F';
    ctx.beginPath();
    ctx.roundRect(w / 2 - sw / 2, h * 0.09, sw, sh, 14);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sub, w / 2, h * 0.09 + sh / 2 + 2);
    ctx.restore();

    const title = (episode.youtubeKit.thumbnailText || episode.title).toUpperCase();
    ctx.save();
    const titleSize = Math.round(h * 0.16);
    ctx.font = `800 ${titleSize}px "Bricolage Grotesque", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.round(titleSize * 0.19);
    ctx.strokeStyle = 'rgba(0,0,0,0.95)';
    ctx.strokeText(title, w / 2, h * 0.31, w * 0.88);
    ctx.fillStyle = '#FFD93B';
    ctx.fillText(title, w / 2, h * 0.31, w * 0.88);
    ctx.restore();
  }

  dispose() {
    this.clearActiveScene();
    this.envTex.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
