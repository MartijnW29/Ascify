// Shared-memory layout between the Ascify app (writer) and the camera DLL (reader).
// Keep in sync with src-tauri/src/vcam.rs.
#pragma once
#include <cstdint>

#define ASCIFY_VCAM_MAPPING L"Global\\AscifyVirtualCamera"
#define ASCIFY_VCAM_MAGIC 0x4D414356u  // "VCAM"
#define ASCIFY_VCAM_VERSION 1u
#define ASCIFY_VCAM_MAX_W 1920u
#define ASCIFY_VCAM_MAX_H 1080u
#define ASCIFY_VCAM_PIXELS_OFFSET 256u
#define ASCIFY_VCAM_MAPPING_SIZE (ASCIFY_VCAM_PIXELS_OFFSET + ASCIFY_VCAM_MAX_W * ASCIFY_VCAM_MAX_H * 4u)

#pragma pack(push, 8)
struct AscifySharedHeader {
  uint32_t magic;         // set by the DLL
  uint32_t version;       // set by the DLL
  uint32_t width;         // frame written by the app: RGBA, bottom-up rows (WebGL readPixels)
  uint32_t height;
  uint64_t frameCounter;  // seqlock: odd while the app writes, even when done
  uint64_t writeTimeMs;   // GetTickCount64() of the last finished write
  uint32_t consumers;     // running streams (apps showing the camera), set by the DLL
  uint32_t outWidth;      // size the DLL streams, so the app can render at exactly that size
  uint32_t outHeight;
  uint32_t reserved[9];
};
#pragma pack(pop)
static_assert(sizeof(AscifySharedHeader) <= ASCIFY_VCAM_PIXELS_OFFSET, "header too large");
