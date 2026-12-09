import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import "./premium-v8.css";
import "./platform-shells.css";
import "./premium-controls.css";
import "./cupertino-motion.css";
import "./brand-typography.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
