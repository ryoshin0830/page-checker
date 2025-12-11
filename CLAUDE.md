# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A Next.js 16 application for verifying scanned PDF textbooks have no missing pages. Users upload a PDF, select the region where page numbers appear, and the app displays cropped page number regions from all pages in a grid for visual verification of sequential numbering.

## Commands

- `npm run dev` - Start development server (http://localhost:3000)
- `npm run build` - Production build
- `npm run lint` - Run ESLint

## Tech Stack

- Next.js 16 with App Router and Turbopack
- React 19, TypeScript 5
- Tailwind CSS 4 (via @tailwindcss/postcss)
- react-pdf for PDF rendering (uses pdfjs-dist dynamically loaded from unpkg CDN)

## Architecture

**Main page** (`src/app/page.tsx`): Client component orchestrating the 3-step workflow:
1. PDF upload → 2. Region selection → 3. Cropped page grid display

**Components:**
- `PdfUploader` - Drag-and-drop file input
- `RegionSelector` - Interactive region selection on a PDF page image (coordinates in percentages)
- `CroppedPageGrid` - Renders cropped regions from all pages using virtualized batch processing (5 pages at a time)

**Hooks:**
- `usePdfDocument` - Manages PDF loading, page count, and URL lifecycle

**Key patterns:**
- `CroppedPageGrid` uses `dynamic()` with `ssr: false` to avoid server-side rendering issues with canvas/pdfjs
- PDF worker loaded from CDN: `//unpkg.com/pdfjs-dist@{version}/build/pdf.worker.min.mjs`
- Canvas aliased to `false` in next.config.ts to avoid node-canvas issues
- Region coordinates stored as percentages for resolution independence
- Supports alternating odd/even page regions for books with different left/right page layouts

## Path Aliases

- `@/*` maps to `./src/*`
