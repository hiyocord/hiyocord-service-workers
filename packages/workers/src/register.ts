import { SimpleInteractionHandlerRegistry, SimpleInteractionHandlerResolver } from '@hiyocord/discord-interaction-client';
import sample from './sample';
import { InteractionType } from 'discord-api-types/v10';

export const registry = new SimpleInteractionHandlerRegistry();

[
  sample
].forEach(handler => {
  registry.register(InteractionType.ApplicationCommand, handler);
});

export const resolver = new SimpleInteractionHandlerResolver(registry);
