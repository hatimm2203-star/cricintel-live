import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CricIntel Live — Tournament & Ball-by-Ball Scoring Platform",
  description:
    "Independent transactional cricket tournament management, offline-resilient live scoring, and real-time match center.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
