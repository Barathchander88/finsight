import type { MetadataRoute } from "next";

/** Install metadata: FinSight opens full screen on the spend screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FinSight",
    short_name: "FinSight",
    description: "Note a spend in seconds and see where your money stands.",
    start_url: "/spend?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#eeeeea",
    theme_color: "#241e4e",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Add a spend",
        short_name: "Spend",
        url: "/spend?source=shortcut",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      { name: "Overview", url: "/overview?source=shortcut", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
