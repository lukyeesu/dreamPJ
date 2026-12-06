import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * Pure WebGL pill label sprite (zero React DOM createRoot overhead, 0 React 19 unmount errors,
 * AND renders crisply inside exported 2K/4K PNG & 4-View showcase screenshots!).
 */
export default function StudioBadgeSprite({
  text,
  position = [0, 0, 0],
  variant = 'default', // 'default' | 'selected' | 'human'
  scaleHeight = 0.24,
}) {
  const spriteData = useMemo(() => {
    if (typeof document === 'undefined' || !text) return null;

    const fontSize = 38;
    const padX = 30;
    const padY = 14;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const font = `700 ${fontSize}px "IBM Plex Sans Thai", "Inter", system-ui, sans-serif`;
    ctx.font = font;
    const measured = ctx.measureText(String(text));
    const width = Math.max(120, Math.ceil(measured.width + padX * 2));
    const height = Math.ceil(fontSize + padY * 2 + 6);

    canvas.width = width;
    canvas.height = height;

    const r = height / 2;
    ctx.beginPath();
    ctx.moveTo(r, 2);
    ctx.arcTo(width - 2, 2, width - 2, height - 2, r - 2);
    ctx.arcTo(width - 2, height - 2, 2, height - 2, r - 2);
    ctx.arcTo(2, height - 2, 2, 2, r - 2);
    ctx.arcTo(2, 2, width - 2, 2, r - 2);
    ctx.closePath();

    if (variant === 'selected') {
      ctx.fillStyle = 'rgba(69, 26, 3, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
    } else if (variant === 'human') {
      ctx.fillStyle = 'rgba(20, 18, 28, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.65)';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = '#f5f3ff';
    } else {
      ctx.fillStyle = 'rgba(15, 13, 20, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(216, 178, 124, 0.72)';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
    }

    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(text), width / 2, height / 2 + 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    return {
      texture,
      aspect: width / height,
    };
  }, [text, variant]);

  useEffect(() => {
    return () => {
      if (spriteData?.texture) {
        spriteData.texture.dispose();
      }
    };
  }, [spriteData]);

  if (!spriteData) return null;

  return (
    <sprite
      position={position}
      scale={[scaleHeight * spriteData.aspect, scaleHeight, 1]}
      renderOrder={20}
      raycast={() => null}
    >
      <spriteMaterial
        map={spriteData.texture}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
        fog={false}
      />
    </sprite>
  );
}
