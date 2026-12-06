/**
 * Pure math helpers for multi-face & continuous wrap podium textures.
 * Environment-agnostic (works in Node.js unit tests & Browser).
 */

export const BOX_FACE_KEYS = ['top', 'front', 'right', 'back', 'left'];

export const BOX_FACE_META = {
  top: { key: 'top', label: 'ด้านบน', materialIndex: 2 },
  front: { key: 'front', label: 'ด้านหน้า', materialIndex: 4 },
  right: { key: 'right', label: 'ด้านขวา', materialIndex: 0 },
  back: { key: 'back', label: 'ด้านหลัง', materialIndex: 5 },
  left: { key: 'left', label: 'ด้านซ้าย', materialIndex: 1 },
};

/**
 * Computes contiguous normalized horizontal UV slices [u0, u1] across the 4 side faces
 * of a Three.js BoxGeometry so a panoramic strip wraps seamlessly corner-to-corner.
 *
 * Three.js BoxGeometry outside-viewing UV order (u=0 left -> u=1 right on each face):
 *   front (+Z) -> right (+X) -> back (-Z) -> left (-X) -> front (+Z)
 */
export function computeBoxContinuousSlices(widthM, depthM, startFace = 'front') {
  const safeW = Math.max(0.01, Number(widthM) || 0.6);
  const safeD = Math.max(0.01, Number(depthM) || 0.6);
  const perimeterM = 2 * (safeW + safeD);

  const entries =
    startFace === 'left'
      ? [
          ['left', safeD],
          ['front', safeW],
          ['right', safeD],
          ['back', safeW],
        ]
      : [
          ['front', safeW],
          ['right', safeD],
          ['back', safeW],
          ['left', safeD],
        ];

  let acc = 0;
  const order = [];
  const slices = {};

  entries.forEach(([key, physW], idx) => {
    const u0 = idx === 0 ? 0 : acc / perimeterM;
    acc += physW;
    const u1 = idx === entries.length - 1 ? 1 : acc / perimeterM;
    order.push(key);
    slices[key] = { u0, u1, physW };
  });

  return { perimeterM, order, slices };
}

/**
 * Computes source & destination rectangles for Canvas 2D drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh).
 * Supports 'cover' (aspect-preserving centered crop), 'contain' (aspect-preserving centered fit),
 * and 'stretch' (fill target directly).
 */
export function computeImageDrawRect(imgW, imgH, targetW, targetH, fit = 'cover') {
  const safeImgW = Math.max(1, Number(imgW) || 1);
  const safeImgH = Math.max(1, Number(imgH) || 1);
  const safeTargetW = Math.max(1, Number(targetW) || 1);
  const safeTargetH = Math.max(1, Number(targetH) || 1);

  if (fit === 'stretch') {
    return {
      sx: 0,
      sy: 0,
      sw: safeImgW,
      sh: safeImgH,
      dx: 0,
      dy: 0,
      dw: safeTargetW,
      dh: safeTargetH,
    };
  }

  const imgAspect = safeImgW / safeImgH;
  const targetAspect = safeTargetW / safeTargetH;

  if (fit === 'contain') {
    let dw = safeTargetW;
    let dh = safeTargetH;
    let dx = 0;
    let dy = 0;

    if (imgAspect > targetAspect) {
      dw = safeTargetW;
      dh = safeTargetW / imgAspect;
      dy = (safeTargetH - dh) / 2;
    } else {
      dh = safeTargetH;
      dw = safeTargetH * imgAspect;
      dx = (safeTargetW - dw) / 2;
    }

    return {
      sx: 0,
      sy: 0,
      sw: safeImgW,
      sh: safeImgH,
      dx,
      dy,
      dw,
      dh,
    };
  }

  // Default: 'cover' — centered crop of source matching targetAspect onto full target
  let sx = 0;
  let sy = 0;
  let sw = safeImgW;
  let sh = safeImgH;

  if (imgAspect > targetAspect) {
    sh = safeImgH;
    sw = safeImgH * targetAspect;
    sx = (safeImgW - sw) / 2;
  } else {
    sw = safeImgW;
    sh = safeImgW / targetAspect;
    sy = (safeImgH - sh) / 2;
  }

  return {
    sx,
    sy,
    sw,
    sh,
    dx: 0,
    dy: 0,
    dw: safeTargetW,
    dh: safeTargetH,
  };
}
