import * as THREE from "three";

export type ConsistVariant = "primary" | "connecting" | "fallback";

export function createBallastTextures(warmTint = false): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  cCtx.fillStyle = warmTint ? "#FEF3C7" : "#CBD5E1";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  let seed = warmTint ? 73 : 37;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.2 + rand() * 2.8;
    const shade = Math.floor(175 + rand() * 55);
    if (warmTint) {
      cCtx.fillStyle = `rgb(${Math.min(255, shade + 28)}, ${Math.min(255, shade + 12)}, ${Math.max(125, shade - 42)})`;
    } else {
      cCtx.fillStyle = `rgb(${shade - 12}, ${shade - 4}, ${Math.min(255, shade + 8)})`;
    }
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const b = Math.floor(60 + rand() * 180);
    bCtx.fillStyle = `rgb(${b},${b},${b})`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(24, 1);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(24, 1);

  return { map, bumpMap };
}

export function createPlatformTileTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  cCtx.fillStyle = "#DCE7F0";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#B0B0B0";
  bCtx.fillRect(0, 0, size, size);

  const step = 32;
  cCtx.strokeStyle = "#C1D3E0";
  cCtx.lineWidth = 2;
  bCtx.strokeStyle = "#606060";
  bCtx.lineWidth = 2;

  for (let i = 0; i <= size; i += step) {
    cCtx.beginPath();
    cCtx.moveTo(i, 0);
    cCtx.lineTo(i, size);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(0, i);
    cCtx.lineTo(size, i);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i, size);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, i);
    bCtx.lineTo(size, i);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 2);

  return { map, bumpMap };
}

export function createWap7LiveryTextures(
  variant: ConsistVariant,
  roadNumber = "30285",
): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 160;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext("2d")!;

  const stripeColor = variant === "fallback" ? "#F59E0B" : "#0E7490";
  const accentDark = variant === "fallback" ? "#B45309" : "#005B7F";

  // Cream/off-white upper body
  ctx.fillStyle = variant === "fallback" ? "#FEF3C7" : "#F8FAFC";
  ctx.fillRect(0, 0, w, h);

  // Lower skirt band
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, h - 22, w, 22);

  // Signature horizontal livery band
  ctx.fillStyle = stripeColor;
  ctx.fillRect(0, h * 0.48, w, 26);

  ctx.fillStyle = accentDark;
  ctx.fillRect(0, h * 0.48 + 26, w, 6);

  // Bump base
  bCtx.fillStyle = "#909090";
  bCtx.fillRect(0, 0, w, h);

  // Ventilation louvers along loco body
  ctx.fillStyle = "#CBD5E1";
  bCtx.fillStyle = "#404040";
  for (let gx = 84; gx <= 410; gx += 76) {
    for (let lx = 0; lx < 42; lx += 6) {
      ctx.fillRect(gx + lx, 34, 3, 34);
      bCtx.fillRect(gx + lx, 34, 3, 34);
    }
  }

  // Crisp road number & class badge
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 18px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`WAP-7 • ${roadNumber}`, w / 2, h * 0.48 + 19);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  return { map, bumpMap };
}

export function createLhbCorrugatedTextures(
  variant: ConsistVariant,
  boardText: string,
): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 160;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext("2d")!;

  const baseColor = variant === "fallback" ? "#FEF3C7" : "#F1F5F9";
  const stripeColor = variant === "fallback" ? "#F59E0B" : "#005B7F";

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  // Window band
  ctx.fillStyle = "#1E293B";
  ctx.fillRect(0, 38, w, 40);

  // Livery stripe
  ctx.fillStyle = stripeColor;
  ctx.fillRect(0, 90, w, 18);

  // Corrugated stainless steel lower ribs
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, w, h);
  for (let y = 114; y < h - 8; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? "#E2E8F0" : "#CBD5E1";
    ctx.fillRect(0, y, w, 3);
    bCtx.fillStyle = y % 12 === 0 ? "#B8B8B8" : "#555555";
    bCtx.fillRect(0, y, w, 3);
  }

  // Destination board
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(w / 2 - 74, 92, 148, 15);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 11px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.fillText(boardText, w / 2, 103);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  return { map, bumpMap };
}

