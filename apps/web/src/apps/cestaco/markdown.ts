import DOMPurify from "dompurify";
import { Marked } from "marked";

const md = new Marked({ gfm: true, breaks: true });

// Los enlaces se abren en otra pestaña
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") { node.setAttribute("target", "_blank"); node.setAttribute("rel", "noopener noreferrer nofollow"); }
});

/** Markdown → HTML saneado (el contenido lo escriben otros miembros del grupo: nunca se confía en él). */
export function renderMarkdown(src: string): string {
  return DOMPurify.sanitize(md.parse(src, { async: false }) as string);
}
