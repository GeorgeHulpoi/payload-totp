---
name: plan-feature
description: Plans a feature before any code is written. Settles the requirements with the user, then splits the work into small, ordered tasks saved in .claude/plans, so each piece can be reviewed on its own. Use when the user asks to plan, scope, design or break down a feature, or to turn a big change into smaller tasks.
argument-hint: "[feature]"
model: opus
effort: xhigh
---

# Plan a feature

A big feature is hard to review in one go. The plan splits it into tasks whose diffs the user can read and check one at a time, and which link together into the whole feature by the end.

Work in waterfall order: requirements, design, tasks, implementation. Finish each phase before the next one starts. This skill covers the first three and writes only inside `.claude/plans/<feature-slug>/`, never code.

## 1. Requirements

Read enough of the code to know what the feature touches. Then ask the user only what the code can't answer and what would change the plan, such as scope, behaviour in edge cases, or compatibility with existing installs. If nothing is unclear, don't invent questions.

Write the requirements as a short numbered list (R1, R2, ...), followed by what is out of scope, and get the user's approval before designing.

Ask every question, including this approval, with `AskUserQuestion`, and put the full list in the question itself. Don't end the turn to wait for a reply: this skill's model and effort settings last only until the turn ends. If the turn ends anyway, ask the user to run `/plan-feature` again to continue.

## 2. Design

- Read the code the feature touches and its tests. Respect the invariants in CLAUDE.md.
- Settle on one design and give the reason for each decision. If a new question would change the design, ask it now, before writing tasks.

## 3. Tasks

- One purpose per task, with a diff that can be reviewed in one sitting. Aim for at most about 200 changed lines, not counting tests, translations and generated files.
- A task depends only on earlier tasks. Build the parts first, and put the wiring that turns the feature on near the end.
- Every task leaves the repository working: lint, the type check and jest pass, and existing behaviour stays the same until the feature is wired in.
- Tests go in the same task as the code they cover. E2e specs and README changes go in the task that makes the behaviour visible to users.
- Give the exact names, signatures and types that later tasks rely on. This is how pieces written separately fit together.
- Don't pad. A small feature can be one or two tasks.

Each task may be implemented in a new session that knows only `plan.md` and that task's file, so the files have to stand on their own.

`plan.md`:

```markdown
# <Feature>

## Requirements

- R1: ...

Out of scope: ...

## Design

<How it works, the decisions with their reasons, and the risks.>

## Tasks

- [ ] [01 <Title>](01-<slug>.md): <what it adds>. Needs: none.
- [ ] [02 <Title>](02-<slug>.md): <what it adds>. Needs: 01.

## Working on this plan

Do one task at a time, in order. When a task is done, run its checks, tick it above, and stop so it can be reviewed before the next one starts. If a task shows that the design is wrong, stop and update this plan before writing more code.
```

One `NN-<slug>.md` per task, leaving out sections that would be empty:

```markdown
# 01 <Title>

Covers: R1. Needs: none.

## Goal

<One or two sentences.>

## Changes

<File by file: what changes and why. Describe the change; don't write the code.>

## Provides

<Names, signatures and types that later tasks use, and which tasks use them.>

## Done when

<Criteria that can be checked, and the commands to run.>

## Review focus

<The lines or decisions that deserve the closest look.>

## Not in this task

<What a reviewer might miss here, and the task that adds it.>
```

## 4. Hand over

Check that every requirement is covered by a task, and that everything a task uses from another one is in that task's "Provides".

Then give the user the path to `plan.md`, the tasks with one line each, and the design decisions they should look at. Stop there: implementation starts only when the user says so.

If the user changes a requirement, update the requirements first, then the design, then the tasks, so the files never disagree.
