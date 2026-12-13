import type { Metadata, Viewport } from "next";
import { Anek_Latin } from "next/font/google";
import { Providers } from "@/components/providers/providers";
import { ServiceWorker } from "@/components/pwa/service-worker";
import { UpdateWatcher } from "@/components/pwa/update-watcher";
import { STUDIO_NAME } from "@/components/brand/built-by";
import "./globals.css";

/** Anek Latin by Ek Type (Mumbai): one family, width axis for condensed figures. */
const anek = Anek_Latin({
  variable: "--font-anek",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "FinSight", template: "%s · FinSight" },
  description:
    "Your personal finance analyst: income, spending, savings, net worth and what's coming up, calculated from your own records.",
  applicationName: "FinSight",
  authors: [{ name: STUDIO_NAME }],
  creator: STUDIO_NAME,
  publisher: STUDIO_NAME,
  appleWebApp: { capable: true, title: "FinSight", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eeeeea" },
    { media: "(prefers-color-scheme: dark)", color: "#141129" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" suppressHydrationWarning className={`${anek.variable} h-full antialiased`}>
      <body className="min-h-full bg-background font-sans text-foreground">
        <Providers>{children}</Providers>
        <ServiceWorker enabled={process.env.NODE_ENV === "production" || process.env.FINSIGHT_ENABLE_SW === "1"} />
        <UpdateWatcher enabled={process.env.NODE_ENV === "production" || process.env.FINSIGHT_ENABLE_SW === "1"} />
      </body>
    </html>
  );
}
