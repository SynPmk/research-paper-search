# Fieldnotes

Fieldnotes searches real OpenAlex records and can use an OpenAI language model to synthesize a source-grounded research brief. Answers cite only the papers retrieved for the question; they are a starting point for reading, not a substitute for scholarly judgment.

## Run locally

Requires Node.js 18.17 or newer. No package installation is needed.

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT` to use another port.
To enable AI locally, set `OPENAI_API_KEY` in the server process environment before starting it (PowerShell: `$env:OPENAI_API_KEY = "<your-key>"; npm.cmd start`; macOS/Linux: `OPENAI_API_KEY="<your-key>" npm start`). Search works without the key; AI briefs return a clear configuration message until it is set.

## Search, ranking, and AI

Search retrieves up to 25 OpenAlex works using the chosen discipline and research interest, filters to the selected publication window, and orders them by reported citation count, then publication year. Citations are a transparent attention signal—not a rating, peer-review score, or claim of research quality. OpenAlex does not provide personal paper ratings here.

The AI assistant retrieves up to eight recent OpenAlex works and their available abstracts, then asks the configured OpenAI model for a concise synthesis with inline source numbers. It instructs the model to treat paper text as untrusted evidence, not instructions, and not to invent citations. Metadata and abstracts may be missing, incomplete, or delayed; model answers can still be mistaken. Always check linked sources.

The AI server endpoint requires an OpenAI API key. It is never sent to or embedded in the browser. The public GitHub Pages site can search OpenAlex, but static Pages cannot host a private model key; use the Vercel deployment for AI answers.

## Tests

```sh
npm test
```

The tests cover input validation, query construction, response normalization, the HTTP search flow, and upstream failure handling without making live API calls.

## Deploy the AI-enabled demo

1. Import this repository into [Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSynPmk%2Fresearch-paper-search) and deploy with the project root and default Node.js settings.
2. In Vercel, open **Project → Settings → Environment Variables**. Add `OPENAI_API_KEY` with your own OpenAI API key; optionally set `OPENAI_MODEL` (defaults to `gpt-4o-mini`). Apply it to Production and Preview as appropriate, then redeploy.
3. Open the Vercel deployment URL and try **Ask the research assistant**. Share that Vercel URL with recruiters; connect the repository to Vercel so pushes trigger fresh deployments.

Do not paste API keys into the website, commit them, or place them in frontend JavaScript. Keep the key only in Vercel's server-side environment-variable settings. OpenAI API usage may incur charges and is subject to your provider account's limits; configure provider spending limits before sharing a public AI endpoint. The AI request is bounded to eight sources and a short answer, with a best-effort limit of ten requests per minute per client IP per server instance. For a widely shared production service, configure additional rate limiting in the hosting provider because serverless instances do not share in-memory rate-limit state.

The existing public [GitHub Pages demo](https://synpmk.github.io/research-paper-search/) remains a no-key search-only fallback. Every push to `main` runs the tests and redeploys that static demo. For AI locally, set `OPENAI_API_KEY` in the server process environment before `npm start`; for production, use Vercel's environment settings.
