import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "../server.js";
import { handleAssistant } from "../api/assistant.js";
import { handleSearch } from "../api/search.js";
import { generateResearchBrief, validateAssistantInput } from "../src/assistant.js";
import { allowRequest } from "../src/rate-limit.js";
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

test("validates the AI question and reassembles OpenAlex inverted-index abstracts", () => {
  assert.equal(validateAssistantInput({
    question: "What are current methods for evaluation?",
    discipline: "Computer science",
    years: "3",
  }).ok, true);
  assert.equal(validateAssistantInput({
    question: "short",
    discipline: "Computer science",
    years: "3",
  }).ok, false);
  const [paper] = normalizeWorks({
    results: [{
      title: "Abstract paper",
      abstract_inverted_index: { methods: [2], New: [0], work: [1] },
    }],
  }, { includeAbstract: true });
  assert.equal(paper.abstract, "New work methods");
});

test("generates a research brief grounded in retrieved papers", async () => {
  const requests = [];
  const result = await generateResearchBrief({
    question: "What methods are used to improve graph interpretability?",
    discipline: "Computer science",
    years: "3",
  }, {
    env: { OPENAI_API_KEY: "test-secret", OPENAI_MODEL: "test-model" },
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), options });
      if (requests.length === 1) {
        return Response.json({
          results: [{
            id: "https://openalex.org/W123",
            doi: "https://doi.org/10.1000/test",
            title: "Interpretable graph learning",
            publication_year: 2025,
            cited_by_count: 11,
            authorships: [{ author: { display_name: "A. Author" } }],
            abstract_inverted_index: { explanation: [2], "We": [0], compare: [1] },
          }],
        });
      }
      const requestBody = JSON.parse(options.body);
      assert.equal(options.headers.authorization, "Bearer test-secret");
      assert.equal(requestBody.model, "test-model");
      assert.match(requestBody.messages[1].content, /We compare explanation/);
      return Response.json({
        choices: [{ message: { content: "Methods are compared in [1]." } }],
      });
    },
  });

  assert.equal(result.status, 200);
  assert.match(result.payload.answer, /\[1\]/);
  assert.equal(result.payload.sources[0].title, "Interpretable graph learning");
  assert.equal(requests.length, 2);
  assert.equal(new URL(requests[0].url).searchParams.get("per-page"), "8");
  assert.match(new URL(requests[0].url).searchParams.get("select"), /abstract_inverted_index/);
});

test("does not call providers when the private AI key is missing", async () => {
  let fetchCalls = 0;
  const result = await generateResearchBrief({
    question: "What methods are used to improve graph interpretability?",
    discipline: "Computer science",
    years: "3",
  }, { env: {}, fetchImpl: async () => { fetchCalls += 1; } });
  assert.equal(result.status, 503);
  assert.match(result.payload.error, /OPENAI_API_KEY/);
  assert.equal(fetchCalls, 0);
});

test("applies a bounded per-client request window", () => {
  const key = `rate-limit-test-${Date.now()}`;
  assert.equal(allowRequest(key, { limit: 2, windowMs: 1000, now: 10 }), true);
  assert.equal(allowRequest(key, { limit: 2, windowMs: 1000, now: 11 }), true);
  assert.equal(allowRequest(key, { limit: 2, windowMs: 1000, now: 12 }), false);
  assert.equal(allowRequest(key, { limit: 2, windowMs: 1000, now: 1010 }), true);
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

test("Vercel assistant function enforces POST and forwards AI service results", async () => {
  const methodResponse = mockResponse();
  await handleAssistant({ method: "GET" }, methodResponse, { env: {} });
  assert.equal(methodResponse.statusCode, 405);
  assert.equal(methodResponse.headers.Allow, "POST");

  const response = mockResponse();
  await handleAssistant({
    method: "POST",
    body: {
      question: "What methods are used to improve graph interpretability?",
      discipline: "Computer science",
      years: "3",
    },
  }, response, { env: {} });
  assert.equal(response.statusCode, 503);
  assert.match(response.body.error, /OPENAI_API_KEY/);

  const clientIp = `test-ip-${Date.now()}`;
  let finalResponse;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    finalResponse = mockResponse();
    await handleAssistant({
      method: "POST",
      ip: clientIp,
      body: {
        question: "What methods are used to improve graph interpretability?",
        discipline: "Computer science",
        years: "3",
      },
    }, finalResponse, { env: {} });
  }
  assert.equal(finalResponse.statusCode, 429);
  assert.equal(finalResponse.headers["Retry-After"], "60");
});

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
  const searchModule = await fetch(`${origin}/src/search.js`);
  assert.equal(searchModule.status, 200);
  assert.match(await searchModule.text(), /buildOpenAlexUrl/);
});

test("local assistant route rejects malformed JSON and reports missing provider setup", async () => {
  const localServer = createServer({ assistantOptions: { env: {} } });
  await new Promise((resolve) => localServer.listen(0, "127.0.0.1", resolve));
  try {
    const origin = `http://127.0.0.1:${localServer.address().port}`;
    const invalid = await fetch(`${origin}/api/assistant`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{invalid",
    });
    assert.equal(invalid.status, 400);

    const missingKey = await fetch(`${origin}/api/assistant`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        question: "What methods are used to improve graph interpretability?",
        discipline: "Computer science",
        years: "3",
      }),
    });
    assert.equal(missingKey.status, 503);
    assert.match((await missingKey.json()).error, /OPENAI_API_KEY/);
  } finally {
    await new Promise((resolve) => localServer.close(resolve));
  }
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
