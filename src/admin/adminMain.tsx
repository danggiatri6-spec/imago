import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import "../styles.css";

const AdminConsoleApp = lazy(() =>
  import("./AdminConsoleApp").then((module) => ({ default: module.AdminConsoleApp })),
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: "#475569" }}>正在加载管理控制台…</div>}>
      <AdminConsoleApp />
    </Suspense>
  </React.StrictMode>,
);
