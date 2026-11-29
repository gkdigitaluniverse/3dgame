# GK Connector Bridge

Universal MCP connector bridge for Composio — one Bearer-token MCP gateway in front of many connectors and accounts.

- Frontend: this static page (GitHub Pages)
- Backend: Supabase (Auth + Postgres with RLS + Storage + 3 Edge Functions)

Open `index.html`, sign up with any email + password (no email verification), then copy the
**MCP Server URL** and **Authorization Header** into Composio -> Add Custom MCP -> Bearer Token.

`config.js` holds only the public Supabase URL and the public anon key.
