// Canonical skill normalization — pure, deterministic, no imports, no side effects.

// Tech names whose punctuation must be preserved before the generic punctuation-strip.
// Sorted by length desc at module init so longer patterns win (e.g. 'asp.net' before '.net').
const PROTECTED_MAP: Record<string, string> = {
  'node.js': 'nodejs',
  'react.js': 'reactjs',
  'vue.js': 'vuejs',
  'next.js': 'nextjs',
  'nuxt.js': 'nuxtjs',
  'express.js': 'expressjs',
  'three.js': 'threejs',
  'angular.js': 'angularjs',
  'asp.net': 'aspnet',
  '.net': 'dotnet',
  'c++': 'cplusplus',
  'c#': 'csharp',
  'f#': 'fsharp',
  'ci/cd': 'cicd',
}

const PROTECTED_PAIRS: Array<[string, string]> = Object.entries(PROTECTED_MAP).sort(
  ([a], [b]) => b.length - a.length
)

/** NFKC + lowercase → protect punctuated tech names → strip remaining punctuation → collapse spaces. */
export function normalize(raw: string): string {
  let s = raw.normalize('NFKC').toLowerCase()
  for (const [from, to] of PROTECTED_PAIRS) {
    s = s.replaceAll(from, to)
  }
  s = s.replace(/[^a-z0-9 ]+/g, ' ')
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * ~40 hand-curated abbreviation aliases.
 * Keys: already-normalized forms. Values: canonical forms (re-normalized on lookup).
 * Covers high-frequency abbreviations only — the LLM judge handles open-ended synonyms/equivalence.
 */
export const ALIASES: Record<string, string> = {
  // Kubernetes
  k8s: 'kubernetes',
  // Databases
  pg: 'postgresql',
  postgres: 'postgresql',
  psql: 'postgresql',
  mongo: 'mongodb',
  mssql: 'sql server',
  // Languages
  ts: 'typescript',
  js: 'javascript',
  py: 'python',
  // Frameworks / runtimes (keys are normalized forms from PROTECTED_MAP)
  nodejs: 'node',
  reactjs: 'react',
  vuejs: 'vue',
  nextjs: 'next',
  nuxtjs: 'nuxt',
  angularjs: 'angular',
  expressjs: 'express',
  // Query languages
  gql: 'graphql',
  // ML / AI
  tf: 'tensorflow',
  sklearn: 'scikit learn',
  // REST
  restful: 'rest',
  // CI/CD — map common long-forms to the PROTECTED-normalized 'cicd'
  'continuous integration': 'cicd',
  'continuous delivery': 'cicd',
  'continuous deployment': 'cicd',
  // OOP
  'object oriented': 'oop',
  'object oriented programming': 'oop',
  // Cloud
  'google cloud': 'gcp',
  'amazon web services': 'aws',
  // Version control
  github: 'github',
  gitlab: 'gitlab',
  bitbucket: 'bitbucket',
}

/**
 * Single-hop canonical form: normalize → ALIASES lookup → re-normalize.
 * Idempotent: canonical(canonical(x)) === canonical(x) for all x.
 * Examples: k8s→kubernetes, postgres→postgresql, node.js→node, java stays java.
 */
export function canonical(raw: string): string {
  const n = normalize(raw)
  const aliased = ALIASES[n]
  return aliased !== undefined ? normalize(aliased) : n
}
