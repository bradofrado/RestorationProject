# Integration tests

These send real requests to the site's own route handlers, which use a real Postgres. No server is needed.

```sh
pnpm test:integration                            # starts Postgres in Docker, runs the tests, removes it
INTEGRATION_KEEP_DB=1 pnpm test:integration      # leaves Postgres running on port 55433
INTEGRATION_DB=external pnpm test:integration    # uses a database that is already running, as CI does
```

The suite clears every table before each test. It therefore stops before touching anything if the database is not named `restoration_test`. With `INTEGRATION_DB=external`, set `INTEGRATION_DATABASE_URL` to use another server.

It uses Vitest, with `vitest.integration.config.mts`. The tests in `src/test` use Jest.

## How it works

| Piece                     | What it does                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `support/global-setup.ts` | Starts Postgres, checks its name and applies the migrations in `prisma/migrations`                                  |
| `support/setup.ts`        | Before each test, clears the tables and adds one account for each role. Also replaces Clerk and `next/cache`.       |
| `support/fake-clerk.ts`   | Keeps Clerk users in memory. `asClerkUser(id)` in `client.ts` sends requests as one of them. `ban(id)` bans one.    |
| `support/client.ts`       | `as('edit')` is a tRPC client signed in with that role. `refusal(request)` gives the code and message of a refusal. |
| `fixtures/users.ts`       | `seedEssayPeople(pageId)` adds an `owner`, `editor` and `viewer` of an essay, and an `outsider`, for `as('owner')`. |
| `support/mcp.ts`          | `claudeFor('admin')` calls tools through `/mcp`, as Claude does for someone with that role.                         |
| `support/tokens.ts`       | Signs access tokens with a made-up key. Clerk's own code checks them, without the network.                          |
| `support/revalidated.ts`  | The pages that were revalidated since the test started                                                              |
| `fixtures/`               | Functions that insert data straight into the database, and read it back                                             |

## Adding tests

Put them in `<feature>/<name>.int.test.ts`. Set up data with fixtures, act through the API, and check both the answer and the database. Cover:

- what should happen, for each role that may do it
- who is refused and with which message, including someone signed out
- that a refusal writes nothing
