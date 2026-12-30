import * as THREE from 'three';

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  finishBannerMap: THREE.CanvasTexture;
  finishLineMap: THREE.CanvasTexture;
  chevronSignMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  particleGlowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Weathered Alpine Asphalt (Color + Roughness + Bump)
  const aSize = 512;
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = aSize;
  asphaltCanvas.height = aSize;
  const aCtx = asphaltCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = aSize;
  roughCanvas.height = aSize;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = aSize;
  bumpCanvas.height = aSize;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base dark warm charcoal tarmac
  aCtx.fillStyle = '#363438';
  aCtx.fillRect(0, 0, aSize, aSize);
  rCtx.fillStyle = '#b4b4b4';
  rCtx.fillRect(0, 0, aSize, aSize);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, aSize, aSize);

  // Subtle darker rubber tire grooves along each lane
  const grooveXs = [aSize * 0.25, aSize * 0.36, aSize * 0.64, aSize * 0.75];
  for (const gx of grooveXs) {
    const grad = aCtx.createLinearGradient(gx - 28, 0, gx + 28, 0);
    grad.addColorStop(0, 'rgba(20,18,22,0)');
    grad.addColorStop(0.5, 'rgba(18,16,20,0.34)');
    grad.addColorStop(1, 'rgba(20,18,22,0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(gx - 28, 0, 56, aSize);

    // Slightly glossier rubber tracks catch the low sunset sheen!
    const rGrad = rCtx.createLinearGradient(gx - 26, 0, gx + 26, 0);
    rGrad.addColorStop(0, 'rgba(120,120,120,0)');
    rGrad.addColorStop(0.5, 'rgba(72,72,72,0.55)');
    rGrad.addColorStop(1, 'rgba(120,120,120,0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(gx - 26, 0, 52, aSize);
  }

  // Slight warm granite dust along outer shoulders
  const leftDust = aCtx.createLinearGradient(0, 0, 52, 0);
  leftDust.addColorStop(0, 'rgba(116,96,82,0.42)');
  leftDust.addColorStop(1, 'rgba(116,96,82,0)');
  aCtx.fillStyle = leftDust;
  aCtx.fillRect(0, 0, 52, aSize);

  const rightDust = aCtx.createLinearGradient(aSize - 52, 0, aSize, 0);
  rightDust.addColorStop(0, 'rgba(116,96,82,0)');
  rightDust.addColorStop(1, 'rgba(116,96,82,0.42)');
  aCtx.fillStyle = rightDust;
  aCtx.fillRect(aSize - 52, 0, 52, aSize);

  // Aggregate stone speckle noise for asphalt realism
  const imgA = aCtx.getImageData(0, 0, aSize, aSize);
  const imgB = bCtx.getImageData(0, 0, aSize, aSize);
  const imgR = rCtx.getImageData(0, 0, aSize, aSize);
  for (let y = 0; y < aSize; y++) {
    for (let x = 0; x < aSize; x++) {
      const idx = (y * aSize + x) * 4;
      const n = (hash2d(x * 0.73, y * 0.73) - 0.5) * 26;
      const fine = (hash2d(x * 2.1, y * 2.1) - 0.5) * 14;
      const d = n + fine;
      imgA.data[idx] = Math.max(0, Math.min(255, imgA.data[idx] + d));
      imgA.data[idx + 1] = Math.max(0, Math.min(255, imgA.data[idx + 1] + d));
      imgA.data[idx + 2] = Math.max(0, Math.min(255, imgA.data[idx + 2] + d));

      const bv = Math.max(0, Math.min(255, imgB.data[idx] + d * 2.1));
      imgB.data[idx] = bv;
      imgB.data[idx + 1] = bv;
      imgB.data[idx + 2] = bv;

      const rv = Math.max(70, Math.min(245, imgR.data[idx] + n * 0.9));
      imgR.data[idx] = rv;
      imgR.data[idx + 1] = rv;
      imgR.data[idx + 2] = rv;
    }
  }
  aCtx.putImageData(imgA, 0, 0);
  bCtx.putImageData(imgB, 0, 0);
  rCtx.putImageData(imgR, 0, 0);

  // Subtle asphalt tar seams
  aCtx.strokeStyle = 'rgba(20,18,22,0.45)';
  aCtx.lineWidth = 2;
  aCtx.beginPath();
  aCtx.moveTo(0, 128);
  aCtx.lineTo(aSize, 130);
  aCtx.moveTo(0, 384);
  aCtx.lineTo(aSize, 382);
  aCtx.stroke();

  // Crisp outer solid white edge lines
  aCtx.fillStyle = '#e7dfd4';
  aCtx.fillRect(26, 0, 9, aSize);
  aCtx.fillRect(aSize - 35, 0, 9, aSize);

  // Center dashed amber-yellow alpine highway line
  aCtx.fillStyle = '#f2b84b';
  const dashCount = 4;
  const step = aSize / dashCount;
  for (let i = 0; i < dashCount; i++) {
    aCtx.fillRect(aSize / 2 - 4, i * step + 18, 8, step * 0.56);
  }

  // Paint slightly lower roughness on lane markings
  rCtx.fillStyle = '#909090';
  rCtx.fillRect(26, 0, 9, aSize);
  rCtx.fillRect(aSize - 35, 0, 9, aSize);

  // 2. Red & White Apex Rumble Curb
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 128;
  cCanvas.height = 256;
  const cCtx = cCanvas.getContext('2d')!;
  const stripes = 4;
  for (let i = 0; i < stripes; i++) {
    cCtx.fillStyle = i % 2 === 0 ? '#c4312a' : '#ede4d8';
    cCtx.fillRect(0, (i * 256) / stripes, 128, 256 / stripes);
  }
  cCtx.fillStyle = 'rgba(25,18,16,0.16)';
  for (let y = 0; y < 256; y += 16) {
    cCtx.fillRect(0, y, 128, 2);
  }

  // 3. Alpine Granite Cliff Rock Texture
  const rkCanvas = document.createElement('canvas');
  rkCanvas.width = 512;
  rkCanvas.height = 512;
  const rkCtx = rkCanvas.getContext('2d')!;

  const rkbCanvas = document.createElement('canvas');
  rkbCanvas.width = 512;
  rkbCanvas.height = 512;
  const rkbCtx = rkbCanvas.getContext('2d')!;

  rkCtx.fillStyle = '#6c5a52';
  rkCtx.fillRect(0, 0, 512, 512);
  rkbCtx.fillStyle = '#808080';
  rkbCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 60; i++) {
    const y = hash2d(i, 1.3) * 512;
    const h = 8 + hash2d(i, 2.7) * 28;
    const shade = Math.floor(72 + hash2d(i, 4.1) * 65);
    rkCtx.fillStyle = `rgba(${shade + 12}, ${shade}, ${shade - 8}, 0.45)`;
    rkCtx.fillRect(0, y, 512, h);

    const bShade = Math.floor(60 + hash2d(i, 7.9) * 140);
    rkbCtx.fillStyle = `rgba(${bShade},${bShade},${bShade},0.55)`;
    rkbCtx.fillRect(0, y, 512, h);
  }

  // Rock strata cracks
  for (let i = 0; i < 80; i++) {
    const x = hash2d(i, 9.2) * 512;
    const y = hash2d(i, 3.8) * 512;
    const len = 30 + hash2d(i, 5.4) * 110;
    rkCtx.strokeStyle = `rgba(38,28,24,${0.25 + hash2d(i, 8.1) * 0.3})`;
    rkCtx.lineWidth = 1.5 + hash2d(i, 6.2) * 2.5;
    rkCtx.beginPath();
    rkCtx.moveTo(x, y);
    rkCtx.lineTo(x + len, y + (hash2d(i, 1.9) - 0.5) * 32);
    rkCtx.stroke();
  }

  // 4. Start/Finish Gantry Banner
  const fCanvas = document.createElement('canvas');
  fCanvas.width = 1024;
  fCanvas.height = 192;
  const fCtx = fCanvas.getContext('2d')!;
  fCtx.fillStyle = '#1b141a';
  fCtx.fillRect(0, 0, 1024, 192);
  // Checkered flank strips
  const sq = 24;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 6; c++) {
      fCtx.fillStyle = (r + c) % 2 === 0 ? '#f4ede2' : '#1b141a';
      fCtx.fillRect(c * sq, r * sq, sq, sq);
      fCtx.fillRect(1024 - (c + 1) * sq, r * sq, sq, sq);
    }
  }
  // Sunset amber accent rule
  fCtx.fillStyle = '#e87a2e';
  fCtx.fillRect(150, 20, 724, 6);
  fCtx.fillRect(150, 166, 724, 6);
  // Crisp signage lettering
  fCtx.fillStyle = '#f8efe5';
  fCtx.font = '800 68px Oxanium, sans-serif';
  fCtx.textAlign = 'center';
  fCtx.textBaseline = 'middle';
  fCtx.fillText('ALPENGLOW PASS', 512, 90);
  fCtx.fillStyle = '#f5a65b';
  fCtx.font = '600 22px Plus Jakarta Sans, sans-serif';
  fCtx.fillText('ELEV. 2,480 M  ·  START / FINISH', 512, 140);

  // 5. Checkered Road Finish Line
  const flCanvas = document.createElement('canvas');
  flCanvas.width = 512;
  flCanvas.height = 128;
  const flCtx = flCanvas.getContext('2d')!;
  const cellW = 32;
  const cellH = 32;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 16; c++) {
      flCtx.fillStyle = (r + c) % 2 === 0 ? '#ece5db' : '#1c181d';
      flCtx.fillRect(c * cellW, r * cellH, cellW, cellH);
    }
  }

  // 6. High-visibility Corner Chevron Sign
  const chCanvas = document.createElement('canvas');
  chCanvas.width = 256;
  chCanvas.height = 160;
  const chCtx = chCanvas.getContext('2d')!;
  chCtx.fillStyle = '#1b1514';
  chCtx.fillRect(0, 0, 256, 160);
  chCtx.strokeStyle = '#f5f0e8';
  chCtx.lineWidth = 8;
  chCtx.strokeRect(4, 4, 248, 152);
  chCtx.fillStyle = '#f2b84b';
  chCtx.beginPath();
  chCtx.moveTo(48, 18);
  chCtx.lineTo(136, 18);
  chCtx.lineTo(208, 80);
  chCtx.lineTo(136, 142);
  chCtx.lineTo(48, 142);
  chCtx.lineTo(120, 80);
  chCtx.closePath();
  chCtx.fill();

  // 7. Soft Radial Contact Shadow Disc
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 256;
  shCanvas.height = 256;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(128, 128, 22, 128, 128, 124);
  shGrad.addColorStop(0, 'rgba(6, 4, 8, 0.85)');
  shGrad.addColorStop(0.55, 'rgba(10, 6, 12, 0.48)');
  shGrad.addColorStop(1, 'rgba(10, 6, 12, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 256, 256);

  // 8. Soft Radial Particle Glow / Smoke Puff
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 64;
  pCanvas.height = 64;
  const pCtx = pCanvas.getContext('2d')!;
  const pGrad = pCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  pGrad.addColorStop(0.45, 'rgba(255,244,230,0.45)');
  pGrad.addColorStop(1, 'rgba(255,240,220,0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 64, 64);

  const asphaltMap = finalizeTexture(asphaltCanvas, true, aniso, 1, 1);
  const asphaltRoughness = finalizeTexture(roughCanvas, false, aniso, 1, 1);
  const asphaltBump = finalizeTexture(bumpCanvas, false, aniso, 1, 1);
  const curbMap = finalizeTexture(cCanvas, true, aniso, 1, 1);
  const rockMap = finalizeTexture(rkCanvas, true, aniso, 4, 2);
  const rockBump = finalizeTexture(rkbCanvas, false, aniso, 4, 2);
  const finishBannerMap = finalizeTexture(fCanvas, true, aniso, 1, 1, false);
  const finishLineMap = finalizeTexture(flCanvas, true, aniso, 1, 1, false);
  const chevronSignMap = finalizeTexture(chCanvas, true, aniso, 1, 1, false);
  const contactShadowMap = finalizeTexture(shCanvas, true, 1, 1, 1, false);
  const particleGlowMap = finalizeTexture(pCanvas, true, 1, 1, 1, false);

  return {
    asphaltMap,
    asphaltRoughness,
    asphaltBump,
    curbMap,
    rockMap,
    rockBump,
    finishBannerMap,
    finishLineMap,
    chevronSignMap,
    contactShadowMap,
    particleGlowMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltRoughness.dispose();
      asphaltBump.dispose();
      curbMap.dispose();
      rockMap.dispose();
      rockBump.dispose();
      finishBannerMap.dispose();
      finishLineMap.dispose();
      chevronSignMap.dispose();
      contactShadowMap.dispose();
      particleGlowMap.dispose();
    },
  };
}
