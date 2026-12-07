import React, { useMemo } from 'react';
import { ContactShadows } from '@react-three/drei';
import {
  cmToM,
  ENVIRONMENT_PRESETS,
  kelvinToHex,
  VENUE_SCENES,
} from '../../constants/studioCatalog.js';
import { useSceneStore } from '../../store/useSceneStore.js';
import { getSceneBoundsCm } from '../../engine/snapEngine.js';
import { resolveRenderProfile } from '../../utils/renderQuality.js';
import StudioBadgeSprite from './StudioBadgeSprite.jsx';
import VenueBackdropMesh from './VenueBackdropMesh.jsx';

/**
 * Friendly sculpted 3D studio mannequin silhouette scaled accurately to `humanHeightCm`
 * (crown of head = exact Y = cmToM(humanHeightCm)).
 */
function HumanReferenceMesh({ heightCm = 168, xCm = -220, isDark = true }) {
  const heightM = Math.max(0.8, cmToM(heightCm));
  const xM = cmToM(xCm);
  const bodyColor = isDark ? '#cfc7be' : '#7b8494';
  const baseColor = isDark ? '#4a4254' : '#cbd5e1';

  return (
    <group position={[xM, 0, 0.15]} name="studio-human-reference">
      {/* Ground base plate (independent of height scaling so thickness stays subtle) */}
      <mesh position={[0, 0.006, 0]} receiveShadow>
        <cylinderGeometry args={[0.22, 0.24, 0.012, 32]} />
        <meshStandardMaterial color={baseColor} roughness={0.65} metalness={0.12} />
      </mesh>

      {/* Normalized unit-height (0..1) sculpted studio mannequin scaled to exact humanHeightCm */}
      <group scale={[heightM, heightM, heightM]}>
        {/* Left & Right Legs */}
        {[-0.056, 0.056].map((lx, idx) => (
          <group key={idx}>
            {/* Lower leg / calf */}
            <mesh position={[lx, 0.145, 0]} castShadow>
              <cylinderGeometry args={[0.028, 0.022, 0.27, 14]} />
              <meshStandardMaterial
                color={bodyColor}
                roughness={0.58}
                metalness={0.08}
                transparent
                opacity={0.86}
              />
            </mesh>
            {/* Upper leg / thigh */}
            <mesh position={[lx * 0.96, 0.375, 0]} castShadow>
              <cylinderGeometry args={[0.042, 0.03, 0.21, 14]} />
              <meshStandardMaterial
                color={bodyColor}
                roughness={0.58}
                metalness={0.08}
                transparent
                opacity={0.86}
              />
            </mesh>
            {/* Foot */}
            <mesh position={[lx, 0.018, 0.022]} castShadow>
              <boxGeometry args={[0.045, 0.028, 0.095]} />
              <meshStandardMaterial
                color={bodyColor}
                roughness={0.6}
                metalness={0.08}
                transparent
                opacity={0.88}
              />
            </mesh>
          </group>
        ))}

        {/* Pelvis / Hips */}
        <mesh position={[0, 0.515, 0]} scale={[1.18, 0.85, 0.72]} castShadow>
          <sphereGeometry args={[0.082, 16, 14]} />
          <meshStandardMaterial
            color={bodyColor}
            roughness={0.58}
            metalness={0.08}
            transparent
            opacity={0.86}
          />
        </mesh>

        {/* Sculpted Torso */}
        <mesh position={[0, 0.675, 0]} scale={[1, 1, 0.68]} castShadow>
          <cylinderGeometry args={[0.108, 0.082, 0.275, 20]} />
          <meshStandardMaterial
            color={bodyColor}
            roughness={0.56}
            metalness={0.08}
            transparent
            opacity={0.86}
          />
        </mesh>

        {/* Rounded Shoulder Cap */}
        <mesh position={[0, 0.798, 0]} scale={[1.15, 0.42, 0.66]} castShadow>
          <sphereGeometry args={[0.104, 18, 12]} />
          <meshStandardMaterial
            color={bodyColor}
            roughness={0.56}
            metalness={0.08}
            transparent
            opacity={0.86}
          />
        </mesh>

        {/* Left & Right Relaxed Arms */}
        {[-1, 1].map((side) => (
          <group key={side}>
            {/* Upper arm */}
            <mesh
              position={[side * 0.132, 0.708, 0]}
              rotation={[0, 0, side * 0.14]}
              castShadow
            >
              <cylinderGeometry args={[0.026, 0.022, 0.175, 12]} />
              <meshStandardMaterial
                color={bodyColor}
                roughness={0.58}
                metalness={0.08}
                transparent
                opacity={0.86}
              />
            </mesh>
            {/* Forearm */}
            <mesh
              position={[side * 0.146, 0.555, 0.01]}
              rotation={[-0.08, 0, side * 0.05]}
              castShadow
            >
              <cylinderGeometry args={[0.021, 0.017, 0.155, 12]} />
              <meshStandardMaterial
                color={bodyColor}
                roughness={0.58}
                metalness={0.08}
                transparent
                opacity={0.86}
              />
            </mesh>
            {/* Hand */}
            <mesh position={[side * 0.15, 0.47, 0.016]} castShadow>
              <sphereGeometry args={[0.02, 10, 10]} />
              <meshStandardMaterial
                color={bodyColor}
                roughness={0.58}
                metalness={0.08}
                transparent
                opacity={0.86}
              />
            </mesh>
          </group>
        ))}

        {/* Neck */}
        <mesh position={[0, 0.842, 0]} castShadow>
          <cylinderGeometry args={[0.028, 0.032, 0.055, 14]} />
          <meshStandardMaterial
            color={bodyColor}
            roughness={0.56}
            metalness={0.08}
            transparent
            opacity={0.86}
          />
        </mesh>

        {/* Head (center 0.928 + radius 0.066 * 1.09 = 1.000 exact top crown) */}
        <mesh position={[0, 0.928, 0.004]} scale={[0.9, 1.09, 0.96]} castShadow>
          <sphereGeometry args={[0.066, 20, 18]} />
          <meshStandardMaterial
            color={bodyColor}
            roughness={0.52}
            metalness={0.08}
            transparent
            opacity={0.88}
          />
        </mesh>
      </group>

      {/* Floating Height Tag (WebGL Sprite — renders cleanly inside exports too!) */}
      <StudioBadgeSprite
        position={[0, heightM + 0.16, 0]}
        text={`คนสูง ${Math.round(heightCm)} cm`}
        variant="human"
        scaleHeight={0.2}
      />
    </group>
  );
}

export default function StudioEnvironment({ renderProfile = null }) {
  const environment = useSceneStore((s) => s.environment);
  const objects = useSceneStore((s) => s.objects);
  const profile = renderProfile || resolveRenderProfile('high', false);

  const preset =
    ENVIRONMENT_PRESETS[environment?.preset] || ENVIRONMENT_PRESETS.dark_studio;
  const venueScene = VENUE_SCENES[environment?.venueScene] ? environment.venueScene : 'none';
  const isDark = preset.id === 'dark_studio';
  const showGrid = Boolean(environment?.showGrid);
  const showHumanRef = Boolean(environment?.showHumanRef);
  const humanHeightCm = Number(environment?.humanHeightCm) || 168;
  const roomLightKelvin = environment?.roomLightKelvin;
  const customRoomColor =
    typeof environment?.roomLightColor === 'string' && environment.roomLightColor.startsWith('#')
      ? environment.roomLightColor
      : null;
  const roomTint =
    customRoomColor ||
    (roomLightKelvin != null &&
    roomLightKelvin !== '' &&
    Number.isFinite(Number(roomLightKelvin))
      ? kelvinToHex(roomLightKelvin)
      : null);

  const humanXCm = useMemo(() => {
    if (!showHumanRef) return -220;
    const hasNonLight = objects.some((o) => o && o.visible !== false && o.type !== 'light');
    if (!hasNonLight) return -220;
    const bounds = getSceneBoundsCm(objects);
    return Math.min(-100, bounds.minX - 65);
  }, [showHumanRef, objects]);

  const fogNear = Math.max(36, Number(preset.fogNear) || 36);
  const fogFar = Math.max(fogNear + 48, Number(preset.fogFar) || 88);

  return (
    <>
      {/* Studio background & distance depth fog (MUST attach directly to scene, not a group!) */}
      <color attach="background" args={[preset.backgroundColor]} />
      <fog attach="fog" args={[preset.backgroundColor, fogNear, fogFar]} />

      <group name="studio-environment">

      {/* Balanced base ambient + hemisphere + key & subtle rim lighting */}
      <ambientLight intensity={preset.ambientIntensity} color={roomTint || '#ffffff'} />
      <hemisphereLight
        args={[roomTint || (isDark ? '#f5e6d8' : '#ffffff'), preset.floorColor, isDark ? 0.34 : 0.62]}
      />
      <directionalLight
        key={`key-light-${profile.keyShadowMapSize}`}
        position={[4.5, 7.5, 5.5]}
        intensity={preset.keyIntensity}
        color={roomTint || '#ffffff'}
        castShadow
        shadow-mapSize-width={profile.keyShadowMapSize}
        shadow-mapSize-height={profile.keyShadowMapSize}
        shadow-camera-near={0.5}
        shadow-camera-far={26}
        shadow-camera-left={-6.5}
        shadow-camera-right={6.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-6.5}
        shadow-bias={-0.0004}
      />
      <directionalLight
        position={[-4.5, 4.2, -3.8]}
        intensity={isDark ? 0.28 : 0.34}
        color="#e8eefc"
      />

      {/* Matte studio floor plane receiving crisp shadows (omitted when venue scene provides its own floor) */}
      {venueScene === 'none' && (
        <mesh position={[0, -0.001, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[180, 180]} />
          <meshStandardMaterial
            color={preset.floorColor}
            roughness={0.94}
            metalness={0.04}
          />
        </mesh>
      )}

      {/* Optional GPU-friendly event hall venue scene */}
      {venueScene !== 'none' && <VenueBackdropMesh venueScene={venueScene} isDark={isDark} />}

      {/* Optional metric studio floor grid (14m / 28 cells = 50cm grid squares) */}
      {showGrid && (
        <gridHelper
          name="studio-floor-grid"
          args={[14, 28, preset.gridMainColor, preset.gridSubColor]}
          position={[0, 0.001, 0]}
        />
      )}

      {/* Soft grounding contact shadows */}
      <ContactShadows
        position={[0, 0.002, 0]}
        opacity={0.48}
        scale={14}
        blur={2.2}
        far={4}
        frames={profile.contactShadowsFrames}
        smooth={profile.contactShadowsSmooth}
        resolution={profile.contactShadowsResolution}
      />

      {/* Optional human scale reference silhouette */}
      {showHumanRef && (
        <HumanReferenceMesh
          heightCm={humanHeightCm}
          xCm={humanXCm}
          isDark={isDark}
        />
      )}
      </group>
    </>
  );
}
