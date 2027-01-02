import { SimpleInteractionHandlerRegistry, SimpleInteractionHandlerResolver } from "@hiyocord/discord-interaction-client";
import sample from "./sample";

export const registry = new SimpleInteractionHandlerRegistry();
registry.register(sample);

export const resolver = new SimpleInteractionHandlerResolver(registry);
