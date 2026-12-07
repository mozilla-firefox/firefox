// url=https://www.figma.com/design/PqfaOcMGbX5liEXTTUzeYX/Nova-Components--Experimental-?node-id=14268-21829
// Nova Components - Segment

import figma from "figma";

const selected = figma.selectedInstance.getEnum("Selected", {
  True: true,
  False: false,
});
const iconOnly = figma.selectedInstance.getEnum("Icon Only", {
  True: true,
  False: false,
});
const labelOnly = figma.selectedInstance.getEnum("Label Only", {
  True: true,
  False: false,
});

const button = figma.selectedInstance.findInstance("Button");
const hasButton = button && button.type === "INSTANCE";
const label = hasButton ? button.getString("Label") : "Label";
const showIcon = hasButton ? button.getBoolean("Show icon") : false;
const disabled = hasButton
  ? button.getEnum("State", {
      Disabled: true,
    })
  : undefined;
const iconSrc =
  (showIcon || iconOnly) && !labelOnly ? "chrome://example.svg" : undefined;
const attrs = [
  'value="example-segment"',
  iconOnly ? `aria-label="${label}"` : `label="${label}"`,
];
if (iconSrc) {
  attrs.push(`iconsrc="${iconSrc}"`);
}
if (selected) {
  attrs.push("checked");
}
if (disabled) {
  attrs.push("disabled");
}

export default {
  id: "moz-segmented-control-item",
  example: figma.code`
      <moz-segmented-control-item ${attrs.join(" ")}></moz-segmented-control-item>
      <!--
  moz-segmented-control-item defaults to type="ghost". The checked item
  switches to type="primary". The Figma component does not reflect
  parentDisabled or accessKey. Size is only set from the parent
  Segmented control: omit it for the default size, or set size="small".
-->
    `,
  metadata: {
    nestable: true,
  },
};
