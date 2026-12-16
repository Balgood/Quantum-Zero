export async function onRequest(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "quantum-zero", provider: "x-oembed + optional-x-api", configured: Boolean(env.X_API_BEARER_TOKEN), free_mode: true });
    }

    if (url.pathname === "/api/analyze" && request.method === "GET") {
      const input = (url.searchParams.get("username") || "").trim();
      const postUrl = normalizePostUrl(input);
      if (postUrl) {
        try {
          const endpoint = new URL("https://publish.x.com/oembed");
          endpoint.searchParams.set("url", postUrl);
          endpoint.searchParams.set("omit_script", "true");
          endpoint.searchParams.set("dnt", "true");
          const response = await fetch(endpoint.toString(), {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(10000)
          });
          if (!response.ok) return json({ error: "X could not provide an embed for this public post. It may be unavailable, protected, or deleted." }, response.status === 404 ? 404 : 502);
          const embed = await response.json();
          const postText = stripHtml(embed.html || "");
          const handle = (embed.author_url || "").match(/x\.com\/([^/?#]+)/i)?.[1] || "";
          return json({
            username: handle || "public-post",
            status: "PUBLIC POST PREVIEW",
            score: null,
            summary: "Free public-post preview using X's oEmbed publishing endpoint. This does not represent a full account analysis.",
            account: {
              name: embed.author_name || "",
              description: "",
              profile_image_url: "",
              verified: false,
              created_at: null,
              age_days: null,
              followers: null,
              following: null,
              posts_total: null
            },
            metrics: [],
            recent_posts: [{
              id: postUrl.match(/status\/(\d+)/)?.[1] || "",
              text: postText,
              created_at: null,
              url: postUrl,
              metrics: { likes: null, replies: null, reposts: null, quotes: null }
            }],
            contract_mentions: await enrichContractMentions(findContracts(postText, postUrl)),
            notices: ["X oEmbed only returns public embed information. Followers, account age, full timeline, engagement metrics and username history are not available in this free mode."],
            disclaimer: "This preview uses X's public embed endpoint. A contract address appearing in a post is only a mention and does not prove deployment, ownership, endorsement or token launch."
          });
        } catch (error) {
          return json({ error: error?.name === "TimeoutError" ? "X embed request timed out. Please try again." : "Could not retrieve this public X post." }, 502);
        }
      }

      const username = input.replace(/^@/, "");
      if (!/^[A-Za-z0-9_]{1,15}$/.test(username)) {
        return json({ error: "Enter an X username or paste a public X post URL." }, 400);
      }
      if (!env.X_API_BEARER_TOKEN) {
        return json({
          error: "Full profile analysis requires an X API plan. For the free option, paste a public X post URL instead.",
          setup_required: false,
          free_mode_available: true,
          username
        }, 402);
      }

      try {
        const profileResponse = await xRequest(
          `https://api.x.com/2/users/by/username/${encodeURIComponent(username)}?user.fields=created_at,description,location,profile_image_url,public_metrics,verified`,
          env.X_API_BEARER_TOKEN
        );
        if (!profileResponse.ok) return xError(profileResponse);
        const profilePayload = await profileResponse.json();
        const user = profilePayload.data;
        if (!user) return json({ error: "X did not return a public user profile for that username." }, 404);

        let posts = [];
        let postsNotice = "";
        const timelineUrl = new URL(`https://api.x.com/2/users/${encodeURIComponent(user.id)}/tweets`);
        timelineUrl.searchParams.set("max_results", "10");
        timelineUrl.searchParams.set("exclude", "retweets");
        timelineUrl.searchParams.set("tweet.fields", "created_at,public_metrics,entities");
        const timelineResponse = await xRequest(timelineUrl.toString(), env.X_API_BEARER_TOKEN);
        if (timelineResponse.ok) {
          const timelinePayload = await timelineResponse.json();
          posts = Array.isArray(timelinePayload.data) ? timelinePayload.data : [];
        } else {
          postsNotice = timelineResponse.status === 402 || timelineResponse.status === 403
            ? "X API credits or access do not permit reading recent posts. Paste a public post URL to use free preview mode."
            : "Recent posts could not be retrieved from X.";
        }

        const metrics = user.public_metrics || {};
        const createdAt = user.created_at ? new Date(user.created_at) : null;
        const ageDays = createdAt && !Number.isNaN(createdAt.getTime()) ? Math.max(0, Math.floor((Date.now() - createdAt.getTime()) / 86400000)) : null;
        const followers = Number(metrics.followers_count || 0);
        const following = Number(metrics.following_count || 0);
        const postCount = Number(metrics.tweet_count || 0);
        const engagementValues = posts.map(post => {
          const p = post.public_metrics || {};
          return Number(p.like_count || 0) + Number(p.reply_count || 0) + Number(p.retweet_count || 0) + Number(p.quote_count || 0);
        });
        const averageEngagement = engagementValues.length ? engagementValues.reduce((a,b)=>a+b,0) / engagementValues.length : null;
        const engagementRate = averageEngagement !== null && followers > 0 ? averageEngagement / followers * 100 : null;
        const contracts = [];
        const seen = new Set();
        for (const post of posts) {
          for (const address of ((post.text || "").match(/\b0x[a-fA-F0-9]{40}\b/g) || [])) {
            if (seen.has(address.toLowerCase())) continue;
            seen.add(address.toLowerCase());
            contracts.push({ address, post_url: `https://x.com/${encodeURIComponent(user.username)}/status/${post.id}`, post_date: post.created_at || null, evidence_type: "public_post_mention", confidence: "mention_only" });
          }
        }
        const score = Math.round(
          Math.min(25, (ageDays || 0) / 365 * 25) +
          Math.min(25, postCount / 2000 * 25) +
          (engagementRate === null ? 0 : Math.min(25, Math.log10(1 + engagementRate) * 12)) +
          Math.min(25, Math.log10(1 + followers) * 5)
        );
        const recentPosts = posts.slice(0,10).map(post => {
          const p = post.public_metrics || {};
          return { id: post.id, text: post.text || "", created_at: post.created_at || null, url: `https://x.com/${encodeURIComponent(user.username)}/status/${post.id}`, metrics: { likes:p.like_count||0, replies:p.reply_count||0, reposts:p.retweet_count||0, quotes:p.quote_count||0 } };
        });
        return json({
          username: user.username, status: postsNotice ? "PARTIAL LIVE DATA" : "LIVE X DATA", score,
          summary: "A preliminary signal score based on public account age, audience size, posting volume and recent engagement. It is not identity verification.",
          account: { id:user.id, name:user.name, description:user.description||"", location:user.location||"", profile_image_url:user.profile_image_url||"", verified:Boolean(user.verified), created_at:user.created_at||null, age_days:ageDays, followers, following, posts_total:postCount, listed_count:metrics.listed_count||0 },
          metrics: [
            { label:"FOLLOWERS", value:compact(followers), detail:followers.toLocaleString("en-US")+" public followers" },
            { label:"FOLLOWING", value:compact(following), detail:following.toLocaleString("en-US")+" accounts" },
            { label:"ACCOUNT AGE", value:ageDays===null?"—":ageDays>=365?(ageDays/365).toFixed(1)+"y":ageDays+"d", detail:createdAt?"Since "+createdAt.toISOString().slice(0,10):"Creation date unavailable" },
            { label:"AVG. ENGAGEMENT", value:averageEngagement===null?"—":compact(Math.round(averageEngagement)), detail:engagementRate===null?"No recent posts or follower baseline":engagementRate.toFixed(3)+"% of followers per recent post" }
          ],
          recent_posts:recentPosts, contract_mentions:contracts,
          notices:[postsNotice,"Contract addresses are classified as public post mentions only. A mention does not prove deployment, ownership, endorsement or token launch."].filter(Boolean),
          disclaimer:"Preliminary public-data signal score, not a fraud verdict or identity guarantee. Historical username changes are not provided by this endpoint."
        });
      } catch (error) {
        return json({ error: error?.message || "Unexpected X API request failure." }, 502);
      }
    }
    return json({ error: "API route not found." }, 404);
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


function normalizePostUrl(input) {
  try {
    const url = new URL(input);
    if (!["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(url.hostname.toLowerCase())) return null;
    if (!/^\/(?:[^/]+)\/status\/\d+/.test(url.pathname)) return null;
    return `https://x.com${url.pathname}`;
  } catch {
    return null;
  }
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
  const evm = text.match(/\\b0x[a-fA-F0-9]{40}\\b/g) || [];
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
