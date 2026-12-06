/**
 * Optimizes oversized imported raster images (PNG/JPEG/WebP) in-memory using a local Canvas
 * so projects and Steam exports stay light and responsive on 2 GB RAM hardware.
 */
export async function optimizeImportedImageDataUrl(
  dataUrl: string,
  maxWidth = 1920,
  maxHeight = 1080,
): Promise<{ dataUrl: string; compressed: boolean; originalKb: number; finalKb: number }> {
  const originalKb = Math.max(1, Math.round(dataUrl.length / 1024));
  // Preserve tiny assets, SVGs, or animated GIFs untouched
  if (
    !dataUrl.startsWith('data:image/') ||
    dataUrl.startsWith('data:image/svg+xml') ||
    dataUrl.startsWith('data:image/gif') ||
    dataUrl.length < 180 * 1024 ||
    typeof document === 'undefined'
  ) {
    return { dataUrl, compressed: false, originalKb, finalKb: originalKb };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let targetW = img.naturalWidth || maxWidth;
        let targetH = img.naturalHeight || maxHeight;
        const scale = Math.min(1, maxWidth / targetW, maxHeight / targetH);
        targetW = Math.max(1, Math.round(targetW * scale));
        targetH = Math.max(1, Math.round(targetH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl, compressed: false, originalKb, finalKb: originalKb });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const webp = canvas.toDataURL('image/webp', 0.86);
        const candidate = webp.startsWith('data:image/webp') && webp.length < dataUrl.length
          ? webp
          : canvas.toDataURL('image/jpeg', 0.85);

        if (candidate.length < dataUrl.length * 0.94) {
          const finalKb = Math.max(1, Math.round(candidate.length / 1024));
          resolve({ dataUrl: candidate, compressed: true, originalKb, finalKb });
        } else {
          resolve({ dataUrl, compressed: false, originalKb, finalKb: originalKb });
        }
      } catch {
        resolve({ dataUrl, compressed: false, originalKb, finalKb: originalKb });
      }
    };
    img.onerror = () => resolve({ dataUrl, compressed: false, originalKb, finalKb: originalKb });
    img.src = dataUrl;
  });
}
