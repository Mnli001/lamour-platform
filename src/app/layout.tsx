import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Forum, Golos_Text } from "next/font/google";
import "./globals.css";

const display = Forum({
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  weight: "400",
  variable: "--font-display",
  display: "swap",
});

const sans = Golos_Text({
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const title = "L'AMOUR — Хосуудын Хувийн Дижитал Музей";
const description =
  "Хайртай хүндээ зориулан хамтын дурсамж, бичлэг, сэтгэлийн захидлаа 1D, 2D эсвэл 3D хувийн музей болгон бэлэглээрэй.";

// og:image / twitter:image come from app/opengraph-image.png automatically.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://lamour.mn"),
  title,
  description,
  openGraph: { type: "website", siteName: "L'AMOUR", locale: "mn_MN", title, description },
  twitter: { card: "summary_large_image", title, description },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="mn" className={`${display.variable} ${sans.variable}`}>
      <body className="bg-night text-ivory font-sans antialiased selection:bg-gilt/40 selection:text-ivory">
        {children}
      </body>
    </html>
  );
}
