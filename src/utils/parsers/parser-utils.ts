import { ParsedQuestion } from './types';
import { MATCHING_ANSWER_RE } from './markdown-utils';
import { normalizeDifficultyLevel } from '@/utils/assessmentSpec';

/**
 * Faylı oxuyarkən BOM marker-ə görə encoding aşkar edir.
 */
export async function readFileWithEncoding(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // UTF-8 BOM: EF BB BF
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(buffer.slice(3));
  }
  // UTF-16 LE BOM: FF FE
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer.slice(2));
  }
  // UTF-16 BE BOM: FE FF
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buffer.slice(2));
  }

  // UTF-8 cəhdi
  const utf8Text = new TextDecoder('utf-8').decode(buffer);
  if (!utf8Text.includes('\uFFFD')) return utf8Text;

  // Legacy fallback: windows-1254 (Türk/Azərb. köhnə fayllar)
  try {
    return new TextDecoder('windows-1254').decode(buffer);
  } catch {
    return utf8Text;
  }
}

/**
 * Məzmuna görə formatı avtomatik aşkar edir.
 */
export function detectFormat(
  content: string,
): 'json' | 'csv' | 'aiken' | 'gift' | 'markdown' | 'moodle_xml' {
  const trimmed = content.trim();

  // Moodle XML
  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<quiz')) return 'moodle_xml';

  // JSON
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return 'json';

  // CSV
  const firstLine = trimmed.split('\n')[0].toLowerCase().replace(/"/g, '');
  if (
    (firstLine.includes('question_text') || firstLine.includes('question')) &&
    (firstLine.includes(',') || firstLine.includes(';'))
  )
    return 'csv';

  // GIFT
  if (/::.*?::/.test(trimmed) && /\{[^}]{1,500}\}/s.test(trimmed)) return 'gift';

  // Aiken
  if (/^ANSWER:\s+[A-Za-z\d]+$/m.test(content) && /^[A-Za-z\d][).]\s+/m.test(content))
    return 'aiken';

  return 'markdown';
}

/**
 * Sual mətnini oxunaqlı hala gətirir:
 *  - HTML teqləri sərhədində itən boşluqları bərpa edir ("verir.Sual" → "verir. Sual")
 *  - daxili "Sual 41." nömrələməsini silir (başlıqda artıq göstərilir)
 *  - artıq boşluqları/sətir keçidlərini yığır
 *  - uzun mətnlərdə kontekst ilə sualı iki abzasа ayırır
 */
export function normalizeQuestionText(raw?: string | null): string {
  if (!raw) return '';
  let t = String(raw).replace(/\r\n/g, '\n');

  // Teq sərhədində itən boşluq: "verir.Sual" → "verir. Sual"
  t = t.replace(/([.!?…])(?=[^\s\d])/g, '$1 ');
  // Vergül/nöqtəli vergüldən sonra boşluq (rəqəmlərə toxunmadan: 3,5)
  t = t.replace(/([,;:])(?=[^\s\d])/g, '$1 ');

  // Daxili nömrələmə yalnız mətnin ORTASINDADIRSA silinir ("verir. Sual 41. ...")
  t = t.replace(/\s+Sual\s*\d+\s*[.):]\s*/gi, ' ');

  // Əvvəldəki nömrələmə yalnız kifayət qədər mətn qalırsa silinir
  const lead = t.match(/^Sual\s*\d+\s*[.):]\s+/i);
  if (lead && t.length - lead[0].length > 20) {
    t = t.slice(lead[0].length).trim();
  }

  // Boşluqları yığ
  t = t.replace(/[ \t]+/g, ' ');
  t = t.replace(/ *\n */g, '\n');
  t = t.replace(/\n{3,}/g, '\n\n').trim();

  // Uzun mətn: kontekst abzası + sual abzası
  if (!t.includes('\n\n') && t.length > 120) {
    const qIdx = t.lastIndexOf('?');
    if (qIdx > 100) {
      let start = 0;
      for (let i = qIdx; i > 0; i--) {
        if (/[.!?]/.test(t[i - 1]) && t[i] === ' ') { start = i + 1; break; }
      }
      if (start > 40) {
        t = t.slice(0, start).trim() + '\n\n' + t.slice(start).trim();
      }
    }
  }

  return t.replace(/ {2,}/g, ' ').trim();
}

/**
 * Markdown mətni daxilindəki şəkilləri avtomatik tanıyıb ayırır.
 */
export function extractMedia(target: Partial<ParsedQuestion>) {
  if (!target.question_text) return;
  
  // Look for ![alt](url) or image URL in markdown
  const imgRegex = /!\[.*?\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/i;
  const match = target.question_text.match(imgRegex);
  
  if (match) {
    if (!target.question_image_url) {
      target.question_image_url = match[1];
    }
    // Remove the markdown image from the text to clean up
    target.question_text = target.question_text.replace(match[0], '').trim();
  }
}

/**
 * Metadata satırlarını oxuyur.
 */
export function extractMetadata(lines: string[], target: Partial<ParsedQuestion>) {
  for (const line of lines) {
    // Support optional bold markdown syntax like "**Sinif:** 6-cı sinif" or "**Sinif**: 6-cı sinif"
    const clean = line
      .trim()
      .replace(/^\*\*([^*]+?)\*\*\s*([-:])/, '$1$2')
      .replace(/^\*\*([^*]+?)\s*([-:])\*\*/, '$1$2');
    const metaMatch = clean.match(
      /^(İzahat(?:\s+\(?[A-Za-z\d]\)?|\([A-Za-z\d]\))|Izahat(?:\s+\(?[A-Za-z\d]\)?|\([A-Za-z\d]\))|İzah(?:\s+\(?[A-Za-z\d]\)?|\([A-Za-z\d]\))|Izah(?:\s+\(?[A-Za-z\d]\)?|\([A-Za-z\d]\))|Explanation(?:\s+\(?[A-Za-z\d]\)?|\([A-Za-z\d]\))|Açıqlama(?:\s+\(?[A-Za-z\d]\)?|\([A-Za-z\d]\))|Qiymətləndirmə meyarları|Nümunə cavab|Numune cavab|Sample answer|Alt-standart|Alt standart|Answer lines|İzahat|Izahat|İzah|Izah|Explanation|Açıqlama|İpucu|Ipucu|Hint|Keyfiyyət|Keyfiyyet|Quality|Reytinq|Rating|Kateqoriya|Category|Fənn|Fenn|Subject|Sinif|Grade|Mövzu|Movzu|Topic|Standart|Standard|Səviyyə|Seviyye|Level|Çətinlik|Cetinlik|Difficulty|Çəki|Ceki|Bal|Xal|Weight|Points|Bloom|Taqlar|Tags|Meyarlar|Rubrika|Rubric|Sətir|Setir|ANSWER|Düzgün cavab|Doğru cavab|Düzgün|Cavab|Doğru|Tolerans|Tolerance|Dil|Language|Şəkil|Sekil|Image|Photo|Video|Model|3D|3d_model|Audio|Media)\s*[-:]?\s*(.+)$/i,
    );
    if (!metaMatch) continue;
    const keyRaw = metaMatch[1];
    const key = keyRaw.replace(/[\u0130\u0131]/g, 'i').toLowerCase();
    const value = metaMatch[2].trim();

    // Check for per-option explanation: "İzah A", "İzahat A", "İzah (B)", etc.
    const perOptMatch = keyRaw.match(/^(?:İzahat|Izahat|İzah|Izah|Explanation|Açıqlama)(?:\s+\(?|\()([A-Za-z\d])\)?$/i);
    if (perOptMatch) {
      const optionRef = (perOptMatch[1] || '').toUpperCase();
      let indexKey = '';
      if (/^[A-Z]$/.test(optionRef)) {
        indexKey = (optionRef.charCodeAt(0) - 65).toString();
      } else if (/^\d+$/.test(optionRef)) {
        indexKey = (parseInt(optionRef, 10) - 1).toString();
      }

      if (indexKey) {
        if (!target.per_option_explanations) target.per_option_explanations = {};
        target.per_option_explanations[indexKey] = value;
        continue;
      }
    }

    if (['izah', 'izahat', 'açıqlama', 'explanation'].includes(key)) {
      target.explanation = value;
    } else if (['ipucu', 'hint'].includes(key)) {
      target.hint = value;
    } else if (['keyfiyyət', 'keyfiyyet', 'quality', 'reytinq', 'rating'].includes(key)) {
      const numMatch = value.match(/\d+(?:[.,]\d+)?/);
      if (numMatch) {
        let q = parseFloat(numMatch[0].replace(',', '.'));
        if (!isNaN(q)) {
          if (q > 1) q = q / 100;      // 85 → 0.85
          if (q >= 0 && q <= 1) target.quality_score = Math.round(q * 100) / 100;
        }
      }
    } else if (['kateqoriya', 'category'].includes(key)) {
      target.category = value;
    } else if (['fənn', 'fenn', 'subject'].includes(key)) {
      target.subject = value;
    } else if (['sinif', 'grade'].includes(key)) {
      target.grade = /^\d+$/.test(value) ? `${value}-ci sinif` : value;
    } else if (['mövzu', 'movzu', 'topic'].includes(key)) {
      target.topic = value;
      if (!target.category) target.category = value;
    } else if (['standart', 'alt-standart', 'alt standart', 'standard'].includes(key)) {
      target.curriculum_standard = value;
    } else if (['səviyyə', 'seviyye', 'level'].includes(key)) {
      const lvl = normalizeDifficultyLevel(value);
      target.difficulty_level = lvl ?? value;
      if (!target.difficulty && lvl) {
        target.difficulty = lvl === 'I' ? 'asan' : lvl === 'IV' ? 'çətin' : 'orta';
      }
    } else if (['çətinlik', 'cetinlik', 'difficulty'].includes(key)) {
      const lower = value.toLowerCase();
      const lvl = normalizeDifficultyLevel(value);
      if (['i', 'ii', 'iii', 'iv', '1', '2', '3', '4', 'i səviyyə', 'ii səviyyə', 'iii səviyyə', 'iv səviyyə'].includes(lower) && lvl) {
        target.difficulty_level = lvl;
        target.difficulty = lvl === 'I' ? 'asan' : lvl === 'IV' ? 'çətin' : 'orta';
      } else {
        target.difficulty = lower;
        if (!target.difficulty_level && lvl) {
          target.difficulty_level = lvl;
        }
      }
    } else if (['çəki', 'ceki', 'bal', 'xal', 'weight', 'points'].includes(key)) {
      const numMatch = value.match(/[\d]+(?:[.,]\d+)?/);
      if (numMatch) {
        const parsedWeight = parseFloat(numMatch[0].replace(',', '.'));
        if (!isNaN(parsedWeight) && parsedWeight > 0) {
          target.weight = parsedWeight;
        }
      }
    } else if (['meyarlar', 'qiymətləndirmə meyarları', 'rubrika', 'rubric'].includes(key)) {
      const items = value
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.length > 0) {
        const existing = Array.isArray(target.essay_rubric) ? (target.essay_rubric as string[]) : [];
        target.essay_rubric = [...existing, ...items];
      }
    } else if (['nümunə cavab', 'numune cavab', 'sample answer'].includes(key)) {
      target.sample_answer = value;
    } else if (['sətir', 'setir', 'answer lines'].includes(key)) {
      const num = parseInt(value, 10);
      if (!isNaN(num) && num > 0) {
        target.answer_lines = Math.min(12, num);
      }
    } else if (key === 'bloom') {
      target.bloom_level = value.toLowerCase();
    } else if (['taqlar', 'tags'].includes(key)) {
      target.tags = value
        .split(/[,;]/)
        .map(t => t.trim())
        .filter(Boolean);
    } else if (['tolerans', 'tolerance'].includes(key)) {
      const tol = parseFloat(value);
      if (!isNaN(tol)) target.numerical_tolerance = tol;
    } else if (['dil', 'language'].includes(key)) {
      target.hint = `lang:${value.toLowerCase()}`;
    } else if (['şəkil', 'sekil', 'image', 'photo'].includes(key)) {
      // Strip markdown image syntax if user wrote `Şəkil: ![alt](url)`
      const imgUrlMatch = value.match(/\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/i) || [null, value];
      target.question_image_url = (imgUrlMatch[1] || value).trim();
    } else if (['video'].includes(key)) {
      target.video_url = value;
      target.media_type = 'video';
    } else if (['model', '3d', '3d_model'].includes(key)) {
      target.model_3d_url = value;
    } else if (['audio', 'media'].includes(key)) {
      target.media_url = value;
      if (key === 'audio') target.media_type = 'audio';
    } else if (['answer', 'düzgün', 'cavab', 'doğru', 'doğru cavab', 'düzgün cavab'].includes(key)) {
      // Matching suallarında Cavab dəyərini `,` və ya `;` ilə kəsmirik
      if (target.question_type === 'matching' || MATCHING_ANSWER_RE.test(value)) {
        target.question_type = 'matching';
        target.correct_answer = value;
        continue;
      }

      const values = value.split(/[,;]/).map(v => v.trim()).filter(Boolean);
      const opts = target.options as string[] | null;
      
      if (values.length > 1 && target.question_type !== 'matching') {
        target.question_type = 'multiple_select';
      }

      const answers: string[] = [];

      for (const val of values) {
        if (Array.isArray(opts)) {
          if (opts.includes(val)) {
            answers.push(val);
          } else {
            let idx = -1;
            if (/^[A-Za-z]$/.test(val)) {
              idx = val.toUpperCase().charCodeAt(0) - 65;
            } else if (/^\d+$/.test(val)) {
              idx = parseInt(val, 10) - 1;
            }

            if (idx >= 0 && opts[idx]) {
              answers.push(opts[idx]);
            } else if (!target.correct_answer) {
              answers.push(val);
            }
          }
        } else {
          answers.push(val);
        }
      }

      if (answers.length > 0) {
        target.correct_answer = target.question_type === 'multiple_select' 
          ? answers.join(',') 
          : answers[0];
      }
    }
  }

  // Final step: attempt to extract media from question_text if not already set
  extractMedia(target);
}
