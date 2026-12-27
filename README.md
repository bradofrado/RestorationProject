# Witnesses of the Restoration

[Witnesses of the Restoration](https://witnessesoftherestoration.com) provides a simple timeline of events for the Restoration of the Church of Jesus Christ of Latter-day Saints, all backed by links to primary account sources. It is a way for the actual witnesses of the restoration to tell the story, collected in an easy and, hopefull, unbiased way.

There is lot's of information surrounding the history of the LDS church. Some good and some bad. But if we are truly in search for objective truth, then we cannot shy away from things that make us feel uncomfortable. That's why this site strives to provide that information with the appropriate context and sources for individual study.

## Features

- Horizontal timeline with different Restoration events color coded by different categories
  - Filter and see only certain types of events.
  - Zoom to the next or previous event
  - See a summary of each event/quote with ability to go to a page that gives more details
  - Link to the source of the event
- Pages for each category that compile all the events in one place with more information and quotes
- Create user functionality
- Ability to dynamically edit the pages and timeline event items
  - This is probably the best feature in this app
  - Can create arbitrary pages with headers, paragraphs, timelines that link to timeline categories, and lists--either static or ones that link to timeline categories
  - Can also edit Timeline categories
    - Add timeline items to this category with dates, descriptions, and links
    - Change the color of the category, i.e. the color of the bubble of the timeline items in the main timeline
    - Link the timeline items to a page (described above) so that you can go to the page form the timeline item

## What will I do when I have more time?

- Right now you have to be an admin to edit the pages, but I want to add "open source" functionality: any user with an account can contribute to the page and timeline item creation that can be approved or rejected by admins
- Add more settings options to the edit pages: edit color of text, font size, margin, etc.
- Migrate the site to Vercel and PostGres--Right now the site is hosted on aws with a local sqlite file, but it would be a lot easier to deploy to vercel, pointing to an external PostGres or MySql database

## Development

If you want to contribute to this probject, here is some info about the development of the site.

### **Getting started**

You need Node 26, [pnpm](https://pnpm.io/installation) (`npm install -g pnpm@10`) and [Docker](https://docs.docker.com/get-started/get-docker/).

```sh
pnpm install
cp .env.example .env     # if you do not have a .env yet
pnpm prisma generate
pnpm compose             # starts Postgres, migrates it and adds sample data
pnpm dev
```

To use the editor, see [Signing in](#signing-in).

- `pnpm compose` keeps your data: it applies new migrations, and only adds the sample data to an empty database.
- `pnpm compose:reset` **deletes the local database** and starts again from the sample data.
- If something looks wrong, run `docker compose -f devops/docker-compose.yml logs migrate seed`.

The sample data is in `prisma/seed.sql`. Its timeline events are real, but the essays are short samples and the map positions are made up.

### **Signing in**

[Clerk](https://clerk.com) checks who someone is. What they may do is the `role` in our own `User` table, never in Clerk. `getViewer()` in `src/server/auth.ts` puts the two together on every request, and `src/server/accounts.ts` decides which account someone gets the first time they sign in. Admins change roles at `/edit/people`.

`pnpm dev` works without any Clerk keys: Clerk then makes a temporary development instance and keeps its keys in `.clerk/`. To use the sample accounts, or your own instance:

1. Put `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in `.env`. They come from the Clerk dashboard, from `.clerk/`, or from `npx clerk@latest init --accountless` in an empty Next.js project, which needs no Clerk account.
2. Run `pnpm users:import` to see what it would do, then `pnpm users:import --write`.
3. Sign in at <http://localhost:3000/login> with the password `witnesses-sample-only` and one of these. If Clerk asks for a code, it is `424242`.

| Email                           | Role    |
| ------------------------------- | ------- |
| `admin+clerk_test@example.com`  | `admin` |
| `editor+clerk_test@example.com` | `edit`  |
| `user+clerk_test@example.com`   | `user`  |

The sample data is only added to an empty database, so an older local database still has `editor@example.com`, whose password Clerk refuses. `pnpm compose:reset` replaces it.

**Moving the real accounts.** Do this before the release goes live. Put the production `DATABASE_URL` and `CLERK_SECRET_KEY` in `.env.prod`, which git ignores. `withenv-prod` runs any command with that file instead of `.env`:

```sh
pnpm users:import                             # .env: a Clerk development instance
pnpm withenv-prod pnpm users:import           # .env.prod: only prints what it would do
pnpm withenv-prod pnpm users:import --write   # .env.prod: creates the users
```

The first lines it prints name the database and the kind of Clerk instance, so check them. A variable that is missing from `.env.prod` still comes from `.env`. Try a development instance first, which allows 100 users.

- The import asks about each editor and admin account. The old site never verified emails, so check that each one belongs to the right person.
- Clerk refuses passwords that were found in a breach, even for imported accounts, and asks for a reset by email instead. That is a setting in the Clerk dashboard.
- It can run again, and skips accounts that are already in Clerk. Run it once more right before the switch, for people who signed up in between.
- Someone who signs in with the email of an editor or admin that was not imported is refused, and told to contact the owner.

### **Who can open an essay**

Everyone reads what is published. The draft, its history and its preview are only for admins and the people of that essay:

| Role   | Can                                                                              |
| ------ | -------------------------------------------------------------------------------- |
| Viewer | Read the draft and its history                                                   |
| Editor | Also change the draft and upload images                                          |
| Owner  | Also publish, change the details, delete the essay, and invite and remove people |

Whoever creates an essay owns it. Owners invite others with a link, under **People who can open this essay** in the editor. A link works once, for 14 days, for someone whose verified email was invited. The site sends no emails. `essayAccess` in `src/server/services/essay-access.ts` decides all of this.

### **Claude (MCP server)**

Anyone with an account can connect Claude to `/mcp` to find, add, change and delete timeline events, and to read, create and edit the drafts of essays that they have access to. Editors and admins can also create topics. No tool can publish an essay. Claude can also report what the tools could not do, which admins read at `/edit/feedback`. What editors and admins change on the timeline is live right away. What anyone else sends is a suggestion, which readers cannot see until an admin approves it at `/edit/review`. The code is in `src/server/mcp`: the tools call the same services as the website, and `guide.ts` is what Claude is told about the site. Everything it changes is in the history at `/edit/history`, and can be undone there.

It is off until `MCP_RESOURCE_URL` is set to the exact address that people connect to, such as `https://witnessesoftherestoration.com/mcp`. Clerk only accepts tokens that were issued for that address. In the Clerk dashboard:

1. Add the MCP server with the same address.
2. Allow public clients (Client ID Metadata Documents).
3. Turn on **Include Audience**. Without it, every token is refused.

Then add the address as a custom connector in Claude, or run `claude mcp add --transport http witnesses https://witnessesoftherestoration.com/mcp` and sign in with `/mcp` in Claude Code. The public page `/contribute` shows visitors how to connect Claude or ChatGPT.

To try it locally, set `MCP_RESOURCE_URL="http://localhost:3000/mcp"` and use Claude Code, because Claude on the web cannot reach your computer.

To stop someone, ban them in Clerk. Every call to `/mcp` asks Clerk whether the person is banned, because a token that Claude already has stays valid for up to a day.

### **Stack**

This app was made using the [T3 Stack](https://create.t3.gg/) (Next.js typescript, tailwind css, TRPC, and prisma sqlite).
It is essentially all typescript--front end and back end. This stack really prides itself on typesafety, so everything from the front end Next.js framework to the sql database is type safe.

### **Folder structure**

Most everything useful is inside of src.

src  
|  
|\_pages -> Where all of the routes live. Each file name is a different route  
|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;(ex. [witnessesoftherestoration/timeline](https://witnessesoftherestoration.com/timeline) pulls from pages/timeline.tsx).  
|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;For dynamic routes, you put the name in brackets (like \[eventId.tsx\]). Then in the component, you use `useRouter()` to obtain the  
|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;route name (under `router.query.eventId` in this case)  
|  
|\_server -> This is the back end trpc code lies  
|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;|  
|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;|\_api  
|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;|  
|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;\_routers -> This is where a new end point will occur. See [TRPC](#trpc) for more info  
|  
|\_styles -> New styles will go in global.css. But this actually rarely should need to happen. See [Tailwind CSS](#tailwind-css) below  
|  
|\_test -> All of the test files will go in here. The testing framework is [Jest](#testing-with-jest)  
|  
|\_utils  
&nbsp;&nbsp;&nbsp;|  
&nbsp;&nbsp;&nbsp;|\_components -> This is where all of the React components go  
&nbsp;&nbsp;&nbsp;|  
&nbsp;&nbsp;&nbsp;|\_services -> This app tries to follow a separation of concerns, which means that React components should just be in charge of UI logic and  
&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;any other model or server logic (api calls) should reside in custom hooks, which are defined in this folder  
&nbsp;&nbsp;&nbsp;|  
&nbsp;&nbsp;&nbsp;|\_types -> Here are all of the type definitions. See [Types](#types) below  
&nbsp;&nbsp;&nbsp;|  
&nbsp;&nbsp;&nbsp;|\_util.ts -> Any util function that is resused can exist here. As we get more of them, it might make sense to make a folder with  
&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;different files

### **Types**

Like stated above, everything is type safe. Moreover, the whole app shares the same types. With prisma, it makes the most sense to make the database schema the single source of truth for the model classes. This means that most types defined in /src/utils/types are derived from the prisma types that are generated from the databases schemas. You can see this being done through the `satisfies` keyword. Essentially, the types are set up so that whenever a database schema changes in schema.prisma, the compiler will notify of the types in this folder that need to be updated.

Another thing that is defined in these type files is schema validation using [zod](https://zod.dev/). Going off above, the schema validation is based on the prisma types (using the `satisifies` keyword) and the actual types are then inferred from the schema validation. That way, there is truly one source of truth for the types and validation, making things really easy to maintain and change. It actually is pretty cool. If you look at commit `9931477`, I had to update the database schema a bit, and almost all of the changes you see was just me fixing compiler errors. This essentially got rid of any potential bugs that could have arised from this database schema change.

### **Next.js/React with Typescript**

Next.js is a React framework that allows for server side rendering. So knowing React is most of the battle. But adding typescript to the mix does complicate things a bit. Essentially, each component with props needs a type declaration. Just look through /src/utils/components at some components and see how this is done. I usually use the `type` keyword, but you can you `interface` too. I also like using functional components because that is usually the standard.

**Hooks**

Most hooks like `useState` and `useRef` take a type parameter.

- `useState`: The caveat with the type parameter here is that if you do not want the state object to have an undefined state, you must provide a default value
- `useRef`: Put the type of whatever html element will be using the ref and set the default value to null. For example, if the ref will be put on a `div`, then declare like this: `const ref = useRef<HTMLDivElement>(null)`

**Polymorphic components**

Some components have `as` for a property. This allows the component's outer wrapper to be any component--button, div, or another custom component. To implement this, define your props like normal, then but then in this template: `type TextProps<C extends React.ElementType> = PolymorphicComponentProps<C, ButtonProps>` where `ButtonProps` is the props you just defined. Then make `TextProps` the props for your compoent, now it has an "as" property that is polymophic. Just make sure and declare a `const Component = as` inside because variable components must have a capital name.

### **Tailwind CSS**

The styling is all done through [tailwind](https://tailwindui.com/). This is a utility first framework which means that most of the styling can be done using the tailwind css utility classes and there really is no need to create css classes in /src/styles/global.css. The only reason that file has classes in it is because I designed the timeline before I started using tailwind. So don't make any new css classes! The documenation is pretty good at explaining all of the use cases if you just search for what you need.

### **Trpc**

The back end is implented with the [Trpc](https://trpc.io/) framework (still typescript). This essentially allows the routes to be used as functions. This way, type saftey is preserved when making api calls to and from the server.

All of the routes will have their own files in /src/server/api/routers. If you need a new router, then just look at the format of an existing one. Some highlights:

- The name of the route is a property of an object in `createTRPCRouter`. You have to define the access level of the route (`publicProcedure` for public routes, `protectedProcedure` for users that are logged in, and `criticalProcedure` for users that are admins) then if it takes an input, pass in a schema validator (defined in /src/utils/types), then either query or mutation. If it is a GET request, use query. If it is a POST or anything else, use mutation.
- Changes to events, topics and essays go through `src/server/services`, which check who may make them. The router only checks the input, calls a service and revalidates pages.
- Once you get to query or mutation, the properties `input` and `ctx` are passed in as parameters. `input` is just the input that is defined using the schema validator, and `ctx` is an object that has the person who is signed in (`ctx.viewer`) and the prisma db object to do database operations on.

### **Prisma**

[Prisma](https://www.prisma.io/) is just an adapter between the database and the typescript allowing the database to essentially have types. You define the database type and schema in /prisma/schema.prisma. When you make an update to a schema, run `pnpm prisma db push` for the database to see those changes. Then run `pnpm prisma generate` to update the typescript files for this schema. You can run `pnpm prisma studio` to run a local server on port 5555 that allows you to inspect the elements of the database.

Prisma does database joins on its own, but it requires some setup. If you need to join two tables, you need one schema (A) to have a field whose type is another schema (B). Then, in schema B, you need two fields: one of type schema A and another that is the same type as the primary key of schema A. The field with type schema A needs to have this tag `@relation(fields: [pageId], references: [id]` where pageId is the field of the primary key of schema A and id is the actual primary key of schema A. You can go look at examples in schema.prisma if that doesn't make sense :)

### **Testing with Jest**

The testing is done in [Jest](https://jestjs.io/). Go ahead and look at the docs and examples of testing already implemented for info. Ideally any new functionality will have an associated test with it.

`pnpm test:integration` sends requests to the API against a real Postgres, which it starts with Docker. See [its README](tests/integration/README.md).

Existing functionality that needs tests:

- Saving edit page and edit timeline data to the back end
