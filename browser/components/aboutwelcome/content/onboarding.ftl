# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### This file is not in a locales directory to prevent it from
### being translated as the feature is still in heavy development
### and strings are likely to change often.

## AMO (Introduce Add-ons) onboarding screen strings

amo-screen-title = Personalize your { -brand-short-name }
amo-screen-subtitle = Add-ons are tiny apps that run in { -brand-short-name } and level up the way you browse — from ultimate privacy and safety to changing how { -brand-short-name } looks and behaves.
amo-screen-primary-cta = Explore staff-recommended add-ons

# Button label for the experimental return to about:welcome toolbar button
browser-aboutwelcome-button =
    .label = Finish setup
    .tooltiptext = Finish setting up { -brand-short-name }.

## Smart Window Terms of Use Spotlight for signed-out users

smartwindow-guest-tou-title = Before you start
smartwindow-guest-tou-intro = { -smart-window-brand-name } uses AI to answer your questions and, if you choose, it can learn from your browsing and chats for a more tailored experience. Your data is never used to train AI models.
smartwindow-guest-tou-body = By continuing, you agree to its <a data-l10n-name="terms_of_use">Terms of Use</a> and <a data-l10n-name="privacy_notice">Privacy Notice</a>.
smartwindow-guest-tou-accept = Agree and continue
smartwindow-guest-tou-not-now = Not now

## Firefox Terms of Use Spotlight, shown before Smart Window when the user hasn't accepted the Firefox Terms of Use

smartwindow-firefox-tou-title = Just one thing first
smartwindow-firefox-tou-body-intro = To use { -smart-window-brand-name } you need to accept the:
smartwindow-firefox-tou-body-firefox-links = <a data-l10n-name="firefox_terms_of_use">{ -brand-product-name } Terms of Use</a> and <a data-l10n-name="firefox_privacy_notice">{ -brand-product-name } Privacy Notice</a>
# Shown when the user also has to accept the Smart Window Terms of Use.
smartwindow-firefox-tou-body-smartwindow-links = <a data-l10n-name="terms_of_use">{ -smart-window-brand-name } Terms of Use</a> and <a data-l10n-name="privacy_notice">{ -smart-window-brand-name } Privacy Notice</a>
smartwindow-firefox-tou-review = Please take a moment to review and accept. <a data-l10n-name="learn_more">Learn more</a>

## Shown when signing in as a guest fails, for example because the server is down

smartwindow-unavailable-title = AI features are temporarily unavailable
smartwindow-unavailable-body = Sign in with a { -mozilla-account-brand-name(capitalization: "sentence") } to keep using { -smart-window-brand-name }.

## Shown when signing in as a guest fails because the service has as many guests as it allows

smartwindow-guest-cap-title = Sign in to use { -smart-window-brand-name }
smartwindow-guest-cap-body = { -smart-window-brand-name } is at capacity for people without an account. Sign in or create a { -mozilla-account-brand-name(capitalization: "sentence") } to start using it.
smartwindow-access-error-sign-in = Sign in
smartwindow-access-error-not-now = Not now

## Refreshed Smart Window about:welcome screen, delivered through Nimbus

smartwindow-onboarding-ai-terms-title = AI on your terms
smartwindow-onboarding-ai-terms-body = { -smart-window-brand-name } is AI that’s built into { -brand-short-name }, so you can get more done as you browse. If you choose, it can learn from your browsing and chats for a more tailored experience. Your data is never used to train AI models.
smartwindow-onboarding-ai-terms-agreement = Agree to the <a data-l10n-name="terms_of_use">Terms of Use</a> and <a data-l10n-name="privacy_notice">Privacy Notice</a>, and { -smart-window-brand-name } is all yours.
smartwindow-onboarding-agree-button = Agree and continue to { -smart-window-brand-name }
smartwindow-onboarding-skip-to-classic-button = Skip and go to Classic
