import React, { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { cmToM, roundCm } from '../../constants/studioCatalog.js';
import { useSceneStore } from '../../store/useSceneStore.js';
import { getObjectBoundsCm, getSceneBoundsCm } from '../../engine/snapEngine.js';
import StudioBadgeSprite from './StudioBadgeSprite.jsx';

function formatSelectedLabel(obj, bounds) {
  if (!obj || !bounds) return '';
  if (obj.type === 'money_cake') {
    if (obj.props?.acrylicBox?.enabled) {
      return `กล่อง ${roundCm(bounds.widthCm, 0)} × ${roundCm(bounds.heightCm, 0)} cm`;
    }
    return `Ø${roundCm(bounds.widthCm, 0)} × ${roundCm(bounds.heightCm, 0)} cm (รอบฐาน ${roundCm(Math.PI * bounds.widthCm, 0)} cm)`;
  }
  if (obj.type === 'primitive' && obj.props?.shape === 'cylinder') {
    return `Ø${roundCm(bounds.widthCm, 0)} × ${roundCm(bounds.heightCm, 0)} cm (รอบวง ${roundCm(Math.PI * bounds.widthCm, 0)} cm)`;
  }
  if (obj.type === 'primitive' && (obj.props?.shape || 'box') === 'box') {
    return `${roundCm(bounds.widthCm, 0)}×${roundCm(bounds.heightCm, 0)}×${roundCm(bounds.depthCm, 0)} cm (รอบ ${roundCm(2 * (bounds.widthCm + bounds.depthCm), 0)} cm)`;
  }
  if (obj.type === 'primitive' && obj.props?.shape === 'carpet') {
    return `${roundCm(bounds.widthCm, 0)} × ${roundCm(bounds.depthCm, 0)} cm`;
  }
  return `${roundCm(bounds.widthCm, 0)} × ${roundCm(bounds.heightCm, 0)} cm`;
}

export default function DimensionGuides() {
  const showDimensions = useSceneStore((s) => s.environment?.showDimensions);
  const presetId = useSceneStore((s) => s.environment?.preset || 'dark_studio');
  const objects = useSceneStore((s) => s.objects);
  const selectedId = useSceneStore((s) => s.selectedId);

  const isDark = presetId === 'dark_studio';
  const mainLineColor = isDark ? '#d8b27c' : '#855c2b';
  const tickLineColor = isDark ? '#9e7d52' : '#9c7849';
  const selectedLineColor = '#f59e0b';

  const sceneBounds = useMemo(() => {
    if (!showDimensions) return null;
    return getSceneBoundsCm(objects);
  }, [showDimensions, objects]);

  const selectedData = useMemo(() => {
    if (!showDimensions || !selectedId) return null;
    const obj = objects.find((item) => item.id === selectedId && item.visible !== false);
    if (!obj) return null;
    const bounds = getObjectBoundsCm(obj);
    return {
      obj,
      bounds,
      label: formatSelectedLabel(obj, bounds),
    };
  }, [showDimensions, selectedId, objects]);

  if (!showDimensions || !sceneBounds) return null;

  const minX = cmToM(sceneBounds.minX);
  const maxX = cmToM(sceneBounds.maxX);
  const minY = cmToM(sceneBounds.minY);
  const maxY = cmToM(sceneBounds.maxY);
  const minZ = cmToM(sceneBounds.minZ);
  const maxZ = cmToM(sceneBounds.maxZ);
  const centerX = cmToM(sceneBounds.centerX);
  const centerY = cmToM(sceneBounds.centerY);
  const centerZ = cmToM(sceneBounds.centerZ);

  const maxSpanM = Math.max(0.4, maxX - minX, maxY - minY, maxZ - minZ);
  const guideOffset = Math.max(0.055, Math.min(0.22, maxSpanM * 0.065));
  const topLineY = maxY + guideOffset;
  const sideLineX = maxX + guideOffset * 1.15;
  const floorLineY = 0.015;
  const tickLen = Math.max(0.022, Math.min(0.075, maxSpanM * 0.02));
  const badgeHeight = Math.max(0.048, Math.min(0.175, maxSpanM * 0.046));
  const sideBadgeOffset = Math.max(0.095, badgeHeight * 1.45);

  return (
    <group name="studio-dimension-guides">
      {/* Overall Scene WIDTH across top */}
      <Line
        points={[
          [minX, topLineY, minZ],
          [maxX, topLineY, minZ],
        ]}
        color={mainLineColor}
        lineWidth={1.6}
      />
      <Line
        points={[
          [minX, topLineY - tickLen, minZ],
          [minX, topLineY + tickLen * 0.5, minZ],
        ]}
        color={tickLineColor}
        lineWidth={1.2}
      />
      <Line
        points={[
          [maxX, topLineY - tickLen, minZ],
          [maxX, topLineY + tickLen * 0.5, minZ],
        ]}
        color={tickLineColor}
        lineWidth={1.2}
      />
      <StudioBadgeSprite
        position={[centerX, topLineY + badgeHeight * 0.65, minZ]}
        text={`กว้าง ${roundCm(sceneBounds.widthCm, 0)} cm`}
        scaleHeight={badgeHeight}
      />

      {/* Overall Scene HEIGHT along right side */}
      <Line
        points={[
          [sideLineX, minY, centerZ],
          [sideLineX, maxY, centerZ],
        ]}
        color={mainLineColor}
        lineWidth={1.6}
      />
      <Line
        points={[
          [sideLineX - tickLen, minY, centerZ],
          [sideLineX + tickLen * 0.5, minY, centerZ],
        ]}
        color={tickLineColor}
        lineWidth={1.2}
      />
      <Line
        points={[
          [sideLineX - tickLen, maxY, centerZ],
          [sideLineX + tickLen * 0.5, maxY, centerZ],
        ]}
        color={tickLineColor}
        lineWidth={1.2}
      />
      <StudioBadgeSprite
        position={[sideLineX + sideBadgeOffset, centerY, centerZ]}
        text={`สูง ${roundCm(sceneBounds.heightCm, 0)} cm`}
        scaleHeight={badgeHeight}
      />

      {/* Overall Scene DEPTH along floor right edge */}
      {sceneBounds.depthCm >= 10 && (
        <>
          <Line
            points={[
              [sideLineX, floorLineY, minZ],
              [sideLineX, floorLineY, maxZ],
            ]}
            color={mainLineColor}
            lineWidth={1.6}
          />
          <Line
            points={[
              [sideLineX - tickLen, floorLineY, minZ],
              [sideLineX + tickLen * 0.5, floorLineY, minZ],
            ]}
            color={tickLineColor}
            lineWidth={1.2}
          />
          <Line
            points={[
              [sideLineX - tickLen, floorLineY, maxZ],
              [sideLineX + tickLen * 0.5, floorLineY, maxZ],
            ]}
            color={tickLineColor}
            lineWidth={1.2}
          />
          <StudioBadgeSprite
            position={[sideLineX + sideBadgeOffset, floorLineY + badgeHeight * 0.6, centerZ]}
            text={`ลึก ${roundCm(sceneBounds.depthCm, 0)} cm`}
            scaleHeight={badgeHeight}
          />
        </>
      )}

      {/* Selected Object Dimension Guides */}
      {selectedData && (() => {
        const b = selectedData.bounds;
        const sMinX = cmToM(b.minX);
        const sMaxX = cmToM(b.maxX);
        const sMinY = cmToM(b.minY);
        const sMaxY = cmToM(b.maxY);
        const sMinZ = cmToM(b.minZ);
        const sMaxZ = cmToM(b.maxZ);
        const sCx = (sMinX + sMaxX) * 0.5;
        const sCz = (sMinZ + sMaxZ) * 0.5;
        const topY = sMaxY + 0.08;

        return (
          <group>
            <Line
              points={[
                [sMinX, topY, sCz],
                [sMaxX, topY, sCz],
              ]}
              color={selectedLineColor}
              lineWidth={2}
            />
            {b.heightCm >= 5 && (
              <Line
                points={[
                  [sMaxX + 0.07, sMinY, sCz],
                  [sMaxX + 0.07, sMaxY, sCz],
                ]}
                color={selectedLineColor}
                lineWidth={2}
              />
            )}
            <StudioBadgeSprite
              position={[sCx, topY + badgeHeight * 0.65, sCz]}
              text={selectedData.label}
              variant="selected"
              scaleHeight={badgeHeight * 0.92}
            />
          </group>
        );
      })()}
    </group>
  );
}
