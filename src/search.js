const DISCIPLINES = new Set([
  "Any discipline",
  "Biology & life sciences",
  "Computer science",
  "Economics & business",
  "Engineering",
  "Environmental science",
  "Medicine & health",
  "Physics & astronomy",
  "Psychology",
  "Social sciences",
]);

const YEAR_OPTIONS = new Set(["1", "3", "5", "10"]);

export function validateSearch({ interest, discipline, years }) {
  if (typeof interest !== "string") {
    return { ok: false, error: "Enter a research interest to search." };
  }
  const cleanInterest = interest.trim().replace(/\s+/g, " ");
  if (cleanInterest.length < 3 || cleanInterest.length > 160) {
    return {
      ok: false,
      error: "Research interest must be between 3 and 160 characters.",
    };
  }
  if (typeof discipline !== "string" || !DISCIPLINES.has(discipline)) {
    return { ok: false, error: "Choose a listed discipline." };
  }
  if (typeof years !== "string" || !YEAR_OPTIONS.has(years)) {
    return { ok: false, error: "Choose a valid publication date range." };
  }
  return {
    ok: true,
    value: { interest: cleanInterest, discipline, years: Number(years) },
  };
}

export function buildOpenAlexUrl({ interest, discipline, years }, now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  const fromDate = cutoff.toISOString().slice(0, 10);
  const terms = discipline === "Any discipline"
    ? interest
    : `${discipline} ${interest}`;
  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search", terms);
  url.searchParams.set("filter", `from_publication_date:${fromDate}`);
  url.searchParams.set("sort", "cited_by_count:desc");
  url.searchParams.set("per-page", "25");
  url.searchParams.set(
    "select",
    "id,doi,title,publication_year,publication_date,cited_by_count,authorships,primary_location,open_access",
  );
  return url;
}

export function normalizeWorks(payload) {
  if (!payload || !Array.isArray(payload.results)) return [];

  return payload.results
    .filter((work) => work && typeof work.title === "string" && work.title.trim())
    .map((work) => {
      const authors = Array.isArray(work.authorships)
        ? work.authorships
            .map((authorship) => authorship?.author?.display_name)
            .filter((name) => typeof name === "string" && name.trim())
        : [];
      const doi = typeof work.doi === "string" ? work.doi : null;
      const openAlexUrl = typeof work.id === "string" ? work.id : null;
      const landingPageUrl = work.primary_location?.landing_page_url;

      return {
        title: work.title.trim(),
        year: Number.isInteger(work.publication_year) ? work.publication_year : null,
        publicationDate:
          typeof work.publication_date === "string" ? work.publication_date : null,
        citationCount:
          Number.isFinite(work.cited_by_count) && work.cited_by_count >= 0
            ? work.cited_by_count
            : null,
        authors,
        venue: work.primary_location?.source?.display_name ?? null,
        doi,
        paperUrl:
          (typeof landingPageUrl === "string" && landingPageUrl) ||
          doi ||
          openAlexUrl,
        openAlexUrl,
        isOpenAccess: work.open_access?.is_oa === true,
      };
    })
    .sort((a, b) => {
      const citations = (b.citationCount ?? -1) - (a.citationCount ?? -1);
      return citations || (b.year ?? 0) - (a.year ?? 0);
    });
}
