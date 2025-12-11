'use client';

import { useState, useRef, useCallback } from 'react';

interface Region {
  x: number;      // 左上X（%）
  y: number;      // 左上Y（%）
  width: number;  // 幅（%）
  height: number; // 高さ（%）
}

interface RegionSelectorProps {
  imageUrl: string;
  onRegionSelect: (region: Region) => void;
  currentRegion: Region | null;
}

export default function RegionSelector({
  imageUrl,
  onRegionSelect,
  currentRegion,
}: RegionSelectorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [currentPos, setCurrentPos] = useState({ x: 0, y: 0 });

  const getRelativePosition = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current) return { x: 0, y: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    };
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    const pos = getRelativePosition(e);
    setStartPos(pos);
    setCurrentPos(pos);
    setIsSelecting(true);
  }, [getRelativePosition]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isSelecting) return;
    setCurrentPos(getRelativePosition(e));
  }, [isSelecting, getRelativePosition]);

  const handleMouseUp = useCallback(() => {
    if (!isSelecting) return;
    setIsSelecting(false);

    const x = Math.min(startPos.x, currentPos.x);
    const y = Math.min(startPos.y, currentPos.y);
    const width = Math.abs(currentPos.x - startPos.x);
    const height = Math.abs(currentPos.y - startPos.y);

    if (width > 1 && height > 1) {
      onRegionSelect({ x, y, width, height });
    }
  }, [isSelecting, startPos, currentPos, onRegionSelect]);

  const selectionStyle = isSelecting ? {
    left: `${Math.min(startPos.x, currentPos.x)}%`,
    top: `${Math.min(startPos.y, currentPos.y)}%`,
    width: `${Math.abs(currentPos.x - startPos.x)}%`,
    height: `${Math.abs(currentPos.y - startPos.y)}%`,
  } : null;

  return (
    <div className="space-y-2">
      <p className="text-sm text-gray-600">
        ページ番号が表示されている領域をドラッグで選択してください
      </p>
      <div
        ref={containerRef}
        className="relative border-2 border-gray-300 cursor-crosshair select-none"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <img
          src={imageUrl}
          alt="1ページ目"
          className="w-full h-auto pointer-events-none"
          draggable={false}
        />

        {/* 選択中の領域 */}
        {isSelecting && selectionStyle && (
          <div
            className="absolute border-2 border-blue-500 bg-blue-500/20"
            style={selectionStyle}
          />
        )}

        {/* 確定した領域 */}
        {currentRegion && !isSelecting && (
          <div
            className="absolute border-2 border-red-500 bg-red-500/20"
            style={{
              left: `${currentRegion.x}%`,
              top: `${currentRegion.y}%`,
              width: `${currentRegion.width}%`,
              height: `${currentRegion.height}%`,
            }}
          />
        )}
      </div>

      {currentRegion && (
        <div className="text-xs text-gray-500">
          選択領域: X={currentRegion.x.toFixed(1)}%, Y={currentRegion.y.toFixed(1)}%,
          W={currentRegion.width.toFixed(1)}%, H={currentRegion.height.toFixed(1)}%
        </div>
      )}
    </div>
  );
}

export type { Region };
