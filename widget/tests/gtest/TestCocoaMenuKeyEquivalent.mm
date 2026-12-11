/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

#include "TextInputHandler.h"
#include "gtest/gtest.h"
#include "nsMenuUtilsX.h"

#import <Carbon/Carbon.h>

static NSString* StringFromChar(unichar aChar) {
  return [NSString stringWithCharacters:&aChar length:1];
}

static NSEvent* KeyDown(unsigned short aKeyCode, NSString* aCharacters,
                        NSEventModifierFlags aFlags) {
  return [NSEvent keyEventWithType:NSEventTypeKeyDown
                          location:NSZeroPoint
                     modifierFlags:aFlags
                         timestamp:0
                      windowNumber:0
                           context:nil
                        characters:aCharacters
       charactersIgnoringModifiers:aCharacters
                         isARepeat:NO
                           keyCode:aKeyCode];
}

TEST(CocoaMenuKeyEquivalent, FunctionKey)
{
  NSEvent* f14 = KeyDown(kVK_F14, StringFromChar(NSF14FunctionKey),
                         NSEventModifierFlagFunction);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      f14, StringFromChar(NSF14FunctionKey), 0));
  EXPECT_FALSE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      f14, StringFromChar(NSF13FunctionKey), 0));
  EXPECT_FALSE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      f14, StringFromChar(NSF14FunctionKey), NSEventModifierFlagCommand));
}

TEST(CocoaMenuKeyEquivalent, ArrowKeyWithModifier)
{
  NSEvent* left =
      KeyDown(kVK_LeftArrow, StringFromChar(NSLeftArrowFunctionKey),
              NSEventModifierFlagCommand | NSEventModifierFlagNumericPad |
                  NSEventModifierFlagFunction);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      left, StringFromChar(NSLeftArrowFunctionKey),
      NSEventModifierFlagCommand));
  EXPECT_FALSE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      left, StringFromChar(NSLeftArrowFunctionKey), 0));
}

TEST(CocoaMenuKeyEquivalent, HomeAndForwardDelete)
{
  NSEvent* home = KeyDown(kVK_Home, StringFromChar(NSHomeFunctionKey),
                          NSEventModifierFlagFunction);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      home, StringFromChar(NSHomeFunctionKey), 0));
  NSEvent* forwardDelete =
      KeyDown(kVK_ForwardDelete, StringFromChar(NSDeleteFunctionKey),
              NSEventModifierFlagFunction);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      forwardDelete, StringFromChar(NSDeleteFunctionKey), 0));
}

TEST(CocoaMenuKeyEquivalent, Backspace)
{
  NSEvent* backspace = KeyDown(kVK_Delete, StringFromChar(NSDeleteCharacter),
                               NSEventModifierFlagOption);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      backspace, StringFromChar(NSDeleteCharacter), NSEventModifierFlagOption));
}

TEST(CocoaMenuKeyEquivalent, Return)
{
  NSEvent* returnKey = KeyDown(kVK_Return, @"\r", NSEventModifierFlagCommand);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      returnKey, @"\r", NSEventModifierFlagCommand));
  EXPECT_FALSE(nsMenuUtilsX::EventMatchesKeyEquivalent(returnKey, @"\r", 0));
}

// The A and C keys type "ф" and "с" on the Russian layout, which can't type
// ASCII, so they also match through the ASCII-capable layout.
TEST(CocoaMenuKeyEquivalent, NonASCIICapableLayout)
{
  mozilla::widget::TISInputSourceWrapper russian;
  russian.InitByInputSourceID("com.apple.keylayout.Russian");
  ASSERT_FALSE(russian.IsASCIICapable());

  NSEvent* commandA =
      KeyDown(kVK_ANSI_A, StringFromChar(0x0444), NSEventModifierFlagCommand);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      commandA, @"a", NSEventModifierFlagCommand, russian));
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      commandA, StringFromChar(0x0444), NSEventModifierFlagCommand, russian));
  EXPECT_FALSE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      commandA, @"c", NSEventModifierFlagCommand, russian));
  EXPECT_FALSE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      commandA, @"a", NSEventModifierFlagCommand | NSEventModifierFlagShift,
      russian));

  NSEvent* commandShiftA =
      KeyDown(kVK_ANSI_A, StringFromChar(0x0424),
              NSEventModifierFlagCommand | NSEventModifierFlagShift);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      commandShiftA, @"a",
      NSEventModifierFlagCommand | NSEventModifierFlagShift, russian));

  NSEvent* controlOptionC =
      KeyDown(kVK_ANSI_C, StringFromChar(0x0441),
              NSEventModifierFlagControl | NSEventModifierFlagOption);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      controlOptionC, @"c",
      NSEventModifierFlagControl | NSEventModifierFlagOption, russian));
}

// The 2 key types "2" and, with Shift, a quotation mark on the Russian - PC
// layout. Since it types ASCII, it doesn't also match the "@" that the
// ASCII-capable layout puts on that key.
TEST(CocoaMenuKeyEquivalent, ASCIIOnNonASCIICapableLayout)
{
  mozilla::widget::TISInputSourceWrapper russianPC;
  russianPC.InitByInputSourceID("com.apple.keylayout.RussianWin");
  ASSERT_FALSE(russianPC.IsASCIICapable());

  NSEvent* commandShift2 = KeyDown(
      kVK_ANSI_2, @"\"", NSEventModifierFlagCommand | NSEventModifierFlagShift);
  EXPECT_TRUE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      commandShift2, @"\"", NSEventModifierFlagCommand, russianPC));
  EXPECT_FALSE(nsMenuUtilsX::EventMatchesKeyEquivalent(
      commandShift2, @"@", NSEventModifierFlagCommand, russianPC));
}
