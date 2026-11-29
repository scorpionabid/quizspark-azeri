# AGENTS.md

Bu fayl `C:\Quiz` (supa.imtahan.store) layihəsində işləyən bütün AI agentləri üçün
məcburi qaydaları müəyyən edir. Ətraflı arxitektura üçün [CLAUDE.md](CLAUDE.md)-yə bax.

## Əsas əmrlər

```bash
npm run dev      # dev server (port 8080)
npm run build    # production build (dist/)
npm run lint     # ESLint
npx tsc -p tsconfig.app.json --noEmit   # tip yoxlaması
npx vitest run <fayl>                   # testlər
```

Diqqət: repoda **əvvəldən mövcud** tip xətaları var (`exam_category`, `xlsx` və s.).
Yeni dəyişiklik bu xətaların sayını artırmamalıdır; dəyişdiyin fayllarda 0 xəta olmalıdır.

## Sual importu — MƏCBURİ QAYDALAR

Bu bölmə sual importu / exportu ilə işləyən hər kəs (insan və ya agent) üçün bağlayıcıdır.
Aşağıdakı davranışlar **artıq kodda mövcuddur** — onları silmək və ya "sadələşdirmək" regressiya sayılır.

### 1. Modul xəritəsi (dəyişiklik edəndə düzgün fayla toxun)

| Fayl | Vəzifəsi |
|---|---|
| `src/utils/parsers/parser-utils.ts` | `readFileWithEncoding`, `detectFormat`, `normalizeQuestionText`, `extractMetadata`, `extractMedia` |
| `src/utils/parsers/markdown-parser.ts` | `parseMarkdownFull` orkestratoru: fayl frontmatter-ı, `hoistTipLines`, format seçimi, `normalizeResult`, `applyFileDefaults` |
| `src/utils/parsers/markdown-format-parsers.ts` | Format 1 (`# başlıq` + `A)`/`- [x]` + `Cavab:`), Format 2 (`1. sual` + `ANSWER:`) |
| `src/utils/parsers/markdown-block-parser.ts` | `parseSingleBlock`, `parseMarkdownSeparated`, `parseMarkdownOneLinePerQuestion` |
| `src/utils/parsers/markdown-type-parsers.ts` | `parseMatchingBlock`, `parseOrderingBlock`, `parseFillBlankBlock`, `parseNumericalBlock`, `parseCodeBlock` |
| `src/utils/parsers/markdown-utils.ts` | `BASE_META`, `buildMetaRE`, `ESSAY_TIP_RE`, `SHORT_TIP_RE`, `MATCHING_ANSWER_RE`, `isMatchingBlock`, `TRUE_FALSE_RE`, xəbərdarlıq fabrikləri |
| `src/utils/parsers/moodle-xml-parser.ts` | `parseMoodleXML` (+ `<category>`, `<tags>`, `<qtimetadata>`, `<file>` şəkilləri) |
| `src/utils/parsers/{json,csv,gift,aiken}-parser.ts` | sadə formatlar |
| `src/utils/parsers/types.ts` | `ParsedQuestion`, `PreviewQuestion`, `ParseWarning`, `ParseResult` |
| `src/utils/import-parsers.ts` | barrel — yeni parser exportu **mütləq** buradan keçməlidir |
| `src/hooks/useImportPreview.ts` | fayl → preview axını, `hydrateEmbeddedImages`, dublikat yoxlaması, AI təkmilləşdirmə, `handleImport` |
| `src/components/question-bank/import-export/utils.ts` | `formatQuestionsForImport`, `formatQuestionsToMarkdown`, `downloadFile`, CSV helperləri |
| `src/components/question-bank/import-export/constants.ts` | `TEMPLATES`, `FORMAT_INFO`, `ImportFormat` |
| `src/components/question-bank/import-preview/utils.ts` | `getQuestionValidationIssues`, `isValidQuestion` — importdan əvvəl son qapı |

### 2. İdxal axını (ardıcıllıq dəyişməməlidir)

`readFileWithEncoding` → `detectFormat` → uyğun parser → `hydrateEmbeddedImages`
(Moodle XML **və** Markdown üçün) → preview → `isValidQuestion` (yalnız `error` olmayanlar keçir)
→ `formatQuestionsForImport` → Supabase.

- Mətn fayldan **həmişə** `readFileWithEncoding()` ilə oxunur: UTF-8 BOM, UTF-16 LE/BE BOM və
  `windows-1254` fallback dəstəklənir. Parser daxilində `file.text()` ilə birbaşa oxumaq olmaz.
- `detectFormat` sırası: Moodle XML (`<?xml` / `<quiz`) → JSON (`[` / `{`) → CSV (başlıqda
  `question` + `,`/`;`) → GIFT (`::…::` + `{…}`) → Aiken (`ANSWER:` + variant) → default **markdown**.
- Markdown daxilində seçim sırası: fayl frontmatter-ı → `hoistTipLines` → `---` ayırıcı varsa
  `parseMarkdownSeparated` → `# ` başlıq varsa Format 1 → `\d+[.):] ` varsa Format 2 →
  sətirlərin >25%-də inline `Cavab:`/`ANSWER:` varsa one-line parser → tək blok.

### 3. Format dəstəyi

- **Moodle XML** — multichoice, truefalse, shortanswer, essay, matching, numerical, cloze + `<file>` şəkillər.
- **Markdown** — çoxseçimli (tək və çoxlu cavab), doğru/yanlış, qısa cavab, esse,
  `Tip: matching|ordering|fill_blank|numerical|code`.
- JSON / CSV / GIFT / Aiken da dəstəklənir.
- `Tip:` sətri `#` başlığından **əvvəl** gələ bilər — `hoistTipLines()` onu başlıqdan sonraya keçirir. Ləğv etmə.
- `Tip:` dəyərləri: `essay|esse|yazılı|açıq cavab`, `qısa cavab|short answer`,
  `matching|uyğunlaşdırma`, `ordering|ardıcıllıq|sıralama`, `fill_blank|boşluq`,
  `numerical|rəqəmsal`, `code|kod`.

### 4. Metadata açarları

MD-də sətir (`Açar: dəyər`, `Açar - dəyər`, həmçinin `**Açar:** dəyər`), XML-də
`<tag><text>açar: dəyər</text></tag>`, `<category>` və `<qtimetadata>`.

| Sahə | Açarlar | Kanonik dəyər / qeyd |
|---|---|---|
| Fənn | `fənn`, `fenn`, `subject` | `Riyaziyyat` |
| Sinif | `sinif`, `grade` | **`6-ci sinif`** (tək rəqəm `6` yazılsa belə normallaşır) |
| Mövzu | `mövzu`, `movzu`, `topic` | sərbəst mətn (`Faiz`, `Miqyas`, …); `category` boşdursa mövzu ilə doldurulur |
| Kateqoriya | `kateqoriya`, `category` | sərbəst mətn |
| Standart | `standart`, `alt-standart`, `alt standart`, `standard` | məs. `6-2.1.4` |
| Səviyyə | `səviyyə`, `seviyye`, `level` | **`I` / `II` / `III` / `IV`** (`difficulty_level`) |
| Çətinlik | `çətinlik`, `cetinlik`, `difficulty` | `asan` / `orta` / `çətin` (rəqəm/rum yazılsa, səviyyəyə də çevrilir) |
| Keyfiyyət | `keyfiyyət`, `keyfiyyet`, `quality`, `reytinq`, `rating` | **0–1** (`85` → `0.85`) |
| Çəki | `çəki`, `ceki`, `bal`, `xal`, `weight`, `points` | 0-dan böyük ədəd |
| İzahat | `izahat`, `izah`, `açıqlama`, `explanation` | sərbəst mətn |
| İzah (variant üzrə) | `İzah A`, `İzahat (B)`, `Explanation C` | `per_option_explanations` |
| İpucu | `ipucu`, `hint` | sərbəst mətn |
| Bloom | `bloom` | kiçik hərflə saxlanır |
| Teqlər | `taqlar`, `tags` | `,`/`;` ilə ayrılmış siyahı |
| Rubrika | `meyarlar`, `qiymətləndirmə meyarları`, `rubrika`, `rubric` | `;`/`|` ilə ayrılır, `essay_rubric`-ə **əlavə** olunur |
| Nümunə cavab | `nümunə cavab`, `numune cavab`, `sample answer` | sərbəst mətn |
| Sətir | `sətir`, `setir`, `answer lines` | 1–12 (yuxarı hədd `Math.min(12, …)`) |
| Tolerans | `tolerans`, `tolerance` | rəqəmsal tolerans |
| Dil | `dil`, `language` | `hint`-ə `lang:<dəyər>` kimi yazılır |
| Şəkil | `şəkil`, `sekil`, `image`, `photo` | URL və ya `![alt](url)` |
| Video / Audio / Model | `video`, `audio`, `media`, `model`, `3d`, `3d_model` | media sahələri |

- **Səviyyə mappinqi** — iki ayrı mexanizm var, qarışdırma:
  - **Markdown / metadata** (`normalizeDifficultyLevel`, `src/utils/assessmentSpec.ts`):
    `I` ← `i|1|easy|asan|remembering`; `II` ← `ii|2|medium|orta|understanding|applying`;
    `III` ← `iii|3|hard|çətin|analyzing`; `IV` ← `iv|4|very_hard|expert|evaluating|creating`.
    (Yəni MD-də `çətin` = **III**, IV yalnız ekspert/qiymətləndirmə səviyyəsidir.)
  - **Moodle XML** (`LEVEL_ALIASES`, `moodle-xml-parser.ts`): `sadə/asan/1 → I`; `orta/2 → II`;
    `mürəkkəb/yüksək/3 → III`; `çətin/4 → IV`. `LEVEL_TO_DIFFICULTY`: `I→asan, II→orta,
    III→orta, IV→çətin`.
- **Yeni açar əlavə edəndə** onu həm `extractMetadata`-də, həm də `markdown-utils.ts`-dəki
  `BASE_META`-da qeyd et. `BASE_META`-ya düşməyən metadata sətri sual mətninə və ya sonuncu
  variantın davamına çevrilir.

### 5. Yazılmayan sahələr

`usage_count`, `feedback_enabled` — sistem sahələridir, importla **heç vaxt** dolmamalıdır
(`formatQuestionsForImport`-da `null` qalır). Import həmçinin `user_id` və `time_limit`-i təyin etmir.

### 6. Şəkillər avtomatik yüklənir

- `data:image/...` (base64) şəkillər `hydrateEmbeddedImages()` (`src/hooks/useImportPreview.ts`) ilə
  Supabase `question-images` bucket-inə yüklənir; sinkron, sıra ilə, dedup keşi ilə (eyni base64 bir dəfə).
  `question_image_url` və `option_images` hər ikisi əhatə olunur.
- Bazaya yalnız **public URL** yazılır. Bazada / preview-da base64 saxlamaq qadağandır.
- Moodle XML-də `@@PLUGINFILE@@` + `<file encoding="base64">` → data-URI-yə çevrilir, sonra eyni funksiya.
- **Yeni format əlavə edəndə `hydrateEmbeddedImages()` çağırışını unutma** — indi həm XML, həm MD qolunda var.

### 7. Sual mətni həmişə `normalizeQuestionText()` ilə keçməlidir

`src/utils/parsers/parser-utils.ts`: teq sərhədində itən boşluq (`verir.Sual` → `verir. Sual`),
vergüldən sonra boşluq (rəqəmlərə toxunmadan `3,5`), daxili `Sual 41.` nömrələməsinin silinməsi,
artıq boşluqların yığılması və uzun mətndə kontekst ⏎⏎ sual abzas bölgüsü.

- Markdown parseri bütün qolları `normalizeResult()` ilə normallaşdırır, Moodle parseri sual mətnini
  birbaşa `normalizeQuestionText()`-dən keçirir, `formatQuestionsForImport` isə son qapıdır.
- Renderer (`QuizPlaying.tsx`) `whitespace-pre-line` işlədir, ona görə abzas görünür.
- `extractMedia()` markdown şəklini mətnin içindən çıxarıb `question_image_url`-ə köçürür.

### 8. Fayl səviyyəsində frontmatter

`---` … `---` blokundakı sətirlər **hamısı** metadata açarıdırsa, fayl üzrə default sayılır və
`applyFileDefaults()` ilə hər suala tətbiq olunur (sualın öz dəyəri üstün gəlir). Blokda tanınmayan
sətir varsa frontmatter sayılmır və mətn olduğu kimi parse edilir.

### 9. Validasiya — açıq tiplər variant tələb etmir

- `essay` və `short_answer` üçün **variant tələb olunmur**; `no_options` xəbərdarlığı verilməməlidir.
  `essay` üçün `missing_answer` da verilmir (rubrika / nümunə cavab kifayətdir).
- Markdown blokunda variant yoxdursa: `Tip: essay` → `essay`; `Tip: qısa cavab` və ya `Cavab:` →
  `short_answer`. Hər şeyi `multiple_choice` saymaq — səhvdir, tip aşkarlamasını silmə.
- `Cavab: A, C` (vergüllə çoxlu dəyər) → `multiple_select`; `correct_answer` vergüllə birləşdirilir,
  `formatQuestionsForImport` ondan `correct_option_indices` hesablayır.
- İki variant `Doğru`/`Yanlış` (və ya `True`/`False`, `Bəli`/`Xeyr`) → `true_false`.
- Matching: `→`/`->` cütü (≥2 sətir), `Tip: matching` və ya `Cavab: 1-a; 2-b` formatı → `matching`;
  matching cavabı vergüllə **kəsilmir** (`MATCHING_ANSWER_RE`).
- Xəbərdarlıq tipləri: `missing_answer`, `no_options`, `empty_question`, `duplicate_option`,
  `invalid_format`, `invalid_correct_answer`, `missing_question_text`. `severity: 'error'` olan sual
  importa düşmür (`isValidQuestion`).

### 10. Export formatı = import formatı (round-trip)

`formatQuestionsToMarkdown()` çıxışı **yenidən import edilə bilən** olmalıdır:

- Ortaq dəyər varsa `---` / `Fənn:` / `Sinif:` / `---` frontmatter-ı yazılır.
- `Tip:` sətri **yalnız** qeyri-default tiplər üçün (`matching`, `ordering`, `fill_blank`,
  `numerical`, `code`, `essay`) və `#` başlığından əvvəl yazılır (`hoistTipLines` bunu da qəbul edir).
- Başlıq: `# <sual mətni>` (fill_blank üçün `fill_blank_template`).
- Variantlar `# ` başlığından dərhal sonra `A) …` formatında; matching `sol → sağ`, ordering `- element`.
- Bloklar `\n\n---\n\n` ilə ayrılır (frontmatter ilə qarışmasın deyə `---` yalnız ayırıcı kimi işlənir).
- Metadata sırası: `Cavab:`, `Fənn:`, `Sinif:`, `Mövzu:`, `Kateqoriya:`, `Standart:`, `Səviyyə:`,
  `Çətinlik:`, `Çəki:`, `Bloom:`, `Taqlar:`, `Meyarlar:`, `Nümunə cavab:`, `Sətir:`, `İpucu:`,
  `İzahat:`, `Şəkil:`.
- `multiple_choice`-də cavab hərflə (`Cavab: B`), matching-də `1-a; 2-b` formatında yazılır.

### 11. Dəyişiklikdən sonra yoxlama

```bash
npx eslint src/utils/parsers src/hooks/useImportPreview.ts \
  src/components/question-bank/import-export/utils.ts
npx tsc -p tsconfig.app.json --noEmit   # toxunduğun fayllarda 0 xəta
npx vitest run src/utils/parsers        # parser testləri (əgər varsa)
```

Parser davranışını dəyişəndə həm **import**, həm də **export** yolunu birlikdə yoxla —
round-trip pozulması ən çox rast gəlinən regressiyadır.
