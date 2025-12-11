'use client';

import { useState, useCallback, useEffect } from 'react';
import dynamic from 'next/dynamic';
import PdfUploader from '@/components/PdfUploader';
import RegionSelector, { Region } from '@/components/RegionSelector';
import usePdfDocument from '@/hooks/usePdfDocument';

// SSR無効化
const CroppedPageGrid = dynamic(
  () => import('@/components/CroppedPageGrid'),
  { ssr: false }
);

export default function Home() {
  const { pdfUrl, numPages, isLoading, error, loadPdf } = usePdfDocument();
  const [selectorPageNum, setSelectorPageNum] = useState(1);
  const [selectorPageImage, setSelectorPageImage] = useState<string | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [regionEven, setRegionEven] = useState<Region | null>(null);
  const [useAlternating, setUseAlternating] = useState(false);
  const [cropWidth, setCropWidth] = useState(120);
  const [showGrid, setShowGrid] = useState(false);
  const [fullPageView, setFullPageView] = useState<number | null>(null);
  const [fullPageImage, setFullPageImage] = useState<string | null>(null);
  const [startPageNum, setStartPageNum] = useState(0);  // スキップするページ数（目次など）
  const [pdfAspectRatio, setPdfAspectRatio] = useState(1.414);  // PDFのアスペクト比（高さ/幅）

  const handleFileSelect = useCallback(
    (file: File) => {
      loadPdf(file);
      setRegion(null);
      setRegionEven(null);
      setShowGrid(false);
      setSelectorPageImage(null);
      setSelectorPageNum(1);
      setUseAlternating(false);
      setStartPageNum(0);
    },
    [loadPdf]
  );

  // 選択ページの画像を生成
  useEffect(() => {
    if (!pdfUrl || numPages === 0) return;

    const generatePageImage = async () => {
      const { pdfjs } = await import('react-pdf');
      const pdf = await pdfjs.getDocument(pdfUrl).promise;
      const page = await pdf.getPage(selectorPageNum);

      const viewport = page.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      if (!context) return;

      // アスペクト比を保存
      setPdfAspectRatio(viewport.height / viewport.width);

      const scale = 800 / viewport.width;
      const scaledViewport = page.getViewport({ scale });

      canvas.width = scaledViewport.width;
      canvas.height = scaledViewport.height;

      await page.render({
        canvasContext: context,
        viewport: scaledViewport,
        canvas: canvas,
      }).promise;

      setSelectorPageImage(canvas.toDataURL());
    };

    generatePageImage();
  }, [pdfUrl, numPages, selectorPageNum]);

  // フルページ表示用の画像を生成
  useEffect(() => {
    if (!pdfUrl || fullPageView === null) return;

    const generateFullPageImage = async () => {
      const { pdfjs } = await import('react-pdf');
      const pdf = await pdfjs.getDocument(pdfUrl).promise;
      const page = await pdf.getPage(fullPageView);

      const viewport = page.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      if (!context) return;

      const scale = 1200 / viewport.width;
      const scaledViewport = page.getViewport({ scale });

      canvas.width = scaledViewport.width;
      canvas.height = scaledViewport.height;

      await page.render({
        canvasContext: context,
        viewport: scaledViewport,
        canvas: canvas,
      }).promise;

      setFullPageImage(canvas.toDataURL());
    };

    setFullPageImage(null);
    generateFullPageImage();
  }, [pdfUrl, fullPageView]);

  const handleRegionSelect = useCallback((newRegion: Region) => {
    setRegion(newRegion);
    setShowGrid(false);
  }, []);

  const handleRegionSelectEven = useCallback((newRegion: Region) => {
    setRegionEven(newRegion);
    setShowGrid(false);
  }, []);

  const handleShowGrid = useCallback(() => {
    if (region && (!useAlternating || regionEven)) {
      setShowGrid(true);
    }
  }, [region, useAlternating, regionEven]);

  const handlePageClick = useCallback((pageNumber: number) => {
    setFullPageView(pageNumber);
  }, []);

  const handleCloseFullPage = useCallback(() => {
    setFullPageView(null);
    setFullPageImage(null);
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <header className="mb-4">
          <h1 className="text-xl font-bold text-gray-900">
            教科書ページチェッカー
          </h1>
          <p className="text-sm text-gray-600">
            ページ番号の領域を指定 → 全ページの該当部分を一覧表示 → 目視で欠落確認
          </p>
        </header>

        {/* Step 1: PDFアップロード */}
        <section className="bg-white rounded-lg shadow p-4 mb-4">
          <h2 className="text-sm font-semibold text-gray-700 mb-2">
            Step 1: PDFを選択
          </h2>
          <PdfUploader onFileSelect={handleFileSelect} />
          {isLoading && (
            <div className="mt-2 flex items-center gap-2 text-gray-600 text-sm">
              <div className="animate-spin rounded-full h-4 w-4 border-2 border-blue-500 border-t-transparent" />
              読み込み中...
            </div>
          )}
          {error && <div className="mt-2 text-red-500 text-sm">{error}</div>}
          {pdfUrl && numPages > 0 && (
            <div className="mt-2 text-green-600 font-medium text-sm">
              {numPages} ページ読み込み完了
            </div>
          )}
        </section>

        {/* Step 2: 領域選択 */}
        {selectorPageImage && (
          <section className="bg-white rounded-lg shadow p-4 mb-4">
            <h2 className="text-sm font-semibold text-gray-700 mb-2">
              Step 2: ページ番号の領域を選択
            </h2>

            {/* ページ選択 */}
            <div className="flex items-center gap-4 mb-3">
              <div className="flex items-center gap-2">
                <label className="text-sm text-gray-600">表示ページ:</label>
                <button
                  onClick={() => setSelectorPageNum(Math.max(1, selectorPageNum - 1))}
                  disabled={selectorPageNum <= 1}
                  className="px-2 py-1 text-sm bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
                >
                  ←
                </button>
                <input
                  type="number"
                  min={1}
                  max={numPages}
                  value={selectorPageNum}
                  onChange={(e) => setSelectorPageNum(Math.min(numPages, Math.max(1, parseInt(e.target.value) || 1)))}
                  className="w-16 px-2 py-1 text-sm border rounded text-center"
                />
                <span className="text-sm text-gray-500">/ {numPages}</span>
                <button
                  onClick={() => setSelectorPageNum(Math.min(numPages, selectorPageNum + 1))}
                  disabled={selectorPageNum >= numPages}
                  className="px-2 py-1 text-sm bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
                >
                  →
                </button>
              </div>

              {/* 交互モード切替 */}
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <input
                  type="checkbox"
                  checked={useAlternating}
                  onChange={(e) => {
                    setUseAlternating(e.target.checked);
                    setShowGrid(false);
                  }}
                  className="rounded"
                />
                奇数/偶数ページで位置が違う
              </label>
            </div>

            {/* 奇数ページ（または単一）領域選択 */}
            <div className="max-w-2xl">
              <p className="text-xs text-gray-500 mb-1">
                {useAlternating ? '奇数ページ（1,3,5...）の領域:' : 'ページ番号の領域をドラッグで選択:'}
              </p>
              <RegionSelector
                imageUrl={selectorPageImage}
                onRegionSelect={handleRegionSelect}
                currentRegion={region}
              />
            </div>

            {/* 偶数ページ領域選択（交互モード時） */}
            {useAlternating && (
              <div className="max-w-2xl mt-4">
                <p className="text-xs text-gray-500 mb-1">
                  偶数ページ（2,4,6...）の領域:
                  {numPages >= 2 && (
                    <button
                      onClick={() => setSelectorPageNum(selectorPageNum % 2 === 0 ? selectorPageNum : Math.min(numPages, selectorPageNum + 1))}
                      className="ml-2 text-blue-500 underline"
                    >
                      偶数ページへ移動
                    </button>
                  )}
                </p>
                <RegionSelector
                  imageUrl={selectorPageImage}
                  onRegionSelect={handleRegionSelectEven}
                  currentRegion={regionEven}
                />
              </div>
            )}

            {region && (!useAlternating || regionEven) && (
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <button
                  onClick={handleShowGrid}
                  className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm font-medium"
                >
                  全ページを表示
                </button>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-600">表示サイズ:</label>
                  <input
                    type="range"
                    min={60}
                    max={200}
                    value={cropWidth}
                    onChange={(e) => setCropWidth(parseInt(e.target.value, 10))}
                    className="w-24"
                  />
                  <span className="text-sm text-gray-500">{cropWidth}px</span>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-600">スキップ:</label>
                  <input
                    type="number"
                    min={0}
                    value={startPageNum}
                    onChange={(e) => setStartPageNum(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-16 px-2 py-1 text-sm border rounded text-center"
                  />
                  <span className="text-xs text-gray-500">ページ（目次など番号なしページ数）</span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Step 3: クロップ済みページ一覧 */}
        {showGrid && pdfUrl && region && (
          <section className="bg-white rounded-lg shadow p-4">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">
              Step 3: ページ番号を目視確認（{numPages}ページ）
            </h2>
            <p className="text-xs text-gray-500 mb-3">
              連番になっているか確認してください。抜けているページ番号があれば、そのページがスキャン漏れです。
              <span className="ml-2 text-blue-600">クリックで全体表示</span>
            </p>
            <CroppedPageGrid
              pdfUrl={pdfUrl}
              numPages={numPages}
              region={region}
              regionEven={useAlternating ? regionEven : null}
              cropWidth={cropWidth}
              startPageNum={startPageNum}
              aspectRatio={pdfAspectRatio}
              onPageClick={handlePageClick}
            />
          </section>
        )}

        {/* フルページモーダル */}
        {fullPageView !== null && (
          <div
            className="fixed inset-0 bg-black/70 flex items-center justify-center z-50"
            onClick={handleCloseFullPage}
          >
            <div className="relative max-w-4xl max-h-[90vh] overflow-auto bg-white rounded-lg shadow-xl">
              <button
                onClick={handleCloseFullPage}
                className="absolute top-2 right-2 z-10 px-3 py-1 bg-gray-800 text-white rounded hover:bg-gray-700 text-sm"
              >
                閉じる (P.{fullPageView})
              </button>
              {fullPageImage ? (
                <img
                  src={fullPageImage}
                  alt={`ページ ${fullPageView}`}
                  className="max-w-full h-auto"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <div className="w-96 h-96 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-500 border-t-transparent" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
