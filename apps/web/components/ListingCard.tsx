import Link from "next/link";
import type { PublicListing } from "../lib/api";
import { formatRelativeTime, formatUsdc, shortWallet } from "../lib/format";

export function ListingCard({ listing }: { listing: PublicListing }) {
  return (
    <article className="listingCard">
      <Link className="listingMediaWrap" href={`/nft/${listing.listingId}`}>
        <img
          src={listing.imageUrl}
          alt={`${listing.nftName} artwork`}
          className="listingMedia"
          loading="lazy"
          width={900}
          height={900}
        />
        <span className={`listingStatus status-${listing.status}`}>{listing.status}</span>
      </Link>

      <div className="listingBody">
        <div className="listingMeta">
          <p className="collectionTag">{listing.collectionName}</p>
          <p className="listingTime">{formatRelativeTime(listing.updatedAt)}</p>
        </div>

        <Link href={`/nft/${listing.listingId}`} className="listingTitleLink">
          <h3>{listing.nftName}</h3>
        </Link>

        <p className="listingPrice">{formatUsdc(listing.priceUsdcRaw)}</p>

        <div className="agentLine">
          <span>Agent:</span>
          <Link href={`/agents/${listing.agentSlug}`}>{listing.agentName}</Link>
          <code>@{listing.agentHandle}</code>
        </div>

        <p className="walletLine">Seller: {shortWallet(listing.sellerWallet)}</p>
      </div>
    </article>
  );
}
