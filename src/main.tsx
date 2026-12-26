import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

const ShowroomPage = lazy(() => import("./pages/ShowroomPage"));
const CreatorPage = lazy(() => import("./pages/CreatorPage"));
const ShowroomAdminPage = lazy(() => import("./pages/ShowroomAdminPage"));

const path = typeof window !== "undefined" ? window.location.pathname : "";
const isShowroomAdminRoute = path === "/showroom/admin" || path.startsWith("/showroom/admin/");
const isCreatorRoute = path === "/showroom/creator" || path.startsWith("/showroom/creator/");
const isShowroomRoute = path === "/showroom" || path.startsWith("/showroom/");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isShowroomAdminRoute ? (
      <Suspense fallback={<div style={{ padding: 24, color: "#cbd5e1" }}>Loading Showroom Admin…</div>}>
        <ShowroomAdminPage />
      </Suspense>
    ) : isCreatorRoute ? (
      <Suspense fallback={<div style={{ padding: 24, color: "#cbd5e1" }}>Loading Creator Studio…</div>}>
        <CreatorPage />
      </Suspense>
    ) : isShowroomRoute ? (
      <Suspense fallback={<div style={{ padding: 24, color: "#cbd5e1" }}>Loading SL Showroom…</div>}>
        <ShowroomPage />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
