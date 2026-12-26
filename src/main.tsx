import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

const ShowroomPage = lazy(() => import("./pages/ShowroomPage"));
const CreatorPage = lazy(() => import("./pages/CreatorPage"));
const UnifiedAdminPage = lazy(() => import("./pages/UnifiedAdminPage"));

const path = typeof window !== "undefined" ? window.location.pathname : "";
const isUnifiedAdminRoute = path === "/admin" || path.startsWith("/admin/");
const isShowroomAdminRoute = path === "/showroom/admin" || path.startsWith("/showroom/admin/");
const isCreatorRoute = path === "/showroom/creator" || path.startsWith("/showroom/creator/");
const isShowroomRoute = path === "/showroom" || path.startsWith("/showroom/");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isUnifiedAdminRoute ? (
      <Suspense fallback={<div style={{ padding: 24, color: "#cbd5e1" }}>Loading InRealm Admin Hub…</div>}>
        <UnifiedAdminPage defaultTab="inrealm" />
      </Suspense>
    ) : isShowroomAdminRoute ? (
      <Suspense fallback={<div style={{ padding: 24, color: "#cbd5e1" }}>Loading Showroom Admin…</div>}>
        <UnifiedAdminPage defaultTab="showroom" />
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
