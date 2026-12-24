import * as Location from "expo-location";

export interface LocationInfo {
  latitude: number;
  longitude: number;
  address: string;
  googleMapsUrl: string;
  kakaoMapUrl: string;
}

export async function ensureLocationPermissionOnce(): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (current.canAskAgain === false) return false;
  const requested = await Location.requestForegroundPermissionsAsync();
  return requested.granted;
}

/**
 * Requests foreground location permission once (if not yet granted) and returns the current
 * coordinates, a readable Korean address (falling back to numeric coordinates), and map URLs.
 */
export async function getCurrentLocationInfo(): Promise<LocationInfo | null> {
  try {
    const granted = await ensureLocationPermissionOnce();
    if (!granted) {
      return null;
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const { latitude, longitude } = position.coords;

    let address = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
    try {
      const results = await Location.reverseGeocodeAsync({ latitude, longitude });
      if (results.length > 0) {
        const item = results[0];
        const parts = [
          item.region,
          item.city,
          item.district,
          item.street,
          item.streetNumber,
          item.name,
        ]
          .map((p) => (p ?? "").trim())
          .filter(Boolean);

        const uniqueParts: string[] = [];
        for (const part of parts) {
          if (!uniqueParts.some((existing) => existing === part || existing.includes(part))) {
            uniqueParts.push(part);
          }
        }
        if (uniqueParts.length > 0) {
          address = uniqueParts.join(" ");
        }
      }
    } catch {
      // Offline or Play Services unavailable: fall back to coordinates
    }

    const googleMapsUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
    const kakaoMapUrl = `https://map.kakao.com/link/map/${encodeURIComponent(
      "부모님 현재 위치"
    )},${latitude},${longitude}`;

    return {
      latitude,
      longitude,
      address,
      googleMapsUrl,
      kakaoMapUrl,
    };
  } catch {
    return null;
  }
}
