# X Score Checker

Dark-themed Web3 social intelligence dashboard for public X account analysis.

## Stack
- React + Vite
- Vanta.js NET background (Three.js)
- Cloudflare Workers + static assets
- X API v2 (Bearer Token)

## Local development
```bash
npm install
npm run dev
```

## Build and deploy
```bash
npm run build
npx wrangler deploy
```

## Configure X API
Create an X Developer App and obtain an app-only Bearer Token with access to the required X API v2 endpoints. Add it as a Cloudflare Worker secret (do not put it in frontend code or commit it):

```bash
npx wrangler secret put X_API_BEARER_TOKEN
```

Paste the token when Wrangler prompts for it, then deploy:

```bash
npx wrangler deploy
```

## Current live analysis
- Looks up a public profile by username using `GET /2/users/by/username/:username`.
- Reads up to 10 recent posts using `GET /2/users/:id/tweets` when the X API access tier permits it.
- Shows account creation date, public follower/following/post counts and public engagement metrics.
- Detects EVM-format contract-address strings in the retrieved posts and links to the source post.
- Produces a preliminary signal score from account age, audience size, total post count and recent engagement.

## Important limitations
- Recent-post access depends on the X API plan and endpoint entitlements. If profile lookup works but timeline access is denied, the report is marked partial.
- The score is an informational signal, not a fraud verdict, identity verification or guarantee of credibility.
- A contract address in a post is only a mention. It does not prove deployment, ownership, endorsement or token launch.
- X's current profile endpoint does not provide historical username changes. A separate authorized historical data provider is required.
- Launch attribution requires independent verification against chain/explorer data; it is not inferred from a post mention.
- Respect X API terms, rate limits and data retention rules.
