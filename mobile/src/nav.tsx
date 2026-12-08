import { createContext, useContext } from "react";

/** Screens pushed on top of the tabs. Back (hardware or header) pops one. */
export type Route = { name: "growth" } | { name: "settings" } | { name: "goal"; id: string };
export const NavContext = createContext<{ push: (r: Route) => void; pop: () => void }>({ push: () => {}, pop: () => {} });
export const useNav = () => useContext(NavContext);
