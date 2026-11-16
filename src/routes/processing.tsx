import { createFileRoute } from "@tanstack/react-router";
import { ProcessingPage } from "@/components/matrix/pages";

export const Route = createFileRoute("/processing")({
  head: () => ({
    meta: [
      { title: "Processing workspace | LASSO MATRIX" },
      {
        name: "description",
        content: "Monitor real Python LASSO training, validation, reconstruction, and exports.",
      },
      { property: "og:title", content: "Processing workspace | LASSO MATRIX" },
      {
        property: "og:description",
        content: "Monitor real Python LASSO training, validation, reconstruction, and exports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProcessingPage,
});
