# Localization 3.0 — release contract
Default: uz-Latn. Additional locales: uz-Cyrl and ru. Use stable semantic translation keys; never use a translated label as an identifier, permission, status, route, storage key or financial value.
 
## Coverage (initial, not release-ready)
- Migrated: sidebar menu titles/groups, compact mobile menu titles, shared grid/list and pagination controls, workspace recovery heading/retry, login, password change/reset, registration/OTP, subscription plan cards, profile/session controls, modal/confirmation/feedback defaults, error boundary. 279 semantic keys per locale (837 entries); no public activation.
- Not complete: authenticated shell (search, guides, role names, notifications, errors); remaining backend auth error detail and external messages; dashboard; Sales and POS Pro; customer display; receipt templates; products; inventory; suppliers; customers; history; expenses; analytics; seller analytics; shifts; settings; billing beyond plan cards; Super Admin; help; AI; exports; Telegram; backend error codes and dynamic validation.
- No public language selector yet. Uzbek Latin remains the default. Do not expose partially translated languages. Isolated component tests can supply a locale through LocaleProvider.
 
## Mandatory release gates
1. Equal semantic keys and interpolation parameters; no blank values or unresolved placeholders. Tests enforce this for existing dictionaries.
2. Inventory every visible JSX text, accessibility label, browser title, toast, modal, empty state, chart, status label, error, generated document, exported header, receipt, AI response and notification. External/historical server text requires a stable error/event code and typed parameters; do not translate arbitrary stored text.
3. Migrate full surfaces using explicit semantic keys; static extraction and a reviewed inventory must identify remaining literals. The current catalog test does NOT establish full coverage.
4. Keep user-entered names, notes, SKUs, barcodes, identifiers and financial quantities unchanged. Translate system labels and templates only. Never silently transliterate a product identity.
5. Native-language review, including Cyrillic spelling, Russian grammar/plurals and domain terminology. Test all roles and workflow states; check narrow layouts, print receipts, accessibility and visual overflow in all languages.
6. Per-user persisted preference with validated locale, independent tenant defaults, language-specific formats and AI language preferences. Server-controlled events use the appropriate recipient locale; explicit language switches only after all gates pass.
7. Future features cannot ship with missing locale keys; all current legacy surfaces must be converted before general availability.

Run `node scripts/audit-localization.mjs --json` for the source-literal candidate inventory. CI verifies key parity and static key references, plus a heuristic direct-label regression test for migrated files. Candidate scanning is not an AST or native-language audit and does not certify dynamic content; full review and three-locale browser acceptance remain required.
