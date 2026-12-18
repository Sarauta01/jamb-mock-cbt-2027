/**
 * Compresses and center-crops a selected image file (e.g., an owner passport photo)
 * into a small 220x220 JPEG data URL safe for Firestore document storage.
 */
export async function compressPassportImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Selected image is too large (maximum 15 MB before compression).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const targetSize = 220;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas compression is unavailable.');
    }

    // Center-crop square so passport portrait fills nicely without distortion
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const side = Math.min(srcW, srcH);
    const sx = Math.max(0, (srcW - side) / 2);
    // Bias slightly upward so portrait heads are well framed
    const sy = Math.max(0, Math.min(srcH - side, (srcH - side) * 0.25));

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    let quality = 0.84;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 72000 && quality > 0.35) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (dataUrl.length > 78000) {
      throw new Error('Image could not be compressed small enough. Please choose a smaller photo.');
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
