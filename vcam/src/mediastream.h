#pragma once
#include "pch.h"
#include "frames.h"

// The one video stream of "Ascify Camera". A worker thread answers sample requests
// at 30 fps with the latest Ascify frame (or the pause frame).
class MediaStream final : public IMFMediaStream2, public IKsControl {
 public:
  static HRESULT Create(IMFMediaSource* parent, uint32_t width, uint32_t height, MediaStream** out);

  // IUnknown
  IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
  ASCIFY_REFCOUNT

  // IMFMediaEventGenerator
  IFACEMETHODIMP BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state) override;
  IFACEMETHODIMP EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev) override;
  IFACEMETHODIMP GetEvent(DWORD flags, IMFMediaEvent** ev) override;
  IFACEMETHODIMP QueueEvent(MediaEventType type, REFGUID ext, HRESULT status, const PROPVARIANT* value) override;

  // IMFMediaStream
  IFACEMETHODIMP GetMediaSource(IMFMediaSource** source) override;
  IFACEMETHODIMP GetStreamDescriptor(IMFStreamDescriptor** sd) override;
  IFACEMETHODIMP RequestSample(IUnknown* token) override;

  // IMFMediaStream2
  IFACEMETHODIMP SetStreamState(MF_STREAM_STATE state) override;
  IFACEMETHODIMP GetStreamState(MF_STREAM_STATE* state) override;

  // IKsControl
  IFACEMETHODIMP KsProperty(PKSPROPERTY p, ULONG pl, LPVOID d, ULONG dl, ULONG* ret) override;
  IFACEMETHODIMP KsMethod(PKSMETHOD m, ULONG ml, LPVOID d, ULONG dl, ULONG* ret) override;
  IFACEMETHODIMP KsEvent(PKSEVENT e, ULONG el, LPVOID d, ULONG dl, ULONG* ret) override;

  // Called by MediaSource.
  HRESULT Start(const GUID& subtype);
  HRESULT Stop();
  void Shutdown();
  IMFStreamDescriptor* Descriptor() const { return m_sd.Get(); }
  IMFAttributes* Attributes() const { return m_attrs.Get(); }

 private:
  MediaStream() = default;
  ~MediaStream();
  HRESULT Init(IMFMediaSource* parent, uint32_t width, uint32_t height);
  void Worker();
  void Deliver(IUnknown* token, const GUID& subtype, IMFMediaEventQueue* queue);

  std::mutex m_mutex;
  std::condition_variable m_cv;
  std::thread m_thread;
  bool m_quit = false;
  bool m_running = false;  // between Start and Stop: counted as a consumer
  MF_STREAM_STATE m_state = MF_STREAM_STATE_STOPPED;
  GUID m_subtype = MFVideoFormat_NV12;
  std::deque<ComPtr<IUnknown>> m_tokens;

  ComPtr<IMFMediaSource> m_parent;  // cycle broken in Shutdown
  ComPtr<IMFMediaEventQueue> m_queue;
  ComPtr<IMFStreamDescriptor> m_sd;
  ComPtr<IMFAttributes> m_attrs;
  uint32_t m_width = 1280, m_height = 720;

  // Only touched on the worker thread.
  std::unique_ptr<FrameSource> m_frames;
  std::vector<uint8_t> m_bgra;
};
