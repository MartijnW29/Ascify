#pragma once
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <unknwn.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mferror.h>
#include <ks.h>
#include <ksproxy.h>
#include <sddl.h>
#include <wrl/client.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstring>
#include <deque>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

using Microsoft::WRL::ComPtr;

// {7A3F1C52-9B4E-4E8D-A6C1-3D5B2E9F0A47}
inline constexpr GUID CLSID_AscifyVCam = {0x7a3f1c52, 0x9b4e, 0x4e8d, {0xa6, 0xc1, 0x3d, 0x5b, 0x2e, 0x9f, 0x0a, 0x47}};
inline constexpr wchar_t CLSID_AscifyVCam_String[] = L"{7A3F1C52-9B4E-4E8D-A6C1-3D5B2E9F0A47}";

// From ksmedia.h / ksproxy.h, defined here to avoid an initguid dance.
inline constexpr GUID ASCIFY_PINNAME_VIDEO_CAPTURE = {0xfb6c4281, 0x0353, 0x11d1, {0x90, 0x5f, 0x00, 0x00, 0xc0, 0xcc, 0x16, 0xba}};
inline constexpr GUID ASCIFY_IID_IKsControl = {0x28f54685, 0x06fd, 0x11d2, {0xb2, 0x7a, 0x00, 0xa0, 0xc9, 0x22, 0x31, 0x96}};

// Live COM objects, for DllCanUnloadNow.
extern std::atomic<long> g_objects;
struct ModuleRef {
  ModuleRef() { ++g_objects; }
  ~ModuleRef() { --g_objects; }
};

#define ASCIFY_REFCOUNT                                        \
  IFACEMETHODIMP_(ULONG) AddRef() override { return ++m_ref; } \
  IFACEMETHODIMP_(ULONG) Release() override {                  \
    const ULONG r = --m_ref;                                   \
    if (!r) delete this;                                       \
    return r;                                                  \
  }                                                            \
  std::atomic<ULONG> m_ref{1};                                 \
  ModuleRef m_moduleRef;

#define RETURN_IF_FAILED(expr)   \
  do {                           \
    HRESULT _hr = (expr);        \
    if (FAILED(_hr)) return _hr; \
  } while (0)
