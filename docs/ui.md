# Steakout UI conventions

Direction: an instant-replay booth. Quiet graphite chrome. Color belongs to the field map, the alliance colors, trust dots and the amber timecode chips. Light theme only. Character: fast, exact, a little cheeky.

## Pages

- Every signed-in page lives in `src/app/(app)/<route>/page.tsx` and renders `<Screen title=… actions=… back=… wide>` from `@/components/shell/AppShell`. The shell handles the nav, the sync dot and the "stats N min ago" event line.
- **No dynamic route segments.** Use query params instead (`/team?n=254`, `/compare?t=254,1678`), so one cached page works offline for every team. A page that reads `useSearchParams` puts the client part in `XClient.tsx` and wraps it in `<Suspense>` in `page.tsx` (see `scout/`).
- Full-screen modes, like live scouting, render a `fixed inset-0 z-50` layer over the nav.

## Data

- Hooks: `useMember()` → `{ member, isLead }`; `useCurrentEvent()` → `{ eventKey, bundle }` (TBA data on the device); `useLiveQuery` from dexie-react-hooks over `db` (`@/lib/db`).
- Write with `save(table, record)` from `@/lib/sync`. It stamps `updatedAt`, marks the record dirty and syncs. Never write to Supabase directly from pages.
- Soft delete: `save(table, { ...row, deletedAt: Date.now() })`. Filter out `deletedAt` rows when reading.
- Make ids with `newId()`, `pickId()` or `checkinId()` from `@/lib/model`.
- Stats: `eventStats({ game, reports, corrections, pit, bundle })` from `@/lib/stats`. Every number carries `evidence: TapRef[]`.
- Format: `matchLabel`, `clock`, `timecode`, `pct`, `relTime` from `@/lib/format`.
- Schedule helpers: `@/lib/schedule`. Videos: `@/lib/video`.

## Components

- shadcn/ui in `@/components/ui/*`. Button sizes: `sm` 36, default 44, `lg` 48, `xl` 56. On phones, use `lg` or `xl` for primary actions.
- `Timecode` and `TrustDot` in `@/components/receipts/Timecode`. A Timecode chip (`Q14 · 1:52`) is the app's signature. Use it wherever a number has proof behind it, and nowhere else.
- `FieldMap` in `@/components/field/FieldMap`. `FormFieldInput` in `@/components/forms/FormFieldInput` renders any `FormField` from the game config.
- Icons: lucide-react, `className="size-[18px]"` with `strokeWidth={1.5}`, colored `text-ink-3` or `text-ink-2`. No emoji, ever.

## Tokens (Tailwind classes)

- Surfaces: `bg-page`, `bg-card`, `bg-raised`, `bg-sunken`.
- Text: `text-ink` (primary), `text-ink-2` (secondary), `text-ink-3` (muted, meta only).
- Hairlines: `border-line`, `border-line-strong`.
- Tally amber: `bg-tally` (with ink text), `bg-tally-soft`, `text-tally-ink`. Use it rarely: the current selection, live state, timecode play marks.
- Alliances: `red`, `red-soft`, `red-ink`, `blue`, `blue-soft`, `blue-ink`.
- Trust and status: `good`, `warn`, `bad`, each with `-soft` and `-ink`.
- Radius: controls `rounded-[10px]`, cards `rounded-[var(--radius-card)]` (14), panels 18. Nested radius = outer minus padding.
- Shadows: `shadow-[var(--shadow-soft)]` only. No glows, no gradients, no colored shadows.

## Type

- Geist for everything, Geist Mono (`font-mono`) for match labels, timecodes, team numbers in big displays, and codes. Add `tabular` to any number.
- Sizes: 12/13 meta, 14–15 body, 17 section titles, 22 page title, 28 key figures. Weights 400 and 500, with 600 only for the wordmark.
- Sentence case everywhere. No uppercase tracked labels, no italics.

## Spacing and touch

- 4px grid. Page padding 16 on phones and 24–32 on desktop. Cards pad 20. Stacks of cards use `space-y-4`.
- Touch targets are at least 44px tall. Scouting buttons are 64.

## Copy

- Plain and short. No exclamation marks, no emoji, no hype, no greetings. Labels and buttons have no trailing period. Error messages say what to do next.
- Say what a number compares to: "Matches TBA 5 of 6", "3 of 9 matches".
- Claims vs reality reads: "They said 3-fuel auto. We saw it work 2 of 7 times".

## Motion

- `transition-colors` or `transition-[transform,opacity]` with `duration-150 ease-[var(--ease-out)]`. A press is `active:scale-[0.97]`. No looping animation, no bounce, no `transition-all`.
