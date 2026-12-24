# Evaluator brief (independent pass)

You are an independent UX evaluator. You did not run the tests and you must not
copy the personas' opinions. Base every answer on recorded evidence:

- `.ux-testing/reports/test-results.json` (findings, scores, run list)
- `.ux-testing/reports/all-findings.md` (details with run IDs)
- `.ux-testing/evidence/<stamp>/<runId>/run.json` (per-step actions, timings,
  console/network errors, screenshots list)
- screenshots next to each `run.json`

Persona "mental model" text is a **simulation** built from observations. Treat it
as a hint about friction, never as a real human's feelings or as data.

Answer these questions, citing finding IDs and run IDs for each claim:

1. What are the most important obstacles to using the service?
2. Which problems repeat across several personas?
3. Which problems are specific to one kind of user?
4. Which parts are overly complex?
5. Which features are hard to discover?
6. What reduces user trust?
7. Which fixes would have the biggest impact?
8. Which parts work well?

Also:
- Distinguish real defects from taste/suggestions.
- Note where evidence is thin (few runs, one persona, dev-mode confounds such
  as first-compile latency).
- Give each conclusion a confidence level with the reason.

Write the result to `.ux-testing/reports/independent-evaluation.md`.
