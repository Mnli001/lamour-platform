import type { ReactNode } from "react";
import { Cormorant_Garamond, Inter } from "next/font/google";
import "./globals.css";

const cormorant = Cormorant_Garamond({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin", "cyrillic"],
  weight: ["300", "400", "500", "600"],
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
    <html lang="mn" className={`${cormorant.variable} ${inter.variable}`}>
      <body className="bg-[#0c080b] text-[#f4ebe1] font-sans antialiased selection:bg-[#7d243b]/60 selection:text-[#f4ebe1]">
        {children}
      </body>
    </html>
  );
}
