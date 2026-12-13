import { createContext, useContext, useEffect } from "react";

/** Una pantalla con portada ("hero") pide al header de la app que sea transparente y se superponga a ella. */
export const HeroModeCtx = createContext<(on: boolean) => void>(() => {});

export function useHeroMode() {
  const set = useContext(HeroModeCtx);
  useEffect(() => { set(true); return () => set(false); }, [set]);
}
