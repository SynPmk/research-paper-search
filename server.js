import { createServer as createHttpServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildOpenAlexUrl,
  normalizeWorks,
  validateSearch,
} from "./src/search.js";
import { generateResearchBrief } from "./src/assistant.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const staticFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/src/search.js", ["src/search.js", "text/javascript; charset=utf-8"]],
]);

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

export function createServer({ fetchImpl = fetch, assistantOptions = {} } = {}) {
  return createHttpServer(async (request, response) => {
    const requestUrl = new URL(request.url, "http://localhost");

    if (request.method !== "GET") {
      if (requestUrl.pathname === "/api/assistant") {
        if (request.method !== "POST") {
          response.setHeader("Allow", "POST");
          sendJson(response, 405, { error: "Only POST requests are supported." });
          return;
        }

        try {
          let body = "";
          for await (const chunk of request) {
            body += chunk;
            if (Buffer.byteLength(body) > 16_384) {
              sendJson(response, 413, { error: "Request body is too large." });
              return;
            }
          }
          const input = JSON.parse(body);
          const result = await generateResearchBrief(input, { ...assistantOptions, fetchImpl });
          sendJson(response, result.status, result.payload);
        } catch (error) {
          sendJson(
            response,
            error instanceof SyntaxError ? 400 : 502,
            { error: error instanceof SyntaxError ? "Request body must be valid JSON." : "The research assistant could not complete this request." },
          );
        }
        return;
      }

      sendJson(response, 405, { error: "Only GET requests are supported." });
      return;
    }

    if (requestUrl.pathname === "/api/search") {
      const input = validateSearch({
        interest: requestUrl.searchParams.get("interest"),
        discipline: requestUrl.searchParams.get("discipline"),
        years: requestUrl.searchParams.get("years"),
      });

      if (!input.ok) {
        sendJson(response, 400, { error: input.error });
        return;
      }

      try {
        const upstream = await fetchImpl(buildOpenAlexUrl(input.value), {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(12_000),
        });

        if (!upstream.ok) {
          sendJson(response, 502, {
            error: "The scholarly-paper service is temporarily unavailable. Please try again.",
          });
          return;
        }

        const payload = await upstream.json();
        const papers = normalizeWorks(payload);
        sendJson(response, 200, {
          papers,
          searchedAt: new Date().toISOString(),
          source: "OpenAlex",
        });
      } catch {
        sendJson(response, 502, {
          error: "Could not reach the scholarly-paper service. Check your connection and try again.",
        });
      }
      return;
    }

    const staticFile = staticFiles.get(requestUrl.pathname);
    if (!staticFile) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    try {
      const content = await readFile(join(root, staticFile[0]));
      response.writeHead(200, {
        "content-type": staticFile[1],
        "cache-control": "no-cache",
      });
      response.end(content);
    } catch {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end("Could not load the application.");
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => {
    console.log(`Research paper search is available at http://localhost:${port}`);
  });
}
