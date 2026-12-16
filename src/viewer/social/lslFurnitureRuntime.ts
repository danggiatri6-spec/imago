import type { AvatarGesturePreset } from "../../types";
import type { CreatorHudState, SlDialogState } from "../store/useShowroomStore";

export interface LslPosePreset {
  id: string;
  label: string;
  gesture: AvatarGesturePreset;
  seatOffsetY: number;
}

export const DEFAULT_AVSITTER_POSES: readonly LslPosePreset[] = [
  { id: "relax", label: "Relax Sit", gesture: "idle", seatOffsetY: 0.45 },
  { id: "wave", label: "Greet Wave", gesture: "wave", seatOffsetY: 0.45 },
  { id: "cheer", label: "Celebrate", gesture: "cheer", seatOffsetY: 0.48 },
  { id: "dance", label: "Lounge Groove", gesture: "dance", seatOffsetY: 0.5 },
  { id: "bow", label: "Tea Bow", gesture: "bow", seatOffsetY: 0.45 },
] as const;

export const DEFAULT_CREATOR_HUD_SWATCHES: CreatorHudState["swatches"] = [
  { id: "oak", label: "Warm Oak", colorHex: "#b08968" },
  { id: "walnut", label: "Dark Walnut", colorHex: "#5c4033" },
  { id: "ivory", label: "Ivory Linen", colorHex: "#ece6dc" },
  { id: "slate", label: "Slate Blue", colorHex: "#475569" },
  { id: "sage", label: "Botanical Sage", colorHex: "#6b8f71" },
  { id: "obsidian", label: "Obsidian", colorHex: "#1e293b" },
];

export function buildObjectLslDialog(params: {
  objectId: string;
  objectName: string;
  ownerName?: string;
}): Omit<SlDialogState, "page"> {
  const lower = params.objectName.toLowerCase();
  const isHouse = /house|villa|pavilion|cabin|room|屋|房|建筑/.test(lower);

  if (isHouse) {
    return {
      id: `dlg-${Date.now().toString(36)}`,
      objectId: params.objectId,
      objectName: params.objectName,
      ownerName: params.ownerName ?? "Showroom Creator",
      channel: -4021,
      message: `${params.objectName} — House Rezzer Control
Select a facade theme, toggle interior lights, or inspect footprint.`,
      buttons: ["Open HUD", "Warm Oak", "Ivory Linen", "Obsidian", "Inspect LI", "Close"],
    };
  }

  return {
    id: `dlg-${Date.now().toString(36)}`,
    objectId: params.objectId,
    objectName: params.objectName,
    ownerName: params.ownerName ?? "Showroom Creator",
    channel: -8842,
    message: `${params.objectName} — AVsitter / LSL Menu
Choose a pose, open the Creator Texture HUD, or adjust seat.`,
    buttons: ["Relax Sit", "Greet Wave", "Celebrate", "Lounge Groove", "Open HUD", "Stand Up"],
  };
}

export interface ParsedSlChannelCommand {
  channel: number;
  message: string;
}

/** Parses classic Second Life /channel messages (e.g. "/1 sit" or "/99 reset") */
export function parseSlChannelCommand(raw: string): ParsedSlChannelCommand | null {
  const trimmed = raw.trim();
  const m = /^\/(\d+)\s+(.+)$/.exec(trimmed);
  if (!m) return null;
  const channel = Number(m[1]);
  const message = m[2]?.trim() ?? "";
  if (!Number.isFinite(channel) || !message) return null;
  return { channel, message };
}
