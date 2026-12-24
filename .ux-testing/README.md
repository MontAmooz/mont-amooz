# UX Persona Testing (تیم کاربران مصنوعی)

A reusable virtual user team for MontAmooz. Personas are real browser sessions
driven by distinct decision policies; every observation is recorded as evidence.

## Quick start

```bash
bun .ux-testing/runner/main.ts run --concurrency 2   # isolated stack, throwaway DB
bun .ux-testing/runner/main.ts analyze               # reports from newest evidence
```

Read `.ux-testing/reports/executive-summary.md` first.

## Layout

- `personas/personas.json` — 10 personas (literacy, familiarity, goal, expectations,
  patience, complexity sensitivity, error behavior, decision style, priorities,
  device, network, accessibility, exploration knobs).
- `scenarios/scenarios.json` — scenarios extracted from real features; each has a
  plain-language goal and a machine-checkable success condition.
- `scenarios/matrix.json` — persona × scenario × run-count plan.
- `runner/` — engine (`main.ts` CLI, `runner.ts` session loop, `policy.ts` decision
  brain, `snapshot.ts` page perception, `aggregate.ts` reports, `stack.ts` isolated
  stack lifecycle).
- `evidence/<stamp>/<run>/run.json` + screenshots.
- `reports/` — generated output.

## Safety

- Default target is the isolated E2E stack: an ephemeral app copy with a throwaway
  SQLite DB on separate ports. The maintainer's dev server/DB is never touched.
- No real payments (only the in-app mock gateway), no real email/SMS, no real
  people's data, no destructive controls (guard in the policy).
- Persona mental-model text is **simulated** from observed evidence and is labeled
  as such in every record; it is not a real human's feelings.

## Extending

Add personas/scenarios to the JSON files and assign runs in `matrix.json`. See
`../.opencode/skills/ux-persona-testing/SKILL.md` for the full guide.
