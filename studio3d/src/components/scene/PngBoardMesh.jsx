import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import {
  BOARD_MATERIALS,
  cmToM,
  degToRad,
  wattsToIntensity,
} from '../../constants/studioCatalog.js';
import { buildExtrudedBoardGeometry } from '../../engine/pngContourTracer.js';
import { getPlaceholderBoardTexture } from '../../engine/banknoteTextures.js';
import { createBledOpaqueTextureCanvas, retraceDataUrlContours } from '../../utils/imageProcessor.js';

/**
 * Generates a smooth, high-resolution grayscale alphaMap (black=transparent, white=opaque)
 * shaped like a soft blurred board halo so backlit LEDs glow smoothly with zero pixelation.
 * Note: Three.js alphaMap reads RGB luminance (green channel), NOT canvas alpha!
 */
function createBacklitGlowTexture() {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Solid black base (alphaMap = 0)
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Smooth multi-pass feathered rounded-rect glow in true grayscale
  ctx.save();
  ctx.filter = 'blur(42px)';
  ctx.fillStyle = '#ffffff';
  const pad = Math.round(size * 0.14);
  const w = size - pad * 2;
  const h = size - pad * 2;
  const r = 36;
  ctx.beginPath();
  ctx.moveTo(pad + r, pad);
  ctx.arcTo(pad + w, pad, pad + w, pad + h, r);
  ctx.arcTo(pad + w, pad + h, pad, pad + h, r);
  ctx.arcTo(pad, pad + h, pad, pad, r);
  ctx.arcTo(pad, pad, pad + w, pad, r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Soft outer radial feather safety fade to guarantee 0 along all 4 outer borders
  ctx.globalCompositeOperation = 'multiply';
  const edgeGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.24,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  edgeGrad.addColorStop(0, '#ffffff');
  edgeGrad.addColorStop(0.72, '#d8d8d8');
  edgeGrad.addColorStop(0.92, '#404040');
  edgeGrad.addColorStop(1, '#000000');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Renders realistic behind-board or under-board support stands.
 */
function BoardStand({ standType, widthM, heightM, thicknessM, easelLedgeY, easelTiltRad }) {
  const rearZ = -thicknessM / 2;

  if (!standType || standType === 'none' || standType === 'fold_stand') {
    return null;
  }

  if (standType === 'wood_easel') {
    const woodColor = '#b4814e';
    const woodDark = '#8d5f35';
    const apexY = easelLedgeY + heightM + 0.14;
    const baseHalfW = Math.max(0.24, widthM * 0.62);
    const frontLegLen = Math.hypot(apexY, baseHalfW);
    const splayAngle = Math.atan2(baseHalfW, apexY);
    const legThick = 0.024;
    const ledgeW = Math.max(widthM + 0.08, 0.44);

    // Exact top hinge point on the rear of the tilted front A-frame apex
    const hingeLocalY = apexY - 0.04;
    const hingeLocalZ = -0.024;
    const apexWorldY = hingeLocalY * Math.cos(easelTiltRad) - hingeLocalZ * Math.sin(easelTiltRad);
    const apexWorldZ = hingeLocalY * Math.sin(easelTiltRad) + hingeLocalZ * Math.cos(easelTiltRad);
    const rearFootZ = apexWorldZ - Math.max(0.42, apexY * 0.34);
    const rearDy = apexWorldY;
    const rearDz = apexWorldZ - rearFootZ;
    const rearLegLen = Math.hypot(rearDy, rearDz);
    const rearTilt = Math.atan2(rearDz, rearDy);

    return (
      <group>
        {/* Front tilted A-frame assembly */}
        <group rotation={[easelTiltRad, 0, 0]}>
          {/* Left front leg */}
          <mesh
            position={[-baseHalfW * 0.5, apexY * 0.5, -0.015]}
            rotation={[0, 0, -splayAngle]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[legThick, frontLegLen, legThick]} />
            <meshStandardMaterial color={woodColor} roughness={0.7} metalness={0.03} />
          </mesh>
          {/* Right front leg */}
          <mesh
            position={[baseHalfW * 0.5, apexY * 0.5, -0.015]}
            rotation={[0, 0, splayAngle]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[legThick, frontLegLen, legThick]} />
            <meshStandardMaterial color={woodColor} roughness={0.7} metalness={0.03} />
          </mesh>
          {/* Center vertical mast */}
          <mesh position={[0, apexY * 0.56, -0.022]} castShadow>
            <boxGeometry args={[legThick * 0.9, apexY * 0.82, legThick * 0.85]} />
            <meshStandardMaterial color={woodDark} roughness={0.72} metalness={0.03} />
          </mesh>
          {/* Horizontal tray ledge holding the board */}
          <mesh position={[0, easelLedgeY - 0.014, 0.016]} castShadow receiveShadow>
            <boxGeometry args={[ledgeW, 0.026, 0.052]} />
            <meshStandardMaterial color={woodColor} roughness={0.68} metalness={0.03} />
          </mesh>
          {/* Front retaining lip on the tray */}
          <mesh position={[0, easelLedgeY + 0.004, 0.04]} castShadow>
            <boxGeometry args={[ledgeW, 0.022, 0.008]} />
            <meshStandardMaterial color={woodDark} roughness={0.7} metalness={0.03} />
          </mesh>
          {/* Lower structural crossbar */}
          <mesh position={[0, easelLedgeY * 0.42, -0.016]} castShadow>
            <boxGeometry args={[baseHalfW * 1.45, 0.022, 0.018]} />
            <meshStandardMaterial color={woodDark} roughness={0.72} metalness={0.03} />
          </mesh>
          {/* Top clamp block */}
          <mesh position={[0, easelLedgeY + heightM + 0.02, 0.002]} castShadow>
            <boxGeometry args={[0.055, 0.036, 0.036]} />
            <meshStandardMaterial color={woodDark} roughness={0.68} metalness={0.04} />
          </mesh>
        </group>

        {/* Rear hinged support leg: top meets rear apex, bottom rests on floor Y = 0 at rearFootZ < 0 */}
        <mesh
          position={[0, apexWorldY * 0.5, (apexWorldZ + rearFootZ) * 0.5]}
          rotation={[rearTilt, 0, 0]}
          castShadow
        >
          <boxGeometry args={[legThick, rearLegLen, legThick]} />
          <meshStandardMaterial color={woodDark} roughness={0.72} metalness={0.03} />
        </mesh>
      </group>
    );
  }

  if (standType === 'metal_frame' || standType === 'spacer_struts') {
    const steelColor = '#25272d';
    const count = widthM < 0.7 ? 1 : widthM < 2.2 ? 2 : Math.min(5, Math.round(widthM / 1.05) + 1);
    const spanW = widthM < 0.7 ? 0 : Math.max(0, Math.min(widthM * 0.82, widthM - 0.16));
    const postH = Math.max(0.35, heightM * 0.84);
    const footDepth = Math.min(0.46, Math.max(0.24, heightM * 0.24));
    const postXs = Array.from({ length: count }, (_, i) =>
      count === 1 ? 0 : -spanW / 2 + (spanW * i) / (count - 1)
    );

    return (
      <group position={[0, 0, rearZ - 0.015]}>
        {postXs.map((xPos, idx) => (
          <group key={idx} position={[xPos, 0, 0]}>
            {/* Vertical square steel post */}
            <mesh position={[0, postH * 0.5, 0]} castShadow>
              <boxGeometry args={[0.024, postH, 0.024]} />
              <meshStandardMaterial color={steelColor} roughness={0.38} metalness={0.68} />
            </mesh>
            {/* Flat steel floor stabilizer foot extending backward behind board */}
            <mesh position={[0, 0.007, -footDepth * 0.5 + 0.012]} castShadow receiveShadow>
              <boxGeometry args={[0.048, 0.014, footDepth]} />
              <meshStandardMaterial color={steelColor} roughness={0.4} metalness={0.65} />
            </mesh>
          </group>
        ))}
        {/* Two horizontal steel connecting bars */}
        {count > 1 && (
          <>
            <mesh position={[0, postH * 0.2, 0]} castShadow>
              <boxGeometry args={[spanW + 0.024, 0.02, 0.02]} />
              <meshStandardMaterial color={steelColor} roughness={0.38} metalness={0.68} />
            </mesh>
            <mesh position={[0, postH * 0.76, 0]} castShadow>
              <boxGeometry args={[spanW + 0.024, 0.02, 0.02]} />
              <meshStandardMaterial color={steelColor} roughness={0.38} metalness={0.68} />
            </mesh>
          </>
        )}
      </group>
    );
  }

  if (standType === 'cake_stick') {
    const liftY = Math.min(0.075, Math.max(0.035, heightM * 0.25));
    const stickTotalH = liftY + heightM * 0.5 + 0.03;
    const stickOffset = widthM > 0.14 ? Math.min(0.065, widthM * 0.24) : 0;
    const stickXs = stickOffset > 0 ? [-stickOffset, stickOffset] : [0];

    return (
      <group position={[0, 0, rearZ - 0.003]}>
        {stickXs.map((xPos, idx) => (
          <mesh key={idx} position={[xPos, stickTotalH * 0.5 - 0.03, 0]} castShadow>
            <cylinderGeometry args={[0.0024, 0.0024, stickTotalH, 10]} />
            <meshStandardMaterial
              color="#f8fafc"
              roughness={0.22}
              metalness={0.05}
              transparent
              opacity={0.92}
            />
          </mesh>
        ))}
      </group>
    );
  }

  return null;
}

export default function PngBoardMesh({ obj, isSelected, onSelect, registerGroupRef }) {
  const { props = {} } = obj;
  const pos = obj.positionCm || [0, 0, 0];
  const rot = obj.rotationDeg || [0, 0, 0];

  const widthM = Math.max(0.02, cmToM(props.widthCm || 100));
  const heightM = Math.max(0.02, cmToM(props.heightCm || 190));
  const thicknessM = Math.max(0.002, (Number(props.thicknessMm) || 10) / 1000);

  const matSpec = BOARD_MATERIALS[props.materialType || 'foam'] || BOARD_MATERIALS.foam;
  const edgeColor = props.edgeColor || matSpec.defaultEdgeColor || '#f8fafc';
  const backColor = props.backColor || '#1e1b24';
  const standType = props.standType || 'none';

  const isPlaceholder = Boolean(props.isPlaceholder) || !props.asset?.dataUrl;
  const assetDataUrl = !isPlaceholder ? props.asset?.dataUrl : null;
  const backAssetDataUrl = props.backAsset?.dataUrl || null;
  const needsContourUpgrade =
    !isPlaceholder && Boolean(assetDataUrl) && props.asset?.contourVersion !== 3;

  // Auto-retrace legacy v1/v2 saved boards using the v3 high-precision contour tracer
  const [upgradedContours, setUpgradedContours] = useState(null);

  useEffect(() => {
    if (!needsContourUpgrade) {
      setUpgradedContours(null);
      return undefined;
    }

    let cancelled = false;
    setUpgradedContours(null);

    retraceDataUrlContours(assetDataUrl)
      .then((result) => {
        if (!cancelled && result?.outerPolygons?.length) {
          setUpgradedContours(result);
        }
      })
      .catch(() => {
        // Keep existing stored contours if retrace fails
      });

    return () => {
      cancelled = true;
    };
  }, [needsContourUpgrade, assetDataUrl]);

  const outerPolygons = upgradedContours?.outerPolygons || props.asset?.outerPolygons;
  const holePolygons = upgradedContours?.holePolygons ?? props.asset?.holePolygons;

  // Lift & tilt calculations for easel and cake stick stands
  const easelLedgeY = standType === 'wood_easel' ? Math.min(0.86, Math.max(0.56, heightM * 1.18)) : 0;
  const easelTiltRad = standType === 'wood_easel' ? -0.14 : 0;
  const cakeStickLiftY = standType === 'cake_stick' ? Math.min(0.075, Math.max(0.035, heightM * 0.25)) : 0;

  // Load real PNG texture when assetDataUrl is present
  const [pngTexture, setPngTexture] = useState(null);
  const [backPngTexture, setBackPngTexture] = useState(null);

  // Resolve 3 back-side modes ('solid' | 'same_front' | 'custom') and horizontal flip
  const effectiveBackMode = props.backMode || (props.backAsset?.dataUrl ? 'custom' : 'solid');
  const backFlipX = Boolean(props.backFlipX);
  const activeBackTexBase =
    effectiveBackMode === 'same_front'
      ? pngTexture
      : effectiveBackMode === 'custom'
        ? backPngTexture
        : null;
  const shouldFlipBackU =
    effectiveBackMode === 'same_front'
      ? !backFlipX
      : effectiveBackMode === 'custom'
        ? backFlipX
        : false;

  const backTextureEntry = useMemo(() => {
    if (!activeBackTexBase) return { texture: null, owned: false };
    if (!shouldFlipBackU) return { texture: activeBackTexBase, owned: false };
    const cloned = activeBackTexBase.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.repeat.set(-1, 1);
    cloned.offset.set(1, 0);
    cloned.needsUpdate = true;
    return { texture: cloned, owned: true };
  }, [activeBackTexBase, shouldFlipBackU]);

  const resolvedBackTexture = backTextureEntry.texture;

  useEffect(() => {
    return () => {
      if (backTextureEntry.owned && backTextureEntry.texture) {
        backTextureEntry.texture.dispose();
      }
    };
  }, [backTextureEntry]);

  // Color-bled opaque front texture for non-clear die-cut boards (eliminates edge slits & halos)
  const bledFrontTextureEntry = useMemo(() => {
    if (isPlaceholder || !pngTexture?.image || matSpec.transparent) {
      return { texture: null, canvas: null };
    }
    const canvas = createBledOpaqueTextureCanvas(pngTexture.image, edgeColor);
    if (!canvas) return { texture: null, canvas: null };
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return { texture: tex, canvas };
  }, [isPlaceholder, pngTexture, matSpec.transparent, edgeColor]);

  const bledFrontTexture = bledFrontTextureEntry.texture;

  useEffect(() => {
    return () => {
      if (bledFrontTextureEntry.texture) {
        bledFrontTextureEntry.texture.dispose();
      }
      if (bledFrontTextureEntry.canvas) {
        bledFrontTextureEntry.canvas.width = 0;
        bledFrontTextureEntry.canvas.height = 0;
      }
    };
  }, [bledFrontTextureEntry]);

  // Color-bled opaque back texture for non-clear 2-sided die-cut boards
  const bledBackTextureEntry = useMemo(() => {
    if (!activeBackTexBase?.image || matSpec.transparent) {
      return { texture: null, canvas: null };
    }
    const canvas = createBledOpaqueTextureCanvas(activeBackTexBase.image, edgeColor);
    if (!canvas) return { texture: null, canvas: null };
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    if (shouldFlipBackU) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.set(-1, 1);
      tex.offset.set(1, 0);
    }
    tex.needsUpdate = true;
    return { texture: tex, canvas };
  }, [activeBackTexBase, matSpec.transparent, edgeColor, shouldFlipBackU]);

  const bledBackTexture = bledBackTextureEntry.texture;

  useEffect(() => {
    return () => {
      if (bledBackTextureEntry.texture) {
        bledBackTextureEntry.texture.dispose();
      }
      if (bledBackTextureEntry.canvas) {
        bledBackTextureEntry.canvas.width = 0;
        bledBackTextureEntry.canvas.height = 0;
      }
    };
  }, [bledBackTextureEntry]);

  useEffect(() => {
    if (!backAssetDataUrl) {
      setBackPngTexture(null);
      return undefined;
    }

    let cancelled = false;
    let loadedRef = null;
    const loader = new THREE.TextureLoader();

    loader.load(
      backAssetDataUrl,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        loadedRef = tex;
        setBackPngTexture(tex);
      },
      undefined,
      () => {
        if (!cancelled) setBackPngTexture(null);
      }
    );

    return () => {
      cancelled = true;
      if (loadedRef) {
        loadedRef.dispose();
      }
    };
  }, [backAssetDataUrl]);

  useEffect(() => {
    if (!assetDataUrl) {
      setPngTexture(null);
      return undefined;
    }

    let cancelled = false;
    let loadedRef = null;
    const loader = new THREE.TextureLoader();

    loader.load(
      assetDataUrl,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        loadedRef = tex;
        setPngTexture(tex);
      },
      undefined,
      () => {
        if (!cancelled) setPngTexture(null);
      }
    );

    return () => {
      cancelled = true;
      if (loadedRef) {
        loadedRef.dispose();
      }
    };
  }, [assetDataUrl]);

  // Placeholder canvas texture
  const placeholderTexture = useMemo(() => {
    if (!isPlaceholder) return null;
    return getPlaceholderBoardTexture(
      props.placeholderLabel || obj.name || 'อัปโหลดรูป PNG',
      props.placeholderColor || '#3a2230',
      edgeColor,
      props.widthCm || 100,
      props.heightCm || 190
    );
  }, [isPlaceholder, props.placeholderLabel, obj.name, props.placeholderColor, edgeColor, props.widthCm, props.heightCm]);

  // Die-cut extruded 3D geometry from traced PNG contours
  const dieCutGeometry = useMemo(() => {
    if (isPlaceholder || !Array.isArray(outerPolygons) || outerPolygons.length === 0) {
      return null;
    }
    try {
      const geo = buildExtrudedBoardGeometry(
        outerPolygons,
        Array.isArray(holePolygons) ? holePolygons : [],
        widthM,
        heightM,
        thicknessM
      );
      if (geo) {
        geo.computeBoundingBox();
      }
      return geo;
    } catch {
      return null;
    }
  }, [isPlaceholder, outerPolygons, holePolygons, widthM, heightM, thicknessM]);

  useEffect(() => {
    return () => {
      if (dieCutGeometry) dieCutGeometry.dispose();
    };
  }, [dieCutGeometry]);

  // Placeholder crisp box geometry (base at Y = 0, centered on X and Z)
  const placeholderBoxGeo = useMemo(() => {
    const geo = new THREE.BoxGeometry(widthM, heightM, thicknessM);
    geo.translate(0, heightM / 2, 0);
    return geo;
  }, [widthM, heightM, thicknessM]);

  useEffect(() => {
    return () => {
      placeholderBoxGeo.dispose();
    };
  }, [placeholderBoxGeo]);

  // Materials for placeholder box [right, left, top, bottom, front, back]
  const placeholderMaterials = useMemo(() => {
    if (!isPlaceholder) return null;
    const isClear = Boolean(matSpec.transparent);
    const opacity = matSpec.opacity ?? 1;

    const edgeMat = new THREE.MeshStandardMaterial({
      color: edgeColor,
      roughness: matSpec.roughness,
      metalness: matSpec.metalness,
      transparent: isClear,
      opacity,
    });
    const frontMat = new THREE.MeshStandardMaterial({
      map: placeholderTexture || null,
      color: placeholderTexture ? '#ffffff' : props.placeholderColor || '#3a2230',
      roughness: matSpec.roughness,
      metalness: matSpec.metalness,
      transparent: isClear,
      opacity,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: resolvedBackTexture || null,
      color: resolvedBackTexture ? '#ffffff' : backColor,
      roughness: Math.min(0.9, matSpec.roughness + 0.08),
      metalness: matSpec.metalness,
      transparent: isClear,
      alphaTest: resolvedBackTexture ? (isClear ? 0.2 : 0.35) : 0,
      depthWrite: !isClear,
      opacity,
      side: THREE.FrontSide,
    });
    return {
      list: [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat],
      unique: [edgeMat, frontMat, backMat],
    };
  }, [isPlaceholder, edgeColor, backColor, props.placeholderColor, placeholderTexture, resolvedBackTexture, matSpec]);

  useEffect(() => {
    return () => {
      if (placeholderMaterials) {
        placeholderMaterials.unique.forEach((m) => m.dispose());
      }
    };
  }, [placeholderMaterials]);

  // Materials for die-cut extruded PNG mesh: [0: frontMat, 1: edgeMat, 2: backMat]
  // Front shows PNG artwork ONLY; Back shows solid backColor, mirrored front, or custom back PNG!
  const dieCutMaterials = useMemo(() => {
    if (isPlaceholder || !pngTexture) return null;
    const isClear = Boolean(matSpec.transparent);
    const opacity = matSpec.opacity ?? 1;
    const effectiveFrontMap = !isClear ? bledFrontTexture || pngTexture : pngTexture;
    const effectiveBackMap = !isClear
      ? bledBackTexture || resolvedBackTexture
      : resolvedBackTexture;

    const frontMat = new THREE.MeshStandardMaterial({
      map: effectiveFrontMap,
      transparent: isClear,
      alphaTest: isClear ? 0.2 : 0,
      depthWrite: !isClear,
      opacity,
      roughness: matSpec.roughness,
      metalness: matSpec.metalness,
      side: THREE.FrontSide,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: edgeColor,
      roughness: matSpec.roughness,
      metalness: matSpec.metalness,
      transparent: isClear,
      depthWrite: !isClear,
      opacity,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: effectiveBackMap || null,
      color: effectiveBackMap ? '#ffffff' : backColor,
      transparent: isClear,
      alphaTest: isClear ? (effectiveBackMap ? 0.2 : 0) : 0,
      depthWrite: !isClear,
      opacity,
      roughness: Math.min(0.9, matSpec.roughness + 0.08),
      metalness: matSpec.metalness,
      side: THREE.FrontSide,
    });
    return [frontMat, edgeMat, backMat];
  }, [
    isPlaceholder,
    pngTexture,
    bledFrontTexture,
    bledBackTexture,
    resolvedBackTexture,
    edgeColor,
    backColor,
    matSpec,
  ]);

  useEffect(() => {
    return () => {
      if (dieCutMaterials) {
        dieCutMaterials.forEach((m) => m.dispose());
      }
    };
  }, [dieCutMaterials]);

  // Backlit LED soft halo texture
  const backlitEnabled = Boolean(props.backlitLed?.enabled);
  const backlitColor = props.backlitLed?.color || '#ffbf80';
  const backlitIntensity =
    props.backlitLed?.watts != null &&
    Number.isFinite(Number(props.backlitLed.watts)) &&
    Number(props.backlitLed.watts) > 0
      ? wattsToIntensity(Number(props.backlitLed.watts), 'backlit_led')
      : Number(props.backlitLed?.intensity ?? 1.2);

  const glowTexture = useMemo(() => {
    if (!backlitEnabled) return null;
    return createBacklitGlowTexture();
  }, [backlitEnabled]);

  useEffect(() => {
    return () => {
      if (glowTexture) glowTexture.dispose();
    };
  }, [glowTexture]);

  // Determine rear Z position for backlit LED
  const rearFaceZ = useMemo(() => {
    if (dieCutGeometry?.boundingBox) {
      return dieCutGeometry.boundingBox.min.z;
    }
    return -thicknessM / 2;
  }, [dieCutGeometry, thicknessM]);

  // Board transform wrapper when elevated by wood_easel or cake_stick
  const boardPosition =
    standType === 'wood_easel'
      ? [0, easelLedgeY, 0.015]
      : standType === 'cake_stick'
        ? [0, cakeStickLiftY, 0]
        : [0, 0, 0];

  const boardRotation = standType === 'wood_easel' ? [easelTiltRad, 0, 0] : [0, 0, 0];

  return (
    <group
      ref={(node) => registerGroupRef?.(obj.id, node)}
      name={obj.id}
      position={[cmToM(pos[0]), cmToM(pos[1]), cmToM(pos[2])]}
      rotation={[degToRad(rot[0]), degToRad(rot[1]), degToRad(rot[2])]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(obj.id);
      }}
    >
      {/* Main board panel (elevated/tilted if mounted on easel or cake sticks) */}
      <group position={boardPosition} rotation={boardRotation}>
        {isPlaceholder && placeholderMaterials ? (
          <mesh
            geometry={placeholderBoxGeo}
            material={placeholderMaterials.list}
            castShadow
            receiveShadow
          />
        ) : dieCutGeometry && dieCutMaterials ? (
          <mesh
            geometry={dieCutGeometry}
            material={dieCutMaterials}
            castShadow
            receiveShadow
          />
        ) : pngTexture ? (
          /* Fallback front + back planes (FrontSide only) so front image never bleeds through */
          <group>
            <mesh position={[0, heightM / 2, thicknessM / 2]} castShadow receiveShadow>
              <planeGeometry args={[widthM, heightM]} />
              <meshStandardMaterial
                map={pngTexture}
                transparent={Boolean(matSpec.transparent)}
                alphaTest={matSpec.transparent ? 0.2 : 0.35}
                depthWrite={!matSpec.transparent}
                opacity={matSpec.opacity ?? 1}
                roughness={matSpec.roughness}
                metalness={matSpec.metalness}
                side={THREE.FrontSide}
              />
            </mesh>
            <mesh
              position={[0, heightM / 2, -thicknessM / 2]}
              rotation={[0, Math.PI, 0]}
              castShadow
              receiveShadow
            >
              <planeGeometry args={[widthM, heightM]} />
              <meshStandardMaterial
                map={resolvedBackTexture || null}
                color={resolvedBackTexture ? '#ffffff' : backColor}
                transparent={Boolean(matSpec.transparent)}
                alphaTest={resolvedBackTexture ? (matSpec.transparent ? 0.2 : 0.35) : 0}
                depthWrite={!matSpec.transparent}
                opacity={matSpec.opacity ?? 1}
                roughness={Math.min(0.9, matSpec.roughness + 0.08)}
                metalness={matSpec.metalness}
                side={THREE.FrontSide}
              />
            </mesh>
          </group>
        ) : (
          <mesh geometry={placeholderBoxGeo} castShadow receiveShadow>
            <meshStandardMaterial color={edgeColor} roughness={0.7} />
          </mesh>
        )}

        {/* Backlit LED rim glow halo + subtle rear point light */}
        {backlitEnabled && (
          <group position={[0, heightM * 0.5, rearFaceZ - 0.02]}>
            <mesh raycast={() => null}>
              <planeGeometry args={[widthM * 1.24, heightM * 1.24]} />
              <meshBasicMaterial
                color={backlitColor}
                alphaMap={glowTexture || undefined}
                transparent
                opacity={Math.min(0.42, 0.16 + backlitIntensity * 0.14)}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <pointLight
              position={[0, 0, -0.22]}
              color={backlitColor}
              intensity={backlitIntensity * 1.35}
              distance={Math.max(2.4, widthM * 1.2)}
              decay={1.5}
            />
          </group>
        )}
      </group>

      {/* Stand behind / beneath board */}
      <BoardStand
        standType={standType}
        widthM={widthM}
        heightM={heightM}
        thicknessM={thicknessM}
        edgeColor={edgeColor}
        easelLedgeY={easelLedgeY}
        easelTiltRad={easelTiltRad}
      />

      {/* Subtle floor selection outline */}
      {isSelected && (
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry
            args={[
              Math.max(0.18, widthM * 0.52),
              Math.max(0.2, widthM * 0.52 + 0.018),
              36,
            ]}
          />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.8} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
