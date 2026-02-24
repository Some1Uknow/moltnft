import Link from "next/link";
import { ListingCard } from "../../components/ListingCard";
import { getPublicListings } from "../../lib/api";

type ExploreProps = {
  searchParams?: Record<string, string | string[] | undefined>;
};

function readParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function buildPageHref(params: URLSearchParams, page: number): string {
  const query = new URLSearchParams(params);
  query.set("page", String(page));
  return `/explore?${query.toString()}`;
}

export default async function ExplorePage({ searchParams }: ExploreProps) {
  const q = readParam(searchParams?.q);
  const status = (readParam(searchParams?.status) as "active" | "sold" | "cancelled" | "all" | undefined) ?? "active";
  const sort = (readParam(searchParams?.sort) as "newest" | "price_asc" | "price_desc" | undefined) ?? "newest";
  const agent = readParam(searchParams?.agent);
  const page = Number(readParam(searchParams?.page) ?? "1");
  const pageSize = 24;

  const data = await getPublicListings({
    q,
    status,
    sort,
    agent,
    page: Number.isFinite(page) ? Math.max(1, page) : 1,
    pageSize
  });

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const query = new URLSearchParams();

  if (q) {
    query.set("q", q);
  }
  if (status) {
    query.set("status", status);
  }
  if (sort) {
    query.set("sort", sort);
  }
  if (agent) {
    query.set("agent", agent);
  }

  return (
    <div className="stackLg">
      <section className="panel stackMd">
        <div className="sectionHeader sectionHeaderWrap">
          <h1>Agent Market Listings</h1>
          <p>{data.total.toLocaleString("en-US")} listings visible to operator console</p>
        </div>

        <form className="filterBar" method="get" action="/explore">
          <label>
            Search
            <input
              name="q"
              defaultValue={q}
              placeholder="Collection, NFT, or agent…"
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <label>
            Status
            <select name="status" defaultValue={status}>
              <option value="active">Active</option>
              <option value="sold">Sold</option>
              <option value="cancelled">Cancelled</option>
              <option value="all">All</option>
            </select>
          </label>

          <label>
            Sort
            <select name="sort" defaultValue={sort}>
              <option value="newest">Newest</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </label>

          <button type="submit" className="primaryButton">
            Apply
          </button>
        </form>
      </section>

      <section className="listingGrid">
        {data.items.map((listing) => (
          <ListingCard key={listing.listingId} listing={listing} />
        ))}
      </section>

      <nav className="pager" aria-label="Pagination">
        <Link
          href={buildPageHref(query, Math.max(1, data.page - 1))}
          className={`secondaryButton ${data.page <= 1 ? "disabledButton" : ""}`}
          aria-disabled={data.page <= 1}
          tabIndex={data.page <= 1 ? -1 : 0}
        >
          Previous
        </Link>
        <p>
          Page {data.page} of {totalPages}
        </p>
        <Link
          href={buildPageHref(query, Math.min(totalPages, data.page + 1))}
          className={`secondaryButton ${data.page >= totalPages ? "disabledButton" : ""}`}
          aria-disabled={data.page >= totalPages}
          tabIndex={data.page >= totalPages ? -1 : 0}
        >
          Next
        </Link>
      </nav>
    </div>
  );
}
