'use client';

import { useState, useEffect, useRef } from 'react';

interface UsePdfDocumentReturn {
  pdfUrl: string | null;
  numPages: number;
  isLoading: boolean;
  error: string | null;
  loadPdf: (file: File) => void;
  clearPdf: () => void;
}

export default function usePdfDocument(): UsePdfDocumentReturn {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pdfjsInitialized = useRef(false);

  const loadPdf = async (file: File) => {
    setIsLoading(true);
    setError(null);

    try {
      // 動的にpdf.jsをインポート（クライアントサイドのみ）
      const { pdfjs } = await import('react-pdf');

      // Worker設定（初回のみ）
      if (!pdfjsInitialized.current) {
        pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
        pdfjsInitialized.current = true;
      }

      // 既存のURLを解放
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }

      const url = URL.createObjectURL(file);
      setPdfUrl(url);

      // ページ数を取得
      const loadingTask = pdfjs.getDocument(url);
      const pdf = await loadingTask.promise;
      setNumPages(pdf.numPages);
    } catch (err) {
      setError('PDFの読み込みに失敗しました');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const clearPdf = () => {
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
    setPdfUrl(null);
    setNumPages(0);
    setError(null);
  };

  // コンポーネントアンマウント時にURLを解放
  useEffect(() => {
    return () => {
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }
    };
  }, [pdfUrl]);

  return {
    pdfUrl,
    numPages,
    isLoading,
    error,
    loadPdf,
    clearPdf,
  };
}
