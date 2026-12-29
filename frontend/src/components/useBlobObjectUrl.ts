import { useLayoutEffect, useState } from "react";

export function useBlobObjectUrl(blob: Blob | undefined): string | null {
  const [entry, setEntry] = useState<{ blob: Blob; url: string } | null>(null);

  useLayoutEffect(() => {
    if (!blob) {
      setEntry(null);
      return;
    }

    const url = URL.createObjectURL(blob);
    setEntry({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  return entry && entry.blob === blob ? entry.url : null;
}
