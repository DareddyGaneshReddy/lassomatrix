import { createFileRoute } from "@tanstack/react-router";
import { PreprocessingPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/preprocessing")({
  head: () => ({
    meta: [
      { title: "Data preprocessing | LASSO MATRIX" },
      {
        name: "description",
        content: "Review leakage-safe predictor preparation without destructive dataset changes.",
      },
      { property: "og:title", content: "Data preprocessing | LASSO MATRIX" },
      {
        property: "og:description",
        content: "Review leakage-safe predictor preparation without destructive dataset changes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PreprocessingPage,
});
