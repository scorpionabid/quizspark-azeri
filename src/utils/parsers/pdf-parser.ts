import { parseMarkdownFull } from './markdown-parser';
import { ParseWarning, PreviewQuestion } from './types';

async function getPdfJs() {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
  return pdfjsLib;
}

/**
 * PDF faylından sətir quruluşunu qoruyaraq mətn çıxarır.
 */
export async function extractPdfRawText(file: File, maxPages = 25): Promise<string> {
  const pdfjsLib = await getPdfJs();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const totalPages = Math.min(pdf.numPages, maxPages);
  const pageTexts: string[] = [];

  for (let p = 1; p <= totalPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if (!('str' in item)) continue;
      currentLine += (currentLine ? ' ' : '') + item.str;
      if ('hasEOL' in item && item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    if (lines.length > 0) pageTexts.push(lines.join('\n'));
  }

  return pageTexts.join('\n\n').trim();
}

/**
 * PDF faylının səhifələrini şəkil (data:image/png;base64) formatına çevirir (OCR / AI import üçün).
 */
export async function renderPdfPagesToImages(file: File, maxPages = 5): Promise<string[]> {
  const pdfjsLib = await getPdfJs();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const totalPages = Math.min(pdf.numPages, maxPages);
  const images: string[] = [];

  for (let p = 1; p <= totalPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    images.push(canvas.toDataURL('image/png'));
  }

  return images;
}

/**
 * PDF faylından sualları çıxarır (mətn əsaslı PDF-lər üçün birbaşa parse).
 */
export async function parsePdfImport(file: File): Promise<{
  questions: PreviewQuestion[];
  warnings: ParseWarning[];
  rawText: string;
}> {
  const rawText = await extractPdfRawText(file);
  if (!rawText) {
    return { questions: [], warnings: [], rawText: '' };
  }
  const parsed = parseMarkdownFull(rawText);
  return {
    questions: parsed.questions as PreviewQuestion[],
    warnings: parsed.warnings,
    rawText,
  };
}
