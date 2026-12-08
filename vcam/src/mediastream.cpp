#include "mediastream.h"

namespace {

constexpr UINT64 kFrameDuration = 333333;  // 100 ns units, 30 fps

HRESULT MakeType(const GUID& subtype, uint32_t w, uint32_t h, IMFMediaType** out) {
  ComPtr<IMFMediaType> t;
  RETURN_IF_FAILED(MFCreateMediaType(&t));
  const bool nv12 = subtype == MFVideoFormat_NV12;
  RETURN_IF_FAILED(t->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video));
  RETURN_IF_FAILED(t->SetGUID(MF_MT_SUBTYPE, subtype));
  RETURN_IF_FAILED(MFSetAttributeSize(t.Get(), MF_MT_FRAME_SIZE, w, h));
  RETURN_IF_FAILED(MFSetAttributeRatio(t.Get(), MF_MT_FRAME_RATE, 30, 1));
  RETURN_IF_FAILED(MFSetAttributeRatio(t.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1));
  RETURN_IF_FAILED(t->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive));
  RETURN_IF_FAILED(t->SetUINT32(MF_MT_ALL_SAMPLES_INDEPENDENT, TRUE));
  RETURN_IF_FAILED(t->SetUINT32(MF_MT_FIXED_SIZE_SAMPLES, TRUE));
  RETURN_IF_FAILED(t->SetUINT32(MF_MT_DEFAULT_STRIDE, nv12 ? w : w * 4));  // positive: top-down
  RETURN_IF_FAILED(t->SetUINT32(MF_MT_SAMPLE_SIZE, nv12 ? w * h * 3 / 2 : w * h * 4));
  *out = t.Detach();
  return S_OK;
}

HRESULT SetStreamAttributes(IMFAttributes* a) {
  RETURN_IF_FAILED(a->SetGUID(MF_DEVICESTREAM_STREAM_CATEGORY, ASCIFY_PINNAME_VIDEO_CAPTURE));
  RETURN_IF_FAILED(a->SetUINT32(MF_DEVICESTREAM_STREAM_ID, 0));
  RETURN_IF_FAILED(a->SetUINT32(MF_DEVICESTREAM_FRAMESERVER_SHARED, 1));
  RETURN_IF_FAILED(a->SetUINT32(MF_DEVICESTREAM_ATTRIBUTE_FRAMESOURCE_TYPES, MFFrameSourceTypes_Color));
  return S_OK;
}

}  // namespace

HRESULT MediaStream::Create(IMFMediaSource* parent, uint32_t width, uint32_t height, MediaStream** out) {
  auto* s = new (std::nothrow) MediaStream();
  if (!s) return E_OUTOFMEMORY;
  const HRESULT hr = s->Init(parent, width, height);
  if (FAILED(hr)) {
    s->Shutdown();
    s->Release();
    return hr;
  }
  *out = s;
  return S_OK;
}

HRESULT MediaStream::Init(IMFMediaSource* parent, uint32_t width, uint32_t height) {
  m_parent = parent;
  m_width = width;
  m_height = height;
  RETURN_IF_FAILED(MFCreateEventQueue(&m_queue));

  ComPtr<IMFMediaType> types[2];
  RETURN_IF_FAILED(MakeType(MFVideoFormat_NV12, width, height, &types[0]));
  RETURN_IF_FAILED(MakeType(MFVideoFormat_RGB32, width, height, &types[1]));
  IMFMediaType* raw[2] = {types[0].Get(), types[1].Get()};
  RETURN_IF_FAILED(MFCreateStreamDescriptor(0, 2, raw, &m_sd));
  ComPtr<IMFMediaTypeHandler> handler;
  RETURN_IF_FAILED(m_sd->GetMediaTypeHandler(&handler));
  RETURN_IF_FAILED(handler->SetCurrentMediaType(types[0].Get()));
  RETURN_IF_FAILED(SetStreamAttributes(m_sd.Get()));

  RETURN_IF_FAILED(MFCreateAttributes(&m_attrs, 4));
  RETURN_IF_FAILED(SetStreamAttributes(m_attrs.Get()));

  try {
    m_frames = std::make_unique<FrameSource>();
    m_thread = std::thread([this] { Worker(); });
  } catch (...) {
    return E_OUTOFMEMORY;
  }
  return S_OK;
}

MediaStream::~MediaStream() { Shutdown(); }

IFACEMETHODIMP MediaStream::QueryInterface(REFIID riid, void** ppv) {
  if (!ppv) return E_POINTER;
  if (riid == IID_IUnknown || riid == __uuidof(IMFMediaEventGenerator) || riid == __uuidof(IMFMediaStream) ||
      riid == __uuidof(IMFMediaStream2)) {
    *ppv = static_cast<IMFMediaStream2*>(this);
  } else if (riid == ASCIFY_IID_IKsControl) {
    *ppv = static_cast<IKsControl*>(this);
  } else {
    *ppv = nullptr;
    return E_NOINTERFACE;
  }
  AddRef();
  return S_OK;
}

// --- events ---

IFACEMETHODIMP MediaStream::BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state) {
  std::lock_guard lk(m_mutex);
  if (!m_queue) return MF_E_SHUTDOWN;
  return m_queue->BeginGetEvent(cb, state);
}

IFACEMETHODIMP MediaStream::EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev) {
  std::lock_guard lk(m_mutex);
  if (!m_queue) return MF_E_SHUTDOWN;
  return m_queue->EndGetEvent(result, ev);
}

IFACEMETHODIMP MediaStream::GetEvent(DWORD flags, IMFMediaEvent** ev) {
  ComPtr<IMFMediaEventQueue> q;
  {
    std::lock_guard lk(m_mutex);
    if (!m_queue) return MF_E_SHUTDOWN;
    q = m_queue;
  }
  return q->GetEvent(flags, ev);  // may block, so outside the lock
}

IFACEMETHODIMP MediaStream::QueueEvent(MediaEventType type, REFGUID ext, HRESULT status, const PROPVARIANT* value) {
  std::lock_guard lk(m_mutex);
  if (!m_queue) return MF_E_SHUTDOWN;
  return m_queue->QueueEventParamVar(type, ext, status, value);
}

// --- stream ---

IFACEMETHODIMP MediaStream::GetMediaSource(IMFMediaSource** source) {
  if (!source) return E_POINTER;
  std::lock_guard lk(m_mutex);
  if (!m_parent) return MF_E_SHUTDOWN;
  *source = m_parent.Get();
  (*source)->AddRef();
  return S_OK;
}

IFACEMETHODIMP MediaStream::GetStreamDescriptor(IMFStreamDescriptor** sd) {
  if (!sd) return E_POINTER;
  std::lock_guard lk(m_mutex);
  if (!m_queue) return MF_E_SHUTDOWN;
  *sd = m_sd.Get();
  (*sd)->AddRef();
  return S_OK;
}

IFACEMETHODIMP MediaStream::RequestSample(IUnknown* token) {
  std::lock_guard lk(m_mutex);
  if (!m_queue) return MF_E_SHUTDOWN;
  if (m_state != MF_STREAM_STATE_RUNNING) return MF_E_MEDIA_SOURCE_WRONGSTATE;
  m_tokens.emplace_back(token);
  m_cv.notify_all();
  return S_OK;
}

IFACEMETHODIMP MediaStream::SetStreamState(MF_STREAM_STATE state) {
  std::lock_guard lk(m_mutex);
  if (!m_queue) return MF_E_SHUTDOWN;
  if (state != MF_STREAM_STATE_STOPPED && state != MF_STREAM_STATE_PAUSED && state != MF_STREAM_STATE_RUNNING)
    return MF_E_INVALID_STATE_TRANSITION;
  m_state = state;
  if (state != MF_STREAM_STATE_RUNNING) m_tokens.clear();
  m_cv.notify_all();
  return S_OK;
}

IFACEMETHODIMP MediaStream::GetStreamState(MF_STREAM_STATE* state) {
  if (!state) return E_POINTER;
  std::lock_guard lk(m_mutex);
  if (!m_queue) return MF_E_SHUTDOWN;
  *state = m_state;
  return S_OK;
}

// --- IKsControl: no camera controls ---

IFACEMETHODIMP MediaStream::KsProperty(PKSPROPERTY, ULONG, LPVOID, ULONG, ULONG*) {
  return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
IFACEMETHODIMP MediaStream::KsMethod(PKSMETHOD, ULONG, LPVOID, ULONG, ULONG*) {
  return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
IFACEMETHODIMP MediaStream::KsEvent(PKSEVENT, ULONG, LPVOID, ULONG, ULONG*) {
  return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}

// --- called by the source ---

HRESULT MediaStream::Start(const GUID& subtype) {
  bool first = false;
  {
    std::lock_guard lk(m_mutex);
    if (!m_queue) return MF_E_SHUTDOWN;
    m_subtype = subtype == MFVideoFormat_RGB32 ? MFVideoFormat_RGB32 : MFVideoFormat_NV12;
    m_state = MF_STREAM_STATE_RUNNING;
    first = !m_running;
    m_running = true;
    m_cv.notify_all();
  }
  if (first && m_frames) m_frames->StreamStarted();
  PROPVARIANT t;
  PropVariantInit(&t);
  t.vt = VT_I8;
  t.hVal.QuadPart = MFGetSystemTime();
  return QueueEvent(MEStreamStarted, GUID_NULL, S_OK, &t);
}

HRESULT MediaStream::Stop() {
  bool was = false;
  {
    std::lock_guard lk(m_mutex);
    if (!m_queue) return MF_E_SHUTDOWN;
    m_state = MF_STREAM_STATE_STOPPED;
    m_tokens.clear();
    was = m_running;
    m_running = false;
  }
  if (was && m_frames) m_frames->StreamStopped();
  return QueueEvent(MEStreamStopped, GUID_NULL, S_OK, nullptr);
}

void MediaStream::Shutdown() {
  bool was = false;
  ComPtr<IMFMediaEventQueue> q;
  ComPtr<IMFMediaSource> parent;
  {
    std::lock_guard lk(m_mutex);
    m_quit = true;
    m_tokens.clear();
    was = m_running;
    m_running = false;
    q.Swap(m_queue);
    parent.Swap(m_parent);
    m_cv.notify_all();
  }
  if (m_thread.joinable() && m_thread.get_id() != std::this_thread::get_id()) m_thread.join();
  if (was && m_frames) m_frames->StreamStopped();
  if (q) q->Shutdown();
}

// --- worker ---

void MediaStream::Worker() {
  using clock = std::chrono::steady_clock;
  const auto period = std::chrono::microseconds(33333);
  auto next = clock::now();
  std::unique_lock lk(m_mutex);
  for (;;) {
    m_cv.wait(lk, [&] { return m_quit || (m_state == MF_STREAM_STATE_RUNNING && !m_tokens.empty()); });
    if (m_quit) break;
    const auto now = clock::now();
    if (next < now - period) next = now;  // idle for a while: no burst of catch-up frames
    if (now < next && m_cv.wait_until(lk, next, [&] { return m_quit; })) break;
    if (m_state != MF_STREAM_STATE_RUNNING || m_tokens.empty()) continue;

    ComPtr<IUnknown> token = std::move(m_tokens.front());
    m_tokens.pop_front();
    ComPtr<IMFMediaEventQueue> q = m_queue;
    const GUID subtype = m_subtype;
    lk.unlock();
    if (q) Deliver(token.Get(), subtype, q.Get());
    lk.lock();
    next += period;
  }
}

void MediaStream::Deliver(IUnknown* token, const GUID& subtype, IMFMediaEventQueue* queue) {
  const uint32_t w = m_width, h = m_height;
  const bool nv12 = subtype == MFVideoFormat_NV12;
  const DWORD size = nv12 ? w * h * 3 / 2 : w * h * 4;
  m_frames->GetFrameBGRA(w, h, m_bgra);

  ComPtr<IMFMediaBuffer> buf;
  if (FAILED(MFCreateMemoryBuffer(size, &buf))) return;
  BYTE* p = nullptr;
  if (FAILED(buf->Lock(&p, nullptr, nullptr))) return;
  if (nv12)
    BgraToNv12(m_bgra.data(), w, h, p);
  else
    memcpy(p, m_bgra.data(), size);
  buf->Unlock();
  buf->SetCurrentLength(size);

  ComPtr<IMFSample> sample;
  if (FAILED(MFCreateSample(&sample))) return;
  sample->AddBuffer(buf.Get());
  sample->SetSampleTime(MFGetSystemTime());
  sample->SetSampleDuration(kFrameDuration);
  if (token) sample->SetUnknown(MFSampleExtension_Token, token);
  queue->QueueEventParamUnk(MEMediaSample, GUID_NULL, S_OK, sample.Get());
}
