import { buildOpenAlexUrl, normalizeWorks } from "./src/search.js";

const form = document.querySelector("#search-form");
const results = document.querySelector("#results");
const resultsSection = document.querySelector(".results-section");
const assistantForm = document.querySelector("#assistant-form");
const assistantResult = document.querySelector("#assistant-result");

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatNumber(value) {
  return new Intl.NumberFormat().format(value);
}

function renderPaper(paper, index) {
  const authors = paper.authors.length
    ? `${paper.authors.slice(0, 4).join(", ")}${paper.authors.length > 4 ? " et al." : ""}`
    : "Author details unavailable";
  const citationLabel = paper.citationCount === null
    ? "Citation count unavailable"
    : `${formatNumber(paper.citationCount)} citations`;
  const safeUrl = paper.paperUrl && /^https?:\/\//i.test(paper.paperUrl)
    ? paper.paperUrl
    : null;

  return `<article class="paper-card">
    <div class="paper-index">${String(index + 1).padStart(2, "0")}</div>
    <div class="paper-content">
      <div class="paper-meta">
        <span>${paper.year ?? "Year unavailable"}</span>
        ${paper.venue ? `<span class="meta-separator">·</span><span>${escapeHtml(paper.venue)}</span>` : ""}
        ${paper.isOpenAccess ? '<span class="open-access">OPEN ACCESS</span>' : ""}
      </div>
      <h3>${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(paper.title)}</a>` : escapeHtml(paper.title)}</h3>
      <p class="paper-authors">${escapeHtml(authors)}</p>
      <div class="paper-bottom">
        <span class="citation-count"><span class="citation-glyph" aria-hidden="true">↗</span> ${escapeHtml(citationLabel)}</span>
        ${paper.doi ? `<a class="doi-link" href="${escapeHtml(paper.doi)}" target="_blank" rel="noopener noreferrer">DOI <span aria-hidden="true">↗</span></a>` : ""}
      </div>
    </div>
  </article>`;
}

function renderResults(data, formValues) {
  const papers = Array.isArray(data.papers) ? data.papers : [];
  const dateRange = formValues.years === "1" ? "past year" : `past ${formValues.years} years`;
  const date = data.searchedAt
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.searchedAt))
    : "just now";

  if (!papers.length) {
    results.innerHTML = `<div class="empty-state"><div class="empty-mark">∅</div><h2>No papers found in that window.</h2><p>Try broadening your terms or choosing a longer publication range.</p></div>`;
    return;
  }

  results.innerHTML = `<div class="results-heading">
    <div><div class="eyebrow"><span class="eyebrow-line"></span> Search results</div><h2>Recent work worth exploring<span class="heading-period">.</span></h2></div>
    <div class="result-count">${papers.length} papers <span>·</span> ${escapeHtml(dateRange)}</div>
  </div>
  <div class="result-context">
    <span>Ranked by citation count <span class="context-divider">/</span> Tie-break: newest first</span>
    <span>OpenAlex data retrieved ${escapeHtml(date)}</span>
  </div>
  <div class="paper-list">${papers.map(renderPaper).join("")}</div>
  <p class="results-limit">Showing up to 25 matches. Citation counts are cumulative and may lag publication; results reflect OpenAlex coverage, not every paper published.</p>`;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;

  const formValues = Object.fromEntries(new FormData(form));
  const params = new URLSearchParams(formValues);
  resultsSection.setAttribute("aria-busy", "true");
  results.innerHTML = `<div class="loading-state"><span class="spinner" aria-hidden="true"></span><span>Looking across recent research…</span></div>`;

  try {
    const isGitHubPages = window.location.hostname.endsWith(".github.io");
    const endpoint = isGitHubPages
      ? buildOpenAlexUrl({
          interest: formValues.interest,
          discipline: formValues.discipline,
          years: Number(formValues.years),
        })
      : `/api/search?${params}`;
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(15_000) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Search failed. Please try again.");
    const data = isGitHubPages
      ? { papers: normalizeWorks(payload), searchedAt: new Date().toISOString() }
      : payload;
    renderResults(data, formValues);
  } catch (error) {
    results.innerHTML = `<div class="error-state"><div class="error-mark">!</div><div><h2>Search couldn’t be completed.</h2><p>${escapeHtml(error.message || "Check your connection and try again.")}</p></div></div>`;
  } finally {
    resultsSection.setAttribute("aria-busy", "false");
  }
});

assistantForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!assistantForm.reportValidity()) return;

  if (window.location.hostname.endsWith(".github.io")) {
    assistantResult.innerHTML = `<div class="error-state"><div class="error-mark">!</div><div><h2>AI answers aren’t configured on this static demo.</h2><p>Deploy the repository to Vercel and set the server-side <code>OPENAI_API_KEY</code> as described in the <a href="https://github.com/SynPmk/research-paper-search#deploy-the-ai-enabled-demo">deployment guide</a>. Use the Vercel URL for the AI-enabled demo.</p></div></div>`;
    return;
  }

  const body = {
    question: new FormData(assistantForm).get("question"),
    discipline: document.querySelector("#discipline").value,
    years: document.querySelector("#years").value,
  };
  assistantResult.innerHTML = `<div class="loading-state"><span class="spinner" aria-hidden="true"></span><span>Reviewing recent papers and preparing a sourced brief…</span></div>`;

  try {
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "The research brief could not be generated.");

    const sources = Array.isArray(data.sources) ? data.sources : [];
    const sourceList = sources.length
      ? `<div class="ai-sources"><h3>Sources retrieved from OpenAlex</h3><ol>${sources.map((source) => {
          const safeUrl = source.paperUrl && /^https?:\/\//i.test(source.paperUrl)
            ? source.paperUrl
            : null;
          const title = `${escapeHtml(source.title)}${source.year ? ` (${escapeHtml(source.year)})` : ""}`;
          return `<li>${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${title}</a>` : title}${source.venue ? ` <span>· ${escapeHtml(source.venue)}</span>` : ""}</li>`;
        }).join("")}</ol></div>`
      : "";
    assistantResult.innerHTML = `<article class="ai-answer"><div class="ai-answer-label">Research brief${data.model ? ` · ${escapeHtml(data.model)}` : ""}</div><p>${escapeHtml(data.answer).replace(/\n/g, "<br>")}</p>${sourceList}</article>`;
  } catch (error) {
    assistantResult.innerHTML = `<div class="error-state"><div class="error-mark">!</div><div><h2>Couldn’t generate a research brief.</h2><p>${escapeHtml(error.message || "Check the connection and server configuration, then try again.")}</p></div></div>`;
  }
});
