import React from "react";
import ReactDOM from "react-dom/client";
import "../styles.css";
import { AdminConsoleApp } from "./AdminConsoleApp";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AdminConsoleApp />
  </React.StrictMode>,
);
