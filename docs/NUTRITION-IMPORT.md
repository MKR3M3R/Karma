# Importing meal plans and shopping lists

Karma can read a meal plan or a shopping list from a file or from pasted text, show what it
understood, let you correct it, and only then save it. Everything runs on the device. There is no
upload, no account and no paid service.

## Where it is

Nutrition, Plans tab:

- **Import a plan** reads a meal plan into a saved plan.
- **Import a list** reads a shopping list into a new list or into one you already have.
- **List from plans** makes a shopping list from one or more plans.

## Formats

| Format | How it is read |
|---|---|
| Text, `.txt`, `.md` | Line by line. Headings such as "Café da manhã 07:00" start a meal. |
| CSV | Quotes, BOM, CRLF; the delimiter (`,` `;` tab) is detected from the header. |
| Spreadsheet `.xlsx` | Read directly from the file (own zip and XML reader, no library). |
| Word `.docx` | Paragraphs and tables. Tables become extra meals when they hold meals. |
| PDF with text | Own minimal text extractor (Flate, ASCII85, ASCIIHex, ToUnicode maps, object streams). |
| JSON | Karma's own export (`karma_nutrition`, shopping export) is read back as it was saved. |
| Photos and scanned PDFs | Not readable offline. The app says so and points to the paste route (see Limits). |

Size caps (25 MB for a file, 2 MB for text) and a zip-bomb guard apply. A file that cannot be
opened produces a plain message, never a half-read result.

## What is extracted

Meals (slot and label), times (`HH:MM`), foods, quantities and units, and notes (lines starting
with "Obs", "Nota", "Note"). Alternatives ("ou"), ranges ("100 a 150 g") and lines without a
quantity are flagged as uncertain.

## Linking to the food catalogue

Each food name is matched against your own foods, then the built-in reference foods.
Only an exact or a likely match is preselected. Weaker matches are offered as suggestions in the
line editor and you can pick any food yourself. Nothing is linked on a guess.

## The unit rule

Mass (g, kg, oz, lb) and volume (ml, l) are converted inside their own kind only.
Counts ("2 ovos") and household measures ("4 colheres de sopa", "1 fatia") are kept as written.
Karma never turns grams into millilitres or a spoon into grams, because that needs data about
the specific food that the app does not have.

A plan line is **counted** in the plan totals only when the food is linked and the written unit
matches the food's base (g or ml) with an amount. Everything else is **kept as written**, with
the original text, and is shown as "not counted". Open the line and give a food and grams to
count it.

## Review before saving

The review sheet shows each plan, its meals (editable slot and time) and every line with a status:
Counted, Kept as written, or Check. You can rename the plan, edit a line (name, amount, unit,
food), leave a line out, or leave a whole meal out (a meal with no lines is dropped). Nothing is
saved until you press Save.

## Duplicates

A signature of the content is stored with the plan (`imported.sig`).

- Same content again: "Already saved: skipped", Save is disabled unless you choose "Save it
  again anyway".
- Same name, different content: saved as "Name (2)". The first plan is untouched.
- A shopping list imported twice into the same list is refused ("already in that list").

## Shopping lists

Data: `S.shoppingLists` and `S.shoppingItems`, both synced like the other maps (one stamped entry
per record, removal is an empty stamped entry; registered in `lib/sync-merge.js` and
`api/sync-stamps.js`). They are never exposed through API tokens.

- Items have a name, an amount and unit, an optional linked food, a note and a bought flag.
- Tick items as bought. The Plans tab shows "N of M bought".
- Add an item by typing "2 kg café"; edit or remove any item; remove all bought items.
- **Add up repeated items** merges the same name in the same unit family (g with kg, ml with l,
  counts with counts). Items in different families stay as separate lines.
- Import ticks (`[x]`), "Comprado/Bought" columns and sections are understood.
- Copy as text: `- [x] name: qty (note)`.

### List from plans

Pick plans, a number of days (1 to 31) and people (1 to 20). Quantities are multiplied by days
times people, repeated foods are added up within their unit family, and the result is saved as a
normal list. From then on it is independent of the plan: editing or deleting the plan does not
touch the list, and the list can be edited freely.

## Files

- Reading: `lib/import-source.js`, `lib/office-read.js`, `lib/pdf-text.js`, `lib/csv-rows.js`
- Understanding: `lib/food-lines.js`, `lib/food-match.js`
- Plans: `lib/nutrition-import.js`, `components/NutritionImport.jsx`
- Lists: `lib/shopping.js`, `lib/shopping-import.js`, `components/ShoppingLists.jsx`
- Screen: `views/Nutrition.jsx`
- Tests: `*.test.js` beside each module, `views/Nutrition.import.test.jsx`, fixtures in
  `lib/fixtures/nutrition-import/`

## Limits

- Photos and scanned PDFs need OCR, which is not available offline without a heavy dependency.
  Use the phone's text selection (Live Text on iPhone, Google Lens on Android), copy and paste the
  text into the import box.
- The PDF reader works on PDFs that carry real text. Unusual encodings may come out garbled; the
  review step exists for that.
- A plan is one person, one day. Weekly plans become several plans (up to 7).
- Loose lines (counts, household measures) are not in the calorie totals.
- Other languages show the new strings in English until translated (English and Portuguese are
  done).
- The live USDA and Open Food Facts search is separate and unchanged.
