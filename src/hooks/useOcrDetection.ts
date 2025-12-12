'use client';

import { useState, useCallback, useRef } from 'react';
import { createWorker, Worker, PSM } from 'tesseract.js';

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

interface OcrProblems {
  missing: number[];
  duplicates: { number: number; pages: number[] }[];
  unreadable: number[];
  mismatches: { pageNumber: number; expected: number; detected: number }[];
}

interface UseOcrDetectionReturn {
  ocrResults: Map<number, OcrResult>;
  problems: OcrProblems;
  isAnalyzing: boolean;
  progress: number;
  totalPages: number;
  analyzePages: (images: CroppedImage[], startPageNum: number) => Promise<void>;
  recalculateProblems: (startPageNum: number) => void;
  cancelAnalysis: () => void;
  clearResults: () => void;
}

const WORKER_COUNT = 4;
const MIN_CONFIDENCE = 30; // OCR信頼度の閾値を下げる

// 画像の前処理（コントラスト強調・二値化）
function preprocessImage(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      canvas.width = img.width;
      canvas.height = img.height;

      // 元の画像を描画
      ctx.drawImage(img, 0, 0);

      // 画像データを取得
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      // グレースケール変換 + コントラスト強調 + 二値化
      for (let i = 0; i < data.length; i += 4) {
        // グレースケール化
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

        // コントラスト強調（係数を上げる）
        const contrast = 1.5;
        const factor = (259 * (contrast * 100 + 255)) / (255 * (259 - contrast * 100));
        let enhanced = factor * (gray - 128) + 128;

        // 二値化（閾値128）
        const binary = enhanced > 128 ? 255 : 0;

        data[i] = binary;
        data[i + 1] = binary;
        data[i + 2] = binary;
      }

      ctx.putImageData(imageData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export default function useOcrDetection(): UseOcrDetectionReturn {
  const [ocrResults, setOcrResults] = useState<Map<number, OcrResult>>(new Map());
  const [problems, setProblems] = useState<OcrProblems>({ missing: [], duplicates: [], unreadable: [], mismatches: [] });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const cancelledRef = useRef(false);
  const workersRef = useRef<Worker[]>([]);

  const terminateWorkers = useCallback(async () => {
    for (const worker of workersRef.current) {
      try {
        await worker.terminate();
      } catch {
        // Worker may already be terminated
      }
    }
    workersRef.current = [];
  }, []);

  const cancelAnalysis = useCallback(() => {
    cancelledRef.current = true;
    terminateWorkers();
    setIsAnalyzing(false);
  }, [terminateWorkers]);

  const clearResults = useCallback(() => {
    setOcrResults(new Map());
    setProblems({ missing: [], duplicates: [], unreadable: [], mismatches: [] });
    setProgress(0);
    setTotalPages(0);
  }, []);

  // オフセット変更時にOCR結果を再利用して問題を再計算
  const recalculateProblems = useCallback((startPageNum: number) => {
    if (ocrResults.size === 0) return;

    const detectedNumbers = new Map<number, number[]>();
    const unreadable: number[] = [];
    const mismatches: { pageNumber: number; expected: number; detected: number }[] = [];

    for (const [pageNumber, result] of ocrResults) {
      if (result.detectedNumber === null || result.confidence < MIN_CONFIDENCE) {
        unreadable.push(pageNumber);
      } else {
        const existing = detectedNumbers.get(result.detectedNumber) || [];
        existing.push(pageNumber);
        detectedNumbers.set(result.detectedNumber, existing);

        const expectedNumber = pageNumber - startPageNum;
        if (result.detectedNumber !== expectedNumber) {
          mismatches.push({
            pageNumber,
            expected: expectedNumber,
            detected: result.detectedNumber,
          });
        }
      }
    }

    const duplicates: { number: number; pages: number[] }[] = [];
    for (const [num, pages] of detectedNumbers) {
      if (pages.length > 1) {
        duplicates.push({ number: num, pages: pages.sort((a, b) => a - b) });
      }
    }

    const missing: number[] = [];
    const pageCount = ocrResults.size;
    const expectedMin = 1 - startPageNum;
    const expectedMax = pageCount - startPageNum;

    for (let expectedNum = expectedMin; expectedNum <= expectedMax; expectedNum++) {
      if (!detectedNumbers.has(expectedNum)) {
        missing.push(expectedNum);
      }
    }

    setProblems({ missing, duplicates, unreadable, mismatches });
  }, [ocrResults]);

  const analyzePages = useCallback(async (images: CroppedImage[], startPageNum: number) => {
    if (images.length === 0) return;

    cancelledRef.current = false;
    setIsAnalyzing(true);
    setProgress(0);
    setTotalPages(images.length);
    setOcrResults(new Map());
    setProblems({ missing: [], duplicates: [], unreadable: [], mismatches: [] });

    const results = new Map<number, OcrResult>();
    let completed = 0;

    try {
      // Create workers with optimized settings
      const workers: Worker[] = [];
      for (let i = 0; i < WORKER_COUNT; i++) {
        const worker = await createWorker('eng+jpn', 1);
        // 数字認識に最適化したパラメータを設定
        await worker.setParameters({
          tessedit_char_whitelist: '0123456789',
          tessedit_pageseg_mode: PSM.SINGLE_LINE, // 単一行モード
        });
        workers.push(worker);
      }
      workersRef.current = workers;

      // Process images in parallel using worker pool
      const processImage = async (img: CroppedImage, workerIndex: number): Promise<OcrResult> => {
        if (cancelledRef.current) {
          throw new Error('Cancelled');
        }

        const worker = workers[workerIndex];

        try {
          // 画像を前処理
          const processedImage = await preprocessImage(img.dataUrl);

          const { data } = await worker.recognize(processedImage);
          const rawText = data.text.trim().replace(/\s+/g, ''); // 空白を除去
          const confidence = data.confidence;

          // Extract number from OCR result (複数の数字がある場合は最初のものを使用)
          const numberMatch = rawText.match(/\d+/);
          const detectedNumber = numberMatch ? parseInt(numberMatch[0], 10) : null;

          return {
            pageNumber: img.pageNumber,
            detectedNumber,
            rawText,
            confidence,
          };
        } catch (error) {
          return {
            pageNumber: img.pageNumber,
            detectedNumber: null,
            rawText: '',
            confidence: 0,
          };
        }
      };

      // Process in batches using worker pool
      const batchSize = WORKER_COUNT;
      for (let i = 0; i < images.length; i += batchSize) {
        if (cancelledRef.current) break;

        const batch = images.slice(i, i + batchSize);
        const batchPromises = batch.map((img, idx) =>
          processImage(img, idx % WORKER_COUNT)
        );

        const batchResults = await Promise.all(batchPromises);

        for (const result of batchResults) {
          results.set(result.pageNumber, result);
        }

        completed += batch.length;
        setProgress(completed);
        setOcrResults(new Map(results));
      }

      // Analyze results for problems
      // startPageNum(pageOffset)を使って期待番号との比較を行う
      if (!cancelledRef.current) {
        const detectedNumbers = new Map<number, number[]>(); // 検出番号 -> PDFページ番号リスト
        const unreadable: number[] = [];
        const mismatches: { pageNumber: number; expected: number; detected: number }[] = [];

        for (const [pageNumber, result] of results) {
          if (result.detectedNumber === null || result.confidence < MIN_CONFIDENCE) {
            unreadable.push(pageNumber);
          } else {
            const existing = detectedNumbers.get(result.detectedNumber) || [];
            existing.push(pageNumber);
            detectedNumbers.set(result.detectedNumber, existing);

            // 期待番号との不一致チェック
            const expectedNumber = pageNumber - startPageNum;
            if (result.detectedNumber !== expectedNumber) {
              mismatches.push({
                pageNumber,
                expected: expectedNumber,
                detected: result.detectedNumber,
              });
            }
          }
        }

        // Find duplicates (同じ番号が複数ページで検出された)
        const duplicates: { number: number; pages: number[] }[] = [];
        for (const [num, pages] of detectedNumbers) {
          if (pages.length > 1) {
            duplicates.push({ number: num, pages: pages.sort((a, b) => a - b) });
          }
        }

        // Find missing numbers (期待される番号の範囲内で欠落している番号)
        // OCR検出値ではなく、ページ数ベースで期待される範囲を使う
        const missing: number[] = [];
        const totalPages = images.length;

        // 期待される番号: (1 - startPageNum) から (totalPages - startPageNum) まで
        const expectedMin = 1 - startPageNum;
        const expectedMax = totalPages - startPageNum;

        for (let expectedNum = expectedMin; expectedNum <= expectedMax; expectedNum++) {
          if (!detectedNumbers.has(expectedNum)) {
            missing.push(expectedNum);
          }
        }

        setProblems({ missing, duplicates, unreadable, mismatches });
      }
    } catch (error) {
      console.error('OCR analysis error:', error);
    } finally {
      await terminateWorkers();
      setIsAnalyzing(false);
    }
  }, [terminateWorkers]);

  return {
    ocrResults,
    problems,
    isAnalyzing,
    progress,
    totalPages,
    analyzePages,
    recalculateProblems,
    cancelAnalysis,
    clearResults,
  };
}
