import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Applywise — Your next move, thoughtfully made",
  description: "A calmer, more considered way to find your next role.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
