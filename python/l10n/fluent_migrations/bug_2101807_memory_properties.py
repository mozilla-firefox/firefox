# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate import REPLACE
from fluent.migrate.helpers import TERM_REFERENCE, transforms_from


def migrate(ctx):
    """Bug 2101807 - Migrate memory.properties to Fluent, part {index}."""

    source = "devtools/client/memory.properties"
    target = "devtools/client/memory.ftl"
    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
memory-toolbar-clear-snapshots-button =
    .title = {COPY(from_path, "clear-snapshots.tooltip")}
memory-toolbar-take-snapshot-button =
    .title = {COPY(from_path, "take-snapshot")}
memory-toolbar-diff-snapshots-button =
    .title = {COPY(from_path, "diff-snapshots.tooltip")}
memory-toolbar-import-snapshot-button =
    .title = {COPY(from_path, "import-snapshot")}
memory-toolbar-record-call-stacks = {COPY(from_path, "checkbox.recordAllocationStacks")}
memory-toolbar-record-call-stacks-tooltip =
    .title = {COPY(from_path, "checkbox.recordAllocationStacks.tooltip")}
memory-toolbar-view = {COPY(from_path, "toolbar.view")}
memory-toolbar-view-tooltip =
    .title = {COPY(from_path, "toolbar.view.tooltip")}
memory-toolbar-view-tree-map = {COPY(from_path, "toolbar.view.treemap")}
    .title = {COPY(from_path, "toolbar.view.treemap.tooltip")}
memory-toolbar-view-census = {COPY(from_path, "toolbar.view.census")}
    .title = {COPY(from_path, "toolbar.view.census.tooltip")}
memory-toolbar-view-dominators = {COPY(from_path, "toolbar.view.dominators")}
    .title = {COPY(from_path, "toolbar.view.dominators.tooltip")}
memory-toolbar-group-by = {COPY(from_path, "toolbar.displayBy")}
memory-toolbar-group-by-tooltip =
    .title = {COPY(from_path, "toolbar.displayBy.tooltip")}
memory-census-display-type =
    .title = {COPY(from_path, "censusDisplays.coarseType.tooltip")}
memory-census-display-call-stack =
    .title = {COPY(from_path, "censusDisplays.allocationStack.tooltip")}
memory-census-display-inverted-call-stack =
    .title = {COPY(from_path, "censusDisplays.invertedAllocationStack.tooltip")}
memory-toolbar-label-by = {COPY(from_path, "toolbar.labelBy")}
memory-toolbar-label-by-tooltip =
    .title = {COPY(from_path, "toolbar.labelBy.tooltip")}
memory-label-display-type =
    .title = {COPY(from_path, "dominatorTreeDisplays.coarseType.tooltip")}
memory-label-display-call-stack =
    .title = {COPY(from_path, "dominatorTreeDisplays.allocationStack.tooltip")}
memory-tree-map-display-type =
    .title = {COPY(from_path, "treeMapDisplays.coarseType.tooltip")}
memory-toolbar-filter =
    .placeholder = {COPY(from_path, "filter.placeholder")}
    .title = {COPY(from_path, "filter.tooltip")}
memory-toolbar-pop-view = {COPY(from_path, "toolbar.pop-view")}
memory-toolbar-pop-view-label = {COPY(from_path, "toolbar.pop-view.label")}
memory-toolbar-viewing-individuals = {COPY(from_path, "toolbar.viewing-individuals")}
memory-snapshot-title-loading = {COPY(from_path, "snapshot-title.loading")}
memory-snapshot-save = {COPY(from_path, "snapshot.io.save")}
memory-snapshot-delete-button =
    .title = {COPY(from_path, "snapshot.io.delete")}
memory-snapshot-save-window-title = {COPY(from_path, "snapshot.io.save.window")}
memory-snapshot-import-window-title = {COPY(from_path, "snapshot.io.import.window")}
memory-snapshot-state-saving = {COPY(from_path, "snapshot.state.saving")}
memory-snapshot-state-saving-full = {COPY(from_path, "snapshot.state.saving.full")}
memory-snapshot-state-importing = {COPY(from_path, "snapshot.state.importing")}
memory-snapshot-state-reading = {COPY(from_path, "snapshot.state.reading")}
memory-snapshot-state-reading-full = {COPY(from_path, "snapshot.state.reading.full")}
memory-snapshot-state-saving-census = {COPY(from_path, "snapshot.state.saving-census")}
memory-snapshot-state-saving-census-full = {COPY(from_path, "snapshot.state.saving-census.full")}
memory-snapshot-state-saving-tree-map = {COPY(from_path, "snapshot.state.saving-tree-map")}
memory-snapshot-state-saving-tree-map-full = {COPY(from_path, "snapshot.state.saving-tree-map.full")}
memory-snapshot-state-error = {COPY(from_path, "snapshot.state.error")}
memory-snapshot-state-error-full = {COPY(from_path, "snapshot.state.error.full")}
memory-diffing-baseline = {COPY(from_path, "diffing.baseline")}
memory-diffing-comparison = {COPY(from_path, "diffing.comparison")}
memory-diffing-prompt-select-baseline = {COPY(from_path, "diffing.prompt.selectBaseline")}
memory-diffing-prompt-select-comparison = {COPY(from_path, "diffing.prompt.selectComparison")}
memory-diffing-state-error = {COPY(from_path, "diffing.state.error")}
memory-diffing-state-error-full = {COPY(from_path, "diffing.state.error.full")}
memory-diffing-state-taking-diff = {COPY(from_path, "diffing.state.taking-diff")}
memory-diffing-state-taking-diff-full = {COPY(from_path, "diffing.state.taking-diff.full")}
memory-diffing-state-selecting = {COPY(from_path, "diffing.state.selecting")}
memory-diffing-state-selecting-full = {COPY(from_path, "diffing.state.selecting.full")}
memory-dominator-tree-state-computing = {COPY(from_path, "dominatorTree.state.computing")}
memory-dominator-tree-state-computing-full = {COPY(from_path, "dominatorTree.state.computing.full")}
memory-dominator-tree-state-fetching = {COPY(from_path, "dominatorTree.state.fetching")}
memory-dominator-tree-state-fetching-full = {COPY(from_path, "dominatorTree.state.fetching.full")}
memory-dominator-tree-state-incremental-fetching = {COPY(from_path, "dominatorTree.state.incrementalFetching")}
memory-dominator-tree-state-incremental-fetching-full = {COPY(from_path, "dominatorTree.state.incrementalFetching.full")}
memory-dominator-tree-state-error = {COPY(from_path, "dominatorTree.state.error")}
memory-dominator-tree-state-error-full = {COPY(from_path, "dominatorTree.state.error.full")}
memory-individuals-state-error = {COPY(from_path, "individuals.state.error")}
memory-individuals-state-error-full = {COPY(from_path, "individuals.state.error.full")}
memory-individuals-state-fetching = {COPY(from_path, "individuals.state.fetching")}
memory-individuals-state-fetching-full = {COPY(from_path, "individuals.state.fetching.full")}
memory-heap-take-snapshot = {COPY(from_path, "take-snapshot")}
memory-heap-no-difference = {COPY(from_path, "heapview.no-difference")}
memory-heap-none-match = {COPY(from_path, "heapview.none-match")}
memory-heap-empty = {COPY(from_path, "heapview.empty")}
memory-heap-no-allocation-stacks = {COPY(from_path, "heapview.noAllocationStacks")}
memory-heap-field-bytes = {COPY(from_path, "heapview.field.bytes")}
    .title = {COPY(from_path, "heapview.field.bytes.tooltip")}
memory-heap-field-count = {COPY(from_path, "heapview.field.count")}
    .title = {COPY(from_path, "heapview.field.count.tooltip")}
memory-heap-field-total-bytes = {COPY(from_path, "heapview.field.totalbytes")}
    .title = {COPY(from_path, "heapview.field.totalbytes.tooltip")}
memory-heap-field-total-count = {COPY(from_path, "heapview.field.totalcount")}
    .title = {COPY(from_path, "heapview.field.totalcount.tooltip")}
memory-heap-field-name = {COPY(from_path, "heapview.field.name")}
    .title = {COPY(from_path, "heapview.field.name.tooltip")}
memory-heap-field-retained-size = {COPY(from_path, "heapview.field.retainedSize")}
    .title = {COPY(from_path, "heapview.field.retainedSize.tooltip")}
memory-heap-field-shallow-size = {COPY(from_path, "heapview.field.shallowSize")}
    .title = {COPY(from_path, "heapview.field.shallowSize.tooltip")}
memory-dominator-tree-field-label = {COPY(from_path, "dominatortree.field.label")}
    .title = {COPY(from_path, "dominatortree.field.label.tooltip")}
memory-individuals-field-node = {COPY(from_path, "individuals.field.node")}
    .title = {COPY(from_path, "individuals.field.node.tooltip")}
memory-tree-item-view-individuals-button =
    .title = {COPY(from_path, "tree-item.view-individuals.tooltip")}
memory-tree-item-load-more = {COPY(from_path, "tree-item.load-more")}
memory-tree-item-gc-roots = {COPY(from_path, "tree-item.rootlist")}
memory-tree-item-no-stack = {COPY(from_path, "tree-item.nostack")}
memory-tree-item-no-filename = {COPY(from_path, "tree-item.nofilename")}
memory-tree-item-root = {COPY(from_path, "tree-item.root")}
memory-shortest-paths-header = {COPY(from_path, "shortest-paths.header")}
memory-shortest-paths-select-node = {COPY(from_path, "shortest-paths.select-node")}
""",
            from_path=source,
        )
        + [
            FTL.Message(
                id=FTL.Identifier("memory-snapshot-file-filter"),
                value=REPLACE(
                    source,
                    "snapshot.io.filter",
                    {"Firefox": TERM_REFERENCE("brand-product-name")},
                ),
            ),
        ],
    )
