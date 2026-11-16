import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "The science of intelligent imputation | LASSO MATRIX" },
      {
        name: "description",
        content:
          "Understand sparse LASSO regression and honest validation for high-dimensional data.",
      },
      { property: "og:title", content: "The science of intelligent imputation | LASSO MATRIX" },
      {
        property: "og:description",
        content:
          "Understand sparse LASSO regression and honest validation for high-dimensional data.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AboutPage,
});
