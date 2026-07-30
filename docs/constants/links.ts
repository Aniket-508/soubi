export const GITHUB = {
  BRANCH: "main",
  DOCS_PATH: "docs/content/docs",
  OWNER: "tarkaworks",
  REPOSITORY: "soubi",
} as const;

export const LINKS = {
  ANIKET: "https://www.aniketpawar.com/",
  GITHUB: `https://github.com/${GITHUB.OWNER}/${GITHUB.REPOSITORY}`,
  LICENSE: `https://github.com/${GITHUB.OWNER}/${GITHUB.REPOSITORY}/blob/${GITHUB.BRANCH}/LICENSE`,
  NPM: "https://www.npmjs.com/package/soubi",
  TARKA_WORKS: "https://github.com/tarkaworks",
  X: "https://x.com/tarkaworks",
} as const;
