/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef ACCESSIBLE_TABLE_H
#define ACCESSIBLE_TABLE_H

#include "AccessibleTable.h"
#include "AccessibleTable2.h"
#include "IUnknownImpl.h"
#include "UiaGrid.h"
#include "ia2AccessibleHypertext.h"

namespace mozilla {
namespace a11y {

class TableAccessible;

class ia2AccessibleTable : public IAccessibleTable,
                           public IAccessibleTable2,
                           public UiaGrid,
                           public ia2AccessibleHypertext {
 public:
  // IUnknown
  DECL_IUNKNOWN_INHERITED
  IMPL_IUNKNOWN_REFCOUNTING_INHERITED(ia2AccessibleHypertext)

  // IAccessibleTable
  /* [propget] */ HRESULT STDMETHODCALLTYPE get_accessibleAt(
      /* [in] */ long row,
      /* [in] */ long column,
      /* [retval][out] */ IUnknown** accessible) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_caption(
      /* [retval][out] */ IUnknown** accessible) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_childIndex(
      /* [in] */ long rowIndex,
      /* [in] */ long columnIndex,
      /* [retval][out] */ long* childIndex) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_columnDescription(
      /* [in] */ long column,
      /* [retval][out] */ BSTR* description) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_columnExtentAt(
      /* [in] */ long row,
      /* [in] */ long column,
      /* [retval][out] */ long* nColumnsSpanned) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_columnHeader(
      /* [out] */ IAccessibleTable** accessibleTable,
      /* [retval][out] */ long* startingRowIndex) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_columnIndex(
      /* [in] */ long childIndex,
      /* [retval][out] */ long* columnIndex) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_nColumns(
      /* [retval][out] */ long* columnCount) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_nRows(
      /* [retval][out] */ long* rowCount) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_nSelectedChildren(
      /* [retval][out] */ long* childCount) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_nSelectedColumns(
      /* [retval][out] */ long* columnCount) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_nSelectedRows(
      /* [retval][out] */ long* rowCount) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowDescription(
      /* [in] */ long row,
      /* [retval][out] */ BSTR* description) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowExtentAt(
      /* [in] */ long row,
      /* [in] */ long column,
      /* [retval][out] */ long* nRowsSpanned) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowHeader(
      /* [out] */ IAccessibleTable** accessibleTable,
      /* [retval][out] */ long* startingColumnIndex) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowIndex(
      /* [in] */ long childIndex,
      /* [retval][out] */ long* rowIndex) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_selectedChildren(
      /* [in] */ long maxChildren,
      /* [length_is][length_is][size_is][size_is][out] */ long** children,
      /* [retval][out] */ long* nChildren) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_selectedColumns(
      /* [in] */ long maxColumns,
      /* [length_is][length_is][size_is][size_is][out] */ long** columns,
      /* [retval][out] */ long* nColumns) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_selectedRows(
      /* [in] */ long maxRows,
      /* [length_is][length_is][size_is][size_is][out] */ long** rows,
      /* [retval][out] */ long* nRows) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_summary(
      /* [retval][out] */ IUnknown** accessible) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_isColumnSelected(
      /* [in] */ long column,
      /* [retval][out] */ boolean* isSelected) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_isRowSelected(
      /* [in] */ long row,
      /* [retval][out] */ boolean* isSelected) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_isSelected(
      /* [in] */ long row,
      /* [in] */ long column,
      /* [retval][out] */ boolean* isSelected) override;

  HRESULT STDMETHODCALLTYPE selectRow(
      /* [in] */ long row) override;

  HRESULT STDMETHODCALLTYPE selectColumn(
      /* [in] */ long column) override;

  HRESULT STDMETHODCALLTYPE unselectRow(
      /* [in] */ long row) override;

  HRESULT STDMETHODCALLTYPE unselectColumn(
      /* [in] */ long column) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_rowColumnExtentsAtIndex(
      /* [in] */ long index,
      /* [out] */ long* row,
      /* [out] */ long* column,
      /* [out] */ long* rowExtents,
      /* [out] */ long* columnExtents,
      /* [retval][out] */ boolean* isSelected) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_modelChange(
      /* [retval][out] */ IA2TableModelChange* modelChange) override;

  // IAccessibleTable2

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_cellAt(
      /* [in] */ long row,
      /* [in] */ long column,
      /* [out, retval] */ IUnknown** cell) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_nSelectedCells(
      /* [out, retval] */ long* cellCount) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_selectedCells(
      /* [out, size_is(,*nSelectedCells,)] */ IUnknown*** cells,
      /* [out, retval] */ long* nSelectedCells) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_selectedColumns(
      /* [out, size_is(,*nColumns)] */ long** selectedColumns,
      /* [out, retval] */ long* nColumns) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_selectedRows(
      /* [out, size_is(,*nRows)] */ long** selectedRows,
      /* [out, retval] */ long* nRows) override;

 protected:
  using ia2AccessibleHypertext::ia2AccessibleHypertext;

 private:
  TableAccessible* TableAcc();
};

}  // namespace a11y
}  // namespace mozilla

#endif
