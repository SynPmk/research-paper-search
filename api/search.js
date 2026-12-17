import {
  buildOpenAlexUrl,
  normalizeWorks,
  validateSearch,
} from "../src/search.js";

export async function handleSearch(request, response, fetchImpl = fetch) {
  response.setHeader("Cache-Control", "no-store");

  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.status(405).json({ error: "Only GET requests are supported." });
    return;
  }

  const input = validateSearch({
    interest: request.query?.interest,
    discipline: request.query?.discipline,
    years: request.query?.years,
  });

  if (!input.ok) {
    response.status(400).json({ error: input.error });
    return;
  }

  try {
    const upstream = await fetchImpl(buildOpenAlexUrl(input.value), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });

    if (!upstream.ok) {
      response.status(502).json({
        error: "The scholarly-paper service is temporarily unavailable. Please try again.",
      });
      return;
    }

    response.status(200).json({
      papers: normalizeWorks(await upstream.json()),
      searchedAt: new Date().toISOString(),
      source: "OpenAlex",
    });
  } catch {
    response.status(502).json({
      error: "Could not reach the scholarly-paper service. Check your connection and try again.",
    });
  }
}

export default handleSearch;
