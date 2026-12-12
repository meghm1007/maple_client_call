import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Client call follow-up",
  description: "Turn raw client call notes into a tracked follow-up package.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
