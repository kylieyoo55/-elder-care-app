export interface CallRoomInfo {
  roomId: string;
  parentUrl: string;
  familyJoinUrl: string;
}

/**
 * Generates a unique, free, audio-only VDO.Ninja P2P call room for one-touch family calls.
 */
export function createCallRoom(contactId: string): CallRoomInfo {
  const safeId = contactId.replace(/[^a-zA-Z0-9]/g, "") || "family";
  const roomId = `ec${safeId}${Date.now().toString(36)}`;
  const parentUrl = `https://vdo.ninja/?room=${roomId}&push=parent&autostart&miconly&noheader&cleanoutput`;
  const familyJoinUrl = `https://vdo.ninja/?room=${roomId}&push=${encodeURIComponent(
    safeId
  )}&autostart&miconly&noheader`;

  return { roomId, parentUrl, familyJoinUrl };
}
