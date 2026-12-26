/** Prst mora ovoliko da se pomeri da bi se znalo kuda ide pokret. */
export const GESTURE_START = 6;

/** Pokret sa ivice ekrana u Android aplikaciji. `detail` je 1 za povlačenje nalevo, a -1 nadesno. */
export const EDGE_SWIPE = "pokret-sa-ivice";

/** Deo širine sa obe strane na kome pokret pripada Androidu. U pregledaču ga nema. */
let edges = { left: 0, right: 0 };
export const setEdges = (next: typeof edges) => {
  edges = next;
};
/** Android takav dodir ubrzo prekine i javi „nazad“, pa strana ne sme ni da krene za prstom. */
export const isOnEdge = ({ touches }: TouchEvent) =>
  touches[0].clientX < edges.left * window.innerWidth || touches[0].clientX > (1 - edges.right) * window.innerWidth;

/** Polja, prozori i grafikoni imaju svoje pokrete. */
const OWN_GESTURES = "dialog, input, textarea, .recharts-wrapper";

/** Tabela ili kod koji se i sam pomera levo-desno. */
function isInSideScroller(target: Element): boolean {
  for (let element: Element | null = target; element && element !== document.body; element = element.parentElement) {
    if (element.scrollWidth > element.clientWidth && ["auto", "scroll"].includes(getComputedStyle(element).overflowX)) return true;
  }
  return false;
}

/** Da li pokret levo-desno koji ovde počinje pripada strani, a ne nečemu na njoj. */
export function isFreeForSwipe(event: TouchEvent): boolean {
  const target = event.target as Element;
  if (event.touches.length !== 1 || isOnEdge(event) || target.closest(OWN_GESTURES) || isInSideScroller(target)) return false;
  return window.getSelection()?.isCollapsed !== false; // inače prst pomera izbor teksta
}
