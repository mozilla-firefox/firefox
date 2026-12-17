# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Edit card dialog

# A nickname is a name the user gives a saved card to tell it apart from their
# other cards, e.g. "Travel card".
autofill-card-label =
    .label = Card nickname (optional)
    .description = Shown with the card when you pick one

## Payment methods list in Settings
## These are used in place of the payment-moz-box-item messages for a card that
## has a nickname.
## Variables:
##   $label (string) - The nickname the user gave the card (for example: Travel card)
##   $cardDetails (string) - The card's network when known, its obscured number, its expiry date when it has one, and the name of its security code when one is saved, separated by vertical bars (for example: Visa •••• 2423 | 04/2027 | CVV)

payment-moz-box-item-with-label =
  .label = { $label }
  .description = { $cardDetails }

# The card has a saved security code, whose name is the last thing in
# $cardDetails. “saved” refers to that security code.
payment-moz-box-item-with-label-saved =
  .label = { $label }
  .description = { $cardDetails } saved
