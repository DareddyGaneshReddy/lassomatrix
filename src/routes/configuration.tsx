import { createFileRoute } from "@tanstack/react-router";
import { ConfigurationPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/configuration")({
  head: () => ({
    meta: [
      { title: "LASSO configuration | LASSO MATRIX" },
      {
        name: "description",
        content: "Configure regularisation, cross-validation, convergence, and masked validation.",
      },
      { property: "og:title", content: "LASSO configuration | LASSO MATRIX" },
      {
        property: "og:description",
        content: "Configure regularisation, cross-validation, convergence, and masked validation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ConfigurationPage,
});
