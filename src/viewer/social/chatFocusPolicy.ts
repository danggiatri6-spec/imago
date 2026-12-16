/**
 * Policy controlling when the 3D camera focuses on a chat partner's face:
 * 1. Merely opening the Chat menu MUST NOT move or change the camera.
 * 2. Camera only follows a partner's face AFTER the user confirms/selects a chat target.
 * 3. If the confirmed chat target is NOT on the same land/parcel (`landId !== currentLandId`),
 *    the camera MUST NOT change.
 */

export interface ChatPartnerTarget {
  id: string;
  name: string;
  landId: string;
  x: number;
  y: number;
  z: number;
}

export interface ClickedPeerTarget {
  name: string;
  landId: string;
  x: number;
  y: number;
  z: number;
}

export interface ResolveChatFocusParams {
  chatPanelOpen: boolean;
  pureChatMode: boolean;
  focusPartnerFace: boolean;
  currentLandId: string;
  confirmedPartnerId: string | null;
  clickedPeer: ClickedPeerTarget | null;
  candidates: readonly ChatPartnerTarget[];
}

export function resolveChatFaceFocusTarget(
  params: ResolveChatFocusParams,
): { name: string; x: number; y: number; z: number } | null {
  if (!params.chatPanelOpen || params.pureChatMode || !params.focusPartnerFace) {
    return null;
  }

  if (params.clickedPeer) {
    if (params.clickedPeer.landId !== params.currentLandId) {
      return null;
    }
    return {
      name: params.clickedPeer.name,
      x: params.clickedPeer.x,
      y: params.clickedPeer.y,
      z: params.clickedPeer.z,
    };
  }

  if (!params.confirmedPartnerId) {
    return null;
  }

  const found = params.candidates.find((c) => c.id === params.confirmedPartnerId);
  if (!found || found.landId !== params.currentLandId) {
    return null;
  }

  return { name: found.name, x: found.x, y: found.y, z: found.z };
}
