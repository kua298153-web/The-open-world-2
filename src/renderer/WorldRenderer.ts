import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HYDRO_CELL_SIZE, HYDRO_HALF_EXTENT, HYDRO_RES } from '../engine/hydrology';
import { AnimalAgent, CarcassStage, HumanAgent, WorldState } from '../engine/types';
import { sampleGroundHeight, WATER_LEVEL_Y, WORLD_RADIUS } from '../engine/world';
import {
  AnimalRig,
  buildAnimalRig,
  buildBoulderMesh,
  buildCarcassMesh,
  buildCaveOutcrop,
  buildFireRig,
  buildFloraRig,
  buildHumanRig,
  buildItemMesh,
  buildStructureMesh,
  createSharedMaterials,
  FireRig,
  FloraRig,
  HumanRig,
  SharedMaterials,
} from './models';
import { createProceduralTextures, ProceduralTextures } from './textures';

export type CameraPreset = 'overview' | 'clearing' | 'river' | 'ridge';
export type QualityPreset = 'low' | 'medium' | 'high';

export interface QualityConfig {
  preset: QualityPreset;
  drawDistance: number;
  showCarcasses: boolean;
}

export interface SelectionTarget {
  type: 'human' | 'animal';
  id: string;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _skyDay = new THREE.Color(0x88bfe8);
const _skyDusk = new THREE.Color(0xd99666);
const _skyNight = new THREE.Color(0x0d1526);
const _skyRain = new THREE.Color(0x526173);
const _fogColor = new THREE.Color();

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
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

export class WorldRenderer {
  public readonly isSoftwareGl: boolean;
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private textures: ProceduralTextures;
  private mats: SharedMaterials;
  private terrainMesh: THREE.Mesh | null = null;
  private terrainMat: THREE.MeshStandardMaterial | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private waterMat: THREE.MeshPhysicalMaterial | null = null;
  private caveGroup: THREE.Group | null = null;
  private boulderGroup: THREE.Group | null = null;
  private ridgeGroup: THREE.Group | null = null;
  private waterBumpTex: THREE.Texture | null = null;
  private puddlePool: THREE.Mesh[] = [];
  private rainPoints: THREE.Points | null = null;

  private floraRigs = new Map<string, FloraRig>();
  private humanRigs = new Map<string, HumanRig>();
  private animalRigs = new Map<string, AnimalRig>();
  private itemMeshes = new Map<string, { kind: string; mesh: THREE.Group }>();
  private carcassMeshes = new Map<string, { stage: CarcassStage; mesh: THREE.Group }>();
  private fireRigs = new Map<string, FireRig>();
  private structureMeshes = new Map<string, THREE.Group>();
  private sunDisc: THREE.Mesh | null = null;
  private moonDisc: THREE.Mesh | null = null;
  private starPoints: THREE.Points | null = null;
  private cloudGroup: THREE.Group | null = null;

  private quality: QualityConfig = {
    preset: 'medium',
    drawDistance: 95,
    showCarcasses: true,
  };

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private cameraPresetTarget: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private followTarget: SelectionTarget | null = null;
  private selectedTarget: SelectionTarget | null = null;
  private onSelectCallback: (sel: SelectionTarget | null) => void;
  private currentSeed = -1;

  private resizeObserver: ResizeObserver;
  private disposed = false;

  constructor(container: HTMLElement, onSelect: (sel: SelectionTarget | null) => void) {
    this.container = container;
    this.onSelectCallback = onSelect;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9dc7e8);
    this.scene.fog = new THREE.FogExp2(0x9dc7e8, 0.0085);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.3, 280);
    // Initial spawn vista framing the forest clearing, river bend, and northern cave outcrop landmark
    this.camera.position.set(24, 15, 28);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.465;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 95;
    this.controls.target.set(0, 1.4, -2);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      // Cancel scripted preset glide immediately when user interacts
      this.cameraPresetTarget = null;
    });

    // Studio environment IBL for PBR water, wet stone, and flint glint
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm sun key + cool hemisphere fill
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.position.set(35, 48, 22);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xa5d8ff, 0x3b442b, 0.78);
    this.scene.add(this.hemiLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.mats = createSharedMaterials(this.textures);

    this.raycaster.layers.set(1);

    this.buildRainSystem();
    this.buildPuddlePool();
    this.buildCelestialAndClouds();
    this.bindPointerEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public setQuality(next: QualityConfig): void {
    this.quality = { ...next };
    if (this.disposed) return;
    if (!this.isSoftwareGl) {
      const ratio =
        next.preset === 'low' ? 1 : next.preset === 'medium' ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 2);
      this.renderer.setPixelRatio(ratio);
      this.renderer.shadowMap.enabled = next.preset !== 'low';
      this.sunLight.castShadow = next.preset !== 'low';
    }
    this.camera.far = Math.max(150, next.drawDistance + 120);
    this.camera.updateProjectionMatrix();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.terrainMesh) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private bindPointerEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moveDist > 6) return; // Ignore orbit drags

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const proxies: THREE.Object3D[] = [];
    for (const r of this.humanRigs.values()) proxies.push(r.hitProxy);
    for (const r of this.animalRigs.values()) proxies.push(r.hitProxy);

    const hits = this.raycaster.intersectObjects(proxies, false);
    if (hits.length > 0) {
      const ud = hits[0].object.userData;
      if (ud && ud.entityId) {
        const sel: SelectionTarget = { type: ud.entityType, id: ud.entityId };
        this.setSelected(sel);
        this.onSelectCallback(sel);
        return;
      }
    }
  };

  private buildTerrainAndWater(state: WorldState): void {
    const seed = state.env.seed;
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
    }
    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
    }
    if (this.caveGroup) {
      this.scene.remove(this.caveGroup);
    }
    if (this.boulderGroup) {
      this.scene.remove(this.boulderGroup);
    }
    if (this.ridgeGroup) {
      this.scene.remove(this.ridgeGroup);
    }

    const size = WORLD_RADIUS * 3.1;
    const segs = 168;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);

    const cBed = new THREE.Color(0x6e6a56);
    const cSand = new THREE.Color(0xc5b384);
    const cBank = new THREE.Color(0x7c8652);
    const cLush = new THREE.Color(0x3a6a30);
    const cGrass = new THREE.Color(0x527839);
    const cDry = new THREE.Color(0x7a7f49);
    const cRock = new THREE.Color(0x726e67);
    const cTmp = new THREE.Color();

    const smooth = (a: number, b: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = sampleGroundHeight(x, z, seed);
      posAttr.setY(i, y);

      const n = (Math.sin(x * 0.17 + z * 0.13) * 0.5 + Math.cos(x * 0.08 - z * 0.21) * 0.5) * 0.5 + 0.5;
      if (y < WATER_LEVEL_Y - 0.15) {
        cTmp.copy(cBed).lerp(cSand, smooth(WATER_LEVEL_Y - 0.85, WATER_LEVEL_Y - 0.15, y));
      } else if (y < WATER_LEVEL_Y + 0.52) {
        const s1 = smooth(WATER_LEVEL_Y + 0.04, WATER_LEVEL_Y + 0.34, y);
        const s2 = smooth(WATER_LEVEL_Y + 0.26, WATER_LEVEL_Y + 0.52, y);
        cTmp.copy(cSand).lerp(cBank, s1).lerp(cLush, s2);
      } else if (y < 2.6) {
        const t = smooth(WATER_LEVEL_Y + 0.5, 2.6, y);
        cTmp.copy(cLush).lerp(cGrass, t).lerp(cDry, n * 0.32 * t);
      } else if (y < 5.2) {
        const t = smooth(2.6, 5.2, y);
        cTmp.copy(cGrass).lerp(cDry, 0.28).lerp(cRock, t * 0.88);
      } else {
        cTmp.copy(cRock).offsetHSL(0, 0, (n - 0.5) * 0.06);
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      bumpMap: this.textures.terrainBump,
      bumpScale: 0.12,
    });
    this.terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    // Translucent river/pond water surface with gentle animated ripple bump
    const waterGeo = new THREE.PlaneGeometry(size, size, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    if (!this.waterBumpTex) {
      this.waterBumpTex = this.textures.terrainBump.clone();
      this.waterBumpTex.wrapS = THREE.RepeatWrapping;
      this.waterBumpTex.wrapT = THREE.RepeatWrapping;
      this.waterBumpTex.repeat.set(18, 18);
      this.waterBumpTex.needsUpdate = true;
    }
    this.waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e6b82,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.82,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      bumpMap: this.waterBumpTex,
      bumpScale: 0.035,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = state.env.waterLevelY;
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    // Distant horizon mountain ridges framing Primordial Valley
    this.ridgeGroup = new THREE.Group();
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0x6b747d,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
    });
    const peakMat = new THREE.MeshStandardMaterial({
      color: 0x8e959c,
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
    });
    const ridgeCount = 24;
    for (let i = 0; i < ridgeCount; i++) {
      const ang = (i / ridgeCount) * Math.PI * 2;
      const dist = 74 + ((i * 19) % 24);
      const h = 14 + ((i * 13) % 18);
      const r = 16 + ((i * 7) % 10);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), i % 3 === 0 ? peakMat : ridgeMat);
      cone.position.set(Math.cos(ang) * dist, h * 0.34 - 1.5, Math.sin(ang) * dist);
      cone.rotation.y = ang * 1.7;
      cone.scale.set(1.35, 1, 0.85);
      this.ridgeGroup.add(cone);
    }
    this.scene.add(this.ridgeGroup);

    // Northern rocky cave landmark at (-18, -32)
    this.caveGroup = buildCaveOutcrop(this.mats);
    const cy = sampleGroundHeight(-18, -32, seed);
    this.caveGroup.position.set(-18, cy - 0.6, -32);
    this.caveGroup.rotation.y = 0.45;
    this.scene.add(this.caveGroup);

    // Static rock boulders matching authoritative obstacles 1:1
    this.boulderGroup = new THREE.Group();
    for (const obs of state.obstacles) {
      if (obs.kind !== 'rock_boulder') continue;
      const b = buildBoulderMesh(obs.radius, obs.height, this.mats);
      b.position.x = obs.position.x;
      b.position.z = obs.position.z;
      b.position.y = obs.position.y + obs.radius * 0.4;
      this.boulderGroup.add(b);
    }
    this.scene.add(this.boulderGroup);
  }

  private buildPuddlePool(): void {
    const geo = new THREE.CircleGeometry(1.45, 12);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3b6e7d,
      roughness: 0.08,
      metalness: 0.18,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.puddlePool.push(m);
    }
  }

  private buildRainSystem(): void {
    const count = 650;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 85;
      positions[i * 3 + 1] = Math.random() * 26;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 85;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.rainDrop,
      color: 0xdbeafe,
      size: 0.65,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  }

  private buildCelestialAndClouds(): void {
    // Sun disc
    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffefc2 }),
    );
    this.scene.add(this.sunDisc);

    // Moon disc
    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(2.3, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xd9e4f5 }),
    );
    this.scene.add(this.moonDisc);

    // Night starfield
    const starCount = 240;
    const sp = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = (i * 2.39996) % (Math.PI * 2);
      const ph = Math.acos(0.18 + ((i * 0.618033) % 0.8));
      const rad = 148;
      sp[i * 3] = rad * Math.sin(ph) * Math.cos(th);
      sp[i * 3 + 1] = rad * Math.cos(ph);
      sp[i * 3 + 2] = rad * Math.sin(ph) * Math.sin(th);
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const sMat = new THREE.PointsMaterial({ color: 0xe8f0ff, size: 1.0, transparent: true, opacity: 0 });
    this.starPoints = new THREE.Points(sGeo, sMat);
    this.scene.add(this.starPoints);

    // Layered drifting low-poly clouds
    this.cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf4f6f8,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.78,
    });
    for (let i = 0; i < 11; i++) {
      const puff = new THREE.Group();
      const ang = (i / 11) * Math.PI * 2;
      const rad = 32 + (i % 3) * 18;
      puff.position.set(Math.cos(ang) * rad, 28 + (i % 4) * 3.8, Math.sin(ang) * rad);
      for (let p = 0; p < 3; p++) {
        const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2 + (p === 1 ? 1.4 : 0), 1), cloudMat);
        lobe.position.set((p - 1) * 3.2, p === 1 ? 0.8 : 0, (p % 2) * 1.1);
        lobe.scale.set(1.4, 0.52, 0.95);
        puff.add(lobe);
      }
      this.cloudGroup.add(puff);
    }
    this.scene.add(this.cloudGroup);
  }

  public setSelected(sel: SelectionTarget | null): void {
    this.selectedTarget = sel;
    for (const [id, rig] of this.humanRigs) {
      rig.selectionRing.visible = sel?.type === 'human' && sel.id === id;
    }
    for (const [id, rig] of this.animalRigs) {
      rig.selectionRing.visible = sel?.type === 'animal' && sel.id === id;
    }
  }

  public setFollow(sel: SelectionTarget | null): void {
    this.followTarget = sel;
    if (sel) {
      this.cameraPresetTarget = null;
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.followTarget = null;
    if (preset === 'overview') {
      this.cameraPresetTarget = { pos: new THREE.Vector3(26, 17, 30), look: new THREE.Vector3(0, 1.4, -2) };
    } else if (preset === 'clearing') {
      this.cameraPresetTarget = { pos: new THREE.Vector3(-12, 8.5, 16), look: new THREE.Vector3(0, 1.2, 0) };
    } else if (preset === 'river') {
      this.cameraPresetTarget = { pos: new THREE.Vector3(28, 7.5, 22), look: new THREE.Vector3(14, 0, 12) };
    } else {
      this.cameraPresetTarget = { pos: new THREE.Vector3(-8, 12, -14), look: new THREE.Vector3(-18, 4.5, -31) };
    }
  }

  private clearDynamicMeshes(): void {
    for (const r of this.floraRigs.values()) this.scene.remove(r.root);
    this.floraRigs.clear();
    for (const r of this.humanRigs.values()) this.scene.remove(r.root);
    this.humanRigs.clear();
    for (const r of this.animalRigs.values()) this.scene.remove(r.root);
    this.animalRigs.clear();
    for (const r of this.itemMeshes.values()) this.scene.remove(r.mesh);
    this.itemMeshes.clear();
    for (const r of this.carcassMeshes.values()) this.scene.remove(r.mesh);
    this.carcassMeshes.clear();
    for (const r of this.fireRigs.values()) this.scene.remove(r.root);
    this.fireRigs.clear();
    for (const m of this.structureMeshes.values()) this.scene.remove(m);
    this.structureMeshes.clear();
  }

  public syncAndRender(state: WorldState, frameDt: number): void {
    if (this.disposed) return;

    // Rebuild static terrain, boulders & flora if seed changed
    if (this.currentSeed !== state.env.seed) {
      this.currentSeed = state.env.seed;
      this.clearDynamicMeshes();
      this.buildTerrainAndWater(state);
      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }
    }

    // 1. Update Sky, Sun, Fog, River Level & Rain Wetness from EnvironmentState
    const { env, hydrology } = state;
    const sunAngle = (env.timeOfDay - 0.25) * Math.PI * 2;
    this.sunLight.position.set(Math.cos(sunAngle) * 52, Math.max(8, Math.sin(sunAngle) * 56), 24);
    if (this.sunDisc) {
      this.sunDisc.position.set(Math.cos(sunAngle) * 125, Math.sin(sunAngle) * 110, 32);
      this.sunDisc.visible = Math.sin(sunAngle) > -0.1;
    }
    if (this.moonDisc) {
      this.moonDisc.position.set(-Math.cos(sunAngle) * 125, -Math.sin(sunAngle) * 105, -24);
      this.moonDisc.visible = Math.sin(sunAngle) < 0.15;
    }
    if (this.starPoints) {
      const mat = this.starPoints.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, Math.min(0.92, (0.28 - env.solarIntensity) * 3.5)) * (1 - env.rainIntensity * 0.8);
      this.starPoints.visible = mat.opacity > 0.03;
    }
    if (this.cloudGroup) {
      this.cloudGroup.rotation.y += frameDt * 0.004 * (0.6 + env.windSpeedMs * 0.25);
    }
    const sunStrength = Math.max(0.18, env.solarIntensity * (1 - env.rainIntensity * 0.55));
    this.sunLight.intensity = sunStrength * 2.4;
    this.hemiLight.intensity = 0.28 + env.solarIntensity * 0.65;

    if (env.solarIntensity < 0.06) {
      _fogColor.copy(_skyNight);
    } else if (env.solarIntensity < 0.24) {
      _fogColor.copy(_skyNight).lerp(_skyDusk, (env.solarIntensity - 0.06) / 0.18);
    } else {
      _fogColor.copy(_skyDusk).lerp(_skyDay, Math.min(1, (env.solarIntensity - 0.24) / 0.36));
    }
    if (env.rainIntensity > 0.1) {
      _fogColor.lerp(_skyRain, env.rainIntensity * 0.65);
    }
    (this.scene.background as THREE.Color).copy(_fogColor);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_fogColor);
      this.scene.fog.density = 0.0068 + env.rainIntensity * 0.0085;
    }

    if (this.terrainMat) {
      this.terrainMat.roughness = 0.9 - env.rainIntensity * 0.34;
    }
    if (this.waterMesh && this.waterMat) {
      this.waterMesh.position.y = env.waterLevelY;
      if (this.waterBumpTex && !env.waterFrozen) {
        this.waterBumpTex.offset.x = (env.simSeconds * 0.035) % 1;
        this.waterBumpTex.offset.y = (env.simSeconds * 0.018) % 1;
      }
      if (env.waterFrozen) {
        this.waterMat.color.setHex(0xa8d5e5);
        this.waterMat.roughness = 0.48;
        this.waterMat.opacity = 0.9;
      } else {
        this.waterMat.color.setHex(0x1e6b82);
        this.waterMat.roughness = 0.14;
        this.waterMat.opacity = 0.82;
      }
    }

    // Transient rain puddles synced to hydrology.surfaceWater grid
    let puddleIdx = 0;
    for (let i = 0; i < hydrology.surfaceWater.length && puddleIdx < this.puddlePool.length; i += 2) {
      const mm = hydrology.surfaceWater[i];
      if (mm < 1.2 || hydrology.groundHeights[i] <= env.waterLevelY + 0.18) continue;
      const iz = Math.floor(i / HYDRO_RES);
      const ix = i % HYDRO_RES;
      const px = -HYDRO_HALF_EXTENT + (ix + 0.5) * HYDRO_CELL_SIZE;
      const pz = -HYDRO_HALF_EXTENT + (iz + 0.5) * HYDRO_CELL_SIZE;
      const pMesh = this.puddlePool[puddleIdx++];
      pMesh.position.set(px, hydrology.groundHeights[i] + 0.03, pz);
      const radScale = Math.min(1.8, 0.5 + mm * 0.15);
      pMesh.scale.setScalar(radScale);
      pMesh.visible = true;
    }
    for (let k = puddleIdx; k < this.puddlePool.length; k++) {
      this.puddlePool[k].visible = false;
    }

    // Rain particle update
    if (this.rainPoints) {
      this.rainPoints.visible = env.rainIntensity > 0.15;
      if (this.rainPoints.visible) {
        const activeDrops = this.quality.preset === 'low' ? 240 : this.quality.preset === 'medium' ? 450 : 650;
        this.rainPoints.geometry.setDrawRange(0, activeDrops);
        const pos = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < activeDrops; i++) {
          let y = pos.getY(i) - frameDt * (16 + env.rainIntensity * 12);
          if (y < 0) y = 24;
          pos.setY(i, y);
        }
        pos.needsUpdate = true;
      }
    }

    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    const drawDist2 = this.quality.drawDistance * this.quality.drawDistance;

    // 2. Sync Flora (distance culling + dead tree removal)
    const activeFloraIds = new Set<string>();
    for (const f of state.flora) {
      if (f.dead) continue;
      activeFloraIds.add(f.id);
      let rig = this.floraRigs.get(f.id);
      if (!rig) {
        rig = buildFloraRig(f.kind, f.scale, this.mats);
        rig.root.position.set(f.position.x, f.position.y, f.position.z);
        this.scene.add(rig.root);
        this.floraRigs.set(f.id, rig);
      }
      const d2 = (f.position.x - camX) ** 2 + (f.position.z - camZ) ** 2;
      rig.root.visible = d2 <= drawDist2;
      if (rig.root.visible) {
        const s = f.scale * (0.65 + f.biomass * 0.35);
        rig.root.scale.setScalar(s);
        for (let i = 0; i < rig.fruitMeshes.length; i++) {
          rig.fruitMeshes[i].visible = i < f.fruitCount;
        }
      }
    }
    for (const [id, rig] of this.floraRigs) {
      if (!activeFloraIds.has(id)) {
        this.scene.remove(rig.root);
        this.floraRigs.delete(id);
      }
    }

    // 3. Sync Items (with draw-distance culling)
    const activeItemIds = new Set<string>();
    for (const it of state.items) {
      if (it.carriedById) continue;
      activeItemIds.add(it.id);
      let entry = this.itemMeshes.get(it.id);
      if (!entry || entry.kind !== it.kind) {
        if (entry) this.scene.remove(entry.mesh);
        const mesh = buildItemMesh(it.kind, this.mats);
        this.scene.add(mesh);
        entry = { kind: it.kind, mesh };
        this.itemMeshes.set(it.id, entry);
      }
      const d2 = (it.position.x - camX) ** 2 + (it.position.z - camZ) ** 2;
      entry.mesh.visible = d2 <= drawDist2 * 0.72;
      entry.mesh.position.set(it.position.x, it.position.y, it.position.z);
    }
    for (const [id, entry] of this.itemMeshes) {
      if (!activeItemIds.has(id)) {
        this.scene.remove(entry.mesh);
        this.itemMeshes.delete(id);
      }
    }

    // 3b. Sync Carcasses (configurable visibility & non-graphic stage forms)
    const activeCarcassIds = new Set<string>();
    if (this.quality.showCarcasses) {
      for (const c of state.carcasses) {
        activeCarcassIds.add(c.id);
        let entry = this.carcassMeshes.get(c.id);
        if (!entry || entry.stage !== c.stage) {
          if (entry) this.scene.remove(entry.mesh);
          const mesh = buildCarcassMesh(c.species, c.stage, this.mats);
          this.scene.add(mesh);
          entry = { stage: c.stage, mesh };
          this.carcassMeshes.set(c.id, entry);
        }
        entry.mesh.position.set(c.position.x, c.position.y, c.position.z);
      }
    }
    for (const [id, entry] of this.carcassMeshes) {
      if (!activeCarcassIds.has(id)) {
        this.scene.remove(entry.mesh);
        this.carcassMeshes.delete(id);
      }
    }

    // 4. Sync Hearth Fires
    const activeFireIds = new Set<string>();
    for (const fire of state.fires) {
      activeFireIds.add(fire.id);
      let rig = this.fireRigs.get(fire.id);
      if (!rig) {
        rig = buildFireRig(this.mats, !this.isSoftwareGl && this.fireRigs.size < 3);
        this.scene.add(rig.root);
        this.fireRigs.set(fire.id, rig);
      }
      rig.root.position.set(fire.position.x, fire.position.y, fire.position.z);
      const flicker = 0.85 + Math.sin(env.simSeconds * 14 + fire.position.x) * 0.18;
      const scale = (0.45 + fire.intensity * 0.85) * flicker;
      rig.flame1.scale.set(scale, scale * 1.15, scale);
      rig.flame2.scale.set(scale * 0.9, scale * 1.25, scale * 0.9);
      if (rig.light) {
        rig.light.intensity = 2.6 * fire.intensity * flicker;
      }
    }
    for (const [id, rig] of this.fireRigs) {
      if (!activeFireIds.has(id)) {
        this.scene.remove(rig.root);
        this.fireRigs.delete(id);
      }
    }

    // 4b. Sync Civilization Settlement Structures (materialized only when unlocked!)
    const activeStructIds = new Set<string>();
    const structs = state.civilization?.structures ?? [];
    for (const st of structs) {
      activeStructIds.add(st.id);
      let mesh = this.structureMeshes.get(st.id);
      if (!mesh) {
        mesh = buildStructureMesh(st.kind, this.mats);
        mesh.position.set(st.position.x, st.position.y, st.position.z);
        mesh.rotation.y = st.rotationY;
        this.scene.add(mesh);
        this.structureMeshes.set(st.id, mesh);
      }
      if (st.kind === 'waterwheel' && !env.waterFrozen) {
        const wheel = mesh.getObjectByName('spin_wheel');
        if (wheel) wheel.rotation.x += frameDt * (0.8 + env.riverFlowMs * 1.4);
      }
    }
    for (const [id, mesh] of this.structureMeshes) {
      if (!activeStructIds.has(id)) {
        this.scene.remove(mesh);
        this.structureMeshes.delete(id);
      }
    }

    // 5. Sync Humans (scaled dynamically by life stage bodyScale!)
    const activeHumanIds = new Set<string>();
    for (const h of state.humans) {
      if (!h.alive) continue;
      activeHumanIds.add(h.id);
      let rig = this.humanRigs.get(h.id);
      if (!rig) {
        rig = buildHumanRig(h.id, h.skinTone, h.hairTone, this.mats, Boolean(h.isVisitor), h.sex);
        rig.selectionRing.visible = this.selectedTarget?.type === 'human' && this.selectedTarget.id === h.id;
        this.scene.add(rig.root);
        this.humanRigs.set(h.id, rig);
      }
      this.animateHumanRig(rig, h, state);
    }
    for (const [id, rig] of this.humanRigs) {
      if (!activeHumanIds.has(id)) {
        this.scene.remove(rig.root);
        this.humanRigs.delete(id);
      }
    }

    // 6. Sync Animals (scaled dynamically by juvenile/adult bodyScale!)
    const activeAnimalIds = new Set<string>();
    for (const a of state.animals) {
      if (!a.alive) continue;
      activeAnimalIds.add(a.id);
      let rig = this.animalRigs.get(a.id);
      if (!rig) {
        rig = buildAnimalRig(a.id, a.species, this.mats);
        rig.selectionRing.visible = this.selectedTarget?.type === 'animal' && this.selectedTarget.id === a.id;
        this.scene.add(rig.root);
        this.animalRigs.set(a.id, rig);
      }
      this.animateAnimalRig(rig, a, env.simSeconds);
    }
    for (const [id, rig] of this.animalRigs) {
      if (!activeAnimalIds.has(id)) {
        this.scene.remove(rig.root);
        this.animalRigs.delete(id);
      }
    }

    // 7. Smooth camera preset or follow tracking
    const dampAlpha = 1 - Math.exp(-5.5 * Math.min(0.1, frameDt));
    if (this.followTarget) {
      const targetEntity =
        this.followTarget.type === 'human'
          ? state.humans.find((h) => h.id === this.followTarget?.id && h.alive)
          : state.animals.find((a) => a.id === this.followTarget?.id && a.alive);
      if (targetEntity) {
        _vec3A.set(targetEntity.position.x, targetEntity.position.y + 1.1, targetEntity.position.z);
        _vec3B.subVectors(_vec3A, this.controls.target).multiplyScalar(dampAlpha);
        this.controls.target.add(_vec3B);
        this.camera.position.add(_vec3B);
      }
    } else if (this.cameraPresetTarget) {
      this.camera.position.lerp(this.cameraPresetTarget.pos, dampAlpha);
      this.controls.target.lerp(this.cameraPresetTarget.look, dampAlpha);
      if (this.camera.position.distanceTo(this.cameraPresetTarget.pos) < 0.15) {
        this.cameraPresetTarget = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private animateHumanRig(rig: HumanRig, h: HumanAgent, state: WorldState): void {
    rig.root.position.set(h.position.x, h.position.y, h.position.z);
    rig.root.scale.setScalar(h.bodyScale);
    rig.bodyPivot.rotation.y = h.heading;

    const speed = Math.hypot(h.velocity.x, h.velocity.z);
    const swing = speed > 0.1 ? Math.sin(h.gaitPhase) * 0.52 : 0;

    if (h.currentAction === 'sleeping') {
      rig.bodyPivot.position.y = -0.52;
      rig.bodyPivot.rotation.x = -0.45;
      rig.leftLeg.rotation.x = -0.5;
      rig.rightLeg.rotation.x = -0.5;
      rig.leftArm.rotation.x = -0.2;
      rig.rightArm.rotation.x = -0.2;
    } else if (h.currentAction === 'resting' || h.currentAction === 'hiding' || h.currentAction === 'freezing') {
      rig.bodyPivot.position.y = -0.35;
      rig.bodyPivot.rotation.x = 0.15;
      rig.leftLeg.rotation.x = -0.8;
      rig.rightLeg.rotation.x = -0.8;
      rig.leftArm.rotation.x = -0.4;
      rig.rightArm.rotation.x = -0.4;
    } else if (h.currentAction === 'striking_stones' || h.currentAction === 'rubbing_sticks' || h.currentAction === 'butchering') {
      rig.bodyPivot.position.y = -0.18;
      rig.bodyPivot.rotation.x = 0.2;
      const strikeOsc = Math.sin(state.env.simSeconds * 9) * 0.65;
      rig.rightArm.rotation.x = -1.05 + strikeOsc;
      rig.leftArm.rotation.x = -0.85;
      rig.leftLeg.rotation.x = 0.15;
      rig.rightLeg.rotation.x = -0.15;
    } else {
      rig.bodyPivot.position.y = 0;
      rig.bodyPivot.rotation.x = h.lifeStage === 'elderly' ? 0.16 : 0;
      rig.leftLeg.rotation.x = swing;
      rig.rightLeg.rotation.x = -swing;
      rig.leftArm.rotation.x = -swing * 0.75;
      rig.rightArm.rotation.x = h.carriedItemId ? -0.65 : swing * 0.75;
    }

    // Update carried visual item inside hand socket
    const carried = h.carriedItemId ? state.items.find((i) => i.id === h.carriedItemId) : null;
    if (!carried) {
      rig.carriedSocket.clear();
    } else if (rig.carriedSocket.userData.itemId !== carried.id || rig.carriedSocket.userData.kind !== carried.kind) {
      rig.carriedSocket.clear();
      rig.carriedSocket.add(buildItemMesh(carried.kind, this.mats));
      rig.carriedSocket.userData = { itemId: carried.id, kind: carried.kind };
    }
  }

  private animateAnimalRig(rig: AnimalRig, a: AnimalAgent, simSec: number): void {
    rig.root.position.set(a.position.x, a.position.y, a.position.z);
    rig.root.scale.setScalar(a.bodyScale);
    rig.bodyGroup.rotation.y = a.heading;
    const speed = Math.hypot(a.velocity.x, a.velocity.z);
    const phase = simSec * (4 + speed * 2.5);
    if (rig.legs.length === 4) {
      const amp = speed > 0.1 ? 0.45 : 0.04;
      rig.legs[0].rotation.x = Math.sin(phase) * amp;
      rig.legs[1].rotation.x = -Math.sin(phase) * amp;
      rig.legs[2].rotation.x = -Math.sin(phase) * amp;
      rig.legs[3].rotation.x = Math.sin(phase) * amp;
    }
    if (rig.wings && rig.wings.length === 2) {
      const flap = Math.sin(simSec * 16) * 0.55;
      rig.wings[0].rotation.z = flap;
      rig.wings[1].rotation.z = -flap;
    }
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    this.controls.dispose();
    this.clearDynamicMeshes();
    this.waterBumpTex?.dispose();
    this.waterBumpTex = null;
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
