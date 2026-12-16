# Lab Monster — Architecture & Documentation Pack

This pack gives you four living documents you can keep in the repo (or split into separate files). They’re written to reduce future-you pain: clear boundaries, explicit data ownership, and a sane path for schema/version changes.

---

## 1) system-architecture.md

### Purpose
One-page map of the whole system: components, responsibilities, sources of truth, and dependency direction.

### Scope
Covers: Viewer, Combo List, Data/DB layer, Import/Export, Notation Dictionary, Automation/Release tooling, Video/Media tooling (if applicable).

### Core Principles
- **Single Source of Truth (SSOT):** each data domain has exactly one canonical place.
- **Unidirectional dependencies:** UI depends on data, not vice versa.
- **Deterministic builds:** generated artifacts can be reproduced from tracked sources.
- **Separation of concerns:** computation does not live in rendering.

### Modules

#### A. Data Sources (Inputs)
**Official / public data**
- Capcom frame data (HTML / tables / icons)

**Internal / extracted data**
- MMDK / mod-extracted character data
- Any trial / training-mode internal assets (if used)

**User-entered data**
- Combo entries (manual)
- Notes (manual)
- Notation dictionary custom aliases (manual)

#### B. Data Processing Layer
**Extractors / parsers**
- Scripts that ingest raw sources and normalize into DB tables

**Normalizers**
- Notation token normalization (JP/EN aliases → LM canonical)
- Column mapping for XLSX imports

**Validators**
- Schema validations (required fields, ranges)
- Import validations (unknown tokens, missing columns)

#### C. Storage Layer (Databases)
Define each DB and its responsibility.

- `sf6_frames_raw.db`
  - **SSOT for:** extracted frame/move metadata (per patch)
  - **Owned by:** extraction pipeline
  - **Read by:** Viewer, Combo engine (as reference)

- `sf6_data.db` / `sf6_html_full.db` (if used)
  - **SSOT for:** generated or intermediate representations
  - **Owned by:** pipeline

- `combos.db` (recommended: separate)
  - **SSOT for:** user combos, tags, routes, notes, provenance, versioning
  - **Owned by:** combo system

> Rule: Frame DB must be replaceable without destroying user combos.

#### D. Application Layer

**1) Frame Viewer (Read-only)**
- Renders moves, properties, tables
- Advanced filtering and search
- UI-only transformations (sorting, highlighting)
- **Must not** permanently compute/store derived gameplay numbers

**2) Combo List System**
- Stores combos
- Imports/exports (XLSX/JSON)
- Dictionary normalization
- Optional validation against frame DB
- Damage calculation (if implemented)

**3) Automation / Release Tooling**
- Builds release artifacts
- Generates/updates changelog entries
- Version-aware “What’s New” data

**4) Video / Media Tooling (Optional)**
- UI overlay sequences
- Expression switching
- Segment system

### Dependency Graph (Direction Only)
- Data Sources → Processing → DBs → App UI
- Dictionary → (Import + Display + Search)
- Automation reads repo state → produces release artifacts

**Forbidden dependencies**
- UI → writes into Frame DB
- Viewer code → owns combo schema
- Combo DB → required for viewer startup (viewer should still launch)

### Runtime vs Generated Artifacts

**Generated (reproducible)**
- Exported JSON bundles (viewer datasets)
- Icon sprite sheets / optimized assets
- Derived tables

**Runtime/Mutable**
- User preferences
- Combo DB
- Notes
- Dictionary custom aliases

### Configuration
List config files and their responsibility (examples):
- `config.json`: app settings and UI flags
- `updates.txt` / `updates.json`: release notes source
- `dictionary.json`: default notation alias packs

### Logging & Diagnostics
- Import warnings (unknown tokens, missing columns)
- Schema version mismatch warnings
- “Data provenance” tags on imported combos

---

## 2) schema-versioning.md

### Goal
Allow DB changes without breaking user data, imports, or older exports.

### Version Numbers
Use **Semantic Versioning** for the app and **integer schema versions** for DBs.

- App version: `MAJOR.MINOR.PATCH`
- DB schema version: integer (e.g., `schema_version = 3`)

### Where the Schema Version Lives
Each DB should contain a `meta` table:

- `meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)`

Keys:
- `schema_version` → e.g., `"3"`
- `created_at` → ISO timestamp
- `app_version_created` → app version

### Rules
1. **Frame DB is replaceable.** Never migrate user content into it.
2. **Combo DB is sacred.** Migrations must preserve data.
3. **No silent destructive changes.** If a migration drops/renames columns, create a compatibility mapping and keep old fields until next major.

### Migration Policy

#### When to bump schema_version
- Adding a required column
- Changing meaning/units of a column
- Splitting/merging tables
- Changing key constraints

#### Non-breaking (no schema bump)
- Adding optional columns with defaults
- Adding new tables that don’t affect existing ones
- Adding indexes

### Migration Mechanism
- Migrations are numbered scripts: `migrations/001_init.sql`, `002_add_combo_provenance.sql`, ...
- App reads `meta.schema_version` and runs migrations up to latest.

### Backup & Recovery
Before migration:
- Create a copy: `combos.db.bak.<timestamp>`

If migration fails:
- Restore backup
- Log migration failure details

### Compatibility: Import/Export
Exports include:
- `export_version` (format version)
- `combo_schema_version`
- `app_version`

Import behavior:
- If older export → run import adapter
- If newer export → warn and attempt best-effort; never crash

### Data Ownership Table (SSOT)
| Data Type | SSOT | Notes |
|---|---|---|
| Move frame data | Frame DB | Regenerated per patch |
| User combos | Combo DB | Never overwritten by patch |
| Notation aliases | Dictionary store | Mergable, exportable |
| Notes | Combo DB or notes files | Pick one and commit |

---

## 3) design-principles.md

### Why this exists
When you’re tired, excited, or rushed, you will make bad architectural decisions. This file is the guardrail.

### Principles

#### P1 — Single Source of Truth
Every gameplay/domain number has one canonical location.
- Frame/move facts → Frame DB
- User combos/notes/tags → Combo DB
- Normalization rules → Dictionary

#### P2 — Viewer is Read-Only
Viewer renders, filters, and highlights.
It does not “own” rules, migrations, or persistent calculations.

#### P3 — Deterministic Builds
If an artifact is generated, it must be reproducible.
- No hand-editing generated JSON
- No manual tweaks to derived tables

#### P4 — Explicit Versioning
- App versions are SemVer
- DB schema versions are integers
- Export formats have their own version

#### P5 — Fail Softly
- Imports should warn, not crash
- Unknown notation tokens should be preserved and flagged
- Missing optional data should degrade UI gracefully

#### P6 — Keep Computation Close to Domain
Damage calc, juggle rules, scaling: live in a “domain” module.
UI can display results but should not implement the rules.

#### P7 — Observable System
- Log migration steps
- Log import warnings
- Provide “debug info” export for bug reports

### “No” List (hard bans)
- No UI code writing into DB tables that define truth
- No copy-pasted business rules across modules
- No silent schema changes

---

## 4) notion-structure.md

### Databases

#### A) LM_Releases
Properties:
- Version (title)
- Date (date)
- Status (Planned / Draft / Published)
- Summary (text)
- Changelog (rich text)
- Links (files/urls)
- Related Roadmap Items (relation → LM_Roadmap)
- Related Bugs (relation → LM_Bugs)
- Related Tech Debt (relation → LM_TechDebt)

#### B) LM_Roadmap
Properties:
- Title
- Status (Planned / In Progress / Done)
- Category (Viewer / Combo / Automation / Video / Docs)
- Priority (P0–P3)
- Release Target (relation → LM_Releases)
- Effort (S/M/L)
- Impact (Low/Med/High)
- Impact Score (formula)

Formula idea (example):
- Map Priority and Impact to numeric and multiply.

#### C) LM_Bugs
Properties:
- Title
- Status (Open / In Progress / Fixed / Won’t Fix)
- Severity (S1–S4)
- Module (Viewer / Combo / Automation / Other)
- Repro Steps (text)
- Expected vs Actual (text)
- Fixed In Release (relation → LM_Releases)
- Attachments (files)

#### D) LM_Feedback
Properties:
- Title
- Source (Discord / Nexus / Personal / Other)
- Category (Feature request / UX / Data issue)
- Status (New / Triaged / Planned / Implemented)
- Related Roadmap Item (relation)
- Notes

#### E) LM_TechDebt (NEW)
Purpose: track non-bug engineering work that prevents future damage.

Properties:
- Title
- Module
- Type (Refactor / Cleanup / Performance / Tooling / Docs)
- Risk (Low/Med/High)
- Cost (S/M/L)
- “Why it exists” (text)
- “Removal plan” (text)
- Related Release (relation)

### Workflow

#### Weekly triage loop
1) New feedback → tag Category + Module
2) Convert to Roadmap or TechDebt as appropriate
3) Tie to a Release target when it becomes real

#### Release loop
1) Release page created in Draft
2) Roadmap items linked
3) Bugs linked
4) Publish button triggers automation (if implemented)
5) Version-aware “What’s New” updated

### Minimum Metadata Rules
- Every Bug must have Module + Severity
- Every Roadmap item must have Category + Priority
- Every TechDebt item must have “Why it exists”

---

## Suggested Repo File Layout
(Adjust to your current structure—this is a stable target.)

- `docs/`
  - `system-architecture.md`
  - `schema-versioning.md`
  - `design-principles.md`
  - `notion-structure.md`
- `migrations/`
  - `combos/`
  - `frames/` (optional)
- `tools/`
  - `export/`
  - `import/`
  - `release/`

---

## Next Step
Copy each section into its own file in your repo under `docs/`.
Then, as you implement features, update only the relevant doc. These aren’t essays—they’re living guardrails.

