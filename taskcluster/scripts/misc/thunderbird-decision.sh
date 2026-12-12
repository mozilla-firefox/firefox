#!/bin/bash

set -euo pipefail

mkdir -p "$MOZ_UPLOAD_DIR"

./mach taskgraph morphed \
    --root=comm/taskcluster \
    -p project=comm-central \
    --json \
    --output-file="$MOZ_UPLOAD_DIR/task-graph.json"
