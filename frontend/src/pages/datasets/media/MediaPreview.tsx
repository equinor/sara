import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@equinor/eds-core-react";
import { play_circle_outlined } from "@equinor/eds-icons";
import styled from "styled-components";
import { fetchAuthenticatedBlob } from "../../../api/client";
import { splitPath, type MediaEntry } from "../../../api/mediaClient";

Icon.add({ play_circle_outlined });

const Preview = styled.span`
  display: grid;
  place-items: center;
  width: 96px;
  height: 64px;
  background: #182731;
  color: white;
  font-size: 0.75rem;
  border-radius: 4px;
  overflow: hidden;
  > * {
    grid-area: 1/1;
  }
  img {
    width: 96px;
    height: 64px;
    object-fit: contain;
  }
  svg {
    filter: drop-shadow(0 1px 3px black);
  }
`;

export default function MediaPreview({ path, item }: { path: string; item: MediaEntry }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const url = `${splitPath(path, item.split)}/thumbnail/${item.previewId}`;
  const { data, error } = useQuery({
    queryKey: ["sara", "datasets", url],
    queryFn: ({ signal }) => fetchAuthenticatedBlob(url, signal),
    enabled: visible,
    staleTime: 30_000,
  });
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    if (!data) return;
    const link = URL.createObjectURL(data);
    setSrc(link);
    return () => URL.revokeObjectURL(link);
  }, [data]);
  return (
    <Preview ref={ref}>
      {error ? "Unavailable" : src && <img src={src} alt="" />}
      {!error && item.type === "Video" && <Icon name="play_circle_outlined" />}
    </Preview>
  );
}
