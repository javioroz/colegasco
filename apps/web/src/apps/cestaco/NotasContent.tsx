import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../../api";
import Dock from "../../components/Dock";
import { CartIcon, NoteIcon } from "../../components/icons";
import SyncButton from "../../components/SyncButton";
import { db } from "../../db";
import { useLiveQuery } from "dexie-react-hooks";
import type { GroupContentProps } from "../registry";
import ShoppingTab from "./CestaContent";
import NotesTab from "./NotesTab";
import { syncNotes } from "./notesSync";

type Tab = "shopping" | "notes";
type AddProps = { addOpen: boolean; onAddClose: () => void };

/** NotasCo: pestañas «Compra» (lista de la compra) y «Notas» (markdown). */
export default function NotasContent(props: GroupContentProps) {
  const [tab, setTab] = useState<Tab>("shopping");
  const [adding, setAdding] = useState(false);
  const closeAdd = useCallback(() => setAdding(false), []);
  return (
    <>
      {tab === "shopping" ? <ShoppingTab {...props} addOpen={adding} onAddClose={closeAdd} /> : <NotasPane {...props} addOpen={adding} onAddClose={closeAdd} />}
      <Dock<Tab>
        value={tab} onChange={(t) => { setAdding(false); setTab(t); }}
        tabs={[
          { id: "shopping", label: "Compra", icon: <CartIcon /> },
          { id: "notes", label: "Notas", icon: <NoteIcon /> },
        ]}
        add={{ label: tab === "shopping" ? "Añadir item" : "Añadir nota", onClick: () => setAdding(true) }}
      />
    </>
  );
}

function NotasPane({ group, onGone, addOpen, onAddClose }: GroupContentProps & AddProps) {
  const id = group.id;
  const pending = useLiveQuery(() => db.notes.where("[groupId+dirty]").equals([id, 1]).count(), [id]);
  const [status, setStatus] = useState<"idle" | "syncing" | "offline" | "error">("idle");

  const sync = useCallback(async () => {
    setStatus("syncing");
    try {
      await syncNotes(id);
      setStatus("idle");
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 404) return onGone();
        setStatus("error");
      } else setStatus("offline");
    }
  }, [id, onGone]);

  useEffect(() => {
    void sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [sync]);

  return (
    <>
      <SyncButton status={status} pending={pending ?? 0} onClick={sync} />
      <NotesTab groupId={id} onSaved={() => void sync()} addOpen={addOpen} onAddClose={onAddClose} />
    </>
  );
}
