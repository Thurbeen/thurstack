import { isDeleting, type J } from "./protocol.ts";

const SETTLED_PHASES = ["Concluded", "Stalled"];

export function hasSlot(queue: J[], mine: J, maxActive: number): boolean {
  const live = queue.filter((task) => !isDeleting(task));
  const active = live.filter(
    (task) => task.spec?.dispatch && !SETTLED_PHASES.includes(task.status?.phase),
  ).length;
  const waiting = live
    .filter((task) => !task.spec?.dispatch)
    .sort(
      (a, b) =>
        Number(a.metadata?.creationTimestamp ?? 0) - Number(b.metadata?.creationTimestamp ?? 0) ||
        String(a.metadata?.name).localeCompare(String(b.metadata?.name)),
    );
  const free = Math.max(0, maxActive - active);
  return waiting.slice(0, free).some((task) => task.metadata?.uid === mine.metadata.uid);
}
