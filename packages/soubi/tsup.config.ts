import { defineConfig } from "tsup";

export default defineConfig({
  clean: true,
  dts: {
    compilerOptions: {
      composite: false,
      rootDir: "src",
    },
  },
  entry: {
    cli: "src/index.ts",
    compiler: "src/public-compiler.ts",
    index: "src/public.ts",
  },
  format: ["esm"],
  outDir: "dist",
  platform: "node",
  sourcemap: true,
  splitting: true,
  target: "node20",
});
