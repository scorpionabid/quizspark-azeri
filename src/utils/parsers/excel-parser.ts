import * as XLSX from 'xlsx';
import { PreviewQuestion } from './types';
import { normalizeQuestionText } from './parser-utils';
import { normalizeDifficultyLevel } from '@/utils/assessmentSpec';

function pickCell(row: Record<string, unknown>, keys: string[]): string {
  const entries = Object.entries(row);
  for (const key of keys) {
    const found = entries.find(([k]) => k.trim().toLowerCase() === key.toLowerCase());
    if (found && found[1] !== undefined && found[1] !== null) {
      const val = String(found[1]).trim();
      if (val) return val;
    }
  }
  return '';
}

function normalizeGradeValue(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{1,2})$/);
  if (m) {
    const n = Number(m[1]);
    const suffix =
      n === 6
        ? 'cı'
        : n === 3 || n === 4
          ? 'cü'
          : n === 9 || n === 10
            ? 'cu'
            : 'ci';
    return `${n}-${suffix} sinif`;
  }
  return trimmed;
}

/**
 * Excel (.xlsx / .xls) faylını oxuyub PreviewQuestion[] siyahısına çevirir.
 */
export function parseExcelImport(buffer: ArrayBuffer): {
  questions: PreviewQuestion[];
  invalidCount: number;
} {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { questions: [], invalidCount: 0 };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const questions: PreviewQuestion[] = [];
  let invalidCount = 0;

  for (const row of rows) {
    const rawText = pickCell(row, ['Sual', 'Sual mətni', 'question_text', 'question', 'text']);
    const questionText = normalizeQuestionText(rawText);
    if (!questionText) {
      invalidCount++;
      continue;
    }

    const optA = pickCell(row, ['A', 'Variant A', 'option_a']);
    const optB = pickCell(row, ['B', 'Variant B', 'option_b']);
    const optC = pickCell(row, ['C', 'Variant C', 'option_c']);
    const optD = pickCell(row, ['D', 'Variant D', 'option_d']);
    const optE = pickCell(row, ['E', 'Variant E', 'option_e']);
    const options = [optA, optB, optC, optD, optE].filter(Boolean);

    const rawType = pickCell(row, ['Tip', 'Sual tipi', 'question_type', 'type']).toLowerCase();
    const questionType =
      rawType === 'short_answer' || rawType === 'qısa cavab' || rawType === 'açıq'
        ? 'short_answer'
        : rawType === 'essay' || rawType === 'esse' || rawType === 'yazılı'
          ? 'essay'
          : rawType === 'true_false' || rawType === 'doğru/yanlış'
            ? 'true_false'
            : rawType === 'numerical' || rawType === 'rəqəmsal'
              ? 'numerical'
              : options.length > 0
                ? 'multiple_choice'
                : 'short_answer';

    let correctAnswer = pickCell(row, ['Cavab', 'Doğru cavab', 'correct_answer', 'answer']);
    if (options.length > 0 && /^[A-Ea-e]$/.test(correctAnswer)) {
      const idx = correctAnswer.toUpperCase().charCodeAt(0) - 65;
      if (options[idx]) {
        correctAnswer = options[idx];
      }
    }

    const subject = pickCell(row, ['Fənn', 'Fenn', 'subject']) || null;
    const grade = normalizeGradeValue(pickCell(row, ['Sinif', 'grade']));
    const topic = pickCell(row, ['Mövzu', 'Movzu', 'topic']) || null;
    const standard = pickCell(row, ['Standart', 'standard', 'curriculum_standard']) || null;
    const rawLevel = pickCell(row, ['Səviyyə', 'Seviyye', 'Çətinlik', 'level', 'difficulty_level', 'difficulty']);
    const difficultyLevel = normalizeDifficultyLevel(rawLevel) ?? null;
    const weightRaw = pickCell(row, ['Çəki', 'Bal', 'weight', 'points']);
    const weight = weightRaw ? Number(weightRaw) || null : null;
    const explanation = pickCell(row, ['İzahat', 'Izahat', 'explanation']) || undefined;
    const imageUrl = pickCell(row, ['Şəkil', 'Sekil', 'Şəkil URL', 'question_image_url', 'image']) || null;

    questions.push({
      question_text: questionText,
      question_type: questionType,
      options: options.length > 0 ? options : null,
      correct_answer: correctAnswer,
      subject,
      grade,
      topic,
      curriculum_standard: standard,
      difficulty_level: difficultyLevel,
      weight,
      explanation,
      question_image_url: imageUrl,
    });
  }

  return { questions, invalidCount };
}

/**
 * Yükləmə üçün hazır Excel (.xlsx) şablon faylı yaradır.
 */
export function buildExcelTemplateBlob(): Blob {
  const sampleRows = [
    {
      Fənn: 'Riyaziyyat',
      Sinif: '6-cı sinif',
      Mövzu: 'Adi kəsrlər',
      Standart: '6-1.2.1',
      Səviyyə: 'II',
      Tip: 'multiple_choice',
      Sual: '1/2 + 1/4 cəmini hesablayın.',
      A: '1/4',
      B: '2/6',
      C: '3/4',
      D: '1',
      E: '',
      Cavab: 'C',
      Bal: 10,
      İzahat: 'Ortaq məxrəc 4-dür: 2/4 + 1/4 = 3/4.',
      Şəkil: '',
    },
    {
      Fənn: 'Azərbaycan dili',
      Sinif: '6-cı sinif',
      Mövzu: 'İsim',
      Standart: '6-4.1.1',
      Səviyyə: 'I',
      Tip: 'short_answer',
      Sual: 'Əşyanın adını bildirən əsas nitq hissəsi hansıdır?',
      A: '',
      B: '',
      C: '',
      D: '',
      E: '',
      Cavab: 'İsim',
      Bal: 10,
      İzahat: 'Kim? nə? hara? suallarına cavab verir.',
      Şəkil: '',
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Suallar');
  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
