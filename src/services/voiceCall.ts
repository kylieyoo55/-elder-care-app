export interface CallRoomInfo {
  roomId: string;
  parentUrl: string;
  familyJoinUrl: string;
}

/**
 * Generates a unique, free, audio-only VDO.Ninja P2P call room for one-touch family calls.
 * For group calls (e.g., emergency SOS), omits fixed `&push=` on the family link so multiple
 * siblings can join simultaneously without stream ID collisions.
 */
export function createCallRoom(
  contactId: string,
  options?: { isGroup?: boolean }
): CallRoomInfo {
  const safeId = contactId.replace(/[^a-zA-Z0-9]/g, "") || "family";
  const roomId = `ec${safeId}${Date.now().toString(36)}`;
  const parentUrl = `https://vdo.ninja/?room=${roomId}&push=parent&autostart&miconly&noheader&cleanoutput`;
  const familyJoinUrl = options?.isGroup
    ? `https://vdo.ninja/?room=${roomId}&autostart&miconly&noheader`
    : `https://vdo.ninja/?room=${roomId}&push=${encodeURIComponent(
        safeId
      )}&autostart&miconly&noheader`;

  return { roomId, parentUrl, familyJoinUrl };
}
