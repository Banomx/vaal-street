import { useState } from "react";

// Keep the last successful image visible when switching resolution or losing the connection.
export default function AtlasImage({ src, detail, ...bounds }) {
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(null);
  const current = detail && loaded ? loaded : src;
  return <>
    <image href={current} {...bounds} />
    {detail && detail !== current && detail !== failed &&
      <image key={detail} href={detail} {...bounds} visibility="hidden"
        onLoad={() => setLoaded(detail)} onError={() => setFailed(detail)} />}
  </>;
}
