import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { QuestionBankItem } from '@/hooks/useQuestionBank';
import { PreviewQuestion } from '@/utils/parsers/types';
import {
  parseAiken,
  parseGIFT,
  parseMarkdownFull,
  ParseWarning,
  readFileWithEncoding,
  detectFormat,
  parseJsonImport,
  parseCsvImport,
  parseMoodleXML,
  parseExcelImport,
  parseDocxImport,
  parsePdfImport,
} from '@/utils/import-parsers';
import { formatQuestionsForImport } from '@/components/question-bank/import-export/utils';
import { ImportFormat } from '@/components/question-bank/import-export/constants';
import { isValidQuestion } from '@/components/question-bank/import-preview/utils';

/**
 * Converts a base64 data URI to a File, uploads it to the question-images
 * Supabase bucket and returns the public URL.  Returns null on failure.
 */
async function uploadBase64Image(dataUri: string): Promise<string | null> {
  try {
    const [header, b64] = dataUri.split(',');
    if (!header || !b64) return null;
    const mimeMatch = header.match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const ext  = mime.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png';

    const byteChars = atob(b64);
    const bytes     = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);

    const blob     = new Blob([bytes], { type: mime });
    const fileName = `${crypto.randomUUID()}.${ext}`;

    const { data, error } = await supabase.storage
      .from('question-images')
      .upload(fileName, blob);

    if (error) return null;

    const { data: { publicUrl } } = supabase.storage
      .from('question-images')
      .getPublicUrl(data.path);

    return publicUrl;
  } catch {
    return null;
  }
}

/**
 * Data-URI (base64) şəkilləri Supabase `question-images` bucket-inə yükləyir.
 * Həm Moodle XML, həm də Markdown importunda istifadə olunur.
 * Dublikat şəkillər (eyni base64) bir dəfə yüklənir.
 */
async function hydrateEmbeddedImages(
  questions: PreviewQuestion[],
): Promise<PreviewQuestion[]> {
  const totalImages = questions.reduce((sum, q) => {
    let n = q.question_image_url?.startsWith('data:') ? 1 : 0;
    if (q.option_images) {
      n += Object.values(q.option_images as Record<string, string>)
        .filter((v) => v.startsWith('data:')).length;
    }
    return sum + n;
  }, 0);

  if (totalImages === 0) return questions;

  toast.info(`${totalImages} şəkil yüklənir...`);
  let uploadedCount = 0;
  let failedCount = 0;
  let dedupCount = 0;

  // Deduplication cache: base64 fingerprint → Supabase public URL
  const dedupCache = new Map<string, string>();

  const getOrUpload = async (uri: string): Promise<string | null> => {
    const fp = `${uri.length}:${uri.slice(5, 69)}`;
    if (dedupCache.has(fp)) { dedupCount++; return dedupCache.get(fp)!; }
    const url = await uploadBase64Image(uri);
    if (url) { dedupCache.set(fp, url); uploadedCount++; } else { failedCount++; }
    return url;
  };

  // Process in parallel batches of 5 for faster bulk image hydration
  const CONCURRENCY = 5;
  const updated: PreviewQuestion[] = [...questions];
  for (let start = 0; start < updated.length; start += CONCURRENCY) {
    const slice = updated.slice(start, start + CONCURRENCY);
    const hydratedSlice = await Promise.all(
      slice.map(async (q) => {
        const next = { ...q };

        if (next.question_image_url?.startsWith('data:')) {
          next.question_image_url = await getOrUpload(next.question_image_url);
        }

        if (next.option_images) {
          const uploadedOpts: Record<number, string> = {};
          for (const [idxStr, uri] of Object.entries(
            next.option_images as Record<string, string>,
          )) {
            const idx = Number(idxStr);
            if (uri.startsWith('data:')) {
              const url = await getOrUpload(uri);
              if (url) uploadedOpts[idx] = url;
            } else {
              uploadedOpts[idx] = uri;
            }
          }
          next.option_images = Object.keys(uploadedOpts).length ? uploadedOpts : null;
        }

        return next;
      }),
    );
    for (let j = 0; j < hydratedSlice.length; j++) {
      updated[start + j] = hydratedSlice[j];
    }
  }

  const dedupNote = dedupCount > 0 ? ` (${dedupCount} dublikat keçildi)` : '';
  if (failedCount > 0) {
    toast.warning(`${uploadedCount} şəkil yükləndi, ${failedCount} uğursuz oldu${dedupNote}.`);
  } else {
    toast.success(`${uploadedCount} şəkil uğurla yükləndi${dedupNote}.`);
  }

  return updated;
}

interface ImportStats {
  total: number;
  invalid: number;
}

interface UseImportPreviewReturn {
  importPreview: PreviewQuestion[];
  setImportPreview: React.Dispatch<React.SetStateAction<PreviewQuestion[]>>;
  importError: string | null;
  importWarnings: ParseWarning[];
  importProgress: number;
  importStats: ImportStats | null;
  isCheckingDuplicates: boolean;
  isBulkEnhancing: boolean;
  resetImportState: () => void;
  processFile: (file: File, format: ImportFormat) => Promise<void>;
  processPastedText: (text: string) => Promise<void>;
  handleCheckDuplicates: () => Promise<void>;
  handleBulkEnhance: () => Promise<void>;
  handleImport: (
    onImport: (questions: Omit<QuestionBankItem, 'id' | 'created_at' | 'updated_at'>[]) => void,
  ) => void;
}

export function useImportPreview(): UseImportPreviewReturn {
  const [importPreview, setImportPreview] = useState<PreviewQuestion[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<ParseWarning[]>([]);
  const [importProgress, setImportProgress] = useState(0);
  const [importStats, setImportStats] = useState<ImportStats | null>(null);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
  const [isBulkEnhancing, setIsBulkEnhancing] = useState(false);

  const resetImportState = useCallback(() => {
    setImportError(null);
    setImportPreview([]);
    setImportWarnings([]);
    setImportProgress(0);
    setImportStats(null);
  }, []);

  const processFile = useCallback(async (file: File, _format: ImportFormat): Promise<void> => {
    resetImportState();
    try {
      const lowerName = file.name.toLowerCase();
      let parsed: PreviewQuestion[] = [];
      let invalidCount = 0;

      if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const r = parseExcelImport(buffer);
        parsed = await hydrateEmbeddedImages(r.questions);
        invalidCount = r.invalidCount;
      } else if (lowerName.endsWith('.docx')) {
        const buffer = await file.arrayBuffer();
        const r = await parseDocxImport(buffer);
        setImportWarnings(r.warnings);
        invalidCount = r.warnings.filter((w) => w.severity === 'error').length;
        parsed = await hydrateEmbeddedImages(r.questions);
      } else if (lowerName.endsWith('.pdf')) {
        const r = await parsePdfImport(file);
        if (r.questions.length === 0) {
          throw new Error(
            'PDF faylından strukturlaşdırılmış sual tapılmadı (skan edilmiş və ya xüsusi formatlı ola bilər). "Ağıllı Import (AI)" bölməsində PDF-i yükləyərək OCR ilə oxuda bilərsiniz.'
          );
        }
        setImportWarnings(r.warnings);
        invalidCount = r.warnings.filter((w) => w.severity === 'error').length;
        parsed = await hydrateEmbeddedImages(r.questions);
      } else {
        const content = await readFileWithEncoding(file);
        const detected = detectFormat(content);

        if (detected === 'json') {
          const r = parseJsonImport(content);
          parsed = r.questions;
          invalidCount = r.invalidCount;
        } else if (detected === 'csv') {
          const r = parseCsvImport(content);
          parsed = r.questions;
          invalidCount = r.invalidCount;
        } else if (detected === 'aiken') {
          parsed = parseAiken(content) as PreviewQuestion[];
        } else if (detected === 'gift') {
          parsed = parseGIFT(content) as PreviewQuestion[];
        } else if (detected === 'moodle_xml') {
          const r = parseMoodleXML(content);

          // Propagate XML parse errors as user-visible messages
          if (r.parseError && r.questions.length === 0) {
            throw new Error(r.parseError);
          }

          parsed = r.questions;
          invalidCount = r.invalidCount;
          parsed = await hydrateEmbeddedImages(parsed);
        } else {
          const result = parseMarkdownFull(content);
          parsed = result.questions as PreviewQuestion[];
          setImportWarnings(result.warnings);
          invalidCount = result.warnings.filter((w) => w.severity === 'error').length;

          // Markdown içindəki data-URI şəkilləri də avtomatik yüklə
          parsed = await hydrateEmbeddedImages(parsed);
        }
      }

      if (parsed.length === 0) {
        throw new Error('Faylda heç bir sual tapılmadı. Zəhmət olmasa formatın düzgün olmasına əmin olun.');
      }

      setImportStats({ total: parsed.length + invalidCount, invalid: invalidCount });
      setImportPreview(parsed);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Fayl oxunarkən xəta baş verdi');
    }
  }, [resetImportState]);

  const processPastedText = useCallback(async (text: string): Promise<void> => {
    resetImportState();
    try {
      const trimmed = text.trim();
      if (!trimmed) {
        throw new Error('Zəhmət olmasa sual mətnini yapışdırın.');
      }
      const detected = detectFormat(trimmed);
      let parsed: PreviewQuestion[] = [];
      let invalidCount = 0;

      if (detected === 'json') {
        const r = parseJsonImport(trimmed);
        parsed = r.questions;
        invalidCount = r.invalidCount;
      } else if (detected === 'aiken') {
        parsed = parseAiken(trimmed) as PreviewQuestion[];
      } else if (detected === 'gift') {
        parsed = parseGIFT(trimmed) as PreviewQuestion[];
      } else {
        const result = parseMarkdownFull(trimmed);
        parsed = result.questions as PreviewQuestion[];
        setImportWarnings(result.warnings);
        invalidCount = result.warnings.filter((w) => w.severity === 'error').length;
        parsed = await hydrateEmbeddedImages(parsed);
      }

      if (parsed.length === 0) {
        throw new Error('Yapışdırılan mətndən sual tanınmadı. AI ilə oxumaq üçün "Ağıllı Import (AI)" bölməsini sınayın.');
      }

      setImportStats({ total: parsed.length + invalidCount, invalid: invalidCount });
      setImportPreview(parsed);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Mətn emal edilərkən xəta baş verdi');
    }
  }, [resetImportState]);

  const handleCheckDuplicates = useCallback(async (): Promise<void> => {
    if (importPreview.length === 0) return;
    setIsCheckingDuplicates(true);

    try {
      const checkCount = importPreview.length;
      toast.info(`${checkCount} sual üçün sürətli dublikat yoxlanışı aparılır...`);

      const existingSet = new Set<string>();
      const rawTexts = Array.from(
        new Set(importPreview.map((q) => q.question_text.trim()).filter(Boolean))
      );

      // Query in chunks of 50 directly against question_bank
      const CHUNK_SIZE = 50;
      for (let i = 0; i < rawTexts.length; i += CHUNK_SIZE) {
        const chunk = rawTexts.slice(i, i + CHUNK_SIZE);
        const { data, error } = await supabase
          .from('question_bank')
          .select('question_text')
          .in('question_text', chunk);
        if (!error && data) {
          for (const row of data) {
            if (row.question_text) {
              existingSet.add(row.question_text.toLowerCase().trim());
            }
          }
        }
      }

      // Also detect duplicates within the same import batch
      const seenInBatch = new Set<string>();
      let dupCount = 0;
      const updatedPreview = importPreview.map((q) => {
        const norm = q.question_text.toLowerCase().trim();
        const isDup = existingSet.has(norm) || seenInBatch.has(norm);
        seenInBatch.add(norm);
        if (isDup) dupCount++;
        return isDup ? { ...q, potential_duplicate: true } : { ...q, potential_duplicate: false };
      });

      setImportPreview(updatedPreview);
      toast.success(
        dupCount > 0
          ? `Yoxlanış tamamlandı: ${dupCount} dublikat aşkarlandı.`
          : 'Dublikat aşkarlanmadı.'
      );
    } catch (err) {
      console.error('Duplicate check error:', err);
      toast.error('Dublikat yoxlanışı zamanı xəta baş verdi');
    } finally {
      setIsCheckingDuplicates(false);
    }
  }, [importPreview]);

  const handleBulkEnhance = useCallback(async (): Promise<void> => {
    if (importPreview.length === 0) return;
    setIsBulkEnhancing(true);

    try {
      const targetCount = importPreview.length;
      if (targetCount > 10) {
        const proceed = window.confirm(`Diqqət: Sistemdə ${targetCount} sual mövcuddur. İdxal olunan bütün sualları eyni anda Süni İntellektlə təkmilləşdirmək API xərci yarada bilər və proses gecikəcək. Yenə də davam etmək istəyirsiniz?`);
        if (!proceed) {
          setIsBulkEnhancing(false);
          return;
        }
      }

      const updatedPreview = [...importPreview];
      toast.info(`${targetCount} sual üçün AI təkmilləşdirilməsi aparılır (bu bölmə vaxt apara bilər)...`);

      for (let i = 0; i < targetCount; i++) {
        const q = updatedPreview[i];

        if (!q.explanation || !q.tags || q.tags.length === 0) {
          const result = await supabase.functions.invoke('enhance-question', {
            body: {
              questionText: q.question_text,
              action: 'analyze_full',
              options: Array.isArray(q.options) ? q.options : undefined,
              language: 'az',
            },
          });

          if (!result.error && result.data) {
            const data = result.data;
            updatedPreview[i] = {
              ...q,
              explanation: q.explanation ?? data.explanation,
              tags: q.tags?.length ? q.tags : data.tags,
              bloom_level: q.bloom_level ?? data.bloom_level,
              difficulty: q.difficulty ?? data.difficulty,
            };
          }
        }
      }

      setImportPreview(updatedPreview);
      toast.success('Toplu təkmilləşdirmə tamamlandı.');
    } catch (err) {
      console.error('Bulk enhance error:', err);
      toast.error('Toplu təkmilləşdirmə zamanı xəta baş verdi');
    } finally {
      setIsBulkEnhancing(false);
    }
  }, [importPreview]);

  const handleImport = useCallback(
    (onImport: (questions: Omit<QuestionBankItem, 'id' | 'created_at' | 'updated_at'>[]) => void): void => {
      const validQuestions = importPreview.filter(q => isValidQuestion(q, importWarnings));
      onImport(formatQuestionsForImport(validQuestions));
      resetImportState();
    },
    [importPreview, importWarnings, resetImportState],
  );

  return {
    importPreview,
    setImportPreview,
    importError,
    importWarnings,
    importProgress,
    importStats,
    isCheckingDuplicates,
    isBulkEnhancing,
    resetImportState,
    processFile,
    processPastedText,
    handleCheckDuplicates,
    handleBulkEnhance,
    handleImport,
  };
}
