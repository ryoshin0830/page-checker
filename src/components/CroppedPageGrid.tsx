'use client';

import { useEffect, useState, useRef, useCallback, useLayoutEffect } from 'react';

interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CroppedImage {
  pageNumber: number;
  dataUrl: string;
}

interface OcrResult {
  pageNumber: number;
  detectedNumber: number | null;
  rawText: string;
  confidence: number;
}

interface CroppedPageGridProps {
  pdfUrl: string;
  numPages: number;
  region: Region;
  regionEven: Region | null;
  cropWidth: number;
  startPageNum: number;
  aspectRatio: number;
  markedPages: Set<number>;
  problemPages: Set<number>;
  ocrResults?: Map<number, OcrResult>;
  showOnlyMarked: boolean;
  isRotated?: boolean;
  onPageClick?: (pageNumber: number) => void;
  onToggleMark?: (pageNumber: number) => void;
  onImagesReady?: (images: CroppedImage[]) => void;
}

export default function CroppedPageGrid({
  pdfUrl,
  numPages,
  region,
  regionEven,
  cropWidth,
  startPageNum,
  aspectRatio,
  markedPages,
  problemPages,
  ocrResults,
  showOnlyMarked,
  isRotated = false,
  onPageClick,
  onToggleMark,
  onImagesReady,
}: CroppedPageGridProps) {
  const [croppedImages, setCroppedImages] = useState<CroppedImage[]>([]);
  const [progress, setProgress] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const abortRef = useRef(false);

  // onImagesReadyをrefで保持して依存配列から除外
  const onImagesReadyRef = useRef(onImagesReady);
  useLayoutEffect(() => {
    onImagesReadyRef.current = onImagesReady;
  }, [onImagesReady]);

  // クロップ後の表示サイズを計算
  const cropHeight = (cropWidth * region.height * aspectRatio) / region.width;

  useEffect(() => {
    abortRef.current = false;
    setCroppedImages([]);
    setProgress(0);
    setIsProcessing(true);

    const generateCroppedImages = async () => {
      const { pdfjs } = await import('react-pdf');

      // Worker設定
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
      }

      const pdf = await pdfjs.getDocument(pdfUrl).promise;
      const results: CroppedImage[] = [];

      // バッチ処理（5ページずつ並列処理）
      const batchSize = 5;
      for (let i = 0; i < numPages; i += batchSize) {
        if (abortRef.current) break;

        const batch = [];
        for (let j = i; j < Math.min(i + batchSize, numPages); j++) {
          batch.push(processPage(pdf, j + 1));
        }

        const batchResults = await Promise.all(batch);
        results.push(...batchResults);

        setCroppedImages([...results]);
        setProgress(Math.min(results.length, numPages));
      }

      setIsProcessing(false);

      // Notify parent that images are ready (refを使用)
      if (onImagesReadyRef.current && results.length > 0) {
        onImagesReadyRef.current(results);
      }
    };

    const processPage = async (pdf: any, pageNumber: number): Promise<CroppedImage> => {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });

      // このページで使う領域を決定
      const isEvenPage = pageNumber % 2 === 0;
      const activeRegion = (isEvenPage && regionEven) ? regionEven : region;

      // クロップに必要な解像度でレンダリング
      // cropWidth px が activeRegion.width % に対応
      const scale = (cropWidth / activeRegion.width * 100) / viewport.width;
      const scaledViewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;

      canvas.width = scaledViewport.width;
      canvas.height = scaledViewport.height;

      await page.render({
        canvasContext: context,
        viewport: scaledViewport,
      }).promise;

      // 180°回転が有効な場合、レンダリング後に回転
      let sourceCanvas = canvas;
      if (isRotated) {
        const rotatedCanvas = document.createElement('canvas');
        rotatedCanvas.width = canvas.width;
        rotatedCanvas.height = canvas.height;
        const rotatedContext = rotatedCanvas.getContext('2d')!;
        rotatedContext.translate(canvas.width / 2, canvas.height / 2);
        rotatedContext.rotate(Math.PI);
        rotatedContext.translate(-canvas.width / 2, -canvas.height / 2);
        rotatedContext.drawImage(canvas, 0, 0);
        sourceCanvas = rotatedCanvas;
      }

      // クロップ領域を切り出し
      // ユーザーは回転後の画像で領域を選択しているので、
      // 回転後のsourceCanvasに対して座標をそのまま適用する
      const cropX = (activeRegion.x / 100) * sourceCanvas.width;
      const cropY = (activeRegion.y / 100) * sourceCanvas.height;
      const cropW = (activeRegion.width / 100) * sourceCanvas.width;
      const cropH = (activeRegion.height / 100) * sourceCanvas.height;

      const croppedCanvas = document.createElement('canvas');
      croppedCanvas.width = cropW;
      croppedCanvas.height = cropH;
      const croppedContext = croppedCanvas.getContext('2d')!;

      croppedContext.drawImage(
        sourceCanvas,
        cropX, cropY, cropW, cropH,
        0, 0, cropW, cropH
      );

      return {
        pageNumber,
        dataUrl: croppedCanvas.toDataURL('image/jpeg', 0.8),
      };
    };

    generateCroppedImages();

    return () => {
      abortRef.current = true;
    };
  }, [pdfUrl, numPages, region, regionEven, cropWidth, aspectRatio, isRotated]);
  // 注意: onImagesReadyはrefで保持しているため依存配列から除外

  const handleMarkClick = useCallback((e: React.MouseEvent, pageNumber: number) => {
    e.stopPropagation();
    onToggleMark?.(pageNumber);
  }, [onToggleMark]);

  // Filter images if showOnlyMarked is true
  const displayedImages = showOnlyMarked
    ? croppedImages.filter(img => markedPages.has(img.pageNumber))
    : croppedImages;

  return (
    <div>
      {isProcessing && (
        <div className="mb-4 p-3 bg-indigo-50 rounded-lg">
          <div className="flex items-center gap-3 text-sm text-indigo-700">
            <div className="animate-spin rounded-full h-4 w-4 border-2 border-indigo-500 border-t-transparent" />
            <span className="font-medium">処理中... {progress} / {numPages} ページ</span>
          </div>
          <div className="mt-2 bg-indigo-100 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-indigo-500 h-full rounded-full transition-all duration-300"
              style={{ width: `${(progress / numPages) * 100}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3" role="list" aria-label="クロップされたページ一覧">
        {displayedImages.map(({ pageNumber, dataUrl }) => {
          const displayPageNum = pageNumber - startPageNum;
          const isMarked = markedPages.has(pageNumber);
          const isProblem = problemPages.has(pageNumber);
          const ocrResult = ocrResults?.get(pageNumber);

          return (
            <div
              key={pageNumber}
              className="flex flex-col items-center group"
              role="listitem"
            >
              <div
                className={`relative overflow-hidden rounded-lg bg-white cursor-pointer transition-all duration-200 ${
                  isProblem
                    ? 'ring-2 ring-red-500 shadow-red-100 shadow-md'
                    : isMarked
                    ? 'ring-2 ring-amber-500 shadow-amber-100 shadow-md'
                    : 'ring-1 ring-gray-200 hover:ring-2 hover:ring-indigo-400 hover:shadow-md'
                }`}
                style={{ width: cropWidth, height: cropHeight }}
                onClick={() => onPageClick?.(pageNumber)}
                role="button"
                aria-label={`ページ ${displayPageNum} を表示${isMarked ? '（マーク済み）' : ''}${isProblem ? '（問題あり）' : ''}`}
                aria-pressed={isMarked}
              >
                <img
                  src={dataUrl}
                  alt={`Page ${pageNumber}`}
                  style={{ width: cropWidth, height: cropHeight }}
                  className="object-cover"
                />

                {/* Mark button */}
                <button
                  onClick={(e) => handleMarkClick(e, pageNumber)}
                  className={`absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                    isMarked
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'bg-white/80 text-gray-400 opacity-0 group-hover:opacity-100 hover:bg-amber-100 hover:text-amber-600'
                  }`}
                  aria-label={isMarked ? 'マークを解除' : 'マークする'}
                  aria-pressed={isMarked}
                >
                  <svg className="w-3.5 h-3.5" fill={isMarked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                  </svg>
                </button>

                {/* Problem badge */}
                {isProblem && (
                  <div className="absolute top-1 left-1 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center">
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                  </div>
                )}
              </div>

              <div className="mt-1.5 flex items-center gap-1">
                <span className={`text-xs font-mono ${
                  isProblem ? 'text-red-600 font-semibold' : isMarked ? 'text-amber-600 font-semibold' : 'text-gray-600'
                }`}>
                  {displayPageNum}
                </span>
                {ocrResult && (
                  <span className={`text-xs px-1.5 py-0.5 rounded ${
                    ocrResult.detectedNumber !== null
                      ? 'bg-slate-100 text-slate-700'
                      : 'bg-amber-100 text-amber-700'
                  }`}>
                    {ocrResult.detectedNumber !== null ? ocrResult.detectedNumber : '?'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showOnlyMarked && displayedImages.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          <svg className="w-12 h-12 mx-auto text-gray-300 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
          </svg>
          <p className="text-sm">マークされたページはありません</p>
        </div>
      )}
    </div>
  );
}

export type { CroppedImage };
