import { createFileRoute } from "@tanstack/react-router";
import { UploadPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/upload")({
  head: () => ({
    meta: [
      { title: "Upload dataset | LASSO MATRIX" },
      {
        name: "description",
        content: "Upload CSV and Excel datasets for real Python profiling and LASSO imputation.",
      },
      { property: "og:title", content: "Upload dataset | LASSO MATRIX" },
      {
        property: "og:description",
        content: "Upload CSV and Excel datasets for real Python profiling and LASSO imputation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: UploadPage,
});
