# X Score Checker

Dark-themed Web3 social intelligence dashboard for public X account analysis.

## Stack
- React + Vite
- Cloudflare Workers + static assets
- Optional Cloudflare D1 for report persistence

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

## Required integrations before live scoring
1. Configure an authorized X data provider and store its credential as the Worker secret `X_API_BEARER_TOKEN`.
2. Implement the provider adapter in `worker.js`; respect provider terms, API limits and user privacy.
3. Username history requires a historical dataset/provider. X's current profile endpoint alone does not establish past username changes.
4. Detect contract-address mentions from accessible public posts, then independently verify chain/token data through explorer APIs.
5. Attribute a token launch to an account only with evidence. A public mention is not proof of deployment or ownership.

The API intentionally returns a setup error rather than inventing profile data or scores.