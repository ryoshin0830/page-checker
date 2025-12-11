'use client';

import { useEffect, useState, useRef } from 'react';

interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CroppedPageGridProps {
  pdfUrl: string;
  numPages: number;
  region: Region;
  regionEven: Region | null;
  cropWidth: number;
  startPageNum: number;
  aspectRatio: number;
  onPageClick?: (pageNumber: number) => void;
}

interface CroppedImage {
  pageNumber: number;
  dataUrl: string;
}

export default function CroppedPageGrid({
  pdfUrl,
  numPages,
  region,
  regionEven,
  cropWidth,
  startPageNum,
  aspectRatio,
  onPageClick,
}: CroppedPageGridProps) {
  const [croppedImages, setCroppedImages] = useState<CroppedImage[]>([]);
  const [progress, setProgress] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const abortRef = useRef(false);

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

      // クロップ領域を切り出し
      const cropX = (activeRegion.x / 100) * scaledViewport.width;
      const cropY = (activeRegion.y / 100) * scaledViewport.height;
      const cropW = (activeRegion.width / 100) * scaledViewport.width;
      const cropH = (activeRegion.height / 100) * scaledViewport.height;

      const croppedCanvas = document.createElement('canvas');
      croppedCanvas.width = cropW;
      croppedCanvas.height = cropH;
      const croppedContext = croppedCanvas.getContext('2d')!;

      croppedContext.drawImage(
        canvas,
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
  }, [pdfUrl, numPages, region, regionEven, cropWidth, aspectRatio]);

  return (
    <div>
      {isProcessing && (
        <div className="mb-3 flex items-center gap-2 text-sm text-gray-600">
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-blue-500 border-t-transparent" />
          処理中... {progress} / {numPages} ページ
          <div className="flex-1 bg-gray-200 rounded-full h-2 max-w-xs">
            <div
              className="bg-blue-500 h-2 rounded-full transition-all"
              style={{ width: `${(progress / numPages) * 100}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {croppedImages.map(({ pageNumber, dataUrl }) => {
          const displayPageNum = pageNumber - startPageNum;
          return (
            <div key={pageNumber} className="flex flex-col items-center">
              <div
                className="overflow-hidden border border-gray-300 bg-white cursor-pointer hover:border-blue-500 transition-colors"
                style={{ width: cropWidth, height: cropHeight }}
                onClick={() => onPageClick?.(pageNumber)}
              >
                <img
                  src={dataUrl}
                  alt={`Page ${pageNumber}`}
                  style={{ width: cropWidth, height: cropHeight }}
                />
              </div>
              <div className="text-xs text-gray-600 mt-1 font-mono">
                {displayPageNum}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
