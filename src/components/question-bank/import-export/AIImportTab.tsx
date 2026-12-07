import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Loader2, Sparkles, Image as ImageIcon, X as CloseIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { useAIImport } from '@/hooks/useAIImport';
import { ImportPreviewTable } from '@/components/question-bank/ImportPreviewTable';
import { PreviewQuestion } from '@/utils/parsers/types';
import { renderPdfPagesToImages } from '@/utils/import-parsers';
import { AI_STAGE_LABELS } from './constants';

interface AIImportTabProps {
  importPreview: PreviewQuestion[];
  isImporting?: boolean;
  isCheckingDuplicates: boolean;
  isBulkEnhancing: boolean;
  onCheckDuplicates: () => Promise<void>;
  onBulkEnhance: () => Promise<void>;
  onImport: () => void;
  onPreviewChange: (questions: PreviewQuestion[]) => void;
  onResetImport: () => void;
}

export function AIImportTab({
  importPreview,
  isImporting,
  isCheckingDuplicates,
  isBulkEnhancing,
  onCheckDuplicates,
  onBulkEnhance,
  onImport,
  onPreviewChange,
  onResetImport,
}: AIImportTabProps) {
  const [aiPasteText, setAiPasteText] = useState('');
  const [aiImages, setAiImages] = useState<string[]>([]);
  const [isRenderingPdf, setIsRenderingPdf] = useState(false);
  const aiImageInputRef = useRef<HTMLInputElement>(null);
  const { importWithAI, isAiImporting, aiStage, aiProgress } = useAIImport();

  const handleClear = () => {
    setAiPasteText('');
    setAiImages([]);
    onResetImport();
  };

  const handleAIImport = async () => {
    onResetImport();
    const collected: PreviewQuestion[] = [];

    if (aiImages.length === 0) {
      const parsed = await importWithAI(aiPasteText || null, null);
      if (parsed) collected.push(...(parsed as PreviewQuestion[]));
    } else {
      for (let i = 0; i < aiImages.length; i++) {
        const parsed = await importWithAI(i === 0 ? aiPasteText || null : null, aiImages[i]);
        if (parsed) collected.push(...(parsed as PreviewQuestion[]));
      }
    }

    if (collected.length > 0) {
      onPreviewChange(collected);
      toast.success(`${collected.length} sual AI tərəfindən uğurla analiz edildi.`);
    }
  };

  const handleAiFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    for (const file of files) {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        setIsRenderingPdf(true);
        try {
          toast.info('PDF səhifələri oxunur...');
          const pages = await renderPdfPagesToImages(file, 5);
          if (pages.length > 0) {
            setAiImages((prev) => [...prev, ...pages]);
            toast.success(`PDF-dən ${pages.length} səhifə əlavə edildi`);
          }
        } catch {
          toast.error('PDF səhifələrini oxumaq mümkün olmadı');
        } finally {
          setIsRenderingPdf(false);
        }
      } else if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            setAiImages((prev) => [...prev, reader.result as string]);
          }
        };
        reader.readAsDataURL(file);
      }
    }
    e.target.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItems = items.filter((it) => it.type.startsWith('image/'));
    if (imageItems.length === 0) return;

    e.preventDefault();
    for (const item of imageItems) {
      const blob = item.getAsFile();
      if (!blob) continue;
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          setAiImages((prev) => [...prev, reader.result as string]);
          toast.success('Ekran şəkli (Ctrl+V) əlavə edildi');
        }
      };
      reader.readAsDataURL(blob);
    }
  };

  return (
    <div className="space-y-4 mt-4" onPaste={handlePaste}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium">
            Mətni yapışdırın, Ctrl+V ilə şəkil atın və ya PDF/şəkil yükləyin
          </label>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={handleClear}>
            Təmizlə
          </Button>
        </div>

        <Textarea
          placeholder="Məsələn: 1. Sual? A) Var1 B) Var2 ANSWER: A ..."
          className="min-h-[140px] font-mono text-sm resize-none"
          value={aiPasteText}
          onChange={(e) => setAiPasteText(e.target.value)}
        />

        {/* Image / PDF upload */}
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            className="flex-1 min-w-[180px] border-dashed h-20 flex-col gap-1.5"
            onClick={() => aiImageInputRef.current?.click()}
            disabled={isRenderingPdf}
          >
            <ImageIcon className="h-6 w-6 text-muted-foreground" />
            <span className="text-xs">
              {isRenderingPdf ? 'PDF səhifələri hazırlanır...' : 'Şəkil (çoxlu) və ya PDF Yüklə (OCR)'}
            </span>
          </Button>
          <input
            type="file"
            ref={aiImageInputRef}
            className="hidden"
            accept="image/*,.pdf"
            multiple
            onChange={handleAiFileSelect}
          />

          <AnimatePresence>
            {aiImages.map((imgSrc, idx) => (
              <motion.div
                key={`${idx}_${imgSrc.slice(20, 40)}`}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                className="relative w-20 h-20 rounded border overflow-hidden bg-muted group"
              >
                <img src={imgSrc} alt={`Preview ${idx + 1}`} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setAiImages((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1 right-1 bg-background/80 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {/* AI Progress */}
        <AnimatePresence>
          {isAiImporting && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-2 overflow-hidden"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {AI_STAGE_LABELS[aiStage] ?? 'Emal edilir...'}
                </span>
                <span>{aiProgress}%</span>
              </div>
              <Progress value={aiProgress} className="h-1.5" />
            </motion.div>
          )}
        </AnimatePresence>

        {importPreview.length === 0 && (
          <Button
            onClick={handleAIImport}
            disabled={isAiImporting || isRenderingPdf || (!aiPasteText && aiImages.length === 0)}
            className="w-full premium-gradient border-0 text-white font-bold"
          >
            {isAiImporting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                AI Analiz Edir...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 mr-2" />
                Analiz Et və Sualları Çıxar
              </>
            )}
          </Button>
        )}

        <AnimatePresence>
          {importPreview.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="space-y-3"
            >
              <ImportPreviewTable
                questions={importPreview}
                onChange={onPreviewChange}
                onCheckDuplicates={onCheckDuplicates}
                isCheckingDuplicates={isCheckingDuplicates}
                onBulkEnhance={onBulkEnhance}
                isBulkEnhancing={isBulkEnhancing}
              />
              <Button onClick={onImport} disabled={isImporting} className="w-full">
                {isImporting ? 'Import edilir...' : `${importPreview.length} Sualı Banka Əlavə Et`}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="text-[10px] text-muted-foreground text-center bg-muted/30 p-2 rounded">
        Qeyd: AI mürəkkəb formatları, əlyazmaları və ya fotoşəkilləri analiz edə bilər. Düzgünlüyü
        yoxlamağı unutmayın.
      </p>
    </div>
  );
}
