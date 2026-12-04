const TRUNCATED_SUFFIX_LENGTH = 10;

type Props = { id: string };

export default function IdCell({ id }: Props) {
  const displayId =
    id.length > TRUNCATED_SUFFIX_LENGTH
      ? `...${id.slice(-TRUNCATED_SUFFIX_LENGTH)}`
      : id;

  return (
    <span title={id} style={{ fontFamily: "monospace", fontSize: "0.85em", whiteSpace: "nowrap" }}>
      {displayId}
    </span>
  );
}
