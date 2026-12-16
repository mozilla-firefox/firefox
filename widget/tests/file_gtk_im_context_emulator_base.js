const PANGO_UNDERLINE_SINGLE = 1;
const PANGO_UNDERLINE_DOUBLE = 2;
const PANGO_UNDERLINE_LOW = 3;
const PANGO_UNDERLINE_ERROR = 4;

class GtkIMContextEmulatorBase {
  #filterKeyPress;
  #expectedKeyEvent;

  constructor(aContextId) {
    this.QueryInterface = ChromeUtils.generateQI(["nsIGtkIMContextEmulator"]);
    this.contextId = aContextId ? aContextId : "ibus";
    this.hasFocus = false;
    this.synthesizer = null;
    this.compositionString = "";
    this.compositionStringAttributes = [];
    this.cursorPos = 0;
    this.caretRect = new DOMRectReadOnly();
    this.surroundingText = { text: "", len: 0, cursorIndex: 0 };
    this.inputPurpose = Ci.nsIGtkIMContextEmulator.FREE_FORM;
    this.inputHints = Ci.nsIGtkIMContextEmulator.NONE;
  }

  attachTo(aWindow) {
    if (this.synthesizer) {
      throw Error("The emulator has already attached to a window");
    }
    this.synthesizer = aWindow.windowUtils.attachGtkIMEEmulator(this);
  }
  detachFrom(aWindow) {
    aWindow.windowUtils.detachGtkIMEEmulator(this);
  }
  // Attach to aWindow and register test cleanup function to detach.
  attachForTestTo(aWindow) {
    this.attachTo(aWindow);
    SimpleTest.registerCleanupFunction(() => {
      // detachFrom will throw if there is still a focused editor.
      document.activeElement.blur?.();
      this.detachFrom(aWindow);
    });
  }

  sendRetrieveSurroundingSignal() {
    return this.synthesizer.sendRetrieveSurroundingSignal(this);
  }

  sendDeleteSurroundingSignal(aOffset, aNumberOfCharacters) {
    return this.synthesizer.sendDeleteSurroundingSignal(
      this,
      aOffset,
      aNumberOfCharacters
    );
  }

  sendCommitSignal(aCommitString) {
    let result = false;
    try {
      this.compositionString = aCommitString;
      this.cursorPos = aCommitString.length;
      result = this.synthesizer.sendCommitSignal(this, aCommitString);
    } finally {
      this.compositionString = "";
      this.compositionStringAttributes = [];
      this.cursorPos = 0;
    }
    return result;
  }

  sendPreeditChangedSignal(aCompositionString, aCursorPosition, aAttrs) {
    this.compositionString = aCompositionString;
    this.compositionStringAttributes = aAttrs || [
      {
        start: 0,
        end: new TextEncoder().encode(this.compositionString).length,
        underline: PANGO_UNDERLINE_SINGLE,
      },
    ];
    this.cursorPos = aCursorPosition;
    this.synthesizer.sendPreeditChangedSignal(this);
  }

  sendPreeditStartSignal() {
    if (this.compositionString !== "") {
      throw Error("Don't start composition when there is another composition");
    }
    this.compositionString = "";
    this.compositionStringAttributes = [];
    this.cursorPos = 0;
    this.synthesizer.sendPreeditStartSignal(this);
  }

  sendPreeditEndSignal() {
    this.compositionString = "";
    this.compositionStringAttributes = [];
    this.cursorPos = 0;
    this.synthesizer.sendPreeditEndSignal(this);
  }

  // Set the IM name for testing IM-specific code paths.
  setContextID(id) {
    this.synthesizer.setContextID(this, id);
  }

  #sendKeyEvent(aEvent, aIsPress, aFilterKeyPress) {
    let keyval = aEvent.keyval;
    if (typeof aEvent === "string" || typeof aEvent === "number") {
      // Simple case of just using a key name or number.
      keyval = aEvent;
      aEvent = {};
    }
    if (typeof keyval === "string") {
      if (keyval.length !== 1) {
        throw new Error("key name must be 1 character long");
      }
      // For characters outside of Latin-1, the key code is different
      // from the character code.
      if (keyval.charCodeAt(0) >= 256) {
        throw new Error("key name must be in Latin-1");
      }
      keyval = keyval.charCodeAt(0);
    }
    try {
      this.#filterKeyPress = aFilterKeyPress;
      this.#expectedKeyEvent = {
        ...aEvent,
        keyval,
        is_press: aIsPress,
      };
      this.synthesizer.sendKeyEvent(this, aIsPress, this.#expectedKeyEvent);
    } finally {
      this.#filterKeyPress = undefined;
      this.#expectedKeyEvent = undefined;
    }
  }

  // Simulate key press/release event.
  //
  // aEvent can be an ASCII character of the key to press, or a numerical
  // key value from gdkkeysyms.h, or an object with time, state, keyval,
  // hardware_keycode, group, and is_modifier properties corresponding to
  // the same members of GdkEventKey.
  //
  // aFilterKeyPress determines what to do when gtk_im_context_filter_keypress
  // is called on the event. If it's a boolean, it's the value to return.
  // Otherwise, it should be a function to call which returns a boolean.
  sendKeyPress(aEvent, aFilterKeyPress) {
    this.#sendKeyEvent(aEvent, true, aFilterKeyPress);
  }
  sendKeyRelease(aEvent, aFilterKeyPress) {
    this.#sendKeyEvent(aEvent, false, aFilterKeyPress);
  }

  // nsIGtkIMContextEmulator (override some of them if needed)

  // gtk_im_context_get_preedit_string
  onGetPreeditString(aStr, aCursorPos, aAttrs) {
    aStr.value = this.compositionString;
    aCursorPos.value = this.cursorPos;
    aAttrs.value = this.compositionStringAttributes;
  }

  // gtk_im_context_set_cursor_location
  onSetCursorLocation(x, y, width, height) {
    this.caretRect = new DOMRectReadOnly(x, y, width, height);
  }

  // gtk_im_context_reset
  onReset() {}

  // gtk_im_context_focus_in
  onFocusIn() {
    this.hasFocus = true;
  }

  // gtk_im_context_focus_out
  onFocusOut() {
    this.hasFocus = false;
  }

  // gtk_im_context_set_surrounding
  onSetSurrounding(aText, aCursorIndex) {
    this.surroundingText.text = aText;
    this.surroundingText.cursorIndex = aCursorIndex;
  }

  // gtk_im_context_filter_keypress
  onFilterKeyPress(event) {
    isnot(
      this.#expectedKeyEvent,
      undefined,
      "gtk_im_context_filter_keypress should only be called while handling a keyboard event."
    );
    // Only check properties passed to sendKeyPress/Release.
    const properties = Object.keys(this.#expectedKeyEvent);
    function stringifyKeyEvent(e) {
      return "{" + properties.map(p => `${p}:${e[p]}`).join(", ") + "}";
    }
    is(
      stringifyKeyEvent(event),
      stringifyKeyEvent(this.#expectedKeyEvent),
      "Event passed to gtk_im_context_filter_keypress should be the last received keyboard event."
    );
    return typeof this.#filterKeyPress === "boolean"
      ? this.#filterKeyPress
      : this.#filterKeyPress();
  }

  onDetached() {
    this.synthesizer = null;
  }

  onSetInputPurpose(aPurpose) {
    this.inputPurpose = aPurpose;
  }

  onSetInputHints(aHints) {
    this.inputHints = aHints;
  }
}
