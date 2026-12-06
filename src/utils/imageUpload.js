const MAX_UPLOAD_BYTES = 3.2 * 1024 * 1024; // Keep well under Vercel's 4.5 MB limit
const WEB_DIRECT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), type, quality);
  });
}

/**
 * Automatically optimizes large or non-web images in the browser so any photo
 * uploads reliably under Vercel's 4.5 MB payload limit with zero 413 errors.
 */
export async function prepareImageForUpload(file) {
  if (!file) return file;

  const isSmallEnough = file.size <= MAX_UPLOAD_BYTES;
  const isWebDirect = WEB_DIRECT_TYPES.has(file.type);
  if (isSmallEnough && isWebDirect) {
    return file;
  }

  // Animated GIFs under 4 MB can pass straight through
  if (file.type === "image/gif" && file.size <= 4 * 1024 * 1024) {
    return file;
  }

  let source;
  try {
    source = await loadImageElement(file);
  } catch {
    // If browser cannot decode (e.g. exotic format), let server handle/validate
    return file;
  }

  const origW = source.naturalWidth || source.width || 1200;
  const origH = source.naturalHeight || source.height || 1200;

  const attempts = [
    { maxDim: 2200, quality: 0.9 },
    { maxDim: 1800, quality: 0.84 },
    { maxDim: 1400, quality: 0.76 },
    { maxDim: 1100, quality: 0.68 },
  ];

  const baseName = (file.name || "photo").replace(/\.[^.]+$/, "");

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const w = Math.max(1, Math.round(origW * scale));
    const h = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0, w, h);

    // Prefer WebP when supported, fallback to JPEG
    let blob = await canvasToBlob(canvas, "image/webp", quality);
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
    }
    if (blob && blob.size <= MAX_UPLOAD_BYTES) {
      const ext = blob.type === "image/webp" ? "webp" : "jpg";
      return new File([blob], `${baseName}.${ext}`, { type: blob.type });
    }
  }

  return file;
}

/**
 * Sample dominant and accent colors from an image URL for adaptive Gallery backgrounds.
 */
export function extractImagePalette(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;

        let bestSat = -1;
        let accR = 60;
        let accG = 160;
        let accB = 110;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;

          rSum += r;
          gSum += g;
          bSum += b;
          count++;

          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
          const lum = (r + g + b) / (3 * 255);
          if (sat > bestSat && lum > 0.15 && lum < 0.88) {
            bestSat = sat;
            accR = r;
            accG = g;
            accB = b;
          }
        }

        if (!count) {
          resolve(null);
          return;
        }

        const avgR = Math.round((rSum / count) * 0.45);
        const avgG = Math.round((gSum / count) * 0.45);
        const avgB = Math.round((bSum / count) * 0.45);

        resolve({
          base: `rgb(${avgR}, ${avgG}, ${avgB})`,
          accent: `rgba(${accR}, ${accG}, ${accB}, 0.52)`,
          glow: `rgba(${accR}, ${accG}, ${accB}, 0.28)`,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
