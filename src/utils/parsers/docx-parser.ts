import mammoth from 'mammoth';
import { parseMarkdownFull } from './markdown-parser';
import { ParseWarning, PreviewQuestion } from './types';

function htmlNodeToLines(node: Node, out: string[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (text.trim()) {
      out.push(text);
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'img') {
    const src = el.getAttribute('src');
    if (src && (src.startsWith('data:image/') || src.startsWith('http'))) {
      out.push(`\nŞəkil: ${src}\n`);
    }
    return;
  }

  if (tag === 'br') {
    out.push('\n');
    return;
  }

  const isBlock = [
    'p',
    'div',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'li',
    'tr',
    'blockquote',
  ].includes(tag);

  if (tag.startsWith('h') && el.textContent?.trim()) {
    const level = Number(tag[1]) || 1;
    out.push(`${'#'.repeat(Math.min(3, level))} `);
  }

  for (const child of Array.from(el.childNodes)) {
    htmlNodeToLines(child, out);
  }

  if (isBlock) {
    out.push('\n');
  }
}

/**
 * Word (.docx) faylını oxuyur, içindəki bütün şəkilləri data-URI kimi çıxarır
 * və Markdown parseri vasitəsilə suallara çevirir.
 */
export async function parseDocxImport(buffer: ArrayBuffer): Promise<{
  questions: PreviewQuestion[];
  warnings: ParseWarning[];
  rawText: string;
}> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const doc = new DOMParser().parseFromString(result.value, 'text/html');

  const chunks: string[] = [];
  htmlNodeToLines(doc.body, chunks);

  const rawText = chunks
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const parsed = parseMarkdownFull(rawText);
  return {
    questions: parsed.questions as PreviewQuestion[],
    warnings: parsed.warnings,
    rawText,
  };
}
