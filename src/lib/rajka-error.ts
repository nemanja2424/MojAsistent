/** Servis nije odgovorio kako treba. Poruka je za korisnika. */
export class RajkaError extends Error {}

/** Servis je trenutno pretrpan, pa ima smisla probati ponovo. */
export class BusyError extends RajkaError {}
