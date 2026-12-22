import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useApp } from "../apps/AppLayout";
import { APPS, DEFAULT_GROUP_EMOJI } from "../apps/registry";
import { db } from "../db";
import { sortGroups } from "../groups";
import { PlusIcon } from "./icons";

export interface DockTab<T extends string> { id: T; label: string; icon: ReactNode }

export interface DockAdd {
  /** Texto accesible del botón +. */
  label: string;
  /** Acción directa. Si hay `menu`, se ignora. */
  onClick?: () => void;
  /** Si se indica, el + abre un pequeño menú para elegir qué crear. */
  menu?: { label: string; onClick: () => void }[];
}

/** Botón circular translúcido (mismo estilo que el + del dock) con un menú o panel opcional encima. */
export function AddButton({ label, icon, onClick, menu, panel, solo, left, resetKey }: {
  label: string;
  icon?: ReactNode;
  /** Acción directa. Se ignora si hay `menu` o `panel`. */
  onClick?: () => void;
  menu?: { label: string; onClick: () => void }[];
  /** Contenido libre del popover; recibe una función para cerrarlo. Se monta solo mientras está abierto. */
  panel?: (close: () => void) => ReactNode;
  /** Colocado abajo a la derecha de la pantalla, fuera de un dock. */
  solo?: boolean;
  /** Colocado a la izquierda (el popover se abre hacia la derecha). */
  left?: boolean;
  /** Cuando cambia, el popover se cierra (p. ej. al cambiar de pestaña). */
  resetKey?: unknown;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const popover = !!(menu || panel);

  useEffect(() => setOpen(false), [resetKey]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className={`dock-add${solo ? " solo" : ""}${left ? " left" : ""}`} ref={ref}>
      {open && menu && (
        <div className="dock-menu" role="menu">
          {menu.map((m) => (
            <button key={m.label} role="menuitem" onClick={() => { setOpen(false); m.onClick(); }}>{m.label}</button>
          ))}
        </div>
      )}
      {open && panel && <div className="dock-menu dock-panel">{panel(() => setOpen(false))}</div>}
      <button className="dock-plus" aria-label={label} title={label} aria-haspopup={popover ? "true" : undefined} aria-expanded={popover ? open : undefined}
        onClick={() => (popover ? setOpen((o) => !o) : onClick?.())}>
        {icon ?? <PlusIcon />}
      </button>
    </div>
  );
}

/** Barra de pestañas flotante (dock translúcido) con un botón + circular aparte a la derecha. */
export default function Dock<T extends string>({ tabs, value, onChange, add }: {
  tabs: DockTab<T>[]; value: T; onChange: (id: T) => void; add?: DockAdd;
}) {
  return (
    <>
      <div className="dock-spacer" />
      <div className="dock-wrap">
        <AppSwitcher />
        <nav className="dock" aria-label="Secciones">
          {tabs.map((t) => (
            <button key={t.id} className={t.id === value ? "active" : ""} onClick={() => onChange(t.id)} aria-current={t.id === value}>
              {t.icon}<span>{t.label}</span>
            </button>
          ))}
        </nav>
        {add && <AddButton label={add.label} onClick={add.onClick} menu={add.menu} resetKey={value} />}
      </div>
    </>
  );
}

/** Botón con el logo de la app actual; abre un popover para saltar a otra app habilitada del grupo. */
export function AppSwitcher({ solo }: { solo?: boolean }) {
  const app = useApp();
  const { id = "" } = useParams();
  const enabled = useLiveQuery(() => db.groups.get(id).then((g) => g?.apps ?? []), [id]);
  const apps = APPS.filter((a) => enabled?.includes(a.id) || a.id === app.id);

  return (
    <AddButton left solo={solo} label={`Cambiar de aplicación (ahora ${app.name})`}
      icon={<img className="dock-logo" src={app.logo} alt="" />}
      panel={(close) => (
        <ul className="app-switch" role="menu">
          {apps.map((a) => (
            <li key={a.id}>
              <Link to={`/g/${id}/${a.id}`} role="menuitem" className={a.id === app.id ? "current" : ""} onClick={close} aria-current={a.id === app.id ? "page" : undefined}>
                <img src={a.logo} alt="" /><span>{a.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )} />
  );
}

/** Botón con el emoji del grupo actual; abre un popover para saltar a otro grupo sin volver al listado. */
export function GroupSwitcher({ currentId }: { currentId: string }) {
  const all = useLiveQuery(() => db.groups.toArray(), []) ?? [];
  const current = all.find((g) => g.id === currentId);
  const groups = sortGroups(all.filter((g) => !g.archived || g.id === currentId));

  return (
    <AddButton left solo label={`Cambiar de grupo (ahora ${current?.name ?? "…"})`}
      icon={<span className="dock-emoji">{current?.emoji ?? DEFAULT_GROUP_EMOJI}</span>}
      panel={(close) => (
        <ul className="app-switch" role="menu">
          {groups.map((g) => (
            <li key={g.id}>
              <Link to={`/g/${g.id}`} role="menuitem" className={g.id === currentId ? "current" : ""} onClick={close} aria-current={g.id === currentId ? "page" : undefined}>
                <span className="dock-emoji small">{g.emoji ?? DEFAULT_GROUP_EMOJI}</span><span>{g.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )} />
  );
}
