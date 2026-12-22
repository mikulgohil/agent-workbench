import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTicket, initForge, readTicket, DEFAULT_FORGE_CONFIG } from "@/lib/forge/store";
import { removeWorktree } from "@/lib/git/worktree";
import { makeScratchDir } from "@/test/helpers";
import { startAgentRun, resetRunRegistry, type RunHandle } from "./manager";
import { decide, reviewBlock } from "./decision";
import { approvalBlock } from "../../../public/review/policy.mjs";

vi.mock("@/lib/prepare", async (original) => ({
  ...await original<typeof import("@/lib/prepare")>(),
  startInstall: async () => ({ ok: true, output: "" }),
}));
vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  async *query({ options }: { options: { cwd: string } }) {
    await writeFile(join(options.cwd, "delivery.js"), "module.exports = amount => amount >= 20000;\n");
    yield { type: "result", subtype: "success", session_id: "fixture", uuid: "1", result: "done",
      usage: { input_tokens: 0, output_tokens: 0 }, total_cost_usd: 0, modelUsage: {} };
  },
}));

describe("decision with a real Git worktree, a real npm test and a fixture agent", () => {
  let dir: string;
  let cleanup: () => Promise<void>;
  let handle: RunHandle;
  let wt: string;
  let id: string;
  let branch: string;
  function git(...args: string[]) {
    return execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  }
  function submit(approved = true, tree = handle.review!.revision.tree) {
    return decide(id, approved, new Request("http://localhost", {
      method: "POST", headers: { "x-review-run": handle.run.id, "x-review-tree": tree },
    }));
  }
  beforeEach(async () => {
    resetRunRegistry();
    ({ dir, cleanup } = await makeScratchDir());
    vi.stubEnv("FORGE_PROJECT_DIR", dir);
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Reviewer");
    git("config", "user.email", "test@example.com");
    await writeFile(join(dir, "package.json"), JSON.stringify({ scripts: { test: "node check.js" } }));
    await writeFile(join(dir, "check.js"), "require('node:assert')(require('./delivery')(20000))");
    git("add", ".");
    git("commit", "-qm", "baseline");
    await initForge(dir);
    const ticket = await createTicket(dir, { type: "generic", title: "Delivery", inputs: { prompt: "fix" },
      jiraRef: null, source: "manual", gates: ["test"] }, "Tester");
    id = ticket.id;
    handle = startAgentRun(dir, ticket, { ...DEFAULT_FORGE_CONFIG, packageManager: "npm" });
    await handle.done;
    wt = handle.run.worktreePath!;
    branch = (await readTicket(dir, id))!.branchName!;
    expect(handle.review?.gates[0]?.status).toBe("passed");
    expect(handle.review?.diff).toContain("+module.exports");
    expect(git("rev-list", "--count", "main.." + branch)).toBe("0");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    if (wt) await removeWorktree(dir, wt).catch(() => {});
    await cleanup();
  });
  it("commits exactly the reviewed tree once and records who approved it", async () => {
    const pair = await Promise.all([submit(), submit()]);
    expect(pair.map(r => r.status).sort()).toEqual([200, 409]);
    expect(git("rev-list", "--count", "main.." + branch)).toBe("1");
    expect(git("rev-parse", branch + "^{tree}")).toBe(handle.review!.revision.tree);
    expect((await readTicket(dir, id))?.status).toBe("done");
    const record = JSON.parse(await readFile(join(dir, ".forge/tickets", id, "runs", handle.run.id + ".summary.json"), "utf8"));
    expect(record.approval).toMatchObject({ approved: true, decidedBy: "Reviewer <test@example.com>" });
  });
  it("keeps rejected edits with no commit", async () => {
    expect((await submit(false)).status).toBe(200);
    expect(await readFile(join(wt, "delivery.js"), "utf8")).toContain(">= 20000");
    expect((await readTicket(dir, id))?.status).toBe("rejected");
    expect(git("rev-list", "--count", "main.." + branch)).toBe("0");
  });
  it("blocks wrong revisions, failed checks, unstaged edits, new paths and restart", async () => {
    expect((await submit(true, "previous-tree")).status).toBe(409);
    const gate = handle.review!.gates[0];
    gate.status = "failed";
    expect((await submit()).status).toBe(409);
    gate.status = "passed";
    await writeFile(join(wt, "extra.txt"), "later");
    expect((await submit()).status).toBe(409);
    await writeFile(join(wt, "delivery.js"), "changed");
    expect((await submit()).status).toBe(409);
    expect(await reviewBlock((await readTicket(dir, id))!, handle)).toMatch(/changed/);
    resetRunRegistry();
    expect((await submit()).status).toBe(409);
    expect(git("rev-list", "--count", "main.." + branch)).toBe("0");
  });
});

describe("shared approval policy", () => {
  const passed = { name: "test", status: "passed" };
  it.each([[], [passed, passed], [{ ...passed, status: "warning" }], [{ ...passed, status: "failed" }], [{...passed, name:"lint"}]].map(gates => ({gates})))("blocks incomplete or ambiguous results $gates", ({ gates }) => {
    expect(approvalBlock(["test"], gates, "a", "a")).toBeTruthy();
  });
  it("requires a checked, unchanged revision and at least one required gate", () => {
    expect(approvalBlock([], [], "a", "a")).toBeTruthy();
    expect(approvalBlock(["test"], [passed], undefined, undefined)).toBeTruthy();
    expect(approvalBlock(["test"], [passed], "a", "b")).toBeTruthy();
    expect(approvalBlock(["test"], [passed], "a", "a")).toBeNull();
  });
});
