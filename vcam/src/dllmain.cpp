#include "pch.h"
#include "activator.h"

std::atomic<long> g_objects{0};
static std::atomic<long> g_locks{0};
static HMODULE g_module = nullptr;

namespace {

class ClassFactory final : public IClassFactory {
 public:
  ClassFactory() = default;
  IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_IClassFactory) {
      *ppv = static_cast<IClassFactory*>(this);
      AddRef();
      return S_OK;
    }
    *ppv = nullptr;
    return E_NOINTERFACE;
  }
  ASCIFY_REFCOUNT

  IFACEMETHODIMP CreateInstance(IUnknown* outer, REFIID riid, void** ppv) override {
    if (outer) return CLASS_E_NOAGGREGATION;
    return Activator::Create(riid, ppv);
  }
  IFACEMETHODIMP LockServer(BOOL lock) override {
    lock ? ++g_locks : --g_locks;
    return S_OK;
  }

 private:
  ~ClassFactory() = default;
};

LSTATUS SetString(HKEY key, const wchar_t* name, const std::wstring& value) {
  return RegSetValueExW(key, name, 0, REG_SZ, reinterpret_cast<const BYTE*>(value.c_str()),
                        DWORD((value.size() + 1) * sizeof(wchar_t)));
}

std::wstring ClsidKey() { return std::wstring(L"Software\\Classes\\CLSID\\") + CLSID_AscifyVCam_String; }

}  // namespace

BOOL APIENTRY DllMain(HMODULE module, DWORD reason, LPVOID) {
  if (reason == DLL_PROCESS_ATTACH) {
    g_module = module;
    DisableThreadLibraryCalls(module);
  }
  return TRUE;
}

STDAPI DllGetClassObject(REFCLSID clsid, REFIID riid, void** ppv) {
  if (!ppv) return E_POINTER;
  *ppv = nullptr;
  if (clsid != CLSID_AscifyVCam) return CLASS_E_CLASSNOTAVAILABLE;
  auto* f = new (std::nothrow) ClassFactory();
  if (!f) return E_OUTOFMEMORY;
  const HRESULT hr = f->QueryInterface(riid, ppv);
  f->Release();
  return hr;
}

STDAPI DllCanUnloadNow() { return (g_objects == 0 && g_locks == 0) ? S_OK : S_FALSE; }

STDAPI DllRegisterServer() {
  wchar_t path[MAX_PATH];
  const DWORD n = GetModuleFileNameW(g_module, path, MAX_PATH);
  if (!n || n >= MAX_PATH) return HRESULT_FROM_WIN32(GetLastError());

  HKEY clsid = nullptr, inproc = nullptr;
  LSTATUS s = RegCreateKeyExW(HKEY_LOCAL_MACHINE, ClsidKey().c_str(), 0, nullptr, 0, KEY_WRITE, nullptr, &clsid, nullptr);
  if (s == ERROR_SUCCESS) s = SetString(clsid, nullptr, L"Ascify Camera");
  if (s == ERROR_SUCCESS) s = RegCreateKeyExW(clsid, L"InprocServer32", 0, nullptr, 0, KEY_WRITE, nullptr, &inproc, nullptr);
  if (s == ERROR_SUCCESS) s = SetString(inproc, nullptr, path);
  if (s == ERROR_SUCCESS) s = SetString(inproc, L"ThreadingModel", L"Both");
  if (inproc) RegCloseKey(inproc);
  if (clsid) RegCloseKey(clsid);
  return HRESULT_FROM_WIN32(s);
}

STDAPI DllUnregisterServer() {
  const LSTATUS s = RegDeleteTreeW(HKEY_LOCAL_MACHINE, ClsidKey().c_str());
  return (s == ERROR_SUCCESS || s == ERROR_FILE_NOT_FOUND) ? S_OK : HRESULT_FROM_WIN32(s);
}
