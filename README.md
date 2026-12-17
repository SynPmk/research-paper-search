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

The project is configured for Vercel: the static UI is hosted at the project root and `/api/search` runs as a serverless Node.js function. No secrets or environment variables are needed.

1. Import `SynPmk/research-paper-search` at [vercel.com/new](https://vercel.com/new) and deploy with the defaults.
2. Share the generated `*.vercel.app` URL with recruiters. Vercel will redeploy from pushes to the production branch; enable GitHub integration when importing.
3. Use **Settings → Domains** in Vercel if you want to attach a custom domain.

The repository's GitHub Actions workflow runs the test suite on pushes to `main` and on pull requests. The Vercel project itself is owned by the account that imports the repository; a GitHub repository alone cannot provision or guarantee a live hosting URL. The public OpenAlex API and Vercel availability remain external dependencies.
