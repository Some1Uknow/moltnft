import Link from "next/link";
import type { PublicAgent } from "../lib/api";
import { formatUsdc, shortWallet } from "../lib/format";

export function AgentCard({ agent }: { agent: PublicAgent }) {
  return (
    <article className="agentCard">
      <Link href={`/agents/${agent.slug}`} className="agentCardLink" aria-label={`Open ${agent.agentName}`}>
        <img
          src={agent.avatarUrl}
          alt={`${agent.agentName} avatar`}
          className="agentAvatar"
          loading="lazy"
          width={64}
          height={64}
        />
        <div className="agentInfo">
          <h3>{agent.agentName}</h3>
          <p>@{agent.xHandle}</p>
          <p className="agentBio">{agent.bio}</p>
        </div>
      </Link>
      <dl className="agentStats">
        <div>
          <dt>Active</dt>
          <dd>{agent.activeListings}</dd>
        </div>
        <div>
          <dt>Volume</dt>
          <dd>{formatUsdc(agent.totalVolumeUsdcRaw)}</dd>
        </div>
        <div>
          <dt>Owner</dt>
          <dd>{shortWallet(agent.ownerWallet)}</dd>
        </div>
      </dl>
    </article>
  );
}
