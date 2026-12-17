import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "../server.js";
import { handleSearch } from "../api/search.js";
import { buildOpenAlexUrl, normalizeWorks, validateSearch } from "../src/search.js";

const validInput = {
  interest: "  neural   networks ",
  discipline: "Computer science",
  years: "3",
};

test("validates and normalizes user search input", () => {
  const result = validateSearch(validInput);
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    interest: "neural networks",
    discipline: "Computer science",
    years: 3,
  });
});

test("rejects short interests, unknown disciplines, and invalid ranges", () => {
  assert.equal(validateSearch({ ...validInput, interest: "AI" }).ok, false);
  assert.equal(validateSearch({ ...validInput, discipline: "Other" }).ok, false);
  assert.equal(validateSearch({ ...validInput, years: "100" }).ok, false);
});

test("builds a bounded OpenAlex query with an explicit date cutoff and citation sort", () => {
  const url = buildOpenAlexUrl(
    { interest: "neural networks", discipline: "Computer science", years: 3 },
    new Date("2026-06-15T00:00:00.000Z"),
  );
  assert.equal(url.hostname, "api.openalex.org");
  assert.equal(url.searchParams.get("search"), "Computer science neural networks");
  assert.equal(url.searchParams.get("filter"), "from_publication_date:2023-06-15");
  assert.equal(url.searchParams.get("sort"), "cited_by_count:desc");
  assert.equal(url.searchParams.get("per-page"), "25");
});

test("normalizes real work metadata and omits malformed records", () => {
  const papers = normalizeWorks({
    results: [
      {
        id: "https://openalex.org/W1",
        doi: "https://doi.org/10.1000/example",
        title: "  A study ",
        publication_year: 2025,
        publication_date: "2025-02-01",
        cited_by_count: 7,
        authorships: [{ author: { display_name: "A. Researcher" } }],
        primary_location: {
          landing_page_url: "https://publisher.test/paper",
          source: { display_name: "Research Journal" },
        },
        open_access: { is_oa: true },
      },
      { title: " " },
      { title: "Uncounted work", cited_by_count: null },
    ],
  });
  assert.equal(papers.length, 2);
  assert.equal(papers[0].title, "A study");
  assert.equal(papers[0].citationCount, 7);
  assert.equal(papers[0].paperUrl, "https://publisher.test/paper");
  assert.equal(papers[0].authors[0], "A. Researcher");
  assert.equal(papers[1].citationCount, null);
});

test("returns no fabricated records for an invalid upstream payload", () => {
  assert.deepEqual(normalizeWorks({ results: "not-an-array" }), []);
  assert.deepEqual(normalizeWorks(null), []);
});

function mockResponse() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("Vercel search function validates and returns OpenAlex records", async () => {
  const response = mockResponse();
  await handleSearch(
    {
      method: "GET",
      query: { interest: "neural networks", discipline: "Computer science", years: "3" },
    },
    response,
    async () => Response.json({
      results: [{ title: "Serverless paper", publication_year: 2025, cited_by_count: 3 }],
    }),
  );
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.body.papers[0].title, "Serverless paper");
});

test("Vercel search function rejects unsupported methods and invalid input", async () => {
  const methodResponse = mockResponse();
  await handleSearch({ method: "POST", query: {} }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);
  assert.equal(methodResponse.headers.Allow, "GET");

  const inputResponse = mockResponse();
  await handleSearch(
    { method: "GET", query: { interest: "x", discipline: "Computer science", years: "3" } },
    inputResponse,
  );
  assert.equal(inputResponse.statusCode, 400);
});

let server;
let origin;
let upstreamUrl;

before(async () => {
  server = createServer({
    fetchImpl: async (url) => {
      upstreamUrl = url;
      return Response.json({
        results: [
          {
            id: "https://openalex.org/W2",
            title: "A verified paper",
            publication_year: 2024,
            cited_by_count: 2,
          },
        ],
      });
    },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("search endpoint validates input and returns normalized upstream papers", async () => {
  const invalid = await fetch(`${origin}/api/search?interest=x&discipline=Computer+science&years=3`);
  assert.equal(invalid.status, 400);

  const response = await fetch(
    `${origin}/api/search?interest=neural+networks&discipline=Computer+science&years=3`,
  );
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.papers[0].title, "A verified paper");
  assert.equal(data.source, "OpenAlex");
  assert.equal(new URL(upstreamUrl).searchParams.get("sort"), "cited_by_count:desc");
});

test("serves the application shell", async () => {
  const response = await fetch(origin);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Find the work/);
});

test("turns upstream errors into a clear service response", async () => {
  const failingServer = createServer({
    fetchImpl: async () => new Response(null, { status: 503 }),
  });
  await new Promise((resolve) => failingServer.listen(0, "127.0.0.1", resolve));
  try {
    const response = await fetch(
      `http://127.0.0.1:${failingServer.address().port}/api/search?interest=neural+networks&discipline=Computer+science&years=3`,
    );
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /temporarily unavailable/i);
  } finally {
    await new Promise((resolve) => failingServer.close(resolve));
  }
});
