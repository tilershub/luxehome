# bathspace-os

The only door between ChatGPT and the private business records. Public address: `https://luxehome.lk/api/*` (the Worker forwards; it holds no secrets). See `docs/business-os.md`.

- `index.ts`: sign-in (OAuth 2.1, PKCE, ChatGPT client only, owner account only), MCP endpoint, upload link endpoint.
- `tools.ts`: tool list, input rules.
- `media.ts`: file download rules, private originals, web copies.
- `core.ts`: database gateway. All business rules live in Postgres functions (`supabase/migrations/20261226*`).

Deploy with `verify_jwt` **off**: the function does its own authentication, and ChatGPT cannot send a Supabase key.
The service key comes from the Supabase runtime. Never add it to the repository, the Worker or a client.
