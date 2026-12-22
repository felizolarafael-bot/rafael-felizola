import type { NextConfig } from "next";

// Exportacao estatica para o GitHub Pages (FAROL_EXPORT=1): a edicao e gerada
// no build, todo dia util, e servida como pagina pronta em farol-edicao/.
const exporting = process.env.FAROL_EXPORT === "1";
const basePath = process.env.FAROL_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  cacheComponents: !exporting,
  partialPrefetching: !exporting,
  ...(exporting
    ? {
        output: "export" as const,
        trailingSlash: true,
        ...(basePath ? { basePath, assetPrefix: basePath } : {}),
      }
    : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
