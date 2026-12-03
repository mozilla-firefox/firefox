class GtkIMContextEmulatorBase {
  constructor(aContextId) {
    this.QueryInterface = ChromeUtils.generateQI(["nsIGtkIMContextEmulator"]);
    this.contextId = aContextId ? aContextId : "ibus";
    this.hasFocus = false;
    this.synthesizer = null;
    this.compositionString = "";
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
      this.cursorPos = 0;
    }
    return result;
  }

  sendPreeditChangedSignal(aCompositionString, aCursorPosition) {
    this.compositionString = aCompositionString;
    this.cursorPos = aCursorPosition;
    this.synthesizer.sendPreeditChangedSignal(this);
  }

  sendPreeditStartSignal() {
    if (this.compositionString !== "") {
      throw Error("Don't start composition when there is another composition");
    }
    this.compositionString = "";
    this.cursorPos = 0;
    this.synthesizer.sendPreeditStartSignal(this);
  }

  sendPreeditEndSignal() {
    this.compositionString = "";
    this.cursorPos = 0;
    this.synthesizer.sendPreeditEndSignal(this);
  }

  // Set the IM name for testing IM-specific code paths.
  setContextID(id) {
    this.synthesizer.setContextID(this, id);
  }

  // nsIGtkIMContextEmulator (override some of them if needed)

  // gtk_im_context_get_preedit_string
  onGetPreeditString(aStr, aCursorPos) {
    aStr.value = this.compositionString;
    aCursorPos.value = this.cursorPos;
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
