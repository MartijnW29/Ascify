#include "activator.h"
#include "mediasource.h"

HRESULT Activator::Create(REFIID riid, void** ppv) {
  if (!ppv) return E_POINTER;
  *ppv = nullptr;
  auto* a = new (std::nothrow) Activator();
  if (!a) return E_OUTOFMEMORY;
  HRESULT hr = MFCreateAttributes(&a->m_attrs, 1);
  if (SUCCEEDED(hr)) hr = a->QueryInterface(riid, ppv);
  a->Release();
  return hr;
}

IFACEMETHODIMP Activator::QueryInterface(REFIID riid, void** ppv) {
  if (!ppv) return E_POINTER;
  if (riid == IID_IUnknown || riid == __uuidof(IMFAttributes) || riid == __uuidof(IMFActivate)) {
    *ppv = static_cast<IMFActivate*>(this);
    AddRef();
    return S_OK;
  }
  *ppv = nullptr;
  return E_NOINTERFACE;
}

IFACEMETHODIMP Activator::ActivateObject(REFIID riid, void** ppv) { return MediaSource::Create(riid, ppv); }
IFACEMETHODIMP Activator::ShutdownObject() { return S_OK; }
IFACEMETHODIMP Activator::DetachObject() { return S_OK; }

// IMFAttributes, forwarded to the inner store.
IFACEMETHODIMP Activator::GetItem(REFGUID k, PROPVARIANT* v) { return m_attrs->GetItem(k, v); }
IFACEMETHODIMP Activator::GetItemType(REFGUID k, MF_ATTRIBUTE_TYPE* t) { return m_attrs->GetItemType(k, t); }
IFACEMETHODIMP Activator::CompareItem(REFGUID k, REFPROPVARIANT v, BOOL* r) { return m_attrs->CompareItem(k, v, r); }
IFACEMETHODIMP Activator::Compare(IMFAttributes* o, MF_ATTRIBUTES_MATCH_TYPE t, BOOL* r) { return m_attrs->Compare(o, t, r); }
IFACEMETHODIMP Activator::GetUINT32(REFGUID k, UINT32* v) { return m_attrs->GetUINT32(k, v); }
IFACEMETHODIMP Activator::GetUINT64(REFGUID k, UINT64* v) { return m_attrs->GetUINT64(k, v); }
IFACEMETHODIMP Activator::GetDouble(REFGUID k, double* v) { return m_attrs->GetDouble(k, v); }
IFACEMETHODIMP Activator::GetGUID(REFGUID k, GUID* v) { return m_attrs->GetGUID(k, v); }
IFACEMETHODIMP Activator::GetStringLength(REFGUID k, UINT32* n) { return m_attrs->GetStringLength(k, n); }
IFACEMETHODIMP Activator::GetString(REFGUID k, LPWSTR v, UINT32 n, UINT32* len) { return m_attrs->GetString(k, v, n, len); }
IFACEMETHODIMP Activator::GetAllocatedString(REFGUID k, LPWSTR* v, UINT32* n) { return m_attrs->GetAllocatedString(k, v, n); }
IFACEMETHODIMP Activator::GetBlobSize(REFGUID k, UINT32* n) { return m_attrs->GetBlobSize(k, n); }
IFACEMETHODIMP Activator::GetBlob(REFGUID k, UINT8* b, UINT32 n, UINT32* s) { return m_attrs->GetBlob(k, b, n, s); }
IFACEMETHODIMP Activator::GetAllocatedBlob(REFGUID k, UINT8** b, UINT32* n) { return m_attrs->GetAllocatedBlob(k, b, n); }
IFACEMETHODIMP Activator::GetUnknown(REFGUID k, REFIID riid, LPVOID* p) { return m_attrs->GetUnknown(k, riid, p); }
IFACEMETHODIMP Activator::SetItem(REFGUID k, REFPROPVARIANT v) { return m_attrs->SetItem(k, v); }
IFACEMETHODIMP Activator::DeleteItem(REFGUID k) { return m_attrs->DeleteItem(k); }
IFACEMETHODIMP Activator::DeleteAllItems() { return m_attrs->DeleteAllItems(); }
IFACEMETHODIMP Activator::SetUINT32(REFGUID k, UINT32 v) { return m_attrs->SetUINT32(k, v); }
IFACEMETHODIMP Activator::SetUINT64(REFGUID k, UINT64 v) { return m_attrs->SetUINT64(k, v); }
IFACEMETHODIMP Activator::SetDouble(REFGUID k, double v) { return m_attrs->SetDouble(k, v); }
IFACEMETHODIMP Activator::SetGUID(REFGUID k, REFGUID v) { return m_attrs->SetGUID(k, v); }
IFACEMETHODIMP Activator::SetString(REFGUID k, LPCWSTR v) { return m_attrs->SetString(k, v); }
IFACEMETHODIMP Activator::SetBlob(REFGUID k, const UINT8* b, UINT32 n) { return m_attrs->SetBlob(k, b, n); }
IFACEMETHODIMP Activator::SetUnknown(REFGUID k, IUnknown* u) { return m_attrs->SetUnknown(k, u); }
IFACEMETHODIMP Activator::LockStore() { return m_attrs->LockStore(); }
IFACEMETHODIMP Activator::UnlockStore() { return m_attrs->UnlockStore(); }
IFACEMETHODIMP Activator::GetCount(UINT32* n) { return m_attrs->GetCount(n); }
IFACEMETHODIMP Activator::GetItemByIndex(UINT32 i, GUID* k, PROPVARIANT* v) { return m_attrs->GetItemByIndex(i, k, v); }
IFACEMETHODIMP Activator::CopyAllItems(IMFAttributes* d) { return m_attrs->CopyAllItems(d); }
