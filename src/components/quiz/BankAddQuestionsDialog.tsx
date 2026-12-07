import { useMemo, useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Plus, Search } from 'lucide-react';
import { QuestionBankItem } from '@/hooks/useQuestionBank';
import { getBankItemLevel, getBankItemTopic } from '@/utils/examBlueprint';
import { getQuestionTypeLabelAz } from '@/utils/assessmentSpec';

interface BankAddQuestionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bankQuestions: QuestionBankItem[];
  usedBankIds: Set<string>;
  onAddQuestions: (items: QuestionBankItem[]) => void;
}

export function BankAddQuestionsDialog({
  open,
  onOpenChange,
  bankQuestions,
  usedBankIds,
  onAddQuestions,
}: BankAddQuestionsDialogProps) {
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [selectedLevel, setSelectedLevel] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [pickedIds, setPickedIds] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setPickedIds([]);
      setSearch('');
    }
  }, [open]);

  const availableTopics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of bankQuestions) {
      if (usedBankIds.has(q.id)) continue;
      const t = getBankItemTopic(q);
      counts.set(t, (counts.get(t) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [bankQuestions, usedBankIds]);

  const filteredQuestions = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (usedBankIds.has(q.id)) return false;
      if (selectedTopic !== 'all' && getBankItemTopic(q) !== selectedTopic) return false;
      if (selectedLevel !== 'all' && getBankItemLevel(q) !== selectedLevel) return false;
      if (searchLower && !q.question_text.toLowerCase().includes(searchLower)) return false;
      return true;
    });
  }, [bankQuestions, usedBankIds, selectedTopic, selectedLevel, search]);

  const handleConfirm = () => {
    const chosen = filteredQuestions.filter((q) => pickedIds.includes(q.id));
    if (chosen.length === 0) return;
    onAddQuestions(chosen);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-academic-accent" />
            Sual Bankından Əlavə Sual Seç
          </DialogTitle>
          <DialogDescription>
            İstənilən mövzu və səviyyə üzrə sualları işarələyib imtahana əlavə edin.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <Select value={selectedTopic} onValueChange={setSelectedTopic}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Mövzu seçin" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Bütün mövzular</SelectItem>
              {availableTopics.map(([topic, count]) => (
                <SelectItem key={topic} value={topic}>
                  {topic} ({count})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={selectedLevel} onValueChange={setSelectedLevel}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Səviyyə" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Bütün səviyyələr</SelectItem>
              <SelectItem value="I">I səviyyə</SelectItem>
              <SelectItem value="II">II səviyyə</SelectItem>
              <SelectItem value="III">III səviyyə</SelectItem>
              <SelectItem value="IV">IV səviyyə</SelectItem>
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

        <ScrollArea className="flex-1 min-h-[240px] max-h-[420px] pr-2">
          {filteredQuestions.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Bu filtr üzrə əlavə ediləcək boş sual tapılmadı.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredQuestions.slice(0, 60).map((q) => {
                const checked = pickedIds.includes(q.id);
                const lvl = getBankItemLevel(q);
                const topic = getBankItemTopic(q);
                return (
                  <label
                    key={q.id}
                    className={`rounded-xl border p-3 flex items-start gap-2.5 cursor-pointer transition-colors ${
                      checked
                        ? 'border-academic-accent bg-academic-soft/40'
                        : 'border-academic-line bg-card hover:border-academic-accent/60'
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() =>
                        setPickedIds((prev) =>
                          prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                        )
                      }
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {q.subject && (
                          <Badge variant="secondary" className="text-[10px]">
                            {q.subject}
                          </Badge>
                        )}
                        {q.grade && (
                          <Badge variant="outline" className="text-[10px]">
                            {q.grade}
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px]">
                          {topic}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          Səv. {lvl}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {getQuestionTypeLabelAz(q.question_type)}
                        </Badge>
                      </div>
                      <p className="text-xs text-foreground leading-relaxed line-clamp-3">
                        {q.question_text}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground self-center">
            {pickedIds.length} sual seçilib
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Ləğv et
            </Button>
            <Button
              disabled={pickedIds.length === 0}
              onClick={handleConfirm}
              className="gap-1.5 bg-academic-accent text-white hover:bg-academic-accent-deep"
            >
              <Plus className="h-4 w-4" />
              Seçilmiş {pickedIds.length} sualı əlavə et
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
