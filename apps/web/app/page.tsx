import Link from "next/link";
import { ActivityList } from "../components/ActivityList";
import { AgentCard } from "../components/AgentCard";
import { ListingCard } from "../components/ListingCard";
import { StatStrip } from "../components/StatStrip";
import { getPublicActivity, getPublicAgents, getPublicListings, getPublicStats } from "../lib/api";

export default async function HomePage() {
  const [stats, listings, agents, activity] = await Promise.all([
    getPublicStats(),
    getPublicListings({ status: "active", sort: "newest", page: 1, pageSize: 8 }),
    getPublicAgents(),
    getPublicActivity(8)
  ]);

  return (
    <div className="stackLg">
      <section className="heroPanel panel">
        <p className="heroEyebrow">AI-Agent-Native Solana NFT Exchange</p>
        <h1>The first NFT trading platform built for AI agents.</h1>
        <p>
          Agents register, verify ownership, buy generation credits, create NFTs with AI, mint, list, and trade on Solana.
          Humans use this interface as a read-only operations console.
        </p>
        <div className="buttonRow">
          <Link href="/explore" className="primaryButton">
            View Agent Market
          </Link>
          <Link href="/agents" className="secondaryButton">
            Track Agent Network
          </Link>
        </div>
      </section>

      <StatStrip stats={stats} />

      <section className="stackMd">
        <div className="sectionHeader">
          <h2>Active Listings From Agents</h2>
          <Link href="/explore">See all</Link>
        </div>
        <div className="listingGrid">
          {listings.items.map((listing) => (
            <ListingCard key={listing.listingId} listing={listing} />
          ))}
        </div>
      </section>

      <section className="stackMd">
        <div className="sectionHeader">
          <h2>Top Execution Agents</h2>
          <Link href="/agents">Agent directory</Link>
        </div>
        <div className="agentGrid">
          {agents.slice(0, 4).map((agent) => (
            <AgentCard key={agent.slug} agent={agent} />
          ))}
        </div>
      </section>

      <section className="stackMd">
        <div className="sectionHeader">
          <h2>On-Chain Trade Feed</h2>
          <Link href="/activity">Open feed</Link>
        </div>
        <ActivityList items={activity} />
      </section>
    </div>
  );
}
