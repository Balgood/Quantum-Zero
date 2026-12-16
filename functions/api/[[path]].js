export async function onRequest(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "quantum-zero", provider: "public-rss-no-key", configured: true, free_mode: true, requires_api_key: false });
    }

    if (url.pathname === "/api/analyze" && request.method === "GET") {
      const input = (url.searchParams.get("username") || "").trim();
      if (/^https?:\/\//i.test(input)) {
        return json({ error: "This checker accepts X usernames only. Enter a handle such as @username." }, 400);
      }

      const username = input.replace(/^@/, "");
      if (!/^[A-Za-z0-9_]{1,15}$/.test(username)) {
        return json({ error: "Enter an X username or paste a public X post URL." }, 400);
      }
      try {
        const report = await analyzePublicUsername(username);
        return json(report);
      } catch (error) {
        return json({ error: error?.message || "Could not retrieve public X profile data. Please try again later." }, 502);
      }
    }
    return json({ error: "API route not found." }, 404);
}


async function analyzePublicUsername(username) {
  // Public Nitter-compatible RSS mirrors. No X API key or paid credits are used.
  // These community mirrors can change availability or impose their own limits.
  // Updated from the community Nitter status tracker (RSS-enabled instances).
  // Public mirrors remain best-effort and can change or block server-side requests.
  const mirrors = [
    // Additional RSS instances reported working in recent public checks.
    "https://nitter.mie.foundation",
    "https://nitter.mizuki.st",
    // Community-listed instances; availability can change without notice.
    "https://xitter.cf",
    "https://nitter.gq",
    "https://teapawt.org",
    "https://teapawt.net",
    "https://teapaw.org",
    "https://nitter.cf",
    "https://xitter.gq"
  ];
  let lastStatus = 0;
  const readableFeeds = [];

  // Probe mirrors in small concurrent batches so one blocked instance does not
  // prevent trying the rest, without sending requests to every mirror at once.
  for (let i = 0; i < mirrors.length; i += 3) {
    const batch = await Promise.all(mirrors.slice(i, i + 3).map(async mirror => {
      try {
        const response = await fetch(`${mirror}/${encodeURIComponent(username)}/rss`, {
          headers: {
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
            "User-Agent": "Mozilla/5.0 (compatible; QuantumZero/1.0; +https://quantum-zero.pages.dev)"
          },
          signal: AbortSignal.timeout(5000)
        });
        lastStatus = response.status || lastStatus;
        if (!response.ok) return null;
        const xml = await response.text();
        if (!/<(?:rss|feed|channel)\b/i.test(xml) || !/<(?:item|entry)\b/i.test(xml)) return null;
        return { mirror, xml };
      } catch {
        return null;
      }
    }));
    readableFeeds.push(...batch.filter(Boolean));
    if (readableFeeds.length) break;
  }

  for (const feed of readableFeeds) {
    try {
      const { xml, mirror } = feed;
      const channel = xml.match(/<channel\b[^>]*>([\s\S]*?)<(?:item|entry)\b/i)?.[1] || xml;
      const title = xmlTag(channel, "title") || username;
      const description = xmlTag(channel, "description") || xmlTag(channel, "subtitle");
      const entries = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].slice(0, 20);
      const items = entries.map((match, itemIndex) => {
        const item = match[2];
        const atomLink = item.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i)?.[1] || "";
        const link = xmlTag(item, "link") || atomLink;
        const guid = xmlTag(item, "guid") || xmlTag(item, "id");
        const rawTitle = xmlTag(item, "title");
        const rawDescription = xmlTag(item, "description") || xmlTag(item, "content") || xmlTag(item, "summary");
        const postText = stripHtml(rawDescription || rawTitle || "");
        const postUrl = normalizePublicPostLink(link || guid, username);
        const id = (postUrl.match(/status\/(\d+)/) || [])[1] || guid || link || String(itemIndex);
        return {
          id,
          text: postText,
          created_at: xmlTag(item, "pubDate") || xmlTag(item, "published") || xmlTag(item, "updated") || null,
          url: postUrl,
          metrics: { likes: null, replies: null, reposts: null, quotes: null }
        };
      }).filter(post => post.text);
      const contractMentions = [];
      const seen = new Set();
      for (const post of items) {
        for (const item of findContracts(post.text, post.url)) {
          if (seen.has(item.address)) continue;
          seen.add(item.address);
          contractMentions.push({ ...item, post_date: post.created_at });
        }
      }

      const profileImageUrl = await fetchProfileImage(mirror, username, xml);
      const community = await analyzeCommunityReplies(username, items, mirrors);
      const displayName = title.replace(/\s*[|/]\s*(?:X|Twitter).*$/i, "").trim() || username;
      return {
        username,
        status: "PUBLIC DATA PREVIEW",
        score: community.score,
        score_type: community.score === null ? "INSUFFICIENT_REPLY_DATA" : "COMMUNITY_SENTIMENT",
        summary: community.score === null
          ? "Community score is unavailable because public replies could not be retrieved. No score is invented."
          : `Community sentiment score based on ${community.total} public replies retrieved from recent posts.`,
        community_sentiment: community,
        account: {
          name: displayName,
          description: description && !/rss|posts from/i.test(description) ? stripHtml(description) : "",
          profile_image_url: profileImageUrl,
          verified: false,
          created_at: null,
          age_days: null,
          followers: null,
          following: null,
          posts_total: null
        },
        metrics: [
          { label: "POSTS FOUND", value: String(items.length), detail: "Public posts returned by the RSS source" },
          { label: "CONTRACT MENTIONS", value: String(contractMentions.length), detail: "Unique addresses found in retrieved posts" },
          { label: "PUBLIC REPLIES", value: String(community.total), detail: "Replies successfully retrieved" },
          { label: "POSITIVE REPLIES", value: String(community.positive), detail: `${community.positive_ratio}% of classified replies` },
          { label: "NEGATIVE REPLIES", value: String(community.negative), detail: "Negative sentiment signals" }
        ],
        recent_posts: items,
        contract_mentions: await enrichContractMentions(contractMentions),
        notices: []
      };
    } catch {
      // Try the next public mirror.
    }
  }

  throw new Error(lastStatus === 404
    ? "This username was not found by the available public sources, or its posts are not publicly accessible."
    : "Public X mirrors did not return a readable RSS feed. The free community sources may be blocking server requests or temporarily unavailable. Please retry later.");
}



async function fetchProfileImage(mirror, username, feedXml = "") {
  // Some RSS feeds expose the profile image in their channel metadata.
  const candidates = [];
  const channelImage = feedXml.match(/<(?:url|image)\b[^>]*>(https?:[^<]+)<\/(?:url|image)>/i)?.[1];
  if (channelImage) candidates.push(decodeXml(channelImage));

  try {
    const response = await fetch(`${mirror}/${encodeURIComponent(username)}`, {
      headers: {
        "Accept": "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; QuantumZero/1.0)"
      },
      signal: AbortSignal.timeout(2500)
    });
    if (response.ok) {
      const html = await response.text();
      const ogImage = html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']/i);
      if (ogImage?.[1]) candidates.unshift(ogImage[1]);
      const avatar = html.match(/<img[^>]+class=["'][^"']*(?:avatar|profile-card-avatar)[^"']*["'][^>]+src=["']([^"']+)["']/i)
        || html.match(/<img[^>]+src=["']([^"']+)["'][^>]+class=["'][^"']*(?:avatar|profile-card-avatar)[^"']*["']/i);
      if (avatar?.[1]) candidates.unshift(avatar[1]);
    }
  } catch { /* RSS profile image may still be available */ }

  for (const candidate of candidates) {
    try {
      const imageUrl = new URL(candidate, mirror);
      if (imageUrl.protocol === "https:" && !/default_profile|\/logo\./i.test(imageUrl.pathname)) {
        return imageUrl.href;
      }
    } catch { /* ignore malformed image URLs */ }
  }
  return "";
}

async function analyzeCommunityReplies(username, posts, mirrors) {
  const collected = [];
  const seen = new Set();
  // Try public conversation pages on the same community-operated mirrors.
  // Only replies actually present in the returned HTML are counted.
  for (const post of posts.slice(0, 3)) {
    const id = String(post.id || "").match(/\d{5,}/)?.[0];
    if (!id) continue;
    for (const mirror of mirrors.slice(0, 2)) {
      try {
        const response = await fetch(`${mirror}/${encodeURIComponent(username)}/status/${id}`, {
          headers: { "Accept": "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0 (compatible; QuantumZero/1.0)" },
          signal: AbortSignal.timeout(2500)
        });
        if (!response.ok) continue;
        const html = await response.text();
        const blocks = [...html.matchAll(/<div\b[^>]*class=["'][^"']*timeline-item[^"']*["'][^>]*>[\s\S]*?(?=<div\b[^>]*class=["'][^"']*timeline-item|<\/body|$)/gi)].map(x => x[0]);
        for (const block of blocks) {
          const author = (block.match(/<a[^>]*class=["'][^"']*username[^"']*["'][^>]*href=["']\/([^/"']+)/i)?.[1] || block.match(/<a[^>]*href=["']\/([^/"']+)["'][^>]*class=["'][^"']*username/i)?.[1] || "").replace(/^@/, "").trim().toLowerCase();
          if (!author || author === username.toLowerCase()) continue;
          const raw = block.match(/class=["'][^"']*tweet-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
          const body = stripHtml(raw || "");
          if (!body || body.length < 3) continue;
          const key = author + ":" + body.toLowerCase().slice(0, 180);
          if (seen.has(key)) continue;
          seen.add(key);
          collected.push({ author, text: body, post_url: post.url, sentiment: classifySentiment(body) });
        }
        if (blocks.length) break;
      } catch { /* try next mirror */ }
    }
  }
  const positive = collected.filter(x => x.sentiment === "positive").length;
  const negative = collected.filter(x => x.sentiment === "negative").length;
  const neutral = collected.length - positive - negative;
  const classified = positive + negative;
  const positiveRatio = classified ? Math.round(positive / classified * 100) : 0;
  const uniqueAuthors = new Set(collected.map(x => x.author)).size;
  // A score requires actual replies and is deliberately withheld when evidence is absent.
  // Components: positive sentiment ratio (60%), breadth of unique responders (25%),
  // and reply coverage across scanned posts (15%). Small samples are confidence-limited.
  let score = null;
  if (collected.length >= 3 && classified > 0) {
    const breadth = Math.min(100, uniqueAuthors / Math.max(3, collected.length * 0.65) * 100);
    const coverage = Math.min(100, new Set(collected.map(x => x.post_url)).size / Math.max(1, Math.min(posts.length, 3)) * 100);
    const rawScore = positiveRatio * 0.60 + breadth * 0.25 + coverage * 0.15;
    score = Math.max(0, Math.min(100, Math.round(rawScore)));
  }
  return {
    score, total: collected.length, positive, negative, neutral,
    positive_ratio: positiveRatio, unique_responders: uniqueAuthors,
    confidence: collected.length >= 20 ? "MEDIUM" : collected.length >= 3 ? "LOW" : "INSUFFICIENT",
    replies: collected.slice(0, 30)
  };
}

function classifySentiment(value) {
  const text = value.toLowerCase();
  const positiveWords = /\b(great|good|awesome|excellent|love|bullish|solid|legit|trusted|trustworthy|amazing|well done|congrats|congratulations|支持|很好|不错|优秀|喜欢|靠谱|值得信赖| bagus|baik|mantap|keren|hebat|sukses|terpercaya|selamat)\b/i;
  const negativeWords = /\b(bad|scam|scammer|fraud|fake|rug|rugpull|trash|terrible|hate|worst|avoid|warning|suspicious|詐騙|骗子|buruk|jelek|penipuan|penipu|palsu|curang|waspada)\b/i;
  const positive = positiveWords.test(text);
  const negative = negativeWords.test(text);
  if (positive === negative) return "neutral";
  return positive ? "positive" : "negative";
}

function xmlTag(source, tag) {
  const match = source.match(new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tag}\\s*>`, "i"));
  return match ? decodeXml(match[1].trim()) : "";
}

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function normalizePublicPostLink(value, username) {
  try {
    const url = new URL(value);
    if (["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(url.hostname.toLowerCase())) return `https://x.com${url.pathname}`;
    if (/status\/\d+/.test(url.pathname)) {
      const match = url.pathname.match(/\/([^/]+\/status\/\d+)/);
      if (match) return `https://x.com/${match[1]}`;
    }
  } catch {}
  const id = String(value || "").match(/status\/(\d+)/)?.[1];
  return id ? `https://x.com/${encodeURIComponent(username)}/status/${id}` : `https://x.com/${encodeURIComponent(username)}`;
}


async function xRequest(url, token) {
  return fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(12000)
  });
}

async function xError(response) {
  const body = await response.json().catch(() => ({}));
  const detail = body?.detail || body?.errors?.[0]?.detail;
  if (response.status === 401) return json({ error: "X API rejected the bearer token. Check X_API_BEARER_TOKEN." }, 502);
  if (response.status === 403) return json({ error: "X API access denied. Check that your X developer app and access tier allow this endpoint." }, 502);
  if (response.status === 429) return json({ error: "X API rate limit reached. Please wait before trying again." }, 429);
  if (response.status === 404) return json({ error: "X username was not found or is not publicly available." }, 404);
  return json({ error: detail || `X API returned HTTP ${response.status}.` }, 502);
}

function compact(value) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}


function stripHtml(html) {
  return html.replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–").replace(/&nbsp;/g, " ").trim();
}

async function enrichContractMentions(items) {
  return Promise.all(items.map(async item => {
    if (item.chain !== "Solana") return item;

    // Public Solana RPC endpoints can rate-limit or temporarily reject requests.
    // Try independent providers before reporting verification as unavailable.
    const rpcEndpoints = [
      "https://api.mainnet-beta.solana.com",
      "https://solana-rpc.publicnode.com",
      "https://solana.drpc.org"
    ];

    for (const endpoint of rpcEndpoints) {
      try {
        const rpc = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "getAccountInfo",
            params: [item.address, { encoding: "jsonParsed", commitment: "confirmed" }]
          }),
          signal: AbortSignal.timeout(6500)
        });
        if (!rpc.ok) continue;

        const payload = await rpc.json();
        if (payload?.error || !payload || !Object.prototype.hasOwnProperty.call(payload, "result")) continue;

        const account = payload.result?.value;
        if (!account) return { ...item, verification: "not_found" };

        const parsed = account.data?.parsed;
        const owner = account.owner || "";
        const tokenPrograms = [
          "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
          "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        ];
        const isMint = tokenPrograms.includes(owner) && parsed?.type === "mint";

        if (!isMint) {
          return { ...item, verification: "account_exists_not_token_mint" };
        }

        const info = parsed.info || {};
        return {
          ...item,
          verification: "verified_mint",
          token: {
            supply: info.supply || null,
            decimals: Number.isInteger(info.decimals) ? info.decimals : null,
            mint_authority: info.mintAuthority || null,
            freeze_authority: info.freezeAuthority || null
          },
          explorer_url: `https://explorer.solana.com/address/${item.address}`
        };
      } catch {
        // Try the next independent RPC provider.
      }
    }

    return { ...item, verification: "unavailable" };
  }));
}

function findContracts(text, postUrl) {
  const evm = text.match(/\b0x[a-fA-F0-9]{40}\b/g) || [];
  // Solana public keys use base58 and are commonly 32–44 characters long.
  const solana = text.match(/(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g) || [];
  const matches = [
    ...evm.map(address => ({ address, chain: "EVM" })),
    ...solana.map(address => ({ address, chain: "Solana" }))
  ];
  const seen = new Set();
  return matches.filter(item => {
    if (seen.has(item.address)) return false;
    seen.add(item.address);
    return true;
  }).map(item => ({
    address: item.address,
    chain: item.chain,
    post_url: postUrl,
    post_date: null,
    evidence_type: "public_post_mention",
    confidence: "mention_only"
  }));
}
