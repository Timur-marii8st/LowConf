import { DEFAULT_POLICY } from '../../../packages/policy/src/index.ts';
import { createChatGptAdapterForDocument } from '../../../apps/extension/src/adapters/chatgpt';
import { createFixtureAdapter } from '../../../apps/extension/src/adapters/claude';
import { startGate } from '../../../apps/extension/src/gate';
import type { AuditEvent } from '../../../apps/extension/src/ports';
import { createUI } from '../../../apps/extension/src/ui';

const adapter = location.pathname === '/chatgpt'
  ? createChatGptAdapterForDocument(document) : createFixtureAdapter(document);
const events: AuditEvent[] = [];
const gate = startGate({
  adapter,
  ui: createUI(),
  audit: { async record(event) { events.push(event); } },
  policy: DEFAULT_POLICY,
});

Object.defineProperty(window, 'lovconfTestGate', {
  value: Object.freeze({ ...gate, events: () => [...events] }),
});
