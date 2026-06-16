import type { Metadata } from "next";
import { Anton, League_Spartan } from "next/font/google";
import { Suspense } from "react";
import BottomNav from "@/components/BottomNav";
import SiteHeader from "@/components/SiteHeader";
import "./globals.css";

const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
});

const spartan = League_Spartan({
  subsets: ["latin"],
  variable: "--font-spartan",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SFL Fantasy — Student Football League",
  description:
    "Fantasy football for the Student Football League (Amsterdam). Build a squad, predict fixtures, climb your club's leaderboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${anton.variable} ${spartan.variable}`}>
      <body>
        <Suspense fallback={<div className="h-16 border-b border-edge" />}>
          <SiteHeader />
        </Suspense>
        <div className="pb-24 pt-4 md:pb-12">{children}</div>
        <BottomNav />
      </body>
    </html>
  );
}
