import { useState } from 'react';
import {
  Database,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Hash,
  Calculator,
  ChevronDown,
  RotateCcw,
  Plus,
  Trash2,
  Eye,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ALL_SCHOOL_SUBJECTS, SCHOOL_GRADES } from '@/lib/constants/subjects';
import { QuestionBankItem } from '@/hooks/useQuestionBank';
import {
  BankTopicStats,
  TopicBlueprintSlot,
  QuestionRowPlanItem,
  buildDefaultRowPlan,
  getBankItemLevel,
  getBankItemTopic,
} from '@/utils/examBlueprint';
import { getQuestionTypeLabelAz } from '@/utils/assessmentSpec';

// ─── 1. KSQ.AZ Style 2-Column Subject + Multi-Grade + Topics Selector ────────

interface KsqTopicSelectorProps {
  assessmentType: 'msi' | 'ksq' | 'bsq' | 'sinaq';
  subject: string;
  onSelectSubject: (subject: string) => void;
  subjectCounts: Record<string, number>;
  selectedGrades: string[];
  onToggleGrade: (grade: string) => void;
  onSelectMixedGrades: () => void;
  topicStats: BankTopicStats[];
  isLoading: boolean;
  includeUntagged: boolean;
  onToggleIncludeUntagged: (val: boolean) => void;
  selectedSlots: TopicBlueprintSlot[];
  onToggleTopic: (stat: BankTopicStats) => void;
  onSelectAllTopics: () => void;
  bankQuestions?: QuestionBankItem[];
  onToggleManualQuestion?: (stat: BankTopicStats, questionId: string) => void;
}

export function KsqTopicSelector({
  assessmentType,
  subject,
  onSelectSubject,
  subjectCounts,
  selectedGrades,
  onToggleGrade,
  onSelectMixedGrades,
  topicStats,
  isLoading,
  includeUntagged,
  onToggleIncludeUntagged,
  selectedSlots,
  onToggleTopic,
  onSelectAllTopics,
  bankQuestions = [],
  onToggleManualQuestion,
}: KsqTopicSelectorProps) {
  const [expandedTopic, setExpandedTopic] = useState<string | null>(null);
  const selectedTopicsSet = new Set(selectedSlots.map((s) => s.topic));
  const slotByTopic = new Map(selectedSlots.map((s) => [s.topic, s]));

  // Show subjects with questions first, then remaining standard school subjects
  const orderedSubjects = Array.from(
    new Set([...Object.keys(subjectCounts), ...ALL_SCHOOL_SUBJECTS])
  ).sort((a, b) => (subjectCounts[b] || 0) - (subjectCounts[a] || 0) || a.localeCompare(b, 'az'));

  return (
    <div className="space-y-4">
      {/* Top Grade Selector Bar: 1-11 + Qarışıq */}
      <div className="academic-card p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Sinif (tək, bir neçə və ya qarışıq seçin)
          </span>
          <label className="flex items-center gap-2 text-xs cursor-pointer text-muted-foreground">
            <Checkbox
              checked={includeUntagged}
              onCheckedChange={(c) => onToggleIncludeUntagged(Boolean(c))}
            />
            <span>Sinif/fənn qeyd olunmayanları da göstər</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onSelectMixedGrades}
            className={`h-9 px-3 rounded-lg text-xs font-semibold border transition-colors ${
              selectedGrades.length === 0
                ? 'bg-academic-accent text-white border-academic-accent'
                : 'bg-card border-academic-line text-foreground hover:border-academic-accent'
            }`}
          >
            Qarışıq (Hamısı)
          </button>
          {SCHOOL_GRADES.map((g) => {
            const gStr = String(g);
            const active = selectedGrades.includes(gStr);
            return (
              <button
                key={g}
                type="button"
                onClick={() => onToggleGrade(gStr)}
                className={`h-9 min-w-[38px] px-2.5 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${
                  active
                    ? 'bg-academic-accent text-white border-academic-accent'
                    : 'bg-card border-academic-line text-foreground hover:border-academic-accent'
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Column Split: Left Subject Sidebar + Right Topics Panel */}
      <div className="grid gap-4 lg:grid-cols-[260px_1fr] items-start">
        {/* Left: Subjects List */}
        <aside className="academic-card p-3 space-y-1.5">
          <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Fənn
          </p>
          <div className="max-h-[420px] overflow-y-auto space-y-1 pr-1">
            {orderedSubjects.map((subj) => {
              const active = subject === subj;
              const cnt = subjectCounts[subj] || 0;
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => onSelectSubject(subj)}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-left transition-colors ${
                    active
                      ? 'bg-academic-soft text-academic-accent font-bold'
                      : 'text-foreground/85 hover:bg-academic-surface'
                  }`}
                >
                  <span className="truncate">{subj}</span>
                  <span
                    className={`tabular-nums text-[11px] shrink-0 ${
                      cnt > 0 ? 'font-semibold text-academic-accent' : 'text-muted-foreground/60'
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: Topics List for Selected Subject + Grade(s) */}
        <div className="academic-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-bold text-academic-ink">
                {subject}{' '}
                <span className="text-sm font-normal text-muted-foreground">
                  ·{' '}
                  {selectedGrades.length === 0
                    ? 'Qarışıq siniflər'
                    : selectedGrades.map((g) => `${g}-ci`).join(', ') + ' sinif'}
                </span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {assessmentType === 'msi'
                  ? 'MSİ bir mövzu üzrə hazırlanır: siyahıdan bir mövzu seçin.'
                  : 'İmtahana salınacaq mövzuları işarələyin («bankda N» nişanı hazır sual sayını göstərir).'}
              </p>
            </div>

            {assessmentType !== 'msi' && topicStats.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSelectAllTopics}
                className="h-8 text-xs border-academic-line"
              >
                Hamısını seç ({topicStats.length})
              </Button>
            )}
          </div>

          {isLoading ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              Mövzular yüklənir...
            </div>
          ) : topicStats.length === 0 ? (
            <div className="rounded-xl border border-dashed border-academic-line p-6 text-center space-y-2">
              <p className="text-sm font-medium text-foreground">
                Bu fənn və sinif seçimi üzrə Sual Bankında mövzu tapılmadı.
              </p>
              <p className="text-xs text-muted-foreground">
                Yuxarıda &ldquo;Qarışıq (Hamısı)&rdquo; seçə, &ldquo;Sinif/fənn qeyd olunmayanları da göstər&rdquo; işarəsini aça və ya 3-cü addımda AI ilə yeni suallar yarada bilərsiniz.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-academic-line/70 rounded-xl border border-academic-line overflow-hidden">
              {topicStats.map((stat) => {
                const isSelected = selectedTopicsSet.has(stat.topic);
                const slot = slotByTopic.get(stat.topic);
                const manualIds = slot?.selectedQuestionIds ?? [];
                const isExpanded = expandedTopic === stat.topic;
                const topicQuestions = isExpanded
                  ? bankQuestions.filter((q) => getBankItemTopic(q) === stat.topic)
                  : [];

                return (
                  <div key={stat.topic} className="bg-card">
                    <div
                      onClick={() => onToggleTopic(stat)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onToggleTopic(stat);
                        }
                      }}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-academic-soft/50'
                          : 'bg-card hover:bg-academic-surface/60'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => onToggleTopic(stat)}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-0.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-sm font-medium text-foreground block leading-snug">
                            {stat.topic}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-muted-foreground tabular-nums">
                            {(['I', 'II', 'III', 'IV'] as const).map((lvl) =>
                              stat.levelCounts[lvl] > 0 ? (
                                <span key={lvl} className="rounded bg-muted px-1.5 py-0.5">
                                  {lvl}: {stat.levelCounts[lvl]}
                                </span>
                              ) : null
                            )}
                            {manualIds.length > 0 && (
                              <span className="rounded bg-academic-accent/15 text-academic-accent font-semibold px-1.5 py-0.5">
                                {manualIds.length} əllə seçilib
                              </span>
                            )}
                            {stat.standards.slice(0, 2).map((std) => (
                              <span key={std} className="inline-flex items-center gap-0.5 font-mono">
                                <Hash className="h-2.5 w-2.5" />
                                {std}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {bankQuestions.length > 0 && onToggleManualQuestion && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedTopic((prev) =>
                                prev === stat.topic ? null : stat.topic
                              );
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                              isExpanded
                                ? 'border-academic-accent bg-academic-accent text-white'
                                : 'border-academic-line bg-card text-foreground hover:border-academic-accent'
                            }`}
                            title="Mövzu daxilindəki suallara bax və seç"
                          >
                            <Eye className="h-3 w-3" />
                            Suallara bax
                          </button>
                        )}
                        <span className="rounded-lg bg-academic-soft px-2.5 py-1 text-xs font-semibold text-academic-accent tabular-nums">
                          bankda {stat.count}
                        </span>
                      </div>
                    </div>

                    {isExpanded && onToggleManualQuestion && (
                      <div className="border-t border-academic-line/60 bg-academic-surface/40 px-3.5 py-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            Bu mövzudakı suallar ({topicQuestions.length}) — istədiklərinizi işarələyin (işarələməsəniz avtomatik seçilər):
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedTopic(null)}
                            className="font-semibold text-academic-accent hover:underline"
                          >
                            Bağla
                          </button>
                        </div>
                        <div className="max-h-[260px] overflow-y-auto divide-y divide-academic-line/50 rounded-lg border border-academic-line bg-card">
                          {topicQuestions.map((q) => {
                            const qChecked = manualIds.includes(q.id);
                            const qLvl = getBankItemLevel(q);
                            return (
                              <label
                                key={q.id}
                                className={`flex items-start gap-2.5 px-3 py-2 text-xs cursor-pointer transition-colors ${
                                  qChecked ? 'bg-academic-soft/40' : 'hover:bg-academic-surface/40'
                                }`}
                              >
                                <Checkbox
                                  checked={qChecked}
                                  onCheckedChange={() => onToggleManualQuestion(stat, q.id)}
                                  className="mt-0.5"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Badge variant="outline" className="text-[10px]">
                                      Səv. {qLvl}
                                    </Badge>
                                    <Badge variant="outline" className="text-[10px]">
                                      {getQuestionTypeLabelAz(q.question_type)}
                                    </Badge>
                                    {q.grade && (
                                      <Badge variant="outline" className="text-[10px]">
                                        {q.grade}
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="text-foreground/90 line-clamp-2">
                                    {q.question_text}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── 2. Topic-Points Blueprint Matrix ────────────────────────────────────────

interface BankBlueprintMatrixProps {
  sourceMode: 'bank' | 'hybrid';
  slots: TopicBlueprintSlot[];
  topicStatsMap: Map<string, BankTopicStats>;
  onUpdateSlot: (topic: string, updater: (slot: TopicBlueprintSlot) => TopicBlueprintSlot) => void;
  onRemoveSlot: (topic: string) => void;
  onNormalizeBlueprintTo100: () => void;
}

export function BankBlueprintMatrix({
  sourceMode,
  slots,
  topicStatsMap,
  onUpdateSlot,
  onRemoveSlot,
  onNormalizeBlueprintTo100,
}: BankBlueprintMatrixProps) {
  const totalQuestions = slots.reduce((s, slot) => s + slot.count, 0);
  const totalPoints = slots.reduce((s, slot) => {
    const stat = topicStatsMap.get(slot.topic);
    const unitPts = slot.useBankWeight
      ? (stat?.avgWeight ?? slot.pointsPerQuestion)
      : slot.pointsPerQuestion;
    return s + Math.round(slot.count * unitPts);
  }, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-academic-ink">
            Mövzu-Bal Blueprint Matrisi
          </h3>
          <p className="text-xs text-muted-foreground">
            Hər mövzudan neçə sual götürüləcəyini, çətinlik paylanmasını və hər sualın balını təyin edin.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onNormalizeBlueprintTo100}
          disabled={totalQuestions === 0}
          className="h-8 gap-1.5 text-xs border-academic-line"
        >
          <Calculator className="h-3.5 w-3.5 text-academic-accent" />
          100 bala böl
        </Button>
      </div>

      {slots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-academic-line p-6 text-center text-sm text-muted-foreground">
          Heç bir mövzu seçilməyib. Zəhmət olmasa 2-ci addıma qayıdıb mövzu seçin.
        </div>
      ) : (
        <div className="space-y-2.5">
          {slots.map((slot) => {
            const stat = topicStatsMap.get(slot.topic);
            const available = stat?.count ?? 0;
            const shortage = Math.max(0, slot.count - available);
            const estUnit = slot.useBankWeight
              ? (stat?.avgWeight ?? slot.pointsPerQuestion)
              : slot.pointsPerQuestion;
            const rowPoints = Math.round(slot.count * estUnit);

            return (
              <div
                key={slot.topic}
                className="rounded-xl border border-academic-line bg-card p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold text-sm text-foreground">{slot.topic}</span>
                    <Badge variant="secondary" className="text-[11px] tabular-nums">
                      Bazada: {available} sual
                    </Badge>
                    {shortage > 0 && (
                      <Badge
                        variant="outline"
                        className={`text-[11px] gap-1 ${
                          sourceMode === 'hybrid'
                            ? 'border-academic-accent/40 bg-academic-soft text-academic-accent'
                            : 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {sourceMode === 'hybrid' ? (
                          <>
                            <Sparkles className="h-3 w-3" /> +{shortage} AI tamamlayacaq
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="h-3 w-3" /> Max {available} mövcuddur
                          </>
                        )}
                      </Badge>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveSlot(slot.topic)}
                    className="text-xs text-muted-foreground hover:text-destructive"
                  >
                    Çıxar
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-center">
                  <div>
                    <span className="text-[11px] text-muted-foreground block mb-1">Sual sayı</span>
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      value={slot.count}
                      onChange={(e) =>
                        onUpdateSlot(slot.topic, (s) => ({
                          ...s,
                          count: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                        }))
                      }
                      className="h-8 text-xs text-center tabular-nums"
                    />
                  </div>

                  <div>
                    <span className="text-[11px] text-muted-foreground block mb-1">Səviyyə / Çətinlik</span>
                    <Select
                      value={slot.difficultyFilter}
                      onValueChange={(v) =>
                        onUpdateSlot(slot.topic, (s) => ({
                          ...s,
                          difficultyFilter: v as TopicBlueprintSlot['difficultyFilter'],
                        }))
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="balanced" className="text-xs">Balanslı (I–IV)</SelectItem>
                        <SelectItem value="all" className="text-xs">Hamısı (Qarışıq)</SelectItem>
                        <SelectItem value="I" className="text-xs">Yalnız I səviyyə</SelectItem>
                        <SelectItem value="II" className="text-xs">Yalnız II səviyyə</SelectItem>
                        <SelectItem value="III" className="text-xs">Yalnız III səviyyə</SelectItem>
                        <SelectItem value="IV" className="text-xs">Yalnız IV səviyyə</SelectItem>
                        <SelectItem value="asan" className="text-xs">Asan</SelectItem>
                        <SelectItem value="orta" className="text-xs">Orta</SelectItem>
                        <SelectItem value="çətin" className="text-xs">Çətin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <span className="text-[11px] text-muted-foreground block mb-1">Hər suala bal</span>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      disabled={slot.useBankWeight}
                      value={slot.pointsPerQuestion}
                      onChange={(e) =>
                        onUpdateSlot(slot.topic, (s) => ({
                          ...s,
                          pointsPerQuestion: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                        }))
                      }
                      className="h-8 text-xs text-center tabular-nums"
                    />
                  </div>

                  <div className="pt-4">
                    <label className="flex items-center gap-1.5 text-xs cursor-pointer text-muted-foreground">
                      <Checkbox
                        checked={slot.useBankWeight}
                        onCheckedChange={(c) =>
                          onUpdateSlot(slot.topic, (s) => ({ ...s, useBankWeight: Boolean(c) }))
                        }
                      />
                      <span>Öz balını saxla</span>
                    </label>
                  </div>

                  <div className="text-right pt-3 tabular-nums">
                    <span className="text-xs text-muted-foreground block">Mövzu cəmi</span>
                    <span className="text-sm font-bold text-academic-ink">
                      {slot.useBankWeight ? `~${rowPoints}` : rowPoints} bal
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-academic-line bg-academic-surface px-4 py-3 text-sm font-semibold tabular-nums">
        <span>Cəmi seçilən: {totalQuestions} sual ({slots.length} mövzu)</span>
        <span
          className={`inline-flex items-center gap-1.5 ${
            totalPoints === 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-academic-accent'
          }`}
        >
          {totalPoints === 100 && <CheckCircle2 className="h-4 w-4" />}
          Təxmini cəmi bal: {totalPoints} bal
        </span>
      </div>
    </div>
  );
}

// ─── 3. KSQ.AZ Style "Planı özüm düzəldim" Row-by-Row Editor ──────────────────

const ROW_PLAN_TYPE_OPTIONS = [
  { value: 'multiple_choice', label: 'Bir düzgün cavab (Qapalı)' },
  { value: 'multiple_select', label: 'Düzgün fikirlər (1, 2, 3)' },
  { value: 'matching', label: 'Uyğunluq' },
  { value: 'ordering', label: 'Ardıcıllıq' },
  { value: 'short_answer', label: 'Qısa yazılı cavab' },
  { value: 'essay', label: 'Ətraflı açıq / Esse' },
  { value: 'fill_blank', label: 'Boşluq doldur' },
  { value: 'numerical', label: 'Rəqəmsal cavab' },
  { value: 'true_false', label: 'Doğru / Yanlış' },
  { value: 'all', label: 'İstənilən tip' },
];

export function CustomRowPlanEditor({
  rowPlan,
  onChange,
}: {
  rowPlan: QuestionRowPlanItem[];
  onChange: (next: QuestionRowPlanItem[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const totalPoints = rowPlan.reduce((s, r) => s + r.points, 0);

  return (
    <div className="academic-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-academic-surface/60 transition-colors"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-academic-ink">
          <ChevronDown
            className={`h-4 w-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
          />
          <span>Planı özüm düzəldim</span>
        </div>
        <span
          className={`text-xs font-semibold tabular-nums ${
            totalPoints === 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
          }`}
        >
          Cəmi: {totalPoints} / 100 bal
        </span>
      </button>

      {open && (
        <div className="border-t border-academic-line p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Hər sualın səviyyəsini, növünü və balını ayrı-ayrı dəyişə bilərsiniz.
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange(buildDefaultRowPlan(rowPlan.length))}
              className="h-7 gap-1.5 text-xs text-academic-accent"
            >
              <RotateCcw className="h-3 w-3" />
              Standart plan
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-academic-line text-muted-foreground uppercase text-[10px]">
                  <th className="py-1.5 pr-2 text-left w-10">№</th>
                  <th className="py-1.5 px-2 text-left w-24">Səviyyə</th>
                  <th className="py-1.5 px-2 text-left">Sualın növü</th>
                  <th className="py-1.5 pl-2 text-right w-20">Bal</th>
                  <th className="py-1.5 pl-2 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-academic-line/60 tabular-nums">
                {rowPlan.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 pr-2 font-bold text-muted-foreground">{idx + 1}.</td>
                    <td className="py-1.5 px-2">
                      <Select
                        value={row.level}
                        onValueChange={(v) =>
                          onChange(
                            rowPlan.map((r, i) =>
                              i === idx ? { ...r, level: v as QuestionRowPlanItem['level'] } : r
                            )
                          )
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="I" className="text-xs">I</SelectItem>
                          <SelectItem value="II" className="text-xs">II</SelectItem>
                          <SelectItem value="III" className="text-xs">III</SelectItem>
                          <SelectItem value="IV" className="text-xs">IV</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="py-1.5 px-2">
                      <Select
                        value={row.questionType}
                        onValueChange={(v) =>
                          onChange(
                            rowPlan.map((r, i) => (i === idx ? { ...r, questionType: v } : r))
                          )
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROW_PLAN_TYPE_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} className="text-xs">
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="py-1.5 pl-2">
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={row.points}
                        onChange={(e) =>
                          onChange(
                            rowPlan.map((r, i) =>
                              i === idx
                                ? { ...r, points: Math.max(1, Math.min(100, Number(e.target.value) || 1)) }
                                : r
                            )
                          )
                        }
                        className="h-8 w-16 text-center text-xs tabular-nums ml-auto"
                      />
                    </td>
                    <td className="py-1.5 pl-2 text-right">
                      {rowPlan.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onChange(rowPlan.filter((_, i) => i !== idx))}
                          className="text-muted-foreground hover:text-destructive p-1"
                          title="Sətiri sil"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onChange([...rowPlan, { level: 'II', questionType: 'multiple_choice', points: 10 }])
            }
            className="h-7 gap-1 text-xs border-academic-line"
          >
            <Plus className="h-3.5 w-3.5" />
            Sual sətiri əlavə et
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── 4. KSQ.AZ Style "Vərəqin başlığı" Collapsible Editor ────────────────────

export function SheetHeaderEditor({
  title,
  onTitleChange,
  defaultTitlePlaceholder,
  schoolName,
  onSchoolNameChange,
  teacherName,
  onTeacherNameChange,
  gradeLabel,
  examDate,
  onExamDateChange,
}: {
  title: string;
  onTitleChange: (v: string) => void;
  defaultTitlePlaceholder: string;
  schoolName: string;
  onSchoolNameChange: (v: string) => void;
  teacherName: string;
  onTeacherNameChange: (v: string) => void;
  gradeLabel: string;
  examDate: string;
  onExamDateChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="academic-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-academic-surface/60 transition-colors"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-academic-ink">
          <ChevronDown
            className={`h-4 w-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
          />
          <span>Vərəqin başlığı</span>
        </div>
        <span className="text-xs text-muted-foreground truncate max-w-[260px] tabular-nums">
          {[teacherName, gradeLabel, examDate].filter(Boolean).join(' · ')}
        </span>
      </button>

      {open && (
        <div className="border-t border-academic-line p-4 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-1">
            <Label className="text-xs">İmtahanın adı</Label>
            <Input
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={defaultTitlePlaceholder}
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Məktəbin adı</Label>
            <Input
              value={schoolName}
              onChange={(e) => onSchoolNameChange(e.target.value)}
              placeholder="Tam Orta Məktəb"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Müəllimin adı</Label>
            <Input
              value={teacherName}
              onChange={(e) => onTeacherNameChange(e.target.value)}
              placeholder="Ad, Soyad"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Sinif</Label>
            <Input value={gradeLabel} readOnly className="h-9 text-xs bg-muted/50" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Tarix</Label>
            <Input
              value={examDate}
              onChange={(e) => onExamDateChange(e.target.value)}
              placeholder="29.11.2026"
              className="h-9 text-xs tabular-nums"
            />
          </div>
        </div>
      )}
    </div>
  );
}
