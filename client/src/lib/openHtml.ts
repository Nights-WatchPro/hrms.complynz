// Opens an authenticated API resource in a new tab via a blob URL (the token never goes in a URL).
async function bearer(): Promise<string | null> {
  try {
    const c = (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string | null> } } }).Clerk;
    return (await c?.session?.getToken()) ?? null;
  } catch { return null; }
}
export async function openAuthed(path: string, forceType?: string): Promise<void> {
  const w = window.open("", "_blank"); // open synchronously so popup blockers allow it
  try {
    const token = await bearer();
    const res = await fetch("/api" + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error((j as { error?: string }).error ?? res.statusText); }
    const blob = new Blob([await res.arrayBuffer()], { type: forceType ?? res.headers.get("Content-Type") ?? "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    if (w) w.location.href = url; else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) { w?.close(); throw e; }
}
export const openHtml = (path: string) => openAuthed(path, "text/html");

/**
 * Downloads a letter as a PDF. The server sends the printable letter; it is laid out in a hidden frame and the
 * browser's print dialog opens with "Save as PDF", using the letter's name as the file name. Works the same on
 * desktop and phone browsers, and keeps the letter exactly as it looks when opened (logo, signature, stamp).
 */
export async function downloadLetter(id: string): Promise<void> {
  const token = await bearer();
  const res = await fetch(`/api/letters/${id}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error((j as { error?: string }).error ?? res.statusText); }
  const name = decodeURIComponent(res.headers.get("X-Letter-Filename") ?? "letter");
  const html = (await res.text()).replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${name.replace(/[<&>]/g, "")}</title>`);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  const before = document.title;
  await new Promise<void>((resolve, reject) => {
    frame.onload = () => {
      const w = frame.contentWindow;
      if (!w) { reject(new Error("Could not prepare the letter")); return; }
      // Most browsers name the saved PDF after the page title, so use the letter's name while the dialog is open.
      document.title = name;
      let finished = false;
      const done = () => { if (finished) return; finished = true; document.title = before; setTimeout(() => frame.remove(), 1000); resolve(); };
      w.addEventListener("afterprint", done, { once: true });
      // Let images (logo, signature, stamp) finish decoding before printing.
      setTimeout(() => { try { w.focus(); w.print(); } catch (e) { document.title = before; frame.remove(); reject(e); return; } setTimeout(done, 60_000); }, 300);
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}
