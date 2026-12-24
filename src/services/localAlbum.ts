import { ImageSourcePropType, Platform } from "react-native";
import * as MediaLibrary from "expo-media-library";

export interface AlbumPhoto {
  id: string;
  source: ImageSourcePropType;
  width: number;
  height: number;
  caption?: string;
  sub?: string;
}

export const FALLBACK_ALBUM_PHOTOS: AlbumPhoto[] = [
  {
    id: "fallback-1",
    source: require("../../assets/family/yeseul.jpg"),
    width: 1,
    height: 1,
    caption: "가족과 함께한 따뜻한 순간",
    sub: "늘 건강하고 행복하세요",
  },
  {
    id: "fallback-2",
    source: require("../../assets/family/bora.jpg"),
    width: 1,
    height: 1,
    caption: "보고 싶은 가족이 응원해요",
    sub: "필요할 땐 화면을 터치해 주세요",
  },
  {
    id: "fallback-3",
    source: require("../../assets/family/jaekwon.png"),
    width: 1,
    height: 1,
    caption: "오늘도 물 한 잔, 가벼운 산책",
    sub: "화면을 터치하면 버튼이 나와요",
  },
];

/**
 * Loads family photos from the device's local DCIM/Picture (or Pictures/DCIM/Camera) folder.
 * Falls back to bundled family photos if permission is denied or no local photos are found.
 */
export async function loadLocalAlbumPhotos(): Promise<{
  photos: AlbumPhoto[];
  sourceLabel: string;
}> {
  if (Platform.OS === "web") {
    return {
      photos: FALLBACK_ALBUM_PHOTOS,
      sourceLabel: "웹 미리보기 (기본 가족 사진 3장)",
    };
  }
  try {
    const currentPerm = await MediaLibrary.getPermissionsAsync();
    let granted = currentPerm.granted;
    if (!granted && currentPerm.canAskAgain !== false) {
      const requested = await MediaLibrary.requestPermissionsAsync();
      granted = requested.granted;
    }
    if (!granted) {
      return {
        photos: FALLBACK_ALBUM_PHOTOS,
        sourceLabel: "기본 사진 (사진 권한 필요)",
      };
    }

    const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
    const priority1 = albums.filter((a) => {
      const name = a.title.trim().toLowerCase();
      return name === "picture" || name === "pictures";
    });
    const priority2 = albums.filter((a) => {
      const name = a.title.trim().toLowerCase();
      return name === "dcim" || name === "camera";
    });

    const targetAlbums = priority1.length > 0 ? priority1 : priority2;
    let collected: MediaLibrary.Asset[] = [];
    let matchedAlbumTitle: string | null = null;

    if (targetAlbums.length > 0) {
      matchedAlbumTitle = targetAlbums.map((a) => a.title).join(", ");
      const seenIds = new Set<string>();
      for (const album of targetAlbums) {
        const result = await MediaLibrary.getAssetsAsync({
          first: 100,
          album,
          mediaType: [MediaLibrary.MediaType.photo],
          sortBy: [[MediaLibrary.SortBy.modificationTime, false]],
        });
        for (const asset of result.assets) {
          if (!seenIds.has(asset.id)) {
            seenIds.add(asset.id);
            collected.push(asset);
          }
        }
      }
    }

    if (collected.length === 0) {
      matchedAlbumTitle = null;
      const fallbackResult = await MediaLibrary.getAssetsAsync({
        first: 100,
        mediaType: [MediaLibrary.MediaType.photo],
        sortBy: [[MediaLibrary.SortBy.modificationTime, false]],
      });
      collected = fallbackResult.assets;
    }

    if (collected.length === 0) {
      return {
        photos: FALLBACK_ALBUM_PHOTOS,
        sourceLabel: "기본 사진 (DCIM/Picture 폴더가 비어 있음)",
      };
    }

    const photos: AlbumPhoto[] = collected.map((asset) => ({
      id: asset.id,
      source: { uri: asset.uri },
      width: asset.width || 1000,
      height: asset.height || 1000,
    }));

    return {
      photos,
      sourceLabel: matchedAlbumTitle
        ? `기기 폴더: ${matchedAlbumTitle} (${photos.length}장)`
        : `기기 전체 사진 (${photos.length}장)`,
    };
  } catch {
    return {
      photos: FALLBACK_ALBUM_PHOTOS,
      sourceLabel: "기본 사진 (로컬 앨범 불러오기 실패)",
    };
  }
}
