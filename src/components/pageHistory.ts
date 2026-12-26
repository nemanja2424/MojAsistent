/** Sa ovih adresa se samo prolazi dalje, pa odlazak na njih nema smisla. */
const PASSED = ["/", "/prijava"];

/**
 * Prva druga strana u istoriji pregledača: -1 je unazad, a 1 unapred. `steps` je pomeraj za `history.go`.
 * Više prikaza iste strane, npr. dani u Vremeplovu, računa se kao jedna, i uzima se poslednji od njih.
 * null kad je nema, ili kad stariji pregledač ne daje istoriju.
 */
export function findPage(direction: 1 | -1): { pathname: string; steps: number } | null {
  // TypeScript misli da ga ima svaki pregledač.
  const history = window.navigation as Navigation | undefined;
  const index = history?.currentEntry?.index;
  if (!history || index === undefined) return null;
  const paths = history.entries().map(({ url }) => (url ? new URL(url).pathname : null));
  let place = index + direction;
  while (paths[place] === window.location.pathname) place += direction;
  const pathname = paths[place];
  if (!pathname || PASSED.includes(pathname)) return null;
  if (direction === 1) while (paths[place + 1] === pathname) place++;
  return { pathname, steps: place - index };
}
