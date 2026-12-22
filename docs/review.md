# The patch that passed two tests and charged AED 15

[Try the exercise](https://mikulgohil.github.io/agent-workbench/) · [Watch the walkthrough](https://mikulgohil.github.io/agent-workbench/walkthrough.mp4) · [Inspect the evaluation](evaluation.json)

## One character, one wrong charge

A checkout offers free delivery on baskets of AED 200 or more. The proposed condition was `total > 20000` in fils. The correction is `total >= 20000`. Using integer fils means the closest basket below the threshold is AED 199.99.

| Basket | Expected fee | Proposed | Corrected |
| ---: | ---: | ---: | ---: |
| AED 199.99 | AED 15 | AED 15 | AED 15 |
| **AED 200.00** | **AED 0** | **AED 15** | **AED 0** |
| AED 200.01 | AED 0 | AED 0 | AED 0 |

The site runs sample functions in the browser and displays the code for the function it executes. There is no merchant integration. The AED 15 is the result of a constructed example, with no claim of real customer loss.

## A second problem in my own code

At [the earlier revision](https://github.com/mikulgohil/agent-workbench/blob/ef6d181/src/lib/run/manager.ts#L467-L476), a completed run called `commitAll` before moving the ticket into review. The reject route could commit changes too. The original 171 tests passed. A new regression test failed because it observed one automatic commit call where it expected zero.

I separated execution from approval. The manager now stages a candidate in the task worktree and records the Git tree before running checks. The reviewer sees the diff against the original parent. The server checks the reviewed tree again, including on a direct approval request. Rejection retains the uncommitted changes locally. The workbench never merges a branch.

## How a review moves through the system

```mermaid
flowchart TD
    A[Task] --> B[Dedicated Git worktree]
    B --> C[Agent SDK session]
    C --> D[Capture candidate tree]
    D --> E[Run project checks]
    E -->|Failure within retry budget| F[Return failed output]
    F -->|Cost decision before second retry| C
    E -->|Checks finished or retries stopped| G[Show diff and final results]
    G -->|Reject| H[Keep local edits]
    G -->|Approve| I{Checks passed and same revision?}
    I -->|No| J[Block commit]
    I -->|Yes| K[Commit on task branch and record decision]
```

The [run manager](../src/lib/run/manager.ts) handles retries. The [review routes](../src/lib/run/decision.ts) and [browser example](../public/review/app.mjs) use [the same approval policy](../public/review/policy.mjs). The browser uses named sample revisions. Only the local app [checks actual Git objects](../src/lib/git/review.ts). It also blocks empty diffs, oversized or binary changes, and reviews whose in-memory context was lost.

## How I measured the checks

I wrote four defective variations for each of three rules, plus one correct control per rule. Each variation is a small JavaScript function. A detection means at least one observed amount differs from a manually specified expected amount. Two basic examples per rule form the baseline. The expanded set includes those examples plus four or five more around limits, zero and rounding. Both suites run on the same functions.

| Checkout rule | Faulty functions | Detected with basic tests | Detected with expanded tests |
| --- | ---: | ---: | ---: |
| Delivery threshold | 4 | 1 | 4 |
| Discount cap | 4 | 1 | 4 |
| Remaining refund | 4 | 1 | 3 |
| **Total** | **12** | **3** | **11** |

All three controls passed. I designed both the examples and the tests. This is a reproducible regression exercise, with no independent holdout or estimate of model accuracy, incident frequency or money saved.

**The miss.** A refund request above the original AED 300 payment resets the cap in one variation. With AED 80 already returned, a request for AED 300.01 incorrectly pays AED 300 instead of AED 220. The original suite stops at AED 300. I kept those data fixed so the gap stays visible. A separate [regression assertion](../src/lib/run/evaluation.test.ts) demonstrates the missing case.

## Reproduce the evidence

From the checkout, run these commands. The first two use only Node and diff.

```sh
node src/lib/run/evaluate.mjs > /tmp/workbench-results.json
diff -u docs/evaluation.json /tmp/workbench-results.json
pnpm test src/lib/run/decision.test.ts src/lib/run/manager.test.ts src/lib/run/evaluation.test.ts
pnpm e2e e2e/review.spec.ts
```

The [integration tests](../src/lib/run/decision.test.ts) run a fixture agent and a real npm check against temporary Git repositories. They verify zero commits while awaiting review, one commit for concurrent approval attempts, no commit on rejection, and refusal after a revision mismatch, failed gate or process reset.

## Limits and next experiment

The local service assumes a single trusted developer. Review state lives in memory. Git operations and audit writes are separate steps. Local hooks, external processes and tools with filesystem access remain outside the approval policy. After a failed write, inspect the branch and audit log. After rejection, inspect the retained worktree with `git worktree list`.

The next useful experiment is a blinded set of unfamiliar changes with a separately written test oracle, followed by an opt-in SDK run against a disposable repository. This release uses no paid inference in its test evidence.
