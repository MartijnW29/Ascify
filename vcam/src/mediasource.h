#pragma once
#include "pch.h"
#include "mediastream.h"

class MediaSource final : public IMFMediaSourceEx,
                          public IMFGetService,
                          public IKsControl,
                          public IMFSampleAllocatorControl {
 public:
  static HRESULT Create(REFIID riid, void** ppv);

  // IUnknown
  IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
  ASCIFY_REFCOUNT

  // IMFMediaEventGenerator
  IFACEMETHODIMP BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state) override;
  IFACEMETHODIMP EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev) override;
  IFACEMETHODIMP GetEvent(DWORD flags, IMFMediaEvent** ev) override;
  IFACEMETHODIMP QueueEvent(MediaEventType type, REFGUID ext, HRESULT status, const PROPVARIANT* value) override;

  // IMFMediaSource
  IFACEMETHODIMP CreatePresentationDescriptor(IMFPresentationDescriptor** pd) override;
  IFACEMETHODIMP GetCharacteristics(DWORD* c) override;
  IFACEMETHODIMP Pause() override;
  IFACEMETHODIMP Shutdown() override;
  IFACEMETHODIMP Start(IMFPresentationDescriptor* pd, const GUID* timeFormat, const PROPVARIANT* startPos) override;
  IFACEMETHODIMP Stop() override;

  // IMFMediaSourceEx
  IFACEMETHODIMP GetSourceAttributes(IMFAttributes** attrs) override;
  IFACEMETHODIMP GetStreamAttributes(DWORD id, IMFAttributes** attrs) override;
  IFACEMETHODIMP SetD3DManager(IUnknown* manager) override;

  // IMFGetService
  IFACEMETHODIMP GetService(REFGUID service, REFIID riid, LPVOID* ppv) override;

  // IKsControl
  IFACEMETHODIMP KsProperty(PKSPROPERTY p, ULONG pl, LPVOID d, ULONG dl, ULONG* ret) override;
  IFACEMETHODIMP KsMethod(PKSMETHOD m, ULONG ml, LPVOID d, ULONG dl, ULONG* ret) override;
  IFACEMETHODIMP KsEvent(PKSEVENT e, ULONG el, LPVOID d, ULONG dl, ULONG* ret) override;

  // IMFSampleAllocatorControl
  IFACEMETHODIMP SetDefaultAllocator(DWORD streamId, IUnknown* allocator) override;
  IFACEMETHODIMP GetAllocatorUsage(DWORD streamId, DWORD* inputStreamId, MFSampleAllocatorUsage* usage) override;

 private:
  MediaSource() = default;
  ~MediaSource();
  HRESULT Init();

  std::mutex m_mutex;
  bool m_mfStarted = false;
  bool m_shutdown = false;
  bool m_streamAnnounced = false;  // MENewStream once, then MEUpdatedStream
  ComPtr<IMFMediaEventQueue> m_queue;
  ComPtr<IMFAttributes> m_attrs;
  ComPtr<IMFPresentationDescriptor> m_pd;
  ComPtr<MediaStream> m_stream;
};
