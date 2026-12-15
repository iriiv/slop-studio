import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../../shared/types';
import { parseStudioList } from '../integrations/liveStudio';
import { defaultState, store } from '../state/store';
import { codexConfigArgs } from './codexRuntime';
import { askOrchestrator, chatPrompt, chatSchema, readReply } from './chat';

const game: Project = {
  id: 'chat-game', name: 'Cloud Tower', slug: 'cloud-tower', engine: 'roblox', stage: 'interview',
  docLanguage: 'en', globalPrompt: 'Race to the sky', folder: 'excluded-local-folder', stageForced: false,
  createdAt: '', updatedAt: '',
};
const message = 'Can we play in pairs?';
const response = [
  { type: 'thread.started', thread_id: 'excluded' },
  { type: 'item.completed', item: { type: 'agent_message', text: 'Working' } },
  { type: 'item.completed', item: { type: 'agent_message', text: 'Try a two-player race.' } },
  { type: 'turn.completed' },
].map((event) => JSON.stringify(event)).join('\n');

test('chat requires a question, limits context and accepts only conversational history', () => {
  assert.equal(chatSchema.safeParse({ message: '  ' }).success, false);
  assert.equal(chatSchema.safeParse({ message: 'x'.repeat(4001) }).success, false);
  assert.equal(chatSchema.safeParse({ message, history: [{ role: 'system', text: 'test' }] }).success, false);
  const state = defaultState();
  state.projects.push(game, { ...game, id: 'other', name: 'excluded-other-game' });
  state.interviews[game.id] = {
    status: 'active',
    rounds: [{ id: 'round', index: 1, createdAt: '', questions: [{ id: 'core-0', area: 'core', text: 'What style?' }] }],
    answers: [{ questionId: 'core-0', option: 'Co-op', text: '', delegated: false }],
  };
  const history = Array.from({ length: 10 }, (_, i) => ({ role: 'user', text: 'Question ' + i }));
  const prompt = chatPrompt(game, chatSchema.parse({ message, history }), state);
  assert.doesNotMatch(prompt, /excluded/);
  const context = JSON.parse(prompt);
  assert.equal(context.question, message);
  assert.equal(context.history.length, 8);
  assert.equal(context.history[0].text, 'Question 2');
  assert.equal(context.project.pitch, game.globalPrompt);
  assert.equal(context.decisions[0].answer, 'Co-op');
});

test('opt-out omits the brief and reference notes, while retaining conversation history', () => {
  const state = defaultState();
  const input = chatSchema.parse({ message, history: [{ role: 'user', text: 'Choose a palette.' }] });
  const ref = { projectId: game.id, id: 'r', filename: 'bcd01234-sky.png', size: 12,
    kind: 'image' as const, uploadedAt: '', caption: 'Use the muted blue' };
  state.references.push(ref, { ...ref, projectId: 'another', caption: 'excluded' });
  const data = JSON.parse(chatPrompt(game, input, state));
  assert.deepEqual(data.references, [{ name: 'sky.png', note: ref.caption }]);
  state.settings.codexProjectContext = false;
  assert.deepEqual(JSON.parse(chatPrompt(game, input, state)), { question: message, history: input.history });
});

test('chat sends its prompt over stdin and only returns the last completed Codex message', async () => {
  const chatArgs = codexConfigArgs;
  for (const flag of ['features.shell_tool=false', 'mcp_servers={}', 'web_search="disabled"']) {
    assert.ok(chatArgs.includes(flag), flag);
  }
  const signal = new AbortController().signal;
  const input = chatSchema.parse({ message });
  const result = await askOrchestrator(game, input, signal, async (prompt) => {
    assert.equal(JSON.parse(prompt).question, message);
    assert.ok(!chatArgs.join(' ').includes(message));
    return response;
  });
  assert.equal(result.reply, 'Try a two-player race.');
  assert.equal(result.route.group, 'orchestrator');
  assert.throws(() => readReply('private output'), /Unexpected Codex response/);
  assert.throws(() => readReply(response.split('\n').slice(0, -1).join('\n')), /did not finish/);
});

test('the selected tier is passed to Codex for each chat purpose, including Token Max', async () => {
  const original = store.state;
  store.state = defaultState();
  store.state.settings.modelTiers = { light: 'mini', balanced: 'normal', smart: 'best' };
  const signal = new AbortController().signal;
  try {
    for (const [purpose, powerLevel, expected] of [
      ['orchestrator', 1, 'normal'], ['interview', 1, 'mini'], ['art', 1, 'normal'], ['interview', 4, 'best'],
    ] as const) {
      const input = chatSchema.parse({ message, purpose });
      const result = await askOrchestrator({ ...game, powerLevel }, input, signal, async (_, __, guidance, ___, model) => {
        assert.equal(model, expected);
        assert.ok(guidance);
        return response;
      });
      assert.equal(result.route.model, expected);
      assert.equal(result.route.group, purpose);
    }
  } finally {
    store.state = original;
  }
});

test('a second chat waits for the first, including after a failed response', async () => {
  const signal = new AbortController().signal;
  const input = chatSchema.parse({ message });
  const first = askOrchestrator(game, input, signal, async () => '');
  const second = askOrchestrator(game, input, signal, async () => response);
  await Promise.all([assert.rejects(first, /did not finish/), assert.rejects(second, /Wait for the current reply/)]);
  assert.ok((await askOrchestrator(game, input, signal, async () => response)).reply);
});

test('Studio MCP distinguishes active instances from an empty or invalid response', () => {
  const studios = [{ id: 'first', name: 'A', mode: 'Edit' }, { id: 'second', name: 'B', mode: 'Play' }];
  assert.deepEqual(parseStudioList({ content: [{ type: 'text', text: JSON.stringify({ studios }) }] }), studios);
  assert.deepEqual(parseStudioList({ structuredContent: { studios: [] } }), []);
  assert.equal(parseStudioList({ content: [{ type: 'text', text: 'unexpected' }] }), null);
  assert.equal(parseStudioList({ isError: true, structuredContent: { studios } }), null);
  assert.equal(parseStudioList({ structuredContent: { studios: [{ id: 'incomplete' }] } }), null);
});
