import { createContext, useContext } from "react";

/** Screens pushed on top of the tabs. Back (hardware or header) pops one. */
export type Route = { name: "growth" } | { name: "settings" } | { name: "goal"; id: string };
export const NavContext = createContext<{ push: (r: Route) => void; pop: () => void; goTab: (key: string) => void }>({ push: () => {}, pop: () => {}, goTab: () => {} });
export const useNav = () => useContext(NavContext);
