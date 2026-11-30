import type { Evidence } from "@/lib/agent/evidence";
import type { JobExtraction } from "@/lib/job-extraction";

import { termRegex } from "./evals/match";

// Many employers filter CVs by the job post's exact words before a person
// reads them. This checks which of the post's terms the CV actually uses,
// and splits the missing ones into "you have the proof, add the word" and
// "real gap, don't add it". No model call: same input, same answer.

/** Other ways CVs write the same thing. Keys are lower-case. */
const ALIASES: Record<string, string[]> = {
  javascript: ["javascript", "js", "es6", "ecmascript"],
  typescript: ["typescript", "ts"],
  "node.js": ["node.js", "nodejs", "node"],
  react: ["react", "react.js", "reactjs"],
  "next.js": ["next.js", "nextjs", "next"],
  "vue.js": ["vue.js", "vuejs", "vue"],
  angular: ["angular", "angularjs"],
  postgresql: ["postgresql", "postgres", "psql"],
  mysql: ["mysql"],
  mongodb: ["mongodb", "mongo"],
  kubernetes: ["kubernetes", "k8s"],
  aws: ["aws", "amazon web services"],
  gcp: ["gcp", "google cloud"],
  azure: ["azure"],
  "ci/cd": ["ci/cd", "cicd", "continuous integration", "github actions"],
  rest: ["rest", "restful", "rest api", "rest apis"],
  graphql: ["graphql"],
  "tailwind css": ["tailwind css", "tailwindcss", "tailwind"],
  css: ["css", "css3"],
  html: ["html", "html5"],
  python: ["python"],
  golang: ["golang", "go"],
  go: ["go", "golang"],
  "c#": ["c#", "csharp", ".net"],
  "machine learning": ["machine learning", "ml"],
  llm: ["llm", "llms", "large language model*"],
  "react native": ["react native", "react-native"],
};

/** "Next.js" and "NextJS" are one term. */
function key(term: string): string {
  return term.toLowerCase().replace(/\s+/g, " ").trim();
}

// Any spelling → its group: "REST APIs", "restful" and "REST" are one term.
const GROUP = new Map<string, string[]>();
for (const [main, aliases] of Object.entries(ALIASES)) {
  for (const alias of [main, ...aliases]) {
    if (!GROUP.has(alias)) GROUP.set(alias, aliases);
  }
}

function aliasesOf(term: string): string[] {
  const k = key(term);
  return GROUP.get(k) ?? GROUP.get(k.replace(/\.js$/, "")) ?? [k];
}

// Aliases that are also everyday words ("the rest of", "go live", "next
// steps") only count when written the way the technology is.
const EXACT_CASE: Record<string, RegExp> = {
  go: /(?<![A-Za-z0-9])Go(?![A-Za-z0-9-])/,
  rest: /(?<![A-Za-z0-9])REST(?![A-Za-z0-9])/,
  next: /(?<![A-Za-z0-9])Next(?![A-Za-z0-9-])(?=\s*(\.js|js|\/|,|\)|$))/m,
  node: /(?<![A-Za-z0-9])Node(?![A-Za-z0-9-])/,
  ts: /(?<![A-Za-z0-9])TS(?![A-Za-z0-9])/,
  js: /(?<![A-Za-z0-9])JS(?![A-Za-z0-9])/,
  ml: /(?<![A-Za-z0-9])ML(?![A-Za-z0-9])/,
};

function aliasRegex(alias: string): RegExp {
  return EXACT_CASE[alias] ?? termRegex(alias);
}

export function cvUsesTerm(term: string, cvText: string): boolean {
  return aliasesOf(term).some((alias) => aliasRegex(alias).test(cvText));
}

/**
 * The post's terms: the technologies it names (the extractor lists every
 * one, in its usual spelling). Requirement sentences aren't used: "work
 * without supervision" is not a word anyone filters a CV by.
 */
export function jobTerms(job: JobExtraction): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const term of job.stack) {
    // "Go" and "Golang" are one term.
    const canonical = [...aliasesOf(term)].sort().join("|");
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(term.trim());
  }
  return out;
}

export type KeywordTerm = {
  term: string;
  mustHave: boolean;
  /** Where the analysis found proof, if it did. */
  proof: { status: "met" | "partial"; ref: string | null } | null;
};

export type KeywordCheck = {
  total: number;
  /** In the CV already. */
  present: KeywordTerm[];
  /** Not in the CV, but proven elsewhere (repo code): add the word. */
  addThese: KeywordTerm[];
  /** Not in the CV and no proof found: a real gap, don't add it. */
  missing: KeywordTerm[];
  /** Share of the must-have terms in the CV (all terms if none are must-have), 0–100. */
  coverage: number;
  /** What coverage counts: "must-have" or "all". */
  coverageOf: "must-have" | "all";
};

export function keywordCheck(
  job: JobExtraction,
  evidence: Evidence[],
  cvText: string,
): KeywordCheck {
  const mustKeys = new Set(job.mustHave.map(key));
  const mustText = job.mustHave.join("\n");
  const terms = jobTerms(job).map((term): KeywordTerm => {
    // Proof for a term: a met or partial requirement that mentions it.
    const proven = evidence.find(
      (e) =>
        e.status !== "gap" &&
        aliasesOf(term).some((alias) => aliasRegex(alias).test(e.requirement)),
    );
    return {
      term,
      mustHave:
        mustKeys.has(key(term)) ||
        aliasesOf(term).some((alias) => aliasRegex(alias).test(mustText)),
      proof: proven
        ? {
            status: proven.status as "met" | "partial",
            ref: proven.source.ref,
          }
        : null,
    };
  });

  const present = terms.filter((t) => cvUsesTerm(t.term, cvText));
  const absent = terms.filter((t) => !cvUsesTerm(t.term, cvText));
  // Must-haves first: those are the words filters weigh most.
  const order = (a: KeywordTerm, b: KeywordTerm) =>
    Number(b.mustHave) - Number(a.mustHave);
  return {
    total: terms.length,
    present: present.sort(order),
    addThese: absent.filter((t) => t.proof).sort(order),
    missing: absent.filter((t) => !t.proof).sort(order),
    // A post naming 60 technologies would make an overall share
    // meaningless; the must-haves are what filters weigh.
    ...coverageOf(terms, present),
  };
}

function coverageOf(
  terms: KeywordTerm[],
  present: KeywordTerm[],
): Pick<KeywordCheck, "coverage" | "coverageOf"> {
  const must = terms.filter((t) => t.mustHave);
  const base = must.length ? must : terms;
  const hit = present.filter((t) => base.includes(t)).length;
  return {
    coverage: base.length ? Math.round((100 * hit) / base.length) : 100,
    coverageOf: must.length ? "must-have" : "all",
  };
}
