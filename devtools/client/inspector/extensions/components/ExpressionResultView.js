/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const {
  createFactory,
  PureComponent,
} = require("resource://devtools/client/shared/vendor/react.mjs");
const PropTypes = require("resource://devtools/client/shared/vendor/react-prop-types.mjs");

const Accordion = createFactory(
  require("resource://devtools/client/shared/components/Accordion.js")
);

const Types = require("resource://devtools/client/inspector/extensions/types.js");

const {
  REPS: { Grip },
  MODE,
} = ChromeUtils.importESModule(
  "resource://devtools/client/shared/components/reps/index.mjs"
);
const {
  ObjectInspector: ObjectInspectorClass,
} = require("resource://devtools/client/shared/components/object-inspector/index.js");

loader.lazyRequireGetter(
  this,
  "LongStringFront",
  "resource://devtools/client/fronts/string.js",
  true
);

loader.lazyRequireGetter(
  this,
  "ObjectFront",
  "resource://devtools/client/fronts/object.js",
  true
);

const ObjectInspector = createFactory(ObjectInspectorClass);

class ObjectValueGripView extends PureComponent {
  static get propTypes() {
    return {
      rootTitle: PropTypes.string,
      targetFront: PropTypes.object,
      expressionResult: PropTypes.oneOfType([
        PropTypes.string,
        PropTypes.number,
        PropTypes.object,
      ]).isRequired,
      // Helpers injected as props by extension-sidebar.js.
      serviceContainer: PropTypes.shape(Types.serviceContainer).isRequired,
    };
  }

  render() {
    const { targetFront, expressionResult, serviceContainer, rootTitle } =
      this.props;

    const isFront =
      expressionResult instanceof ObjectFront ||
      expressionResult instanceof LongStringFront;
    const grip = isFront ? expressionResult.getGrip() : expressionResult;

    const objectInspectorProps = {
      autoExpandDepth: 1,
      mode: MODE.SHORT,
      // TODO: we disable focus since it's not currently working well in ObjectInspector.
      // Let's remove the property below when problem are fixed in OI.
      disabledFocus: true,

      // Extension sidebars only evaluates in targets and never in a paused frame,
      // so that we only pass a target front (and not a frame)
      targetFront,

      roots: [
        {
          path: expressionResult?.actorID || JSON.stringify(expressionResult),
          contents: { value: grip, front: isFront ? expressionResult : null },
        },
      ],
      // TODO: evaluate if there should also be a serviceContainer.openLink.
    };

    if (expressionResult?.actorID) {
      Object.assign(objectInspectorProps, {
        onDOMNodeMouseOver: serviceContainer.highlightDomElement,
        onDOMNodeMouseOut: serviceContainer.unHighlightDomElement,
        onInspectIconClick(object, e) {
          // Stop the event propagation so we don't trigger ObjectInspector
          // expand/collapse.
          e.stopPropagation();
          serviceContainer.openNodeInInspector(object);
        },
        defaultRep: Grip,
      });
    }

    if (rootTitle) {
      return Accordion({
        items: [
          {
            component: ObjectInspector,
            componentProps: objectInspectorProps,
            header: rootTitle,
            id: rootTitle.replace(/\s/g, "-"),
            opened: true,
          },
        ],
      });
    }

    return ObjectInspector(objectInspectorProps);
  }
}

module.exports = ObjectValueGripView;
