# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
npm run dev          # Start dev server on port 8080
npm run build        # Production build
npm run lint         # ESLint check
npx tsc --noEmit    # Type check without emitting files

# Docker (preferred development environment)
docker-compose up -d           # Start dev container on localhost:3005
docker-compose down            # Stop container
docker-compose up -d --build   # Rebuild and start

# Run lint/typecheck inside Docker
docker exec quiz_app_container npm run lint
docker exec quiz_app_container npx tsc --noEmit
```

## Mandatory Quality Gates

After every code change, both of these must pass with zero errors before considering a task complete:

1. `npm run lint` — ESLint
2. `npx tsc --noEmit` — TypeScript type checking

If a change causes type errors or lint failures anywhere in the codebase (not just the files modified), fix them all before finishing.

## Architecture

**Stack**: React 18 + TypeScript + Vite + Supabase + Shadcn UI + TanStack React Query

**Backend**: Supabase handles auth, database (PostgreSQL), and serverless edge functions (Deno). The client is initialized in [src/integrations/supabase/client.ts](src/integrations/supabase/client.ts). Database types are auto-generated in [src/integrations/supabase/types.ts](src/integrations/supabase/types.ts).

**Auth & Roles**: [src/contexts/AuthContext.tsx](src/contexts/AuthContext.tsx) is the central auth state provider. It fetches the user's role from the `user_roles` table after login. Three roles exist: `admin`, `teacher`, `student` (defined in [src/types/auth.ts](src/types/auth.ts)). `ProtectedRoute` in [src/components/auth/](src/components/auth/) gates routes by role.

**Data Fetching Pattern**: All server state uses TanStack React Query via custom hooks in [src/hooks/](src/hooks/). Each domain has its own hook (e.g., `useQuizzes`, `useQuestions`, `useUsers`). Direct Supabase calls belong inside these hooks, not in components or pages.

**Routing**: Defined in [src/App.tsx](src/App.tsx). Public routes, role-specific protected routes (admin, teacher, student), and a catch-all 404.

**Edge Functions**: Located in [supabase/functions/](supabase/functions/). Key functions: `generate-quiz`, `ai-chat`, `process-document`, `enhance-question`, `ai-config`. Note: `verify_jwt = false` is set globally in `supabase/config.toml`.

**UI Components**: Shadcn UI primitives live in [src/components/ui/](src/components/ui/). Feature components are organized by domain under [src/components/](src/components/) (e.g., `quiz/`, `admin/`, `teacher/`). Pages are in [src/pages/](src/pages/).

**Styling**: Tailwind CSS with custom design tokens in [tailwind.config.ts](tailwind.config.ts). Use the `cn()` utility from [src/lib/utils.ts](src/lib/utils.ts) to merge class names.

## Database Migrations

Migration files go in [supabase/migrations/](supabase/migrations/) with the naming convention `YYYYMMDDHHMMSS_description.sql`.

## Key Conventions

- Path alias `@/` maps to `src/` (configured in [vite.config.ts](vite.config.ts) and [tsconfig.json](tsconfig.json))
- Before creating a new hook, component, or utility, search for existing implementations to avoid duplication
- Business logic belongs in hooks (`src/hooks/`), not in page components

## Question Import Rules (sual importu)

Detailed, mandatory agent rules live in [AGENTS.md](AGENTS.md). Summary:

**Modules** — `src/utils/parsers/`: `parser-utils.ts` (encoding, format detection, text
normalization, metadata), `markdown-parser.ts` (orchestrator + file frontmatter + `hoistTipLines`),
`markdown-format-parsers.ts` (Format 1 `# heading`, Format 2 numbered), `markdown-block-parser.ts`
(separated / one-line / single block), `markdown-type-parsers.ts` (matching, ordering, fill_blank,
numerical, code), `markdown-utils.ts` (shared regexes + warning factories),
`moodle-xml-parser.ts`. Barrel: `src/utils/import-parsers.ts`. UI/flow:
`src/hooks/useImportPreview.ts`, `src/components/question-bank/import-export/`,
`src/components/question-bank/import-preview/utils.ts` (`isValidQuestion`).

**Pipeline** — `readFileWithEncoding` → `detectFormat` → parser → `hydrateEmbeddedImages`
(both Moodle XML and Markdown) → preview → `isValidQuestion` (only questions without `error`) →
`formatQuestionsForImport` → Supabase. Files are always decoded with `readFileWithEncoding`
(UTF-8/UTF-16 BOM, `windows-1254` fallback) — never `file.text()` inside a parser.

**Supported formats** — `src/utils/parsers/`:
- **Moodle XML** — all types (multichoice, shortanswer, essay, matching, numerical, cloze) + embedded images.
- **Markdown** — all types: options (`A) …` + `Cavab: C`), short answer (no options + `Cavab:`),
  essay (`Tip: essay|esse|yazılı`), `Tip: matching|ordering|fill_blank|numerical|code`.
- JSON / CSV / GIFT / Aiken.

**Metadata keys** (Markdown line, or XML `<tag><text>key: value</text></tag>` / `<category>`):

| Field | Keys | Canonical value |
|---|---|---|
| subject | `fənn`, `subject` | `Riyaziyyat` |
| grade | `sinif`, `grade` | `6-ci sinif` (normalized from `6` too) |
| topic | `mövzu`, `topic` | free text |
| standard | `standart`, `standard` | e.g. `6-2.1.4` |
| level | `səviyyə`, `level`, `çətinlik` | `I` / `II` / `III` / `IV` |
| quality | `keyfiyyət`, `quality` | `0–1` (`85` → `0.85`) |
| weight | `çəki`, `bal`, `weight` | number |

Level mapping — two mechanisms, do not mix them: Markdown/metadata uses
`normalizeDifficultyLevel` (`I ← i|1|easy|asan|remembering`, `II ← ii|2|medium|orta|understanding|applying`,
`III ← iii|3|hard|çətin|analyzing`, `IV ← iv|4|very_hard|expert|evaluating|creating`), while Moodle XML uses
`LEVEL_ALIASES` (`sadə/asan/1 → I`, `orta/2 → II`, `mürəkkəb/yüksək/3 → III`, `çətin/4 → IV`).
XML `<qtimetadata>` is read as well. `usage_count` / `feedback_enabled` are system fields — never import them.

**Images** — base64 `data:image/...` is uploaded by `hydrateEmbeddedImages()`
(`src/hooks/useImportPreview.ts`) to the Supabase `question-images` bucket, deduplicated,
and only the **public URL** is stored. Never keep base64 in the database.

**Question text** — always pass through `normalizeQuestionText()` (`src/utils/parsers/parser-utils.ts`):
restores spaces lost at HTML tag boundaries (`verir.Sual` → `verir. Sual`), strips internal
`Sual 41.` numbering, collapses whitespace and splits long texts into context ⏎⏎ question.
`QuizPlaying.tsx` renders with `whitespace-pre-line`, so the paragraph break is visible.

**Validation** — open types (essay, short_answer) do not require options and must not produce
`no_options` / `missing_answer` warnings. Do not default every Markdown block to `multiple_choice`.

**Round-trip** — Markdown export must stay importable: optional `---`/`Fənn:`/`Sinif:`/`---`
frontmatter, `Tip:` line only for non-default types, options directly under the `#` heading,
blocks separated by `\n\n---\n\n`, metadata order `Cavab:`, `Mövzu:`, `Kateqoriya:`, `Standart:`,
`Səviyyə:`, `Çətinlik:`, `Çəki:`, `Bloom:`, `Taqlar:`, `Meyarlar:`, `Nümunə cavab:`, `Sətir:`,
`İpucu:`, `İzahat:`, `Şəkil:`.
