import { type ApplicationCommandHandler, createBuilder } from "@hiyocord/discord-interaction-client";
import { MessageFlags } from 'discord-api-types/v10';

export default {
  name: "sample",
  description: "サービスが動いていることを確かめます",
  guildIds: [],
  handle: async c => {
    return createBuilder(c)
      .reply()
      .content("サービスは正常に動いています。")
      .flags(MessageFlags.Ephemeral)
      .build();
  }
} satisfies ApplicationCommandHandler;

