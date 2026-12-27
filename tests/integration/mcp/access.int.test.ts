import { existsSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getMetadata } from '~/app/.well-known/oauth-protected-resource/mcp/route';
import { OPTIONS } from '~/app/mcp/route';
import { prisma } from '~/server/db';
import { type UserRole } from '~/utils/types/auth';
import { readChanges, readStoredValues } from '../fixtures/changes';
import { seedEssay } from '../fixtures/essays';
import { readEvent, seedEvent, seedTopic } from '../fixtures/events';
import { createUser, getClerkId, ROLES } from '../fixtures/users';
import { TEST_ENV } from '../support/env';
import { fakeClerk } from '../support/fake-clerk';
import { askMcp, callTool, claudeFor, sendMcp } from '../support/mcp';
import { revalidated } from '../support/revalidated';
import { createToken, foreignKeys } from '../support/tokens';

afterEach(() => vi.unstubAllEnvs());

const admin = getClerkId('admin');

const TOOLS = [
  'search_events',
  'get_events',
  'list_topics',
  'create_topic',
  'add_events',
  'update_events',
  'delete_events',
  'list_changes',
  'withdraw_suggestion',
  'undo_change',
  'list_essays',
  'get_essay',
  'create_essay',
  'edit_essay',
  'send_feedback',
];

/** Input that every tool accepts, for an event and topic that exist */
const createInputs = async (
  role: UserRole = 'admin'
): Promise<Record<string, object>> => {
  const topic = await seedTopic();
  const event = await seedEvent({ topicIds: [topic.id] });
  const essay = await seedEssay();
  const suggestion = await prisma.change.create({
    data: {
      status: 'PENDING',
      via: 'MCP',
      action: 'event.create',
      summary: 'added the event “A”',
      authorId: `test-${role}`,
      authorName: `Test ${role}`,
    },
  });
  // People who are not editors have nothing of their own to undo
  const editor = role === 'user' ? 'admin' : role;
  const applied = await claudeFor(editor).ask('update_events', {
    events: [{ id: event.id, version: 0, subcategory: 'Plates' }],
    reason: 'To have something to undo',
  });
  // The undo below comes first, for those who may do it
  const version = role === 'user' ? 1 : 2;
  return {
    search_events: {},
    get_events: { ids: [event.id] },
    list_topics: {},
    create_topic: { name: 'Witnesses', reason: 'No topic fits' },
    add_events: {
      events: [
        {
          date: '1844-06-27',
          text: 'Joseph and Hyrum Smith are killed in Carthage',
          topicIds: [topic.id],
          links: [
            { link: 'https://example.com/carthage', quote: 'A mob came' },
          ],
        },
      ],
      reason: 'It was missing',
    },
    list_changes: {},
    withdraw_suggestion: { changeId: suggestion.id },
    undo_change: { changeId: applied.changeId, confirm: true },
    update_events: {
      events: [{ id: event.id, version, subcategory: 'Hill' }],
      reason: 'More exact',
    },
    delete_events: { ids: [event.id], reason: 'Not needed' },
    list_essays: {},
    get_essay: { essayId: essay.id },
    create_essay: {
      title: 'New',
      description: '',
      address: 'new',
      reason: 'It was missing',
    },
    edit_essay: {
      essayId: essay.id,
      revision: 0,
      changes: [{ op: 'delete', id: 'a' }],
      reason: 'Not needed',
    },
    send_feedback: {
      kind: 'suggestion',
      goal: 'Add an event',
      detail: 'The review takes too long',
      blocked: false,
    },
  };
};

describe('tools/list', () => {
  interface ListedTool {
    name: string;
    description: string;
    annotations: { readOnlyHint: boolean; destructiveHint?: boolean };
    inputSchema: JsonSchema;
  }
  interface JsonSchema {
    description?: string;
    properties?: Record<string, JsonSchema>;
    items?: JsonSchema;
    anyOf?: JsonSchema[];
    oneOf?: JsonSchema[];
  }
  const list = async () =>
    (await askMcp<{ tools: ListedTool[] }>(createToken(admin), 'tools/list'))
      .tools;

  test('has every tool, with hints', async () => {
    const tools = await list();
    expect(tools.map(({ name }) => name).sort()).toEqual([...TOOLS].sort());
    const withHint = (hint: 'readOnlyHint' | 'destructiveHint') =>
      tools.filter((x) => x.annotations[hint]).map(({ name }) => name);
    expect(withHint('readOnlyHint').sort()).toEqual([
      'get_essay',
      'get_events',
      'list_changes',
      'list_essays',
      'list_topics',
      'search_events',
    ]);
    expect(withHint('destructiveHint').sort()).toEqual([
      'delete_events',
      'edit_essay',
      'undo_change',
      'update_events',
      'withdraw_suggestion',
    ]);
  });

  test('describes every field', async () => {
    const findUndescribed = (schema: JsonSchema, path: string): string[] => [
      ...Object.entries(schema.properties ?? {}).flatMap(([name, field]) => [
        ...(field.description ? [] : [`${path}.${name}`]),
        ...findUndescribed(field, `${path}.${name}`),
      ]),
      ...(schema.items ? findUndescribed(schema.items, `${path}[]`) : []),
      ...[...(schema.anyOf ?? []), ...(schema.oneOf ?? [])].flatMap((option) =>
        findUndescribed(option, path)
      ),
    ];
    const tools = await list();
    expect(
      tools.flatMap(({ name, inputSchema }) =>
        findUndescribed(inputSchema, name)
      )
    ).toEqual([]);
    const add = tools.find(({ name }) => name === 'add_events');
    const fields = add?.inputSchema.properties?.events?.items?.properties;
    expect(fields?.links?.items?.properties?.quote?.description).toContain(
      'copied exactly'
    );
  });

  test('asks for original sources where links are written', async () => {
    const tools = await list();
    for (const name of ['add_events', 'update_events']) {
      const tool = tools.find((x) => x.name === name);
      expect(tool?.description).toContain('Look first for the original source');
      expect(tool?.description).toContain(
        'only when no original can be found, and say so in the note'
      );
      const { links } =
        tool?.inputSchema.properties?.events?.items?.properties ?? {};
      expect(links?.items?.properties?.note?.description).toContain(
        'secondary site'
      );
    }
  });
});

test('Claude gets the guide and the icons when it connects', async () => {
  const { instructions, serverInfo } = await askMcp<{
    instructions: string;
    serverInfo: { name: string; icons: { src: string }[] };
  }>(createToken(admin), 'initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  });
  expect(instructions).toContain('Never write a link or a quote from memory');
  expect(instructions).toContain('Look for the original first');
  expect(instructions).toContain(
    'Use a secondary site only when you cannot find the original, and say so in the note'
  );
  expect(instructions).toContain('Call send_feedback, once for each issue');
  expect(serverInfo.name).toBe('witnesses-of-the-restoration');
  const paths = serverInfo.icons.map(({ src }) => {
    const { origin, pathname } = new URL(src);
    expect(origin).toBe(new URL(TEST_ENV.MCP_RESOURCE_URL).origin);
    return pathname;
  });
  expect(paths).toEqual(['/apple-icon.png', '/icon.svg']);
  // Next.js serves these files at the same path
  for (const path of paths) expect(existsSync(`src/app${path}`)).toBe(true);
});

describe('each role', () => {
  test.each(['edit', 'admin'] as const)(
    '%s can use every tool',
    async (role) => {
      const inputs = await createInputs(role);
      expect(Object.keys(inputs).sort()).toEqual([...TOOLS].sort());
      for (const [name, input] of Object.entries(inputs)) {
        expect(await claudeFor(role).call(name, input), name).toHaveProperty(
          'answer'
        );
      }
    }
  );

  test('a user can use every tool for events but undo and create_topic, and changes no event', async () => {
    const inputs = await createInputs('user');
    const before = await readStoredValues();
    revalidated.clear();
    const { undo_change: undo, create_topic: topic, ...others } = inputs;
    // These depend on the essay, and are tested in essays.int.test.ts
    for (const name of ['get_essay', 'create_essay', 'edit_essay']) {
      delete others[name];
    }
    const { call, refusal } = claudeFor('user');
    for (const [name, input] of Object.entries(others)) {
      expect(await call(name, input), name).toHaveProperty('answer');
    }
    const changes = await readChanges();
    for (const confirm of [true, false]) {
      expect(await refusal('undo_change', { ...undo, confirm })).toBe(
        'Only editors and admins can do this'
      );
    }
    expect(await refusal('create_topic', topic)).toBe(
      'Only editors and admins can do this'
    );
    expect(await readChanges()).toEqual(changes);
    expect(await readStoredValues()).toEqual(before);
    expect(revalidated.size).toBe(0);
  });

  test.each(ROLES)(
    'a ban of the role %s works on the next call',
    async (role) => {
      // Clerk's tokens stay valid for a day, so the site has to ask about a ban
      const inputs = await createInputs(role);
      const token = createToken(getClerkId(role));
      expect(await callTool(token, 'list_topics', {})).toHaveProperty('answer');
      fakeClerk.ban(getClerkId(role));
      const before = [await readStoredValues(), await readChanges()];
      for (const [name, input] of Object.entries(inputs)) {
        expect(await callTool(token, name, input), name).toEqual({
          refusal: 'This account was blocked. Contact the site owner.',
        });
      }
      expect([await readStoredValues(), await readChanges()]).toEqual(before);
    }
  );

  test('lowering a role works on the next call', async () => {
    // The token stays the same, as it does in Claude
    const token = createToken(admin);
    const { id } = await seedEvent();
    const change = (version: number) =>
      callTool(token, 'update_events', {
        events: [{ id, version, subcategory: `Hill ${version}` }],
        reason: 'More exact',
      });
    expect(await change(0)).toMatchObject({ answer: { status: 'applied' } });
    await prisma.user.update({
      where: { id: 'test-admin' },
      data: { role: 'user' },
    });
    expect(await change(1)).toMatchObject({
      answer: { status: 'sent_for_review' },
    });
    expect((await readEvent(id)).subcategory).toBe('Hill 0');
  });
});

describe('tokens', () => {
  const refuse = async (token: string | null, name = 'list_topics') => {
    const inputs = await createInputs();
    const before = [await readStoredValues(), await readChanges()];
    const response = await sendMcp(token, 'tools/call', {
      name,
      arguments: inputs[name],
    });
    expect([await readStoredValues(), await readChanges()]).toEqual(before);
    return response;
  };

  test.each(TOOLS)('%s needs a token', async (name) => {
    const response = await refuse(null, name);
    expect(response.status).toBe(401);
    // This is what makes Claude show its sign-in
    expect(response.headers.get('WWW-Authenticate')).toContain(
      'resource_metadata="https://witnesses.test/.well-known/oauth-protected-resource/mcp"'
    );
    expect(response.headers.get('Access-Control-Expose-Headers')).toBe(
      'WWW-Authenticate'
    );
  });

  test.each([
    ['expired', () => createToken(admin, { expiresIn: -60 })],
    [
      'for another site',
      () => createToken(admin, { audience: 'https://other.example/mcp' }),
    ],
    ['without an audience', () => createToken(admin, { audience: null })],
    [
      'signed by someone else',
      () => createToken(admin, { key: foreignKeys.privateKey }),
    ],
    ['not a token', () => 'nonsense'],
  ])('refuses a token that is %s', async (_, create) => {
    const response = await refuse(create(), 'add_events');
    expect(response.status).toBe(401);
    expect(response.headers.get('WWW-Authenticate')).toContain('invalid_token');
  });

  test('refuses a token without the needed scope', async () => {
    const response = await refuse(createToken(admin, { scope: 'email' }));
    expect(response.status).toBe(403);
  });

  test('listing the tools needs a token too', async () => {
    expect((await sendMcp(null, 'tools/list')).status).toBe(401);
  });
});

describe('someone who never signed in on the website', () => {
  const connect = (emails: { address: string; isVerified: boolean }[]) => {
    const { id } = fakeClerk.addUser({ fullName: 'New person', emails });
    return createToken(id);
  };

  test('gets an account, with the role user', async () => {
    const token = connect([{ address: 'new@example.com', isVerified: true }]);
    expect(await callTool(token, 'list_topics', {})).toHaveProperty('answer');
    expect(
      await prisma.user.findUnique({ where: { email: 'new@example.com' } })
    ).toMatchObject({ role: 'user', name: 'New person' });
  });

  test('cannot take over an admin account with its email', async () => {
    const { email } = createUser('admin');
    await prisma.user.update({ where: { email }, data: { clerkId: null } });
    const token = connect([{ address: email, isVerified: true }]);
    expect((await callTool(token, 'list_topics', {})).refusal).toContain(
      'belongs to an editor or admin account'
    );
    expect(await prisma.user.findUnique({ where: { email } })).toMatchObject({
      clerkId: null,
    });
  });
});

describe('the sign-in metadata', () => {
  const request = () =>
    new Request(
      'https://witnesses.test/.well-known/oauth-protected-resource/mcp'
    );

  test('names this address and Clerk', async () => {
    vi.stubEnv(
      'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
      `pk_test_${btoa('clerk.witnesses.test$')}`
    );
    const response = getMetadata(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      resource: TEST_ENV.MCP_RESOURCE_URL,
      authorization_servers: ['https://clerk.witnesses.test'],
      scopes_supported: ['profile'],
    });
  });
});

test('answers the question that browsers ask first', () => {
  const response = OPTIONS();
  expect(response.status).toBe(204);
  expect(response.headers.get('Access-Control-Allow-Headers')).toContain(
    'Authorization'
  );
});

test('is off without an address', async () => {
  vi.resetModules();
  vi.stubEnv('MCP_RESOURCE_URL', '');
  const { POST } = await import('~/app/mcp/route');
  const { GET } = await import(
    '~/app/.well-known/oauth-protected-resource/mcp/route'
  );
  const request = () => new Request('https://witnesses.test/mcp');
  expect((await POST(request())).status).toBe(503);
  expect(GET(request()).status).toBe(503);
  vi.resetModules();
});
