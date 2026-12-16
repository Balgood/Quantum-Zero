export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "x-score-checker", provider: "x-api-v2", configured: Boolean(env.X_API_BEARER_TOKEN) });
    }

    if (url.pathname === "/api/analyze" && request.method === "GET") {
      const username = (url.searchParams.get("username") || "").replace(/^@/, "").trim();
      if (!/^[A-Za-z0-9_]{1,15}$/.test(username)) return json({ error: "Invalid X username." }, 400);
      if (!env.X_API_BEARER_TOKEN) {
        return json({
          error: "X API is not configured. Add X_API_BEARER_TOKEN as a Cloudflare Worker secret.",
          setup_required: true,
          username
        }, 503);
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
          postsNotice = timelineResponse.status === 403 || timelineResponse.status === 402
            ? "X account lookup succeeded, but your API access level does not allow reading recent posts."
            : "Recent posts could not be retrieved from X.";
        }

        const metrics = user.public_metrics || {};
        const now = Date.now();
        const createdAt = user.created_at ? new Date(user.created_at) : null;
        const ageDays = createdAt && !Number.isNaN(createdAt.getTime())
          ? Math.max(0, Math.floor((now - createdAt.getTime()) / 86400000))
          : null;
        const followerCount = Number(metrics.followers_count || 0);
        const followingCount = Number(metrics.following_count || 0);
        const postCount = Number(metrics.tweet_count || 0);
        const engagementValues = posts.map(post => {
          const p = post.public_metrics || {};
          return Number(p.like_count || 0) + Number(p.reply_count || 0) +
            Number(p.retweet_count || 0) + Number(p.quote_count || 0);
        });
        const averageEngagement = engagementValues.length
          ? engagementValues.reduce((sum, value) => sum + value, 0) / engagementValues.length
          : null;
        const engagementRate = averageEngagement !== null && followerCount > 0
          ? (averageEngagement / followerCount) * 100
          : null;

        const contracts = [];
        const seenContracts = new Set();
        for (const post of posts) {
          const matches = (post.text || "").match(/\b0x[a-fA-F0-9]{40}\b/g) || [];
          for (const address of matches) {
            const normalized = address.toLowerCase();
            if (seenContracts.has(normalized)) continue;
            seenContracts.add(normalized);
            contracts.push({
              address,
              post_url: `https://x.com/${encodeURIComponent(user.username)}/status/${post.id}`,
              post_date: post.created_at || null,
              evidence_type: "public_post_mention",
              confidence: "mention_only"
            });
          }
        }

        const ageSignal = ageDays === null ? 0 : Math.min(25, (ageDays / 365) * 25);
        const activitySignal = Math.min(25, (postCount / 2000) * 25);
        const engagementSignal = engagementRate === null ? 0 : Math.min(25, Math.log10(1 + engagementRate) * 12);
        const audienceSignal = Math.min(25, Math.log10(1 + followerCount) * 5);
        const availableSignals = [
          ageDays !== null,
          Number.isFinite(postCount),
          engagementRate !== null,
          Number.isFinite(followerCount)
        ].filter(Boolean).length;
        const score = availableSignals
          ? Math.round((ageSignal + activitySignal + engagementSignal + audienceSignal) / 100 * 100)
          : null;

        const recentPosts = posts.slice(0, 10).map(post => {
          const p = post.public_metrics || {};
          return {
            id: post.id,
            text: post.text || "",
            created_at: post.created_at || null,
            url: `https://x.com/${encodeURIComponent(user.username)}/status/${post.id}`,
            metrics: {
              likes: p.like_count || 0,
              replies: p.reply_count || 0,
              reposts: p.retweet_count || 0,
              quotes: p.quote_count || 0
            }
          };
        });

        return json({
          username: user.username,
          status: postsNotice ? "PARTIAL LIVE DATA" : "LIVE X DATA",
          score,
          summary: "A preliminary signal score based on public account age, audience size, posting volume and recent engagement. It is not a credibility or identity verification.",
          account: {
            id: user.id,
            name: user.name,
            description: user.description || "",
            location: user.location || "",
            profile_image_url: user.profile_image_url || "",
            verified: Boolean(user.verified),
            created_at: user.created_at || null,
            age_days: ageDays,
            followers: followerCount,
            following: followingCount,
            posts_total: postCount,
            listed_count: metrics.listed_count || 0
          },
          metrics: [
            { label: "FOLLOWERS", value: compact(followerCount), detail: followerCount.toLocaleString("en-US") + " public followers" },
            { label: "FOLLOWING", value: compact(followingCount), detail: followingCount.toLocaleString("en-US") + " accounts" },
            { label: "ACCOUNT AGE", value: ageDays === null ? "—" : ageDays >= 365 ? (ageDays / 365).toFixed(1) + "y" : ageDays + "d", detail: createdAt ? "Since " + createdAt.toISOString().slice(0, 10) : "Creation date unavailable" },
            { label: "AVG. ENGAGEMENT", value: averageEngagement === null ? "—" : compact(Math.round(averageEngagement)), detail: engagementRate === null ? "No recent posts or follower baseline" : engagementRate.toFixed(3) + "% of followers per recent post" }
          ],
          recent_posts: recentPosts,
          contract_mentions: contracts,
          notices: [postsNotice, "Contract addresses are classified as public post mentions only. A mention does not prove deployment, ownership, endorsement or token launch."].filter(Boolean),
          disclaimer: "Preliminary public-data signal score, not a fraud verdict or identity guarantee. Recent-post coverage depends on your X API access tier. Historical username changes are not provided by this endpoint."
        });
      } catch (error) {
        return json({ error: error && error.message ? error.message : "Unexpected X API request failure." }, 502);
      }
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  }
};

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
