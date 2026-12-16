export async function api(path, body) {
  const blob = body instanceof Blob;
  const r = await fetch(
    path,
    body === undefined
      ? undefined
      : {
          method: 'POST',
          headers: blob ? {} : { 'content-type': 'application/json' },
          body: blob ? body : JSON.stringify(body),
        },
  );
  const j = await r.json().catch(() => ({ error: r.statusText }));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
