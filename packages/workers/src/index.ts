import { Hono, type MiddlewareHandler } from "hono";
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

// hiyocord-nexus-coreはHono 4の型を使っているため、このサービスが使うHono 5の型に合わせる。動作には互換性がある
app.use("/interactions", nexusVerifyMiddleware as unknown as MiddlewareHandler<{ Bindings: Env }>)
app.post("/interactions", (c) => handler.fetch(c.req.raw, c.env, c.executionCtx))

export default app
