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
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="relative rounded-lg overflow-hidden ring-1 ring-gray-200 cursor-crosshair select-none w-fit shadow-sm hover:ring-indigo-300 transition-all"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <img
          src={imageUrl}
          alt="ページ"
          className="pointer-events-none"
          draggable={false}
        />

        {/* 選択中の領域 */}
        {isSelecting && selectionStyle && (
          <div
            className="absolute border-2 border-indigo-500 bg-indigo-500/20 backdrop-blur-[1px]"
            style={selectionStyle}
          />
        )}

        {/* 確定した領域 */}
        {currentRegion && !isSelecting && (
          <div
            className="absolute border-2 border-emerald-500 bg-emerald-500/20"
            style={{
              left: `${currentRegion.x}%`,
              top: `${currentRegion.y}%`,
              width: `${currentRegion.width}%`,
              height: `${currentRegion.height}%`,
            }}
          >
            <div className="absolute -top-6 left-0 px-2 py-0.5 bg-emerald-500 text-white text-xs rounded-t font-medium">
              選択済み
            </div>
          </div>
        )}

        {/* ガイドオーバーレイ */}
        {!currentRegion && !isSelecting && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/5">
            <div className="px-3 py-1.5 bg-white/90 rounded-lg shadow-sm text-xs text-gray-600 font-medium">
              ドラッグして領域を選択
            </div>
          </div>
        )}
      </div>

      {currentRegion && (
        <div className="flex items-center gap-2 text-xs text-gray-500 bg-gray-50 px-3 py-2 rounded-lg">
          <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>
            位置: ({currentRegion.x.toFixed(1)}%, {currentRegion.y.toFixed(1)}%) |
            サイズ: {currentRegion.width.toFixed(1)}% × {currentRegion.height.toFixed(1)}%
          </span>
        </div>
      )}
    </div>
  );
}

export type { Region };
