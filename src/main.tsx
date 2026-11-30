import { getCurrentWindow } from "@tauri-apps/api/window";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { QuickWindow } from "./features/quick/QuickWindow";
import { I18nProvider, startingLanguage } from "./lib/i18n/I18n";
import "./styles.css";

// The small 변환 창 of 우클릭 변환 (window `quick`, lib.rs) is the same page with its own root.
const quick = getCurrentWindow().label === "quick";

// The language first (a local IPC call), so the first screen is already in it.
startingLanguage().then((language) => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <I18nProvider initial={language}>{quick ? <QuickWindow /> : <App />}</I18nProvider>
    </React.StrictMode>,
  );
});
