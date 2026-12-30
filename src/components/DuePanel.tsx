// "Due today" above the sets: the cards whose next look, as worked out from how
// well they went last time (lib/flashcards/sm2.ts), is today or overdue. A
// round goes set by set, as Learn asks with one set's cards around it; the end
// of one leads on to the next. Not there when nothing is due.

import { useEffect, useState } from 'react';

import Link from '@/components/Link';
import { CountUp } from '@/components/motion/CountUp';
import { fetchDueSets } from '@/lib/flashcards/client';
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
  if (!sets || sets.length === 0) return null;
  const cards = sets.reduce((n, s) => n + s.due, 0);
  const more = sets.length - NAMED;

  return (
    <section className="rt-section today due fx-rise">
      <div className="today__stat">
        <span className="today__num">
          <CountUp value={cards} />
        </span>
        <span className="today__label">{cards === 1 ? 'card' : 'cards'} due today</span>
      </div>
      <ul className="due__sets">
        {sets.slice(0, NAMED).map((s) => (
          <li key={s.id}>
            <Link href={dueHref(s.id)} className="due__set" title={`${plural(s.due, 'card')} due in ${s.title}`}>
              <span className="due__name">{s.title}</span>
              <span className="due__count">{s.due}</span>
            </Link>
          </li>
        ))}
        {more > 0 && <li className="rt-small rt-ink-faint">and {plural(more, 'more set')}</li>}
      </ul>
      <Link href={dueHref(sets[0].id)} className="rt-btn rt-btn--primary due__go">
        review
      </Link>
    </section>
  );
}
