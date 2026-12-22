import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

async function git(dir: string, ...args: string[]): Promise<string> {
  const { stdout } = await run("git", args, { cwd: dir, maxBuffer: 1024 * 1024 });
  return stdout.trimEnd();
}

export function currentHead(dir: string) {
  return git(dir, "rev-parse", "HEAD");
}

export interface Revision {
  head: string;
  branch: string;
  tree: string;
}

// Only used in the dedicated task worktree. Git stages new files too.
// Reading a tree object fixes the content displayed even if the disk changes.
export async function stageRevision(dir: string): Promise<Revision> {
  await git(dir, "add", "-A");
  return {
    head: await git(dir, "rev-parse", "HEAD"),
    branch: await git(dir, "branch", "--show-current"),
    tree: await git(dir, "write-tree"),
  };
}

export async function reviewDiff(dir: string, revision: Revision): Promise<string> {
  return git(dir, "diff", "--no-color", "--no-ext-diff", "--no-textconv", revision.head, revision.tree);
}

// Never re-stage files on approval. Check the branch, parent, index, unstaged
// files and new paths. An approval must describe the same checked revision.
export async function isCurrent(dir: string, revision: Revision): Promise<boolean> {
  if ((await git(dir, "branch", "--show-current")) !== revision.branch) return false;
  if ((await git(dir, "rev-parse", "HEAD")) !== revision.head) return false;
  if ((await git(dir, "write-tree")) !== revision.tree) return false;
  return !(await git(dir, "status", "--porcelain", "--untracked-files=normal", "--ignore-submodules=none")
    .then(output => output.split("\n").some(line => line.length && line[1] !== " ")));
}

export async function commitReviewed(dir: string, revision: Revision, message: string): Promise<void> {
  if (!await isCurrent(dir, revision)) throw new Error("Patch changed during review.");
  await git(dir, "commit", "-q", "-m", message);
  if ((await git(dir, "rev-parse", "HEAD^{tree}")) !== revision.tree) {
    throw new Error("Commit differs from the reviewed tree. Inspect the local branch and Git hooks.");
  }
}

export async function releaseCleanWorktree(projectDir: string, path: string): Promise<void> {
  await git(projectDir, "worktree", "remove", path);
}
