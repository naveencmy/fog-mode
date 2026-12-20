import * as THREE from "three";

export type ConsistVariant = "primary" | "connecting" | "fallback";

export function createBallastTextures(): {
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

  cCtx.fillStyle = "#5C534A";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  let seed = 41;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.1 + rand() * 2.5;
    const shade = Math.floor(65 + rand() * 48);
    // Crushed dark-brown/grey stone ballast with subtle warm rust/oil grain
    const warm = rand() > 0.72 ? 12 : 0;
    cCtx.fillStyle = `rgb(${shade + 12 + warm}, ${shade + 4 + Math.floor(warm * 0.4)}, ${shade - 4})`;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const b = Math.floor(55 + rand() * 180);
    bCtx.fillStyle = `rgb(${b},${b},${b})`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Subtle warm oil/rust tint down the center between rails
  const grad = cCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, "rgba(74, 67, 61, 0)");
  grad.addColorStop(0.5, "rgba(92, 68, 48, 0.28)");
  grad.addColorStop(1, "rgba(74, 67, 61, 0)");
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(28, 1);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(28, 1);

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

  cCtx.fillStyle = "#CBD5E1";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#B4B4B4";
  bCtx.fillRect(0, 0, size, size);

  const step = 32;
  cCtx.strokeStyle = "#B0BEC9";
  cCtx.lineWidth = 2;
  bCtx.strokeStyle = "#686868";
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
  map.repeat.set(20, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(20, 2);

  return { map, bumpMap };
}

export function createWap7LiveryTextures(
  variant: ConsistVariant = "primary",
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

  const bodyColor =
    variant === "connecting"
      ? "#0E7490"
      : variant === "fallback"
        ? "#7F1D1D"
        : "#1E6FA8";
  const trimColor =
    variant === "fallback" ? "#FEF3C7" : "#F1F5F9";
  const stripeColor =
    variant === "connecting"
      ? "#F8FAFC"
      : variant === "fallback"
        ? "#F59E0B"
        : "#C0392B";

  ctx.fillStyle = bodyColor;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = trimColor;
  ctx.fillRect(0, 10, w, 18);
  ctx.fillRect(0, 96, w, 8);

  ctx.fillStyle = stripeColor;
  ctx.fillRect(0, 68, w, 28);
  ctx.fillRect(0, 44, 54, 52);
  ctx.fillRect(w - 54, 44, 54, 52);

  ctx.fillStyle = "#2A2D34";
  ctx.fillRect(0, h - 24, w, 24);

  bCtx.fillStyle = "#909090";
  bCtx.fillRect(0, 0, w, h);

  ctx.fillStyle = variant === "fallback" ? "#450A0A" : "#0F4C75";
  bCtx.fillStyle = "#3B3B3B";
  for (let gx = 84; gx <= 400; gx += 78) {
    for (let lx = 0; lx < 42; lx += 6) {
      ctx.fillRect(gx + lx, 32, 3, 30);
      bCtx.fillRect(gx + lx, 32, 3, 30);
    }
  }

  ctx.fillStyle = variant === "connecting" ? "#0F172A" : "#F1F5F9";
  ctx.font = "bold 16px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`WAP-7 • ${roadNumber}`, w / 2, 88);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  return { map, bumpMap };
}

export function createLhbCorrugatedTextures(
  variant: ConsistVariant = "primary",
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

  const bodyColor =
    variant === "fallback" ? "#881337" : "#7D8B99";
  const roofColor =
    variant === "fallback" ? "#FEF3C7" : "#EAECEF";
  const bandColor =
    variant === "connecting"
      ? "#0E7490"
      : variant === "fallback"
        ? "#F59E0B"
        : "#C0392B";

  ctx.fillStyle = bodyColor;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = roofColor;
  ctx.fillRect(0, 0, w, 24);

  ctx.fillStyle = "#1B2A38";
  ctx.fillRect(0, 36, w, 38);
  for (let wx = 26; wx < w - 34; wx += 44) {
    ctx.fillStyle = "rgba(253, 230, 138, 0.22)";
    ctx.fillRect(wx, 42, 28, 26);
  }

  ctx.fillStyle = bandColor;
  ctx.fillRect(0, 84, w, 22);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, w, h);
  for (let y = 112; y < h - 8; y += 6) {
    ctx.fillStyle =
      variant === "fallback"
        ? y % 12 === 0
          ? "#9F1239"
          : "#881337"
        : y % 12 === 0
          ? "#8B99A7"
          : "#6D7B88";
    ctx.fillRect(0, y, w, 3);
    bCtx.fillStyle = y % 12 === 0 ? "#B8B8B8" : "#555555";
    bCtx.fillRect(0, y, w, 3);
  }

  ctx.fillStyle = "#0F172A";
  ctx.fillRect(w / 2 - 76, 87, 152, 16);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 11px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.fillText(boardText, w / 2, 99);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  return { map, bumpMap };
}

export function createCoachBoardTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0F3D73";
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = "#93C5FD";
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 122, 58);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 34px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 64, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCityFacadeTexture(glassTower = false): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = glassTower ? "#6E8FA0" : "#FFFFFF";
  ctx.fillRect(0, 0, w, h);

  const cols = glassTower ? 6 : 4;
  const rows = glassTower ? 14 : 10;
  const padX = glassTower ? 4 : 8;
  const padY = glassTower ? 5 : 9;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = glassTower
        ? (r + c) % 3 === 0
          ? "#537486"
          : "#415E6E"
        : (r * 3 + c) % 5 === 0
          ? "#94A3B8"
          : "#475569";
      ctx.fillRect(
        c * cellW + padX / 2,
        r * cellH + padY / 2,
        cellW - padX,
        cellH - padY
      );
    }
  }

  if (glassTower) {
    ctx.fillStyle = "#CBD5E1";
    for (let r = 0; r < rows; r++) {
      ctx.fillRect(0, r * cellH, w, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMetroSignageTexture(
  label = "METRO • CONCOURSE • LINE 2"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = "#0EA5B7";
  ctx.fillRect(0, 54, 512, 10);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 24px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 256, 30);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
