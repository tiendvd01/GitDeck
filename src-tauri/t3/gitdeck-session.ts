import { readFile, realpath } from "node:fs/promises";
import { join } from "node:path";

const briefDirectory = "__GITDECK_BRIEF_DIRECTORY__";
const { workflow, step, agent, title } = T3;

export default workflow(
  "gitdeck-session",
  {
    version: 1,
    payload: Schema.Struct({
      project: Schema.String,
      commit: Schema.String,
      briefFile: Schema.String,
      title: Schema.String,
    }),
  },
  Effect.fn(function* (payload) {
    yield* title(payload.title);
    const brief = yield* step(
      "read-brief",
      { returns: Schema.String },
      Effect.tryPromise(async () => {
        if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.txt$/.test(payload.briefFile)) {
          throw new Error("Invalid GitDeck brief filename");
        }
        const file = join(await realpath(briefDirectory), payload.briefFile);
        if (await realpath(file) !== file) {
          throw new Error("The brief must be a file in the GitDeck input directory");
        }
        return readFile(file, "utf8");
      }),
    );
    const result = yield* agent("session", {
      project: payload.project,
      title: payload.title,
      brief,
      workspace: { type: "worktree", baseRef: payload.commit, startFromOrigin: false },
      runtimeMode: "approval-required",
    });
    return result.thread;
  }),
);
