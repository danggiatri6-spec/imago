import { describe, expect, it } from "vitest";
import { shouldEmitPublicScreenSubtitle } from "./SocialChatVoicePanel";

describe("Chat Channel Privacy Isolation", () => {
  it("emits public screen subtitle ONLY for local public speech", () => {
    expect(shouldEmitPublicScreenSubtitle("local", true, false)).toBe(true);
    expect(shouldEmitPublicScreenSubtitle("local", true, true)).toBe(false);
    expect(shouldEmitPublicScreenSubtitle("local", false, false)).toBe(false);
  });

  it("never emits friend/group chat messages to public screen", () => {
    expect(shouldEmitPublicScreenSubtitle("group", true, false)).toBe(false);
    expect(shouldEmitPublicScreenSubtitle("group", false, false)).toBe(false);
  });
});
