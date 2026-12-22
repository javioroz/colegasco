import type { ComponentType } from "react";
import type { AppId, Group } from "@colegasco/shared";
import { logos } from "../assets/logos";
import { CestaBadge } from "./cestaco/CestaContent";
import NotasContent from "./cestaco/NotasContent";
import ContadorContent, { ContadorBadge } from "./contadorco/ContadorContent";
import FavorContent, { FavorBadge } from "./favorco/FavorContent";
import FavorSettings from "./favorco/FavorSettings";
import GastoContent, { GastoBadge } from "./gastoco/GastoContent";
import ViajeContent, { ViajeBadge } from "./viajeco/ViajeContent";

export interface GroupContentProps {
  group: Group;
  /** Elemento abierto dentro de la app (/g/:id/:appId/:subId), p. ej. un viaje. */
  subId?: string;
  /** El grupo ya no existe / se ha perdido el acceso: volver al listado de grupos. */
  onGone: () => void;
}

export interface AppDef {
  id: AppId;
  name: string;
  logo: string; // URL del logo (PNG)
  tagline: string;
  color: string; // color de acento de la app
  ready: boolean;
  /** Contenido de la app para un grupo. */
  Content: ComponentType<GroupContentProps>;
  /** Distintivo opcional en la ficha de la app dentro del grupo (p.ej. items pendientes). */
  Badge?: ComponentType<{ groupId: string }>;
  /** Sección extra en los ajustes del grupo (p. ej. la IA de FavoresCo). `open` = el menú está abierto. */
  Settings?: ComponentType<{ groupId: string; open: boolean; isOwner: boolean }>;
}

export const APPS: AppDef[] = [
  {
    id: "cestaco", name: "NotasCo", logo: logos.cestaco, tagline: "Lista de la compra y notas compartidas", color: "#2ECC71", ready: true,
    Content: NotasContent, Badge: CestaBadge,
  },
  {
    id: "gastoco", name: "GastosCo", logo: logos.gastoco, tagline: "Gastos compartidos", color: "#F5B041", ready: true,
    Content: GastoContent, Badge: GastoBadge,
  },
  {
    id: "favorco", name: "FavoresCo", logo: logos.favorco, tagline: "Favores entre amigos", color: "#FF6B6B", ready: true,
    Content: FavorContent, Badge: FavorBadge, Settings: FavorSettings,
  },
  {
    id: "viajeco", name: "ViajesCo", logo: logos.viajeco, tagline: "Planes de viaje en grupo", color: "#00CEC9", ready: true,
    Content: ViajeContent, Badge: ViajeBadge,
  },
  {
    id: "contadorco", name: "ContadoresCo", logo: logos.contadorco, tagline: "Contadores compartidos", color: "#8B5CF6", ready: true,
    Content: ContadorContent, Badge: ContadorBadge,
  },
];

export const getApp = (id?: string) => APPS.find((a) => a.id === id);

export const GROUP_EMOJIS = ["👥", "🏠", "🧑‍🤝‍🧑", "👯", "👨‍👩‍👧", "👫", "💑", "🎉", "🥳", "🍻", "🍷", "☕", "🍕", "🍔", "🍣", "🥗", "🍰", "🏖️", "✈️", "🏕️", "🌍", "🐶", "🐱", "🐼", "🦊", "🌳", "🌻", "🎓", "📚", "💼", "💻", "🛠️", "⚽", "🏀", "🎾", "🏃", "🚴", "🏋️", "🧘", "🎮", "🎲", "🎬", "🎵", "🎸", "🎨", "📸", "🛒", "🚗", "🏡", "🏢", "❤️", "💙", "💚", "🔥", "🌈", "⭐", "🚀", "👑", "🏴‍☠️"];
export const DEFAULT_GROUP_EMOJI = "👥";
