import { createBuilder, createSlashCommand } from "@hiyocord/discord-interaction-client";
import { MessageFlags } from "discord-api-types/v10";

export default createSlashCommand("sample", "サービスが動いていることを確かめます").handler(async (c) =>
  createBuilder(c)
    .reply()
    .content("サービスは正常に動いています。")
    .flags(MessageFlags.Ephemeral)
    .build()
);
