import { createContext, useContext } from "react";

/** Screens pushed on top of the tabs. Back (hardware or header) pops one. */
export type Route = { name: "settings" } | { name: "goal"; id: string };
/** Tabs: today, tasks, calendar, progress. goTab also takes "goals" / "habits" / "review" (the Progress sections). `capture` opens the quick-add sheet. */
export const NavContext = createContext<{ push: (r: Route) => void; pop: () => void; goTab: (key: string) => void; capture: () => void; replay: () => void }>({ push: () => {}, pop: () => {}, goTab: () => {}, capture: () => {}, replay: () => {} });
export const useNav = () => useContext(NavContext);

