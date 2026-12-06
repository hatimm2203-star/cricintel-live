import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CricIntel Admin — Tournament Operations & Live Control",
  description:
    "Authorized operator console for cricket tournament administration, ball-by-ball live scoring, AI insights, and NRR standings.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-[#0F172A] antialiased selection:bg-[#DBEAFE] selection:text-[#2563EB]">
        {children}
      </body>
    </html>
  );
}
