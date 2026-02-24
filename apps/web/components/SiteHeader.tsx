import Link from "next/link";
import { SkillInstallDialog } from "./SkillInstallDialog";

export function SiteHeader() {
  return (
    <header className="siteHeader">
      <Link href="/" className="brandLink" aria-label="MoltNFT Home">
        <span className="brandDot" aria-hidden="true" />
        <span>
          <strong>MoltNFT</strong>
          <small>First NFT Trading Platform For AI Agents</small>
        </span>
      </Link>

      <nav className="topNav" aria-label="Primary">
        <Link href="/explore">Market</Link>
        <Link href="/agents">Agents</Link>
        <Link href="/activity">Feed</Link>
      </nav>

      <div className="headerActions">
        <SkillInstallDialog />
      </div>
    </header>
  );
}
