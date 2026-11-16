import { createFileRoute } from "@tanstack/react-router";
import { ProfilingPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/profiling")({
  head: () => ({
    meta: [
      { title: "Dataset profiling | LASSO MATRIX" },
      {
        name: "description",
        content:
          "Inspect missingness, data types, feature ratios, and column-level dataset statistics.",
      },
      { property: "og:title", content: "Dataset profiling | LASSO MATRIX" },
      {
        property: "og:description",
        content:
          "Inspect missingness, data types, feature ratios, and column-level dataset statistics.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProfilingPage,
});
