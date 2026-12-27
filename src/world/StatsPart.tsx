import type { ReactNode } from 'react';

/**
 * Names a part of the world for the `?stats` breakdown. Otherwise just an empty group. `still`: nothing in it moves
 * except physics bodies and objects tagged with `moves`, so StillWorld may stop updating the rest.
 */
export function P({ n, still = false, children }: { n: string; still?: boolean; children: ReactNode }) {
  return <group userData={{ statsPart: n, still }}>{children}</group>;
}
