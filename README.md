# Agent Workbench

Review a coding agent’s changes before the workbench commits them. Each task gets a Git worktree, a diff, test results and an explicit decision.

**[Try the browser demo](https://mikulgohil.github.io/agent-workbench/)** · [Watch the 99-second walkthrough](https://mikulgohil.github.io/agent-workbench/walkthrough.mp4) · [Read the engineering case study](docs/review.md)

A checkout change promises free delivery from AED 200. Tests at AED 100 and AED 300 pass. At exactly AED 200 the customer still pays AED 15. Try the boundary, inspect the corrected code and decide which revision to accept.

[![The delivery test at exactly AED 200 fails and approval is blocked](public/review/review.png)](https://mikulgohil.github.io/agent-workbench/)

## What runs where

| Mode | What happens | Requirements |
| --- | --- | --- |
| Browser exercise | Runs fixed checkout functions, compares results, applies the shared approval policy and exports a JSON review | Browser only, sample data, no model calls or Git writes |
| Local simulator | Streams scripted progress through the Next.js application and records ticket decisions | Node, Git, pnpm and a scratch project |
| Local SDK | Runs a Claude Agent SDK session in a worktree, executes project checks and lets the reviewer commit on the task branch | A trusted local project and a funded Anthropic key. Model usage can cost money. |

## What I tested

- **When does a commit happen?** A regression test caught an automatic commit at the end of execution. [The integration suite](src/lib/run/decision.test.ts) now creates a real Git worktree, runs an npm test and checks the commit count and resulting tree. Agent output and dependency installation are fixtures.
- **What if the code changes after testing?** The workbench checks the branch, parent, staged tree and working files again. A mismatch blocks approval. Rejection leaves the changes available in the worktree.
- **How much do the tests catch?** In a [small reproducible exercise](docs/evaluation.json), basic tests detected 3 of 12 deliberately faulty functions. Adding boundary cases raised that to 11. The missed refund case is documented in the [case study](docs/review.md). These counts apply only to the supplied examples.

## Run the local simulator

Use Node 22 or 24, pnpm and Git. Start from a fresh clone. The empty key selects the simulator.

```sh
pnpm install --frozen-lockfile
scratch="$(mktemp -d)"
git init -q -b main "$scratch"
ANTHROPIC_API_KEY='' FORGE_PROJECT_DIR="$scratch" pnpm dev --hostname 127.0.0.1
```

Open [localhost:3000](http://127.0.0.1:3000). Enter a task and watch its events arrive over server-sent events. The standalone checkout exercise is also available at [/review/index.html](http://127.0.0.1:3000/review/index.html).

For SDK mode, configure the key privately in your environment, point `FORGE_PROJECT_DIR` at a trusted repository and omit the empty key above. Configure its base branch, package manager and test script in `.forge/config.json`. New tasks use the test gate. A missing script blocks approval. The app can feed failures back up to three times, with a projected cost and a stop option before retry two.

**Local trust boundary.** This is a single-developer tool. Keep it on localhost. Worktrees separate files. They do not sandbox commands, hooks or installs. Review the target project's scripts before use. Check `.forge/` for prompts, identities, command output and other private material before sharing anything. Pushing and merging remain manual.

## Verify it

```sh
pnpm eval:review
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm exec playwright install chromium
pnpm e2e
```

The offline checks cover real Git operations, a deterministic agent fixture and the browser exercise. A funded model session remains unverified in this release. A restart during review needs manual inspection of the local worktree. The [implementation notes](docs/progress-log.md), [original design](docs/blueprint/00-overview.md) and [prior art including Vibe Kanban and Crystal](docs/research/2026-07-15-prior-art-vibe-kanban-crystal.md) document how the project evolved.
