import * as THREE from 'three';

export interface ProceduralTextures {
  terrainBump: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  rainDrop: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Terrain micro-relief grayscale bump map
  const [tCan, tCtx] = makeCanvas(256);
  const tImg = tCtx.createImageData(256, 256);
  for (let i = 0; i < tImg.data.length; i += 4) {
    const px = (i / 4) % 256;
    const py = Math.floor(i / 4 / 256);
    const grain =
      Math.sin(px * 0.25) * 18 +
      Math.cos(py * 0.25) * 18 +
      ((Math.sin(px * 12.9898 + py * 78.233) * 43758.5453) % 1) * 45;
    const v = Math.max(0, Math.min(255, Math.floor(128 + grain)));
    tImg.data[i] = v;
    tImg.data[i + 1] = v;
    tImg.data[i + 2] = v;
    tImg.data[i + 3] = 255;
  }
  tCtx.putImageData(tImg, 0, 0);
  const terrainBump = new THREE.CanvasTexture(tCan);
  terrainBump.wrapS = THREE.RepeatWrapping;
  terrainBump.wrapT = THREE.RepeatWrapping;
  terrainBump.repeat.set(22, 22);
  terrainBump.anisotropy = maxAnisotropy;

  // 2. Bark vertical fiber bump map
  const [bCan, bCtx] = makeCanvas(128);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 3) {
    const shade = 95 + Math.floor(Math.sin(x * 0.7) * 45);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect(x, 0, 2, 128);
  }
  const barkBump = new THREE.CanvasTexture(bCan);
  barkBump.wrapS = THREE.RepeatWrapping;
  barkBump.wrapT = THREE.RepeatWrapping;
  barkBump.repeat.set(2, 4);

  // 3. Stone micro-fracture bump map
  const [sCan, sCtx] = makeCanvas(128);
  const sImg = sCtx.createImageData(128, 128);
  for (let i = 0; i < sImg.data.length; i += 4) {
    const n = Math.floor(105 + Math.random() * 55);
    sImg.data[i] = n;
    sImg.data[i + 1] = n;
    sImg.data[i + 2] = n;
    sImg.data[i + 3] = 255;
  }
  sCtx.putImageData(sImg, 0, 0);
  const stoneBump = new THREE.CanvasTexture(sCan);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;

  // 4. Soft radial contact shadow disc
  const [cCan, cCtx] = makeCanvas(128);
  const grad = cCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(cCan);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 5. Rain streak sprite
  const [rCan, rCtx] = makeCanvas(32);
  rCtx.clearRect(0, 0, 32, 32);
  const rGrad = rCtx.createLinearGradient(16, 0, 16, 32);
  rGrad.addColorStop(0, 'rgba(186,230,253,0)');
  rGrad.addColorStop(0.5, 'rgba(186,230,253,0.75)');
  rGrad.addColorStop(1, 'rgba(186,230,253,0)');
  rCtx.fillStyle = rGrad;
  rCtx.fillRect(14, 2, 4, 28);
  const rainDrop = new THREE.CanvasTexture(rCan);
  rainDrop.colorSpace = THREE.SRGBColorSpace;

  return { terrainBump, barkBump, stoneBump, contactShadow, rainDrop };
}
