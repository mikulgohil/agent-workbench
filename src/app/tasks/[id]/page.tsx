import { reviewBlock } from "@/lib/run/decision";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { ApprovalActions } from "@/components/run/approval-actions";
import { TaskRunView } from "@/components/run/task-run-view";
import { readTicket } from "@/lib/forge/store";
import { getProjectDir } from "@/lib/project";
import { findLatestRunForTicket } from "@/lib/run/manager";

export const dynamic = "force-dynamic";

export default async function TaskPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  const ticket = await readTicket(getProjectDir(), id);
  if (!ticket) notFound();
  const handle = findLatestRunForTicket(ticket.id);

  const block = ticket.status === "review" ? await reviewBlock(ticket, handle) : null;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-10">
      <header>
        <p className="text-xs uppercase tracking-wider text-zinc-500">{ticket.type}</p>
        <h1 className="text-xl font-semibold">{ticket.title}</h1>
      </header>
      {handle ? (
        <TaskRunView key={handle.run.id} runId={handle.run.id} />
      ) : (
        <p className="text-sm text-zinc-500">No run recorded for this task yet.</p>
      )}
      {ticket.status === "review" ? (
        <section className="space-y-4" aria-label="Review changes">
          <h2 className="font-semibold">{ticket.branchName ?? "Simulation · No Git changes"}</h2>
          {handle?.review && (
            <pre className="max-h-96 overflow-auto rounded-lg bg-zinc-950 p-4 text-xs">
              {handle.review.diff.split("\n").map((line, i) => (
                <span key={i} className={line.startsWith("+") ? "text-green-300" : line.startsWith("-") ? "text-red-300" : ""}>{line}{"\n"}</span>
              ))}
            </pre>
          )}
          {ticket.branchName && <p className="text-sm">Approval commits locally. Rejection keeps the worktree for inspection.</p>}
          {block && <p className="text-amber-300">{block}</p>}
          <ApprovalActions ticketId={ticket.id} runId={ticket.currentRunId} tree={handle?.review?.revision.tree} blocked={!!block} />
        </section>
      ) : null}
    </div>
  );
}
