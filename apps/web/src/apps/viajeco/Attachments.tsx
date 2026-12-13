import type { Attachment } from "@colegasco/shared";
import { useEffect, useState } from "react";
import { api } from "../../api";
import Modal from "../../components/Modal";
import { PaperclipIcon } from "../../components/icons";

/** Miniatura de un adjunto (imágenes y QR se ven en la propia tarjeta; los PDF salen como botón). */
export function AttachmentThumb({ groupId, att }: { groupId: string; att: Attachment }) {
  const [src, setSrc] = useState("");
  const [open, setOpen] = useState(false);
  const isImage = att.mime !== "application/pdf";
  useEffect(() => {
    if (!isImage) return;
    let made = "", cancelled = false;
    api.tripFile(groupId, att.id).then((b) => { if (!cancelled) { made = URL.createObjectURL(b); setSrc(made); } }).catch(() => {});
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made); };
  }, [groupId, att.id, isImage]);
  if (!isImage || !src) return <AttachmentButton groupId={groupId} att={att} />;
  return (
    <>
      <button type="button" className="att-thumb" onClick={() => setOpen(true)} aria-label={`Ver ${att.name}`}><img src={src} alt={att.name} /></button>
      <Modal open={open} onClose={() => setOpen(false)} title={att.name}>
        <img className="att-view" src={src} alt={att.name} />
        <a className="link" href={src} download={att.name}>Descargar</a>
      </Modal>
    </>
  );
}

/** Botón de un adjunto: lo descarga (con sesión) y lo muestra en un visor. */
export function AttachmentButton({ groupId, att }: { groupId: string; att: Attachment }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let revoked = false, made = "";
    setError(""); setUrl("");
    api.tripFile(groupId, att.id)
      .then((blob) => { if (!revoked) { made = URL.createObjectURL(blob); setUrl(made); } })
      .catch(() => setError("No se pudo cargar el archivo (¿sin conexión?)"));
    return () => { revoked = true; if (made) URL.revokeObjectURL(made); };
  }, [open, groupId, att.id]);

  return (
    <>
      <button type="button" className="att-chip" onClick={() => setOpen(true)}><PaperclipIcon /> {att.name}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={att.name}>
        {error && <p className="error">{error}</p>}
        {!url && !error && <p className="muted">Cargando…</p>}
        {url && att.mime === "application/pdf" && <iframe className="att-view" src={url} title={att.name} />}
        {url && att.mime !== "application/pdf" && <img className="att-view" src={url} alt={att.name} />}
        {url && <a className="link" href={url} download={att.name}>Descargar</a>}
      </Modal>
    </>
  );
}
