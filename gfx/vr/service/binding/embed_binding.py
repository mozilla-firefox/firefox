#!/usr/bin/env python3
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json
import os


def run(output_fd, json_path):
    cls_name, _ = os.path.splitext(os.path.basename(json_path))

    with open(json_path, encoding="utf-8") as json_fd:
        json_dict = json.load(json_fd)
    json_str = json.dumps(json_dict, indent=None, separators=(",", ":"))

    # look for a unique delimiter for C++ raw string
    for i in range(1, len(json_str)):
        M = "!" * i
        if M not in json_str:
            break

    output_str = f'''
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "{cls_name}.h"

const char * const mozilla::gfx::{cls_name}::binding = R"{M}({json_str}){M}";
'''
    output_fd.write(output_str)
