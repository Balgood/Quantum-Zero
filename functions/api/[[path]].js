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
          metrics: { likes: null, replies: null, reposts: null, quotes: null },
          location: extractPostLocation(item)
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

      const [profile, fxProfile] = await Promise.all([
        fetchProfileDetails(mirror, username),
        fetchFxTwitterProfile(username)
      ]);
      const community = await analyzeCommunityReplies(username, items, mirrors, mirror);
      const displayName = fxProfile?.name || title.replace(/\s*[|/]\s*(?:X|Twitter).*$/i, "").trim() || username;
      const joinedDate = fxProfile?.joined ? Date.parse(fxProfile.joined) : NaN;
      const createdAt = Number.isFinite(joinedDate) ? new Date(joinedDate).toISOString() : profile.created_at;
      const profileAvatar = normalizeAvatarUrl(fxProfile?.avatar_url || "") || profile.profile_image_url;
      const profileLocation = fxProfile?.location || profile.location;
      const profileDescription = fxProfile?.description || description;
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
          description: profileDescription && !/rss|posts from|twitter feed for:|generated by nitter/i.test(profileDescription) ? stripHtml(profileDescription) : "",
          profile_image_url: profileAvatar,
          verified: false,
          created_at: createdAt,
          age_days: createdAt ? Math.max(0, Math.floor((Date.now() - Date.parse(createdAt)) / 86400000)) : null,
          location: profileLocation,
          followers: Number.isFinite(fxProfile?.followers) ? fxProfile.followers : null,
          following: Number.isFinite(fxProfile?.following) ? fxProfile.following : null,
          posts_total: Number.isFinite(fxProfile?.statuses) ? fxProfile.statuses : null
        },
        metrics: [
          { label: "POSTS FOUND", value: String(items.length), detail: "Public posts returned by the RSS source" },
          { label: "CONTRACT MENTIONS", value: String(contractMentions.length), detail: "Unique addresses found in retrieved posts" },
          { label: "PUBLIC REPLIES", value: String(community.total), detail: "Replies successfully retrieved" },
          { label: "POSITIVE REPLIES", value: String(community.positive), detail: `${community.positive_ratio}% of classified replies` },
          { label: "NEGATIVE REPLIES", value: String(community.negative), detail: "Negative sentiment signals" }
        ],
        recent_posts: items,
        last_post_location: items[0]?.location || null,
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



function extractPostLocation(item) {
  // Only use explicit place/geotag metadata supplied with the public post.
  const name = xmlTag(item, "featurename") || xmlTag(item, "place") || xmlTag(item, "location");
  const point = xmlTag(item, "point");
  const lat = xmlTag(item, "lat");
  const lon = xmlTag(item, "long") || xmlTag(item, "lon");
  if (name) return { name: stripHtml(name) };

  const pointParts = point.trim().split(/[ ,]+/).map(Number);
  const latitude = Number(lat || pointParts[0]);
  const longitude = Number(lon || pointParts[1]);
  if (Number.isFinite(latitude) && Number.isFinite(longitude) &&
      Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
    return { label: "Geotagged location", coordinates: { lat: latitude, lon: longitude } };
  }
  return null;
}

async function fetchFxTwitterProfile(username) {
  try {
    const response = await fetch(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(username)}`, {
      headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0 (compatible; QuantumZero/1.0)" },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const user = payload?.user;
    if (!user || (payload.code && payload.code !== 200)) return null;
    return {
      name: typeof user.name === "string" ? user.name : "",
      avatar_url: typeof user.avatar_url === "string" ? user.avatar_url : "",
      description: typeof user.description === "string" ? user.description : "",
      joined: typeof user.joined === "string" ? user.joined : "",
      location: typeof user.location === "string" ? user.location : "",
      followers: Number(user.followers),
      following: Number(user.following),
      statuses: Number(user.statuses)
    };
  } catch {
    return null;
  }
}

async function fetchProfileDetails(mirror, username) {
  const result = { profile_image_url: "", created_at: null, location: null };
  try {
    const response = await fetch(`${mirror}/${encodeURIComponent(username)}`, {
      headers: {
        "Accept": "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; QuantumZero/1.0)"
      },
      signal: AbortSignal.timeout(4500)
    });
    if (!response.ok) return result;
    const html = await response.text();

    const getAttribute = (tag, name) => {
      const match = tag.match(new RegExp("\\b" + name + "\\s*=\\s*(['\"])(.*?)\\1", "i"));
      return match?.[2] || "";
    };
    const imageTags = html.match(/<img\b[^>]*>/gi) || [];
    const avatarTag = imageTags.find(tag => /avatar|profile[-_ ]?(?:image|photo|card)/i.test(getAttribute(tag, "class")));
    const avatarImage = avatarTag
      ? (getAttribute(avatarTag, "src") || getAttribute(avatarTag, "data-src") || getAttribute(avatarTag, "data-original") || getAttribute(avatarTag, "srcset").split(",")[0].trim().split(/\s+/)[0])
      : "";
    const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
    const imageMeta = metaTags.find(tag => /^(og:image|twitter:image)$/i.test(getAttribute(tag, "property") || getAttribute(tag, "name")));
    const imageCandidate = avatarImage || (imageMeta ? getAttribute(imageMeta, "content") : "");
    if (imageCandidate) {
      try {
        const decodedCandidate = imageCandidate.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/");
        const imageUrl = new URL(decodedCandidate, mirror);
        if (imageUrl.protocol === "https:" && !/default_profile|default_profile_images|\/logo\./i.test(imageUrl.pathname)) {
          result.profile_image_url = imageUrl.href;
        }
      } catch { /* ignore malformed image URLs */ }
    }

    // Nitter-compatible profile pages expose the public join date and
    // user-supplied profile location in separate profile metadata elements.
    const joinBlock = html.match(/<(?:div|span)[^>]*class=["'][^"']*profile-joindate[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span)>/i)?.[1] || "";
    const joinTitle = joinBlock.match(/title=["']([^"']+)["']/i)?.[1] || "";
    const joinText = stripHtml(joinBlock).replace(/^.*?Joined\s*/i, "").trim();
    const joinCandidate = joinTitle.replace(/^Joined\s*/i, "") || joinText;
    if (joinCandidate) {
      const parsed = Date.parse(joinCandidate);
      if (Number.isFinite(parsed) && parsed <= Date.now()) result.created_at = new Date(parsed).toISOString();
    }

    const locationBlock = html.match(/<(?:div|span)[^>]*class=["'][^"']*profile-location[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span)>/i)?.[1] || "";
    const locationText = stripHtml(locationBlock).replace(/^Location:?\s*/i, "").trim();
    if (locationText && !/^location$/i.test(locationText)) result.location = locationText.slice(0, 120);
  } catch {
    // Profile metadata is optional; never fail the account report for it.
  }
  return result;
}

async function analyzeCommunityReplies(username, posts, mirrors, sourceMirror = "") {
  const collected = [];
  const seen = new Set();
  const owner = username.toLowerCase();

  // Primary reply source: FxTwitter's public conversation endpoint. It returns
  // structured reply objects and does not require an X API key or login.
  // If it is unavailable for a post, fall back to the community mirror HTML.
  for (const post of posts.slice(0, 4)) {
    const id = String(post.id || "").match(/\d{5,}/)?.[0];
    if (!id) continue;
    const apiReplies = await fetchFxTwitterReplies(id, owner, post.url);
    for (const reply of apiReplies) {
      const key = reply.author + ":" + reply.text.toLowerCase().replace(/\s+/g, " ").slice(0, 180);
      if (seen.has(key)) continue;
      seen.add(key);
      collected.push({ ...reply, sentiment: classifySentiment(reply.text) });
    }
  }

  // HTML mirrors remain a fallback for posts not served by FxTwitter.
  const orderedMirrors = [...new Set([sourceMirror, ...mirrors].filter(Boolean))];

  // Scan more recent posts, prioritizing the mirror that supplied the RSS feed.
  for (const post of posts.slice(0, 4)) {
    const id = String(post.id || "").match(/\d{5,}/)?.[0];
    if (!id) continue;
    let repliesForPost = [];

    for (let i = 0; i < orderedMirrors.length; i += 3) {
      const batch = orderedMirrors.slice(i, i + 3);
      const results = await Promise.all(batch.map(async mirror => {
        try {
          const headers = {
            "Accept": "text/html,application/xhtml+xml",
            "User-Agent": "Mozilla/5.0 (compatible; QuantumZero/1.0)"
          };
          // Compatible instances do not all expose conversation pages at the
          // same route. Try the standard profile route, then the /i/status route.
          const routes = [
            mirror + "/" + encodeURIComponent(username) + "/status/" + id,
            mirror + "/i/status/" + id
          ];
          for (const route of routes) {
            try {
              const response = await fetch(route, {
                headers,
                signal: AbortSignal.timeout(3000)
              });
              if (!response.ok) continue;
              const html = await response.text();
              const found = extractPublicReplies(html, owner, post.url);
              if (found.length) return found;
            } catch {
              // Try the next compatible route on this mirror.
            }
          }
          return [];
        } catch {
          return [];
        }
      }));
      repliesForPost = results.flat();
      if (repliesForPost.length) break;
    }

    for (const reply of repliesForPost) {
      const key = reply.author + ":" + reply.text.toLowerCase().replace(/\s+/g, " ").slice(0, 180);
      if (seen.has(key)) continue;
      seen.add(key);
      collected.push({ ...reply, sentiment: classifySentiment(reply.text) });
    }
  }

  const positive = collected.filter(x => x.sentiment === "positive").length;
  const negative = collected.filter(x => x.sentiment === "negative").length;
  const neutral = collected.length - positive - negative;
  const classified = positive + negative;
  const positiveRatio = classified ? Math.round(positive / classified * 100) : 0;
  const uniqueAuthors = new Set(collected.map(x => x.author)).size;
  let score = null;
  if (collected.length >= 3 && classified > 0) {
    const breadth = Math.min(100, uniqueAuthors / Math.max(3, collected.length * 0.65) * 100);
    const coverage = Math.min(100, new Set(collected.map(x => x.post_url)).size / Math.max(1, Math.min(posts.length, 4)) * 100);
    score = Math.max(0, Math.min(100, Math.round(positiveRatio * 0.60 + breadth * 0.25 + coverage * 0.15)));
  }

  return {
    score, total: collected.length, positive, negative, neutral,
    positive_ratio: positiveRatio, unique_responders: uniqueAuthors,
    confidence: collected.length >= 20 ? "MEDIUM" : collected.length >= 3 ? "LOW" : "INSUFFICIENT",
    replies: collected.slice(0, 30)
  };
}

async function fetchFxTwitterReplies(postId, owner, postUrl) {
  try {
    const response = await fetch("https://api.fxtwitter.com/2/conversation/" + encodeURIComponent(postId) + "?ranking_mode=recency", {
      headers: {
        "Accept": "application/json",
        "User-Agent": "QuantumZero/1.0 (public X conversation analysis)"
      },
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) return [];
    const payload = await response.json();
    if (payload?.code !== 200 || !Array.isArray(payload.replies)) return [];

    return payload.replies
      .filter(item => item && item.type !== "tombstone")
      .map(item => ({
        author: String(item.author?.screen_name || item.author?.username || "").replace(/^@/, "").toLowerCase(),
        avatar_url: normalizeAvatarUrl(item.author?.avatar_url || item.author?.profile_image_url || ""),
        text: String(item.text || "").trim(),
        post_url: item.url || postUrl
      }))
      .filter(item => item.author && item.author !== owner && item.text.length >= 3)
      .slice(0, 50);
  } catch {
    return [];
  }
}

function extractPublicReplies(html, owner, postUrl) {
  const starts = [...html.matchAll(/<(div|article|li)\b(?=[^>]*class=["'][^"']*(?:timeline-item|reply-item|conversation-item|tweet-container|status-item)[^"']*["'])[^>]*>/gi)];
  const blocks = [];

  if (starts.length) {
    for (let i = 0; i < starts.length; i++) {
      blocks.push(html.slice(starts[i].index, starts[i + 1]?.index ?? html.length));
    }
  } else {
    // Alternative instances may use article-based tweet/reply containers.
    const articles = [...html.matchAll(/<article\b(?=[^>]*class=["'][^"']*(?:tweet|reply|post)[^"']*["'])[^>]*>/gi)];
    for (let i = 0; i < articles.length; i++) {
      blocks.push(html.slice(articles[i].index, articles[i + 1]?.index ?? html.length));
    }
  }

  const replies = [];
  for (const block of blocks) {
    const anchors = [...block.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
    let author = "";

    for (const anchor of anchors) {
      const attrs = anchor[1];
      const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1] || "";
      const classes = attrs.match(/\bclass=["']([^"']+)["']/i)?.[1] || "";
      const pathMatch = href.match(/^\/@?([A-Za-z0-9_]{1,15})\/?$/);
      const textHandle = stripHtml(anchor[2]).trim().match(/^@?([A-Za-z0-9_]{1,15})$/)?.[1];
      if ((/\b(username|fullname|account|author)\b/i.test(classes) || pathMatch) && (pathMatch || textHandle)) {
        author = (pathMatch?.[1] || textHandle || "").toLowerCase();
        break;
      }
    }

    // Do not infer authors from @mentions in reply text; that can misattribute
    // a reply to someone merely mentioned in its content.
    if (!author || author === owner) continue;

    const avatarMatch = block.match(/<img\b([^>]*class=["'][^"']*(?:avatar|profile|account)[^"']*["'][^>]*)>/i);
    const avatarSrc = avatarMatch?.[1].match(/\bsrc=["']([^"']+)["']/i)?.[1]
      || avatarMatch?.[1].match(/\bdata-src=["']([^"']+)["']/i)?.[1] || "";
    const textMatch = block.match(/<(div|p|span)\b([^>]*class=["'][^"']*(?:tweet-content|tweet-text|tweet-body|reply-content|post-content|status-content|content)[^"']*["'][^>]*)>([\s\S]*?)<\/\1>/i);
    const fallbackText = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    const body = stripHtml(textMatch?.[3] || fallbackText?.[1] || "").replace(/\s+/g, " ").trim();
    if (body.length < 3) continue;
    replies.push({ author, avatar_url: normalizeAvatarUrl(avatarSrc), text: body, post_url: postUrl });
  }
  return replies;
}

function normalizeAvatarUrl(value) {
  if (!value || typeof value !== "string") return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || /default_profile|default_profile_images/i.test(url.pathname)) return "";
    return url.href;
  } catch { return ""; }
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
  const match = source.match(new RegExp("<(?:[\\w.-]+:)?" + tag + "\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + tag + "\\s*>", "i"));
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
