import { createContext, useContext, useState, type ReactNode } from "react";
import { REGULATIONS, type RegulationId } from "./data";

const STORAGE_KEY = "csc:regulation";

function loadRegulation(): RegulationId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (REGULATIONS.some((r) => r.id === saved)) return saved as RegulationId;
  } catch {
    /* storage unavailable: fall back to the default */
  }
  return "M-D";
}

const RegulationContext = createContext<{
  regulation: RegulationId;
  setRegulation: (reg: RegulationId) => void;
}>({ regulation: "M-D", setRegulation: () => {} });

export function RegulationProvider({ children }: { children: ReactNode }) {
  const [regulation, setState] = useState<RegulationId>(loadRegulation);
  const setRegulation = (reg: RegulationId) => {
    setState(reg);
    try {
      localStorage.setItem(STORAGE_KEY, reg);
    } catch {
      /* not persisted; still applies for this visit */
    }
  };
  return (
    <RegulationContext.Provider value={{ regulation, setRegulation }}>
      {children}
    </RegulationContext.Provider>
  );
}

export function useRegulation() {
  return useContext(RegulationContext);
}
