# Fieldnotes

Fieldnotes is a lightweight search engine for recent scholarly papers. Search by a research interest and broad discipline, then inspect source links and publication metadata. It uses OpenAlex's public API and requires no account or API key. This MVP does not call an LLM or generate citations; results are records returned by OpenAlex.

## Run locally

Requires Node.js 18.17 or newer. No package installation is needed.

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT` to use another port.

## Search and ranking

The server searches OpenAlex works using the chosen discipline and research interest, filters to the selected publication window, and requests up to 25 results. Results are ordered by OpenAlex's reported citation count, with publication year as a tie-breaker. This is a transparent attention/impact signal—not a rating, peer-review score, or claim of research quality. OpenAlex does not provide personal paper ratings here.

Metadata and citation counts come from OpenAlex and may be incomplete, delayed, or different from publisher records. Coverage is not exhaustive, particularly for very recent work. Each available paper link points to its landing page, DOI, or OpenAlex record. Check the linked source before relying on a citation.

## Tests

```sh
npm test
```

The tests cover input validation, query construction, response normalization, the HTTP search flow, and upstream failure handling without making live API calls.

## Deploy for a public demo

Every push to `main` automatically tests and deploys a static version to GitHub Pages. Once the first deployment succeeds, share this stable URL with recruiters:

[https://synpmk.github.io/research-paper-search/](https://synpmk.github.io/research-paper-search/)

The Pages build runs the test suite before deploying. It uses no secrets or paid hosting account: GitHub Pages serves the static UI, which queries OpenAlex's public API directly (OpenAlex permits browser CORS requests). The local Node server and serverless route remain available for other deployment options. The live demo depends on GitHub Pages and OpenAlex availability.
