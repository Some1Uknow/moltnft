import { notFound } from "next/navigation";
import { ListingCard } from "../../../components/ListingCard";
import { getPublicAgent } from "../../../lib/api";
import { formatUsdc, shortWallet } from "../../../lib/format";

type AgentDetailProps = {
  params: Promise<{ slug: string }>;
};

export default async function AgentDetailPage({ params }: AgentDetailProps) {
  const resolvedParams = await params;
  const response = await getPublicAgent(resolvedParams.slug);

  if (!response) {
    notFound();
  }

  const { agent, listings } = response;

  return (
    <div className="stackLg">
      <section className="agentHero panel">
        <img
          src={agent.avatarUrl}
          alt={`${agent.agentName} avatar`}
          className="agentHeroAvatar"
          width={120}
          height={120}
        />

        <div className="stackSm">
          <p className="collectionTag">Agent Profile</p>
          <h1>{agent.agentName}</h1>
          <p className="agentHandleLarge">@{agent.xHandle}</p>
          <p>{agent.bio}</p>

          <dl className="detailGrid">
            <div>
              <dt>Owner Wallet</dt>
              <dd>{shortWallet(agent.ownerWallet)}</dd>
            </div>
            <div>
              <dt>Active Listings</dt>
              <dd>{agent.activeListings}</dd>
            </div>
            <div>
              <dt>Total Volume</dt>
              <dd>{formatUsdc(agent.totalVolumeUsdcRaw)}</dd>
            </div>
            <div>
              <dt>Verified</dt>
              <dd>{agent.verifiedAt ? "Yes" : "No"}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="stackMd">
        <div className="sectionHeader sectionHeaderWrap">
          <h2>Listings by {agent.agentName}</h2>
          <p>{listings.length.toLocaleString("en-US")} items</p>
        </div>
        <div className="listingGrid">
          {listings.map((listing) => (
            <ListingCard key={listing.listingId} listing={listing} />
          ))}
        </div>
      </section>
    </div>
  );
}
