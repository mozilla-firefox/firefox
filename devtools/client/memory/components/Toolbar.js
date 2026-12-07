/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

const { assert } = require("resource://devtools/shared/DevToolsUtils.js");
const {
  Component,
  createFactory,
} = require("resource://devtools/client/shared/vendor/react.mjs");
const PropTypes = require("resource://devtools/client/shared/vendor/react-prop-types.mjs");
const dom = require("resource://devtools/client/shared/vendor/react-dom-factories.js");
const FluentReact = require("resource://devtools/client/shared/vendor/fluent-react.js");
const Localized = createFactory(FluentReact.Localized);
const models = require("resource://devtools/client/memory/models.js");
const { viewState } = require("resource://devtools/client/memory/constants.js");

function renderDisplayOption(
  keyPrefix,
  { tooltip, tooltipL10nId, displayName }
) {
  const option = dom.option(
    {
      key: `${keyPrefix}-${displayName}`,
      value: displayName,
      title: tooltip,
    },
    displayName
  );
  if (!tooltipL10nId) {
    return option;
  }
  return Localized(
    {
      key: `${keyPrefix}-${displayName}`,
      id: tooltipL10nId,
      attrs: { title: true },
    },
    option
  );
}

class Toolbar extends Component {
  static get propTypes() {
    return {
      censusDisplays: PropTypes.arrayOf(models.censusDisplay).isRequired,
      censusDisplay: models.censusDisplay.isRequired,
      onTakeSnapshotClick: PropTypes.func.isRequired,
      onImportClick: PropTypes.func.isRequired,
      onClearSnapshotsClick: PropTypes.func.isRequired,
      onCensusDisplayChange: PropTypes.func.isRequired,
      onToggleRecordAllocationStacks: PropTypes.func.isRequired,
      allocations: models.allocations,
      filterString: PropTypes.string,
      setFilterString: PropTypes.func.isRequired,
      diffing: models.diffingModel,
      onToggleDiffing: PropTypes.func.isRequired,
      view: models.view.isRequired,
      onViewChange: PropTypes.func.isRequired,
      labelDisplays: PropTypes.arrayOf(models.labelDisplay).isRequired,
      labelDisplay: models.labelDisplay.isRequired,
      onLabelDisplayChange: PropTypes.func.isRequired,
      treeMapDisplays: PropTypes.arrayOf(models.treeMapDisplay).isRequired,
      onTreeMapDisplayChange: PropTypes.func.isRequired,
      snapshots: PropTypes.arrayOf(models.snapshot).isRequired,
    };
  }

  render() {
    const {
      onTakeSnapshotClick,
      onImportClick,
      onClearSnapshotsClick,
      onCensusDisplayChange,
      censusDisplays,
      censusDisplay,
      labelDisplays,
      labelDisplay,
      onLabelDisplayChange,
      treeMapDisplays,
      onTreeMapDisplayChange,
      onToggleRecordAllocationStacks,
      allocations,
      filterString,
      setFilterString,
      snapshots,
      diffing,
      onToggleDiffing,
      view,
      onViewChange,
    } = this.props;

    let viewToolbarOptions;
    if (view.state == viewState.CENSUS || view.state === viewState.DIFFING) {
      viewToolbarOptions = dom.div(
        {
          className: "toolbar-group",
        },

        Localized(
          { id: "memory-toolbar-group-by-tooltip", attrs: { title: true } },
          dom.label(
            {
              className: "display-by",
            },
            Localized({ id: "memory-toolbar-group-by" }),
            dom.select(
              {
                id: "select-display",
                className: "devtools-toolbar-select select-display",
                onChange: e => {
                  const newDisplay = censusDisplays.find(
                    b => b.displayName === e.target.value
                  );
                  onCensusDisplayChange(newDisplay);
                },
                value: censusDisplay.displayName,
              },
              censusDisplays.map(display =>
                renderDisplayOption("display", display)
              )
            )
          )
        ),

        dom.span({ className: "devtools-separator" }),

        Localized(
          {
            id: "memory-toolbar-filter",
            attrs: { placeholder: true, title: true },
          },
          dom.input({
            id: "filter",
            type: "search",
            className: "devtools-filterinput",
            onChange: event => setFilterString(event.target.value),
            value: filterString || undefined,
          })
        )
      );
    } else if (view.state == viewState.TREE_MAP) {
      assert(
        treeMapDisplays.length >= 1,
        "Should always have at least one tree map display"
      );

      // Only show the dropdown if there are multiple display options
      viewToolbarOptions =
        treeMapDisplays.length > 1
          ? dom.div(
              {
                className: "toolbar-group",
              },

              Localized(
                {
                  id: "memory-toolbar-group-by-tooltip",
                  attrs: { title: true },
                },
                dom.label(
                  {
                    className: "display-by",
                  },
                  Localized({ id: "memory-toolbar-group-by" }),
                  dom.select(
                    {
                      id: "select-tree-map-display",
                      onChange: e => {
                        const newDisplay = treeMapDisplays.find(
                          b => b.displayName === e.target.value
                        );
                        onTreeMapDisplayChange(newDisplay);
                      },
                    },
                    treeMapDisplays.map(display =>
                      renderDisplayOption("tree-map-display", display)
                    )
                  )
                )
              )
            )
          : null;
    } else {
      assert(
        view.state === viewState.DOMINATOR_TREE ||
          view.state === viewState.INDIVIDUALS
      );

      viewToolbarOptions = dom.div(
        {
          className: "toolbar-group",
        },

        Localized(
          { id: "memory-toolbar-label-by-tooltip", attrs: { title: true } },
          dom.label(
            {
              className: "label-by",
            },
            Localized({ id: "memory-toolbar-label-by" }),
            dom.select(
              {
                id: "select-label-display",
                className: "devtools-toolbar-select select-label-display",
                onChange: e => {
                  const newDisplay = labelDisplays.find(
                    b => b.displayName === e.target.value
                  );
                  onLabelDisplayChange(newDisplay);
                },
                value: labelDisplay.displayName,
              },
              labelDisplays.map(display =>
                renderDisplayOption("label-display", display)
              )
            )
          )
        )
      );
    }

    let viewSelect;
    if (
      view.state !== viewState.DIFFING &&
      view.state !== viewState.INDIVIDUALS
    ) {
      viewSelect = Localized(
        { id: "memory-toolbar-view-tooltip", attrs: { title: true } },
        dom.label(
          {},
          Localized({ id: "memory-toolbar-view" }),
          dom.select(
            {
              id: "select-view",
              className: "devtools-toolbar-select select-view",
              onChange: e => onViewChange(e.target.value),
              value: view.state,
            },
            Localized(
              { id: "memory-toolbar-view-tree-map", attrs: { title: true } },
              dom.option({ value: viewState.TREE_MAP })
            ),
            Localized(
              { id: "memory-toolbar-view-census", attrs: { title: true } },
              dom.option({ value: viewState.CENSUS })
            ),
            Localized(
              { id: "memory-toolbar-view-dominators", attrs: { title: true } },
              dom.option({ value: viewState.DOMINATOR_TREE })
            )
          )
        )
      );
    }

    return dom.div(
      {
        className: "devtools-toolbar",
      },

      dom.div(
        {
          className: "toolbar-group",
        },

        Localized(
          {
            id: "memory-toolbar-clear-snapshots-button",
            attrs: { title: true },
          },
          dom.button({
            id: "clear-snapshots",
            className: "clear-snapshots devtools-button",
            disabled: !snapshots.length,
            onClick: onClearSnapshotsClick,
          })
        ),

        Localized(
          { id: "memory-toolbar-take-snapshot-button", attrs: { title: true } },
          dom.button({
            id: "take-snapshot",
            className: "take-snapshot devtools-button",
            onClick: onTakeSnapshotClick,
          })
        ),

        Localized(
          {
            id: "memory-toolbar-diff-snapshots-button",
            attrs: { title: true },
          },
          dom.button({
            id: "diff-snapshots",
            className:
              "devtools-button devtools-monospace" +
              (diffing ? " checked" : ""),
            disabled: snapshots.length < 2,
            onClick: onToggleDiffing,
          })
        ),

        Localized(
          {
            id: "memory-toolbar-import-snapshot-button",
            attrs: { title: true },
          },
          dom.button({
            id: "import-snapshot",
            className: "import-snapshot devtools-button",
            onClick: onImportClick,
          })
        )
      ),

      Localized(
        {
          id: "memory-toolbar-record-call-stacks-tooltip",
          attrs: { title: true },
        },
        dom.label(
          {
            id: "record-allocation-stacks-label",
          },
          dom.input({
            id: "record-allocation-stacks-checkbox",
            type: "checkbox",
            checked: allocations.recording,
            disabled: allocations.togglingInProgress,
            onChange: onToggleRecordAllocationStacks,
          }),
          Localized({ id: "memory-toolbar-record-call-stacks" })
        )
      ),

      viewSelect,
      viewToolbarOptions
    );
  }
}

module.exports = Toolbar;
