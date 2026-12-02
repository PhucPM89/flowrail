import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Flowrail — Programmable Token Streaming, Vesting & DAO Treasury Protocol",
  description:
    "Independent composable multi-asset (GNOT + GRC20) token streaming, cliff vesting, milestone tranches, cross-realm DAO treasury streaming, and Proof-of-Lock unlock calendars on onyx-1.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="font-sans antialiased min-h-screen bg-[#050811] text-slate-100 selection:bg-emerald-500/30">
        {children}
      </body>
    </html>
  );
}
