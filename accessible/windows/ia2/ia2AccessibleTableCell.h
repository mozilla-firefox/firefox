/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef ACCESSIBLE_TABLECELL_H
#define ACCESSIBLE_TABLECELL_H

#include "AccessibleTableCell.h"
#include "IUnknownImpl.h"
#include "UiaGridItem.h"
#include "ia2AccessibleHypertext.h"

namespace mozilla {
namespace a11y {
class TableCellAccessible;

class ia2AccessibleTableCell : public IAccessibleTableCell,
                               public UiaGridItem,
                               public ia2AccessibleHypertext {
 public:
  // IUnknown
  DECL_IUNKNOWN_INHERITED
  IMPL_IUNKNOWN_REFCOUNTING_INHERITED(ia2AccessibleHypertext)

  // IAccessibleTableCell

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_table(
      /* [out, retval] */ IUnknown** table) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_columnExtent(
      /* [out, retval] */ long* nColumnsSpanned) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_columnHeaderCells(
      /* [out, size_is(,*nColumnHeaderCells,)] */ IUnknown*** cellAccessibles,
      /* [out, retval] */ long* nColumnHeaderCells) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_columnIndex(
      /* [out, retval] */ long* columnIndex) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowExtent(
      /* [out, retval] */ long* nRowsSpanned) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowHeaderCells(
      /* [out, size_is(,*nRowHeaderCells,)] */ IUnknown*** cellAccessibles,
      /* [out, retval] */ long* nRowHeaderCells) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowIndex(
      /* [out, retval] */ long* rowIndex) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowColumnExtents(
      /* [out] */ long* row,
      /* [out] */ long* column,
      /* [out] */ long* rowExtents,
      /* [out] */ long* columnExtents,
      /* [out, retval] */ boolean* isSelected) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_isSelected(
      /* [out, retval] */ boolean* isSelected) override;

 protected:
  using ia2AccessibleHypertext::ia2AccessibleHypertext;

 private:
  TableCellAccessible* CellAcc();
};

}  // namespace a11y
}  // namespace mozilla

#endif
