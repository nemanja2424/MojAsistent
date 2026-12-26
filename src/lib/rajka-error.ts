/** Servis nije odgovorio kako treba. Poruka je za korisnika. */
export class RajkaError extends Error {}

/** Servis je trenutno pretrpan, pa ima smisla probati ponovo. */
export class BusyError extends RajkaError {}

/** OpenAI preko pretplate nije prihvatio alate uz pitanje. */
export class ToolsError extends RajkaError {}
