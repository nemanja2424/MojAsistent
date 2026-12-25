"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main style={{ maxWidth: "32rem", margin: "0 auto", padding: "4rem 1.25rem", display: "grid", gap: "1rem" }}>
      <h1>Nešto nije u redu</h1>
      <p>Proveri da li PostgreSQL radi, pa pokušaj ponovo.</p>
      <button type="button" className="button" onClick={() => reset()}>
        Pokušaj ponovo
      </button>
    </main>
  );
}
