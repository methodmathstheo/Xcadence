import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Reveal from "@/components/Reveal";

// Set SITE_URL in Railway once there is a custom domain.
const siteUrl = process.env.SITE_URL || "https://theoelwell-web-production.up.railway.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  icons: {
    icon: [{ url: "/media/instagram/profile.jpg", type: "image/jpeg" }],
    shortcut: "/media/instagram/profile.jpg",
    apple: "/media/instagram/profile.jpg",
  },
  title: "Theo Elwell · Founder, Producer, Promoter",
  description: "Theo Elwell. Founder of Xcadence, COO at Methodmaths, producer as prodtagyourit. The St(art), 03.03.27.",
  openGraph: {
    title: "Theo Elwell · Founder, Producer, Promoter",
    description: "Founder of Xcadence, COO at Methodmaths, producer. The St(art), 03.03.27.",
    type: "website",
    images: ["/media/instagram/DgA_sRoIRsX_1.jpg"],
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
