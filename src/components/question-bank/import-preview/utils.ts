import { PreviewQuestion, ParseWarning } from '@/utils/parsers/types';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  message: string;
}

/**
 * Sualın canlı strukturunu və parser xəbərdarlıqlarını yoxlayaraq
 * bütün xəta və xəbərdarlıq səbəblərini Azərbaycan dilində qaytarır.
 */
export function getQuestionValidationIssues(
  q: PreviewQuestion,
  warnings: ParseWarning[] = [],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const qt = q.question_type || 'multiple_choice';
  const textTrimmed = (q.question_text || '').trim();

  if (!textTrimmed) {
    issues.push({
      severity: 'error',
      message: 'Sual mətni boşdur (sualın mətnini daxil edin).',
    });
  }

  if (qt === 'multiple_choice' || qt === 'multiple_select' || qt === 'true_false') {
    const opts = Array.isArray(q.options) ? q.options : [];
    const nonEmptyOpts = opts.map((o) => String(o ?? '').trim()).filter(Boolean);

    if (nonEmptyOpts.length < 2) {
      issues.push({
        severity: 'error',
        message: `Ən azı 2 cavab variantı olmalıdır (hazırda ${nonEmptyOpts.length} variant var).`,
      });
    } else if (nonEmptyOpts.length < opts.length) {
      issues.push({
        severity: 'warning',
        message: 'Variantlar arasında boş sətir var.',
      });
    }

    // Check duplicate options
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const o of nonEmptyOpts) {
      const lower = o.toLowerCase();
      if (seen.has(lower) && !duplicates.includes(o)) {
        duplicates.push(o);
      }
      seen.add(lower);
    }
    if (duplicates.length > 0) {
      issues.push({
        severity: 'warning',
        message: `Təkrarlanan variant(lar): "${duplicates.join('", "')}"`,
      });
    }

    const ansTrimmed = (q.correct_answer || '').trim();
    if (!ansTrimmed) {
      issues.push({
        severity: 'error',
        message: 'Düzgün cavab göstərilməyib ("Cavab:" sahəsi boşdur).',
      });
    } else if (qt === 'multiple_choice' && nonEmptyOpts.length >= 2) {
      const exactMatch = nonEmptyOpts.some(
        (o) => o.toLowerCase() === ansTrimmed.toLowerCase(),
      );
      const isLetterRef = /^[A-Ha-h]$/.test(ansTrimmed);
      if (!exactMatch && !isLetterRef) {
        issues.push({
          severity: 'warning',
          message: `Düzgün cavab ("${ansTrimmed.slice(0, 30)}") variantların heç biri ilə tam uyğun gəlmir.`,
        });
      }
    }
  } else if (qt === 'matching') {
    const pairCount = q.matching_pairs ? Object.keys(q.matching_pairs).length : 0;
    if (pairCount < 2) {
      issues.push({
        severity: 'error',
        message: `Uyğunlaşdırma üçün ən azı 2 cütlük (→) olmalıdır (hazırda ${pairCount} cütlük var).`,
      });
    }
  } else if (qt === 'ordering') {
    const itemCount = Array.isArray(q.sequence_items) ? q.sequence_items.filter(Boolean).length : 0;
    if (itemCount < 2) {
      issues.push({
        severity: 'error',
        message: `Ardıcıllıq sualı üçün ən azı 2 element olmalıdır (hazırda ${itemCount} element var).`,
      });
    }
  } else if (qt === 'numerical') {
    const ansTrimmed = (q.correct_answer || '').trim();
    if (q.numerical_answer == null && !ansTrimmed) {
      issues.push({
        severity: 'error',
        message: 'Rəqəmsal cavab dəyəri daxil edilməyib ("Cavab:" sahəsi boşdur).',
      });
    } else if (q.numerical_answer == null && ansTrimmed) {
      const num = Number(ansTrimmed.replace(',', '.'));
      if (isNaN(num)) {
        issues.push({
          severity: 'error',
          message: `"${ansTrimmed}" düzgün ədəd formatında deyil.`,
        });
      }
    }
  } else if (qt === 'fill_blank') {
    const hasBlank =
      Boolean(q.fill_blank_template?.includes('___')) || Boolean(q.question_text?.includes('___'));
    const hasAns = Boolean(q.correct_answer?.trim());
    if (!hasBlank && !hasAns) {
      issues.push({
        severity: 'error',
        message: 'Boşluq işarəsi (___) və düzgün cavab daxil edilməyib.',
      });
    } else if (!hasAns) {
      issues.push({
        severity: 'warning',
        message: 'Boşluq üçün düzgün cavab ("Cavab:") qeyd olunmayıb.',
      });
    }
  } else if (qt === 'essay') {
    // Essay only requires question_text (already checked above)
  } else {
    if (!q.correct_answer?.trim()) {
      issues.push({
        severity: 'error',
        message: 'Düzgün cavab göstərilməyib ("Cavab:" sahəsi boşdur).',
      });
    }
  }

  // Merge non-redundant parser warnings (only match when question_text is non-empty)
  if (textTrimmed.length > 0 && warnings.length > 0) {
    const prefix = textTrimmed.slice(0, 35);
    const matched = warnings.filter((w) => w.message.includes(prefix));
    for (const w of matched) {
      // Skip stale parser errors if live structural check already handled or user fixed it
      if (
        w.type === 'missing_answer' ||
        w.type === 'missing_question_text' ||
        w.type === 'duplicate_option'
      ) {
        continue;
      }
      const alreadyExists = issues.some((i) => i.message === w.message);
      if (!alreadyExists) {
        issues.push({
          severity: w.severity === 'error' ? 'error' : 'warning',
          message: w.message,
        });
      }
    }
  }

  return issues;
}

export function isValidQuestion(q: PreviewQuestion, warnings: ParseWarning[] = []): boolean {
  return !getQuestionValidationIssues(q, warnings).some((i) => i.severity === 'error');
}

export interface PreviewStats {
  categoryMap: Record<string, number>;
  diffMap: Record<string, number>;
  typeMap: Record<string, number>;
  topCategories: Array<[string, number]>;
}

export function computeStats(questions: PreviewQuestion[]): PreviewStats {
  const categoryMap: Record<string, number> = {};
  const diffMap: Record<string, number> = {};
  const typeMap: Record<string, number> = {};

  for (const q of questions) {
    const cat = q.category || 'Digər';
    categoryMap[cat] = (categoryMap[cat] || 0) + 1;

    const diff = q.difficulty || 'orta';
    diffMap[diff] = (diffMap[diff] || 0) + 1;

    const type = q.question_type || 'multiple_choice';
    typeMap[type] = (typeMap[type] || 0) + 1;
  }

  const topCategories = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  return { categoryMap, diffMap, typeMap, topCategories };
}
