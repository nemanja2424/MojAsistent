import { useState } from "react";
import { Viewer } from "./Viewer";

/** Umanjena slika iz pitanja. Dodir je otvara preko celog ekrana, a ne u novoj kartici, jer Android aplikacija nema kartice. */
export function ChatImage({ url, name }: { url: string; name: string }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // eslint-disable-next-line @next/next/no-img-element -- privatna slika, već umanjena
  const image = <img src={url} alt={name} draggable={false} />;
  return (
    <>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        title={name}
        aria-haspopup="dialog"
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) return; // otvara se u novoj kartici
          event.preventDefault();
          const { naturalWidth, naturalHeight } = event.currentTarget.querySelector("img")!;
          if (naturalWidth > 0) setSize({ width: naturalWidth, height: naturalHeight });
        }}
      >
        {image}
      </a>
      {size && (
        <Viewer label={name} width={size.width} height={size.height} onClose={() => setSize(null)}>
          {image}
        </Viewer>
      )}
    </>
  );
}
