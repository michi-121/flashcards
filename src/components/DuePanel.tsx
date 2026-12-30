// "To review" above the sets: the cards whose next look, as worked out from how
// well they went last time (lib/flashcards/sm2.ts), is today or overdue. Nobody
// sets that date, so the panel says where it comes from, and it can be put
// away for the day or for good (Settings, study). A
// round goes set by set, as Learn asks with one set's cards around it; the end
// of one leads on to the next. Not there when nothing is due.

import { useEffect, useState } from 'react';

import Link from '@/components/Link';
import { CountUp } from '@/components/motion/CountUp';
import { fetchDueSets } from '@/lib/flashcards/client';
import { useSettings } from '@/lib/app/settings';
import { plural } from '@/lib/flashcards/format';
import type { DueSetDTO } from '@/lib/flashcards/types';
import { todayKey } from '@/lib/nutrition/day';

export const dueHref = (setId: number) => `/flashcards/${setId}/learn?due=1`;

/** The sets with cards due today, read again with every change; null at first. */
export function useDueSets(version: unknown): DueSetDTO[] | null {
  const [sets, setSets] = useState<DueSetDTO[] | null>(null);
  useEffect(() => {
    let live = true;
    fetchDueSets(todayKey())
      .then((s) => live && setSets(s))
      .catch(() => live && setSets([]));
    return () => {
      live = false;
    };
  }, [version]);
  return sets;
}

/** How many sets are named; the round gets to the others by itself. */
const NAMED = 4;

export function DuePanel({ version }: { version: number }) {
  const sets = useDueSets(version);
  const { settings, save } = useSettings();
  if (!settings?.dueReviews || settings.dueHiddenOn === todayKey()) return null;
  if (!sets || sets.length === 0) return null;
  const cards = sets.reduce((n, s) => n + s.due, 0);
  const more = sets.length - NAMED;

  return (
    <section className="rt-section today due fx-rise">
      <div className="today__stat">
        <span className="today__num">
          <CountUp value={cards} />
        </span>
        <span className="today__label">{cards === 1 ? 'card' : 'cards'} to review</span>
      </div>
      <p className="rt-small rt-ink-faint due__why">
        Cards you have already practised, up for a repeat so that you don&apos;t forget them. Learn picks the day by
        itself: a card you get right comes back after 1 day, then 6, then later and later. One you miss comes back the
        next day.
      </p>
      <ul className="due__sets">
        {sets.slice(0, NAMED).map((s) => (
          <li key={s.id}>
            <Link href={dueHref(s.id)} className="due__set" title={`${plural(s.due, 'card')} to review in ${s.title}`}>
              <span className="due__name">{s.title}</span>
              <span className="due__count">{s.due}</span>
            </Link>
          </li>
        ))}
        {more > 0 && <li className="rt-small rt-ink-faint">and {plural(more, 'more set')}</li>}
      </ul>
      <div className="due__go">
        <button
          type="button"
          className="rt-btn rt-btn--sm"
          title="Hides this until tomorrow"
          onClick={() => void save({ ...settings, dueHiddenOn: todayKey() }).catch(() => {})}
        >
          not today
        </button>
        <button
          type="button"
          className="rt-btn rt-btn--sm"
          title="Hides this for good. Settings → study brings it back."
          onClick={() => void save({ ...settings, dueReviews: false }).catch(() => {})}
        >
          turn off
        </button>
        <Link href={dueHref(sets[0].id)} className="rt-btn rt-btn--sm rt-btn--primary">
          review
        </Link>
      </div>
    </section>
  );
}
