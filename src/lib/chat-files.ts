/**
 * Prilozi uz pitanje. Model prima samo tekst, slike i video, pa se svaki fajl svodi na to:
 * slika ide kao JPEG, PDF kao slike strana, video kao umanjen MP4, a tekstualni fajl kao tekst.
 */
export const MAX_FILES = 4;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 600;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
/** Prve strane PDF-a idu kao slike, a ostale kao tekst. */
export const MAX_PAGE_IMAGES = 10;
/** Ukupno po pitanju; oko 37.000 tokena, da fajl ne popuni ceo kontekst. */
export const MAX_FILES_TEXT = 100_000;

const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "mkv", "3gp"];
const TEXT_EXTENSIONS =
  "txt md csv tsv json xml yaml yml log ini html css js jsx mjs ts tsx py sql java cs php rb go rs c h cpp sh ps1".split(" ");

const extension = (name: string) => /\.([^.]+)$/.exec(name.toLowerCase())?.[1] ?? "";
export const isPdf = (name: string) => extension(name) === "pdf";
export const isVideo = (name: string) => VIDEO_EXTENSIONS.includes(extension(name));
export const isTextFile = (name: string) => TEXT_EXTENSIONS.includes(extension(name));

export const UNSUPPORTED = "nije podržan. Mogu slike, video, PDF i tekstualni fajlovi. Word i Excel prvo sačuvaj kao PDF.";

/** Za sistemski birač fajlova. */
export const ACCEPTED_FILES = ["image/*", "video/*", ".pdf", ...TEXT_EXTENSIONS.map((name) => `.${name}`)].join(",");
