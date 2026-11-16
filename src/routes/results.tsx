import { createFileRoute } from "@tanstack/react-router";
import { ResultsPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/results")({
  head: () => ({
    meta: [
      { title: "Results and exports | LASSO MATRIX" },
      {
        name: "description",
        content: "Review genuine imputation results and download Excel, CSV, and PDF reports.",
      },
      { property: "og:title", content: "Results and exports | LASSO MATRIX" },
      {
        property: "og:description",
        content: "Review genuine imputation results and download Excel, CSV, and PDF reports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResultsPage,
});
