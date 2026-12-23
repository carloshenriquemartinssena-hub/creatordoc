import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/session-context";
import { EMPTY_FEED, fetchFeed, parseFeed, type Feed } from "@/services/community";
import { saveSetting } from "@/services/repos/settings";

const EVERY = 3 * 60 * 60 * 1000;

/**
 * The published highlights and Store pool: from the last copy saved on the
 * device at once, refreshed from the internet on start and every 3 hours, so
 * what the owner publishes reaches everyone without an app update.
 */
export function useFeed(): { feed: Feed; online: boolean; error: boolean; updatedAt: number | null } {
  const { session, settings } = useApp();
  const online = settings["community.online"];
  const cached = settings["community.feed"];
  const q = useQuery({
    queryKey: ["community-feed"],
    enabled: online,
    staleTime: EVERY,
    refetchInterval: EVERY,
    retry: 1,
    queryFn: async () => {
      const feed = await fetchFeed();
      await saveSetting(session, "community.feed", { text: JSON.stringify(toFile(feed)), at: session.now() }).catch(() => {});
      return feed;
    },
  });
  const feed = q.data ?? (cached ? parseFeed(cached.text) : EMPTY_FEED);
  return { feed, online, error: q.isError, updatedAt: q.dataUpdatedAt || cached?.at || null };
}

/** The feed in the published file's shape, for the offline copy. */
function toFile(f: Feed) {
  return { community: f.community, store: { pool: f.storePool }, updatedAt: f.updatedAt };
}
