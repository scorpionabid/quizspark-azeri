import { useMemo, useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { RefreshCw, Search, Sparkles, Check } from 'lucide-react';
import { QuestionBankItem } from '@/hooks/useQuestionBank';
import { PrintableQuestion } from '@/components/quiz/PrintableAssessmentView';
import {
  findSwapCandidates,
  getBankItemLevel,
  getBankItemTopic,
} from '@/utils/examBlueprint';
import { getQuestionTypeLabelAz } from '@/utils/assessmentSpec';

interface QuestionSwapDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentQuestion: PrintableQuestion | null;
  questionIndex: number | null;
  bankQuestions: QuestionBankItem[];
  usedBankIds: Set<string>;
  onSelectReplacement: (item: QuestionBankItem) => void;
}

export function QuestionSwapDialog({
  open,
  onOpenChange,
  currentQuestion,
  questionIndex,
  bankQuestions,
  usedBankIds,
  onSelectReplacement,
}: QuestionSwapDialogProps) {
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [sameTypeOnly, setSameTypeOnly] = useState<boolean>(false);
  const [sameLevelOnly, setSameLevelOnly] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');

  useEffect(() => {
    if (open && currentQuestion) {
      setSelectedTopic(currentQuestion.topic || 'all');
      setSameTypeOnly(false);
      setSameLevelOnly(false);
      setSearch('');
    }
  }, [open, currentQuestion]);

  const availableTopics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of bankQuestions) {
      if (usedBankIds.has(q.id)) continue;
      if (currentQuestion?.subjectLabel && q.subject && q.subject !== currentQuestion.subjectLabel) {
        continue;
      }
      const t = getBankItemTopic(q);
      counts.set(t, (counts.get(t) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [bankQuestions, usedBankIds, currentQuestion?.subjectLabel]);

  const candidates = useMemo(() => {
    if (!currentQuestion) return [];
    const pool = currentQuestion.subjectLabel
      ? bankQuestions.filter(
          (q) => !q.subject || q.subject === currentQuestion.subjectLabel
        )
      : bankQuestions;

    return findSwapCandidates(pool, currentQuestion, usedBankIds, {
      topic: selectedTopic,
      sameTypeOnly,
      sameLevelOnly,
      search,
    });
  }, [
    bankQuestions,
    currentQuestion,
    usedBankIds,
    selectedTopic,
    sameTypeOnly,
    sameLevelOnly,
    search,
  ]);

  if (!currentQuestion) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-academic-accent" />
            Sual {(questionIndex ?? 0) + 1}-i Sual Bankından Dəyişdir
          </DialogTitle>
          <DialogDescription>
            İstədiyiniz mövzunu (X mövzusu) seçin və ya uyğun suallar siyahısından əvəzləyici seçin.
          </DialogDescription>
        </DialogHeader>

        {/* Current Question Summary */}
        <div className="rounded-xl border border-academic-line bg-academic-surface/60 p-3 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="text-[10px]">
              Cari sual
            </Badge>
            {currentQuestion.topic && (
              <Badge variant="outline" className="text-[10px]">
                {currentQuestion.topic}
              </Badge>
            )}
            {currentQuestion.level && (
              <Badge variant="outline" className="text-[10px]">
                Səviyyə {currentQuestion.level}
              </Badge>
            )}
            <Badge variant="outline" className="text-[10px]">
              {getQuestionTypeLabelAz(currentQuestion.question_type)}
            </Badge>
          </div>
          <p className="text-foreground/90 line-clamp-2 leading-relaxed">
            {currentQuestion.question_text}
          </p>
        </div>

        {/* Filters */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Select value={selectedTopic} onValueChange={setSelectedTopic}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Mövzu seçin" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Bütün mövzular</SelectItem>
              {availableTopics.map(([topic, count]) => (
                <SelectItem key={topic} value={topic}>
                  {topic} ({count} uyğun)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Sual mətnində axtar..."
              className="h-9 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <Checkbox
                checked={sameLevelOnly}
                onCheckedChange={(c) => setSameLevelOnly(Boolean(c))}
              />
              <span>Yalnız eyni səviyyə ({currentQuestion.level || 'II'})</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <Checkbox
                checked={sameTypeOnly}
                onCheckedChange={(c) => setSameTypeOnly(Boolean(c))}
              />
              <span>Yalnız eyni tip</span>
            </label>
          </div>

          {candidates.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                onSelectReplacement(candidates[0].item);
                onOpenChange(false);
              }}
            >
              <Sparkles className="h-3.5 w-3.5 text-academic-accent" />
              Ən uyğun sualla dəyiş
            </Button>
          )}
        </div>

        {/* Candidates List */}
        <ScrollArea className="flex-1 min-h-[240px] max-h-[420px] pr-2">
          {candidates.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Bu filtr üzrə istifadə edilməmiş uyğun sual tapılmadı. Mövzunu &ldquo;Bütün mövzular&rdquo; olaraq dəyişib yoxlayın.
            </div>
          ) : (
            <div className="space-y-2">
              {candidates.slice(0, 40).map(({ item, reasons }) => {
                const lvl = getBankItemLevel(item);
                const topic = getBankItemTopic(item);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-academic-line bg-card p-3 hover:border-academic-accent/70 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {reasons.map((r) => (
                          <Badge
                            key={r}
                            className="bg-academic-soft text-academic-accent border-0 text-[10px]"
                          >
                            {r}
                          </Badge>
                        ))}
                        <Badge variant="outline" className="text-[10px]">
                          {topic}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          Səv. {lvl}
                        </Badge>
                        {item.grade && (
                          <Badge variant="outline" className="text-[10px]">
                            {item.grade}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-foreground leading-relaxed line-clamp-3">
                        {item.question_text}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      className="h-8 gap-1 text-xs shrink-0 bg-academic-accent text-white hover:bg-academic-accent-deep"
                      onClick={() => {
                        onSelectReplacement(item);
                        onOpenChange(false);
                      }}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Seç
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
