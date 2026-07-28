import { defineConfig } from "tsup";

export default defineConfig({
  clean: true,
  dts: {
    compilerOptions: {
      composite: false,
      rootDir: "../..",
    },
    resolve: [/^@soubi\//u],
  },
  entry: {
    adapters: "src/public-adapters.ts",
    cli: "src/index.ts",
    compiler: "src/public-compiler.ts",
    core: "src/public-core.ts",
    index: "src/public.ts",
    runtime: "src/public-runtime.ts",
  },
  format: ["esm"],
  noExternal: [/^@soubi\//u],
  outDir: "dist",
  platform: "node",
  sourcemap: true,
  splitting: true,
  target: "node20",
});
