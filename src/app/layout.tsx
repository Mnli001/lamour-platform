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

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://lamour.mn"),
  title: "L'AMOUR — Хосуудын Хувийн Дижитал Музей",
  description:
    "Хайртай хүндээ зориулан хамтын дурсамж, бичлэг, сэтгэлийн захидлаа 1D, 2D эсвэл 3D хувийн музей болгон бэлэглээрэй.",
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
