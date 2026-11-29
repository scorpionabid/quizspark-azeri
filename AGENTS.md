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

Kod: `src/utils/parsers/`, `src/hooks/useImportPreview.ts`,
`src/components/question-bank/import-export/utils.ts`.

1. **Format dəstəyi**
   - **Moodle XML** — bütün tiplər (multichoice, shortanswer, essay, matching, numerical, cloze) + şəkillər.
   - **Markdown** — bütün tiplər: çoxseçimli (`A) …` + `Cavab: C`), qısa cavab (variant yoxdur + `Cavab:`),
     esse (`Tip: essay|esse|yazılı`), `Tip: matching|ordering|fill_blank|numerical|code`.
   - JSON / CSV / GIFT / Aiken da dəstəklənir; metadata JSON-da ayrı sahələrlə verilir.
   - `Tip:` sətri `#` başlığından **əvvəl** gələ bilər — `hoistTipLines()` bunu düzəldir, ləğv etmə.

2. **Metadata açarları** (MD-də sətir, XML-də `<tag><text>açar: dəyər</text></tag>` və ya `<category>`):

   | Sahə | Açarlar | Kanonik dəyər |
   |---|---|---|
   | Fənn | `fənn`, `subject` | `Riyaziyyat` |
   | Sinif | `sinif`, `grade` | **`6-ci sinif`** (`6` yazılsa belə normallaşır) |
   | Mövzu | `mövzu`, `topic` | sərbəst mətn (`Faiz`, `Miqyas`, …) |
   | Standart | `standart`, `standard` | məs. `6-2.1.4` |
   | Səviyyə | `səviyyə`, `level`, `çətinlik` | **`I` / `II` / `III` / `IV`** |
   | Keyfiyyət | `keyfiyyət`, `quality` | **0–1** (`85` → `0.85`) |
   | Çəki | `çəki`, `bal`, `weight` | ədəd |
   | Digər | `izahat`, `ipucu`, `bloom`, `teqlər`, `rubrika`, `nümunə cavab`, `sətir`, `şəkil`, `video`, `audio`, `model` | — |

   Səviyyə mappinqi: `sadə/asan → I`, `orta → II`, `mürkəkkəb/yüksək → III`, `çətin → IV`.
   XML-də `<qtimetadata>` da oxunur.

3. **Yazılmayan sahələr**: `usage_count`, `feedback_enabled` — sistem sahələridir, importla dolmamalıdır.

4. **Şəkillər avtomatik yüklənir.** `data:image/...` (base64) şəkillər `hydrateEmbeddedImages()`
   ilə Supabase `question-images` bucket-inə yüklənir, dublikatlar bir dəfə gedir,
   bazaya isə yalnız **public URL** yazılır. Bazada base64 saxlamaq qadağandır.
   Yeni format əlavə edəndə bu funksiyanı çağırmağı unutma.

5. **Sual mətni həmişə `normalizeQuestionText()` ilə keçməlidir** (parser-utils):
   teq sərhədində itən boşluq (`verir.Sual` → `verir. Sual`), daxili `Sual 41.` nömrələməsinin silinməsi,
   artıq boşluqların yığılması və uzun mətndə kontekst ⏎⏎ sual abzas bölgüsü.
   Renderer (`QuizPlaying.tsx`) `whitespace-pre-line` işlədir, ona görə abzas görünür.

6. **Validasiya**: açıq tiplər (esse, qısa cavab) üçün **variant tələb olunmur** və
   `no_options` / `missing_answer` xəbərdarlıqları göstərilməməlidir. MD parserində hər şeyi
   `multiple_choice` saymaq — səhvdir, tip aşkarlamasını silmə.

7. **Export formatı = import formatı olmalıdır**: `Fənn:`/`Sinif:` başlığı, `Mövzu:`, `Çəki:`,
   `İzahat:`, `Şəkil:` sətirləri, `---` ayırıcısız bloklar, `#` başlığından dərhal sonra variantlar.
