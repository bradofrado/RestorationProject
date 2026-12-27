import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getMetadata } from '~/app/.well-known/oauth-protected-resource/mcp/route';
import { OPTIONS } from '~/app/mcp/route';
import { prisma } from '~/server/db';
import { readChanges, readStoredValues } from '../fixtures/changes';
import { seedEvent, seedTopic } from '../fixtures/events';
import { createUser, getClerkId } from '../fixtures/users';
import { TEST_ENV } from '../support/env';
import { fakeClerk } from '../support/fake-clerk';
import { askMcp, callTool, claudeFor, sendMcp } from '../support/mcp';
import { createToken, foreignKeys } from '../support/tokens';

afterEach(() => vi.unstubAllEnvs());

const admin = getClerkId('admin');

const TOOLS = [
  'search_events',
  'get_events',
  'list_topics',
  'add_events',
  'update_events',
  'delete_events',
  'list_changes',
  'withdraw_suggestion',
  'undo_change',
];

/** Input that every tool accepts, for an event and topic that exist */
const createInputs = async (): Promise<Record<string, object>> => {
  const topic = await seedTopic();
  const event = await seedEvent({ topicIds: [topic.id] });
  const suggestion = await prisma.change.create({
    data: {
      status: 'PENDING',
      via: 'MCP',
      action: 'event.create',
      summary: 'added the event “A”',
      authorId: 'test-admin',
      authorName: 'Test admin',
    },
  });
  const applied = await claudeFor('admin').ask('update_events', {
    events: [{ id: event.id, version: 0, subcategory: 'Plates' }],
    reason: 'To have something to undo',
  });
  return {
    search_events: {},
    get_events: { ids: [event.id] },
    list_topics: {},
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
      events: [{ id: event.id, version: 2, subcategory: 'Hill' }],
      reason: 'More exact',
    },
    delete_events: { ids: [event.id], reason: 'Not needed' },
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
  }
  const list = async () =>
    (await askMcp<{ tools: ListedTool[] }>(createToken(admin), 'tools/list'))
      .tools;

  test('has the nine tools, with hints', async () => {
    const tools = await list();
    expect(tools.map(({ name }) => name).sort()).toEqual([...TOOLS].sort());
    const withHint = (hint: 'readOnlyHint' | 'destructiveHint') =>
      tools.filter((x) => x.annotations[hint]).map(({ name }) => name);
    expect(withHint('readOnlyHint').sort()).toEqual([
      'get_events',
      'list_changes',
      'list_topics',
      'search_events',
    ]);
    expect(withHint('destructiveHint').sort()).toEqual([
      'delete_events',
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
});

test('Claude gets the guide when it connects', async () => {
  const { instructions } = await askMcp<{ instructions: string }>(
    createToken(admin),
    'initialize',
    {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    }
  );
  expect(instructions).toContain('Never write a link or a quote from memory');
});

describe('each role', () => {
  test('an admin can use every tool', async () => {
    const inputs = await createInputs();
    expect(Object.keys(inputs).sort()).toEqual([...TOOLS].sort());
    for (const [name, input] of Object.entries(inputs)) {
      expect(await claudeFor('admin').call(name, input), name).toHaveProperty(
        'answer'
      );
    }
  });

  test.each(['user', 'edit'] as const)(
    'the role %s is refused by every tool, and nothing is written',
    async (role) => {
      const inputs = await createInputs();
      const before = [await readStoredValues(), await readChanges()];
      for (const [name, input] of Object.entries(inputs)) {
        expect(await claudeFor(role).refusal(name, input), name).toBe(
          'Only admins can use this for now. Nothing was read or changed'
        );
      }
      expect([await readStoredValues(), await readChanges()]).toEqual(before);
    }
  );

  test('lowering a role works on the next call', async () => {
    // The token stays the same, as it does in Claude
    const token = createToken(admin);
    expect(await callTool(token, 'list_topics', {})).toHaveProperty('answer');
    await prisma.user.update({
      where: { id: 'test-admin' },
      data: { role: 'edit' },
    });
    expect(await callTool(token, 'list_topics', {})).toHaveProperty('refusal');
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
    expect(await callTool(token, 'list_topics', {})).toHaveProperty('refusal');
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
