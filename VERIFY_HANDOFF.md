# Handoff: Factory PR-attached verify

## State (2026-11-28)
- Dogfood product is **Neo Todo** (`akoskm/neo-todo`), not self-dogfood on factory.
- Factory Dogfood source (`akoskm/factory`) **disabled**.
- Product adapters removed from engine tree: `.factory/*`, product `factory-proof.yml`.
- Engine keeps `templates/proof/**` + `src/verify/**`.
- Bootstrap is **agent-first** (stack-agnostic).

## Architecture (do not regress)
- **Engine is stack-agnostic.** Dispatch product workflow → collect `./proof/` uploads → Inbox/PR hold. No UI driver in engine.
- **Bootstrap:** one agent stub for all stacks. Product owns/replaces `.factory/record-proof.sh` (Playwright / XCUITest / Maestro / …).
- `detectStackHint` → `runsOn` + `startHint` only (not a recorder flavor enum).
- Do not put Next/Vite/`preview`/Playwright start heuristics in the engine.

## Classification of current factory working tree

### Product cleanup (commit as “stop self-dogfood”)
- `D .factory/proof.json`
- `D .factory/record-proof.sh`
- `D .github/workflows/factory-proof.yml`

### Engine hardenings (separate commit)
- `src/verify/activities.ts` — artifact unzip, real-media accept, reuse fix, setup PR copy
- `src/verify/workflow-template.ts` + test — agent-first stub, upload continue-on-error
- `templates/proof/*` — docs + agent stub
- `README.md` — stack-agnostic contract

### Notes only
- `VERIFY_HANDOFF.md` (this file)

## Local e2e needs
1. Migration `0008`, Temporal + API + Vite + **worker** (restart worker after `.env` / verify code changes).
2. `FACTORY_PUBLIC_URL` tunnel alive.
3. Per-project `CURSOR_API_KEY` secret (env fallback alone may not be enough if empty `.env` / project override).
4. Product job emits real media ≥~2KB.

## Flow
`planVerifyScenario` → ensure setup PR if missing → human Continue → dispatch proof on feature SHA → poll → upload → Inbox `holdKind: proof` + PR images → approve → ship.

## Known pitfalls
- Dispatch `Not Found` right after merging setup PR — Continue once Actions indexes the workflow.
- Empty encrypted secrets → `invalid ciphertext` (third segment empty).
- Dead tunnel (mitigated: continue-on-error + artifact unzip).

## Do not
- Hardcode Playwright / Next / Vite start logic into verify engine/activities.
- Treat stub PNGs as success.
- Put product `.factory/record-proof.sh` back into the factory engine repo.
