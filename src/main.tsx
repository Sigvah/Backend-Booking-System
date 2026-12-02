import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { RegulationProvider } from "./regulation";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RegulationProvider>
      <App />
    </RegulationProvider>
  </React.StrictMode>,
);
