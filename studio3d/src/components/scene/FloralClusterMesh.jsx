import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { cmToM, degToRad } from '../../constants/studioCatalog.js';
import {
  generateFloralInstances,
  getFloralGeometries,
} from '../../engine/floralProcedural.js';
import {
  applyColorsToGlb,
  disposeObject3D,
  loadRecolorableGlb,
} from '../../engine/glbFloralLoader.js';

function InstancedBotanicalLayer({ geometry, items, roughness = 0.62, metalness = 0.02 }) {
  const meshRef = useRef(null);
  const count = items.length;
  const instArgs = useMemo(
    () => (geometry && count > 0 ? [geometry, undefined, count] : null),
    [geometry, count]
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || count === 0) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i += 1) {
      const item = items[i];
      dummy.position.set(item.position[0], item.position[1], item.position[2]);
      dummy.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
      dummy.scale.set(item.scale[0], item.scale[1], item.scale[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.set(item.colorHex || '#ffffff');
      mesh.setColorAt(i, color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [items, count, instArgs]);

  if (!instArgs) return null;

  return (
    <instancedMesh
      key={`${geometry.uuid}_${count}`}
      ref={meshRef}
      args={instArgs}
      castShadow
      receiveShadow
      frustumCulled={false}
    >
      {/* Pure white base color so per-instance instanceColor renders exact palette shades */}
      <meshStandardMaterial color="#ffffff" roughness={roughness} metalness={metalness} />
    </instancedMesh>
  );
}

/**
 * Fits a loaded GLB floral group neatly into target meters [widthM, heightM, depthM] grounded at Y=0.
 */
function fitGlbToBounds(group, widthM, heightM, depthM) {
  if (!group) return;
  group.position.set(0, 0, 0);
  group.scale.set(1, 1, 1);
  group.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scaleX = size.x > 1e-4 ? widthM / size.x : 1;
  const scaleY = size.y > 1e-4 ? heightM / size.y : 1;
  const scaleZ = size.z > 1e-4 ? depthM / size.z : 1;
  const uniformScale = Math.min(scaleX, scaleY, scaleZ);

  group.scale.setScalar(uniformScale);
  group.position.set(
    -center.x * uniformScale,
    -box.min.y * uniformScale,
    -center.z * uniformScale
  );
  group.updateMatrixWorld(true);
}

export default function FloralClusterMesh({ obj, isSelected, onSelect, registerGroupRef }) {
  const { props = {} } = obj;
  const pos = obj.positionCm || [0, 0, 0];
  const rot = obj.rotationDeg || [0, 0, 0];

  const widthM = Math.max(0.08, cmToM(props.widthCm || 55));
  const heightM = Math.max(0.08, cmToM(props.heightCm || 48));
  const depthM = Math.max(0.08, cmToM(props.depthCm || 42));

  const customGlbUrl = props.customGlbUrl || null;
  const [loadedGlb, setLoadedGlb] = useState(null);

  // Load custom GLB floral asset when customGlbUrl is provided
  useEffect(() => {
    if (!customGlbUrl) {
      setLoadedGlb(null);
      return undefined;
    }

    let cancelled = false;
    let glbInstance = null;

    loadRecolorableGlb(customGlbUrl)
      .then((group) => {
        if (cancelled) {
          disposeObject3D(group);
          return;
        }
        glbInstance = group;
        setLoadedGlb(group);
      })
      .catch(() => {
        if (!cancelled) setLoadedGlb(null);
      });

    return () => {
      cancelled = true;
      if (glbInstance) {
        disposeObject3D(glbInstance);
      }
    };
  }, [customGlbUrl]);

  // Keep loaded GLB scaled to object dimensions and recolored instantly
  useEffect(() => {
    if (!loadedGlb) return;
    fitGlbToBounds(loadedGlb, widthM, heightM, depthM);
    applyColorsToGlb(loadedGlb, {
      primaryColor: props.primaryColor,
      leafColor: props.leafColor,
    });
  }, [loadedGlb, widthM, heightM, depthM, props.primaryColor, props.leafColor]);

  // Cached procedural geometries (module-level cache owned by floralProcedural.js)
  const geometries = useMemo(() => {
    if (customGlbUrl && loadedGlb) return null;
    return getFloralGeometries(props.species || 'mixed_luxury');
  }, [customGlbUrl, loadedGlb, props.species]);

  // Deterministic procedural bloom & leaf instances
  const instances = useMemo(() => {
    if (customGlbUrl && loadedGlb) {
      return { primaryBlooms: [], secondaryBlooms: [], leaves: [] };
    }
    return generateFloralInstances({
      species: props.species || 'mixed_luxury',
      style: props.style || 'corner_cluster',
      widthCm: props.widthCm || 55,
      heightCm: props.heightCm || 48,
      depthCm: props.depthCm || 42,
      bloomCount: props.bloomCount || 28,
      bloomScale: props.bloomScale ?? 1.0,
      seed: props.seed ?? 1024,
      primaryColor: props.primaryColor || '#821A27',
      secondaryColor: props.secondaryColor || '#F5D7C0',
      accentColor: props.accentColor || '#C99B68',
      leafColor: props.leafColor || '#2f4a32',
    });
  }, [
    customGlbUrl,
    loadedGlb,
    props.species,
    props.style,
    props.widthCm,
    props.heightCm,
    props.depthCm,
    props.bloomCount,
    props.bloomScale,
    props.seed,
    props.primaryColor,
    props.secondaryColor,
    props.accentColor,
    props.leafColor,
  ]);

  const selectionRadius = Math.max(0.16, Math.hypot(widthM, depthM) * 0.45);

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
      {/* Custom GLB or 3 high-FPS InstancedMesh layers */}
      {customGlbUrl && loadedGlb ? (
        <primitive object={loadedGlb} />
      ) : (
        geometries && (
          <group>
            <InstancedBotanicalLayer
              geometry={geometries.primaryGeo}
              items={instances.primaryBlooms}
              roughness={0.62}
              metalness={0.02}
            />
            <InstancedBotanicalLayer
              geometry={geometries.secondaryGeo}
              items={instances.secondaryBlooms}
              roughness={0.68}
              metalness={0.02}
            />
            <InstancedBotanicalLayer
              geometry={geometries.leafGeo}
              items={instances.leaves}
              roughness={0.54}
              metalness={0.05}
            />
          </group>
        )
      )}

      {/* Invisible click/tap hitbox so desktop & touch users can select the floral cluster easily */}
      <mesh position={[0, heightM * 0.5, 0]}>
        <boxGeometry args={[widthM, heightM, depthM]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {/* Floor selection ring */}
      {isSelected && (
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[selectionRadius, selectionRadius + 0.016, 36]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.85} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
