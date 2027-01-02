/**
 * 配布用の成果物を実際に動かし、updaterの動作確認とnexusからの操作に応答するか確かめる
 *
 * Usage: node scripts/release/smoke.mjs <成果物のディレクトリ>
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

// Setupには公開URLがないため、updaterと同じようにservice bindingで呼び出す
const CALLER = `export default {
  fetch: (request, env) => (new URL(request.url).pathname === "/setup" ? env.SETUP : env.SERVICE).fetch(request),
};`;

let dev;
let output = "";

/** 先頭の設定のWorkerだけがリクエストを受け付ける */
const start = async (...configs) => {
  const args = configs.flatMap((it) => ["--config", it]);
  dev = spawn("npx", ["wrangler", "dev", ...args, "--ip", "127.0.0.1", "--port", String(PORT)], { detached: true });
  for (const stream of [dev.stdout, dev.stderr]) stream.on("data", (it) => (output += it));
  for (let i = 0; ; i++) {
    if (await request(healthPath).then(() => true, () => false)) break;
    if (i >= 30 || dev.exitCode !== null) throw new Error("起動できない");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
};

/** npxが起動したプロセスもまとめて止め、ポートが空くまで待つ */
const stop = async () => {
  if (!dev?.pid || dev.exitCode !== null) return;
  const closed = new Promise((resolve) => dev.once("close", resolve));
  process.kill(-dev.pid);
  await closed;
};

/** updaterと同じ手順で、healthPathが足りないと応答した値をSetupに作らせる */
const createValues = async (serviceConfig, names) => {
  const caller = join(root, "caller");
  mkdirSync(caller);
  writeFileSync(join(caller, "index.js"), CALLER);
  writeFileSync(join(caller, "wrangler.json"), JSON.stringify({
    name: "smoke-caller", main: "index.js", compatibility_date: worker.compatibility_date,
    services: [{ binding: "SERVICE", service: "smoke" }, { binding: "SETUP", service: "smoke", entrypoint: "Setup" }],
  }));
  await start(join(caller, "wrangler.json"), serviceConfig);

  const health = await request(healthPath);
  const { version_id, missing = [] } = await health.json();
  const unknown = missing.filter((it) => !names.includes(it));
  assert.deepEqual(unknown, [], `${healthPath} が、Setupで作れない値を足りないと応答した`);
  if (missing.length === 0) return {};
  assert.equal(health.status, 503, `値が足りないのに、${healthPath} が ${health.status} を返した`);

  const res = await request("/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ names: missing }) });
  assert.equal(res.status, 200, `Setupが ${res.status} を返した`);
  const { version_id: responded, values } = await res.json();
  assert.equal(responded, version_id, "Setupが自分の版のIDを返さない");
  assert.deepEqual(Object.keys(values).sort(), [...missing].sort(), "Setupが返した値に過不足がある");
  for (const [name, value] of Object.entries(values)) assert.ok(value && typeof value === "string", `Setupが返した ${name} が空か、文字列ではない`);
  return values;
};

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
    ...(worker.assets && { assets: { ...worker.assets, directory: "assets" } }),
    version_metadata: { binding: "CF_VERSION_METADATA" },
    kv_namespaces: worker.bindings.filter((it) => it.type === "kv_namespace").map((it) => ({ binding: it.name, id: it.name })),
    vars: {
      ...Object.fromEntries(inputs.filter((it) => !it.setup).map((it) => [it.name, "dummy"])),
      NEXUS_PUBLIC_KEY: publicKey, NEXUS_URL: "https://nexus.example", HIYOCORD_MANIFEST_ID: "smoke", HIYOCORD_PRIVATE_KEY: privateKey, HIYOCORD_KEY_ALGORITHM: "ed25519",
    },
  };
  const configPath = join(root, "wrangler.json");
  writeFileSync(configPath, JSON.stringify(config));
  const names = inputs.filter((it) => it.setup).map((it) => it.name);
  if (names.length > 0) {
    Object.assign(config.vars, await createValues(configPath, names));
    writeFileSync(configPath, JSON.stringify(config));
    await stop();
  }
  await start(configPath);

  const health = await request(healthPath);
  const { version_id } = await health.json();
  assert.equal(health.status, 200, `${healthPath} が ${health.status} を返した`);
  assert.ok(version_id, `${healthPath} が版のIDを返さない`);

  if (worker.assets) {
    const res = await request("/", { redirect: "manual" });
    assert.equal(res.status, 200, `/ が ${res.status} を返した`);
    assert.equal(await res.text(), readFileSync(join(root, "assets/index.html"), "utf8"), "/ の内容がindex.htmlと一致しない");
  }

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
  await stop();
  rmSync(root, { recursive: true, force: true });
}
