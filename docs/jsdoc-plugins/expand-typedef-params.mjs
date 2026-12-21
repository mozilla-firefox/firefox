/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Copy the `@property` rows of a `@typedef` onto each parameter of that type as
// nested `name.key` rows. Only a typedef from the function's own file is
// expanded, since two files can define the same typedef name.

function fileOf(doclet) {
  return `${doclet.meta?.path}/${doclet.meta?.filename}`;
}

export const handlers = {
  parseComplete(e) {
    let typedefs = new Map();
    for (let doclet of e.doclets) {
      if (doclet.kind == "typedef" && doclet.properties?.length) {
        typedefs.set(`${fileOf(doclet)}#${doclet.name}`, doclet);
        typedefs.set(`${fileOf(doclet)}#${doclet.longname}`, doclet);
      }
    }
    for (let doclet of e.doclets) {
      if (!doclet.params || doclet.undocumented) {
        continue;
      }
      let paramNames = doclet.params.map(param => param.name);
      doclet.params = doclet.params.flatMap(param => {
        let names = param.type?.names;
        let typedef =
          names?.length == 1 &&
          param.name &&
          !param.name.includes(".") &&
          !paramNames.some(n => n?.startsWith(`${param.name}.`)) &&
          typedefs.get(`${fileOf(doclet)}#${names[0]}`);
        if (!typedef) {
          return [param];
        }
        return [
          param,
          ...typedef.properties.map(property => ({
            ...property,
            name: `${param.name}.${property.name}`,
          })),
        ];
      });
    }
  },
};
