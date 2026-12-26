import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

const ShowroomPage = lazy(() => import("./pages/ShowroomPage"));
const isShowroomRoute =
  typeof window !== "undefined" &&
  (window.location.pathname === "/showroom" || window.location.pathname.startsWith("/showroom/"));

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isShowroomRoute ? (
      <Suspense fallback={<div style={{ padding: 24, color: "#cbd5e1" }}>Loading SL Showroom…</div>}>
        <ShowroomPage />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
