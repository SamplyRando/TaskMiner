/** Prerequisites by task, for any kind of identifier. */
export type DependencyGraph<Id> = ReadonlyMap<Id, readonly Id[]>;

/** True when `from` directly or indirectly waits for `target`. */
export const reaches = <Id>(
  graph: DependencyGraph<Id>,
  from: Id,
  target: Id,
): boolean => {
  const pending = [from];
  const visited = new Set<Id>();
  while (pending.length > 0) {
    const current = pending.pop() as Id;
    if (current === target) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    pending.push(...(graph.get(current) ?? []));
  }
  return false;
};

/** Tasks that `id` may wait for without two tasks waiting for each other. */
export const withoutLoops = <Id>(
  graph: DependencyGraph<Id>,
  id: Id,
  candidates: readonly Id[],
): Id[] =>
  candidates.filter(
    (candidate) => candidate !== id && !reaches(graph, candidate, id),
  );

/**
 * Removing a task from the middle of a chain keeps the order of the others:
 * its own prerequisites take its place.
 */
export const resolveDependencies = <Id>(
  graph: DependencyGraph<Id>,
  id: Id,
  isKept: (id: Id) => boolean,
): Id[] => {
  const kept = new Set<Id>();
  const visited = new Set<Id>([id]);
  const pending = [...(graph.get(id) ?? [])];
  while (pending.length > 0) {
    const current = pending.pop() as Id;
    if (visited.has(current)) continue;
    visited.add(current);
    if (isKept(current)) kept.add(current);
    else pending.push(...(graph.get(current) ?? []));
  }
  return [...kept];
};
