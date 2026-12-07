/* One GROQ query against the CMS's published documents, for the pull scripts. */
import cms from "../lib/cms.json" with { type: "json" };

export async function query(groq, params = {}) {
  const url = new URL(`https://${cms.project}.api.sanity.io/v${cms.apiVersion}/data/query/${cms.dataset}`);
  url.searchParams.set("query", groq);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(`$${k}`, JSON.stringify(v));
  url.searchParams.set("perspective", "published");
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Sanity query failed (${res.status}): ${await res.text()}`);
  return (await res.json()).result;
}
