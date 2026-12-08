// Loads AscifyVCam.dll directly (no install), starts the stream, pulls frames
// and writes the last one to frame.bmp. Usage: harness.exe <dll> <out.bmp> [rgb32]
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <mfapi.h>
#include <mfidl.h>
#include <wrl/client.h>
#include <cstdio>
#include <vector>
using Microsoft::WRL::ComPtr;

static const GUID CLSID_AscifyVCam = {0x7a3f1c52, 0x9b4e, 0x4e8d, {0xa6, 0xc1, 0x3d, 0x5b, 0x2e, 0x9f, 0x0a, 0x47}};

#define CHECK(x)                                                     \
  do {                                                               \
    HRESULT _h = (x);                                                \
    if (FAILED(_h)) {                                                \
      printf("FAILED %s: 0x%08lx\n", #x, static_cast<unsigned long>(_h)); \
      return 1;                                                      \
    }                                                                \
  } while (0)

int wmain(int argc, wchar_t** argv) {
  if (argc < 3) return 2;
  const bool rgb = argc > 3;
  CHECK(CoInitializeEx(nullptr, COINIT_MULTITHREADED));
  CHECK(MFStartup(MF_VERSION));
  HMODULE dll = LoadLibraryW(argv[1]);
  if (!dll) { printf("LoadLibrary failed %lu\n", GetLastError()); return 1; }
  auto getClass = reinterpret_cast<HRESULT(WINAPI*)(REFCLSID, REFIID, void**)>(GetProcAddress(dll, "DllGetClassObject"));
  ComPtr<IClassFactory> cf;
  CHECK(getClass(CLSID_AscifyVCam, IID_PPV_ARGS(&cf)));
  ComPtr<IMFActivate> act;
  CHECK(cf->CreateInstance(nullptr, IID_PPV_ARGS(&act)));
  ComPtr<IMFMediaSourceEx> src;
  CHECK(act->ActivateObject(IID_PPV_ARGS(&src)));

  ComPtr<IMFPresentationDescriptor> pd;
  CHECK(src->CreatePresentationDescriptor(&pd));
  BOOL sel; ComPtr<IMFStreamDescriptor> sd;
  CHECK(pd->GetStreamDescriptorByIndex(0, &sel, &sd));
  ComPtr<IMFMediaTypeHandler> h;
  CHECK(sd->GetMediaTypeHandler(&h));
  DWORD nTypes; CHECK(h->GetMediaTypeCount(&nTypes));
  ComPtr<IMFMediaType> type;
  CHECK(h->GetMediaTypeByIndex(rgb ? 1 : 0, &type));
  CHECK(h->SetCurrentMediaType(type.Get()));
  UINT32 w, ht; CHECK(MFGetAttributeSize(type.Get(), MF_MT_FRAME_SIZE, &w, &ht));
  printf("types=%lu size=%ux%u format=%s\n", nTypes, w, ht, rgb ? "RGB32" : "NV12");

  PROPVARIANT empty; PropVariantInit(&empty);
  CHECK(src->Start(pd.Get(), nullptr, &empty));

  ComPtr<IMFMediaStream> stream;
  std::vector<BYTE> last;
  int samples = 0;
  LONGLONG firstT = 0, lastT = 0;
  for (int i = 0; i < 200 && samples < 31; ++i) {
    ComPtr<IMFMediaEvent> ev;
    if (!stream) {
      CHECK(src->GetEvent(0, &ev));
    } else {
      CHECK(stream->GetEvent(0, &ev));
    }
    MediaEventType t; ev->GetType(&t);
    PROPVARIANT v; PropVariantInit(&v); ev->GetValue(&v);
    if (t == MENewStream) {
      CHECK(v.punkVal->QueryInterface(IID_PPV_ARGS(&stream)));
      printf("MENewStream\n");
    } else if (t == MESourceStarted) {
      printf("MESourceStarted\n");
    } else if (t == MEStreamStarted) {
      printf("MEStreamStarted\n");
      stream->RequestSample(nullptr);
    } else if (t == MEMediaSample) {
      ComPtr<IMFSample> s; v.punkVal->QueryInterface(IID_PPV_ARGS(&s));
      LONGLONG st; s->GetSampleTime(&st);
      if (!samples) firstT = st;
      lastT = st;
      ComPtr<IMFMediaBuffer> b; s->ConvertToContiguousBuffer(&b);
      BYTE* p; DWORD len; b->Lock(&p, nullptr, &len); last.assign(p, p + len); b->Unlock();
      ++samples;
      stream->RequestSample(nullptr);
    } else {
      printf("event %lu\n", t);
    }
    PropVariantClear(&v);
  }
  printf("samples=%d avg interval=%.1f ms bytes=%zu\n", samples,
         samples > 1 ? (lastT - firstT) / 10000.0 / (samples - 1) : 0.0, last.size());

  // To BGRA for the bitmap.
  std::vector<BYTE> bgra(size_t(w) * ht * 4);
  if (rgb) {
    bgra = last;
  } else {
    const BYTE* Y = last.data(); const BYTE* UV = Y + w * ht;
    for (UINT32 y = 0; y < ht; ++y)
      for (UINT32 x = 0; x < w; ++x) {
        int c = Y[y * w + x] - 16, d = UV[(y / 2) * w + (x & ~1u)] - 128, e = UV[(y / 2) * w + (x & ~1u) + 1] - 128;
        auto clip = [](int q) { return BYTE(q < 0 ? 0 : q > 255 ? 255 : q); };
        BYTE* o = &bgra[(size_t(y) * w + x) * 4];
        o[2] = clip((298 * c + 409 * e + 128) >> 8);
        o[1] = clip((298 * c - 100 * d - 208 * e + 128) >> 8);
        o[0] = clip((298 * c + 516 * d + 128) >> 8);
        o[3] = 255;
      }
  }
  BITMAPFILEHEADER fh{}; BITMAPINFOHEADER ih{};
  ih.biSize = sizeof(ih); ih.biWidth = w; ih.biHeight = -LONG(ht); ih.biPlanes = 1; ih.biBitCount = 32;
  fh.bfType = 0x4D42; fh.bfOffBits = sizeof(fh) + sizeof(ih); fh.bfSize = fh.bfOffBits + DWORD(bgra.size());
  FILE* f = _wfopen(argv[2], L"wb");
  fwrite(&fh, sizeof(fh), 1, f); fwrite(&ih, sizeof(ih), 1, f); fwrite(bgra.data(), 1, bgra.size(), f); fclose(f);

  CHECK(src->Stop());
  CHECK(src->Shutdown());
  src.Reset(); stream.Reset(); act.Reset(); cf.Reset();
  using CanUnload = HRESULT(WINAPI*)();
  printf("DllCanUnloadNow=%s\n", reinterpret_cast<CanUnload>(GetProcAddress(dll, "DllCanUnloadNow"))() == S_OK ? "yes" : "no");
  MFShutdown();
  return 0;
}
