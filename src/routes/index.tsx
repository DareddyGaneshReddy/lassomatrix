import { createFileRoute } from "@tanstack/react-router";
import { OverviewPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Workspace overview | LASSO MATRIX" },
      {
        name: "description",
        content: "Your research workspace for genuine high-dimensional LASSO imputation.",
      },
      { property: "og:title", content: "Workspace overview | LASSO MATRIX" },
      {
        property: "og:description",
        content: "Your research workspace for genuine high-dimensional LASSO imputation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OverviewPage,
});
