import * as THREE from 'three';
import { SettlementStructureKind } from '../engine/techGraph';
import { AnimalSpecies, FloraKind, MaterialKind } from '../engine/types';
import { ProceduralTextures } from './textures';

export interface HumanRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  head: THREE.Mesh;
  carriedSocket: THREE.Group;
  selectionRing: THREE.Mesh;
  hitProxy: THREE.Mesh;
}

export interface AnimalRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  legs: THREE.Mesh[];
  wings?: THREE.Mesh[];
  selectionRing: THREE.Mesh;
  hitProxy: THREE.Mesh;
}

export interface FloraRig {
  root: THREE.Group;
  canopyGroup: THREE.Group;
  fruitMeshes: THREE.Mesh[];
}

export interface FireRig {
  root: THREE.Group;
  flame1: THREE.Mesh;
  flame2: THREE.Mesh;
  emberCore: THREE.Mesh;
  light: THREE.PointLight | null;
}

export function createSharedMaterials(tex: ProceduralTextures) {
  return {
    barkOak: new THREE.MeshStandardMaterial({
      color: 0x4b382a,
      roughness: 0.92,
      metalness: 0.0,
      bumpMap: tex.barkBump,
      bumpScale: 0.08,
    }),
    barkPine: new THREE.MeshStandardMaterial({
      color: 0x3b2c22,
      roughness: 0.94,
      metalness: 0.0,
      bumpMap: tex.barkBump,
      bumpScale: 0.09,
    }),
    leafOak: new THREE.MeshStandardMaterial({
      color: 0x3b6e35,
      roughness: 0.78,
      metalness: 0.0,
    }),
    leafPine: new THREE.MeshStandardMaterial({
      color: 0x234c33,
      roughness: 0.82,
      metalness: 0.0,
    }),
    bushLeaf: new THREE.MeshStandardMaterial({
      color: 0x457b3b,
      roughness: 0.8,
    }),
    berryFruit: new THREE.MeshStandardMaterial({
      color: 0xc82838,
      roughness: 0.35,
      metalness: 0.05,
    }),
    nightshadeLeaf: new THREE.MeshStandardMaterial({
      color: 0x354d38,
      roughness: 0.85,
    }),
    toxicCap: new THREE.MeshStandardMaterial({
      color: 0xd9d2b8,
      roughness: 0.45,
    }),
    rockGranite: new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      roughness: 0.88,
      metalness: 0.05,
      bumpMap: tex.stoneBump,
      bumpScale: 0.06,
    }),
    rockFlint: new THREE.MeshStandardMaterial({
      color: 0x272a30,
      roughness: 0.32,
      metalness: 0.14,
      bumpMap: tex.stoneBump,
      bumpScale: 0.03,
    }),
    rockSandstone: new THREE.MeshStandardMaterial({
      color: 0xb08b5c,
      roughness: 0.9,
      metalness: 0.0,
      bumpMap: tex.stoneBump,
      bumpScale: 0.07,
    }),
    dryWood: new THREE.MeshStandardMaterial({
      color: 0x6d5037,
      roughness: 0.9,
    }),
    dryTinder: new THREE.MeshStandardMaterial({
      color: 0xc5a86a,
      roughness: 0.95,
    }),
    boneMat: new THREE.MeshStandardMaterial({
      color: 0xe6dec8,
      roughness: 0.55,
    }),
    meatMat: new THREE.MeshStandardMaterial({
      color: 0x992b2b,
      roughness: 0.45,
    }),
    contactShadow: new THREE.MeshBasicMaterial({
      map: tex.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
    hitProxy: new THREE.MeshBasicMaterial({
      visible: false,
    }),
  };
}

export type SharedMaterials = ReturnType<typeof createSharedMaterials>;

export function buildCaveOutcrop(mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();
  const rockMat = mats.rockGranite.clone();
  rockMat.flatShading = true;
  const capMat = mats.rockSandstone.clone();
  capMat.flatShading = true;
  const cavernMat = new THREE.MeshBasicMaterial({ color: 0x10131a });

  const baseGeo = new THREE.DodecahedronGeometry(3.6, 0);

  const leftPillar = new THREE.Mesh(baseGeo, rockMat);
  leftPillar.position.set(-3.4, 2.0, 0.2);
  leftPillar.scale.set(0.95, 1.35, 1.15);
  leftPillar.rotation.set(0.15, 0.4, -0.1);
  leftPillar.castShadow = true;
  leftPillar.receiveShadow = true;
  g.add(leftPillar);

  const rightPillar = new THREE.Mesh(baseGeo, rockMat);
  rightPillar.position.set(3.3, 1.8, 0.4);
  rightPillar.scale.set(1.05, 1.25, 1.05);
  rightPillar.rotation.set(-0.1, -0.5, 0.12);
  rightPillar.castShadow = true;
  rightPillar.receiveShadow = true;
  g.add(rightPillar);

  const backWall = new THREE.Mesh(baseGeo, rockMat);
  backWall.position.set(0, 2.5, -2.8);
  backWall.scale.set(1.85, 1.45, 0.95);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  g.add(backWall);

  const cavernMouth = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 2.6, 7), cavernMat);
  cavernMouth.position.set(0, 1.3, -1.1);
  cavernMouth.rotation.x = Math.PI / 2;
  g.add(cavernMouth);

  const archRoof = new THREE.Mesh(baseGeo, rockMat);
  archRoof.position.set(0.1, 5.0, -0.5);
  archRoof.scale.set(2.15, 0.68, 1.45);
  archRoof.rotation.set(0.08, 0.25, 0.05);
  archRoof.castShadow = true;
  archRoof.receiveShadow = true;
  g.add(archRoof);

  const capStone = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0, 0), capMat);
  capStone.position.set(-1.6, 5.9, -0.9);
  capStone.scale.set(1.2, 0.65, 1.0);
  capStone.rotation.y = 0.7;
  capStone.castShadow = true;
  g.add(capStone);

  // Surrounding scree boulders
  const screeOffsets = [
    [-5.6, 0.6, 2.2, 1.1],
    [5.2, 0.5, 2.4, 0.95],
    [-4.2, 0.4, 3.8, 0.7],
  ];
  for (const [sx, sy, sz, sr] of screeOffsets) {
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(sr, 0), rockMat);
    b.position.set(sx, sy, sz);
    b.rotation.set(sx, sz, sy);
    b.castShadow = true;
    g.add(b);
  }

  return g;
}

/**
 * Composite 3–6 part Flora (Oak, Pine, Berry Bush, Nightshade, Root Clump, Grass)
 */
export function buildFloraRig(kind: FloraKind, scale: number, mats: SharedMaterials): FloraRig {
  const root = new THREE.Group();
  const canopyGroup = new THREE.Group();
  const fruitMeshes: THREE.Mesh[] = [];

  if (kind === 'oak_tree') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 3.1, 8), mats.barkOak);
    trunk.position.y = 1.55;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    root.add(trunk);

    const rootFlare = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.75, 7), mats.barkOak);
    rootFlare.position.y = 0.36;
    root.add(rootFlare);

    const crownOffsets = [
      [0, 3.7, 0, 1.65],
      [-1.05, 3.1, 0.6, 1.2],
      [1.0, 3.25, -0.5, 1.15],
      [0.2, 4.45, 0.45, 1.1],
    ];
    for (const [x, y, z, r] of crownOffsets) {
      const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mats.leafOak);
      lobe.position.set(x, y, z);
      lobe.castShadow = true;
      lobe.receiveShadow = true;
      canopyGroup.add(lobe);
    }
    root.add(canopyGroup);
  } else if (kind === 'pine_tree') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, 3.4, 7), mats.barkPine);
    trunk.position.y = 1.7;
    trunk.castShadow = true;
    root.add(trunk);

    const tiers = [
      [1.8, 1.9, 2.0],
      [1.4, 1.7, 3.1],
      [0.95, 1.5, 4.15],
    ];
    for (const [r, h, y] of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), mats.leafPine);
      cone.position.y = y;
      cone.castShadow = true;
      cone.receiveShadow = true;
      canopyGroup.add(cone);
    }
    root.add(canopyGroup);
  } else if (kind === 'berry_bush') {
    const shrubOffsets = [
      [0, 0.45, 0, 0.56],
      [-0.36, 0.34, 0.22, 0.42],
      [0.35, 0.36, -0.18, 0.44],
    ];
    for (const [x, y, z, r] of shrubOffsets) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mats.bushLeaf);
      m.position.set(x, y, z);
      m.castShadow = true;
      canopyGroup.add(m);
    }
    const berryGeo = new THREE.SphereGeometry(0.08, 6, 6);
    const berryPos = [
      [0.32, 0.68, 0.32],
      [-0.28, 0.62, 0.34],
      [0.12, 0.85, -0.25],
      [-0.38, 0.48, -0.18],
      [0.42, 0.48, 0.05],
      [0.0, 0.72, 0.45],
    ];
    for (const [x, y, z] of berryPos) {
      const b = new THREE.Mesh(berryGeo, mats.berryFruit);
      b.position.set(x, y, z);
      fruitMeshes.push(b);
      canopyGroup.add(b);
    }
    root.add(canopyGroup);
  } else if (kind === 'nightshade_patch') {
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), mats.nightshadeLeaf);
    base.position.y = 0.22;
    base.scale.set(1.2, 0.55, 1.2);
    canopyGroup.add(base);

    const stemGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.22, 6);
    const capGeo = new THREE.ConeGeometry(0.14, 0.1, 7);
    const locs = [
      [-0.22, 0.2, 0.18],
      [0.24, 0.22, -0.12],
      [0.04, 0.24, 0.28],
      [-0.1, 0.2, -0.24],
    ];
    for (const [x, y, z] of locs) {
      const stem = new THREE.Mesh(stemGeo, mats.boneMat);
      stem.position.set(x, y, z);
      const cap = new THREE.Mesh(capGeo, mats.toxicCap);
      cap.position.set(x, y + 0.12, z);
      fruitMeshes.push(cap);
      canopyGroup.add(stem, cap);
    }
    root.add(canopyGroup);
  } else {
    // tall_grass or root_clump
    const bladeMat = kind === 'root_clump' ? mats.bushLeaf : mats.dryTinder;
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.65, 5), bladeMat);
      const a = (i / 4) * Math.PI * 2;
      blade.position.set(Math.cos(a) * 0.18, 0.3, Math.sin(a) * 0.18);
      blade.rotation.z = Math.cos(a) * 0.22;
      blade.rotation.x = Math.sin(a) * 0.22;
      canopyGroup.add(blade);
    }
    root.add(canopyGroup);
  }

  root.scale.setScalar(scale);
  return { root, canopyGroup, fruitMeshes };
}

/**
 * Composite 9-part Articulated Humanoid Rig (bottom-center grounded)
 */
export function buildHumanRig(
  id: string,
  skinHex: string,
  hairHex: string,
  mats: SharedMaterials,
  isVisitor = false,
  sex: 'male' | 'female' = 'male',
): HumanRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const isArchitect = id === 'human_architect_atlas';
  const isFemaleVisitor = isVisitor && sex === 'female';
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.72, metalness: 0.02 });
  const tunicMat = new THREE.MeshStandardMaterial({
    color: isArchitect ? 0x1e293b : isFemaleVisitor ? 0x2d6a6e : isVisitor ? 0x2c4257 : 0x5c4a38,
    roughness: isArchitect ? 0.38 : isVisitor ? 0.5 : 0.92,
    metalness: isArchitect ? 0.18 : isVisitor ? 0.08 : 0.0,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: isArchitect ? 0x111827 : isFemaleVisitor ? 0x2a313a : isVisitor ? 0x2f3b4a : skinHex,
    roughness: isVisitor ? 0.78 : 0.72,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.88 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e1814 });

  // Ground contact shadow
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), mats.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Selection ring
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.59, 28),
    new THREE.MeshBasicMaterial({
      color: isArchitect ? 0xfbbf24 : isFemaleVisitor ? 0x4fd1c5 : isVisitor ? 0xe5b14c : 0x22d3ee,
      side: THREE.DoubleSide,
    }),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.045;
  selectionRing.visible = false;
  root.add(selectionRing);

  // Subtle ground ring specifically helping observers locate 2026 visitors & Atlas
  if (isVisitor || isArchitect) {
    const visitorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.47, 28),
      new THREE.MeshBasicMaterial({
        color: isArchitect ? 0xfbbf24 : isFemaleVisitor ? 0x4fd1c5 : 0xd9a441,
        transparent: true,
        opacity: isArchitect ? 0.82 : 0.58,
        side: THREE.DoubleSide,
      }),
    );
    visitorRing.rotation.x = -Math.PI / 2;
    visitorRing.position.y = 0.03;
    root.add(visitorRing);

    if (isArchitect) {
      const outerHalo = new THREE.Mesh(
        new THREE.RingGeometry(0.56, 0.6, 32),
        new THREE.MeshBasicMaterial({
          color: 0xfef3c7,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
        }),
      );
      outerHalo.rotation.x = -Math.PI / 2;
      outerHalo.position.y = 0.032;
      root.add(outerHalo);
    }
  }

  // Pelvis + Torso + Chest
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.28, 10), trouserMat);
  pelvis.position.y = 0.72;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.54, 10), tunicMat);
  torso.position.y = 1.09;
  torso.castShadow = true;
  bodyPivot.add(torso);

  if (isVisitor || isArchitect) {
    // High-contrast collar trim + modern field pack
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.028, 6, 12),
      new THREE.MeshStandardMaterial({
        color: isArchitect ? 0xf59e0b : isFemaleVisitor ? 0xe07a5f : 0xd9a441,
        roughness: isArchitect ? 0.3 : 0.45,
        metalness: isArchitect ? 0.45 : 0.0,
      }),
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 1.34, 0);
    bodyPivot.add(collar);

    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.36, 0.15),
      new THREE.MeshStandardMaterial({
        color: isArchitect ? 0x334155 : isFemaleVisitor ? 0x7c4f3d : 0x3f4e3c,
        roughness: isArchitect ? 0.45 : 0.72,
      }),
    );
    pack.position.set(0, 1.12, -0.2);
    pack.castShadow = true;
    bodyPivot.add(pack);

    if (isArchitect) {
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xfde68a }),
      );
      beacon.position.set(0, 1.34, -0.21);
      bodyPivot.add(beacon);

      const capeTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.48, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 }),
      );
      capeTrim.position.set(0, 0.96, -0.14);
      capeTrim.rotation.x = 0.08;
      bodyPivot.add(capeTrim);
    }
  } else {
    // Hide shoulder strap accent
    const sash = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.52, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x7a5c3d, roughness: 0.9 }),
    );
    sash.position.set(0.04, 1.08, 0.03);
    sash.rotation.z = 0.45;
    bodyPivot.add(sash);
  }

  // Head + Hair crown + recognizable eyes
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), skinMat);
  head.position.y = 1.49;
  head.castShadow = true;
  bodyPivot.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.02, 6, 6);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.055, 1.51, 0.148);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.055, 1.51, 0.148);
  bodyPivot.add(leftEye, rightEye);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hair.position.set(0, 1.51, -0.02);
  hair.rotation.x = -0.22;
  bodyPivot.add(hair);

  if (isFemaleVisitor) {
    // Ponytail + compact solar LED headlamp on forehead
    const ponytail = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.22, 4, 8), hairMat);
    ponytail.position.set(0, 1.43, -0.18);
    ponytail.rotation.x = 0.35;
    bodyPivot.add(ponytail);

    const lampBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.166, 0.012, 6, 16),
      new THREE.MeshBasicMaterial({ color: 0x334155 }),
    );
    lampBand.rotation.x = Math.PI / 2;
    lampBand.position.set(0, 1.57, 0);
    bodyPivot.add(lampBand);

    const lampGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.04, 0.03),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    );
    lampGlow.position.set(0, 1.57, 0.165);
    bodyPivot.add(lampGlow);
  }

  // Arms (pivoted at shoulder) with hands
  const armGeo = new THREE.CapsuleGeometry(0.054, 0.42, 4, 8);
  armGeo.translate(0, -0.22, 0);
  const handGeo = new THREE.SphereGeometry(0.048, 8, 6);
  const leftArm = new THREE.Mesh(armGeo, isVisitor ? tunicMat : skinMat);
  leftArm.position.set(-0.26, 1.3, 0);
  leftArm.castShadow = true;
  const lHand = new THREE.Mesh(handGeo, skinMat);
  lHand.position.y = -0.45;
  leftArm.add(lHand);
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, isVisitor ? tunicMat : skinMat);
  rightArm.position.set(0.26, 1.3, 0);
  rightArm.castShadow = true;
  const rHand = new THREE.Mesh(handGeo, skinMat);
  rHand.position.y = -0.45;
  rightArm.add(rHand);
  bodyPivot.add(rightArm);

  const carriedSocket = new THREE.Group();
  carriedSocket.position.set(0, -0.45, 0.08);
  rightArm.add(carriedSocket);

  // Legs (pivoted at hip)
  const legGeo = new THREE.CapsuleGeometry(0.072, 0.5, 4, 8);
  legGeo.translate(0, -0.28, 0);
  const leftLeg = new THREE.Mesh(legGeo, skinMat);
  leftLeg.position.set(-0.11, 0.62, 0);
  leftLeg.castShadow = true;
  bodyPivot.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, skinMat);
  rightLeg.position.set(0.11, 0.62, 0);
  rightLeg.castShadow = true;
  bodyPivot.add(rightLeg);

  // Raycast hit proxy (layer 1)
  const hitProxy = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.85, 8), mats.hitProxy);
  hitProxy.position.y = 0.92;
  hitProxy.layers.set(1);
  hitProxy.userData = { entityType: 'human', entityId: id };
  root.add(hitProxy);

  return {
    root,
    bodyPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    head,
    carriedSocket,
    selectionRing,
    hitProxy,
  };
}

/**
 * Composite Multi-part Animal Rigs (Deer, Rabbit, Wolf, Bird)
 */
export function buildAnimalRig(id: string, species: AnimalSpecies, mats: SharedMaterials): AnimalRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const legs: THREE.Mesh[] = [];
  const wings: THREE.Mesh[] = [];

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(species === 'rabbit' || species === 'bird' ? 0.22 : 0.45, 12), mats.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.54, 20),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide }),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.04;
  selectionRing.visible = false;
  root.add(selectionRing);

  if (species === 'deer') {
    const coat = new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.85 });
    const belly = new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.88 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.68, 4, 10), coat);
    torso.rotation.x = Math.PI / 2;
    torso.position.y = 0.78;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.42, 8), coat);
    neck.position.set(0, 1.04, 0.36);
    neck.rotation.x = 0.38;
    bodyGroup.add(neck);

    const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.18, 4, 8), coat);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 1.24, 0.52);
    bodyGroup.add(head);

    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 5), belly);
    earL.position.set(-0.1, 1.35, 0.44);
    earL.rotation.z = 0.45;
    const earR = earL.clone();
    earR.position.x = 0.1;
    earR.rotation.z = -0.45;
    bodyGroup.add(earL, earR);

    const legGeo = new THREE.CylinderGeometry(0.045, 0.035, 0.68, 6);
    legGeo.translate(0, -0.34, 0);
    for (const [lx, lz] of [
      [-0.14, 0.28],
      [0.14, 0.28],
      [-0.14, -0.28],
      [0.14, -0.28],
    ]) {
      const leg = new THREE.Mesh(legGeo, coat);
      leg.position.set(lx, 0.68, lz);
      leg.castShadow = true;
      legs.push(leg);
      bodyGroup.add(leg);
    }
  } else if (species === 'wolf') {
    const fur = new THREE.MeshStandardMaterial({ color: 0x525760, roughness: 0.9 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0x717782, roughness: 0.85 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.56, 4, 10), fur);
    torso.rotation.x = Math.PI / 2;
    torso.position.y = 0.56;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), fur);
    head.position.set(0, 0.68, 0.4);
    bodyGroup.add(head);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 7), snoutMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.65, 0.56);
    bodyGroup.add(snout);

    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 4), fur);
    earL.position.set(-0.08, 0.84, 0.36);
    const earR = earL.clone();
    earR.position.x = 0.08;
    bodyGroup.add(earL, earR);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.38, 6), fur);
    tail.position.set(0, 0.58, -0.44);
    tail.rotation.x = -0.9;
    bodyGroup.add(tail);

    const legGeo = new THREE.CylinderGeometry(0.045, 0.035, 0.48, 6);
    legGeo.translate(0, -0.24, 0);
    for (const [lx, lz] of [
      [-0.12, 0.22],
      [0.12, 0.22],
      [-0.12, -0.22],
      [0.12, -0.22],
    ]) {
      const leg = new THREE.Mesh(legGeo, fur);
      leg.position.set(lx, 0.48, lz);
      leg.castShadow = true;
      legs.push(leg);
      bodyGroup.add(leg);
    }
  } else if (species === 'rabbit') {
    const fur = new THREE.MeshStandardMaterial({ color: 0xa6947c, roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), fur);
    body.scale.set(0.85, 0.9, 1.25);
    body.position.y = 0.16;
    bodyGroup.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), fur);
    head.position.set(0, 0.26, 0.16);
    bodyGroup.add(head);
    const earL = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.12, 3, 5), fur);
    earL.position.set(-0.04, 0.38, 0.14);
    const earR = earL.clone();
    earR.position.x = 0.04;
    bodyGroup.add(earL, earR);
  } else {
    // Bird
    const feather = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.14, 4, 6), feather);
    body.rotation.x = Math.PI / 2;
    bodyGroup.add(body);
    const wingGeo = new THREE.BoxGeometry(0.24, 0.02, 0.1);
    const wL = new THREE.Mesh(wingGeo, feather);
    wL.position.set(-0.14, 0.02, 0);
    const wR = wL.clone();
    wR.position.x = 0.14;
    wings.push(wL, wR);
    bodyGroup.add(wL, wR);
  }

  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(species === 'deer' || species === 'wolf' ? 0.72 : 0.45, 8, 8),
    mats.hitProxy,
  );
  hitProxy.position.y = species === 'bird' ? 0.1 : 0.55;
  hitProxy.layers.set(1);
  hitProxy.userData = { entityType: 'animal', entityId: id };
  root.add(hitProxy);

  return { root, bodyGroup, legs, wings, selectionRing, hitProxy };
}

export function buildItemMesh(kind: MaterialKind, mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'flint_nodule') {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), mats.rockFlint);
    m.scale.set(1.2, 0.78, 0.95);
    g.add(m);
  } else if (kind === 'granite_cobble') {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 1), mats.rockGranite);
    m.scale.set(1.1, 0.75, 1.0);
    g.add(m);
  } else if (kind === 'sandstone') {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), mats.rockSandstone);
    m.scale.set(1.15, 0.65, 1.0);
    g.add(m);
  } else if (kind === 'sharp_flake') {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 3), mats.rockFlint);
    m.rotation.z = Math.PI / 2;
    m.scale.set(0.45, 1.0, 0.9);
    g.add(m);
  } else if (kind === 'dry_stick') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.62, 6), mats.dryWood);
    m.rotation.z = Math.PI / 2;
    g.add(m);
  } else if (kind === 'wood_log') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.15, 8), mats.barkOak);
    m.rotation.z = Math.PI / 2;
    g.add(m);
  } else if (kind === 'dry_tinder') {
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.18, 5), mats.dryTinder);
      m.position.set((i - 1) * 0.06, 0, 0);
      m.rotation.z = (i - 1) * 0.35;
      g.add(m);
    }
  } else if (kind === 'berry_cluster') {
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), mats.berryFruit);
      b.position.set((i - 1) * 0.05, i === 1 ? 0.04 : 0, 0);
      g.add(b);
    }
  } else if (kind === 'toxic_mushroom') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.14, 5), mats.boneMat);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.08, 7), mats.toxicCap);
    cap.position.y = 0.09;
    g.add(stem, cap);
  } else if (kind === 'bone_shard') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.34, 6), mats.boneMat);
    m.rotation.z = Math.PI / 2;
    g.add(m);
  } else if (kind === 'raw_meat') {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), mats.meatMat);
    m.scale.set(1.2, 0.7, 0.9);
    g.add(m);
  } else {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), mats.dryWood);
    g.add(m);
  }
  return g;
}

export function buildFireRig(mats: SharedMaterials, allowPointLight: boolean): FireRig {
  const root = new THREE.Group();

  // Ring of 6 hearth stones
  const stoneGeo = new THREE.DodecahedronGeometry(0.14, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const s = new THREE.Mesh(stoneGeo, mats.rockGranite);
    s.position.set(Math.cos(a) * 0.45, 0.08, Math.sin(a) * 0.45);
    root.add(s);
  }

  // Crossed wood sticks
  for (let i = 0; i < 3; i++) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.65, 6), mats.dryWood);
    stick.rotation.z = Math.PI / 2 - 0.32;
    stick.rotation.y = (i / 3) * Math.PI;
    stick.position.y = 0.14;
    root.add(stick);
  }

  const emberCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff5500 }),
  );
  emberCore.position.y = 0.12;
  root.add(emberCore);

  const flameMat1 = new THREE.MeshBasicMaterial({ color: 0xff9500, transparent: true, opacity: 0.88 });
  const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 });
  const flame1 = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 6), flameMat1);
  flame1.position.y = 0.42;
  const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 5), flameMat2);
  flame2.position.set(0.04, 0.38, -0.02);
  root.add(flame1, flame2);

  let light: THREE.PointLight | null = null;
  if (allowPointLight) {
    light = new THREE.PointLight(0xff8c2a, 3.2, 16, 1.8);
    light.position.y = 0.7;
    root.add(light);
  }

  return { root, flame1, flame2, emberCore, light };
}

export function buildBoulderMesh(radius: number, height: number, mats: SharedMaterials): THREE.Mesh {
  const geo = new THREE.DodecahedronGeometry(radius, 0);
  const mesh = new THREE.Mesh(geo, mats.rockGranite);
  mesh.scale.set(1.0, Math.max(0.65, height / Math.max(0.5, radius * 1.6)), 0.92);
  mesh.position.y = radius * 0.45;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildCarcassMesh(
  species: AnimalSpecies | 'human',
  stage: 'fresh' | 'cooling' | 'bloated' | 'decayed' | 'bones',
  mats: SharedMaterials,
): THREE.Group {
  const g = new THREE.Group();
  const baseScale =
    species === 'deer' || species === 'human' ? 1.0 : species === 'wolf' ? 0.78 : species === 'rabbit' ? 0.42 : 0.25;

  if (stage === 'bones') {
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.36, 5), mats.boneMat);
      rib.rotation.z = Math.PI / 2;
      rib.rotation.y = (i - 1.5) * 0.35;
      rib.position.set((i - 1.5) * 0.14, 0.04, (i % 2 === 0 ? 1 : -1) * 0.06);
      g.add(rib);
    }
    const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mats.boneMat);
    skull.position.set(0.32, 0.09, 0);
    g.add(skull);
  } else {
    const color =
      stage === 'fresh' || stage === 'cooling'
        ? species === 'wolf'
          ? 0x4b5058
          : species === 'deer'
            ? 0x7c5334
            : 0x6b5a4a
        : 0x57534e;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.46, 4, 8), mat);
    body.rotation.z = Math.PI / 2;
    body.scale.set(0.75, 1.0, 1.1);
    body.position.y = 0.14;
    g.add(body);
  }

  g.scale.setScalar(baseScale);
  return g;
}

/**
 * Composite Multi-part Settlement Structure Meshes spawned strictly when technologies are unlocked
 */
export function buildStructureMesh(kind: SettlementStructureKind, mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();
  const thatchMat = new THREE.MeshStandardMaterial({ color: 0xb69553, roughness: 0.94 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x4b3824, roughness: 0.96 });
  const clayMat = new THREE.MeshStandardMaterial({ color: 0xa45d3c, roughness: 0.88 });
  const ochreMat = new THREE.MeshStandardMaterial({
    color: 0xd9a441,
    emissive: 0x7a4e10,
    emissiveIntensity: 0.45,
    roughness: 0.55,
  });

  switch (kind) {
    case 'hearth_pit': {
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mats.rockGranite);
        st.position.set(Math.cos(ang) * 0.85, 0.14, Math.sin(ang) * 0.85);
        st.scale.set(1.2, 0.72, 1.0);
        st.castShadow = true;
        g.add(st);
      }
      const ash = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.78, 0.08, 10), soilMat);
      ash.position.y = 0.04;
      g.add(ash);
      break;
    }
    case 'windbreak_shelter': {
      for (const sx of [-1.2, 0, 1.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.0, 6), mats.barkOak);
        post.position.set(sx, 0.85, -0.4);
        post.rotation.x = 0.55;
        post.castShadow = true;
        g.add(post);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 1.9), thatchMat);
      roof.position.set(0, 0.95, -0.25);
      roof.rotation.x = 0.55;
      roof.castShadow = true;
      roof.receiveShadow = true;
      g.add(roof);
      break;
    }
    case 'timber_hut': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.15, 0.25, 10), mats.rockGranite);
      base.position.y = 0.12;
      base.receiveShadow = true;
      g.add(base);
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 1.35, 10), clayMat);
      wall.position.y = 0.9;
      wall.castShadow = true;
      g.add(wall);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.45, 1.8, 10), thatchMat);
      roof.position.y = 2.4;
      roof.castShadow = true;
      g.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.05, 0.25), mats.barkPine);
      door.position.set(0, 0.65, 1.78);
      g.add(door);
      break;
    }
    case 'drying_rack': {
      for (const sx of [-1.0, 1.0]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.8, 6), mats.dryWood);
        p.position.set(sx, 0.9, 0);
        p.castShadow = true;
        g.add(p);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), mats.dryWood);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 1.65;
      bar.castShadow = true;
      g.add(bar);
      for (const px of [-0.55, 0, 0.55]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.06), mats.meatMat);
        strip.position.set(px, 1.32, 0);
        g.add(strip);
      }
      break;
    }
    case 'storage_rack': {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.6), mats.dryWood);
      deck.position.y = 0.85;
      deck.castShadow = true;
      g.add(deck);
      for (const [lx, lz] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.85, 6), mats.barkOak);
        leg.position.set(lx, 0.42, lz);
        g.add(leg);
      }
      for (const bx of [-0.5, 0.45]) {
        const bundle = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), thatchMat);
        bundle.scale.set(1.1, 0.72, 1.0);
        bundle.position.set(bx, 1.15, 0);
        g.add(bundle);
      }
      break;
    }
    case 'garden_plot': {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 2.8), soilMat);
      bed.position.y = 0.07;
      bed.receiveShadow = true;
      g.add(bed);
      for (let r = -1; r <= 1; r++) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.1, 0.4), mats.barkOak);
        row.position.set(0, 0.16, r * 0.85);
        g.add(row);
        for (let c = -1.2; c <= 1.25; c += 0.6) {
          const sprout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 6), mats.leafOak);
          sprout.position.set(c, 0.35, r * 0.85);
          g.add(sprout);
        }
      }
      break;
    }
    case 'kiln_pit': {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), clayMat);
      dome.position.y = 0.1;
      dome.castShadow = true;
      g.add(dome);
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.5), ochreMat);
      mouth.position.set(0, 0.3, 0.98);
      g.add(mouth);
      const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.5, 8), clayMat);
      flue.position.y = 1.25;
      g.add(flue);
      break;
    }
    case 'archive_stone': {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.35, 8), mats.rockGranite);
      plinth.position.y = 0.18;
      plinth.receiveShadow = true;
      g.add(plinth);
      const monolith = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.7, 0.38), mats.rockGranite);
      monolith.position.y = 1.65;
      monolith.castShadow = true;
      g.add(monolith);
      for (const py of [1.1, 1.6, 2.1, 2.5]) {
        const glyphBand = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.41), ochreMat);
        glyphBand.position.y = py;
        g.add(glyphBand);
      }
      break;
    }
    case 'workshop_bench': {
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 1.0), mats.dryWood);
      top.position.y = 0.82;
      top.castShadow = true;
      g.add(top);
      for (const [lx, lz] of [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.82, 6), mats.barkPine);
        leg.position.set(lx, 0.41, lz);
        g.add(leg);
      }
      const anvil = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), mats.rockFlint);
      anvil.position.set(-0.4, 0.98, 0);
      g.add(anvil);
      break;
    }
    case 'stone_cairn': {
      const sizes = [0.65, 0.5, 0.36, 0.24];
      let cy = 0.2;
      for (const s of sizes) {
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mats.rockGranite);
        stone.scale.set(1.2, 0.58, 1.0);
        stone.position.y = cy;
        stone.castShadow = true;
        g.add(stone);
        cy += s * 0.85;
      }
      break;
    }
    case 'solar_fabricator': {
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.65 });
      const brightMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.72 });
      const panelMat = new THREE.MeshStandardMaterial({ color: 0x0c2340, roughness: 0.18, metalness: 0.8 });
      const glowCyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const amberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

      // Hexagonal brushed-steel deck pad + glowing cyan perimeter ring
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.85, 0.24, 8), steelMat);
      deck.position.y = 0.12;
      deck.receiveShadow = true;
      deck.castShadow = true;
      g.add(deck);

      const glowRing = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.05, 8, 24), glowCyan);
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = 0.26;
      g.add(glowRing);

      // Central fabrication console & battery bank
      const consoleBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 0.85), brightMat);
      consoleBody.position.set(0, 0.72, 0);
      consoleBody.castShadow = true;
      g.add(consoleBody);

      const corePrism = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowCyan);
      corePrism.position.set(0, 1.65, 0);
      g.add(corePrism);

      const batteryPack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.5), steelMat);
      batteryPack.position.set(0.88, 0.48, 0.15);
      batteryPack.castShadow = true;
      g.add(batteryPack);

      const chargeBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.53), amberMat);
      chargeBar.position.set(0.88, 0.52, 0.15);
      g.add(chargeBar);

      // Dual angled photovoltaic solar wings
      for (const side of [-1, 1]) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.35, 8), steelMat);
        mast.position.set(side * 1.15, 0.82, -0.58);
        g.add(mast);

        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.88), brightMat);
        frame.position.set(side * 1.15, 1.52, -0.58);
        frame.rotation.x = 0.42;
        frame.castShadow = true;
        g.add(frame);

        const pv = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.09, 0.76), panelMat);
        pv.position.set(side * 1.15, 1.54, -0.58);
        pv.rotation.x = 0.42;
        g.add(pv);
      }
      break;
    }
    case 'well_rim': {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.26, 8, 14), mats.rockGranite);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.48;
      rim.castShadow = true;
      g.add(rim);
      const water = new THREE.Mesh(
        new THREE.CircleGeometry(0.76, 14),
        new THREE.MeshStandardMaterial({ color: 0x2b7496, roughness: 0.12, metalness: 0.1 }),
      );
      water.rotation.x = -Math.PI / 2;
      water.position.y = 0.44;
      g.add(water);
      break;
    }
    case 'waterwheel': {
      const wheel = new THREE.Group();
      wheel.name = 'spin_wheel';
      wheel.position.y = 1.45;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.2, 8), mats.barkOak);
      hub.rotation.z = Math.PI / 2;
      wheel.add(hub);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.16), mats.dryWood);
        spoke.rotation.x = ang;
        wheel.add(spoke);
      }
      g.add(wheel);
      break;
    }
  }
  return g;
}


