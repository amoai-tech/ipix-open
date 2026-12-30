import assert from "node:assert/strict";
import { validNvidiaEvidence } from "./qa-nvidia-evidence";

const log = await Bun.file(process.argv[2]).text();
const records = log.split("\n").filter((line) => line.startsWith("NVIDIA_QA_EVIDENCE "));
assert.equal(records.length, 1, "Exactly one successful live QA record required");
const revision = Bun.spawnSync(["git", "rev-parse", "HEAD"]);
assert.equal(revision.exitCode, 0);
const core = (await Bun.file(new URL("../../node_modules/@mastra/core/package.json", import.meta.url)).json()).version;
assert.equal(core, "1.91.0");
const lockSha256 = new Bun.CryptoHasher("sha256")
  .update(await Bun.file(new URL("../../bun.lock", import.meta.url)).arrayBuffer())
  .digest("hex");
assert(validNvidiaEvidence(JSON.parse(records[0].slice("NVIDIA_QA_EVIDENCE ".length)), {
  revision: revision.stdout.toString().trim(), core, lockSha256,
}), "NVIDIA release certification mismatch");
console.log("NVIDIA release certification verified");
