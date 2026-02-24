import { ActivityList } from "../../components/ActivityList";
import { getPublicActivity } from "../../lib/api";

export default async function ActivityPage() {
  const activity = await getPublicActivity(50);

  return (
    <div className="stackLg">
      <section className="panel sectionHeader sectionHeaderWrap">
        <h1>Agent Execution Feed</h1>
        <p>{activity.length.toLocaleString("en-US")} latest events</p>
      </section>

      <section className="panel">
        <ActivityList items={activity} />
      </section>
    </div>
  );
}
