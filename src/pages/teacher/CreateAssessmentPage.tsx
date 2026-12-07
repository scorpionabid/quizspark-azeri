import { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  FileCheck2,
  BookOpen,
  Sparkles,
  Printer,
  Globe,
  Plus,
  Trash2,
  Loader2,
  Upload,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Image as ImageIcon,
  Eye,
  EyeOff,
  Check,
  ChevronDown,
  KeyRound,
  Database,
  Layers,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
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
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  CORE_SUBJECTS,
  OTHER_SUBJECTS,
  ALL_SCHOOL_SUBJECTS,
  SCHOOL_GRADES,
  QUESTION_TYPES,
} from '@/lib/constants/subjects';
import {
  useTextbooks,
  useCurriculumTopics,
  useAddCurriculumTopic,
  useUploadTextbookPdf,
  CurriculumTopicRecord,
} from '@/hooks/useTextbooks';
import {
  PrintableAssessmentView,
  PrintableQuestion,
} from '@/components/quiz/PrintableAssessmentView';
import { AssessmentSpecificationCard } from '@/components/quiz/AssessmentSpecificationCard';
import {
  KsqTopicSelector,
  BankBlueprintMatrix,
  CustomRowPlanEditor,
  SheetHeaderEditor,
} from '@/components/quiz/BankBlueprintBuilder';
import {
  useBankQuestionsForBuilder,
  useBankCurriculumMeta,
} from '@/hooks/useQuestionBank';
import {
  TopicBlueprintSlot,
  BankTopicStats,
  QuestionRowPlanItem,
  RecentWindow,
  summarizeBankByTopics,
  assembleExamFromBlueprint,
  assembleExamFromRowPlan,
  assembleSinaqFromBank,
  buildDefaultRowPlan,
  filterQuestionsByRecentWindow,
  groupQuestionsByUploadBatch,
  bankItemToPrintableQuestion,
  getBankItemLevel,
  getBankItemTopic,
} from '@/utils/examBlueprint';
import { QuestionSwapDialog } from '@/components/quiz/QuestionSwapDialog';
import { BankAddQuestionsDialog } from '@/components/quiz/BankAddQuestionsDialog';
import {
  getQuestionTypeLabelAz,
  normalizeDifficultyLevel,
  normalizeMatchingPairs,
  isOpenEndedQuestionType,
  getDefaultAnswerLines,
} from '@/utils/assessmentSpec';
import { MathRenderer } from '@/components/question-bank/MathRenderer';
import { Switch } from '@/components/ui/switch';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

type AssessmentType = 'msi' | 'ksq' | 'bsq' | 'sinaq';
type SourceMode = 'bank' | 'hybrid' | 'ai';

interface GeneratedRawQuestion {
  question: string;
  options?: string[];
  correctAnswer?: number;
  correct_answer?: string;
  explanation?: string;
  questionType?: string;
  difficulty?: string;
  level?: string;
  bloomLevel?: string;
  rubric?: string[];
  sample_answer?: string;
  answer_lines?: number;
  fill_blank_template?: string;
  matching_pairs?: Array<{ left: string; right: string }>;
  numerical_answer?: number;
}

interface SubjectTopicBucket {
  subject: string;
  questionCount: number;
  selectedTopicIds: string[];
  customTopics: string[];
  bankTopicSlots: TopicBlueprintSlot[];
}

interface TypeAllocation {
  type: string;
  label: string;
  count: number;
  pointsPerQuestion: number;
}

const DEFAULT_MIXED_ALLOCATIONS: TypeAllocation[] = [
  { type: 'multiple_choice', label: 'Çoxseçimli (Qapalı)', count: 5, pointsPerQuestion: 10 },
  { type: 'short_answer', label: 'Qısa Cavab (Açıq)', count: 3, pointsPerQuestion: 10 },
  { type: 'essay', label: 'Ətraflı Açıq / Esse', count: 0, pointsPerQuestion: 20 },
  { type: 'true_false', label: 'Doğru / Yanlış', count: 2, pointsPerQuestion: 10 },
  { type: 'fill_blank', label: 'Boşluq Doldur', count: 0, pointsPerQuestion: 10 },
  { type: 'numerical', label: 'Rəqəmsal Cavab', count: 0, pointsPerQuestion: 10 },
];

const PRESET_COUNTS = [10, 15, 20, 25];

function formatGeneratedQuestions(
  rawList: GeneratedRawQuestion[],
  fallbackType: string,
  subjectLabel?: string,
  weightPerQuestion = 10
): PrintableQuestion[] {
  return rawList.map((q) => {
    let correctAnswer = q.correct_answer ?? '';
    if (!correctAnswer && Array.isArray(q.options) && typeof q.correctAnswer === 'number') {
      correctAnswer = q.options[q.correctAnswer] ?? q.options[0] ?? '';
    }
    if (!correctAnswer && q.numerical_answer !== undefined) {
      correctAnswer = String(q.numerical_answer);
    }
    const resolvedType = q.questionType || fallbackType;
    const isOpen = isOpenEndedQuestionType(resolvedType);
    return {
      question_text: q.question,
      question_type: resolvedType,
      options: isOpen ? null : (q.options ?? null),
      correct_answer: correctAnswer,
      explanation: q.explanation ?? null,
      fill_blank_template: q.fill_blank_template ?? null,
      matching_pairs: q.matching_pairs ?? null,
      subjectLabel,
      weight: weightPerQuestion,
      difficulty: q.difficulty ?? null,
      level: q.level ?? q.bloomLevel ?? null,
      bloomLevel: q.bloomLevel ?? null,
      rubric: Array.isArray(q.rubric) && q.rubric.length > 0 ? q.rubric : null,
      sample_answer: q.sample_answer ?? (isOpen ? correctAnswer || null : null),
      answer_lines:
        typeof q.answer_lines === 'number' && q.answer_lines > 0
          ? Math.max(1, Math.min(12, Math.round(q.answer_lines)))
          : isOpen
            ? getDefaultAnswerLines(resolvedType)
            : null,
    };
  });
}

function SubjectTopicSelectorPanel({
  grade,
  subject,
  assessmentType,
  selectedTopicIds,
  customTopics,
  onToggleTopicId,
  onAddCustomTopic,
  onRemoveCustomTopic,
}: {
  grade: number;
  subject: string;
  assessmentType: AssessmentType;
  selectedTopicIds: string[];
  customTopics: string[];
  onToggleTopicId: (id: string) => void;
  onAddCustomTopic: (topic: string) => void;
  onRemoveCustomTopic: (idx: number) => void;
}) {
  const [newTopicInput, setNewTopicInput] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<'all' | '1' | '2'>('all');

  const { data: textbooks = [] } = useTextbooks(grade, subject);
  const { data: dbTopics = [], isLoading: topicsLoading } = useCurriculumTopics(grade, subject);
  const addTopicMutation = useAddCurriculumTopic();
  const uploadPdfMutation = useUploadTextbookPdf();

  const readyBook = textbooks.find((b) => b.status === 'ready');
  const isCoreSubject = (CORE_SUBJECTS as readonly string[]).includes(subject);

  const filteredTopics = useMemo(() => {
    if (semesterFilter === 'all') return dbTopics;
    return dbTopics.filter((t) => String(t.semester) === semesterFilter);
  }, [dbTopics, semesterFilter]);

  const groupedTopics = useMemo(() => {
    const groups = new Map<string, CurriculumTopicRecord[]>();
    for (const t of filteredTopics) {
      const key = t.unit_name || 'Ümumi bölmə';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(t);
    }
    return Array.from(groups.entries());
  }, [filteredTopics]);

  const handleAdd = async () => {
    const trimmed = newTopicInput.trim();
    if (!trimmed) return;
    onAddCustomTopic(trimmed);
    setNewTopicInput('');
    try {
      await addTopicMutation.mutateAsync({
        grade,
        subject,
        unit_name: assessmentType === 'bsq' ? 'Yarımil mövzuları' : 'Mövzular',
        topic_name: trimmed,
        semester: semesterFilter === 'all' ? 1 : Number(semesterFilter),
      });
    } catch {
      // Keep local custom topic
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadPdfMutation.mutateAsync({
        file,
        grade,
        subject,
        title: `${grade}-ci sinif ${subject} Dərsliyi`,
        sourceType: 'teacher_upload',
      });
      toast.success(`${subject} dərsliyi bazamıza yükləndi!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'PDF yükləmə xətası');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-border/50 bg-background/40 p-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-muted/30 p-3">
        <div className="flex items-start gap-2.5">
          <BookOpen className="h-4 w-4 text-primary mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium">
              {grade}-ci sinif {subject}
            </p>
            {readyBook ? (
              <p className="text-xs text-emerald-500 flex items-center gap-1 mt-0.5">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Dərslik bazada hazırdır ({readyBook.title})
              </p>
            ) : (
              <p className="text-xs text-muted-foreground mt-0.5">
                {isCoreSubject
                  ? 'Mövzuları seçin və ya aşağıdan əlavə edin.'
                  : 'Digər fənn: Məcburiyyət olduqda PDF yükləyə və ya mövzu yaza bilərsiniz.'}
              </p>
            )}
          </div>
        </div>

        {!readyBook && (
          <label className="cursor-pointer shrink-0">
            <input
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={handlePdfUpload}
              disabled={uploadPdfMutation.isPending}
            />
            <Button type="button" variant="outline" size="sm" asChild>
              <span className="gap-1.5">
                <Upload className="h-3.5 w-3.5" />
                {uploadPdfMutation.isPending ? 'Yüklənir...' : 'PDF Yüklə'}
              </span>
            </Button>
          </label>
        )}
      </div>

      {assessmentType === 'bsq' && (
        <div className="flex items-center gap-2">
          <Label className="text-xs">Yarımil:</Label>
          {(['all', '1', '2'] as const).map((sem) => (
            <Button
              key={sem}
              size="sm"
              variant={semesterFilter === sem ? 'default' : 'outline'}
              onClick={() => setSemesterFilter(sem)}
            >
              {sem === 'all' ? 'Hamısı' : `${sem}-ci yarımil`}
            </Button>
          ))}
        </div>
      )}

      {topicsLoading ? (
        <p className="text-xs text-muted-foreground">Mövzular yüklənir...</p>
      ) : groupedTopics.length > 0 ? (
        <div className="space-y-3 max-h-56 overflow-y-auto pr-2">
          {groupedTopics.map(([unitName, items]) => (
            <div key={unitName} className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {unitName}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {items.map((t) => (
                  <label
                    key={t.id}
                    className="flex items-center gap-2 rounded-lg border border-border/50 p-2 cursor-pointer hover:bg-muted/40"
                  >
                    <Checkbox
                      checked={selectedTopicIds.includes(t.id)}
                      onCheckedChange={() => onToggleTopicId(t.id)}
                    />
                    <span className="text-xs">{t.topic_name}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Hazır mövzu siyahısı boşdur — aşağıdan mövzu daxil edin.
        </p>
      )}

      <div className="space-y-2">
        <div className="flex gap-2">
          <Input
            placeholder={`${subject} üzrə mövzu adı yazın...`}
            value={newTopicInput}
            onChange={(e) => setNewTopicInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAdd())}
          />
          <Button type="button" variant="outline" size="sm" onClick={handleAdd} className="gap-1 shrink-0">
            <Plus className="h-4 w-4" /> Əlavə et
          </Button>
        </div>
        {customTopics.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {customTopics.map((ct, idx) => (
              <Badge key={idx} variant="secondary" className="gap-1 py-0.5 text-xs">
                {ct}
                <button
                  type="button"
                  onClick={() => onRemoveCustomTopic(idx)}
                  className="hover:text-destructive ml-0.5"
                >
                  ×
                </button>
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function CreateAssessmentPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();

  const paramType = searchParams.get('type');
  const initialType: AssessmentType =
    paramType === 'msi'
      ? 'msi'
      : paramType === 'bsq'
        ? 'bsq'
        : paramType === 'sinaq'
          ? 'sinaq'
          : 'ksq';

  const paramSource = searchParams.get('source');
  const initialSource: SourceMode =
    paramSource === 'ai' ? 'ai' : paramSource === 'hybrid' ? 'hybrid' : 'bank';

  const paramRecent = searchParams.get('recent');
  const initialRecent: RecentWindow =
    paramRecent === 'latest_batch' ||
    paramRecent === '1h' ||
    paramRecent === '24h' ||
    paramRecent === '7d'
      ? paramRecent
      : 'all';

  const [assessmentType, setAssessmentType] = useState<AssessmentType>(initialType);
  const [sourceMode, setSourceMode] = useState<SourceMode>(initialSource);
  const [recentWindow, setRecentWindow] = useState<RecentWindow>(initialRecent);
  const [recentScopeAll, setRecentScopeAll] = useState<boolean>(true);
  const [selectedRecentIds, setSelectedRecentIds] = useState<string[]>([]);
  const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});
  const [swapTargetIdx, setSwapTargetIdx] = useState<number | null>(null);
  const [showAddFromBankDialog, setShowAddFromBankDialog] = useState<boolean>(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(paramType || paramSource || paramRecent ? 2 : 1);

  // Step 1 & 2: Grade(s) & Subject(s)
  const [selectedGrades, setSelectedGrades] = useState<string[]>(['6']);
  const grade = selectedGrades.length > 0 ? Number(selectedGrades[0]) || 6 : 6;
  const [subject, setSubject] = useState<string>(CORE_SUBJECTS[1]); // Riyaziyyat (for MSİ/KSQ/BSQ)
  const [title, setTitle] = useState<string>('');

  // Sheet header metadata ("Vərəqin başlığı")
  const [schoolName, setSchoolName] = useState<string>('Tam Orta Məktəb');
  const [teacherName, setTeacherName] = useState<string>(
    () => (user?.user_metadata?.full_name as string) || ''
  );
  const [examDate, setExamDate] = useState<string>(
    () => new Date().toLocaleDateString('az-AZ')
  );
  const [includeVariantB, setIncludeVariantB] = useState<boolean>(false);

  // Question Bank Blueprint state (for bank / hybrid modes)
  const [includeUntaggedBank, setIncludeUntaggedBank] = useState<boolean>(false);
  const [blueprintSlots, setBlueprintSlots] = useState<TopicBlueprintSlot[]>([]);
  const [planMode, setPlanMode] = useState<'topic_matrix' | 'row_plan'>('topic_matrix');
  const [quickQuestionCount, setQuickQuestionCount] = useState<number>(
    initialType === 'msi' ? 8 : 12
  );
  const [rowPlan, setRowPlan] = useState<QuestionRowPlanItem[]>(() =>
    buildDefaultRowPlan(initialType === 'msi' ? 8 : 12)
  );

  // Multi-subject buckets for Sinaq
  const [sinaqBuckets, setSinaqBuckets] = useState<SubjectTopicBucket[]>([
    { subject: 'Azərbaycan dili', questionCount: 10, selectedTopicIds: [], customTopics: [], bankTopicSlots: [] },
    { subject: 'Riyaziyyat', questionCount: 10, selectedTopicIds: [], customTopics: [], bankTopicSlots: [] },
    { subject: 'İngilis dili', questionCount: 10, selectedTopicIds: [], customTopics: [], bankTopicSlots: [] },
  ]);

  const isBankBlueprintMode = sourceMode !== 'ai';
  const builderSubjectParam = useMemo(
    () => (assessmentType === 'sinaq' ? sinaqBuckets.map((b) => b.subject) : subject),
    [assessmentType, sinaqBuckets, subject]
  );

  const { data: curriculumMeta } = useBankCurriculumMeta(
    undefined,
    selectedGrades,
    includeUntaggedBank
  );
  const { data: rawBankQuestions = [], isLoading: bankLoading } = useBankQuestionsForBuilder(
    builderSubjectParam,
    selectedGrades,
    isBankBlueprintMode,
    includeUntaggedBank
  );

  const { data: allRecentRawQuestions = [], isLoading: recentLoading } = useBankQuestionsForBuilder(
    undefined,
    undefined,
    recentWindow !== 'all' && recentScopeAll
  );

  const bankQuestions = useMemo(
    () => filterQuestionsByRecentWindow(rawBankQuestions, recentWindow),
    [rawBankQuestions, recentWindow]
  );

  const recentDisplayList = useMemo(() => {
    if (recentWindow === 'all') return [];
    const base = recentScopeAll ? allRecentRawQuestions : rawBankQuestions;
    if (recentWindow === 'latest_batch') {
      return base;
    }
    return filterQuestionsByRecentWindow(base, recentWindow);
  }, [recentWindow, recentScopeAll, allRecentRawQuestions, rawBankQuestions]);

  const recentBatches = useMemo(() => {
    if (recentWindow === 'all') return [];
    return groupQuestionsByUploadBatch(recentDisplayList, recentWindow === 'latest_batch' ? 10 : 15);
  }, [recentWindow, recentDisplayList]);

  const bankTopicStats = useMemo(() => summarizeBankByTopics(bankQuestions), [bankQuestions]);
  const bankTopicStatsMap = useMemo(() => {
    const map = new Map<string, BankTopicStats>();
    for (const s of bankTopicStats) map.set(s.topic, s);
    return map;
  }, [bankTopicStats]);

  const sinaqSubjectTopicStatsMap = useMemo(() => {
    const map = new Map<string, BankTopicStats[]>();
    if (assessmentType !== 'sinaq') return map;
    for (const bucket of sinaqBuckets) {
      const subjLower = bucket.subject.toLowerCase();
      const subjQuestions = bankQuestions.filter(
        (q) =>
          q.subject === bucket.subject ||
          (!q.subject && q.category?.toLowerCase().includes(subjLower))
      );
      map.set(bucket.subject, summarizeBankByTopics(subjQuestions));
    }
    return map;
  }, [assessmentType, sinaqBuckets, bankQuestions]);

  const handleToggleGradePill = (gStr: string) => {
    setSelectedGrades((prev) =>
      prev.includes(gStr) ? prev.filter((x) => x !== gStr) : [...prev, gStr]
    );
    setBlueprintSlots([]);
  };

  const handleSelectMixedGrades = () => {
    setSelectedGrades([]);
    setBlueprintSlots([]);
  };

  const handleToggleBankTopic = (stat: BankTopicStats) => {
    setBlueprintSlots((prev) => {
      const exists = prev.some((s) => s.topic === stat.topic);
      if (assessmentType === 'msi') {
        if (exists) return [];
        return [
          {
            topic: stat.topic,
            count: Math.min(quickQuestionCount, Math.max(1, stat.count)),
            pointsPerQuestion: Math.max(1, Math.round(stat.avgWeight) || 10),
            useBankWeight: false,
            difficultyFilter: 'balanced',
            questionTypeFilter: 'all',
          },
        ];
      }
      if (exists) return prev.filter((s) => s.topic !== stat.topic);
      return [
        ...prev,
        {
          topic: stat.topic,
          count: Math.min(5, Math.max(1, stat.count)),
          pointsPerQuestion: Math.max(1, Math.round(stat.avgWeight) || 5),
          useBankWeight: false,
          difficultyFilter: 'balanced',
          questionTypeFilter: 'all',
        },
      ];
    });
  };

  const handleToggleManualTopicQuestion = (stat: BankTopicStats, questionId: string) => {
    setBlueprintSlots((prev) => {
      const existing = prev.find((s) => s.topic === stat.topic);
      if (!existing) {
        return [
          ...prev,
          {
            topic: stat.topic,
            count: 1,
            pointsPerQuestion: Math.max(1, Math.round(stat.avgWeight) || 10),
            useBankWeight: false,
            difficultyFilter: 'balanced',
            questionTypeFilter: 'all',
            selectedQuestionIds: [questionId],
          },
        ];
      }
      const currentIds = existing.selectedQuestionIds ?? [];
      const nextIds = currentIds.includes(questionId)
        ? currentIds.filter((id) => id !== questionId)
        : [...currentIds, questionId];
      return prev.map((s) =>
        s.topic === stat.topic
          ? {
              ...s,
              selectedQuestionIds: nextIds,
              count: nextIds.length > 0 ? nextIds.length : s.count,
            }
          : s
      );
    });
  };

  const handleSelectAllBankTopics = () => {
    setBlueprintSlots(
      bankTopicStats.map((stat) => ({
        topic: stat.topic,
        count: Math.min(5, Math.max(1, stat.count)),
        pointsPerQuestion: Math.max(1, Math.round(stat.avgWeight) || 5),
        useBankWeight: false,
        difficultyFilter: 'balanced',
        questionTypeFilter: 'all',
      }))
    );
  };

  const handleUpdateBlueprintSlot = (
    topic: string,
    updater: (slot: TopicBlueprintSlot) => TopicBlueprintSlot
  ) => {
    setBlueprintSlots((prev) => prev.map((s) => (s.topic === topic ? updater(s) : s)));
  };

  const handleRemoveBlueprintSlot = (topic: string) => {
    setBlueprintSlots((prev) => prev.filter((s) => s.topic !== topic));
  };

  const handleNormalizeBlueprintTo100 = () => {
    const totalQ = blueprintSlots.reduce((s, slot) => s + slot.count, 0);
    if (totalQ === 0) return;
    const avgPts = Math.max(1, Math.round(100 / totalQ));
    setBlueprintSlots((prev) =>
      prev.map((slot) => ({
        ...slot,
        useBankWeight: false,
        pointsPerQuestion: avgPts,
      }))
    );
    toast.success(`Hər sual üçün təxmini ${avgPts} bal təyin edildi (Nəticə addımında dəqiq 100 bala bölə bilərsiniz)`);
  };

  const handleOpenSwapDialog = (idx: number) => {
    setSwapTargetIdx(idx);
  };

  const handleApplySwapReplacement = (candidate: (typeof rawBankQuestions)[number]) => {
    if (swapTargetIdx === null) return;
    const idx = swapTargetIdx;
    const current = questions[idx];
    if (!current) return;
    const replacement = {
      ...bankItemToPrintableQuestion(candidate, current.weight ?? null),
      subjectLabel: current.subjectLabel ?? candidate.subject ?? undefined,
    };
    setQuestions((prev) => prev.map((item, i) => (i === idx ? replacement : item)));
    toast.success(`Sual ${idx + 1} bazadan seçilmiş sualla əvəz edildi`);
    setSwapTargetIdx(null);
  };

  const handleAppendRecentQuestions = () => {
    const recentBatch = filterQuestionsByRecentWindow(rawBankQuestions, 'latest_batch');
    const usedIds = new Set(
      questions.map((q) => q.bank_question_id).filter((id): id is string => Boolean(id))
    );
    const additions = recentBatch
      .filter((q) => !usedIds.has(q.id))
      .slice(0, 20)
      .map((q) => bankItemToPrintableQuestion(q, q.weight ?? 10));

    if (additions.length === 0) {
      toast.info('Son yüklənən sualların hamısı artıq bu imtahandadır və ya bankda yeni sual yoxdur');
      return;
    }
    setQuestions((prev) => [...prev, ...additions]);
    toast.success(`Son yüklənən ${additions.length} sual imtahana əlavə edildi`);
  };

  const blueprintTotalCount = blueprintSlots.reduce((s, slot) => s + slot.count, 0);

  // Single-subject topic state (KSQ/BSQ)
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [customTopics, setCustomTopics] = useState<string[]>([]);

  // Step 3: Question Parameters
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [customCount, setCustomCount] = useState<string>('');
  const [questionType, setQuestionType] = useState<string>('multiple_choice');
  const [useMixedTypes, setUseMixedTypes] = useState<boolean>(false);
  const [mixedAllocations, setMixedAllocations] = useState<TypeAllocation[]>(DEFAULT_MIXED_ALLOCATIONS);
  const [difficulty, setDifficulty] = useState<string>('balanced');
  const [duration, setDuration] = useState<number>(
    initialType === 'sinaq' ? 90 : initialType === 'bsq' ? 60 : 45
  );

  // Step 4: Generated Questions & Actions
  const [questions, setQuestions] = useState<PrintableQuestion[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStatus, setGenerationStatus] = useState<string>('');
  const [generatingImgIdx, setGeneratingImgIdx] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [showAnswers, setShowAnswers] = useState(true);
  const [rubricDrafts, setRubricDrafts] = useState<Record<number, string>>({});
  const [savedQuizId, setSavedQuizId] = useState<string | null>(null);

  const mixedTotalCount = mixedAllocations.reduce((s, a) => s + a.count, 0);
  const mixedTotalPoints = mixedAllocations.reduce((s, a) => s + a.count * a.pointsPerQuestion, 0);
  const totalStep4Points = questions.reduce((s, q) => s + (q.weight ?? 10), 0);

  const effectiveCount = useMixedTypes
    ? mixedTotalCount
    : customCount
      ? Math.max(1, Math.min(50, Number(customCount) || 10))
      : questionCount;

  const totalSinaqQuestions = sinaqBuckets.reduce((sum, b) => sum + b.questionCount, 0);
  const sinaqTopicCount = sinaqBuckets.reduce(
    (sum, b) =>
      sum +
      (sourceMode !== 'ai'
        ? b.bankTopicSlots.length
        : b.selectedTopicIds.length + b.customTopics.length),
    0
  );
  const sinaqEffectiveQuestionCount = sinaqBuckets.reduce(
    (sum, b) =>
      sum +
      (sourceMode !== 'ai' && b.bankTopicSlots.length > 0
        ? b.bankTopicSlots.reduce((x, sl) => x + sl.count, 0)
        : b.questionCount),
    0
  );
  const sinaqEffectiveTotalPoints = sinaqBuckets.reduce(
    (sum, b) =>
      sum +
      (sourceMode !== 'ai' && b.bankTopicSlots.length > 0
        ? b.bankTopicSlots.reduce((x, sl) => x + sl.count * sl.pointsPerQuestion, 0)
        : b.questionCount * 10),
    0
  );

  const gradeDisplayLabel =
    selectedGrades.length === 0
      ? 'Qarışıq siniflər'
      : selectedGrades.map((g) => `${g}-ci`).join(', ') + ' sinif';

  const effectiveTitle =
    title.trim() ||
    (assessmentType === 'sinaq'
      ? `${gradeDisplayLabel} Ümumi Sınaq (${sinaqBuckets.map((b) => b.subject).join(', ')})`
      : `${gradeDisplayLabel} ${subject} — ${assessmentType.toUpperCase()}`);

  const effectiveSubjectLabel =
    assessmentType === 'sinaq'
      ? sinaqBuckets.map((b) => b.subject).join(', ')
      : subject;

  const handleTypeChange = (type: AssessmentType) => {
    setAssessmentType(type);
    setDuration(type === 'sinaq' ? 90 : type === 'bsq' ? 60 : type === 'msi' ? 25 : 45);
    if (type === 'msi') {
      setQuickQuestionCount(8);
      setRowPlan(buildDefaultRowPlan(8));
    }
    setSearchParams({ type });
  };

  const toggleSinaqSubject = (subj: string) => {
    setSinaqBuckets((prev) => {
      const exists = prev.some((b) => b.subject === subj);
      if (exists) {
        if (prev.length <= 2) {
          toast.error('Ümumi sınaq üçün ən azı 2 fənn seçilməlidir');
          return prev;
        }
        return prev.filter((b) => b.subject !== subj);
      }
      if (prev.length >= 6) {
        toast.error('Maksimum 6 fənn seçə bilərsiniz');
        return prev;
      }
      return [...prev, { subject: subj, questionCount: 10, selectedTopicIds: [], customTopics: [], bankTopicSlots: [] }];
    });
  };

  const updateBucket = (subj: string, updater: (b: SubjectTopicBucket) => SubjectTopicBucket) => {
    setSinaqBuckets((prev) => prev.map((b) => (b.subject === subj ? updater(b) : b)));
  };

  const resolveTopicNames = async (ids: string[], custom: string[]): Promise<string[]> => {
    if (ids.length === 0) return custom;
    const { data } = await supabase
      .from('curriculum_topics')
      .select('topic_name')
      .in('id', ids);
    const dbNames = (data ?? []).map((r) => r.topic_name);
    return [...dbNames, ...custom];
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setSavedQuizId(null);

    try {
      if (isBankBlueprintMode && assessmentType === 'sinaq') {
        setGenerationStatus('Sual bankından fənlər üzrə sınaq sualları yığılır...');
        const { questions: assembled, shortfalls } = assembleSinaqFromBank(
          bankQuestions,
          sinaqBuckets.map((b) => ({
            subject: b.subject,
            questionCount: b.questionCount,
            topicSlots: b.bankTopicSlots,
          }))
        );
        const finalList: PrintableQuestion[] = [...assembled];

        if (sourceMode === 'hybrid' && shortfalls.length > 0) {
          for (const sf of shortfalls) {
            setGenerationStatus(
              `${sf.subject} — "${sf.topic}" (${sf.missingCount} sual) AI ilə tamamlanır...`
            );
            const { data, error } = await supabase.functions.invoke('generate-quiz', {
              body: {
                topic: sf.topic,
                topics: [sf.topic],
                subject: sf.subject,
                grade,
                assessmentType: 'sinaq',
                difficulty,
                questionCount: sf.missingCount,
                questionType:
                  sf.questionTypeFilter && sf.questionTypeFilter !== 'all'
                    ? sf.questionTypeFilter
                    : 'multiple_choice',
                agentId: 'assessment-expert',
              },
            });
            if (error) throw error;
            const raw = (data?.questions ?? []) as GeneratedRawQuestion[];
            finalList.push(
              ...formatGeneratedQuestions(
                raw,
                sf.questionTypeFilter && sf.questionTypeFilter !== 'all'
                  ? sf.questionTypeFilter
                  : 'multiple_choice',
                sf.subject,
                sf.pointsPerQuestion
              ).map((item) => ({ ...item, topic: sf.topic }))
            );
          }
        }

        if (finalList.length === 0) {
          throw new Error('Seçilmiş fənlər/mövzular üzrə Sual Bankında sual tapılmadı.');
        }

        setQuestions(finalList);
        setStep(4);
        const totalMissing = shortfalls.reduce((s, f) => s + f.missingCount, 0);
        if (sourceMode === 'bank' && totalMissing > 0) {
          toast.warning(
            `${finalList.length} sual bankdan yığıldı (${totalMissing} sual çatışmadı — Hibrid rejimdə AI tamamlaya bilər)`
          );
        } else {
          toast.success(`${finalList.length} suallıq ümumi sınaq imtahanı hazırdır!`);
        }
      } else if (isBankBlueprintMode) {
        if (blueprintSlots.length === 0) {
          toast.error('Ən azı 1 mövzu seçin');
          setIsGenerating(false);
          return;
        }

        setGenerationStatus('Sual bankından suallar yığılır...');
        const selectedTopicNames = blueprintSlots.map((s) => s.topic);

        if (planMode === 'row_plan') {
          const { questions: assembled, shortfalls } = assembleExamFromRowPlan(
            bankQuestions,
            selectedTopicNames,
            rowPlan
          );
          const finalList: PrintableQuestion[] = [...assembled];

          if (sourceMode === 'hybrid' && shortfalls.length > 0) {
            for (const sf of shortfalls) {
              setGenerationStatus(
                `Sual ${sf.rowIndex + 1} (${sf.level} səv.) AI ilə tamamlanır...`
              );
              const { data, error } = await supabase.functions.invoke('generate-quiz', {
                body: {
                  topic: selectedTopicNames.join(', '),
                  topics: selectedTopicNames,
                  subject,
                  grade,
                  assessmentType,
                  difficulty:
                    sf.level === 'I' ? 'easy' : sf.level === 'IV' ? 'hard' : 'balanced',
                  questionCount: 1,
                  questionType:
                    sf.questionType && sf.questionType !== 'all'
                      ? sf.questionType
                      : 'multiple_choice',
                  agentId: 'assessment-expert',
                },
              });
              if (error) throw error;
              const raw = (data?.questions ?? []) as GeneratedRawQuestion[];
              const generated = formatGeneratedQuestions(
                raw,
                sf.questionType && sf.questionType !== 'all'
                  ? sf.questionType
                  : 'multiple_choice',
                undefined,
                sf.points
              ).map((item) => ({ ...item, level: sf.level, topic: selectedTopicNames[0] }));
              finalList.push(...generated);
            }
          }

          if (finalList.length === 0) {
            throw new Error('Seçilmiş mövzular üzrə sual tapılmadı.');
          }
          setQuestions(finalList);
          setStep(4);
          if (sourceMode === 'bank' && shortfalls.length > 0) {
            toast.warning(
              `${finalList.length} sual bankdan yığıldı (${shortfalls.length} sual çatışmadı — Hibrid rejimdə AI tamamlaya bilər)`
            );
          } else {
            toast.success(`${finalList.length} suallıq ${assessmentType.toUpperCase()} hazırdır!`);
          }
        } else {
          const { questions: assembled, shortfalls } = assembleExamFromBlueprint(
            bankQuestions,
            blueprintSlots
          );

          const finalList: PrintableQuestion[] = [...assembled];

          if (sourceMode === 'hybrid' && shortfalls.length > 0) {
            for (const sf of shortfalls) {
              setGenerationStatus(
                `"${sf.topic}" üzrə çatışmayan ${sf.missingCount} sual AI ilə tamamlanır...`
              );
              const { data, error } = await supabase.functions.invoke('generate-quiz', {
                body: {
                  topic: sf.topic,
                  topics: [sf.topic],
                  subject,
                  grade,
                  assessmentType,
                  difficulty:
                    sf.difficultyFilter === 'I' || sf.difficultyFilter === 'asan'
                      ? 'easy'
                      : sf.difficultyFilter === 'IV' || sf.difficultyFilter === 'çətin'
                        ? 'hard'
                        : 'balanced',
                  questionCount: sf.missingCount,
                  questionType:
                    sf.questionTypeFilter && sf.questionTypeFilter !== 'all'
                      ? sf.questionTypeFilter
                      : 'multiple_choice',
                  agentId: 'assessment-expert',
                },
              });
              if (error) throw error;
              const raw = (data?.questions ?? []) as GeneratedRawQuestion[];
              const generated = formatGeneratedQuestions(
                raw,
                sf.questionTypeFilter && sf.questionTypeFilter !== 'all'
                  ? sf.questionTypeFilter
                  : 'multiple_choice',
                undefined,
                sf.pointsPerQuestion
              ).map((item) => ({ ...item, topic: sf.topic }));
              finalList.push(...generated);
            }
          }

          if (finalList.length === 0) {
            throw new Error('Seçilmiş mövzu və filtrlərə uyğun sual tapılmadı.');
          }

          setQuestions(finalList);
          setStep(4);
          if (sourceMode === 'bank' && shortfalls.length > 0) {
            const totalMissing = shortfalls.reduce((s, sf) => s + sf.missingCount, 0);
            toast.warning(
              `${finalList.length} sual bankdan yığıldı (${totalMissing} sual çatışmadı — Hibrid rejimdə AI tamamlaya bilər)`
            );
          } else {
            toast.success(`${finalList.length} suallıq ${assessmentType.toUpperCase()} hazırdır!`);
          }
        }
      } else if (assessmentType === 'sinaq') {
        const allGenerated: PrintableQuestion[] = [];
        for (let i = 0; i < sinaqBuckets.length; i++) {
          const bucket = sinaqBuckets[i];
          const topicNames = await resolveTopicNames(bucket.selectedTopicIds, bucket.customTopics);
          const effectiveTopicNames =
            topicNames.length > 0 ? topicNames : [`${grade}-ci sinif ${bucket.subject} ümumi mövzular`];

          setGenerationStatus(
            `${bucket.subject} (${i + 1}/${sinaqBuckets.length}) — ${bucket.questionCount} sual hazırlanır...`
          );

          const { data, error } = await supabase.functions.invoke('generate-quiz', {
            body: {
              topic: effectiveTopicNames.join(', '),
              topics: effectiveTopicNames,
              topicIds: bucket.selectedTopicIds,
              subject: bucket.subject,
              grade,
              assessmentType: 'sinaq',
              difficulty,
              questionCount: bucket.questionCount,
              questionType,
              agentId: 'assessment-expert',
            },
          });

          if (error) throw error;
          const raw = (data?.questions ?? []) as GeneratedRawQuestion[];
          allGenerated.push(...formatGeneratedQuestions(raw, questionType, bucket.subject));
        }

        if (allGenerated.length === 0) {
          throw new Error('Sınaq sualları yaradıla bilmədi.');
        }

        setQuestions(allGenerated);
        setStep(4);
        toast.success(`${allGenerated.length} suallıq ümumi sınaq imtahanı hazırdır!`);
      } else {
        const topicNames = await resolveTopicNames(selectedTopicIds, customTopics);
        if (topicNames.length === 0) {
          toast.error('Ən azı 1 mövzu seçin və ya əlavə edin');
          setIsGenerating(false);
          return;
        }

        const formatted: PrintableQuestion[] = [];
        if (useMixedTypes) {
          const activeAllocations = mixedAllocations.filter((a) => a.count > 0);
          if (activeAllocations.length === 0) {
            toast.error('Ən azı 1 sual tipi və sayı seçin');
            setIsGenerating(false);
            return;
          }
          for (const alloc of activeAllocations) {
            setGenerationStatus(`${alloc.label} (${alloc.count} sual) hazırlanır...`);
            const { data, error } = await supabase.functions.invoke('generate-quiz', {
              body: {
                topic: topicNames.join(', '),
                topics: topicNames,
                topicIds: selectedTopicIds,
                subject,
                grade,
                assessmentType,
                difficulty,
                questionCount: alloc.count,
                questionType: alloc.type,
                agentId: 'assessment-expert',
              },
            });
            if (error) throw error;
            const raw = (data?.questions ?? []) as GeneratedRawQuestion[];
            formatted.push(
              ...formatGeneratedQuestions(raw, alloc.type, undefined, alloc.pointsPerQuestion)
            );
          }
        } else {
          setGenerationStatus(`${effectiveCount} sual hazırlanır...`);
          const { data, error } = await supabase.functions.invoke('generate-quiz', {
            body: {
              topic: topicNames.join(', '),
              topics: topicNames,
              topicIds: selectedTopicIds,
              subject,
              grade,
              assessmentType,
              difficulty,
              questionCount: effectiveCount,
              questionType,
              agentId: 'assessment-expert',
            },
          });

          if (error) throw error;
          const raw = (data?.questions ?? []) as GeneratedRawQuestion[];
          const defaultWeight = effectiveCount > 0 ? Math.max(1, Math.round(100 / effectiveCount)) : 10;
          formatted.push(...formatGeneratedQuestions(raw, questionType, undefined, defaultWeight));
        }

        if (formatted.length === 0) {
          throw new Error('AI sual yarada bilmədi. Yenidən cəhd edin.');
        }

        setQuestions(formatted);
        setStep(4);
        toast.success(`${formatted.length} ədəd ${assessmentType.toUpperCase()} sualı hazırdır!`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sual yaratma xətası');
    } finally {
      setIsGenerating(false);
      setGenerationStatus('');
    }
  };

  const handleSaveOnline = async () => {
    if (!user) {
      toast.error('Yadda saxlamaq üçün daxil olmalısınız');
      return;
    }
    if (questions.length === 0) return;

    setIsSaving(true);
    try {
      const resolvedTopics =
        assessmentType === 'sinaq'
          ? sinaqBuckets.map((b) => ({ subject: b.subject, count: b.questionCount }))
          : await resolveTopicNames(selectedTopicIds, customTopics);

      const { data: quiz, error: quizErr } = await supabase
        .from('quizzes')
        .insert({
          creator_id: user.id,
          title: effectiveTitle,
          description: `${grade}-ci sinif üzrə avtomatik hazırlanmış ${assessmentType.toUpperCase()}`,
          subject: effectiveSubjectLabel,
          grade: `${grade}-ci sinif`,
          difficulty: difficulty === 'balanced' ? 'medium' : difficulty,
          duration,
          is_public: false,
          is_published: true,
          assessment_type: assessmentType,
          topics: resolvedTopics,
        })
        .select('id')
        .single();

      if (quizErr) throw quizErr;

      const questionRows = questions.map((q, idx) => {
        const explanationParts: string[] = [];
        if (q.rubric && q.rubric.length > 0) {
          explanationParts.push(`Qiymətləndirmə meyarları:\n- ${q.rubric.join('\n- ')}`);
        }
        if (q.sample_answer && q.sample_answer !== q.correct_answer) {
          explanationParts.push(`Nümunə cavab: ${q.sample_answer}`);
        }
        if (q.explanation) {
          explanationParts.push(q.explanation);
        }
        return {
          quiz_id: quiz.id,
          bank_question_id: q.bank_question_id ?? null,
          title: q.subjectLabel ?? null,
          question_text: q.question_text,
          question_type: q.question_type,
          options: q.options,
          correct_answer: q.correct_answer,
          explanation: explanationParts.length > 0 ? explanationParts.join('\n\n') : null,
          fill_blank_template: q.fill_blank_template,
          weight: q.weight ?? 10,
          question_image_url: q.question_image_url ?? null,
          order_index: idx,
        };
      });

      const { error: qErr } = await supabase.from('questions').insert(questionRows);
      if (qErr) throw qErr;

      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
      setSavedQuizId(quiz.id);
      toast.success('Qiymətləndirmə yadda saxlanıldı və onlayn istifadəyə hazırdır!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Yadda saxlama xətası');
    } finally {
      setIsSaving(false);
    }
  };

  const handleNormalizeTo100 = () => {
    if (questions.length === 0) return;
    const base = Math.floor(100 / questions.length);
    let remainder = 100 - base * questions.length;
    setQuestions((prev) =>
      prev.map((q) => {
        const extra = remainder > 0 ? 1 : 0;
        if (remainder > 0) remainder--;
        return { ...q, weight: base + extra };
      })
    );
    toast.success('Sual balları cəmi 100 bala bölündü');
  };

  const handleGenerateImageForQuestion = async (idx: number) => {
    const q = questions[idx];
    if (!q) return;
    setGeneratingImgIdx(idx);
    try {
      const { data, error } = await supabase.functions.invoke('generate-question-image', {
        body: {
          prompt: `Clean educational diagram or illustration for school exam question (${subject}, grade ${grade}): ${q.question_text}`,
        },
      });
      if (error) throw error;
      const imageUrl = data?.imageUrl || data?.url;
      if (!imageUrl) throw new Error('Şəkil yaradıla bilmədi');
      setQuestions((prev) =>
        prev.map((item, i) => (i === idx ? { ...item, question_image_url: imageUrl } : item))
      );
      toast.success(`Sual ${idx + 1} üçün şəkil əlavə edildi`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Şəkil yaratma xətası');
    } finally {
      setGeneratingImgIdx(null);
    }
  };

  return (
    <div className="min-h-screen bg-academic-paper/60 dark:bg-background p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Academic Page Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-academic-ink">
              Yeni imtahan
            </h1>
            <div className="mt-1 h-0.5 w-24 rounded-full bg-[#c23b2e]/80" />
          </div>
          <p className="text-xs text-muted-foreground">
            {assessmentType === 'msi'
              ? 'Mövzu Sınaq İmtahanı (MSİ)'
              : assessmentType === 'ksq'
                ? 'Kiçik Summativ Qiymətləndirmə (KSQ)'
                : assessmentType === 'bsq'
                  ? 'Böyük Summativ Qiymətləndirmə (BSQ)'
                  : 'Ümumi Sınaq İmtahanı'}
          </p>
        </div>

        {/* KSQ.AZ Style 4-Step Horizontal Stepper */}
        <div className="grid grid-cols-4 overflow-hidden rounded-xl border border-academic-line bg-card">
          {[
            { num: 1, label: 'Növ' },
            { num: 2, label: 'Mövzu' },
            { num: 3, label: 'Suallar' },
            { num: 4, label: 'Hazırdır' },
          ].map((s) => {
            const isCurrent = step === s.num;
            const isCompleted = step > s.num;
            const canClick = s.num < 4 || questions.length > 0;
            return (
              <button
                key={s.num}
                type="button"
                disabled={!canClick}
                onClick={() => canClick && setStep(s.num as 1 | 2 | 3 | 4)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-3 text-xs sm:text-sm font-semibold border-r last:border-r-0 border-academic-line transition-colors text-left ${
                  isCurrent
                    ? 'bg-academic-accent text-white'
                    : isCompleted
                      ? 'bg-academic-soft/50 text-academic-ink hover:bg-academic-soft'
                      : 'bg-card text-muted-foreground hover:bg-academic-surface/60 disabled:opacity-60'
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded text-[11px] font-bold tabular-nums shrink-0 ${
                    isCurrent
                      ? 'bg-white text-academic-accent'
                      : isCompleted
                        ? 'bg-academic-accent text-white'
                        : 'bg-academic-soft text-academic-ink'
                  }`}
                >
                  {isCompleted ? '✓' : s.num}
                </span>
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Step 1: Exam Type Selection (MSİ / KSQ / BSQ / Sınaq) */}
        {step === 1 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Əvvəlcə imtahanın növünü seçin. Sonra sinfi, fənni və mövzuları seçəcəksiniz.
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  {
                    type: 'msi' as const,
                    code: 'MSİ',
                    tag: '1 MÖVZU',
                    title: 'Mövzu sınaq imtahanı',
                    desc: 'Bir mövzu üzrə qısa sınaq: şagird mövzunu necə mənimsəyib. 4, 8, 12 və ya 16 sual.',
                    footer: 'Sual bankından və ya AI ilə dərhal yığ',
                  },
                  {
                    type: 'ksq' as const,
                    code: 'KSQ',
                    tag: 'BÖLMƏ',
                    title: 'Kiçik summativ qiymətləndirmə',
                    desc: 'Bölmə və ya fəsil üzrə. Bir neçə mövzu seçirsiniz. 4–32 sual, 100 bal.',
                    footer: 'Mövzu-bal matrisi və ya öz planınla',
                  },
                  {
                    type: 'bsq' as const,
                    code: 'BSQ',
                    tag: 'YARIMİL',
                    title: 'Böyük summativ qiymətləndirmə',
                    desc: 'Yarımil üzrə, rəsmi başlıqla və spesifikasiya cədvəli ilə. 4–32 sual, 100 bal.',
                    footer: 'A/B variantları və QR optik kartla',
                  },
                  {
                    type: 'sinaq' as const,
                    code: 'SINAQ',
                    tag: 'ÇOXFƏNNLİ',
                    title: 'Ümumi Sınaq İmtahanı',
                    desc: '3–6 fənn üzrə kompleks imtahan. Hər fənn üçün ayrıca sual sayı və mövzular.',
                    footer: 'Fənlər üzrə vahid imtahan vərəqi',
                  },
                ] as const
              ).map((card) => {
                const active = assessmentType === card.type;
                return (
                  <button
                    key={card.type}
                    type="button"
                    onClick={() => {
                      handleTypeChange(card.type);
                      setStep(2);
                    }}
                    className={`group academic-card p-5 text-left flex flex-col justify-between transition-all hover:border-academic-accent ${
                      active ? 'border-academic-accent ring-1 ring-academic-accent/30' : ''
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-display text-3xl font-extrabold tracking-tight text-academic-accent block">
                            {card.code}
                          </span>
                          <div className="mt-1 h-0.5 w-14 rounded-full bg-[#c23b2e]/75" />
                        </div>
                        <span className="rounded-md bg-academic-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-academic-accent">
                          {card.tag}
                        </span>
                      </div>

                      <h2 className="font-display text-base font-bold text-academic-ink">
                        {card.title}
                      </h2>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {card.desc}
                      </p>
                    </div>

                    <div className="mt-5 pt-3 border-t border-dashed border-academic-line flex items-center justify-between text-xs font-medium text-muted-foreground group-hover:text-academic-accent">
                      <span>{card.footer}</span>
                      <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 2: Topics & Subject & Grade(s) */}
        {step === 2 && (
          <div className="space-y-4">
            {/* Selected Exam Type Summary Strip */}
            <div className="academic-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  İmtahanın növü
                </span>
                <span className="rounded bg-academic-accent px-2 py-0.5 font-bold text-white uppercase">
                  {assessmentType}
                </span>
                <span className="font-semibold text-academic-ink">
                  {assessmentType === 'msi'
                    ? 'Mövzu sınaq imtahanı'
                    : assessmentType === 'ksq'
                      ? 'Kiçik summativ qiymətləndirmə'
                      : assessmentType === 'bsq'
                        ? 'Böyük summativ qiymətləndirmə'
                        : 'Ümumi Sınaq İmtahanı'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="font-semibold text-academic-accent hover:underline"
              >
                Dəyiş
              </button>
            </div>

            {/* Recent Upload Filter Bar + List (when using Sual Bankı) */}
            {sourceMode !== 'ai' && (
              <div className="space-y-3">
                <div className="academic-card px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <Clock className="h-3.5 w-3.5 text-academic-accent" />
                    <span className="font-semibold text-academic-ink">Yüklənmə vaxtı:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'Hamısı' },
                          { id: 'latest_batch', label: 'Son yüklənənlər' },
                          { id: '1h', label: 'Son 1 saat' },
                          { id: '24h', label: 'Bu gün' },
                          { id: '7d', label: 'Son 7 gün' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setRecentWindow(opt.id);
                            setSelectedRecentIds([]);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                            recentWindow === opt.id
                              ? 'bg-academic-accent text-white border-academic-accent'
                              : 'bg-card border-academic-line text-foreground hover:border-academic-accent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    Aktiv hovuzda: <strong className="text-foreground">{bankQuestions.length}</strong> sual
                  </span>
                </div>

                {recentWindow !== 'all' && (
                  <div className="academic-card p-4 space-y-3 border-academic-accent/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="text-sm font-bold text-academic-ink">
                          Son Yüklənən Sualların Siyahısı ({recentDisplayList.length} sual)
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          İstədiyiniz sualları işarələyib birbaşa imtahan/test yarada bilərsiniz.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                          <Checkbox
                            checked={recentScopeAll}
                            onCheckedChange={(c) => {
                              setRecentScopeAll(Boolean(c));
                              setSelectedRecentIds([]);
                            }}
                          />
                          <span>Bütün fənn/siniflər</span>
                        </label>
                        {recentDisplayList.length > 0 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => {
                              if (selectedRecentIds.length === recentDisplayList.length) {
                                setSelectedRecentIds([]);
                              } else {
                                setSelectedRecentIds(recentDisplayList.map((q) => q.id));
                              }
                            }}
                          >
                            {selectedRecentIds.length === recentDisplayList.length
                              ? 'Seçimi təmizlə'
                              : `Hamısını seç (${recentDisplayList.length})`}
                          </Button>
                        )}
                        {selectedRecentIds.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 text-xs bg-academic-accent text-white hover:bg-academic-accent-deep"
                            onClick={() => {
                              const picked = recentDisplayList
                                .filter((q) => selectedRecentIds.includes(q.id))
                                .map((q) => ({
                                  ...bankItemToPrintableQuestion(q, q.weight ?? 10),
                                  subjectLabel: q.subject ?? undefined,
                                }));
                              if (picked.length === 0) return;
                              setQuestions(picked);
                              setSavedQuizId(null);
                              setStep(4);
                              toast.success(`${picked.length} son yüklənən sualla imtahan hazırdır!`);
                            }}
                          >
                            Seçilmiş {selectedRecentIds.length} sualla yarat
                          </Button>
                        )}
                      </div>
                    </div>

                    {recentLoading ? (
                      <p className="text-xs text-muted-foreground py-4 text-center">
                        Son yüklənən suallar gətirilir...
                      </p>
                    ) : recentBatches.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-4 text-center">
                        Bu zaman aralığında yüklənmiş sual tapılmadı.
                      </p>
                    ) : (
                      <div className="max-h-[340px] overflow-y-auto space-y-2.5 pr-1">
                        {recentBatches.map((batch, batchIdx) => {
                          const batchIds = batch.questions.map((q) => q.id);
                          const selectedCountInBatch = batchIds.filter((id) =>
                            selectedRecentIds.includes(id)
                          ).length;
                          const allBatchSelected =
                            batchIds.length > 0 && selectedCountInBatch === batchIds.length;
                          const isExpanded =
                            expandedBatchIds[batch.batchId] ?? batchIdx === 0;

                          return (
                            <div
                              key={batch.batchId}
                              className="rounded-xl border border-academic-line bg-card overflow-hidden"
                            >
                              {/* Batch Header with Upload Date & Time */}
                              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-academic-surface/60 border-b border-academic-line/60">
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <Checkbox
                                    checked={allBatchSelected}
                                    onCheckedChange={() => {
                                      setSelectedRecentIds((prev) => {
                                        if (allBatchSelected) {
                                          return prev.filter((id) => !batchIds.includes(id));
                                        }
                                        const merged = new Set([...prev, ...batchIds]);
                                        return Array.from(merged);
                                      });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedBatchIds((prev) => ({
                                        ...prev,
                                        [batch.batchId]: !isExpanded,
                                      }))
                                    }
                                    className="flex flex-wrap items-center gap-1.5 text-left min-w-0 flex-1"
                                  >
                                    <span className="text-xs font-bold text-academic-ink">
                                      {batch.questions.length > 1
                                        ? 'Toplu yükləmə'
                                        : 'Sual yükləməsi'}
                                    </span>
                                    <Badge variant="outline" className="text-[10px] font-mono">
                                      {batch.dateTimeLabel}
                                    </Badge>
                                    {batch.subjects.slice(0, 2).map((s) => (
                                      <Badge key={s} variant="secondary" className="text-[10px]">
                                        {s}
                                      </Badge>
                                    ))}
                                    {batch.grades.slice(0, 2).map((g) => (
                                      <Badge key={g} variant="outline" className="text-[10px]">
                                        {g}
                                      </Badge>
                                    ))}
                                  </button>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] font-semibold text-academic-accent tabular-nums">
                                    {selectedCountInBatch > 0
                                      ? `${selectedCountInBatch}/${batch.questions.length} seçilib`
                                      : `${batch.questions.length} sual`}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedBatchIds((prev) => ({
                                        ...prev,
                                        [batch.batchId]: !isExpanded,
                                      }))
                                    }
                                    className="p-1 rounded hover:bg-academic-soft text-muted-foreground"
                                    aria-label="Partiyanı aç/bağla"
                                  >
                                    <ChevronDown
                                      className={`h-4 w-4 transition-transform ${
                                        isExpanded ? 'rotate-180' : ''
                                      }`}
                                    />
                                  </button>
                                </div>
                              </div>

                              {/* Questions inside this batch */}
                              {isExpanded && (
                                <div className="divide-y divide-academic-line/50">
                                  {batch.questions.map((q) => {
                                    const checked = selectedRecentIds.includes(q.id);
                                    const lvl = getBankItemLevel(q);
                                    const topic = getBankItemTopic(q);
                                    return (
                                      <label
                                        key={q.id}
                                        className={`flex items-start gap-2.5 px-3 py-2 text-xs cursor-pointer transition-colors ${
                                          checked ? 'bg-academic-soft/40' : 'hover:bg-academic-surface/40'
                                        }`}
                                      >
                                        <Checkbox
                                          checked={checked}
                                          onCheckedChange={() =>
                                            setSelectedRecentIds((prev) =>
                                              prev.includes(q.id)
                                                ? prev.filter((id) => id !== q.id)
                                                : [...prev, q.id]
                                            )
                                          }
                                          className="mt-0.5"
                                        />
                                        <div className="min-w-0 flex-1 space-y-1">
                                          <div className="flex flex-wrap items-center gap-1">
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
                                          </div>
                                          <p className="text-foreground/90 line-clamp-2">{q.question_text}</p>
                                        </div>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {assessmentType === 'sinaq' ? (
              <div className="academic-card p-5 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">Sinif seçin (4, 5, 6 və s. üzrə ayrılır) *</Label>
                      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer text-muted-foreground">
                        <Checkbox
                          checked={includeUntaggedBank}
                          onCheckedChange={(c) => setIncludeUntaggedBank(Boolean(c))}
                        />
                        <span>Sinifsizləri də göstər</span>
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={handleSelectMixedGrades}
                        className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                          selectedGrades.length === 0
                            ? 'bg-academic-accent text-white border-academic-accent'
                            : 'bg-card border-academic-line text-foreground hover:border-academic-accent'
                        }`}
                      >
                        Qarışıq
                      </button>
                      {SCHOOL_GRADES.map((g) => {
                        const gStr = String(g);
                        const active = selectedGrades.includes(gStr);
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() => handleToggleGradePill(gStr)}
                            className={`h-8 min-w-[34px] px-2 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${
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
                  <div>
                    <Label className="mb-2 block text-xs">Başlıq (istəyə bağlı)</Label>
                    <Input
                      placeholder={effectiveTitle}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="block text-xs">
                    Sınaq Fənlərini Seçin ({sinaqBuckets.length} fənn, cəmi {totalSinaqQuestions} sual)
                  </Label>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {ALL_SCHOOL_SUBJECTS.map((subj) => {
                      const bucket = sinaqBuckets.find((b) => b.subject === subj);
                      return (
                        <div
                          key={subj}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                            bucket ? 'border-academic-accent bg-academic-soft/50' : 'border-academic-line'
                          }`}
                        >
                          <label className="flex items-center gap-2 cursor-pointer flex-1">
                            <Checkbox
                              checked={Boolean(bucket)}
                              onCheckedChange={() => toggleSinaqSubject(subj)}
                            />
                            <span className="text-sm font-medium">{subj}</span>
                          </label>
                          {bucket && (
                            <Input
                              type="number"
                              min={3}
                              max={30}
                              value={bucket.questionCount}
                              onChange={(e) =>
                                updateBucket(subj, (b) => ({
                                  ...b,
                                  questionCount: Math.max(1, Math.min(30, Number(e.target.value) || 5)),
                                }))
                              }
                              className="h-7 w-16 text-xs text-center tabular-nums"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {sinaqBuckets.map((bucket) => {
                  const bankTopics = sinaqSubjectTopicStatsMap.get(bucket.subject) ?? [];
                  return (
                    <div key={bucket.subject} className="space-y-3 rounded-xl border border-academic-line p-4 bg-academic-surface/30">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-bold text-academic-ink">
                            {bucket.subject}
                          </span>
                          <Badge variant="secondary" className="text-[11px] tabular-nums">
                            {bucket.bankTopicSlots.length > 0
                              ? `${bucket.bankTopicSlots.reduce((s, sl) => s + sl.count, 0)} sual (mövzu planı)`
                              : `${bucket.questionCount} sual (ümumi)`}
                          </Badge>
                        </div>
                        {sourceMode !== 'ai' && bankTopics.length > 0 && (
                          <span className="text-[11px] text-muted-foreground">
                            Bankda {bankTopics.reduce((s, t) => s + t.count, 0)} sual ({bankTopics.length} mövzu)
                          </span>
                        )}
                      </div>

                      {sourceMode !== 'ai' ? (
                        bankLoading ? (
                          <p className="text-xs text-muted-foreground">Mövzular yüklənir...</p>
                        ) : bankTopics.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Seçilmiş sinif(lər) üçün {bucket.subject} fənnində Sual Bankında sual tapılmadı.
                            {sourceMode === 'hybrid'
                              ? ' Hibrid rejimdə bu fənn AI ilə tamamlanacaq.'
                              : ' Yuxarıdan Hibrid/AI rejiminə keçə və ya başqa sinif seçə bilərsiniz.'}
                          </p>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-[11px] text-muted-foreground">
                              Bu fənn üzrə sual götürüləcək mövzuları seçin (seçilməsə, fənnin bütün suallarından götürülər):
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {bankTopics.map((stat) => {
                                const slot = bucket.bankTopicSlots.find((s) => s.topic === stat.topic);
                                const active = Boolean(slot);
                                return (
                                  <button
                                    key={stat.topic}
                                    type="button"
                                    onClick={() =>
                                      updateBucket(bucket.subject, (b) => {
                                        const exists = b.bankTopicSlots.some((s) => s.topic === stat.topic);
                                        if (exists) {
                                          return {
                                            ...b,
                                            bankTopicSlots: b.bankTopicSlots.filter((s) => s.topic !== stat.topic),
                                          };
                                        }
                                        return {
                                          ...b,
                                          bankTopicSlots: [
                                            ...b.bankTopicSlots,
                                            {
                                              topic: stat.topic,
                                              count: Math.min(5, Math.max(1, stat.count)),
                                              pointsPerQuestion: Math.max(1, Math.round(stat.avgWeight) || 10),
                                              useBankWeight: false,
                                              difficultyFilter: 'balanced',
                                              questionTypeFilter: 'all',
                                            },
                                          ],
                                        };
                                      })
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                                      active
                                        ? 'border-academic-accent bg-academic-accent text-white font-semibold'
                                        : 'border-academic-line bg-card text-foreground hover:border-academic-accent'
                                    }`}
                                  >
                                    <span className="max-w-[200px] truncate">{stat.topic}</span>
                                    <span className={`text-[10px] tabular-nums ${active ? 'text-white/85' : 'text-muted-foreground'}`}>
                                      ({stat.count})
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {bucket.bankTopicSlots.length > 0 && (
                              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                {bucket.bankTopicSlots.map((slot) => {
                                  const maxAvail = bankTopics.find((t) => t.topic === slot.topic)?.count ?? 50;
                                  return (
                                    <div
                                      key={slot.topic}
                                      className="flex items-center justify-between gap-2 rounded-lg border border-academic-line bg-card px-2.5 py-1.5 text-xs"
                                    >
                                      <span className="truncate font-medium">{slot.topic}</span>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <Input
                                          type="number"
                                          min={1}
                                          max={Math.max(1, maxAvail)}
                                          value={slot.count}
                                          onChange={(e) => {
                                            const val = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                                            updateBucket(bucket.subject, (b) => ({
                                              ...b,
                                              bankTopicSlots: b.bankTopicSlots.map((s) =>
                                                s.topic === slot.topic ? { ...s, count: val } : s
                                              ),
                                            }));
                                          }}
                                          className="h-7 w-14 text-center text-xs tabular-nums"
                                        />
                                        <span className="text-[11px] text-muted-foreground">/ {maxAvail}</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )
                      ) : (
                        <SubjectTopicSelectorPanel
                          grade={grade}
                          subject={bucket.subject}
                          assessmentType="sinaq"
                          selectedTopicIds={bucket.selectedTopicIds}
                          customTopics={bucket.customTopics}
                          onToggleTopicId={(id) =>
                            updateBucket(bucket.subject, (b) => ({
                              ...b,
                              selectedTopicIds: b.selectedTopicIds.includes(id)
                                ? b.selectedTopicIds.filter((x) => x !== id)
                                : [...b.selectedTopicIds, id],
                            }))
                          }
                          onAddCustomTopic={(topic) =>
                            updateBucket(bucket.subject, (b) => ({
                              ...b,
                              customTopics: [...b.customTopics, topic],
                            }))
                          }
                          onRemoveCustomTopic={(idx) =>
                            updateBucket(bucket.subject, (b) => ({
                              ...b,
                              customTopics: b.customTopics.filter((_, i) => i !== idx),
                            }))
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : isBankBlueprintMode ? (
              <KsqTopicSelector
                assessmentType={assessmentType}
                subject={subject}
                onSelectSubject={(s) => {
                  setSubject(s);
                  setBlueprintSlots([]);
                }}
                subjectCounts={curriculumMeta?.subjectCounts ?? {}}
                selectedGrades={selectedGrades}
                onToggleGrade={handleToggleGradePill}
                onSelectMixedGrades={handleSelectMixedGrades}
                topicStats={bankTopicStats}
                isLoading={bankLoading}
                includeUntagged={includeUntaggedBank}
                onToggleIncludeUntagged={setIncludeUntaggedBank}
                selectedSlots={blueprintSlots}
                onToggleTopic={handleToggleBankTopic}
                onSelectAllTopics={handleSelectAllBankTopics}
                bankQuestions={bankQuestions}
                onToggleManualQuestion={handleToggleManualTopicQuestion}
              />
            ) : (
              <div className="academic-card p-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="mb-2 block text-xs">Sinif</Label>
                    <Select value={String(grade)} onValueChange={(v) => setSelectedGrades([v])}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {SCHOOL_GRADES.map((g) => (
                          <SelectItem key={g} value={String(g)}>{g}-ci sinif</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="mb-2 block text-xs">Fənn</Label>
                    <Select value={subject} onValueChange={setSubject}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {ALL_SCHOOL_SUBJECTS.map((s) => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <SubjectTopicSelectorPanel
                  grade={grade}
                  subject={subject}
                  assessmentType={assessmentType === 'bsq' ? 'bsq' : 'ksq'}
                  selectedTopicIds={selectedTopicIds}
                  customTopics={customTopics}
                  onToggleTopicId={(id) =>
                    setSelectedTopicIds((prev) =>
                      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                    )
                  }
                  onAddCustomTopic={(topic) => setCustomTopics((prev) => [...prev, topic])}
                  onRemoveCustomTopic={(idx) =>
                    setCustomTopics((prev) => prev.filter((_, i) => i !== idx))
                  }
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button variant="outline" onClick={() => setStep(1)} className="gap-2 rounded-xl">
                <ArrowLeft className="h-4 w-4" /> Geri
              </Button>
              <div className="flex items-center gap-3">
                {isBankBlueprintMode && assessmentType !== 'sinaq' && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {blueprintSlots.length > 0
                      ? `${blueprintSlots.length} mövzu seçildi`
                      : 'Ən azı 1 mövzu seçin'}
                  </span>
                )}
                <Button
                  onClick={() => setStep(3)}
                  disabled={isBankBlueprintMode && assessmentType !== 'sinaq' && blueprintSlots.length === 0}
                  className="gap-2 rounded-xl bg-academic-accent text-white hover:bg-academic-accent-deep"
                >
                  Davam et <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Source, Plan & Summary Sidebar */}
        {step === 3 && (
          <div className="space-y-4">
            {/* Breadcrumb Context Strip */}
            <div className="academic-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-academic-accent px-2 py-0.5 font-bold text-white uppercase">
                  {assessmentType}
                </span>
                <span className="font-semibold text-academic-ink">
                  {effectiveSubjectLabel} · {gradeDisplayLabel}
                </span>
                {isBankBlueprintMode && (
                  <span className="text-muted-foreground tabular-nums">
                    ▶ Seçilmiş mövzular: {blueprintSlots.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="font-semibold text-academic-accent hover:underline"
              >
                Dəyiş
              </button>
            </div>

            <div className="grid gap-6 lg:grid-cols-[1fr_320px] items-start">
              {/* Left Column: Source, Count, Blueprint/Plan, Header */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <h2 className="font-display text-base font-bold text-academic-ink">
                    Suallar haradan olsun?
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: 'bank',
                          title: 'Hazır suallar',
                          badge: 'SUAL BANKI',
                          desc: 'Öz Sual Bankınızdakı hazır suallardan dərhal yığılır.',
                          icon: <Database className="h-4 w-4 text-academic-accent" />,
                        },
                        {
                          id: 'hybrid',
                          title: 'Hibrid (Baza + AI)',
                          badge: 'TÖVSİYƏ',
                          desc: 'Əvvəl bankdan götürür, çatışmayan sualları AI tamamlayır.',
                          icon: <Layers className="h-4 w-4 text-academic-accent" />,
                        },
                        {
                          id: 'ai',
                          title: 'Yeni suallar',
                          badge: 'AI İLƏ',
                          desc: 'Süni intellekt seçdiyiniz mövzulardan yeni suallar yazır.',
                          icon: <Sparkles className="h-4 w-4 text-academic-accent" />,
                        },
                      ] as const
                    ).map((opt) => {
                      const active = sourceMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSourceMode(opt.id)}
                          className={`rounded-2xl border p-4 text-left transition-all space-y-2 ${
                            active
                              ? 'border-academic-accent bg-academic-soft/50 ring-1 ring-academic-accent/40'
                              : 'border-academic-line bg-card hover:border-academic-accent/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-academic-ink">
                              {opt.icon}
                              {opt.title}
                            </span>
                            <span className="rounded bg-academic-soft px-1.5 py-0.5 text-[10px] font-bold text-academic-accent">
                              {opt.badge}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isBankBlueprintMode && assessmentType === 'sinaq' ? (
                  <div className="academic-card p-5 space-y-3">
                    <p className="text-sm font-bold text-academic-ink">
                      Sınaq Fənləri və Mövzu Planı (Sual Bankından)
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {sinaqBuckets.map((b) => {
                        const slotTotal = b.bankTopicSlots.reduce((s, sl) => s + sl.count, 0);
                        return (
                          <div key={b.subject} className="rounded-xl border border-academic-line p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between font-semibold">
                              <span>{b.subject}</span>
                              <Badge variant="secondary" className="tabular-nums">
                                {slotTotal > 0 ? slotTotal : b.questionCount} sual
                              </Badge>
                            </div>
                            <p className="text-muted-foreground">
                              {b.bankTopicSlots.length > 0
                                ? b.bankTopicSlots.map((sl) => `${sl.topic} (${sl.count})`).join(', ')
                                : 'Fənnin ümumi hovuzundan seçiləcək'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : isBankBlueprintMode ? (
                  <>
                    {/* Quick Count + Mode Switcher + B Variant */}
                    <div className="academic-card p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-academic-ink mr-1">
                            Neçə sual olsun?
                          </span>
                          {[4, 8, 12, 16, 20].map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => {
                                setQuickQuestionCount(cnt);
                                setRowPlan(buildDefaultRowPlan(cnt));
                                // Distribute count proportionally across selected topic slots
                                if (blueprintSlots.length > 0) {
                                  const perTopic = Math.max(1, Math.floor(cnt / blueprintSlots.length));
                                  let rem = cnt - perTopic * blueprintSlots.length;
                                  setBlueprintSlots((prev) =>
                                    prev.map((slot) => {
                                      const extra = rem > 0 ? 1 : 0;
                                      if (rem > 0) rem--;
                                      return { ...slot, count: Math.max(1, perTopic + extra) };
                                    })
                                  );
                                }
                              }}
                              className={`h-9 min-w-[44px] px-3 rounded-lg text-sm font-bold border tabular-nums transition-colors ${
                                (planMode === 'row_plan' ? rowPlan.length : blueprintTotalCount) === cnt
                                  ? 'bg-academic-accent text-white border-academic-accent'
                                  : 'bg-card border-academic-line text-foreground hover:border-academic-accent'
                              }`}
                            >
                              {cnt}
                            </button>
                          ))}
                        </div>

                        <div className="flex rounded-lg border border-academic-line p-0.5 bg-academic-surface text-xs">
                          <button
                            type="button"
                            onClick={() => setPlanMode('topic_matrix')}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                              planMode === 'topic_matrix'
                                ? 'bg-card text-academic-ink shadow-xs'
                                : 'text-muted-foreground'
                            }`}
                          >
                            Mövzu-Bal Matrisi
                          </button>
                          <button
                            type="button"
                            onClick={() => setPlanMode('row_plan')}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                              planMode === 'row_plan'
                                ? 'bg-card text-academic-ink shadow-xs'
                                : 'text-muted-foreground'
                            }`}
                          >
                            Sətir Planı (1–N)
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-muted-foreground tabular-nums">
                        Səviyyələr üzrə standart: I 20 · II 30 · III 30 · IV 20 bal
                      </p>

                      <label className="flex items-start gap-2.5 pt-2 border-t border-academic-line/70 cursor-pointer">
                        <Checkbox
                          checked={includeVariantB}
                          onCheckedChange={(c) => setIncludeVariantB(Boolean(c))}
                          className="mt-0.5"
                        />
                        <div className="text-xs">
                          <span className="font-semibold text-foreground block">B variantı</span>
                          <span className="text-muted-foreground">
                            Çap zamanı yanaşı oturan şagirdlər üçün qarışdırılmış paralel B variantı aktivləşir.
                          </span>
                        </div>
                      </label>
                    </div>

                    {planMode === 'topic_matrix' ? (
                      <BankBlueprintMatrix
                        sourceMode={sourceMode === 'hybrid' ? 'hybrid' : 'bank'}
                        slots={blueprintSlots}
                        topicStatsMap={bankTopicStatsMap}
                        onUpdateSlot={handleUpdateBlueprintSlot}
                        onRemoveSlot={handleRemoveBlueprintSlot}
                        onNormalizeBlueprintTo100={handleNormalizeBlueprintTo100}
                      />
                    ) : (
                      <CustomRowPlanEditor rowPlan={rowPlan} onChange={setRowPlan} />
                    )}
                  </>
                ) : (
                  <div className="academic-card p-5 space-y-5">
                    {assessmentType === 'sinaq' ? (
                      <div className="rounded-xl bg-muted/40 p-4 text-sm">
                        <p className="font-medium mb-2">
                          Fənlər üzrə sual bölgüsü (Cəmi: {totalSinaqQuestions} sual):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {sinaqBuckets.map((b) => (
                            <Badge key={b.subject} variant="secondary">
                              {b.subject}: {b.questionCount} sual
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between rounded-xl border border-border/50 bg-muted/30 p-3">
                          <div>
                            <p className="text-sm font-medium">Qarışıq Sual Tipləri (Konstruktor)</p>
                            <p className="text-xs text-muted-foreground">
                              Məsələn: 5 qapalı + 3 açıq sual və hər birinin öz balı
                            </p>
                          </div>
                          <Switch checked={useMixedTypes} onCheckedChange={setUseMixedTypes} />
                        </div>
                        {useMixedTypes ? (
                          <div className="space-y-2.5 rounded-xl border border-border/50 p-4">
                            {mixedAllocations.map((alloc) => (
                              <div key={alloc.type} className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-medium min-w-[170px]">{alloc.label}</span>
                                <div className="flex items-center gap-2">
                                  <Input
                                    type="number"
                                    min={0}
                                    max={40}
                                    value={alloc.count}
                                    onChange={(e) =>
                                      setMixedAllocations((prev) =>
                                        prev.map((a) =>
                                          a.type === alloc.type
                                            ? { ...a, count: Math.max(0, Math.min(40, Number(e.target.value) || 0)) }
                                            : a
                                        )
                                      )
                                    }
                                    className="h-8 w-16 text-center text-xs"
                                  />
                                  <span className="text-xs text-muted-foreground">×</span>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={alloc.pointsPerQuestion}
                                    onChange={(e) =>
                                      setMixedAllocations((prev) =>
                                        prev.map((a) =>
                                          a.type === alloc.type
                                            ? { ...a, pointsPerQuestion: Math.max(1, Math.min(100, Number(e.target.value) || 1)) }
                                            : a
                                        )
                                      )
                                    }
                                    className="h-8 w-16 text-center text-xs"
                                  />
                                  <span className="text-xs text-muted-foreground w-16 text-right tabular-nums">
                                    = {alloc.count * alloc.pointsPerQuestion} bal
                                  </span>
                                </div>
                              </div>
                            ))}
                            <div className="pt-2 border-t border-border/40 flex items-center justify-between text-sm font-semibold">
                              <span>Cəmi: {mixedTotalCount} sual</span>
                              <span className={mixedTotalPoints === 100 ? 'text-emerald-500' : 'text-primary'}>
                                {mixedTotalPoints} bal
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <Label className="mb-2 block">Sual sayı *</Label>
                            <div className="flex flex-wrap items-center gap-2">
                              {PRESET_COUNTS.map((cnt) => (
                                <Button
                                  key={cnt}
                                  type="button"
                                  variant={!customCount && questionCount === cnt ? 'default' : 'outline'}
                                  onClick={() => {
                                    setQuestionCount(cnt);
                                    setCustomCount('');
                                  }}
                                >
                                  {cnt} sual
                                </Button>
                              ))}
                              <Input
                                type="number"
                                min={1}
                                max={50}
                                placeholder="Fərdi say..."
                                value={customCount}
                                onChange={(e) => setCustomCount(e.target.value)}
                                className="w-32"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-3">
                      {(!useMixedTypes || assessmentType === 'sinaq') && (
                        <div>
                          <Label className="mb-2 block text-xs">Sual tipi</Label>
                          <Select value={questionType} onValueChange={setQuestionType}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {QUESTION_TYPES.map((qt) => (
                                <SelectItem key={qt.value} value={qt.value}>{qt.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <div>
                        <Label className="mb-2 block text-xs">Çətinlik səviyyəsi</Label>
                        <Select value={difficulty} onValueChange={setDifficulty}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="balanced">KSQ/BSQ Standartı (Balanslı)</SelectItem>
                            <SelectItem value="easy">Asan</SelectItem>
                            <SelectItem value="medium">Orta</SelectItem>
                            <SelectItem value="hard">Çətin</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="mb-2 block text-xs">Müddət (dəqiqə)</Label>
                        <Input
                          type="number"
                          min={5}
                          max={240}
                          value={duration}
                          onChange={(e) => setDuration(Number(e.target.value) || 45)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Collapsible Sheet Header Editor ("Vərəqin başlığı") */}
                <SheetHeaderEditor
                  title={title}
                  onTitleChange={setTitle}
                  defaultTitlePlaceholder={effectiveTitle}
                  schoolName={schoolName}
                  onSchoolNameChange={setSchoolName}
                  teacherName={teacherName}
                  onTeacherNameChange={setTeacherName}
                  gradeLabel={gradeDisplayLabel}
                  examDate={examDate}
                  onExamDateChange={setExamDate}
                />
              </div>

              {/* Right Column: Sticky XÜLASƏ Card */}
              <aside className="academic-card p-5 space-y-4 lg:sticky lg:top-6">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Xülasə
                </p>

                <div className="space-y-2 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-academic-line pb-1.5">
                    <span className="text-muted-foreground">Növ</span>
                    <span className="font-semibold text-academic-ink uppercase">{assessmentType}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-academic-line pb-1.5">
                    <span className="text-muted-foreground">Fənn</span>
                    <span className="font-semibold text-academic-ink truncate max-w-[160px]">{effectiveSubjectLabel}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-academic-line pb-1.5">
                    <span className="text-muted-foreground">Sinif</span>
                    <span className="font-semibold text-academic-ink">{gradeDisplayLabel}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-academic-line pb-1.5">
                    <span className="text-muted-foreground">Mövzular</span>
                    <span className="font-semibold text-academic-ink">
                      {assessmentType === 'sinaq'
                        ? sinaqTopicCount
                        : isBankBlueprintMode
                          ? blueprintSlots.length
                          : selectedTopicIds.length + customTopics.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-academic-line pb-1.5">
                    <span className="text-muted-foreground">Suallar</span>
                    <span className="font-bold text-academic-ink">
                      {assessmentType === 'sinaq'
                        ? sinaqEffectiveQuestionCount
                        : isBankBlueprintMode
                          ? planMode === 'row_plan'
                            ? rowPlan.length
                            : blueprintTotalCount
                          : effectiveCount}{' '}
                      sual
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 text-sm">
                    <span className="font-bold text-academic-ink">Cəmi bal</span>
                    <span className="font-extrabold text-academic-accent">
                      {assessmentType === 'sinaq'
                        ? sinaqEffectiveTotalPoints
                        : isBankBlueprintMode
                          ? planMode === 'row_plan'
                            ? rowPlan.reduce((s, r) => s + r.points, 0)
                            : blueprintSlots.reduce(
                                (s, slot) =>
                                  s +
                                  Math.round(
                                    slot.count *
                                      (slot.useBankWeight
                                        ? (bankTopicStatsMap.get(slot.topic)?.avgWeight ?? slot.pointsPerQuestion)
                                        : slot.pointsPerQuestion)
                                  ),
                                0
                              )
                          : useMixedTypes
                            ? mixedTotalPoints
                            : 100}{' '}
                      bal
                    </span>
                  </div>
                </div>

                <Button
                  onClick={handleGenerate}
                  disabled={
                    isGenerating ||
                    (assessmentType === 'sinaq'
                      ? sinaqEffectiveQuestionCount === 0
                      : isBankBlueprintMode &&
                        (planMode === 'row_plan' ? rowPlan.length === 0 : blueprintTotalCount === 0))
                  }
                  className="w-full h-11 rounded-xl bg-academic-accent text-white hover:bg-academic-accent-deep font-semibold gap-2"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {generationStatus || 'Hazırlanır...'}
                    </>
                  ) : (
                    <>
                      {isBankBlueprintMode && sourceMode === 'bank' ? (
                        <Database className="h-4 w-4" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      İmtahanı Hazırla
                    </>
                  )}
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep(2)}
                  className="w-full gap-1.5 text-xs text-muted-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Mövzulara qayıt
                </Button>
              </aside>
            </div>

            {/* Mobile Sticky Action Bar for Step 3 */}
            <div className="lg:hidden fixed bottom-16 left-0 right-0 z-30 border-t border-academic-line bg-background/95 backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg">
              <div className="text-xs tabular-nums">
                <span className="font-bold text-academic-ink">
                  {assessmentType === 'sinaq'
                    ? sinaqEffectiveQuestionCount
                    : isBankBlueprintMode
                      ? planMode === 'row_plan'
                        ? rowPlan.length
                        : blueprintTotalCount
                      : effectiveCount}{' '}
                  sual
                </span>
                <span className="text-muted-foreground mx-1">·</span>
                <span className="font-semibold text-academic-accent">
                  {assessmentType === 'sinaq'
                    ? sinaqEffectiveTotalPoints
                    : isBankBlueprintMode
                      ? planMode === 'row_plan'
                        ? rowPlan.reduce((s, r) => s + r.points, 0)
                        : blueprintSlots.reduce(
                            (s, slot) =>
                              s +
                              Math.round(
                                slot.count *
                                  (slot.useBankWeight
                                    ? (bankTopicStatsMap.get(slot.topic)?.avgWeight ?? slot.pointsPerQuestion)
                                    : slot.pointsPerQuestion)
                              ),
                            0
                          )
                      : useMixedTypes
                        ? mixedTotalPoints
                        : 100}{' '}
                  bal
                </span>
              </div>
              <Button
                onClick={handleGenerate}
                disabled={
                  isGenerating ||
                  (assessmentType === 'sinaq'
                    ? sinaqEffectiveQuestionCount === 0
                    : isBankBlueprintMode &&
                      (planMode === 'row_plan' ? rowPlan.length === 0 : blueprintTotalCount === 0))
                }
                size="sm"
                className="rounded-xl bg-academic-accent text-white hover:bg-academic-accent-deep font-semibold gap-1.5 px-4"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Hazırlanır...
                  </>
                ) : (
                  <>
                    {isBankBlueprintMode && sourceMode === 'bank' ? (
                      <Database className="h-3.5 w-3.5" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    İmtahanı Hazırla
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Preview, Online Save & Print */}
        {step === 4 && (
          <div className="mx-auto max-w-[960px] space-y-6">
            {/* Academic Exam Header & Actions */}
            <div className="academic-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2.5">
                  <ul className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <li className="rounded-lg bg-academic-accent px-2.5 py-1 text-white uppercase tracking-wide">
                      {assessmentType.toUpperCase()}
                    </li>
                    <li className="rounded-lg bg-academic-soft px-2.5 py-1 text-academic-accent">
                      {grade}-ci sinif
                    </li>
                    <li className="rounded-lg bg-academic-soft px-2.5 py-1 text-academic-accent">
                      {effectiveSubjectLabel}
                    </li>
                    <li className="rounded-lg bg-academic-soft px-2.5 py-1 text-academic-accent tabular-nums">
                      {questions.length} sual
                    </li>
                    <li className="rounded-lg bg-academic-soft px-2.5 py-1 text-academic-accent tabular-nums">
                      Cəmi: {totalStep4Points} bal
                    </li>
                  </ul>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-academic-ink">
                    {effectiveTitle}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {rawBankQuestions.length > 0 && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowAddFromBankDialog(true)}
                        className="gap-1.5 rounded-xl border-academic-line"
                        title="Sual Bankından istənilən mövzu üzrə əlavə sual seç"
                      >
                        <Plus className="h-3.5 w-3.5 text-academic-accent" />
                        Bankdan sual əlavə et
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleAppendRecentQuestions}
                        className="gap-1.5 rounded-xl border-academic-line"
                        title="Sual bankına son yüklənən sualları bu imtahana əlavə et"
                      >
                        <Clock className="h-3.5 w-3.5 text-academic-accent" />
                        Son yüklənənləri əlavə et
                      </Button>
                    </>
                  )}
                  {totalStep4Points !== 100 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleNormalizeTo100}
                      className="rounded-xl border-academic-line"
                    >
                      100 bala böl
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => setShowPrint(true)}
                    className="gap-2 rounded-xl border-academic-line"
                  >
                    <Printer className="h-4 w-4" />
                    Çap Et / PDF
                  </Button>

                  {savedQuizId ? (
                    <Button
                      onClick={() => navigate(`/quiz/${savedQuizId}`)}
                      className="gap-2 rounded-xl bg-academic-accent text-white hover:bg-academic-accent-deep"
                    >
                      <Globe className="h-4 w-4" />
                      Onlayn Aç
                    </Button>
                  ) : (
                    <Button
                      onClick={handleSaveOnline}
                      disabled={isSaving || questions.length === 0}
                      className="gap-2 rounded-xl bg-academic-accent text-white hover:bg-academic-accent-deep"
                    >
                      {isSaving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Globe className="h-4 w-4" />
                      )}
                      Yadda Saxla (Onlayn)
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Specification Bar & Breakdown Table */}
            <AssessmentSpecificationCard
              questions={questions}
              title="İmtahan spesifikasiyası"
              subtitle="Sual sayı və bal bölgüsü redaktələrə uyğun canlı yenilənir"
            />

            {/* Questions Section Header + Teacher Mode Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <h3 className="font-display text-lg font-bold text-academic-ink tabular-nums">
                Suallar ({questions.length})
              </h3>
              <Button
                type="button"
                variant="outline"
                aria-pressed={showAnswers}
                onClick={() => setShowAnswers((prev) => !prev)}
                className="h-10 gap-2 rounded-xl border-academic-line bg-card px-4 text-sm font-semibold text-academic-ink hover:border-academic-accent"
              >
                {showAnswers ? (
                  <>
                    <EyeOff className="h-4 w-4 text-academic-accent" />
                    Cavabları gizlət
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4 text-academic-accent" />
                    Cavabları göstər
                  </>
                )}
              </Button>
            </div>

            {/* Academic Question Cards */}
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const diffLevel = normalizeDifficultyLevel(q.level ?? q.difficulty ?? q.bloomLevel);
                const matchingList = normalizeMatchingPairs(q.matching_pairs);
                const isOpenEnded = isOpenEndedQuestionType(q.question_type);
                const answerLines = q.answer_lines ?? getDefaultAnswerLines(q.question_type);
                const rubricItems = q.rubric ?? [];
                const sampleAnswerText = q.sample_answer || q.correct_answer || '';

                const handleAddRubricItem = () => {
                  const text = (rubricDrafts[idx] || '').trim();
                  if (!text) return;
                  setQuestions((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, rubric: [...(item.rubric ?? []), text] } : item
                    )
                  );
                  setRubricDrafts((prev) => ({ ...prev, [idx]: '' }));
                };

                const handleRemoveRubricItem = (rIdx: number) => {
                  setQuestions((prev) =>
                    prev.map((item, i) =>
                      i === idx
                        ? { ...item, rubric: (item.rubric ?? []).filter((_, ri) => ri !== rIdx) }
                        : item
                    )
                  );
                };

                return (
                  <article
                    key={idx}
                    className="academic-card p-4 sm:p-5 space-y-3"
                  >
                    {/* 3-Part Card Header: Index + Pills + Editable Weight/Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-academic-line/60">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-base font-extrabold text-academic-ink tabular-nums">
                          {idx + 1}.
                        </span>
                        {diffLevel && (
                          <span className="rounded-full bg-academic-soft px-2.5 py-0.5 text-xs font-semibold text-academic-accent">
                            {diffLevel} səviyyə
                          </span>
                        )}
                        <span className="rounded-full bg-academic-surface px-2.5 py-0.5 text-xs font-medium text-muted-foreground border border-academic-line/70">
                          {getQuestionTypeLabelAz(q.question_type)}
                        </span>
                        {q.topic && (
                          <Badge variant="outline" className="text-[11px] border-academic-line max-w-[200px] truncate">
                            {q.topic}
                          </Badge>
                        )}
                        {q.curriculum_standard && (
                          <Badge variant="outline" className="text-[10px] font-mono border-academic-line">
                            Std: {q.curriculum_standard}
                          </Badge>
                        )}
                        {q.subjectLabel && (
                          <Badge variant="outline" className="text-[11px] border-academic-line">
                            {q.subjectLabel}
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Input
                          type="number"
                          min={1}
                          max={100}
                          value={q.weight ?? 10}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                            setQuestions((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, weight: val } : item))
                            );
                          }}
                          className="h-7 w-14 text-xs text-center tabular-nums border-academic-line"
                          title="Sualın balı"
                          aria-label={`Sual ${idx + 1} balı`}
                        />
                        <span className="text-xs text-muted-foreground">bal</span>
                        {rawBankQuestions.length > 0 && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-academic-accent"
                            onClick={() => handleOpenSwapDialog(idx)}
                            title="X mövzu və ya uyğun sualla dəyişdir"
                            aria-label={`Sual ${idx + 1}-i bazadan dəyişdir`}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-academic-accent"
                          onClick={() => handleGenerateImageForQuestion(idx)}
                          disabled={generatingImgIdx === idx}
                          title="AI ilə sxem/şəkil yarat"
                          aria-label={`Sual ${idx + 1} üçün şəkil yarat`}
                        >
                          {generatingImgIdx === idx ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ImageIcon className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                          onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                          title="Sualı sil"
                          aria-label={`Sual ${idx + 1}-i sil`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Question Stem */}
                    <div className="text-[15px] leading-relaxed font-semibold text-foreground whitespace-pre-line [overflow-wrap:anywhere]">
                      <MathRenderer text={q.fill_blank_template || q.question_text} />
                    </div>

                    {q.question_image_url && (
                      <img
                        src={q.question_image_url}
                        alt={`Sual ${idx + 1}`}
                        className="mt-2 max-h-48 rounded-xl border border-academic-line object-contain"
                      />
                    )}

                    {/* Matching 2-column sub-grid */}
                    {matchingList.length > 0 && (
                      <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 rounded-xl border border-academic-line bg-academic-surface/60 p-3 text-sm">
                        <div className="space-y-1">
                          {matchingList.map((pair, pIdx) => (
                            <div key={`left-${pIdx}`} className="flex gap-2 tabular-nums">
                              <span className="font-semibold text-academic-ink">{pIdx + 1}.</span>
                              <MathRenderer text={pair.left} />
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1">
                          {matchingList.map((pair, pIdx) => (
                            <div key={`right-${pIdx}`} className="flex gap-2">
                              <span className="font-semibold text-muted-foreground">
                                {String.fromCharCode(97 + pIdx)})
                              </span>
                              <MathRenderer text={pair.right} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Multiple Choice / True-False Options */}
                    {!isOpenEnded && Array.isArray(q.options) && q.options.length > 0 && (
                      <div className="grid gap-1.5">
                        {q.options.map((opt, oIdx) => {
                          const isCorrect = showAnswers && opt === q.correct_answer;
                          const letter = OPTION_LETTERS[oIdx] ?? String(oIdx + 1);
                          return (
                            <div
                              key={oIdx}
                              className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                                isCorrect
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-200 dark:ring-emerald-800 text-emerald-900 dark:text-emerald-200 font-medium'
                                  : 'text-foreground/90 hover:bg-academic-surface/60'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span
                                  className={`font-semibold shrink-0 tabular-nums ${
                                    isCorrect
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-muted-foreground'
                                  }`}
                                >
                                  {letter})
                                </span>
                                <div className="min-w-0">
                                  <MathRenderer text={opt} />
                                </div>
                              </div>
                              {isCorrect && (
                                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Open-Ended Rubric ("Qiymətləndirmə meyarları"), Writing Lines & Sample Answer ("Nümunə cavab") */}
                    {(isOpenEnded || !Array.isArray(q.options) || q.options.length === 0) && (
                      <div className="space-y-2.5 text-sm">
                        {showAnswers && (
                          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-200 dark:ring-emerald-800 px-3 py-2.5 text-emerald-900 dark:text-emerald-200 space-y-2">
                            <p className="font-semibold text-xs uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                              Qiymətləndirmə meyarları
                            </p>
                            {rubricItems.length > 0 ? (
                              <ul className="list-disc space-y-1 pl-5 text-sm">
                                {rubricItems.map((criterion, rIdx) => (
                                  <li key={rIdx} className="group/item pr-1">
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="leading-snug">
                                        <MathRenderer text={criterion} />
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveRubricItem(rIdx)}
                                        className="text-emerald-700/60 hover:text-destructive text-xs px-1 shrink-0"
                                        title="Meyarı sil"
                                        aria-label="Meyarı sil"
                                      >
                                        ×
                                      </button>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-xs text-emerald-800/75 dark:text-emerald-300/75">
                                Hələ meyar əlavə edilməyib. Aşağıdan bal bölgüsü meyarı əlavə edə bilərsiniz.
                              </p>
                            )}
                            <div className="flex items-center gap-1.5 pt-1">
                              <Input
                                value={rubricDrafts[idx] ?? ''}
                                onChange={(e) =>
                                  setRubricDrafts((prev) => ({ ...prev, [idx]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddRubricItem();
                                  }
                                }}
                                placeholder="Meyar əlavə et (məs: Düstur düzgün yazılır: 4 bal)"
                                className="h-7 text-xs bg-white/80 dark:bg-background/60 border-emerald-200 dark:border-emerald-800"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={handleAddRubricItem}
                                className="h-7 px-2 text-xs border-emerald-300 dark:border-emerald-800 shrink-0"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>Cavab üçün {answerLines} sətir</span>
                          <label className="inline-flex items-center gap-1.5">
                            <span>Çap sətir sayı:</span>
                            <Input
                              type="number"
                              min={1}
                              max={12}
                              value={answerLines}
                              onChange={(e) => {
                                const val = Math.max(1, Math.min(12, Number(e.target.value) || 1));
                                setQuestions((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, answer_lines: val } : item
                                  )
                                );
                              }}
                              className="h-6 w-12 px-1 text-center text-xs tabular-nums border-academic-line"
                              aria-label={`Sual ${idx + 1} cavab sətir sayı`}
                            />
                          </label>
                        </div>

                        {showAnswers && sampleAnswerText && (
                          <div className="whitespace-pre-line rounded-lg border border-academic-line/70 bg-academic-surface px-3 py-2 text-sm text-foreground/85 leading-relaxed">
                            <span className="font-semibold text-academic-ink">Nümunə cavab: </span>
                            <MathRenderer text={sampleAnswerText} />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Collapsible Step-by-Step Solution / Explanation */}
                    {showAnswers && q.explanation && (
                      <details className="group rounded-lg border border-academic-line bg-academic-surface/60 px-3 py-2 text-sm">
                        <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-academic-ink select-none">
                          <span>Həll / İzah</span>
                          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="mt-2 pt-2 border-t border-academic-line/70 text-muted-foreground leading-relaxed">
                          <MathRenderer text={q.explanation} />
                        </div>
                      </details>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Bottom Compact Answer Key Section */}
            {questions.length > 0 && (
              <section className="academic-card p-5 space-y-4" aria-label="Cavab açarı">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-academic-accent" />
                    <h3 className="font-display text-base font-bold text-academic-ink">
                      Cavab açarı
                    </h3>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={showAnswers}
                    onClick={() => setShowAnswers((prev) => !prev)}
                    className="rounded-xl border-academic-line text-xs font-semibold"
                  >
                    {showAnswers ? 'Cavabları gizlət' : 'Cavabları göstər'}
                  </Button>
                </div>

                {showAnswers ? (
                  <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[15px] sm:grid-cols-3 lg:grid-cols-4 tabular-nums">
                    {questions.map((q, idx) => {
                      const isRubricOpen =
                        q.question_type === 'essay' || (q.rubric && q.rubric.length > 0);
                      let compactAns = q.correct_answer?.trim() || '—';
                      if (!isOpenEndedQuestionType(q.question_type) && Array.isArray(q.options) && q.options.length > 0) {
                        const matchIdx = q.options.indexOf(q.correct_answer);
                        if (matchIdx !== -1) {
                          compactAns = OPTION_LETTERS[matchIdx] ?? compactAns;
                        }
                      } else if (isRubricOpen && compactAns.length > 16) {
                        compactAns = '—';
                      } else if (compactAns.length > 24) {
                        compactAns = `${compactAns.slice(0, 22)}…`;
                      }
                      return (
                        <div
                          key={idx}
                          className="flex items-baseline gap-2 border-b border-academic-line/60 pb-1"
                          title={compactAns === '—' ? 'Meyar üzrə qiymətləndirilir' : undefined}
                        >
                          <span className="font-bold text-muted-foreground w-6 text-right shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="font-semibold text-academic-ink truncate">
                            {compactAns}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Cavab açarını görmək üçün &ldquo;Cavabları göstər&rdquo; düyməsini klikləyin.
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      <BankAddQuestionsDialog
        open={showAddFromBankDialog}
        onOpenChange={setShowAddFromBankDialog}
        bankQuestions={rawBankQuestions}
        usedBankIds={
          new Set(
            questions.map((q) => q.bank_question_id).filter((id): id is string => Boolean(id))
          )
        }
        onAddQuestions={(items) => {
          const added = items.map((q) => ({
            ...bankItemToPrintableQuestion(q, q.weight ?? 10),
            subjectLabel: q.subject ?? undefined,
          }));
          setQuestions((prev) => [...prev, ...added]);
          toast.success(`${added.length} sual imtahana əlavə edildi`);
        }}
      />

      <QuestionSwapDialog
        open={swapTargetIdx !== null}
        onOpenChange={(open) => {
          if (!open) setSwapTargetIdx(null);
        }}
        currentQuestion={swapTargetIdx !== null ? questions[swapTargetIdx] ?? null : null}
        questionIndex={swapTargetIdx}
        bankQuestions={rawBankQuestions}
        usedBankIds={
          new Set(
            questions.map((q) => q.bank_question_id).filter((id): id is string => Boolean(id))
          )
        }
        onSelectReplacement={handleApplySwapReplacement}
      />

      {showPrint && (
        <PrintableAssessmentView
          quizId={savedQuizId}
          title={effectiveTitle}
          assessmentType={assessmentType}
          grade={selectedGrades.length === 0 ? 'Qarışıq' : grade}
          subject={effectiveSubjectLabel}
          questions={questions}
          initialSchoolName={schoolName}
          initialTeacherName={teacherName}
          initialExamDate={examDate}
          initialVariant={includeVariantB ? 'B' : 'A'}
          onClose={() => setShowPrint(false)}
        />
      )}
    </div>
  );
}
