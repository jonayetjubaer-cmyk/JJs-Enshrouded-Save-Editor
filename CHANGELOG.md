# JJ edition changelog

## 0.2.5 — 16 December 2026

- Update 127 stack limits to match game build 27410447. Twelve throwables and 88 consumables now stack to 100, and 25 materials stack to 1,000. Spawner and Sparkworks Trigger Zone now stack to one.
- Preserve existing oversized stacks when editing other fields. Duplicate respects the new limit. Stackable throwables no longer offer Add gem socket.
- Add 33 catalog entries including the missing fishing gear, Dimweald variants, pillows, curtains and Sound Player. Search for “bombs” to find powder balls, the Incendiary Ball and the Explosive Crawler.
- Refresh item names and stats, including the Ashwind Strider and Sky Specter sets, leech values and Renewal upgrades.
- Recognize another 94 items in existing saves without allowing edits or additions. Keep older IDs readable and exclude retired items from the catalog.

## 0.2.4 — 15 December 2026

- Fix an inventory that could appear empty or open read-only when a December character save contained an unfamiliar item. Keep those items locked and preserve their data when saving other changes.
- Add the Ambergris Bow with its icon, five upgrades and official names in all five languages. Searching for “Grey Amber Bow” or “Gray Amber Bow” also finds it.

## 0.2.3 — 5 December 2026

- Add a gem socket to an existing weapon that has none, then use the gem and gem-level controls. Socket insertion supports Undo.
- Include all 73 bundled dye palettes in the item catalog, with translated dye-category labels, icons, individual quantities and bulk addition.

## 0.2.2 — 7 November 2026

- Check multiple catalog items, set quantities individually, and add them together as one undoable change. Selection survives searches and pages, and the catalog stays open after adding.
- Browse the item catalog without opening a save. Hover over item icons for an enlarged preview or select a row for details.
- Switch between the skills list and a pan-and-zoom skill tree. Both views share rank edits, Undo and save validation.
- Added the Jonaex LTD Discord invitation to the project description and release instructions.

## 0.2.1 — 4 November 2026

- Fix the read-only character reported in issue #4: an inventory entry missing from the item catalogue no longer blocks the whole character. Strictly validated inventories can preserve unrecognised entries unchanged while supported fields remain editable.
- Keep unrecognised inventory items locked, with an explanation in English, Italian, French and German. Saving refuses changes, removal, movement or duplication of these entries; unknown flags and ambiguous layouts remain unsupported.

- Open compact character saves with zero to three equipped pieces, using extra mask/header checks and rejecting ambiguous layouts. This fixes the newly created character supplied in issue #2.
- Preserve the compact inventory header when removing the last equipped piece.
- Label the skill-point total as a validation-only budget and explain that it does not grant points in the game. Reject invalid stored budgets.
- Add short/empty equipment layout and skill-budget regression tests. The reported in-game skill reset remains under investigation; this release does not claim to fix the game rejecting skill allocations.

## 0.2.0 — 29 October 2026

- Added complete Italian, French and German editor translations.
- Added official localized names for 4,018 named items, 243 skill names/descriptions and 306 stat labels per language.
- Made language selection available before opening a save, with system-language detection and a remembered choice.
- Kept pending edits and Undo history when switching language.
- Localized sorting, dates, numbers, dialogs, validation and error messages.
- Added localization coverage and regression checks, plus packaged quick-start instructions.

## 0.1.1 — 27 October 2026

- Fixed the Windows close button and unsaved-change confirmation flow.
- Updated the product name to JJ's Enshrouded Save editor and the publisher to Jonaex LTD.
- Preserved Nicolas Ferreira's original MIT licence and attribution.

## 0.1.0 — 27 October 2026

- Introduced the compact JJ desktop interface with tabs, tables, item controls, Undo and backup workflows.
- Added system, light and dark themes and an explicit synthetic-data preview.

## Source repository and support — 31 October 2026

- Published the JJ edition source and documentation with a structured bug-report form and save-ZIP upload instructions.
- Added a level-only regression check and an optional read-only save diagnostic. No new app release or confirmed fix for the health/mana report is claimed.

The JJ edition is based on Nicolas Ferreira's v1.0.2. Earlier upstream history remains in Git; its version numbers and tags describe the original editor, not JJ releases. See [CREDITS.md](CREDITS.md).
