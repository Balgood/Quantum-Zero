export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") return json({ ok: true, service: "x-score-checker" });
    if (url.pathname === "/api/analyze" && request.method === "GET") {
      const username = (url.searchParams.get("username") || "").replace(/^@/, "");
      if (!/^[A-Za-z0-9_]{1,15}$/.test(username)) return json({ error: "Invalid X username." }, 400);
      // Deliberately do not fabricate scores. Connect an authorized X data provider before returning a real report.
      if (!env.X_API_BEARER_TOKEN) return json({
        error: "X data provider is not configured yet. Add X_API_BEARER_TOKEN as a Worker secret to enable account analysis.",
        setup_required: true,
        username
      }, 503);
      return json({ error: "X provider adapter is not implemented yet. Configure the provider endpoint and response mapping before enabling analysis.", setup_required: true }, 501);
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", {status:404});
  }
};
function json(data, status=200) {
  return new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
}