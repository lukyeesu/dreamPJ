import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  BANKNOTE_SPECS,
  cmToM,
  degToRad,
} from '../../constants/studioCatalog.js';
import { getRolledBanknoteTexture } from '../../engine/banknoteTextures.js';

/**
 * Instanced ring of hollow-look vertical banknote roll tops around the top perimeter of a tier,
 * so Top View & Isometric View clearly show realistic rolled Thai banknotes.
 */
function RolledTopCapInstances({ radiusM, yTop, rollCount, rollRadiusM, outerColor, coreColor }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);

  const sharedGeos = useMemo(() => {
    const outerGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false);
    const innerGeo = new THREE.CylinderGeometry(0.54, 0.54, 1.08, 8, 1, false);
    return { outerGeo, innerGeo };
  }, []);

  useEffect(() => {
    return () => {
      sharedGeos.outerGeo.dispose();
      sharedGeos.innerGeo.dispose();
    };
  }, [sharedGeos]);

  const outerArgs = useMemo(() => [sharedGeos.outerGeo, undefined, rollCount], [sharedGeos.outerGeo, rollCount]);
  const innerArgs = useMemo(() => [sharedGeos.innerGeo, undefined, rollCount], [sharedGeos.innerGeo, rollCount]);

  useLayoutEffect(() => {
    const outerMesh = outerRef.current;
    const innerMesh = innerRef.current;
    if (!outerMesh || !innerMesh) return;

    const dummy = new THREE.Object3D();
    const ringR = Math.max(0.01, radiusM - rollRadiusM * 0.78);
    const capH = 0.009;

    for (let i = 0; i < rollCount; i += 1) {
      const angle = (i / rollCount) * Math.PI * 2;
      const x = Math.cos(angle) * ringR;
      const z = Math.sin(angle) * ringR;
      dummy.position.set(x, yTop + capH * 0.35, z);
      dummy.rotation.set(0, -angle, 0);
      dummy.scale.set(rollRadiusM * 0.92, capH, rollRadiusM * 0.92);
      dummy.updateMatrix();
      outerMesh.setMatrixAt(i, dummy.matrix);
      innerMesh.setMatrixAt(i, dummy.matrix);
    }

    outerMesh.instanceMatrix.needsUpdate = true;
    innerMesh.instanceMatrix.needsUpdate = true;
  }, [radiusM, yTop, rollCount, rollRadiusM, outerArgs, innerArgs]);

  return (
    <group>
      <instancedMesh
        key={`roll-out-${rollCount}`}
        ref={outerRef}
        args={outerArgs}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <meshStandardMaterial color={outerColor} roughness={0.62} metalness={0.04} />
      </instancedMesh>
      <instancedMesh
        key={`roll-in-${rollCount}`}
        ref={innerRef}
        args={innerArgs}
        frustumCulled={false}
      >
        <meshStandardMaterial color={coreColor} roughness={0.85} metalness={0.02} />
      </instancedMesh>
    </group>
  );
}

/**
 * Instanced pearl ring, pearl curtain strands, or matte foam balls trim around a cake tier.
 */
function TierTrimInstances({ trimType, radiusM, yBottom, yTop, heightM }) {
  const instRef = useRef(null);

  const sphereGeo = useMemo(() => new THREE.SphereGeometry(1, 10, 10), []);
  useEffect(() => {
    return () => sphereGeo.dispose();
  }, [sphereGeo]);

  const beadData = useMemo(() => {
    if (!trimType || trimType === 'none') return [];
    const items = [];
    const circumference = 2 * Math.PI * radiusM;

    if (trimType === 'pearls') {
      const r = 0.0068;
      const count = Math.max(18, Math.min(110, Math.round(circumference / (r * 2.15))));
      const ringR = radiusM + r * 0.72;
      // Top pearl border
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2;
        items.push({ x: Math.cos(a) * ringR, y: yTop - r * 0.25, z: Math.sin(a) * ringR, s: r });
      }
      // Subtle lower pearl border
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2;
        items.push({ x: Math.cos(a) * ringR, y: yBottom + r * 0.9, z: Math.sin(a) * ringR, s: r * 0.88 });
      }
    } else if (trimType === 'pearl_curtain') {
      const r = 0.0064;
      const topCount = Math.max(20, Math.min(100, Math.round(circumference / (r * 2.3))));
      const ringR = radiusM + r * 0.85;
      // Upper pearl crown
      for (let i = 0; i < topCount; i += 1) {
        const a = (i / topCount) * Math.PI * 2;
        items.push({ x: Math.cos(a) * ringR, y: yTop - r * 0.2, z: Math.sin(a) * ringR, s: r });
      }
      // Hanging vertical beaded strands (festoon pattern)
      const strandCount = Math.max(14, Math.min(48, Math.round(circumference / 0.036)));
      const maxDrop = Math.min(heightM * 0.68, 0.14);
      for (let i = 0; i < strandCount; i += 1) {
        const a = (i / strandCount) * Math.PI * 2;
        // Scalloped drape lengths using smooth sine modulation
        const wave = 0.45 + 0.55 * Math.abs(Math.sin(i * 0.85));
        const strandLen = maxDrop * wave;
        const beadSteps = Math.max(2, Math.floor(strandLen / (r * 2.4)));
        const x = Math.cos(a) * (ringR + 0.002);
        const z = Math.sin(a) * (ringR + 0.002);
        for (let b = 1; b <= beadSteps; b += 1) {
          const y = yTop - r - b * r * 2.3;
          if (y > yBottom + 0.01) {
            const scaleFactor = b === beadSteps ? 1.15 : 0.82;
            items.push({ x, y, z, s: r * scaleFactor });
          }
        }
      }
    } else if (trimType === 'foam_balls') {
      const r = Math.min(0.018, Math.max(0.011, heightM * 0.08));
      const count = Math.max(14, Math.min(84, Math.round(circumference / (r * 2.08))));
      const ringR = radiusM + r * 0.72;
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2;
        items.push({ x: Math.cos(a) * ringR, y: yBottom + r * 0.95, z: Math.sin(a) * ringR, s: r });
      }
    }
    return items;
  }, [trimType, radiusM, yBottom, yTop, heightM]);

  const beadCount = beadData.length;
  const trimArgs = useMemo(() => [sphereGeo, undefined, Math.max(1, beadCount)], [sphereGeo, beadCount]);

  useLayoutEffect(() => {
    const mesh = instRef.current;
    if (!mesh || beadCount === 0) return;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < beadCount; i += 1) {
      const b = beadData[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [beadData, beadCount, trimArgs]);

  if (beadCount === 0) return null;

  const isFoamBall = trimType === 'foam_balls';
  return (
    <instancedMesh
      key={`trim-${trimType}-${beadCount}`}
      ref={instRef}
      args={trimArgs}
      castShadow
      frustumCulled={false}
    >
      <meshStandardMaterial
        color={isFoamBall ? '#faf8f4' : '#fffdf8'}
        roughness={isFoamBall ? 0.82 : 0.14}
        metalness={isFoamBall ? 0.02 : 0.24}
      />
    </instancedMesh>
  );
}

/**
 * Single cake tier (banknote_rolled / foam_solid / fabric) + ribbon + trim.
 */
function CakeTier({ tier, yBottom }) {
  const diameterCm = Math.max(8, Number(tier.diameterCm) || 30);
  const heightCm = Math.max(4, Number(tier.heightCm) || 15);
  const radiusM = cmToM(diameterCm) / 2;
  const heightM = cmToM(heightCm);
  const yCenter = yBottom + heightM / 2;
  const yTop = yBottom + heightM;

  const wrapType = tier.wrapType || 'banknote_rolled';
  const spec = BANKNOTE_SPECS[tier.banknoteDenom] || BANKNOTE_SPECS[100];
  const rollDiameterCm = spec.rollDiameterCm || 2.4;
  const rollRadiusM = cmToM(rollDiameterCm) / 2;
  const rollCount = Math.max(8, Math.floor((Math.PI * diameterCm) / rollDiameterCm));

  const banknoteTexture = useMemo(() => {
    if (wrapType !== 'banknote_rolled') return null;
    return getRolledBanknoteTexture(spec.denom, rollCount);
  }, [wrapType, spec.denom, rollCount]);

  // Materials for CylinderGeometry [side, topCap, bottomCap]
  const tierMaterials = useMemo(() => {
    if (wrapType === 'banknote_rolled') {
      const sideMat = new THREE.MeshStandardMaterial({
        map: banknoteTexture || undefined,
        color: banknoteTexture ? '#ffffff' : spec.primary,
        roughness: 0.56,
        metalness: 0.06,
      });
      const capMat = new THREE.MeshStandardMaterial({
        color: tier.color || spec.secondary,
        roughness: 0.72,
        metalness: 0.02,
      });
      return { list: [sideMat, capMat, capMat], unique: [sideMat, capMat] };
    }

    const isFabric = wrapType === 'fabric';
    const bodyMat = new THREE.MeshStandardMaterial({
      color: tier.color || '#f8d7da',
      roughness: isFabric ? 0.88 : 0.74,
      metalness: isFabric ? 0.06 : 0.02,
    });
    return { list: [bodyMat, bodyMat, bodyMat], unique: [bodyMat] };
  }, [wrapType, banknoteTexture, spec.primary, spec.secondary, tier.color]);

  useEffect(() => {
    return () => {
      tierMaterials.unique.forEach((m) => m.dispose());
    };
  }, [tierMaterials]);

  const ribbonColor = tier.ribbonColor || '#f4c2c2';
  const ribbonHeight = Math.min(0.032, Math.max(0.014, heightM * 0.16));

  return (
    <group>
      {/* Main cylindrical tier body */}
      <mesh position={[0, yCenter, 0]} material={tierMaterials.list} castShadow receiveShadow>
        <cylinderGeometry args={[radiusM, radiusM, heightM, 56]} />
      </mesh>

      {/* Rolled banknote top-rim instances for Top & Iso realism */}
      {wrapType === 'banknote_rolled' && (
        <RolledTopCapInstances
          radiusM={radiusM}
          yTop={yTop}
          rollCount={rollCount}
          rollRadiusM={rollRadiusM}
          outerColor={spec.secondary}
          coreColor={spec.accent}
        />
      )}

      {/* Mid-waist satin ribbon band + front knot */}
      {tier.ribbonEnabled && (
        <group position={[0, yCenter, 0]}>
          <mesh castShadow>
            <cylinderGeometry
              args={[radiusM + 0.0028, radiusM + 0.0028, ribbonHeight, 56, 1, true]}
            />
            <meshStandardMaterial
              color={ribbonColor}
              roughness={0.28}
              metalness={0.14}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Small satin front bow accent */}
          <group position={[0, 0, radiusM + 0.006]}>
            <mesh>
              <sphereGeometry args={[ribbonHeight * 0.46, 10, 10]} />
              <meshStandardMaterial color={ribbonColor} roughness={0.26} metalness={0.14} />
            </mesh>
            <mesh position={[-ribbonHeight * 0.85, 0.002, 0]} rotation={[0, 0, 0.25]} scale={[1.2, 0.7, 0.45]}>
              <torusGeometry args={[ribbonHeight * 0.55, ribbonHeight * 0.2, 8, 16]} />
              <meshStandardMaterial color={ribbonColor} roughness={0.26} metalness={0.14} />
            </mesh>
            <mesh position={[ribbonHeight * 0.85, 0.002, 0]} rotation={[0, 0, -0.25]} scale={[1.2, 0.7, 0.45]}>
              <torusGeometry args={[ribbonHeight * 0.55, ribbonHeight * 0.2, 8, 16]} />
              <meshStandardMaterial color={ribbonColor} roughness={0.26} metalness={0.14} />
            </mesh>
          </group>
        </group>
      )}

      {/* Decorative pearl / pearl curtain / foam ball trim */}
      <TierTrimInstances
        trimType={tier.trimTop}
        radiusM={radiusM}
        yBottom={yBottom}
        yTop={yTop}
        heightM={heightM}
      />
    </group>
  );
}

/**
 * Acrylic showcase cube + white base tray + organza ribbon & bow wrapping the whole money cake.
 */
function CakeAcrylicShowcase({ boxW, boxH, baseH, baseColor, bowColor }) {
  const edgesGeo = useMemo(() => {
    const tmp = new THREE.BoxGeometry(boxW, boxH, boxW);
    const edges = new THREE.EdgesGeometry(tmp);
    tmp.dispose();
    return edges;
  }, [boxW, boxH]);

  useEffect(() => {
    return () => edgesGeo.dispose();
  }, [edgesGeo]);

  const topY = baseH + boxH;
  const bandW = Math.min(0.042, Math.max(0.022, boxW * 0.075));
  const loopR = Math.min(0.085, Math.max(0.042, boxW * 0.14));

  return (
    <group>
      {/* White cake board base tray */}
      <mesh position={[0, baseH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[boxW + 0.016, baseH, boxW + 0.016]} />
        <meshStandardMaterial color={baseColor} roughness={0.24} metalness={0.04} />
      </mesh>

      {/* Crystal-clear acrylic showcase cube */}
      <mesh position={[0, baseH + boxH / 2, 0]}>
        <boxGeometry args={[boxW, boxH, boxW]} />
        <meshPhysicalMaterial
          color="#ffffff"
          transmission={0.55}
          opacity={0.26}
          transparent
          roughness={0.07}
          ior={1.48}
          thickness={0.02}
          clearcoat={1}
          clearcoatRoughness={0.06}
          depthWrite={false}
        />
      </mesh>

      {/* Thin glossy acrylic corner edges */}
      <lineSegments
        geometry={edgesGeo}
        position={[0, baseH + boxH / 2, 0]}
        raycast={() => null}
      >
        <lineBasicMaterial color="#ffffff" transparent opacity={0.46} />
      </lineSegments>

      {/* Translucent organza ribbon wrap */}
      <mesh position={[0, topY + 0.002, 0]}>
        <boxGeometry args={[boxW + 0.006, 0.003, bandW]} />
        <meshStandardMaterial color={bowColor} roughness={0.3} transparent opacity={0.78} />
      </mesh>
      <mesh position={[0, topY + 0.003, 0]}>
        <boxGeometry args={[bandW, 0.003, boxW + 0.006]} />
        <meshStandardMaterial color={bowColor} roughness={0.3} transparent opacity={0.78} />
      </mesh>
      {/* Vertical ribbon side bands */}
      {[
        [-boxW / 2 - 0.002, 0, 0.003, bandW],
        [boxW / 2 + 0.002, 0, 0.003, bandW],
        [0, -boxW / 2 - 0.002, bandW, 0.003],
        [0, boxW / 2 + 0.002, bandW, 0.003],
      ].map(([x, z, w, d], idx) => (
        <mesh key={idx} position={[x, baseH + boxH / 2, z]}>
          <boxGeometry args={[w, boxH, d]} />
          <meshStandardMaterial color={bowColor} roughness={0.3} transparent opacity={0.74} />
        </mesh>
      ))}

      {/* Organza multi-loop bow on top */}
      <group position={[0, topY + 0.012, 0]}>
        <mesh>
          <sphereGeometry args={[loopR * 0.28, 12, 12]} />
          <meshStandardMaterial color={bowColor} roughness={0.28} transparent opacity={0.86} />
        </mesh>
        {[0, 1, 2, 3].map((idx) => {
          const rotY = (idx * Math.PI) / 2 + 0.38;
          return (
            <group key={idx} rotation={[0, rotY, 0]}>
              <mesh
                position={[loopR * 0.68, loopR * 0.24, 0]}
                rotation={[0, 0, 0.36]}
                scale={[1.15, 0.62, 0.48]}
              >
                <torusGeometry args={[loopR * 0.56, loopR * 0.16, 10, 20]} />
                <meshStandardMaterial
                  color={bowColor}
                  roughness={0.28}
                  transparent
                  opacity={0.72}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          );
        })}
        <mesh position={[-loopR * 0.55, 0.002, loopR * 0.68]} rotation={[-0.1, 0.52, 0]}>
          <boxGeometry args={[bandW * 0.85, 0.003, loopR * 1.45]} />
          <meshStandardMaterial color={bowColor} roughness={0.3} transparent opacity={0.76} />
        </mesh>
        <mesh position={[loopR * 0.55, 0.002, loopR * 0.68]} rotation={[-0.1, -0.52, 0]}>
          <boxGeometry args={[bandW * 0.85, 0.003, loopR * 1.45]} />
          <meshStandardMaterial color={bowColor} roughness={0.3} transparent opacity={0.76} />
        </mesh>
      </group>
    </group>
  );
}

export default function MoneyCakeMesh({ obj, isSelected, onSelect, registerGroupRef }) {
  const { props = {} } = obj;
  const pos = obj.positionCm || [0, 0, 0];
  const rot = obj.rotationDeg || [0, 0, 0];

  const tiers = Array.isArray(props.tiers) && props.tiers.length > 0 ? props.tiers.slice(0, 12) : [];
  const acrylicBox = props.acrylicBox || {};
  const showAcrylic = Boolean(acrylicBox.enabled);
  const baseH = showAcrylic ? cmToM(2.5) : 0;

  const { tierLayouts, totalTiersH, maxDiamCm } = useMemo(() => {
    let cursorY = baseH;
    let maxD = 20;
    const layouts = tiers.map((tier, index) => {
      const hM = cmToM(Math.max(4, Number(tier.heightCm) || 15));
      const dCm = Math.max(8, Number(tier.diameterCm) || 30);
      if (dCm > maxD) maxD = dCm;
      const item = { tier, index, yBottom: cursorY };
      cursorY += hM;
      return item;
    });
    return {
      tierLayouts: layouts,
      totalTiersH: cursorY - baseH,
      maxDiamCm: maxD,
    };
  }, [tiers, baseH]);

  const paddingCm = Number(acrylicBox.paddingCm ?? 6);
  const heightExtraCm = Number(acrylicBox.heightExtraCm ?? 20);
  const boxW = cmToM(maxDiamCm + paddingCm * 2);
  const boxH = Math.max(0.18, totalTiersH + cmToM(heightExtraCm));

  const selectionRadius = showAcrylic
    ? Math.hypot(boxW, boxW) * 0.52
    : cmToM(maxDiamCm) / 2 + 0.04;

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
      {/* Thin cake board saucer when acrylic box is disabled so giant cake rests crisply at Y=0 */}
      {!showAcrylic && (
        <mesh position={[0, 0.004, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[cmToM(maxDiamCm) / 2 + 0.032, cmToM(maxDiamCm) / 2 + 0.038, 0.008, 48]} />
          <meshStandardMaterial color="#f5f0e8" roughness={0.35} metalness={0.08} />
        </mesh>
      )}

      {/* Stacked tiers */}
      {tierLayouts.map(({ tier, index, yBottom }) => (
        <CakeTier key={index} tier={tier} yBottom={yBottom} />
      ))}

      {/* Optional acrylic showcase box + organza bow */}
      {showAcrylic && (
        <CakeAcrylicShowcase
          boxW={boxW}
          boxH={boxH}
          baseH={baseH}
          baseColor={acrylicBox.baseColor || '#ffffff'}
          bowColor={acrylicBox.bowColor || '#f0c4f8'}
        />
      )}

      {/* Selection ring */}
      {isSelected && (
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[selectionRadius, selectionRadius + 0.018, 44]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.85} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
