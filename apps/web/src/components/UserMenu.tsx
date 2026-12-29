import { useEffect, useRef, useState } from "react";
import { APP_VERSION } from "@colegasco/shared";
import { useAuth } from "../auth";
import { UserIcon, InfoIcon } from "./icons";
import ChangePasswordModal from "./ChangePasswordModal";
import AboutModal from "./AboutModal";
import NotificationsModal from "./NotificationsModal";
import SignupInviteModal from "./SignupInviteModal";

/** Icono de usuario con popover: nombre + cerrar sesión. */
export default function UserMenu() {
  const { session, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="user-menu" ref={ref}>
      <button className="icon-btn" aria-label="Usuario" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <UserIcon />
      </button>
      {open && (
        <div className="popover" role="menu">
          <p className="popover-name">{session?.user.username}</p>
          <button onClick={() => { setOpen(false); setInviteOpen(true); }}>Invitar a ColegasCo</button>
          <button onClick={() => { setOpen(false); setNotifyOpen(true); }}>Notificaciones</button>
          <button onClick={() => { setOpen(false); setPasswordOpen(true); }}>Cambiar contraseña</button>
          <button className="danger" onClick={signOut}>Cerrar sesión</button>
          <button className="about-btn" onClick={() => { setOpen(false); setAboutOpen(true); }}><InfoIcon /> About ColegasCo</button>
          <p className="popover-version muted">Versión {APP_VERSION}</p>
        </div>
      )}
      <SignupInviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <NotificationsModal open={notifyOpen} onClose={() => setNotifyOpen(false)} />
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}
