/** Zatvara ono što je otvoreno preko strane: meni, grupni izbor ili gornji prozor. false kad nema šta da se zatvori. */
export function closeTop(): boolean {
  // Meniji i grupni izbor se gase na Esc i tada spreče njegovo uobičajeno dejstvo.
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  if (!document.dispatchEvent(escape)) return true;
  const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")];
  if (dialogs.length === 0) return false;
  // Na sredini ekrana je uvek gornji prozor, ili senka iza njega, koja mu takođe pripada.
  const middle = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  const top = middle?.closest<HTMLDialogElement>("dialog[open]") ?? dialogs.at(-1)!;
  if (top.dispatchEvent(new Event("cancel", { cancelable: true }))) top.close();
  return true;
}
