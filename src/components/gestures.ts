/** Prst mora ovoliko da se pomeri da bi se znalo kuda ide pokret. */
export const GESTURE_START = 6;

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
  if (event.touches.length !== 1 || target.closest(OWN_GESTURES) || isInSideScroller(target)) return false;
  return window.getSelection()?.isCollapsed !== false; // inače prst pomera izbor teksta
}
