# GPA Calculator

A static, bilingual (English / Arabic) GPA calculator built with React + Vite on the Personal Site Theme.

**Live site:** https://naseralmasoud.github.io/GPA-Calculator/

- Terms → courses → grade components, with term GPA, cumulative GPA and credits
- Each course gets its grade distribution from the **Syllabus / المنهج** editor (sections, parts, drop the worst, total check) or pasted text
- Ready-made courses: pick a course when adding it and its distribution is filled in
- Previous terms' cutoffs: enter this term's class average and use the cutoffs of the closest term
- Per-item scores, addable items (quizzes, class work), drop-lowest / best-N-of-M, averaging
- Formula-based adjustments (e.g. class work shifted toward a target from the class medians)
- Letter grade from your own cutoffs, or picked by hand
- "What do I need?" for a target in each course, and a graduation calculator for a target CGPA
- Light / dark theme, Arabic RTL, and data saved in the browser
- Optional accounts (Supabase): sync between phone and computer, ready-made courses per university, and an admin page

## Run

```bash
npm install
npm run dev       # local dev server
npm run build     # static site in dist/
npm test          # grade engine tests
```

`npm run build` produces **one self-contained file, `dist/index.html`** (scripts, styles and fonts inlined). Open it by double-clicking, or upload it to GitHub Pages, Netlify or any web host.

Note: the `index.html` in the project root is the Vite source entry. It only works through `npm run dev`; opening it directly shows a blank page.

## Project layout

```
src/
  lib/expr.js          safe formula evaluator (no eval)
  lib/distribution.js  reads and validates the pasted distribution text
  lib/grades.js        4.0 scale, course totals, adjustments, letters, GPA, calculators
  lib/storage.js       storage adapter (localStorage now; swap for a server later)
  store.js             app state, persistence, hash routing
  i18n.js              English and Arabic strings
  components/          Drawer, TermView, CourseView, modals
  theme/               theme.css + fonts (Personal Site Theme)
syllabi/               ready-to-paste distributions (MATH208-261.json)
tests/                 engine tests (node --test)
```

**Moving to a server later:** implement `load()` and `save(state)` against your API in `src/lib/storage.js` and export it as `storage`. Nothing else changes.

**Grade scale:** edit `SCALE` in `src/lib/grades.js` (currently A+ 4.00, A 3.75, B+ 3.50, B 3.00, C+ 2.50, C 2.00, D+ 1.50, D 1.00, F 0; DN counts as 0).

## Grade distribution format

Paste JSON like this into the Syllabus box:

```json
{
  "course": "MATH 208",
  "credits": 3,
  "total": 300,
  "components": [
    { "id": "exam1", "name": { "en": "Exam I", "ar": "الاختبار الأول" }, "max": 75 },
    { "id": "quizzes", "name": "Quizzes", "max": 15,
      "items": { "count": 5, "drop": 1, "combine": "points", "defaultMax": 10 } },
    { "id": "classwork", "name": { "en": "Class Work", "ar": "أعمال الفصل" }, "max": 45,
      "items": { "addable": true },
      "adjust": {
        "type": "shift",
        "inputs": { "m1": "Exam I median (%)", "m2": "Exam II median (%)", "avg": "Section average (/45)" },
        "target": "9/40 * (m1 + m2)",
        "range": 1.5,
        "of": "avg"
      } }
  ],
  "letter": { "mode": "curve" }
}
```

| Field | Meaning |
| --- | --- |
| `course`, `credits` | Optional. Fill the course name and credit hours when adding a course. |
| `total` | Course total. Defaults to the sum of the components' `max`. |
| `components[].max` | Points the component is worth (use percentages if the syllabus does, with `total: 100`). |
| `name` | A string, or `{ "en": ..., "ar": ... }`. |
| `items` | Makes the component a list of scores. `count`: fixed number of slots. `addable`: the student adds items with **+** (the default when there's no `count`). `combine`: `"points"` (sum of marks ÷ sum of max) or `"average"` (each item weighs the same). `drop`: drop the N lowest. `best`: keep the best N. `defaultMax`: max for new items. `maxes`: one max per part, e.g. `[10, 10, 20]` (sets the count). |
| `adjust` | Moves the component's score using values the student enters. `inputs`: the values to ask for. `target`: a formula over those inputs. `of`: which input is the class/section average. The average is brought into `[target − range, target + range]`; `"shift"` moves the student's score by the same amount, `"scale"` multiplies it by the same ratio. The result is capped to `0 … max`. |
| `pastTerms` | Optional. Earlier terms' cutoffs: `[{ "term": "251", "average": 71.4, "cutoffs": { "A+": 93, "A": 88, ... } }]`. `average` is that term's class average in %. The student enters this term's average, the closest term is highlighted, and they choose which term's cutoffs to use. |
| `letter` | `{ "mode": "curve" }` lets the student enter cutoffs or pick a letter. `{ "mode": "fixed", "cutoffs": { "A+": 95, "A": 90, ... } }` prefills the cutoffs (in %). |

Formulas support numbers, input names, `+ - * / ^`, parentheses and `min`, `max`, `clamp`, `abs`, `round`, `floor`, `ceil`, `sqrt`, `avg`.

## Fonts

Manrope and Source Serif 4 are under the SIL Open Font License. Thmanyah is free for personal and commercial use including web embedding, but its files must not be redistributed on their own or modified, so keep them as part of the site.

## Ready-made courses

Every file in `syllabi/` is bundled into the site and shows up in the **Add course** search. Name files `<COURSE>-<TERM>.json` (for example `MATH208-261.json`), and set `course` and `credits` in the file. Add `pastTerms` to a file to offer previous terms' cutoffs for that course; courses added earlier pick them up from the catalog automatically. Push to `main` and the site redeploys.

## Accounts and database (Supabase)

Without Supabase the site works on its own: data stays in the browser and ready-made courses come from `syllabi/`. To turn on accounts, sync, universities and the admin page:

1. Create a project at [supabase.com](https://supabase.com) (or reuse an existing one: every table is prefixed `gpa_`).
2. In **SQL Editor**, run [`supabase/schema.sql`](supabase/schema.sql), then [`supabase/seed.sql`](supabase/seed.sql) (adds KFUPM and the courses in `syllabi/`). Both are safe to re-run; regenerate the seed with `npm run seed`.
3. **Authentication → Sign In / Providers → Email**: turn off **Confirm email** so students can use the site right after signing up (or keep it on and they confirm by email first).
4. **Authentication → URL Configuration**: Site URL `https://naseralmasoud.github.io/GPA-Calculator/`, Redirect URLs `https://naseralmasoud.github.io/GPA-Calculator/**`.
5. **Project Settings → API**: copy **Project URL** and the **anon public key** into [`src/config.js`](src/config.js), then push to `main`.
6. Sign up on the site, then make yourself an admin in SQL Editor:
   ```sql
   update public.gpa_profiles set is_admin = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```

The anon key is safe to publish; Row Level Security in `schema.sql` lets students read and write only their own data, lets everyone read universities and courses, and lets only admins change them.

How sync works: each change is saved on the device and, a moment later, to the account. Opening the site (or coming back to the tab) loads newer data from the account. If a device already holds other data when you sign in, you choose which copy to keep.

To test accounts locally without Supabase: `npm run build:mock` builds `dist-mock/index.html` with an in-browser stand-in server (the first account created there is an admin).
