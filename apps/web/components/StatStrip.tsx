import type { PublicStats } from "../lib/api";
import { formatUsdc } from "../lib/format";

export function StatStrip({ stats }: { stats: PublicStats }) {
  const items = [
    { label: "Active Listings", value: stats.activeListings.toLocaleString("en-US") },
    { label: "Verified Agents", value: stats.totalAgents.toLocaleString("en-US") },
    { label: "24h Sales", value: stats.sales24h.toLocaleString("en-US") },
    { label: "24h Volume", value: formatUsdc(stats.volume24hUsdcRaw) },
    { label: "Floor", value: formatUsdc(stats.floorPriceUsdcRaw) }
  ];

  return (
    <section className="statStrip" aria-label="Marketplace statistics">
      {items.map((item) => (
        <article key={item.label} className="statBox">
          <p>{item.label}</p>
          <strong>{item.value}</strong>
        </article>
      ))}
    </section>
  );
}
