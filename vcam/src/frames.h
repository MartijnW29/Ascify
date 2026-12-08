#pragma once
#include "pch.h"
#include "shared.h"

// Owns the shared-memory mapping the app writes into, and draws the pause frame
// when Ascify is closed or not sending.
class FrameSource {
 public:
  FrameSource();
  ~FrameSource();
  FrameSource(const FrameSource&) = delete;
  FrameSource& operator=(const FrameSource&) = delete;

  void StreamStarted();
  void StreamStopped();

  // Fills `out` with a w x h BGRA frame, top-down.
  void GetFrameBGRA(uint32_t w, uint32_t h, std::vector<uint8_t>& out);

 private:
  bool CopyLiveFrame(uint32_t w, uint32_t h, std::vector<uint8_t>& out);
  void DrawPause(uint32_t w, uint32_t h, std::vector<uint8_t>& out);

  HANDLE m_map = nullptr;
  AscifySharedHeader* m_hdr = nullptr;
  const uint8_t* m_pixels = nullptr;
  std::vector<uint8_t> m_scratch;
  std::vector<uint8_t> m_pause;
  uint32_t m_pauseW = 0, m_pauseH = 0;
};

// BGRA (top-down) to NV12, BT.601 limited range.
void BgraToNv12(const uint8_t* bgra, uint32_t w, uint32_t h, uint8_t* nv12);
