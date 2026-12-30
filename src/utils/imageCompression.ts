export interface CompressedImageResult {
  blob: Blob | File;
  fileName: string;
  originalBytes: number;
  finalBytes: number;
  compressed: boolean;
}

const DEFAULT_MAX_DIMENSION = 1920;
const DEFAULT_SIZE_THRESHOLD = 600 * 1024; // 600 KB
const DEFAULT_QUALITY = 0.82;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gagal membaca gambar untuk dikompres.'));
    };
    img.src = objectUrl;
  });
}

function replaceExtension(fileName: string, nextExt: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  const stem = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  return `${stem}${nextExt}`;
}

/**
 * Compresses large JPEG/PNG/WebP images on the client side before uploading to CasaOS
 * `semua foto` archive. Animated GIFs, videos, and small files are uploaded untouched.
 */
export async function compressImageIfNeeded(
  file: File,
  options?: {
    maxDimension?: number;
    sizeThresholdBytes?: number;
    quality?: number;
  }
): Promise<CompressedImageResult> {
  const originalBytes = file.size;
  const maxDim = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const threshold = options?.sizeThresholdBytes ?? DEFAULT_SIZE_THRESHOLD;
  const quality = options?.quality ?? DEFAULT_QUALITY;

  const isCompressibleImage =
    file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp';

  if (!isCompressibleImage || file.size <= threshold) {
    return {
      blob: file,
      fileName: file.name,
      originalBytes,
      finalBytes: originalBytes,
      compressed: false,
    };
  }

  try {
    const img = await loadImageElement(file);
    let targetW = img.naturalWidth || img.width;
    let targetH = img.naturalHeight || img.height;
    if (!targetW || !targetH) {
      return {
        blob: file,
        fileName: file.name,
        originalBytes,
        finalBytes: originalBytes,
        compressed: false,
      };
    }

    if (targetW > maxDim || targetH > maxDim) {
      const ratio = Math.min(maxDim / targetW, maxDim / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        blob: file,
        fileName: file.name,
        originalBytes,
        finalBytes: originalBytes,
        compressed: false,
      };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Keep PNG as JPEG only if no obvious transparency need; WebP provides great savings
    const outputMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const nextExt = outputMime === 'image/webp' ? '.webp' : '.jpg';

    const encodedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), outputMime, quality);
    });

    if (!encodedBlob || encodedBlob.size >= originalBytes * 0.95) {
      return {
        blob: file,
        fileName: file.name,
        originalBytes,
        finalBytes: originalBytes,
        compressed: false,
      };
    }

    return {
      blob: encodedBlob,
      fileName: replaceExtension(file.name, nextExt),
      originalBytes,
      finalBytes: encodedBlob.size,
      compressed: true,
    };
  } catch {
    return {
      blob: file,
      fileName: file.name,
      originalBytes,
      finalBytes: originalBytes,
      compressed: false,
    };
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
