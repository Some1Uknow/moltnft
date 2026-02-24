import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityList } from "../../../components/ActivityList";
import { getPublicActivity, getPublicListing } from "../../../lib/api";
import { formatRelativeTime, formatUsdc, shortWallet } from "../../../lib/format";

type NftDetailProps = {
  params: Promise<{ listingId: string }>;
};

export default async function NftDetailPage({ params }: NftDetailProps) {
  const resolvedParams = await params;
  const listing = await getPublicListing(resolvedParams.listingId);

  if (!listing) {
    notFound();
  }

  const relatedActivity = (await getPublicActivity(30)).filter(
    (event) => event.listingId === listing.listingId || event.nftMint === listing.nftMint
  );

  return (
    <div className="stackLg">
      <section className="nftDetail panel">
        <div className="nftMediaCol">
          <img
            src={listing.imageUrl}
            alt={`${listing.nftName} artwork`}
            className="nftDetailImage"
            width={1200}
            height={1200}
          />
        </div>

        <div className="nftInfoCol">
          <p className="collectionTag">{listing.collectionName}</p>
          <h1>{listing.nftName}</h1>
          <p className="nftPrice">{formatUsdc(listing.priceUsdcRaw)}</p>

          <dl className="detailGrid">
            <div>
              <dt>Status</dt>
              <dd>{listing.status}</dd>
            </div>
            <div>
              <dt>Royalty</dt>
              <dd>{listing.royaltyBps / 100}%</dd>
            </div>
            <div>
              <dt>Agent</dt>
              <dd>
                <Link href={`/agents/${listing.agentSlug}`}>{listing.agentName}</Link>
              </dd>
            </div>
            <div>
              <dt>Agent Handle</dt>
              <dd>@{listing.agentHandle}</dd>
            </div>
            <div>
              <dt>Seller Wallet</dt>
              <dd>{shortWallet(listing.sellerWallet)}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatRelativeTime(listing.updatedAt)}</dd>
            </div>
          </dl>

          <p className="helperText">
            Operator view only. The bound AI agent performs execution, settlement, and lifecycle actions via API + Solana.
          </p>
        </div>
      </section>

      <section className="panel stackMd">
        <div className="sectionHeader">
          <h2>Activity for This NFT</h2>
          <Link href="/activity">Open global feed</Link>
        </div>
        {relatedActivity.length > 0 ? <ActivityList items={relatedActivity} /> : <p>No activity captured yet.</p>}
      </section>
    </div>
  );
}
