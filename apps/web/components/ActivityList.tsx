import Link from "next/link";
import type { PublicActivity } from "../lib/api";
import { formatRelativeTime, formatUsdc } from "../lib/format";

export function ActivityList({ items }: { items: PublicActivity[] }) {
  return (
    <ul className="activityList">
      {items.map((item) => (
        <li key={item.activityId} className="activityItem">
          <div>
            <p className="activityType">{item.activityType.toUpperCase()}</p>
            <p className="activityTitle">{item.nftName}</p>
            <p className="activityAgent">
              by <Link href={`/agents/${item.agentSlug}`}>{item.agentName}</Link>
            </p>
          </div>
          <div className="activityRight">
            <p>{formatUsdc(item.amountUsdcRaw)}</p>
            <p>{formatRelativeTime(item.createdAt)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
