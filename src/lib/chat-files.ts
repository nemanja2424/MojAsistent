/** Prilozi uz pitanje. Slike pregledač smanji i pretvori u JPEG, a iz ostalih fajlova server izvuče tekst. */
export const MAX_FILES = 4;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** Ukupno po pitanju; oko 37.000 tokena, da fajl ne popuni ceo kontekst. */
export const MAX_FILES_TEXT = 100_000;

const TEXT_EXTENSIONS =
  "txt md csv tsv json xml yaml yml log ini html css js jsx mjs ts tsx py sql java cs php rb go rs c h cpp sh ps1".split(" ");

const extension = (name: string) => /\.([^.]+)$/.exec(name.toLowerCase())?.[1] ?? "";
export const isPdf = (name: string) => extension(name) === "pdf";
export const isTextFile = (name: string) => TEXT_EXTENSIONS.includes(extension(name));

/** Za sistemski birač fajlova. */
export const ACCEPTED_FILES = ["image/*", ".pdf", ...TEXT_EXTENSIONS.map((name) => `.${name}`)].join(",");
