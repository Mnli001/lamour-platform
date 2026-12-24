import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Cormorant_Garamond, Golos_Text } from "next/font/google";
import "./globals.css";

const display = Cormorant_Garamond({
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const sans = Golos_Text({
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const title = "L'AMOUR — Хосуудын хувийн дурсамжийн музей";
const description =
  "Хайртай хүнтэйгээ хамт авахуулсан зураг, бичлэг, сэтгэлийн үгээ 1D, 2D, 3D хувийн музей болгоод бэлэглээрэй.";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0a0306",
};

// og:image / twitter:image come from app/opengraph-image.png automatically.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://lamour-museum.com"),
  title,
  description,
  openGraph: { type: "website", siteName: "L'AMOUR", locale: "mn_MN", title, description },
  twitter: { card: "summary_large_image", title, description },
};

import Analytics from "@/components/Analytics";
import Feedback from "@/components/Feedback";
import { InAppBrowserBanner } from "@/components/InAppBrowserBanner";
import { PromoProvider } from "@/components/Promo";
import { promoActive } from "@/lib/promo";

// The static pages are made again every hour, so the sale also leaves their HTML soon after it ends.
export const revalidate = 3600;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="mn" data-scroll-behavior="smooth" className={`${display.variable} ${sans.variable}`}>
      <body className="bg-night text-ivory font-sans antialiased selection:bg-gilt/35 selection:text-ivory">
        <InAppBrowserBanner />
        <PromoProvider initial={promoActive()}>{children}</PromoProvider>
        <Feedback />
        <Analytics />
      </body>
    </html>
  );
}
