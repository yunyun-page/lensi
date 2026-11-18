import { createClient } from "@supabase/supabase-js";
import * as ImageManipulator from "expo-image-manipulator";

export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || "https://demo-project.supabase.co";
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "public-anon-key-placeholder";

export const isSupabaseConfigured = Boolean(
  process.env.EXPO_PUBLIC_SUPABASE_URL &&
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY &&
    !process.env.EXPO_PUBLIC_SUPABASE_URL.includes("demo-project")
);

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const STORAGE_BUCKETS = {
  FEED_IMAGES: "feed-images",
  IMAGES: "lensi-images",
  VOICES: "lensi-voices",
} as const;

export async function uploadLensiMedia(
  bucket: (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS],
  filePath: string,
  blob: Blob,
  contentType: string
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(filePath, blob, {
      contentType,
      upsert: true,
    });
  if (error || !data) {
    throw error ?? new Error("Storage upload failed");
  }
  const { data: pub } = supabase.storage.from(bucket).getPublicUrl(data.path);
  return pub.publicUrl;
}

/**
 * Downsizes image on-device/browser to max width 1080px, JPEG quality 0.7,
 * and uploads binary Blob to Supabase Storage `feed-images/{userId}/{timestamp}.jpg`.
 */
export async function compressAndUploadFeedImage(
  uri: string,
  userId: string
): Promise<{
  publicUrl: string;
  compressed: boolean;
  uploadedToBucket: boolean;
}> {
  let finalUri = uri;
  let compressed = false;

  try {
    const manipulated = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1080 } }],
      { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
    );
    if (manipulated?.uri) {
      finalUri = manipulated.uri;
      compressed = true;
    }
  } catch {
    // External remote sample URLs without CORS canvas read fallback cleanly
    compressed = false;
  }

  if (!isSupabaseConfigured) {
    return { publicUrl: finalUri, compressed, uploadedToBucket: false };
  }

  try {
    const res = await fetch(finalUri);
    const blob = await res.blob();
    const path = `${userId}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.jpg`;
    const uploadedUrl = await uploadLensiMedia(
      STORAGE_BUCKETS.FEED_IMAGES,
      path,
      blob,
      "image/jpeg"
    );
    return { publicUrl: uploadedUrl, compressed: true, uploadedToBucket: true };
  } catch {
    return { publicUrl: finalUri, compressed, uploadedToBucket: false };
  }
}
