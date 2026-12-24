import { useEffect, useState } from "react";

/** Offers the new version instead of loading it by itself: a reload would throw away what the person is typing. */
export function UpdateNotice({ start }: { start: ((onUpdate: (apply: () => void) => void) => Promise<void>) | undefined }) {
  const [apply, setApply] = useState<(() => void) | null>(null);
  useEffect(() => void start?.((fn) => setApply(() => fn)), [start]);
  return <p role="status">{apply && <>A new version is ready. <button onClick={apply}>Load it now</button></>}</p>;
}
