export const MAX_PHOTO_BYTES = 195000; // Strictly under 200 KB (base64 data URL length)

function loadImageFromSrc(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image could not be decoded.'));
    img.src = src;
  });
}

function encodeCanvas(img, maxDim, quality, mimeType) {
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(mimeType, quality);
}

/**
 * Compress a File/Blob or existing data URL to a data URL strictly < 200 KB.
 * Returns { dataUrl, mimeType, sizeBytes }.
 */
export async function compressPhoto(source, maxBytes = MAX_PHOTO_BYTES) {
  let objectUrl = null;
  let src;
  if (typeof source === 'string') {
    if (!source.startsWith('data:image/')) {
      throw new Error('Only image data URLs are allowed.');
    }
    src = source;
  } else if (source instanceof Blob) {
    if (source.type && !source.type.startsWith('image/')) {
      throw new Error('Please choose an image file.');
    }
    objectUrl = URL.createObjectURL(source);
    src = objectUrl;
  } else {
    throw new Error('Invalid photo source.');
  }

  try {
    const img = await loadImageFromSrc(src);
    const mimeType = 'image/jpeg';
    const dimSteps = [1200, 1024, 860, 720, 600, 480, 360, 280];
    const qualitySteps = [0.8, 0.72, 0.64, 0.56, 0.48, 0.4, 0.34];

    for (const dim of dimSteps) {
      for (const quality of qualitySteps) {
        const dataUrl = encodeCanvas(img, dim, quality, mimeType);
        if (dataUrl.length <= maxBytes) {
          return { dataUrl, mimeType, sizeBytes: dataUrl.length };
        }
      }
    }

    throw new Error('Could not compress this image under 200 KB. Please choose a smaller photo.');
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
