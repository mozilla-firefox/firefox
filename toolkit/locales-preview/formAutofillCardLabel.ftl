# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## A nickname is a name the user gives a saved credit card to tell it apart
## from their other cards, e.g. "Travel card".

# Names a saved card by its network and its obscured number.
# Variables:
#   $network (string) - The name of the card's network (for example: Visa)
#   $number (string) - The obscured card number (for example: ••••2423)
autofill-card-network-and-number = { $network } { $number }

# Shown under the value an autofill suggestion fills, for a card that has a
# nickname.
# Variables:
#   $label (string) - The nickname the user gave the card (for example: Travel card)
#   $details (string) - What else identifies the card, such as its obscured number or the name on it (for example: ••••2423)
autofill-card-label-and-details = { $label } · { $details }
