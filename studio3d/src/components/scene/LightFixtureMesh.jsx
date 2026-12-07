import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { cmToM, degToRad, wattsToIntensity } from '../../constants/studioCatalog.js';

/**
 * Generates a true grayscale (black=transparent, white=opaque) vertical fade alphaMap
 * for volumetric spotlight cone beams so beams dissolve smoothly without harsh edges.
 */
function createConeFadeTexture() {
  if (typeof document === 'undefined') return null;
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#c8c8c8');
  grad.addColorStop(0.18, '#8a8a8a');
  grad.addColorStop(0.55, '#2c2c2c');
  grad.addColorStop(0.85, '#0b0b0b');
  grad.addColorStop(1, '#000000');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export default function LightFixtureMesh({
  obj,
  isSelected,
  onSelect,
  registerGroupRef,
  canCastShadow = true,
}) {
  const { props = {} } = obj;
  const pos = obj.positionCm || [0, 0, 0];
  const rot = obj.rotationDeg || [0, 0, 0];

  const isEnabled = props.enabled !== false;
  const lightType = props.lightType || 'floor_uplight';
  const color = props.color || '#ffdfb3';
  const intensity =
    props.watts != null && Number.isFinite(Number(props.watts)) && Number(props.watts) > 0
      ? wattsToIntensity(Number(props.watts), lightType)
      : Math.max(0, Number(props.intensity ?? 1.6));
  const angleDeg = Math.min(75, Math.max(8, Number(props.angleDeg ?? 34)));
  const angleRad = degToRad(angleDeg);
  const distanceM = Math.max(1.0, cmToM(props.distanceCm ?? 450));
  const showCone = Boolean(props.showCone);
  const targetCm = props.targetCm || [0, 110, -40];

  const spotLightRef = useRef(null);
  const targetObj = useMemo(() => new THREE.Object3D(), []);

  // Compute local aim vector from lamp position to targetCm
  const aimData = useMemo(() => {
    const dx = cmToM((targetCm[0] ?? 0) - (pos[0] ?? 0));
    const dy = cmToM((targetCm[1] ?? 110) - (pos[1] ?? 0));
    const dz = cmToM((targetCm[2] ?? -40) - (pos[2] ?? 0));
    const vec = new THREE.Vector3(dx, dy, dz);
    if (vec.lengthSq() < 0.001) {
      vec.set(0, -2.2, -0.8);
    }
    const len = vec.length();
    const dir = vec.clone().normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    return { vec, len, quat };
  }, [pos, targetCm]);

  // Keep SpotLight target synced cleanly
  useEffect(() => {
    if (lightType !== 'overhead_spot' || !isEnabled) return;
    targetObj.position.copy(aimData.vec);
    targetObj.updateMatrixWorld();
    if (spotLightRef.current) {
      spotLightRef.current.target = targetObj;
    }
  }, [lightType, isEnabled, targetObj, aimData]);

  // Soft fade texture for volumetric light cone
  const coneFadeTex = useMemo(() => {
    if (!showCone) return null;
    return createConeFadeTexture();
  }, [showCone]);

  useEffect(() => {
    return () => {
      if (coneFadeTex) coneFadeTex.dispose();
    };
  }, [coneFadeTex]);

  const coneLen = Math.min(aimData.len * 0.94, Math.max(1.4, distanceM * 0.72));
  const coneBottomR = Math.min(2.6, Math.tan(angleRad) * coneLen * 0.82);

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
      {lightType === 'overhead_spot' && (
        <>
          {isEnabled && (
            <>
              <primitive object={targetObj} />
              <spotLight
                ref={spotLightRef}
                color={color}
                intensity={intensity * 4.8}
                distance={distanceM * 1.45}
                angle={angleRad}
                penumbra={0.68}
                decay={1.2}
                castShadow={Boolean(canCastShadow)}
                shadow-mapSize-width={512}
                shadow-mapSize-height={512}
                shadow-bias={-0.0004}
              />
            </>
          )}

          {/* Oriented studio lamp housing & optional volumetric beam */}
          <group quaternion={aimData.quat}>
            {/* Lamp mounting bracket bar */}
            <mesh position={[0, 0.09, 0]}>
              <boxGeometry args={[0.14, 0.016, 0.022]} />
              <meshStandardMaterial color="#1f2128" metalness={0.72} roughness={0.35} />
            </mesh>
            {/* Cylindrical anodized spotlight body */}
            <mesh position={[0, 0.01, 0]}>
              <cylinderGeometry args={[0.048, 0.058, 0.16, 20]} />
              <meshStandardMaterial color="#1d1f26" metalness={0.75} roughness={0.32} />
            </mesh>
            {/* Glowing studio lens */}
            <mesh position={[0, -0.071, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.05, 20]} />
              <meshStandardMaterial
                color={isEnabled ? color : '#2a2d35'}
                emissive={isEnabled ? color : '#000000'}
                emissiveIntensity={isEnabled ? Math.max(1.5, intensity * 0.9) : 0}
                toneMapped={!isEnabled}
              />
            </mesh>

            {/* Volumetric cone beam (non-clickable so objects behind stay selectable) */}
            {isEnabled && showCone && intensity > 0.05 && (
              <mesh position={[0, -0.075 - coneLen / 2, 0]} raycast={() => null}>
                <cylinderGeometry args={[0.052, coneBottomR, coneLen, 28, 1, true]} />
                <meshBasicMaterial
                  color={color}
                  alphaMap={coneFadeTex || undefined}
                  transparent
                  opacity={Math.min(0.12, 0.025 + intensity * 0.024)}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                  toneMapped={false}
                />
              </mesh>
            )}
          </group>

          {/* Selection highlight halo around overhead lamp */}
          {isSelected && (
            <mesh raycast={() => null}>
              <ringGeometry args={[0.11, 0.135, 28]} />
              <meshBasicMaterial
                color="#fbbf24"
                side={THREE.DoubleSide}
                transparent
                opacity={0.9}
                toneMapped={false}
              />
            </mesh>
          )}
        </>
      )}

      {lightType === 'floor_uplight' && (
        <>
          {/* Upward-casting warm studio point light */}
          {isEnabled && (
            <pointLight
              position={[0, 0.09, 0]}
              color={color}
              intensity={intensity * 1.65}
              distance={Math.max(2.6, distanceM)}
              decay={1.3}
            />
          )}

          {/* Sleek low-profile circular metal LED puck (Ø 11 cm × 3.5 cm) */}
          <mesh position={[0, 0.0175, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.055, 0.06, 0.035, 28]} />
            <meshStandardMaterial color="#1f2128" metalness={0.78} roughness={0.3} />
          </mesh>
          {/* Recessed warm glowing emissive LED lens */}
          <mesh position={[0, 0.0358, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.042, 24]} />
            <meshStandardMaterial
              color={isEnabled ? color : '#2a2d35'}
              emissive={isEnabled ? color : '#000000'}
              emissiveIntensity={isEnabled ? Math.max(1.8, intensity * 1.35) : 0}
              toneMapped={!isEnabled}
            />
          </mesh>

          {/* Optional subtle upward volumetric wash cone if showCone enabled */}
          {isEnabled && showCone && intensity > 0.05 && (
            <mesh position={[0, 0.04 + 0.55, 0]} raycast={() => null}>
              <cylinderGeometry args={[0.36, 0.044, 1.1, 24, 1, true]} />
              <meshBasicMaterial
                color={color}
                alphaMap={coneFadeTex || undefined}
                transparent
                opacity={Math.min(0.18, 0.04 + intensity * 0.04)}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
          )}

          {/* Selection ring */}
          {isSelected && (
            <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
              <ringGeometry args={[0.082, 0.1, 32]} />
              <meshBasicMaterial color="#fbbf24" transparent opacity={0.9} toneMapped={false} />
            </mesh>
          )}
        </>
      )}

      {lightType === 'point_glow' && (
        <>
          {isEnabled && (
            <pointLight
              color={color}
              intensity={intensity * 1.9}
              distance={Math.max(3.2, distanceM)}
              decay={1.3}
            />
          )}
          {/* Selectable glowing studio bulb handle */}
          <mesh>
            <sphereGeometry args={[0.055, 18, 18]} />
            <meshStandardMaterial
              color={isEnabled ? color : '#2a2d35'}
              emissive={isEnabled ? color : '#000000'}
              emissiveIntensity={isEnabled ? Math.max(1.5, intensity * 1.1) : 0}
              roughness={0.2}
              toneMapped={!isEnabled}
            />
          </mesh>
          {/* Thin wire ring handle */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.075, 0.004, 8, 24]} />
            <meshStandardMaterial
              color={isSelected ? '#fbbf24' : '#94a3b8'}
              metalness={0.6}
              roughness={0.35}
            />
          </mesh>
        </>
      )}
    </group>
  );
}
