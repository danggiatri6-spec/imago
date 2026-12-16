import { describe, expect, it } from "vitest";
import { resolveChatFaceFocusTarget, type ChatPartnerTarget } from "./chatFocusPolicy";

const CANDIDATES: ChatPartnerTarget[] = [
  { id: "mary_uuid", name: "玛丽", landId: "town", x: 3.4, y: 0, z: -2.6 },
  { id: "alicia_uuid", name: "Alicia 爱丽丝", landId: "private-land", x: 4.8, y: 0, z: 2.2 },
];

describe("resolveChatFaceFocusTarget", () => {
  it("does NOT change camera when chat panel opens without a confirmed partner", () => {
    const target = resolveChatFaceFocusTarget({
      chatPanelOpen: true,
      pureChatMode: false,
      focusPartnerFace: true,
      currentLandId: "town",
      confirmedPartnerId: null,
      clickedPeer: null,
      candidates: CANDIDATES,
    });
    expect(target).toBeNull();
  });

  it("follows confirmed partner's face when on the same land", () => {
    const target = resolveChatFaceFocusTarget({
      chatPanelOpen: true,
      pureChatMode: false,
      focusPartnerFace: true,
      currentLandId: "town",
      confirmedPartnerId: "mary_uuid",
      clickedPeer: null,
      candidates: CANDIDATES,
    });
    expect(target).toEqual({ name: "玛丽", x: 3.4, y: 0, z: -2.6 });
  });

  it("does NOT change camera when confirmed partner is on a different land", () => {
    const target = resolveChatFaceFocusTarget({
      chatPanelOpen: true,
      pureChatMode: false,
      focusPartnerFace: true,
      currentLandId: "room",
      confirmedPartnerId: "mary_uuid",
      clickedPeer: null,
      candidates: CANDIDATES,
    });
    expect(target).toBeNull();
  });

  it("does NOT change camera when clicked peer belongs to another land", () => {
    const target = resolveChatFaceFocusTarget({
      chatPanelOpen: true,
      pureChatMode: false,
      focusPartnerFace: true,
      currentLandId: "private-land",
      confirmedPartnerId: null,
      clickedPeer: { name: "访客A", landId: "town", x: 1, y: 0, z: 1 },
      candidates: CANDIDATES,
    });
    expect(target).toBeNull();
  });
});
