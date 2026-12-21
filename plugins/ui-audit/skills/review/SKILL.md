---
name: review
description: Run ui-audit's visual AI review on the last audit - a bug eye and a design eye as read-only subagents over each screen's screenshots, a verifier for high-severity findings, then a merge with the rule findings. Use only when the user runs /ui-audit:review or asks for the AI review of the audit.
disable-model-invocation: true
argument-hint: "[--bugs-only] [--screens a,b] [--combos a,b]"
---

# Review the audit with AI

The rules measure; this pass judges what rules cannot. Two eyes look at the screenshots independently of the rules:
- the **bug eye**: overflow, overlap, clipping, mobile breakage, unreadable contrast, and no design advice;
- the **design eye**: hierarchy and repetition, meaning and language, liveliness and empty states, placement of
  actions, consistency.

The engine prepares every job and checks every answer; you only run the subagents and pass their replies through. No
command here calls a model, and the CI gate never runs this pass.

## 1. Check

- `ui-audit/out/results.json` must exist. If not, run the audit first (`/ui-audit:audit`).
- If `ai.enabled` is `false` in `ui-audit/config.json`, the project has turned the AI review off: say so and stop.
- Tell the user, in one line, what leaves the machine: the screenshots and visible text of the reviewed screens go to
  the model in this session. Screens in `safety.aiExcludeScreens` are never sent, and masked elements are painted over.

## 2. Prepare

```bash
node .github/scripts/ui-audit/cli.mjs review prepare [--gate-like] [--changed] [--eyes bugs,design] [--screens a,b] [--combos a,b] [--design-agent design:design-critic]
```

- `--gate-like` (the user said `--bugs-only`, or wants a gate-like check): the bug eye alone.
- `--changed` (the user wants only what changed, or the project keeps baseline images and a review ran before):
  screens that look the same as their baseline image are left out, which saves the jobs. A screen with no baseline
  image is still reviewed.
- `--design-agent design:design-critic`: when the `design` plugin is installed (its `design-critic` agent is among
  your agents). Otherwise the design eye is `ui-audit:visual-reviewer`. ui-audit never copies design's critic.
- **Exit 4: over the cap.** The message gives the jobs (screens × combinations × eyes) and the cap
  (`ai.maxScreenCombos`). Ask the user whether to run that many, or narrow with `--screens`, `--combos` or
  `--eyes`. Run again with `--allow <jobs>` only after their yes in this conversation.

Each output line is one job: its id, its agent, its prompt file and the answer file to write.

## 3. Run the eyes

For each job, start the named agent (`subagent_type` is the agent column; several at a time is fine) with:

> Read `<prompt file>` and follow it exactly. Answer with the JSON object only.

For `design:design-critic`, add: "Answer in the output contract of that file, not in your usual format."

Write each reply, unchanged, to the job's answer file. Never edit, merge or invent findings: the engine drops
what breaks the contract and says why. If a job fails, leave its answer file missing and go on.

## 4. Collect and verify

```bash
node .github/scripts/ui-audit/cli.mjs review collect --model <this session's model id>
```

It checks every answer against the contract (a finding without an evidence box is dropped), keeps at most
`ai.maxFindingsPerScreen` per screen and eye with a balance across categories, cuts each finding's evidence crop in
the browser and checks it against the screenshot. When it prints a `verify` line, start `ui-audit:finding-verifier`
with "Read `<verify file>` and follow it exactly. Answer with the JSON object only." and write its reply, unchanged,
to the answer file it names.

## 5. Merge

```bash
node .github/scripts/ui-audit/cli.mjs review merge --model <this session's model id>
```

An AI finding whose box meets a rule finding merges into it (`rule+ai`, higher confidence; the rule finding's id and
fingerprint stay). Others become AI findings marked unverified. AI findings never fail the gate and never enter the
baseline. Findings the verifier rejected are left out and listed.

## 6. Report

Report, briefly:
- the jobs run (eyes, screens, combinations), the model, and the screens kept back by `safety.aiExcludeScreens`;
- the AI findings, most severe first, with id, screen and title; the merged `rule+ai` ones;
- the verifier: confirmed of checked high-severity findings, and the rejected ones with the reason;
- dropped answers and why (no box, wrong image, over the cap), and jobs without an answer.

Present AI findings as suggestions to check, not facts. Then offer `/ui-audit:report` for the decisions.
