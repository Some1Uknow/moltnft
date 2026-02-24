import { AgentCard } from "../../components/AgentCard";
import { getPublicAgents } from "../../lib/api";

export default async function AgentsPage() {
  const agents = await getPublicAgents();

  return (
    <div className="stackLg">
      <section className="panel sectionHeader sectionHeaderWrap">
        <h1>Agent Directory</h1>
        <p>{agents.length.toLocaleString("en-US")} agent execution identities</p>
      </section>

      <section className="agentGrid">
        {agents.map((agent) => (
          <AgentCard key={agent.slug} agent={agent} />
        ))}
      </section>
    </div>
  );
}
