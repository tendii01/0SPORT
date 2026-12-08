/**
 * 瀏覽器端圖片自動壓縮工具（Canvas API，零外部套件）
 * 將手機拍攝的 5~12 MB 賽事照片或成績證明，自動縮放並壓縮至約 120~250 KB 的 JPEG，
 * 讓 1 GB 免費空間可輕鬆存放數千張賽事精彩紀錄。
 */

export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

export async function compressRaceImage(
  inputFile: File,
  options?: {
    maxDimension?: number;
    quality?: number;
  }
): Promise<CompressedImageResult> {
  const maxDimension = options?.maxDimension ?? 1600;
  const quality = options?.quality ?? 0.78;

  if (!inputFile.type.startsWith('image/')) {
    throw new Error('請選擇圖片檔案（JPG、PNG 或 WebP）');
  }

  const objectUrl = URL.createObjectURL(inputFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('無法讀取此圖片檔案，請改選 JPG 或 PNG'));
      image.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('圖片尺寸異常，請重新選擇');
    }

    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('瀏覽器不支援圖片壓縮，請更新瀏覽器後再試');
    }

    // 填白底避免透明 PNG 轉 JPEG 變黑背景
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('圖片壓縮失敗，請稍後再試'));
        },
        'image/jpeg',
        quality
      );
    });

    const baseName = inputFile.name.replace(/\.[^.]+$/, '') || 'race-photo';
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes: inputFile.size,
      compressedBytes: compressedFile.size,
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
