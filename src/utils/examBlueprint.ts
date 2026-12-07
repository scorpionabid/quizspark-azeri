import { QuestionBankItem } from '@/hooks/useQuestionBank';
import { PrintableQuestion } from '@/components/quiz/PrintableAssessmentView';
import {
  normalizeDifficultyLevel,
  isOpenEndedQuestionType,
  getDefaultAnswerLines,
} from '@/utils/assessmentSpec';

export interface TopicBlueprintSlot {
  topic: string;
  count: number;
  pointsPerQuestion: number;
  useBankWeight: boolean;
  difficultyFilter: 'balanced' | 'all' | 'I' | 'II' | 'III' | 'IV' | 'asan' | 'orta' | 'çətin';
  questionTypeFilter?: string;
  /** İstifadəçi mövzu daxilindən əllə konkret suallar seçibsə onların ID-ləri */
  selectedQuestionIds?: string[];
}

export interface BlueprintShortfall {
  topic: string;
  requested: number;
  found: number;
  missingCount: number;
  pointsPerQuestion: number;
  difficultyFilter: TopicBlueprintSlot['difficultyFilter'];
  questionTypeFilter?: string;
}

export interface BankTopicStats {
  topic: string;
  count: number;
  standards: string[];
  levelCounts: Record<'I' | 'II' | 'III' | 'IV', number>;
  avgWeight: number;
}

export function getBankItemTopic(item: Pick<QuestionBankItem, 'topic' | 'category'>): string {
  return (item.topic || item.category || 'Ümumi mövzu').trim();
}

export function getBankItemLevel(
  item: Pick<QuestionBankItem, 'difficulty_level' | 'difficulty' | 'bloom_level'>
): 'I' | 'II' | 'III' | 'IV' {
  return (
    normalizeDifficultyLevel(item.difficulty_level ?? item.difficulty ?? item.bloom_level) ?? 'II'
  );
}

export function summarizeBankByTopics(bankQuestions: QuestionBankItem[]): BankTopicStats[] {
  const map = new Map<
    string,
    {
      count: number;
      standards: Set<string>;
      levelCounts: Record<'I' | 'II' | 'III' | 'IV', number>;
      weightSum: number;
    }
  >();

  for (const q of bankQuestions) {
    const topic = getBankItemTopic(q);
    let entry = map.get(topic);
    if (!entry) {
      entry = {
        count: 0,
        standards: new Set<string>(),
        levelCounts: { I: 0, II: 0, III: 0, IV: 0 },
        weightSum: 0,
      };
      map.set(topic, entry);
    }
    entry.count += 1;
    if (q.curriculum_standard) entry.standards.add(q.curriculum_standard);
    const lvl = getBankItemLevel(q);
    entry.levelCounts[lvl] += 1;
    entry.weightSum += q.weight ?? 5;
  }

  return Array.from(map.entries())
    .map(([topic, entry]) => ({
      topic,
      count: entry.count,
      standards: Array.from(entry.standards).sort(),
      levelCounts: entry.levelCounts,
      avgWeight: entry.count > 0 ? Math.round((entry.weightSum / entry.count) * 10) / 10 : 5,
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic, 'az'));
}

function normalizeRubricArray(
  raw?: string[] | Record<string, unknown>[] | null
): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const items = raw
    .map((entry) => {
      if (typeof entry === 'string') return entry.trim();
      if (entry && typeof entry === 'object') {
        const crit = String((entry as { criterion?: unknown }).criterion ?? '').trim();
        const pts = (entry as { maxPoints?: unknown }).maxPoints;
        return crit ? (pts != null ? `${crit}: ${pts} bal` : crit) : '';
      }
      return '';
    })
    .filter(Boolean);
  return items.length > 0 ? items : null;
}

export function bankItemToPrintableQuestion(
  item: QuestionBankItem,
  overridePoints?: number | null
): PrintableQuestion {
  const isOpen = isOpenEndedQuestionType(item.question_type);
  const optionsArr = Array.isArray(item.options)
    ? item.options.map(String)
    : item.options && typeof item.options === 'object'
      ? Object.values(item.options).map(String)
      : null;

  return {
    id: item.id,
    bank_question_id: item.id,
    question_text: item.question_text,
    question_type: item.question_type,
    options: isOpen ? null : optionsArr,
    correct_answer: item.correct_answer,
    explanation: item.explanation ?? null,
    fill_blank_template: item.fill_blank_template ?? null,
    matching_pairs: item.matching_pairs ?? null,
    subjectLabel: item.subject ?? undefined,
    topic: getBankItemTopic(item),
    curriculum_standard: item.curriculum_standard ?? null,
    weight: overridePoints != null ? overridePoints : (item.weight ?? 5),
    difficulty: item.difficulty ?? null,
    level: item.difficulty_level ?? normalizeDifficultyLevel(item.difficulty ?? item.bloom_level),
    bloomLevel: item.bloom_level ?? null,
    rubric: normalizeRubricArray(item.essay_rubric),
    sample_answer: item.sample_answer ?? (isOpen ? item.correct_answer || null : null),
    answer_lines: item.answer_lines ?? (isOpen ? getDefaultAnswerLines(item.question_type) : null),
    question_image_url: item.question_image_url ?? null,
  };
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = Math.abs(seed) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function matchesDifficultyFilter(
  item: QuestionBankItem,
  filter: TopicBlueprintSlot['difficultyFilter']
): boolean {
  if (filter === 'all' || filter === 'balanced') return true;
  if (['I', 'II', 'III', 'IV'].includes(filter)) {
    return getBankItemLevel(item) === filter;
  }
  return (item.difficulty || '').toLowerCase() === filter.toLowerCase();
}

function pickBalancedQuestions(
  candidates: QuestionBankItem[],
  count: number,
  seed: number
): QuestionBankItem[] {
  const buckets: Record<'I' | 'II' | 'III' | 'IV', QuestionBankItem[]> = {
    I: [],
    II: [],
    III: [],
    IV: [],
  };

  for (const item of deterministicShuffle(candidates, seed)) {
    buckets[getBankItemLevel(item)].push(item);
  }

  // Target KSQ/BSQ proportions: I (20%), II (30%), III (30%), IV (20%)
  const order: Array<'I' | 'II' | 'III' | 'IV'> = ['II', 'III', 'I', 'IV', 'II', 'III', 'I', 'IV', 'II', 'III'];
  const picked: QuestionBankItem[] = [];
  let cursor = 0;

  while (picked.length < count) {
    let addedInRound = false;
    for (let tries = 0; tries < order.length && picked.length < count; tries++) {
      const lvl = order[(cursor + tries) % order.length];
      const nextItem = buckets[lvl].shift();
      if (nextItem) {
        picked.push(nextItem);
        cursor = (cursor + tries + 1) % order.length;
        addedInRound = true;
        break;
      }
    }
    if (!addedInRound) break;
  }

  // Order final selection gently from easiest (I) to hardest (IV)
  const rank: Record<'I' | 'II' | 'III' | 'IV', number> = { I: 1, II: 2, III: 3, IV: 4 };
  return picked.sort((a, b) => rank[getBankItemLevel(a)] - rank[getBankItemLevel(b)]);
}

/**
 * Verilmiş mövzu-bal-çətinlik blueprint matrisinə uyğun Sual Bankından
 * təkrarsız imtahan sualları yığır və çatışmayan slotları qaytarır.
 */
export function assembleExamFromBlueprint(
  bankQuestions: QuestionBankItem[],
  slots: TopicBlueprintSlot[],
  seed = Date.now()
): {
  questions: PrintableQuestion[];
  shortfalls: BlueprintShortfall[];
} {
  const usedIds = new Set<string>();
  const assembled: PrintableQuestion[] = [];
  const shortfalls: BlueprintShortfall[] = [];

  slots.forEach((slot, slotIdx) => {
    if (slot.count <= 0) return;

    // 1) Əgər müəllim bu mövzu içindən konkret suallar seçibsə, əvvəlcə onları götür
    const manualPicked: QuestionBankItem[] = [];
    if (slot.selectedQuestionIds && slot.selectedQuestionIds.length > 0) {
      const wanted = new Set(slot.selectedQuestionIds);
      for (const q of bankQuestions) {
        if (manualPicked.length >= slot.count) break;
        if (!usedIds.has(q.id) && wanted.has(q.id)) {
          manualPicked.push(q);
        }
      }
    }

    const manualIds = new Set(manualPicked.map((q) => q.id));
    const remainingNeeded = Math.max(0, slot.count - manualPicked.length);

    let autoPicked: QuestionBankItem[] = [];
    if (remainingNeeded > 0) {
      const candidates = bankQuestions.filter((q) => {
        if (usedIds.has(q.id) || manualIds.has(q.id)) return false;
        if (getBankItemTopic(q) !== slot.topic) return false;
        if (
          slot.questionTypeFilter &&
          slot.questionTypeFilter !== 'all' &&
          q.question_type !== slot.questionTypeFilter
        ) {
          return false;
        }
        return matchesDifficultyFilter(q, slot.difficultyFilter);
      });

      autoPicked =
        slot.difficultyFilter === 'balanced'
          ? pickBalancedQuestions(candidates, remainingNeeded, seed + slotIdx * 31)
          : deterministicShuffle(candidates, seed + slotIdx * 31).slice(0, remainingNeeded);
    }

    const chosen = [...manualPicked, ...autoPicked];

    for (const item of chosen) {
      usedIds.add(item.id);
      assembled.push(
        bankItemToPrintableQuestion(item, slot.useBankWeight ? null : slot.pointsPerQuestion)
      );
    }

    if (chosen.length < slot.count) {
      shortfalls.push({
        topic: slot.topic,
        requested: slot.count,
        found: chosen.length,
        missingCount: slot.count - chosen.length,
        pointsPerQuestion: slot.pointsPerQuestion,
        difficultyFilter: slot.difficultyFilter,
        questionTypeFilter: slot.questionTypeFilter,
      });
    }
  });

  return { questions: assembled, shortfalls };
}

export interface UploadBatchGroup {
  batchId: string;
  uploadedAt: string;
  dateTimeLabel: string;
  subjects: string[];
  grades: string[];
  questions: QuestionBankItem[];
}

/**
 * Sualları yüklənmə vaxtına (5 dəqiqəlik aralıqla eyni toplu yükləmə partiyasına)
 * görə qruplaşdırır və hər partiyanı tarix/saat başlığı ilə qaytarır.
 */
export function groupQuestionsByUploadBatch(
  questions: QuestionBankItem[],
  maxBatches: number = 15
): UploadBatchGroup[] {
  if (questions.length === 0) return [];

  const sorted = [...questions].sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return tb - ta;
  });

  const BATCH_GAP_MS = 5 * 60 * 1000;
  const rawGroups: QuestionBankItem[][] = [];
  let currentGroup: QuestionBankItem[] = [];
  let lastTime = 0;

  for (const q of sorted) {
    const t = q.created_at ? new Date(q.created_at).getTime() : 0;
    if (currentGroup.length === 0) {
      currentGroup.push(q);
      lastTime = t;
    } else if (lastTime - t <= BATCH_GAP_MS) {
      currentGroup.push(q);
      lastTime = t;
    } else {
      rawGroups.push(currentGroup);
      if (rawGroups.length >= maxBatches) {
        currentGroup = [];
        break;
      }
      currentGroup = [q];
      lastTime = t;
    }
  }
  if (currentGroup.length > 0 && rawGroups.length < maxBatches) {
    rawGroups.push(currentGroup);
  }

  return rawGroups.map((items, idx) => {
    const uploadedAt = items[0]?.created_at || new Date().toISOString();
    const d = new Date(uploadedAt);
    const dateTimeLabel = isNaN(d.getTime())
      ? uploadedAt
      : d.toLocaleString('az-AZ', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

    const subjects = Array.from(
      new Set(items.map((i) => i.subject).filter((s): s is string => Boolean(s)))
    );
    const grades = Array.from(
      new Set(items.map((i) => i.grade).filter((g): g is string => Boolean(g)))
    );

    return {
      batchId: `${uploadedAt}_${idx}`,
      uploadedAt,
      dateTimeLabel,
      subjects,
      grades,
      questions: items,
    };
  });
}

export type RecentWindow = 'all' | 'latest_batch' | '1h' | '24h' | '7d';

/**
 * Sual Bankı suallarını yüklənmə vaxtına (son import partiyası və ya vaxt aralığı) görə filtrləyir.
 */
export function filterQuestionsByRecentWindow(
  questions: QuestionBankItem[],
  window: RecentWindow
): QuestionBankItem[] {
  if (window === 'all' || questions.length === 0) return questions;

  if (window === 'latest_batch') {
    const timestamps = questions
      .map((q) => (q.created_at ? new Date(q.created_at).getTime() : 0))
      .filter((t) => t > 0);
    if (timestamps.length === 0) return questions;
    const newest = Math.max(...timestamps);
    const BATCH_WINDOW_MS = 5 * 60 * 1000; // 5 dəqiqə ərzində yüklənən son partiya
    return questions.filter((q) => {
      const t = q.created_at ? new Date(q.created_at).getTime() : 0;
      return newest - t <= BATCH_WINDOW_MS;
    });
  }

  const now = Date.now();
  const maxAgeMs =
    window === '1h'
      ? 60 * 60 * 1000
      : window === '24h'
        ? 24 * 60 * 60 * 1000
        : 7 * 24 * 60 * 60 * 1000;

  return questions.filter((q) => {
    const t = q.created_at ? new Date(q.created_at).getTime() : 0;
    return t > 0 && now - t <= maxAgeMs;
  });
}

export interface SwapCandidateOptions {
  /** Seçilmiş X mövzusu ('all' olduqda bütün mövzular) */
  topic?: string;
  /** Yalnız eyni tip suallar */
  sameTypeOnly?: boolean;
  /** Yalnız eyni çətinlik səviyyəsi */
  sameLevelOnly?: boolean;
  /** Axtarış mətni */
  search?: string;
}

export interface SwapCandidateResult {
  item: QuestionBankItem;
  score: number;
  reasons: string[];
}

/**
 * Verilmiş sual üçün Sual Bankından uyğun əvəzləyici namizədləri uyğunluq dərəcəsinə görə sıralayır.
 */
export function findSwapCandidates(
  bankQuestions: QuestionBankItem[],
  current: PrintableQuestion,
  usedBankIds: Set<string>,
  options: SwapCandidateOptions = {}
): SwapCandidateResult[] {
  const targetTopic = options.topic && options.topic !== 'all' ? options.topic : null;
  const currentLevel = current.level ?? null;
  const currentType = current.question_type ?? null;
  const searchLower = options.search?.trim().toLowerCase() ?? '';

  const results: SwapCandidateResult[] = [];

  for (const q of bankQuestions) {
    if (usedBankIds.has(q.id)) continue;

    const qTopic = getBankItemTopic(q);
    const qLevel = getBankItemLevel(q);
    const qType = q.question_type;

    if (targetTopic && qTopic !== targetTopic) continue;
    if (options.sameTypeOnly && currentType && qType !== currentType) continue;
    if (options.sameLevelOnly && currentLevel && qLevel !== currentLevel) continue;
    if (searchLower && !q.question_text.toLowerCase().includes(searchLower)) continue;

    let score = 0;
    const reasons: string[] = [];

    if (current.topic && qTopic === current.topic) {
      score += 4;
      reasons.push('Eyni mövzu');
    } else if (targetTopic && qTopic === targetTopic) {
      score += 3;
      reasons.push('Seçilmiş mövzu');
    }

    if (currentLevel && qLevel === currentLevel) {
      score += 3;
      reasons.push(`Səviyyə ${qLevel}`);
    }

    if (currentType && qType === currentType) {
      score += 2;
      reasons.push('Eyni tip');
    }

    if (current.subjectLabel && q.subject === current.subjectLabel) {
      score += 2;
    }

    results.push({ item: q, score, reasons });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ta = a.item.created_at ? new Date(a.item.created_at).getTime() : 0;
    const tb = b.item.created_at ? new Date(b.item.created_at).getTime() : 0;
    return tb - ta;
  });

  return results;
}

/**
 * Önizləmədəki sualı eyni mövzudan (və ya ümumi hovuzdan) istifadə edilməmiş
 * başqa bir Sual Bankı sualı ilə əvəz etmək üçün namizəd tapır.
 */
export function findSwapCandidate(
  bankQuestions: QuestionBankItem[],
  current: PrintableQuestion,
  usedBankIds: Set<string>,
  targetTopic?: string
): QuestionBankItem | null {
  const candidates = findSwapCandidates(bankQuestions, current, usedBankIds, {
    topic: targetTopic,
  });
  return candidates[0]?.item ?? null;
}

// ─── KSQ.az Style Row-by-Row Custom Plan ("Planı özüm düzəldim") ─────────────

export interface QuestionRowPlanItem {
  level: 'I' | 'II' | 'III' | 'IV';
  questionType: string;
  points: number;
}

export interface RowPlanShortfall {
  rowIndex: number;
  level: 'I' | 'II' | 'III' | 'IV';
  questionType: string;
  points: number;
}

/**
 * Standart KSQ/BSQ paylanmasına (I: 20%, II: 30%, III: 30%, IV: 20% = 100 bal)
 * uyğun sətir-sətir imtahan planı qurur.
 */
export function buildDefaultRowPlan(count: number): QuestionRowPlanItem[] {
  const safeCount = Math.max(1, Math.min(40, count));
  const c1 = Math.max(1, Math.round(safeCount * 0.2));
  const c2 = Math.max(1, Math.round(safeCount * 0.3));
  const c3 = Math.max(0, Math.round(safeCount * 0.3));
  const c4 = Math.max(0, safeCount - c1 - c2 - c3);

  const levels: Array<'I' | 'II' | 'III' | 'IV'> = [
    ...Array<'I'>(c1).fill('I'),
    ...Array<'II'>(c2).fill('II'),
    ...Array<'III'>(c3).fill('III'),
    ...Array<'IV'>(c4).fill('IV'),
  ].slice(0, safeCount);

  while (levels.length < safeCount) levels.push('II');

  // Target total 100 points distributed cleanly across rows
  const basePts = Math.floor(100 / safeCount);
  let rem = 100 - basePts * safeCount;

  return levels.map((lvl, idx) => {
    const extra = rem > 0 ? 1 : 0;
    if (rem > 0) rem--;
    const defaultType =
      lvl === 'IV' && idx === safeCount - 1 && safeCount >= 8 ? 'short_answer' : 'multiple_choice';
    return {
      level: lvl,
      questionType: defaultType,
      points: basePts + extra,
    };
  });
}

/**
 * Sətir-sətir ("Planı özüm düzəldim") planına əsasən seçilmiş mövzulardan
 * sual bankından sualları yığır; tapılmayan sətirləri `shortfalls` kimi qaytarır.
 */
export function assembleExamFromRowPlan(
  bankQuestions: QuestionBankItem[],
  selectedTopics: string[],
  rowPlan: QuestionRowPlanItem[],
  seed = Date.now()
): {
  questions: PrintableQuestion[];
  shortfalls: RowPlanShortfall[];
} {
  const topicSet = new Set(selectedTopics);
  const pool = deterministicShuffle(
    topicSet.size > 0
      ? bankQuestions.filter((q) => topicSet.has(getBankItemTopic(q)))
      : bankQuestions,
    seed
  );

  const usedIds = new Set<string>();
  const questions: PrintableQuestion[] = [];
  const shortfalls: RowPlanShortfall[] = [];

  rowPlan.forEach((row, idx) => {
    const matchExact = pool.find(
      (q) =>
        !usedIds.has(q.id) &&
        getBankItemLevel(q) === row.level &&
        (row.questionType === 'all' || q.question_type === row.questionType)
    );
    const matchType =
      matchExact ??
      pool.find(
        (q) =>
          !usedIds.has(q.id) &&
          (row.questionType === 'all' || q.question_type === row.questionType)
      );
    const matchAny = matchType ?? pool.find((q) => !usedIds.has(q.id));

    if (matchAny) {
      usedIds.add(matchAny.id);
      questions.push(bankItemToPrintableQuestion(matchAny, row.points));
    } else {
      shortfalls.push({
        rowIndex: idx,
        level: row.level,
        questionType: row.questionType,
        points: row.points,
      });
    }
  });

  return { questions, shortfalls };
}

export interface SinaqBankBucketInput {
  subject: string;
  questionCount: number;
  topicSlots: TopicBlueprintSlot[];
}

export interface SinaqBankShortfall extends BlueprintShortfall {
  subject: string;
}

/**
 * Çoxfənli Sınaq imtahanı üçün hər fənn üzrə Sual Bankından (seçilmiş mövzu slotları
 * və ya fənnin ümumi hovuzu əsasında) sualları ardıcıl yığır.
 */
export function assembleSinaqFromBank(
  bankQuestions: QuestionBankItem[],
  buckets: SinaqBankBucketInput[]
): { questions: PrintableQuestion[]; shortfalls: SinaqBankShortfall[] } {
  const assembled: PrintableQuestion[] = [];
  const shortfalls: SinaqBankShortfall[] = [];
  const usedIds = new Set<string>();

  for (const bucket of buckets) {
    const subjLower = bucket.subject.toLowerCase();
    const subjectPool = bankQuestions.filter(
      (q) =>
        q.subject === bucket.subject ||
        (!q.subject && q.category?.toLowerCase().includes(subjLower))
    );

    if (bucket.topicSlots.length > 0) {
      const { questions: subQuestions, shortfalls: subShortfalls } = assembleExamFromBlueprint(
        subjectPool.filter((q) => !usedIds.has(q.id)),
        bucket.topicSlots
      );
      for (const pq of subQuestions) {
        if (pq.bank_question_id) usedIds.add(pq.bank_question_id);
        assembled.push({ ...pq, subjectLabel: bucket.subject });
      }
      for (const sf of subShortfalls) {
        shortfalls.push({ ...sf, subject: bucket.subject });
      }
    } else {
      // Mövzu slotu seçilməyibsə, fənnin hovuzundan questionCount qədər götür
      const available = subjectPool.filter((q) => !usedIds.has(q.id));
      const chosen = available.slice(0, bucket.questionCount);
      for (const item of chosen) {
        usedIds.add(item.id);
        assembled.push({
          ...bankItemToPrintableQuestion(item, item.weight ?? 10),
          subjectLabel: bucket.subject,
        });
      }
      if (chosen.length < bucket.questionCount) {
        shortfalls.push({
          subject: bucket.subject,
          topic: `${bucket.subject} (Ümumi)`,
          requested: bucket.questionCount,
          found: chosen.length,
          missingCount: bucket.questionCount - chosen.length,
          pointsPerQuestion: 10,
          difficultyFilter: 'balanced',
          questionTypeFilter: 'all',
        });
      }
    }
  }

  return { questions: assembled, shortfalls };
}
