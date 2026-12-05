import { useEffect, useState } from 'react';

type Identifiable = { id: string; status?: string };

type SingleExpandedCardOptions = {
  /** History lists: keep every card minimized until the rider taps one open. */
  collapseByDefault?: boolean;
};

/** Keep at most one assignment card expanded; optional auto-open for in-progress work. */
export function useSingleExpandedCard<T extends Identifiable>(
  items: T[],
  preferStatus?: string,
  options?: SingleExpandedCardOptions,
): [string | null, (id: string | null) => void] {
  const collapseByDefault = options?.collapseByDefault ?? false;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const itemKey = items.map((i) => i.id).join('|');

  useEffect(() => {
    if (items.length === 0) {
      setExpandedId(null);
      return;
    }
    setExpandedId((cur) => {
      if (cur && items.some((i) => i.id === cur)) return cur;
      if (preferStatus) {
        const preferred = items.find((i) => i.status === preferStatus);
        if (preferred) return preferred.id;
      }
      if (collapseByDefault) return null;
      return items[0].id;
    });
  }, [itemKey, preferStatus, collapseByDefault]);

  return [expandedId, setExpandedId];
}
