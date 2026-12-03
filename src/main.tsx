import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ReminderPopup } from "./components/ReminderPopup";
import { applyTheme, loadPrefs } from "./lib/prefs";
import "./index.css";

// The same page serves the reminder popup window (index.html#reminder).
const popup = location.hash === "#reminder";
if (popup) {
  applyTheme(loadPrefs());
  document.documentElement.dataset.popup = "true";
}

createRoot(document.getElementById("root")!).render(<StrictMode>{popup ? <ReminderPopup /> : <App />}</StrictMode>);
