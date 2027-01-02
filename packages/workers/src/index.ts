import { Hono } from "hono";
import { nexusVerifyMiddleware } from "@hiyocord/hiyocord-nexus-core";
import { fetchHandler } from '@hiyocord/discord-interaction-client';
import { resolver } from "./register";

interface Env {
  NEXUS_PUBLIC_KEY?: string;
  CF_VERSION_METADATA?: { id: string };
}

const handler = fetchHandler(resolver);
const app = new Hono<{ Bindings: Env }>();

// updaterが新しい版に切り替える前に呼び出す。必要な設定が増えたら、ここで確かめる
app.get("/health", (c) => {
  const ok = Boolean(c.env.NEXUS_PUBLIC_KEY);
  return c.json({ ok, version_id: c.env.CF_VERSION_METADATA?.id }, ok ? 200 : 503);
});

app.use("/interactions", nexusVerifyMiddleware)
app.post("/interactions", (c) => handler.fetch(c.req.raw, c.env, c.executionCtx))

export default app
