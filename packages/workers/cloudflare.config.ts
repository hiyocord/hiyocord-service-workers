import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "hiyocord-service-sample",
    entrypoint,
    compatibilityDate: "2026-08-20",
    // global_fetch_strictly_public: 同じアカウントのworkers.devにあるnexusを呼び出すために必要
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    observability: { enabled: true },
    env: {
      // 動作確認で、応答したバージョンを判別するために使う
      CF_VERSION_METADATA: bindings.versionMetadata(),
    },
  },
});
