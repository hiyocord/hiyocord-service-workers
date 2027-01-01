/**
 * 配布用の成果物を実際に動かし、updaterの動作確認とnexusからの操作に応答するか確かめる
 *
 * Usage: node scripts/release/smoke.mjs <成果物のディレクトリ>
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAlgorithm, signRequest } from "@hiyocord/hiyocord-nexus-core";

const [dir] = process.argv.slice(2);
if (!dir) throw new Error("Usage: smoke.mjs <dir>");
const { worker, manifest, health_path: healthPath, inputs } = JSON.parse(readFileSync(join(dir, "release.json"), "utf8"));
const root = mkdtempSync(join(tmpdir(), "smoke-"));
const { publicKey, privateKey } = await getAlgorithm("ed25519").generateKeyPair();

const PORT = 8799;
const toUrl = (path) => `http://127.0.0.1:${PORT}${path}`;
const request = (path, init) => fetch(toUrl(path), { ...init, signal: AbortSignal.timeout(10_000) });

let dev;
let output = "";
try {
  execFileSync("tar", ["-xzf", join(dir, "bundle.tar.gz"), "-C", root]);
  const config = {
    name: "smoke",
    main: `worker/${worker.main_module}`,
    no_bundle: true,
    find_additional_modules: true,
    base_dir: "worker",
    rules: [{ type: "ESModule", globs: ["**/*.js"] }],
    compatibility_date: worker.compatibility_date,
    compatibility_flags: worker.compatibility_flags,
    version_metadata: { binding: "CF_VERSION_METADATA" },
    kv_namespaces: worker.bindings.filter((it) => it.type === "kv_namespace").map((it) => ({ binding: it.name, id: it.name })),
    vars: {
      ...Object.fromEntries(inputs.map((it) => [it.name, "dummy"])),
      NEXUS_PUBLIC_KEY: publicKey, NEXUS_URL: "https://nexus.example", HIYOCORD_MANIFEST_ID: "smoke", HIYOCORD_PRIVATE_KEY: privateKey, HIYOCORD_KEY_ALGORITHM: "ed25519",
    },
  };
  writeFileSync(join(root, "wrangler.json"), JSON.stringify(config));
  dev = spawn("npx", ["wrangler", "dev", "--config", join(root, "wrangler.json"), "--ip", "127.0.0.1", "--port", String(PORT)], { detached: true });
  for (const stream of [dev.stdout, dev.stderr]) stream.on("data", (it) => (output += it));
  for (let i = 0; ; i++) {
    if (await request(healthPath).then(() => true, () => false)) break;
    if (i >= 30 || dev.exitCode !== null) throw new Error("起動できない");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  const health = await request(healthPath);
  const { version_id } = await health.json();
  assert.equal(health.status, 200, `${healthPath} が ${health.status} を返した`);
  assert.ok(version_id, `${healthPath} が版のIDを返さない`);

  const interact = async (interaction, sign = true) => {
    const body = JSON.stringify(interaction);
    const headers = { "content-type": "application/json" };
    const path = "/interactions";
    const target = { method: "POST", url: toUrl(path) };
    const signed = sign ? await signRequest("ed25519", privateKey, target, headers, new TextEncoder().encode(body).buffer) : headers;
    return request(path, { method: target.method, headers: signed, body });
  };
  const user = { id: "1", username: "smoke", discriminator: "0", global_name: null, avatar: null };
  const create = (name, guild_id = "1") => ({
    id: "1", application_id: "1", type: 2, token: "x", version: 1, guild_id, channel_id: "1", locale: "ja", entitlements: [],
    member: { user, roles: [], permissions: "0" }, data: { id: "1", name, type: 1, guild_id },
  });
  const commands = [...manifest.application_commands.global, ...manifest.application_commands.guild];
  for (const { name, options, guild_id } of commands) {
    const interaction = create(name, guild_id?.[0]);
    assert.equal((await interact(interaction, false)).status, 401, "署名のない操作を拒否しない");
    // 引数が必要なコマンドは、値を決められないので呼び出さない
    if (options?.some((it) => it.required || it.type <= 2)) continue;
    const res = await interact(interaction);
    const text = await res.text();
    assert.equal(res.status, 200, `/${name} が ${res.status} を返した: ${text}`);
    console.log(`/${name} ${text}`);
  }
  console.log("OK");
} catch (e) {
  console.error(output);
  throw e;
} finally {
  // npxが起動したプロセスもまとめて止める
  if (dev?.pid && dev.exitCode === null) process.kill(-dev.pid);
  rmSync(root, { recursive: true, force: true });
}
