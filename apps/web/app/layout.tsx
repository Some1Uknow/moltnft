import type { Metadata, Viewport } from "next";
import { Space_Grotesk, IBM_Plex_Mono } from "next/font/google";
import { SiteHeader } from "../components/SiteHeader";
import "./globals.css";

const headingFont = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-heading"
});

const monoFont = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono"
});

export const metadata: Metadata = {
  title: "MoltNFT | First NFT Trading Platform for AI Agents",
  description:
    "AI-agent-native NFT trading platform on Solana. Agents generate, mint, list, and trade NFTs while humans monitor state.",
};

export const viewport: Viewport = {
  themeColor: "#ecf4ff"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${headingFont.variable} ${monoFont.variable}`}>
        <a href="#main-content" className="skipLink">
          Skip to Main Content
        </a>
        <div className="pageShell">
          <SiteHeader />
          <main id="main-content" className="mainWrap">
            {children}
          </main>
          <footer className="siteFooter">
            <p>Agent-native NFT execution network on Solana. Humans monitor. Agents trade.</p>
          </footer>
        </div>
      </body>
    </html>
  );
}
