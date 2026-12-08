#include "mediasource.h"

namespace {

// Output height chosen in Ascify's Output panel (720 or 1080), written by the app.
uint32_t ConfiguredHeight() {
  wchar_t dir[MAX_PATH];
  const DWORD n = GetEnvironmentVariableW(L"ProgramData", dir, MAX_PATH);
  if (!n || n >= MAX_PATH - 32) return 720;
  std::wstring path = std::wstring(dir) + L"\\Ascify\\vcam.ini";
  const UINT h = GetPrivateProfileIntW(L"camera", L"height", 720, path.c_str());
  return h == 1080 ? 1080 : 720;
}

}  // namespace

HRESULT MediaSource::Create(REFIID riid, void** ppv) {
  if (!ppv) return E_POINTER;
  *ppv = nullptr;
  auto* s = new (std::nothrow) MediaSource();
  if (!s) return E_OUTOFMEMORY;
  HRESULT hr = s->Init();
  if (SUCCEEDED(hr)) hr = s->QueryInterface(riid, ppv);
  if (FAILED(hr)) s->Shutdown();
  s->Release();
  return hr;
}

HRESULT MediaSource::Init() {
  RETURN_IF_FAILED(MFStartup(MF_VERSION, MFSTARTUP_LITE));
  m_mfStarted = true;
  RETURN_IF_FAILED(MFCreateEventQueue(&m_queue));
  RETURN_IF_FAILED(MFCreateAttributes(&m_attrs, 1));

  const uint32_t h = ConfiguredHeight();
  const uint32_t w = h * 16 / 9;
  RETURN_IF_FAILED(MediaStream::Create(this, w, h, &m_stream));

  IMFStreamDescriptor* sd = m_stream->Descriptor();
  RETURN_IF_FAILED(MFCreatePresentationDescriptor(1, &sd, &m_pd));
  RETURN_IF_FAILED(m_pd->SelectStream(0));
  return S_OK;
}

MediaSource::~MediaSource() {
  Shutdown();
  if (m_mfStarted) MFShutdown();
}

IFACEMETHODIMP MediaSource::QueryInterface(REFIID riid, void** ppv) {
  if (!ppv) return E_POINTER;
  if (riid == IID_IUnknown || riid == __uuidof(IMFMediaEventGenerator) || riid == __uuidof(IMFMediaSource) ||
      riid == __uuidof(IMFMediaSourceEx)) {
    *ppv = static_cast<IMFMediaSourceEx*>(this);
  } else if (riid == __uuidof(IMFGetService)) {
    *ppv = static_cast<IMFGetService*>(this);
  } else if (riid == ASCIFY_IID_IKsControl) {
    *ppv = static_cast<IKsControl*>(this);
  } else if (riid == __uuidof(IMFSampleAllocatorControl)) {
    *ppv = static_cast<IMFSampleAllocatorControl*>(this);
  } else {
    *ppv = nullptr;
    return E_NOINTERFACE;
  }
  AddRef();
  return S_OK;
}

// --- events ---

IFACEMETHODIMP MediaSource::BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state) {
  std::lock_guard lk(m_mutex);
  if (m_shutdown) return MF_E_SHUTDOWN;
  return m_queue->BeginGetEvent(cb, state);
}

IFACEMETHODIMP MediaSource::EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev) {
  std::lock_guard lk(m_mutex);
  if (m_shutdown) return MF_E_SHUTDOWN;
  return m_queue->EndGetEvent(result, ev);
}

IFACEMETHODIMP MediaSource::GetEvent(DWORD flags, IMFMediaEvent** ev) {
  ComPtr<IMFMediaEventQueue> q;
  {
    std::lock_guard lk(m_mutex);
    if (m_shutdown) return MF_E_SHUTDOWN;
    q = m_queue;
  }
  return q->GetEvent(flags, ev);
}

IFACEMETHODIMP MediaSource::QueueEvent(MediaEventType type, REFGUID ext, HRESULT status, const PROPVARIANT* value) {
  std::lock_guard lk(m_mutex);
  if (m_shutdown) return MF_E_SHUTDOWN;
  return m_queue->QueueEventParamVar(type, ext, status, value);
}

// --- source ---

IFACEMETHODIMP MediaSource::CreatePresentationDescriptor(IMFPresentationDescriptor** pd) {
  if (!pd) return E_POINTER;
  std::lock_guard lk(m_mutex);
  if (m_shutdown) return MF_E_SHUTDOWN;
  return m_pd->Clone(pd);
}

IFACEMETHODIMP MediaSource::GetCharacteristics(DWORD* c) {
  if (!c) return E_POINTER;
  std::lock_guard lk(m_mutex);
  if (m_shutdown) return MF_E_SHUTDOWN;
  *c = MFMEDIASOURCE_IS_LIVE;
  return S_OK;
}

IFACEMETHODIMP MediaSource::Pause() {
  std::lock_guard lk(m_mutex);
  return m_shutdown ? MF_E_SHUTDOWN : MF_E_INVALID_STATE_TRANSITION;
}

IFACEMETHODIMP MediaSource::Start(IMFPresentationDescriptor* pd, const GUID* timeFormat, const PROPVARIANT*) {
  if (!pd) return E_INVALIDARG;
  if (timeFormat && *timeFormat != GUID_NULL) return MF_E_UNSUPPORTED_TIME_FORMAT;

  ComPtr<MediaStream> stream;
  bool announced = false;
  {
    std::lock_guard lk(m_mutex);
    if (m_shutdown) return MF_E_SHUTDOWN;
    stream = m_stream;
    announced = m_streamAnnounced;
    m_streamAnnounced = true;
  }

  DWORD count = 0;
  RETURN_IF_FAILED(pd->GetStreamDescriptorCount(&count));
  if (count != 1) return E_INVALIDARG;
  BOOL selected = FALSE;
  ComPtr<IMFStreamDescriptor> sd;
  RETURN_IF_FAILED(pd->GetStreamDescriptorByIndex(0, &selected, &sd));

  if (selected) {
    // The pipeline picks NV12 or RGB32 on the descriptor it was given.
    GUID subtype = MFVideoFormat_NV12;
    ComPtr<IMFMediaTypeHandler> handler;
    ComPtr<IMFMediaType> type;
    if (SUCCEEDED(sd->GetMediaTypeHandler(&handler)) && SUCCEEDED(handler->GetCurrentMediaType(&type)))
      type->GetGUID(MF_MT_SUBTYPE, &subtype);

    ComPtr<IUnknown> unk;
    RETURN_IF_FAILED(stream.As(&unk));
    RETURN_IF_FAILED(m_queue->QueueEventParamUnk(announced ? MEUpdatedStream : MENewStream, GUID_NULL, S_OK, unk.Get()));
    RETURN_IF_FAILED(stream->Start(subtype));
  } else {
    stream->Stop();
  }

  PROPVARIANT t;
  PropVariantInit(&t);
  t.vt = VT_I8;
  t.hVal.QuadPart = MFGetSystemTime();
  return QueueEvent(MESourceStarted, GUID_NULL, S_OK, &t);
}

IFACEMETHODIMP MediaSource::Stop() {
  ComPtr<MediaStream> stream;
  {
    std::lock_guard lk(m_mutex);
    if (m_shutdown) return MF_E_SHUTDOWN;
    stream = m_stream;
  }
  RETURN_IF_FAILED(stream->Stop());
  return QueueEvent(MESourceStopped, GUID_NULL, S_OK, nullptr);
}

IFACEMETHODIMP MediaSource::Shutdown() {
  ComPtr<MediaStream> stream;
  ComPtr<IMFMediaEventQueue> q;
  {
    std::lock_guard lk(m_mutex);
    if (m_shutdown) return MF_E_SHUTDOWN;
    m_shutdown = true;
    stream.Swap(m_stream);
    q = m_queue;
    m_pd.Reset();
  }
  if (stream) stream->Shutdown();
  if (q) q->Shutdown();
  return S_OK;
}

// --- IMFMediaSourceEx ---

IFACEMETHODIMP MediaSource::GetSourceAttributes(IMFAttributes** attrs) {
  if (!attrs) return E_POINTER;
  std::lock_guard lk(m_mutex);
  if (m_shutdown) return MF_E_SHUTDOWN;
  *attrs = m_attrs.Get();
  (*attrs)->AddRef();
  return S_OK;
}

IFACEMETHODIMP MediaSource::GetStreamAttributes(DWORD id, IMFAttributes** attrs) {
  if (!attrs) return E_POINTER;
  std::lock_guard lk(m_mutex);
  if (m_shutdown) return MF_E_SHUTDOWN;
  if (id != 0 || !m_stream) return MF_E_INVALIDSTREAMNUMBER;
  *attrs = m_stream->Attributes();
  (*attrs)->AddRef();
  return S_OK;
}

IFACEMETHODIMP MediaSource::SetD3DManager(IUnknown*) {
  std::lock_guard lk(m_mutex);
  return m_shutdown ? MF_E_SHUTDOWN : S_OK;  // CPU frames only
}

IFACEMETHODIMP MediaSource::GetService(REFGUID, REFIID, LPVOID* ppv) {
  if (ppv) *ppv = nullptr;
  return MF_E_UNSUPPORTED_SERVICE;
}

// --- IKsControl: no camera controls ---

IFACEMETHODIMP MediaSource::KsProperty(PKSPROPERTY, ULONG, LPVOID, ULONG, ULONG*) {
  return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
IFACEMETHODIMP MediaSource::KsMethod(PKSMETHOD, ULONG, LPVOID, ULONG, ULONG*) {
  return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
IFACEMETHODIMP MediaSource::KsEvent(PKSEVENT, ULONG, LPVOID, ULONG, ULONG*) {
  return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}

// --- IMFSampleAllocatorControl: we make our own memory samples ---

IFACEMETHODIMP MediaSource::SetDefaultAllocator(DWORD, IUnknown*) { return S_OK; }

IFACEMETHODIMP MediaSource::GetAllocatorUsage(DWORD streamId, DWORD* inputStreamId, MFSampleAllocatorUsage* usage) {
  if (!inputStreamId || !usage) return E_POINTER;
  if (streamId != 0) return MF_E_INVALIDSTREAMNUMBER;
  *inputStreamId = streamId;
  *usage = MFSampleAllocatorUsage_UsesCustomAllocator;
  return S_OK;
}
