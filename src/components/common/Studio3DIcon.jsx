import React from 'react';

/**
 * Custom Lucide-compatible 3D Cube icon with centered "3D" glyph,
 * visually distinct from the Inventory Package icon at 16px–32px.
 */
export default function Studio3DIcon({
  size = 24,
  strokeWidth = 2,
  className = 'w-5 h-5',
  ...props
}) {
  const numericStroke = Number(strokeWidth) || 2;
  const glyphStroke = Math.max(1.5, Number((numericStroke - 0.15).toFixed(2)));

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={numericStroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Full-size rounded isometric 3D box frame matching Lucide optical bounds */}
      <path d="M21.8 7.6a2 2 0 0 0-1-1.73l-7.8-4.3a2 2 0 0 0-2 0l-7.8 4.3a2 2 0 0 0-1 1.73v8.8a2 2 0 0 0 1 1.73l7.8 4.3a2 2 0 0 0 2 0l7.8-4.3a2 2 0 0 0 1-1.73Z" />
      {/* Geometric "3" */}
      <path
        strokeWidth={glyphStroke}
        d="M6.2 8.8h2.5a1.6 1.6 0 0 1 0 3.2H7.6h1.1a1.6 1.6 0 0 1 0 3.2H6.2"
      />
      {/* Geometric "D" */}
      <path
        strokeWidth={glyphStroke}
        d="M13.5 8.8v6.4h1.5a2.7 2.7 0 0 0 2.7-2.7v-1a2.7 2.7 0 0 0-2.7-2.7z"
      />
    </svg>
  );
}
