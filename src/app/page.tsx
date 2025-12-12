'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import PdfUploader from '@/components/PdfUploader';
import RegionSelector, { Region } from '@/components/RegionSelector';
import StepIndicator from '@/components/StepIndicator';
import usePdfDocument from '@/hooks/usePdfDocument';
import useOcrDetection from '@/hooks/useOcrDetection';
import type { CroppedImage } from '@/components/CroppedPageGrid';

// SSR無効化
const CroppedPageGrid = dynamic(
  () => import('@/components/CroppedPageGrid'),
  { ssr: false }
);

export default function Home() {
  const { pdfUrl, numPages, isLoading, error, loadPdf } = usePdfDocument();
  const {
    ocrResults,
    problems,
    isAnalyzing,
    progress: ocrProgress,
    totalPages: ocrTotalPages,
    analyzePages,
    recalculateProblems,
    cancelAnalysis,
    clearResults,
  } = useOcrDetection();

  const [selectorPageNum, setSelectorPageNum] = useState(1);
  const [selectorPageImage, setSelectorPageImage] = useState<string | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [regionEven, setRegionEven] = useState<Region | null>(null);
  const [useAlternating, setUseAlternating] = useState(false);
  const [cropWidth, setCropWidth] = useState(120);
  const [showGrid, setShowGrid] = useState(false);
  const [fullPageView, setFullPageView] = useState<number | null>(null);
  const [fullPageImage, setFullPageImage] = useState<string | null>(null);
  const [pageOffset, setPageOffset] = useState(0); // マイナス対応: PDF1ページ目が表す実際のページ番号のオフセット
  const [pdfAspectRatio, setPdfAspectRatio] = useState(1.414);
  const [isRotated, setIsRotated] = useState(false); // 180°回転ON/OFF

  // New states for marking and filtering
  const [markedPages, setMarkedPages] = useState<Set<number>>(new Set());
  const [showOnlyMarked, setShowOnlyMarked] = useState(false);
  const [croppedImages, setCroppedImages] = useState<CroppedImage[]>([]);

  // OCR初回実行フラグ
  const initialOcrDone = useRef(false);

  // Calculate problem pages from OCR results (problems から直接取得)
  const problemPages = useMemo(() => {
    const pages = new Set<number>();

    // 読み取り不可のページ
    for (const pageNum of problems.unreadable) {
      pages.add(pageNum);
    }

    // 重複しているページ
    for (const { pages: duplicatePages } of problems.duplicates) {
      for (const pageNum of duplicatePages) {
        pages.add(pageNum);
      }
    }

    // 期待番号と不一致のページ
    for (const { pageNumber } of problems.mismatches) {
      pages.add(pageNumber);
    }

    return pages;
  }, [problems]);

  // Calculate steps for indicator
  const steps = useMemo(() => [
    { number: 1, label: 'PDF選択', completed: !!pdfUrl, active: !pdfUrl },
    { number: 2, label: '領域選択', completed: !!region, active: !!pdfUrl && !region },
    { number: 3, label: '確認', completed: false, active: !!region && showGrid },
  ], [pdfUrl, region, showGrid]);

  const handleFileSelect = useCallback(
    (file: File) => {
      loadPdf(file);
      setRegion(null);
      setRegionEven(null);
      setShowGrid(false);
      setSelectorPageImage(null);
      setSelectorPageNum(1);
      setUseAlternating(false);
      setPageOffset(0);
      setMarkedPages(new Set());
      setShowOnlyMarked(false);
      setCroppedImages([]);
      clearResults();
      initialOcrDone.current = false; // OCRフラグをリセット
    },
    [loadPdf, clearResults]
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

      setPdfAspectRatio(viewport.height / viewport.width);

      const scale = 2.5;
      const scaledViewport = page.getViewport({ scale });

      canvas.width = scaledViewport.width;
      canvas.height = scaledViewport.height;

      await page.render({
        canvasContext: context,
        viewport: scaledViewport,
        canvas: canvas,
      }).promise;

      // 180°回転が有効な場合
      if (isRotated) {
        const rotatedCanvas = document.createElement('canvas');
        rotatedCanvas.width = canvas.width;
        rotatedCanvas.height = canvas.height;
        const rotatedContext = rotatedCanvas.getContext('2d')!;
        rotatedContext.translate(canvas.width / 2, canvas.height / 2);
        rotatedContext.rotate(Math.PI);
        rotatedContext.translate(-canvas.width / 2, -canvas.height / 2);
        rotatedContext.drawImage(canvas, 0, 0);
        setSelectorPageImage(rotatedCanvas.toDataURL());
      } else {
        setSelectorPageImage(canvas.toDataURL());
      }
    };

    generatePageImage();
  }, [pdfUrl, numPages, selectorPageNum, isRotated]);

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

      // 180°回転が有効な場合
      if (isRotated) {
        const rotatedCanvas = document.createElement('canvas');
        rotatedCanvas.width = canvas.width;
        rotatedCanvas.height = canvas.height;
        const rotatedContext = rotatedCanvas.getContext('2d')!;
        rotatedContext.translate(canvas.width / 2, canvas.height / 2);
        rotatedContext.rotate(Math.PI);
        rotatedContext.translate(-canvas.width / 2, -canvas.height / 2);
        rotatedContext.drawImage(canvas, 0, 0);
        setFullPageImage(rotatedCanvas.toDataURL());
      } else {
        setFullPageImage(canvas.toDataURL());
      }
    };

    setFullPageImage(null);
    generateFullPageImage();
  }, [pdfUrl, fullPageView, isRotated]);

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

  const toggleMark = useCallback((pageNum: number) => {
    setMarkedPages(prev => {
      const next = new Set(prev);
      if (next.has(pageNum)) {
        next.delete(pageNum);
      } else {
        next.add(pageNum);
      }
      return next;
    });
  }, []);

  // 画像準備完了時のコールバック（OCRは自動実行しない）
  const handleImagesReady = useCallback((images: CroppedImage[]) => {
    setCroppedImages(images);
  }, []);

  // 初回のみOCRを自動実行
  useEffect(() => {
    if (croppedImages.length > 0 && !initialOcrDone.current && !isAnalyzing) {
      initialOcrDone.current = true;
      analyzePages(croppedImages, pageOffset);
    }
  }, [croppedImages, isAnalyzing, analyzePages, pageOffset]);

  // 手動でOCRを再実行
  const handleRunOcr = useCallback(() => {
    if (croppedImages.length > 0) {
      analyzePages(croppedImages, pageOffset);
    }
  }, [croppedImages, pageOffset, analyzePages]);

  // オフセット変更時に問題を再計算（OCR結果がある場合のみ）
  useEffect(() => {
    if (ocrResults.size > 0 && initialOcrDone.current) {
      recalculateProblems(pageOffset);
    }
  }, [pageOffset, ocrResults.size, recalculateProblems]);

  // Keyboard navigation with proper dependencies and input field check
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if in input field
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }

      if (fullPageView !== null) {
        switch (e.key) {
          case 'Escape':
            handleCloseFullPage();
            break;
          case 'ArrowLeft':
            e.preventDefault();
            setFullPageView(Math.max(1, fullPageView - 1));
            break;
          case 'ArrowRight':
            e.preventDefault();
            setFullPageView(Math.min(numPages, fullPageView + 1));
            break;
          case 'm':
          case 'M':
            toggleMark(fullPageView);
            break;
        }
      } else if (showGrid) {
        switch (e.key) {
          case 'f':
          case 'F':
            setShowOnlyMarked(prev => !prev);
            break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fullPageView, numPages, showGrid, handleCloseFullPage, toggleMark]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/30">
      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <header className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-200">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Page Checker</h1>
              <p className="text-sm text-gray-500">PDF ページ番号検証ツール</p>
            </div>
          </div>
          {numPages > 0 && (
            <div className="flex items-center gap-3">
              {markedPages.size > 0 && (
                <span className="px-3 py-1 bg-amber-100 text-amber-700 rounded-full text-sm font-medium">
                  {markedPages.size} 件マーク中
                </span>
              )}
              <span className="px-3 py-1 bg-indigo-100 text-indigo-700 rounded-full text-sm font-medium">
                {numPages} ページ
              </span>
            </div>
          )}
        </header>

        {/* Step Indicator */}
        <StepIndicator steps={steps} />

        {/* Step 1: PDFアップロード */}
        <section className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 p-5 mb-4">
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold">1</span>
            PDFを選択
          </h2>
          <PdfUploader onFileSelect={handleFileSelect} />
          {isLoading && (
            <div className="mt-3 flex items-center gap-2 text-indigo-600 text-sm">
              <div className="animate-spin rounded-full h-4 w-4 border-2 border-indigo-500 border-t-transparent" />
              読み込み中...
            </div>
          )}
          {error && <div className="mt-3 text-red-500 text-sm bg-red-50 px-3 py-2 rounded-lg">{error}</div>}
        </section>

        {/* Step 2: 領域選択 */}
        {selectorPageImage && (
          <section className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 p-5 mb-4">
            <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold">2</span>
              ページ番号の領域を選択
            </h2>

            {/* ページ選択 */}
            <div className="flex flex-wrap items-center gap-4 mb-4 p-3 bg-gray-50 rounded-lg">
              <div className="flex items-center gap-2">
                <label className="text-sm text-gray-600 font-medium">表示ページ:</label>
                <button
                  onClick={() => setSelectorPageNum(Math.max(1, selectorPageNum - 1))}
                  disabled={selectorPageNum <= 1}
                  className="px-2.5 py-1.5 text-sm bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  ←
                </button>
                <input
                  type="number"
                  min={1}
                  max={numPages}
                  value={selectorPageNum}
                  onChange={(e) => setSelectorPageNum(Math.min(numPages, Math.max(1, parseInt(e.target.value) || 1)))}
                  className="w-16 px-2 py-1.5 text-sm border border-gray-200 rounded-lg text-center focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
                <span className="text-sm text-gray-500">/ {numPages}</span>
                <button
                  onClick={() => setSelectorPageNum(Math.min(numPages, selectorPageNum + 1))}
                  disabled={selectorPageNum >= numPages}
                  className="px-2.5 py-1.5 text-sm bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  →
                </button>
              </div>

              {/* 180°回転トグル */}
              <button
                onClick={() => setIsRotated(!isRotated)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  isRotated
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                180°回転
              </button>

              {/* 交互モード切替 */}
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAlternating}
                  onChange={(e) => {
                    setUseAlternating(e.target.checked);
                    setShowGrid(false);
                  }}
                  className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>奇数/偶数ページで位置が違う</span>
              </label>
            </div>

            {/* 領域選択 */}
            {useAlternating ? (
              <div className="flex gap-6">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-gray-500 mb-2 flex items-center gap-1">
                    <span className="w-4 h-4 rounded bg-indigo-100 text-indigo-600 flex items-center justify-center text-[10px] font-bold">奇</span>
                    奇数ページ（1,3,5...）
                  </p>
                  <RegionSelector
                    imageUrl={selectorPageImage}
                    onRegionSelect={handleRegionSelect}
                    currentRegion={region}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-gray-500 mb-2 flex items-center gap-1">
                    <span className="w-4 h-4 rounded bg-purple-100 text-purple-600 flex items-center justify-center text-[10px] font-bold">偶</span>
                    偶数ページ（2,4,6...）
                    {numPages >= 2 && (
                      <button
                        onClick={() => setSelectorPageNum(selectorPageNum % 2 === 0 ? selectorPageNum : Math.min(numPages, selectorPageNum + 1))}
                        className="ml-2 text-indigo-600 hover:text-indigo-700 underline text-xs"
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
              </div>
            ) : (
              <div>
                <RegionSelector
                  imageUrl={selectorPageImage}
                  onRegionSelect={handleRegionSelect}
                  currentRegion={region}
                />
              </div>
            )}

            {region && (!useAlternating || regionEven) && (
              <div className="mt-5 flex flex-wrap items-center gap-4 p-4 bg-indigo-50 rounded-lg">
                <button
                  onClick={handleShowGrid}
                  className="px-5 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 text-sm font-medium shadow-sm transition-colors"
                >
                  全ページを表示
                </button>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-600">サイズ:</label>
                  <input
                    type="range"
                    min={60}
                    max={200}
                    value={cropWidth}
                    onChange={(e) => setCropWidth(parseInt(e.target.value, 10))}
                    className="w-24 accent-indigo-600"
                  />
                  <span className="text-sm text-gray-500 w-12">{cropWidth}px</span>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-600">オフセット:</label>
                  <input
                    type="number"
                    value={pageOffset}
                    onChange={(e) => setPageOffset(parseInt(e.target.value) || 0)}
                    className="w-20 px-2 py-1.5 text-sm border border-gray-200 rounded-lg text-center focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  />
                  <span className="text-xs text-gray-500">
                    (1P→{1 - pageOffset})
                  </span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Step 3: クロップ済みページ一覧 */}
        {showGrid && pdfUrl && region && (
          <section className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold">3</span>
                ページ番号を目視確認（{numPages}ページ）
              </h2>

              <div className="flex flex-wrap items-center gap-3">
                {/* OCR Status/Button */}
                {isAnalyzing ? (
                  <button
                    onClick={cancelAnalysis}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span className="animate-spin rounded-full h-3 w-3 border-2 border-red-600 border-t-transparent" />
                      OCR中止 ({ocrProgress}/{ocrTotalPages})
                    </span>
                  </button>
                ) : ocrResults.size > 0 ? (
                  <button
                    onClick={handleRunOcr}
                    disabled={croppedImages.length === 0}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    再検出
                  </button>
                ) : (
                  <span className="px-3 py-1.5 rounded-lg text-sm bg-gray-100 text-gray-500">
                    OCR待機中...
                  </span>
                )}

                {/* Filter toggle */}
                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showOnlyMarked}
                    onChange={(e) => setShowOnlyMarked(e.target.checked)}
                    className="rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>マーク済みのみ表示</span>
                </label>
              </div>
            </div>

            {/* OCR Problems Summary */}
            {(problems.missing.length > 0 || problems.duplicates.length > 0 || problems.unreadable.length > 0 || problems.mismatches.length > 0) && (
              <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg" role="alert" aria-live="polite">
                <h3 className="text-sm font-semibold text-red-800 mb-2 flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  問題を検出しました
                </h3>
                <div className="space-y-1 text-sm text-red-700">
                  {problems.mismatches.length > 0 && (
                    <p>番号不一致: {problems.mismatches.length}件
                      <span className="text-xs ml-1">
                        ({problems.mismatches.slice(0, 5).map(m => `P${m.pageNumber}: 期待${m.expected}→検出${m.detected}`).join(', ')}
                        {problems.mismatches.length > 5 && '...'})</span>
                    </p>
                  )}
                  {problems.missing.length > 0 && (
                    <p>欠落番号: {problems.missing.join(', ')}</p>
                  )}
                  {problems.duplicates.length > 0 && (
                    <p>重複番号: {problems.duplicates.map(d => `${d.number} (ページ ${d.pages.join(', ')})`).join('; ')}</p>
                  )}
                  {problems.unreadable.length > 0 && (
                    <p>読取不可: {problems.unreadable.length}ページ</p>
                  )}
                </div>
              </div>
            )}

            {/* OCR成功時のサマリー */}
            {ocrResults.size > 0 && problems.missing.length === 0 && problems.duplicates.length === 0 && problems.unreadable.length === 0 && problems.mismatches.length === 0 && (
              <div className="mb-4 p-4 bg-emerald-50 border border-emerald-200 rounded-lg" role="status" aria-live="polite">
                <p className="text-sm font-medium text-emerald-800 flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  全ページのOCR番号が期待通りです
                </p>
              </div>
            )}

            <p className="text-xs text-gray-500 mb-4">
              連番になっているか確認してください。抜けているページ番号があれば、そのページがスキャン漏れです。
              <span className="ml-2 text-indigo-600">クリックで全体表示 | ★でマーク | ← → で移動 | M でマーク切替</span>
            </p>

            <CroppedPageGrid
              pdfUrl={pdfUrl}
              numPages={numPages}
              region={region}
              regionEven={useAlternating ? regionEven : null}
              cropWidth={cropWidth}
              startPageNum={pageOffset}
              aspectRatio={pdfAspectRatio}
              markedPages={markedPages}
              problemPages={problemPages}
              ocrResults={ocrResults}
              showOnlyMarked={showOnlyMarked}
              isRotated={isRotated}
              onPageClick={handlePageClick}
              onToggleMark={toggleMark}
              onImagesReady={handleImagesReady}
            />
          </section>
        )}

        {/* フルページモーダル */}
        {fullPageView !== null && (
          <div
            className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 backdrop-blur-sm"
            onClick={handleCloseFullPage}
            role="dialog"
            aria-modal="true"
            aria-label={`ページ ${fullPageView} の詳細表示`}
          >
            <div className="relative max-w-4xl max-h-[90vh] overflow-auto bg-white rounded-xl shadow-2xl">
              {/* Modal header */}
              <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-2 bg-white/95 backdrop-blur border-b border-gray-200">
                <div className="flex items-center gap-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setFullPageView(Math.max(1, fullPageView - 1));
                    }}
                    disabled={fullPageView <= 1}
                    className="px-3 py-1.5 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed text-sm transition-colors"
                  >
                    ← 前
                  </button>
                  <span className="text-sm font-medium text-gray-700">
                    ページ {fullPageView - pageOffset} ({fullPageView}/{numPages})
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setFullPageView(Math.min(numPages, fullPageView + 1));
                    }}
                    disabled={fullPageView >= numPages}
                    className="px-3 py-1.5 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed text-sm transition-colors"
                  >
                    次 →
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleMark(fullPageView);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      markedPages.has(fullPageView)
                        ? 'bg-amber-500 text-white hover:bg-amber-600'
                        : 'bg-gray-100 text-gray-700 hover:bg-amber-100 hover:text-amber-700'
                    }`}
                    aria-pressed={markedPages.has(fullPageView)}
                  >
                    {markedPages.has(fullPageView) ? '★ マーク済み' : '☆ マーク'}
                  </button>
                  <button
                    onClick={handleCloseFullPage}
                    className="px-3 py-1.5 bg-gray-800 text-white rounded-lg hover:bg-gray-700 text-sm transition-colors"
                  >
                    閉じる
                  </button>
                </div>
              </div>

              {fullPageImage ? (
                <img
                  src={fullPageImage}
                  alt={`ページ ${fullPageView}`}
                  className="max-w-full h-auto"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <div className="w-96 h-96 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-4 border-indigo-500 border-t-transparent" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
