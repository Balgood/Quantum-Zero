# ClankWidget

Clanker ecosystem market desk and companion-widget foundation.

## Stack
- React + Vite
- Cloudflare Pages Functions
- Clanker.world public API (no API key)
- Installable PWA foundation

## Features
- Trending and latest Clanker token feeds
- Network selector, token search and local watchlist
- Token market snapshot and 60-second refresh
- Read-only Base wallet analyzer: ETH balance, address type, explorer labels and recent transactions
- Responsive desktop and mobile market desk

## Data
- GET https://www.clanker.world/api/tokens/trending
- GET https://www.clanker.world/api/tokens
- GET https://www.clanker.world/api/tokens/{address}/market
- GET /api/wallet/{address} — Base Blockscout public explorer data

Missing market values are shown as unavailable rather than estimated. Wallet analysis is read-only; it never requests a wallet connection, signature or transaction. Explorer labels and verification flags are metadata, not safety or ownership guarantees. Public explorer availability and rate limits may change.

## Development
\`\`\`bash
npm install
npm run dev
npm run build
\`\`\`

## Roadmap
1. Market desk and watchlist
2. Android home-screen widget companion
3. Windows widget companion
4. Per-widget layout, refresh and network preferences

The website is the control center. Native Android and Windows widgets are separate companion surfaces; a PWA alone does not create native home-screen or Windows Widgets Board widgets.