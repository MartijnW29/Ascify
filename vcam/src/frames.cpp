#include "frames.h"

namespace {

// The same 5-row block font as the in-app startup animation.
const char* const kLogo[5] = {
    " ███   ████  ████ ███ █████ █   █",
    "█   █ █     █      █  █      █ █ ",
    "█████  ███  █      █  ████    █  ",
    "█   █     █ █      █  █       █  ",
    "█   █ ████   ████ ███ █       █  ",
};

// UTF-8 '█' is 3 bytes; walk the row as code points.
std::vector<bool> LogoRow(const char* s) {
  std::vector<bool> row;
  for (const unsigned char* p = reinterpret_cast<const unsigned char*>(s); *p;) {
    if (*p == ' ') {
      row.push_back(false);
      ++p;
    } else {
      row.push_back(true);
      p += 3;
    }
  }
  return row;
}

constexpr uint8_t kBg[3] = {0x14, 0x0a, 0x02};      // #020a14 as B, G, R
constexpr uint8_t kAccent[3] = {0xff, 0xdc, 0x7f};  // #7fdcff as B, G, R

inline void Blend(uint8_t* px, const uint8_t* col, float a) {
  for (int i = 0; i < 3; ++i) px[i] = static_cast<uint8_t>(px[i] + (col[i] - px[i]) * a);
  px[3] = 255;
}

void FillRect(std::vector<uint8_t>& img, uint32_t w, uint32_t h, int x0, int y0, int x1, int y1,
              const uint8_t* col, float a) {
  x0 = std::max(x0, 0);
  y0 = std::max(y0, 0);
  x1 = std::min<int>(x1, w);
  y1 = std::min<int>(y1, h);
  for (int y = y0; y < y1; ++y)
    for (int x = x0; x < x1; ++x) Blend(&img[(size_t(y) * w + x) * 4], col, a);
}

// Running streams in this process (Teams, the Camera app, ...), shared by all sources.
std::atomic<uint32_t> g_consumers{0};

}  // namespace

FrameSource::FrameSource() {
  // The camera DLL runs inside the Frame Server service, so the mapping lives in the
  // Global namespace with a DACL that lets the signed-in user's Ascify app write to it.
  PSECURITY_DESCRIPTOR sd = nullptr;
  if (ConvertStringSecurityDescriptorToSecurityDescriptorW(
          L"D:(A;;GA;;;SY)(A;;GA;;;LS)(A;;GA;;;BA)(A;;GRGW;;;IU)(A;;GRGW;;;AU)", SDDL_REVISION_1, &sd,
          nullptr)) {
    SECURITY_ATTRIBUTES sa{sizeof(sa), sd, FALSE};
    m_map = CreateFileMappingW(INVALID_HANDLE_VALUE, &sa, PAGE_READWRITE, 0, ASCIFY_VCAM_MAPPING_SIZE,
                               ASCIFY_VCAM_MAPPING);
    LocalFree(sd);
  }
  if (m_map) {
    auto* base = static_cast<uint8_t*>(MapViewOfFile(m_map, FILE_MAP_ALL_ACCESS, 0, 0, 0));
    if (base) {
      m_hdr = reinterpret_cast<AscifySharedHeader*>(base);
      m_pixels = base + ASCIFY_VCAM_PIXELS_OFFSET;
      m_hdr->magic = ASCIFY_VCAM_MAGIC;
      m_hdr->version = ASCIFY_VCAM_VERSION;
    }
  }
}

FrameSource::~FrameSource() {
  if (m_hdr) {
    m_hdr->consumers = 0;
    UnmapViewOfFile(m_hdr);
  }
  if (m_map) CloseHandle(m_map);
}

void FrameSource::StreamStarted() {
  const uint32_t n = ++g_consumers;
  if (m_hdr) m_hdr->consumers = n;
}

void FrameSource::StreamStopped() {
  uint32_t n = g_consumers.load();
  while (n && !g_consumers.compare_exchange_weak(n, n - 1)) {
  }
  if (m_hdr) m_hdr->consumers = n ? n - 1 : 0;
}

void FrameSource::GetFrameBGRA(uint32_t w, uint32_t h, std::vector<uint8_t>& out) {
  out.resize(size_t(w) * h * 4);
  if (m_hdr) {
    m_hdr->outWidth = w;
    m_hdr->outHeight = h;
    m_hdr->consumers = g_consumers.load();
  }
  if (!CopyLiveFrame(w, h, out)) DrawPause(w, h, out);
}

bool FrameSource::CopyLiveFrame(uint32_t w, uint32_t h, std::vector<uint8_t>& out) {
  if (!m_hdr) return false;
  const uint64_t written = m_hdr->writeTimeMs;
  if (!written || GetTickCount64() - written > 1500) return false;  // app closed or idle

  for (int attempt = 0; attempt < 4; ++attempt) {
    const uint64_t c1 = m_hdr->frameCounter;
    if (c1 & 1) {
      Sleep(1);
      continue;
    }
    MemoryBarrier();
    const uint32_t sw = m_hdr->width, sh = m_hdr->height;
    if (!sw || !sh || sw > ASCIFY_VCAM_MAX_W || sh > ASCIFY_VCAM_MAX_H) return false;
    m_scratch.resize(size_t(sw) * sh * 4);
    memcpy(m_scratch.data(), m_pixels, m_scratch.size());
    MemoryBarrier();
    if (m_hdr->frameCounter != c1) continue;  // torn read, try again

    // RGBA bottom-up (any size) to BGRA top-down (w x h), nearest neighbour.
    for (uint32_t y = 0; y < h; ++y) {
      const uint32_t sy = sh - 1 - (uint64_t(y) * sh / h);
      const uint8_t* srow = &m_scratch[size_t(sy) * sw * 4];
      uint8_t* drow = &out[size_t(y) * w * 4];
      for (uint32_t x = 0; x < w; ++x) {
        const uint8_t* s = srow + (uint64_t(x) * sw / w) * 4;
        drow[x * 4 + 0] = s[2];
        drow[x * 4 + 1] = s[1];
        drow[x * 4 + 2] = s[0];
        drow[x * 4 + 3] = 255;
      }
    }
    return true;
  }
  return false;
}

void FrameSource::DrawPause(uint32_t w, uint32_t h, std::vector<uint8_t>& out) {
  if (m_pauseW != w || m_pauseH != h) {
    m_pauseW = w;
    m_pauseH = h;
    m_pause.resize(size_t(w) * h * 4);
    for (size_t i = 0; i < m_pause.size(); i += 4) {
      m_pause[i] = kBg[0];
      m_pause[i + 1] = kBg[1];
      m_pause[i + 2] = kBg[2];
      m_pause[i + 3] = 255;
    }
    const int cols = 33, rows = 5;
    const int cw = std::max(1, int(w * 0.42f / cols));
    const int ch = std::max(1, int(cw * 1.65f));
    const int x0 = (int(w) - cw * cols) / 2;
    const int y0 = (int(h) - ch * rows) / 2 - ch;
    for (int r = 0; r < rows; ++r) {
      const auto row = LogoRow(kLogo[r]);
      for (int c = 0; c < int(row.size()); ++c)
        if (row[c]) FillRect(m_pause, w, h, x0 + c * cw, y0 + r * ch, x0 + (c + 1) * cw, y0 + (r + 1) * ch, kAccent, 0.55f);
    }
    // Thin HUD corners, as in the app.
    const int m = int(h / 24), len = int(h / 18), t = std::max(1, int(h / 540));
    const int cx[2] = {m, int(w) - m}, cy[2] = {m, int(h) - m};
    for (int i = 0; i < 2; ++i)
      for (int j = 0; j < 2; ++j) {
        const int sx = i ? -1 : 1, sy = j ? -1 : 1;
        FillRect(m_pause, w, h, std::min(cx[i], cx[i] + sx * len), cy[j] - (j ? t : 0),
                 std::max(cx[i], cx[i] + sx * len), cy[j] + (j ? 0 : t), kAccent, 0.5f);
        FillRect(m_pause, w, h, cx[i] - (i ? t : 0), std::min(cy[j], cy[j] + sy * len), cx[i] + (i ? 0 : t),
                 std::max(cy[j], cy[j] + sy * len), kAccent, 0.5f);
      }
  }
  memcpy(out.data(), m_pause.data(), out.size());

  // Three dots under the logo; one lights up per beat, so viewers see the feed is alive.
  const int dot = std::max(2, int(h / 90));
  const int gap = dot * 3;
  const int y = int(h / 2) + int(h / 9);
  const int beat = int((GetTickCount64() / 600) % 3);
  for (int i = 0; i < 3; ++i) {
    const int x = int(w / 2) + (i - 1) * gap - dot / 2;
    FillRect(out, w, h, x, y, x + dot, y + dot, kAccent, i == beat ? 0.9f : 0.25f);
  }
}

void BgraToNv12(const uint8_t* bgra, uint32_t w, uint32_t h, uint8_t* nv12) {
  uint8_t* yPlane = nv12;
  uint8_t* uv = nv12 + size_t(w) * h;
  for (uint32_t y = 0; y < h; ++y) {
    const uint8_t* s = bgra + size_t(y) * w * 4;
    uint8_t* d = yPlane + size_t(y) * w;
    for (uint32_t x = 0; x < w; ++x, s += 4)
      d[x] = uint8_t(((66 * s[2] + 129 * s[1] + 25 * s[0] + 128) >> 8) + 16);
  }
  for (uint32_t y = 0; y < h; y += 2) {
    const uint8_t* r0 = bgra + size_t(y) * w * 4;
    const uint8_t* r1 = bgra + size_t(std::min(y + 1, h - 1)) * w * 4;
    uint8_t* d = uv + size_t(y / 2) * w;
    for (uint32_t x = 0; x < w; x += 2) {
      const uint32_t x1 = std::min(x + 1, w - 1);
      const int b = (r0[x * 4] + r0[x1 * 4] + r1[x * 4] + r1[x1 * 4]) / 4;
      const int g = (r0[x * 4 + 1] + r0[x1 * 4 + 1] + r1[x * 4 + 1] + r1[x1 * 4 + 1]) / 4;
      const int r = (r0[x * 4 + 2] + r0[x1 * 4 + 2] + r1[x * 4 + 2] + r1[x1 * 4 + 2]) / 4;
      d[x] = uint8_t(((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128);
      d[x + 1] = uint8_t(((112 * r - 94 * g - 18 * b + 128) >> 8) + 128);
    }
  }
}
