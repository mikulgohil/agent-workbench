import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { appendAuditEvent } from "@/lib/audit";
import { forgeDir, readTicket, setTicketStatus } from "@/lib/forge/store";
import type { RunSummary, Ticket } from "@/lib/forge/types";
import { commitReviewed, isCurrent, releaseCleanWorktree } from "@/lib/git/review";
import { resolveIdentity } from "@/lib/identity";
import { getProjectDir } from "@/lib/project";
import { findLatestRunForTicket, type RunHandle } from "./manager";
import { writeRunSummary } from "./summary";
import { approvalBlock } from "../../../public/review/policy.mjs";

export async function reviewBlock(ticket: Ticket, handle: RunHandle | null): Promise<string | null> {
  if (!ticket.branchName && !ticket.currentRunId && !handle?.run.worktreePath) return null; // simulator
  const review = handle?.review;
  const dir = handle?.run.worktreePath;
  if (!review || !dir || handle.run.id !== ticket.currentRunId || handle.run.state !== "completed" ||
    review.revision.branch !== ticket.branchName || handle.run.approval) {
    return "Live review unavailable. Inspect the task worktree manually.";
  }
  if (review.issue) return review.issue;
  const unchanged = await isCurrent(dir, review.revision).catch(() => false);
  return approvalBlock(ticket.gates, review.gates, review.revision.tree, unchanged ? review.revision.tree : undefined);
}

// Single local process. Both route bundles must use the same in-flight lock.
const state = globalThis as typeof globalThis & { workbenchDecisions?: Set<string> };
const pending = state.workbenchDecisions ??= new Set<string>();

function failure(error: string, status = 409) {
  return Response.json({ error }, { status });
}

export async function decide(id: string, approved: boolean, request: Request): Promise<Response> {
  if (pending.has(id)) return failure("Review already in progress.");
  pending.add(id);
  try {
    const projectDir = getProjectDir();
    const ticket = await readTicket(projectDir, id);
    if (!ticket) return failure("ticket not found", 404);
    if (ticket.status !== "review") return failure("ticket is not awaiting review", 400);
    const handle = findLatestRunForTicket(id);
    const review = handle?.review;
    const dir = handle?.run.worktreePath;
    const runId = ticket.currentRunId ?? handle?.run.id ?? "";
    const user = ticket.branchName ? await resolveIdentity(projectDir) : ticket.createdBy;
    let summary: RunSummary | undefined;
    if (ticket.currentRunId) {
      if (request.headers.get("x-review-run") !== runId) return failure("Refresh to inspect the latest run.");
      const path = join(forgeDir(projectDir), "tickets", id, "runs", runId + ".summary.json");
      summary = JSON.parse(await readFile(path, "utf8")) as RunSummary;
      if (summary.id !== runId || summary.ticketId !== id || summary.approval) return failure("Review record changed.");
    }
    if (approved) {
      const reason = await reviewBlock(ticket, handle);
      if (reason) return failure(reason);
      if (review && dir) {
        if (request.headers.get("x-review-tree") !== review.revision.tree) return failure("Review the checked diff first.");
        await commitReviewed(dir, review.revision, ticket.type + ": " + ticket.title + "\n\nTicket: " + id);
      }
    }
    const note = review ? "Tree " + review.revision.tree : "";
    const decision = { approved, note, decidedAt: new Date().toISOString(), decidedBy: user };
    if (handle) handle.run.approval = decision;
    if (summary) await writeRunSummary(projectDir, id, { ...summary, approval: decision });
    await appendAuditEvent(projectDir, {
      user, ticketId: id, runId, note,
      kind: approved ? "run-approved" : "run-rejected",
      detail: approved ? "run approved" : "run rejected",
    });
    await setTicketStatus(projectDir, id, approved ? "done" : "rejected");
    // Reject keeps the uncommitted patch for inspection. Never force-remove edits.
    if (approved && dir) await releaseCleanWorktree(projectDir, dir).catch(() => {});
    return Response.json({ ok: true });
  } catch {
    return failure("Review could not finish. Inspect the local branch and audit log before retrying.", 500);
  } finally {
    pending.delete(id);
  }
}
