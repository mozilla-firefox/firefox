// url=https://www.figma.com/design/PqfaOcMGbX5liEXTTUzeYX/Nova-Components--Experimental-?node-id=14268-21995
// Nova Components - Segmented control

import figma from "figma";

// Figma "Large" is 32px, which is the default moz-button size.
// Figma "Small" is 24px, which is size="small".
const size = figma.selectedInstance.getEnum("Size", {
  Small: "small",
  Large: undefined,
});
// Nested segment properties do not follow this variant, so the group
// template decides whether each item shows an icon, a label, or both.
const type = figma.selectedInstance.getEnum("Type", {
  "Icon + Label": "both",
  Icon: "icon",
  Label: "label",
});

const segments = figma.selectedInstance.findLayers(
  node => node.type === "INSTANCE" && node.name === "Segment"
);

let selectedValue;
const items = [];
for (const [index, segment] of segments.entries()) {
  if (segment.type !== "INSTANCE") {
    continue;
  }

  const value = `option-${index + 1}`;
  if (
    segment.getEnum("Selected", {
      True: true,
      False: false,
    })
  ) {
    selectedValue = value;
  }

  const button = segment.findInstance("Button");
  const hasButton = button && button.type === "INSTANCE";
  const label = hasButton ? button.getString("Label") : "Label";
  const disabled = hasButton
    ? button.getEnum("State", {
        Disabled: true,
      })
    : undefined;

  const attrs = [`value="${value}"`];
  if (type === "icon") {
    attrs.push(`aria-label="${label}"`);
  } else {
    attrs.push(`label="${label}"`);
  }
  if (size) {
    attrs.push(`size="${size}"`);
  }
  if (type !== "label") {
    attrs.push('iconsrc="chrome://example.svg"');
  }
  if (disabled) {
    attrs.push("disabled");
  }
  items.push(
    `<moz-segmented-control-item ${attrs.join(" ")}></moz-segmented-control-item>`
  );
}

export default {
  id: "moz-segmented-control",
  example: figma.code`
      <moz-segmented-control
        name="segmented-control"
        aria-label="Segmented control"
        ${selectedValue ? `value="${selectedValue}"` : ""}
      >
        ${items.join("\n        ")}
      </moz-segmented-control>
      <!--
  The Figma component has no group disabled state and no named-deck
  association. Set disabled or deck on moz-segmented-control when needed.
  Replace aria-label with a description of the choice this control represents.
-->
    `,
};
