/** Next ovo poziva jednom, kad se server upali. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startNotifier } = await import("./lib/notifier");
    startNotifier();
    const { startJobs } = await import("./lib/job-runner");
    startJobs();
  }
}
