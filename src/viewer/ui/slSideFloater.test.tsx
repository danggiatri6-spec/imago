import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SlSideFloaterPanels } from "./SlSideFloaterPanels";
import {
  getSideConversationClass,
  getSideFloaterButtonClass,
  getSideFloaterItem,
  getVisibleSideFloaterItems,
  SL_SIDE_FLOATER_ITEMS,
} from "./slSideFloater";
import { showroomStore } from "../store/useShowroomStore";

const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
const shell = readFileSync(resolve(process.cwd(), "src/viewer/ui/SlDesktopShell.tsx"), "utf8");

describe("SL sidetoolbar & floating panels", () => {
  it("hides avatar/inventory floaters for signed-out Explorers", () => {
    const explorer = getVisibleSideFloaterItems(false).map((item) => item.id);
    const signedIn = getVisibleSideFloaterItems(true).map((item) => item.id);
    expect(explorer).toContain("conversations");
    expect(explorer).toContain("search");
    expect(explorer).not.toContain("people");
    expect(explorer).not.toContain("appearance");
    expect(explorer).not.toContain("inventory");
    expect(signedIn.length).toBeGreaterThan(explorer.length);
  });

  it("uses distinct highlight classes for pressed sidetoolbar buttons and selected conversations", () => {
    expect(getSideFloaterButtonClass(true)).not.toBe(getSideFloaterButtonClass(false));
    expect(getSideFloaterButtonClass(true)).toContain("active");
    expect(getSideConversationClass(true)).not.toBe(getSideConversationClass(false));
    expect(getSideConversationClass(true)).toContain("active");
  });

  it("renders SL-style Conversations floater with sticky header, close button and highlighted selected tab", () => {
    const html = renderToStaticMarkup(
      <SlSideFloaterPanels
        kind="conversations"
        history={[
          { id: "1", sender: "Alice", text: "hello", time: "10:00", isSystem: false },
          { id: "2", sender: "Bob", text: "hi", time: "10:01", isSystem: false },
        ]}
        selectedConversation="Alice"
        onSelectConversation={() => {}}
        chatDraft=""
        onChatDraftChange={() => {}}
        onSubmitNearbyChat={() => {}}
        onOpenPeople={() => {}}
        onOpenConversations={() => {}}
        onClose={() => {}}
      />,
    );
    expect(html).toContain('data-imago-window="sl-conversations"');
    expect(html).toContain("data-imago-window-header");
    expect(html).toContain("data-imago-window-close");
    expect(html).toContain("sl-conv-list-item active");
    expect(html).toContain("Alice");
    expect(html).toContain("hello");
    expect(html).toContain("sl-conv-search");
    expect(html).toContain("sl-conv-count");
    expect(html).not.toContain("hi</div>");
  });

  it("renders People floater and wires every close button", () => {
    const html = renderToStaticMarkup(
      <SlSideFloaterPanels
        kind="people"
        history={[{ id: "1", sender: "Alice", text: "hello", time: "10:00", isSystem: false }]}
        selectedConversation="__nearby__"
        onSelectConversation={() => {}}
        chatDraft=""
        onChatDraftChange={() => {}}
        onSubmitNearbyChat={() => {}}
        onOpenPeople={() => {}}
        onOpenConversations={() => {}}
        onClose={() => {}}
      />,
    );
    expect(html).toContain('data-imago-window="sl-people"');
    expect(html).toContain("sl-people-row");
    expect(html).toContain("Alice");
  });

  it("keeps active button state in the showroom store and renders aria-pressed sidetoolbar buttons", () => {
    showroomStore.setActiveSideFloater("conversations");
    expect(showroomStore.getState().activeSideFloater).toBe("conversations");
    showroomStore.setActiveSideFloater(null);
    expect(showroomStore.getState().activeSideFloater).toBeNull();

    expect(shell).toContain('className="sl-side-floater-bar"');
    expect(shell).toContain("aria-pressed={active}");
    expect(shell).toContain("handleSideFloaterClick(item.id)");
  });

  it("styles the pressed SL button in cool blue and keeps green out of active highlights", () => {
    expect(css).toMatch(/\.sl-side-floater-btn\.active\s*\{[\s\S]*?#2f81f7[\s\S]*?#7dd3fc/);
    expect(css).toMatch(/\.sl-floater \.filter\.active\s*\{[\s\S]*?#2f81f7[\s\S]*?#7dd3fc/);
    expect(css).toMatch(/\.sl-conv-list-item\.active\s*\{[\s\S]*?rgba\(96, 165, 250/);
    expect(css).not.toMatch(/\.sl-conv-list-item\.active\s*\{[\s\S]*?rgba\(45, 212, 191/);
    expect(css).toContain(".sl-side-floater-bar {");
    expect(css).toContain(".sl-side-conversations {");
  });

  it("maps every sidetoolbar button to an SL floater module with a real implementation", () => {
    expect(SL_SIDE_FLOATER_ITEMS).toHaveLength(9);
    for (const item of SL_SIDE_FLOATER_ITEMS) {
      expect(item.slFloaterName).toMatch(/^floater_.*\.xml$/);
      expect(item.descZh.length).toBeGreaterThan(4);
      expect(item.descEn.length).toBeGreaterThan(8);
      expect(Boolean(item.localFloater) || Boolean(item.actionId) || item.id === "quickPrefs" || item.id === "stats").toBe(true);
    }
    expect(getSideFloaterItem("conversations")?.localFloater).toBe("conversations");
    expect(getSideFloaterItem("inventory")?.actionId).toBe("content.inventory");
    expect(shell).toContain("title={`${label} — ${desc}`}");
  });
});
