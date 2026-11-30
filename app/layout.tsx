import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Reveal from "@/components/Reveal";

// Set SITE_URL in Railway once Henry has his own domain (e.g. https://henryhamilton.co.uk).
const siteUrl = process.env.SITE_URL || "https://henryhamilton-web-production.up.railway.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  icons: {
    icon: [{ url: "/media/instagram/profile.jpg", type: "image/jpeg" }],
    shortcut: "/media/instagram/profile.jpg",
    apple: "/media/instagram/profile.jpg",
  },
  title: "Henry Hamilton · DJ & Producer",
  description: "Henry Hamilton. House DJ and producer, East London and Essex. Bookings: henryhamiltonmusic@gmail.com",
  openGraph: {
    title: "Henry Hamilton · DJ & Producer",
    description: "DJ and producer, East London and Essex.",
    type: "website",
    images: ["/media/instagram/DcBPEN-jdmV_1.jpg"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className="h-full">
      <body className="min-h-full flex flex-col">
        <Nav />
        <main className="flex-1">{children}</main>
        <Footer />
        <Reveal />
      </body>
    </html>
  );
}
