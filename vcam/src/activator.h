#pragma once
#include "pch.h"

// The object Windows creates from our CLSID. Frame Server asks it for the media source.
class Activator final : public IMFActivate {
 public:
  static HRESULT Create(REFIID riid, void** ppv);

  IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
  ASCIFY_REFCOUNT

  // IMFActivate
  IFACEMETHODIMP ActivateObject(REFIID riid, void** ppv) override;
  IFACEMETHODIMP ShutdownObject() override;
  IFACEMETHODIMP DetachObject() override;

  // IMFAttributes
  IFACEMETHODIMP GetItem(REFGUID k, PROPVARIANT* v) override;
  IFACEMETHODIMP GetItemType(REFGUID k, MF_ATTRIBUTE_TYPE* t) override;
  IFACEMETHODIMP CompareItem(REFGUID k, REFPROPVARIANT v, BOOL* r) override;
  IFACEMETHODIMP Compare(IMFAttributes* o, MF_ATTRIBUTES_MATCH_TYPE t, BOOL* r) override;
  IFACEMETHODIMP GetUINT32(REFGUID k, UINT32* v) override;
  IFACEMETHODIMP GetUINT64(REFGUID k, UINT64* v) override;
  IFACEMETHODIMP GetDouble(REFGUID k, double* v) override;
  IFACEMETHODIMP GetGUID(REFGUID k, GUID* v) override;
  IFACEMETHODIMP GetStringLength(REFGUID k, UINT32* n) override;
  IFACEMETHODIMP GetString(REFGUID k, LPWSTR v, UINT32 n, UINT32* len) override;
  IFACEMETHODIMP GetAllocatedString(REFGUID k, LPWSTR* v, UINT32* n) override;
  IFACEMETHODIMP GetBlobSize(REFGUID k, UINT32* n) override;
  IFACEMETHODIMP GetBlob(REFGUID k, UINT8* b, UINT32 n, UINT32* s) override;
  IFACEMETHODIMP GetAllocatedBlob(REFGUID k, UINT8** b, UINT32* n) override;
  IFACEMETHODIMP GetUnknown(REFGUID k, REFIID riid, LPVOID* p) override;
  IFACEMETHODIMP SetItem(REFGUID k, REFPROPVARIANT v) override;
  IFACEMETHODIMP DeleteItem(REFGUID k) override;
  IFACEMETHODIMP DeleteAllItems() override;
  IFACEMETHODIMP SetUINT32(REFGUID k, UINT32 v) override;
  IFACEMETHODIMP SetUINT64(REFGUID k, UINT64 v) override;
  IFACEMETHODIMP SetDouble(REFGUID k, double v) override;
  IFACEMETHODIMP SetGUID(REFGUID k, REFGUID v) override;
  IFACEMETHODIMP SetString(REFGUID k, LPCWSTR v) override;
  IFACEMETHODIMP SetBlob(REFGUID k, const UINT8* b, UINT32 n) override;
  IFACEMETHODIMP SetUnknown(REFGUID k, IUnknown* u) override;
  IFACEMETHODIMP LockStore() override;
  IFACEMETHODIMP UnlockStore() override;
  IFACEMETHODIMP GetCount(UINT32* n) override;
  IFACEMETHODIMP GetItemByIndex(UINT32 i, GUID* k, PROPVARIANT* v) override;
  IFACEMETHODIMP CopyAllItems(IMFAttributes* d) override;

 private:
  Activator() = default;
  ~Activator() = default;
  ComPtr<IMFAttributes> m_attrs;
};
