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
- Responsive desktop and mobile market desk

## Data
- GET https://www.clanker.world/api/tokens/trending
- GET https://www.clanker.world/api/tokens
- GET https://www.clanker.world/api/tokens/{address}/market

Missing market values are shown as unavailable rather than estimated.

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