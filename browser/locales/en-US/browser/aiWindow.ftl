# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Chrome

main-context-menu-open-link-new-smart-window-2 =
    .label = Open in New { -smart-window-brand-name }
    .accesskey = S

appmenuitem-new-ai-window =
    .label = New { -smart-window-brand-name }
    .value = New { -smart-window-brand-name }

appmenuitem-new-classic-window =
    .label = New Classic Window

menu-file-new-ai-window =
    .label = New { -smart-window-brand-name }

menu-file-new-classic-window =
    .label = New Classic Window

menu-history-chats =
    .label = Chats

menu-history-chats-recent =
    .label = Recent Chats

smartwindow-fullpage-heading = { -smart-window-brand-name }

smartwindow-document-title = New Tab

## Smart Window Toggle Button

toolbar-switcher-customizable-label-v2 =
    .label = { -smart-window-brand-name } switcher
    .tooltiptext = Switch between Smart and Classic Windows

ai-window-toggleview-switch-classic =
    .label = Classic Window
    .value = Classic Window

ai-window-toggleview-switch-classic-description =
    .label = Standard browsing
    .value = Standard browsing

ai-window-toggleview-switch-ai =
    .label = { -smart-window-brand-name }
    .value = { -smart-window-brand-name }

ai-window-toggleview-switch-ai-description =
    .label = Ask as you browse
    .value = Ask as you browse

ai-window-toggleview-switch-private =
    .label = Private Window

ai-window-toggleview-open-private =
    .label = Open New Private Window

ai-window-toggleview-status-label-active = { -smart-window-brand-name }

ai-window-toggleview-status-label-inactive = Classic Window

## Input CTA

aiwindow-input-cta-submit-label-chat = Ask
aiwindow-input-cta-submit-label-navigate = Go
aiwindow-input-cta-submit-label-search = Search
aiwindow-input-cta-submit-label-stop = Stop

# Text announced to screen readers when response generation starts.
aiwindow-generation-started-announcement = Response generation started

aiwindow-input-cta-menu-label-chat = Ask
aiwindow-input-cta-menu-label-navigate = Go to site
# $searchEngineName (string) - The name of the default search engine
aiwindow-input-cta-menu-label-search = Search with { $searchEngineName }
aiwindow-input-cta-menu-label-search-with = Search with…

aiwindow-input-cta-search-submenu-header = Search

aiwindow-input-cta-stop-button =
    .aria-label = Stop response generation
    .title = Stop response

## Smartbar

smartbar-placeholder =
    .placeholder = Ask, search, or type a URL
smartbar-placeholder-hint-1 = Use @ to mention recent tabs…
smartbar-placeholder-hint-2 = Ask anything…
smartbar-placeholder-hint-3 = Enter a web address…
smartbar-placeholder-hint-4 = Search the web…

## Mentions

smartbar-mention-typing-placeholder = Tag a tab or site
smartbar-mentions-list-no-results-label = No results found
smartbar-mentions-list-tab-groups-label = Recent groups
smartbar-mentions-list-recent-tabs-label = Recent tabs

## Context mentions menu toggle button

smartbar-context-menu-button =
    .aria-label = Add a tab or site
    .tooltiptext = Add a tab or site

## Website Chip

aiwindow-website-chip-placeholder = Tag a tab or site
aiwindow-website-chip-history-deleted = History deleted
aiwindow-website-chip-remove-button =
    .aria-label = Remove

## Firstrun onboarding

aiwindow-firstrun-title = Welcome to { -smart-window-brand-name }
aiwindow-firstrun-model-title-v2 = Pick a model to start
aiwindow-firstrun-model-subtitle-v2 = Each model can help you to summarize, compare, and explore across your tabs. Switch anytime.

# $shortName (string) - The short name of the model version
aiwindow-firstrun-model-personal-label-v2 = Personal: { $shortName }
aiwindow-firstrun-model-personal-body-v2 = Built for personalized help across languages
# $shortName (string) - The short name of the model version
aiwindow-firstrun-model-fast-label-v2 = Fast: { $shortName }
aiwindow-firstrun-model-fast-body-v2 = Best for quick answers when you’re moving fast
# $shortName (string) - The short name of the model version
aiwindow-firstrun-model-flexible-label = Flexible: { $shortName }
aiwindow-firstrun-model-flexible-body = Ready for a variety of tasks

# Recommended represents the chat brand and model we recommend for users. Only affects European users.
aiwindow-firstrun-model-recommended = Recommended

aiwindow-firstrun-button = Let’s go
aiwindow-firstrun-back-button = Back
aiwindow-firstrun-next-button = Next

## These are labels describing model types in the smartbar model select.

aiwindow-input-model-select-button-label-fast = Fast
aiwindow-input-model-select-button-label-allpurpose = Flexible
aiwindow-input-model-select-button-label-personal = Personal
aiwindow-input-model-select-button-label-custom = Custom
# Auto lets Smart Window pick the model for each request.
aiwindow-input-model-select-button-label-auto = Auto

aiwindow-input-model-select-default-badge =
    .label = Default
    .title = The selected default model
# Badge next to the Auto model in the smartbar model select, shown when Auto
# isn't the default model.
aiwindow-input-model-select-recommended-badge =
    .label = Recommended
    .title = The recommended model
aiwindow-input-model-select-settings-link = Model settings

## Descriptions shown under each model in the smartbar model select when the
## Auto model is offered.

aiwindow-input-model-select-auto-description = { -smart-window-brand-name } picks the best model for your task
aiwindow-input-model-select-fast-description = Quick answers when you’re moving fast
aiwindow-input-model-select-flexible-description = Ready for a variety of tasks
aiwindow-input-model-select-personal-description = Good if you chat and browse in multiple languages

## Firstrun memories onboarding

aiwindow-firstrun-memories-title = More helpful answers, on your terms
aiwindow-firstrun-memories-subtitle = { -smart-window-brand-name } can learn from your chats, browsing, or both to create memories. They make answers more helpful over time.

aiwindow-firstrun-memories-conversation-title = Keep the conversation going
aiwindow-firstrun-memories-conversation-body = Learning from chats means you’ll have to repeat yourself less.

aiwindow-firstrun-memories-relevance-title = More relevant answers
aiwindow-firstrun-memories-relevance-body = Learning from browsing gives { -smart-window-brand-name } the bigger picture.

aiwindow-firstrun-memories-privacy-title = Private by design
aiwindow-firstrun-memories-privacy-body = Memories are stored on this device. Delete or turn off anytime.

aiwindow-firstrun-memories-choose-label = Choose what { -smart-window-brand-name } learns from
aiwindow-firstrun-memories-checkbox-chats = Chats in { -smart-window-brand-name }
aiwindow-firstrun-memories-checkbox-browsing = Browsing across { -brand-product-name }
aiwindow-firstrun-memories-update-settings = Update in settings anytime.
aiwindow-firstrun-memories-no-create = Got it. { -smart-window-brand-name } won’t create memories. Update in settings anytime.

## Firstrun set as default onboarding

aiwindow-firstrun-default-title = Make { -smart-window-brand-name } your go-to
aiwindow-firstrun-default-subtitle = Browse, search, and ask in one place. You can still open Private and Classic Windows when you want.
aiwindow-firstrun-default-checkbox-label = Always open { -brand-product-name } in { -smart-window-brand-name }
aiwindow-firstrun-default-checkbox-description = Switch in settings anytime

## Ask Toolbar Button

smartwindow-ask-button =
    .label = Ask

## Memories toggle button

aiwindow-memories-on =
    .tooltiptext = Use memories in responses when helpful
    .aria-label = Memories on
aiwindow-memories-off =
    .tooltiptext = Don’t use memories in responses
    .aria-label = Memories off

## New Chat Button

aiwindow-new-chat =
    .tooltiptext = New chat
    .aria-label = New chat

## Close Sidebar Button

aiwindow-close-sidebar =
    .tooltiptext = Close
    .aria-label = Close

## Chat History Menu
## The menu opened from the "..." button next to the new chat button. Its main
## view links to the chat history subview and Smart Window settings; the chat
## history subview lists recent chats and a shortcut to all chats.

aiwindow-history-menu =
    .tooltiptext = More options
    .aria-label = More options

aiwindow-history-menu-chat-history = Chat history

aiwindow-history-menu-back =
    .tooltiptext = Back
    .aria-label = Back

aiwindow-history-menu-view-all-chats = View all chats

aiwindow-history-menu-settings = { -smart-window-brand-name } settings

## Fullpage top actions
## Labeled buttons shown at the top of the fullpage Smart Window.

aiwindow-fullpage-new-chat =
    .label = New chat
aiwindow-fullpage-chat-history =
    .label = Chat history
# "More" is the label for a button that opens a menu of additional Smart Window
# options (currently Smart Window settings) — i.e. "more actions/options", not
# more content or more chat history.
aiwindow-fullpage-more =
    .label = More
    .title = More

## Sign out dialog

fxa-signout-dialog-body-aiwindow = Synced data will remain in your account. Open { -smart-window-brand-name(plural-form: "true") } will switch to Classic Windows.

## Infobar shown in every Smart Window window when access without an account
## is turned off on the server

smartwindow-guests-disabled-notification =
    .heading = AI features are temporarily unavailable without an account.
    .message = Sign in or create a { -mozilla-account-brand-name(capitalization: "sentence") } to keep using them. You can still browse in { -smart-window-brand-name }.
smartwindow-guests-disabled-notification-sign-in =
    .label = Sign in

## Title of the modal shown while the server checks that someone using
## Smart Window without an account is a person, for example with a CAPTCHA

smartwindow-guest-verify-title = Verifying access to { -smart-window-brand-name }

## Terms of Use modal shown before using Smart Window, asking for the Smart
## Window Terms of Use, the Firefox Terms of Use, or both

smartwindow-tou-title = Make everyday tasks easier
smartwindow-tou-intro = { -smart-window-brand-name } uses AI to answer your questions, fill forms faster, find better prices, and more. We don’t train AI models on what you do here.
# Shown when only the Smart Window Terms of Use need accepting.
smartwindow-tou-terms-smartwindow = By continuing, you agree to { -smart-window-brand-name }’s <a data-l10n-name="terms_of_use">Terms of Use</a> and <a data-l10n-name="privacy_notice">Privacy Notice</a>.
# Shown when only the Firefox Terms of Use need accepting.
smartwindow-tou-terms-firefox = By continuing, you agree to { -brand-product-name }’s <a data-l10n-name="firefox_terms_of_use">Terms of Use</a> and <a data-l10n-name="firefox_privacy_notice">Privacy Notice</a>.
# Shown when both terms need accepting, followed by
# smartwindow-tou-terms-firefox-links and smartwindow-tou-terms-smartwindow-links
# on their own lines.
smartwindow-tou-terms-both-intro = By continuing, you agree to:
smartwindow-tou-terms-firefox-links = { -brand-product-name }’s <a data-l10n-name="firefox_terms_of_use">Terms of Use</a> and <a data-l10n-name="firefox_privacy_notice">Privacy Notice</a>
smartwindow-tou-terms-smartwindow-links = { -smart-window-brand-name }’s <a data-l10n-name="terms_of_use">Terms of Use</a> and <a data-l10n-name="privacy_notice">Privacy Notice</a>
smartwindow-tou-continue = Continue
smartwindow-tou-cancel = Cancel

## Smart Window Toggle Button (in-page)

smartwindow-switch-to-smart-window = Switch to { -smart-window-brand-name }

## Fullpage Footer Actions

smartwindow-footer-chats =
    .tooltiptext = Chats
    .aria-label = Chats
    .label = Chats

smartwindow-footer-history =
    .tooltiptext = History
    .aria-label = History
    .label = History

## Disclaimer
## Text displayed to user to warn user about potential mistakes.

smartwindow-disclaimer = AI can make mistakes.

## FirefoxView Chats
## Chats in this context refers to chats saved from the Smart Window Assistant

firefoxview-chats-nav = Chats
    .title = Chats
firefoxview-chats-header = Chats

firefoxview-chat-context-delete = Delete from Chats
    .accesskey = D

# Placeholder for the input field to search in open tabs ("search" is a verb).
firefoxview-search-text-box-chats =
    .placeholder = Search chats

## Variables:
##   $date (string) - Date to be formatted based on locale

firefoxview-chat-date-today = Today - { DATETIME($date, dateStyle: "full") }
firefoxview-chat-date-yesterday = Yesterday - { DATETIME($date, dateStyle: "full") }
firefoxview-chat-date-this-month = { DATETIME($date, dateStyle: "full") }
firefoxview-chat-date-prev-month = { DATETIME($date, month: "long", year: "numeric") }

## Message displayed in Firefox View when the user has no chat data

firefoxview-chats-empty-header = Get back to your chats
firefoxview-chats-empty-description = As you use { -smart-window-brand-name }, your chats will be saved here.

## Count displayed in fxview chat search results

# Variables:
#   $count (Number) - The number of chats matching the search query.

firefoxview-search-chat-results-count = { $count ->
    [one] { $count } chat
   *[other] { $count } chats
}

## Clear browsing data dialog

item-history-downloads-and-chat =
    .label = Browsing, download, and chat history
    .accesskey = B

item-history-downloads-and-chat-description = Clears site, download, and chat history

## Natural Language Interactions

smart-window-confirm-select-all =
    .aria-label = Select all
    .label = Select all

smart-window-confirm-deselect-all =
    .aria-label = Deselect all
    .label = Deselect all

smart-window-close-confirm =
    .tooltiptext = Cancel request and close
    .aria-label = Cancel request and close

smart-window-confirm-close-tab = Close

# Variables
#   $count (number) - Number of tabs to close
smart-window-confirm-close-tabs =
    { $count ->
        [one] Close { $count } tab
       *[other] Close { $count } tabs
    }

## Natural Language action callouts

# Shown after the Smart Window closes the user’s current tab in response to a
# natural language prompt action, anchored to the toolbar menu button.
smartwindow-close-tab-callout-title = Tab closed
smartwindow-close-tab-callout-subtitle = Reopen tabs from History anytime.

## Smart Window new tab promo

smart-window-default-promo-heading = Make { -smart-window-brand-name } your default?
smart-window-default-promo-message = { -brand-short-name } will open in { -smart-window-brand-name } every time.
smart-window-default-promo-primary-button = Set as default
smart-window-default-promo-additional-button = Not now

## Feedback modal

aiwindow-feedback-modal-title = Share feedback
aiwindow-feedback-what-worked-well = What worked well? No personal info, please.
aiwindow-feedback-choose-any = Choose any that apply
aiwindow-feedback-add-details = Add details if you’d like. No personal info, please.
aiwindow-feedback-disclaimer = Submitting shares your feedback and this chat to help { -brand-shorter-name } improve { -smart-window-brand-name }. Your other chats stay private. <a data-l10n-name="learn-more">Learn more</a>
aiwindow-feedback-submit = Submit
aiwindow-feedback-cancel = Cancel
aiwindow-feedback-reason-incorrect-or-misleading = Incorrect or misleading
aiwindow-feedback-reason-doesnt-address-my-request = Doesn’t address my request
aiwindow-feedback-reason-lacks-personalization = Lacks personalization or context
aiwindow-feedback-reason-performance-or-usability = Performance or usability issue
aiwindow-feedback-reason-harmful-or-offensive = Harmful or offensive
aiwindow-feedback-reason-other = Other
aiwindow-feedback-preview-report = View chat details
aiwindow-feedback-preview-report-with-page = View chat and page details
aiwindow-feedback-include-page-content = Share the pages referenced in this chat

## Smart Window ai-chat-grid

aiwindow-ai-chat-grid-view-controls =
    .aria-label = Switch view layout
aiwindow-ai-chat-grid-list-view =
    .aria-label = Switch mode: List View
    .tooltiptext = List View
aiwindow-ai-chat-grid-grid-view =
    .aria-label = Switch mode: Grid View
    .tooltiptext = Grid View

## Smart Window new-tab conversation starters
## These are short suggested user queries used to prompt the AI assistant when clicked on.
## They then become the first message in the conversation.
## When localizing, please write them as short instructions a user would give to an assistant.
## They should also be concise and direct, but not at the expense of losing meaning.

aiwindow-starter-writing-first-draft = Write a first draft
aiwindow-starter-writing-improve = Improve writing
aiwindow-starter-writing-proofread = Proofread a message

aiwindow-starter-planning-simplify = Simplify a topic
aiwindow-starter-planning-brainstorm = Brainstorm ideas
aiwindow-starter-planning-plan = Help make a plan

aiwindow-starter-browsing-history = Find tabs in history
aiwindow-starter-browsing-summarize = Summarize tabs
aiwindow-starter-browsing-compare = Compare tabs

## Conversation Starter Scroll Buttons
## Scrolls the conversation-starter pill row toward its start/end.

aiwindow-starter-scroll-start =
    .tooltiptext = Scroll back
    .aria-label = Scroll back
aiwindow-starter-scroll-end =
    .tooltiptext = Scroll forward
    .aria-label = Scroll forward

## Single-page onboarding

# The line break is intentional and is preserved when displayed.
smartwindow-onboarding-welcome-subtitle =
    It works alongside you to get stuff done.
    Plan, compare, explore, and more.
smartwindow-firstrun-title = Let’s make it yours
smartwindow-firstrun-subtitle = Set up { -smart-window-brand-name } the way you like. Make changes anytime in settings.
smartwindow-onboarding-model-label = Pick your AI model
smartwindow-onboarding-model-description = The model powers chats and actions in { -smart-window-brand-name }.
smartwindow-onboarding-model-auto = Auto
# Badge identifying the recommended model during onboarding: Mistral in the EEA, Auto elsewhere.
smartwindow-onboarding-model-recommended = Recommended
smartwindow-onboarding-model-auto-description = { -smart-window-brand-name } picks the best model for your task
smartwindow-onboarding-model-mistral-description = Good if you chat and browse in multiple languages
smartwindow-onboarding-model-gemini-description = Quick answers when you’re moving fast
smartwindow-onboarding-memories-label = Choose how { -smart-window-brand-name } learns about you
smartwindow-onboarding-memories-description = { -smart-window-brand-name } can learn from chats, browsing, or both to create memories. It uses them to personalize your experience over time.
smartwindow-onboarding-memories-both = Chats and browsing
smartwindow-onboarding-memories-browsing = Browsing only
smartwindow-onboarding-memories-chats = Chats only
smartwindow-onboarding-memories-none = Don’t learn from activity
smartwindow-onboarding-memories-both-description = Chats in { -smart-window-brand-name }, browsing across { -brand-short-name }
smartwindow-onboarding-memories-browsing-description = Browsing across { -brand-short-name }
smartwindow-onboarding-memories-chats-description = Chats in { -smart-window-brand-name }
smartwindow-onboarding-memories-none-description = You’ll see fewer tailored suggestions and may need to repeat details across chats.
smartwindow-onboarding-default-window =
    .label = Start in { -smart-window-brand-name }
    .description = Use it when { -brand-short-name } starts, restarts, or opens links from other apps.
smartwindow-onboarding-save =
    .label = Save and go

## Smart Form Fill
## Generates values for form fields from tabs and saved addresses.

# Accessible name for the Smart Form Fill autocomplete row, read by screen
# readers only. Should match the visible ai-smart-form-fill-autocomplete-sources-label.
ai-smart-form-fill-autocomplete-label = Fill from sources
ai-smart-form-fill-autocomplete-loading = Loading
ai-smart-form-fill-autocomplete-sources-label = Fill from sources
ai-smart-form-fill-autocomplete-choose-tabs = Open or choose pages related to this form to get autofill suggestions
ai-smart-form-fill-autocomplete-open-tabs = Open pages related to this form to get autofill suggestions
ai-smart-form-fill-close-review-button =
    .label = Close

# Variables:
#   $count (number) - The number of selected sources, including tabs and saved addresses
ai-smart-form-fill-autocomplete-source-count =
    { $count ->
        [one] { $count } source
       *[other] { $count } sources
    }

# Button in the autocomplete row that opens the dialog for choosing sources.
ai-smart-form-fill-edit-sources-button = Edit sources
# Title of the dialog for choosing sources.
ai-smart-form-fill-edit-sources-title = Edit sources
ai-smart-form-fill-saved-addresses-heading = Saved addresses
ai-smart-form-fill-suggested-tabs-heading = Suggested tabs
ai-smart-form-fill-other-tabs-heading = Other tabs

# Variables:
#   $tabTitle (string) - Title of the tab controlled by the toggle
ai-smart-form-fill-tab-select-toggle =
    .aria-label = Toggle tab selection for “{ $tabTitle }”

# Variables:
#   $address (string) - Name and street of the saved address
ai-smart-form-fill-address-select-toggle =
    .aria-label = Toggle saved address selection for “{ $address }”

ai-smart-form-fill-cancel-tab-select-button =
    .label = Cancel

ai-smart-form-fill-accept-tab-select-button =
    .label = Done

ai-smart-form-fill-fill-form-button =
    .label = Fill form

ai-smart-form-fill-review-heading = Review suggestions

# Variables:
#   $count (number) - The number of generated form field suggestions
ai-smart-form-fill-review-description =
    { $count ->
        [one] We found suggestions for { $count } field. Edit or delete anything that’s not correct.
       *[other] We found suggestions for { $count } fields. Edit or delete anything that’s not correct.
    }

# Used when a field of the form being filled in doesn’t have a name to use as
# its label.
ai-smart-form-fill-field-fallback-label =
    .label = Field

ai-smart-form-fill-jump-to-bottom =
    .tooltiptext = Jump to bottom
    .aria-label = Jump to bottom of suggestions

ai-smart-form-fill-cancel-review-button =
    .label = Cancel

ai-smart-form-fill-finding-suggestions = Finding suggestions

# Accessible name for the button showing a “stop” icon, read by screen readers
# only.
ai-smart-form-fill-stop-finding-suggestions =
    .aria-label = Stop finding suggestions

ai-smart-form-fill-success-heading = Suggestions added to form
ai-smart-form-fill-success-description = Review the form and fill any remaining fields before you submit.

ai-smart-form-fill-no-changes-heading = Nothing added to the form
ai-smart-form-fill-no-changes-description = Some fields may have changed or were already filled in. To try again, clear a field, select it, and then choose Fill from sources.

ai-smart-form-fill-no-suggestions-heading = No suggestions found
ai-smart-form-fill-no-suggestions-description = We couldn’t read this form or find good matches in your sources. Using different sources may help.

ai-smart-form-fill-error-try-again-heading = Suggestions weren’t added to the form
ai-smart-form-fill-error-try-again-description = Something went wrong. Try adding suggestions again.

ai-smart-form-fill-error-heading = Suggestions weren’t added
ai-smart-form-fill-error-description = Something went wrong. To try again, select a form field and choose Fill from sources.

ai-smart-form-fill-try-again-button =
    .label = Try again

## AI Tasks Toolbar Panel

# Toolbar button that opens the panel where the user creates a monitor
smartwindow-tasks-button =
    .label = Tasks
    .tooltiptext = Tasks

# Title of the panel opened by the toolbar button above
smartwindow-tasks-panel-title = Tasks

# Label above tasks that newly met their condition since the panel was last opened
smartwindow-tasks-panel-new-matches = New matches
# Label above the list of tasks the user has running
smartwindow-tasks-panel-recent = Recent
smartwindow-tasks-panel-empty-title = Spend less time checking
smartwindow-tasks-panel-empty-description = Describe a change to watch for on pages you choose. { -smart-window-brand-name } will notify you when it finds it.
# Button in the empty panel that starts a task watching the current page.
smartwindow-tasks-panel-empty-watch =
    .label = Watch this page
# Shown when the task's condition was met on its last check
smartwindow-tasks-panel-result-match = Match
smartwindow-tasks-panel-result-no-match = No match
# Shown when the most recent check failed, so there is no match to report.
smartwindow-tasks-panel-result-could-not-check = Couldn’t check
smartwindow-tasks-panel-create = Create Task
# Create button when the limit of active tasks has been reached. The tooltip
# explains why the button is disabled. Paused tasks don’t count toward the limit.
smartwindow-tasks-panel-create-at-limit = Create Task
    .title = You’ve reached the limit of active tasks. Pause or delete one to add another.
# Panel title while the user is filling in the create form
smartwindow-tasks-panel-create-title = Create a task
smartwindow-tasks-panel-manage = Manage Tasks

## AI Tasks

# Desktop notification shown when a AI Tasks fires. A "monitor" is
# a user-created task in Smart Window that watches a web page and alerts the
# user when a condition they described is met.
smartwindow-tasks-notification-match-title = Match found
# Variables:
#   $pageCount (Number) - How many pages the monitor watches
smartwindow-tasks-notification-match-body =
    { $pageCount ->
        [1] { -smart-window-brand-name } found a match on a page you’re watching.
       *[other] { -smart-window-brand-name } found a match on pages you’re watching.
    }
smartwindow-tasks-notification-snooze = Snooze
smartwindow-tasks-notification-dismiss = Dismiss

# Desktop notification shown right after the user creates a monitor that
# watches a single page. The notification title is the monitor's name.
# Variables:
#   $site (String) - Hostname of the page the monitor watches, e.g. "example.com"
smartwindow-tasks-notification-created-single-body = Now watching { $site }. You’ll get a notification like this one when there’s a match.

# Same as above, for a monitor that watches more than one page.
# Variables:
#   $site (String) - Hostname of the first page the monitor watches, e.g. "example.com"
#   $extraCount (Number) - How many more pages the monitor watches besides $site
smartwindow-tasks-notification-created-body =
    { $extraCount ->
        [one] Now watching { $site } and { $extraCount } other page. You’ll get a notification like this one when there’s a match.
       *[other] Now watching { $site } and { $extraCount } other pages. You’ll get a notification like this one when there’s a match.
    }

# Desktop notification shown when a monitor pauses itself, either because it
# went a long time without its condition being met or because it reached its
# maximum lifetime. The notification title is the monitor's name.
# Variables:
#   $days (Number) - Number of days the monitor ran without a match
smartwindow-tasks-notification-expired-no-match-body =
    { $days ->
        [one] This task was automatically paused after { $days } day without a match. You can resume it anytime.
       *[other] This task was automatically paused after { $days } days without a match. You can resume it anytime.
    }
# Variables:
#   $days (Number) - Number of days the monitor has been running
smartwindow-tasks-notification-expired-max-age-body =
    { $days ->
        [one] This task was automatically paused after { $days } day. You can resume it anytime.
       *[other] This task was automatically paused after { $days } days. You can resume it anytime.
    }
smartwindow-tasks-notification-resume = Resume
# Desktop notification shown when a task's check could not run at all, for
# example because the page could not be loaded. The task's name is the
# notification title, so the body does not repeat it.
smartwindow-tasks-notification-error-body = This task couldn’t run. Please check.

## Task Alert Creation Form - Strings used in the task alert creation dialog
## and form fields. Task alerts watch webpages for changes chosen by the user.

smartwindow-tasks-form-name =
    .label = Task name
# The line breaks in .placeholder are kept on display. Keep "Examples:" and
# each example on its own line. Adapt the examples to your locale: use a
# local currency and price, and products or dishes that are familiar to users
# in your locale.
smartwindow-tasks-form-condition =
    .label = Notify me when
    .placeholder =
        Examples:
        New JBL Tune 670NC headphones under $50 (not refurbished).
        Lasagna recipe appears on blog home.
    .description = Describe in detail the change you want to watch for.
# Variables:
#   $maxPages (number) - The maximum number of webpages that can be monitored
smartwindow-tasks-form-pages =
    .label = Pages to watch
    .placeholder = https://www.example.com
    .description =
        { $maxPages ->
            [one] Add up to { $maxPages } page.
           *[other] Add up to { $maxPages } pages.
        }
smartwindow-tasks-form-frequency-label = How often to check
smartwindow-tasks-form-time-label = Time to check
smartwindow-tasks-form-day-label = Day

## Schedule Options - Strings for scheduling task alert frequency

smartwindow-tasks-form-schedule-daily =
    .label = Daily
smartwindow-tasks-form-schedule-weekly =
    .label = Weekly

## Day labels for dropdown list for weekly scheduling

smartwindow-tasks-form-weekday-sunday =
    .label = Sunday
smartwindow-tasks-form-weekday-monday =
    .label = Monday
smartwindow-tasks-form-weekday-tuesday =
    .label = Tuesday
smartwindow-tasks-form-weekday-wednesday =
    .label = Wednesday
smartwindow-tasks-form-weekday-thursday =
    .label = Thursday
smartwindow-tasks-form-weekday-friday =
    .label = Friday
smartwindow-tasks-form-weekday-saturday =
    .label = Saturday

## Task Alert Actions - Button labels for task alert management

smartwindow-tasks-form-create-button = Create
smartwindow-tasks-form-cancel-button = Cancel
smartwindow-tasks-form-save-button = Save changes
smartwindow-tasks-delete-button =
    .aria-label = Delete task
smartwindow-tasks-edit-button = Edit
smartwindow-tasks-pause-button = Pause
smartwindow-tasks-resume-button = Resume
smartwindow-tasks-check-now-button =
    .label = Check now
# Button in the create form. Pressing it fills in the task name and the
# "Notify me when" field with a suggestion, replacing what is there.
smartwindow-tasks-form-suggest-button = Write it for me
# Label of the "Write it for me" button while the suggestion is being written.
# Screen readers also announce it when the writing starts.
smartwindow-tasks-form-suggest-generating-button = Generating…
# Label of the "Write it for me" button once it has filled in the form.
# Pressing it again writes a new suggestion.
smartwindow-tasks-form-suggest-retry-button = Retry

## Dialog Headers - Titles for task alert dialogs

smartwindow-tasks-form-title = Create a task

# Note shown at the bottom of the create form indicating required fields
# The asterisk (*) marks form fields that must be filled in.
smartwindow-tasks-form-required-note = * Required

## Page Content - Strings displayed on the task alerts page

smartwindow-tasks-page-title = Tasks
smartwindow-tasks-page-create-button = Create task
smartwindow-tasks-page-description = { -smart-window-brand-name } can watch prices and content on pages you choose. You’ll get notified when it finds a match.
smartwindow-tasks-page-unavailable-title = { -smart-window-brand-name } tasks aren’t available in your region
smartwindow-tasks-page-unavailable-message = Learn more <a data-l10n-name="smart-window-link">about { -smart-window-brand-name }</a>.
smartwindow-tasks-page-blocked-title = { -smart-window-brand-name } tasks are blocked in AI controls
smartwindow-tasks-page-empty-description = Create a task to track prices or content on pages you choose. You’ll get notified when { -smart-window-brand-name } finds a match.
smartwindow-tasks-page-empty-title = Watch what matters
# Heading for the group of active tasks on the Tasks page.
smartwindow-tasks-page-group-active = Active
# Heading for the group of paused tasks on the Tasks page.
smartwindow-tasks-page-group-paused = Paused
# Shown next to a group heading.
# Variables:
#   $count (number) - The number of tasks in the group
#   $limit (number) - The maximum number of tasks the group can hold
smartwindow-tasks-page-group-count-of-limit = { $count } of { $limit }
# Shown next to a group heading. Only the number. Localizers can add
# surrounding punctuation if their locale needs it.
# Variables:
#   $count (number) - The number of tasks in the group
smartwindow-tasks-page-group-count = { $count }
# Button below a group of tasks that shows the rest of the group.
# Variables:
#   $count (number) - The number of tasks currently hidden
smartwindow-tasks-page-group-show-more =
    { $count ->
        [one] Show { $count } more
       *[other] Show { $count } more
    }
# Button below an expanded group of tasks that hides all but the first few again.
smartwindow-tasks-page-group-show-less = Show less

## Error Messages - Validation and error messages for task alert creation

# Shown under the task name field when it is left empty on submit
smartwindow-tasks-form-error-name-required = Enter a name for this task.
# Shown under the "Notify me when" field when it is left empty on submit
smartwindow-tasks-form-error-condition-required = Enter what you want to watch for.
# Shown under the page field for input that isn't a web address. A missing
# scheme is filled in with https automatically
smartwindow-tasks-form-error-invalid-url = Enter a valid URL.
smartwindow-tasks-form-error-duplicate-url = This URL has already been added.
# Shown under the page field when submitting with no pages added
smartwindow-tasks-form-error-no-pages = Add at least one page to watch.
# Variables:
#   $maxUrls (number) - Maximum number of pages allowed per task
smartwindow-tasks-form-error-max-urls = { $maxUrls ->
    [one] You can watch up to { $maxUrls } page. Delete it to add another.
   *[other] You can watch up to { $maxUrls } pages. Delete one to add another.
}
# Shown when creating or resuming a task is refused because the limit of
# active tasks has been reached. Paused tasks don’t count toward the limit.
smartwindow-tasks-error-active-limit = You’ve reached the limit of active tasks. Pause or delete one to add or resume another.
# Shown next to the "Write it for me" button when no suggestion could be written
smartwindow-tasks-form-error-suggestion-failed = Couldn’t write a suggestion. Try again.

## Accessibility - ARIA labels and accessibility text

smartwindow-tasks-show-details =
    .aria-label = Show task details
smartwindow-tasks-form-add-page =
    .aria-label = Add page

## Task Alert Display - Strings used when displaying task alert details

smartwindow-tasks-details-history = Result
smartwindow-tasks-details-history-description = Results show what { -smart-window-brand-name } found at the time of each check. Open the page to confirm.
smartwindow-tasks-details-pages = Pages to watch
# When viewing a monitor's details the user will see this string as a label for the box containing the prompt the user entered on monitor creation
smartwindow-tasks-details-condition = Notify me when

## Schedule shown on a task's details
## Variables:
##   $time (DateTime) - The time to be formatted based on locale

smartwindow-tasks-details-schedule-daily = Check daily at { DATETIME($time, timeStyle: "short") }
smartwindow-tasks-details-schedule-weekly-sunday = Check weekly on Sunday at { DATETIME($time, timeStyle: "short") }
smartwindow-tasks-details-schedule-weekly-monday = Check weekly on Monday at { DATETIME($time, timeStyle: "short") }
smartwindow-tasks-details-schedule-weekly-tuesday = Check weekly on Tuesday at { DATETIME($time, timeStyle: "short") }
smartwindow-tasks-details-schedule-weekly-wednesday = Check weekly on Wednesday at { DATETIME($time, timeStyle: "short") }
smartwindow-tasks-details-schedule-weekly-thursday = Check weekly on Thursday at { DATETIME($time, timeStyle: "short") }
smartwindow-tasks-details-schedule-weekly-friday = Check weekly on Friday at { DATETIME($time, timeStyle: "short") }
smartwindow-tasks-details-schedule-weekly-saturday = Check weekly on Saturday at { DATETIME($time, timeStyle: "short") }

## Status chip shown on a task

smartwindow-tasks-status-active = Active
smartwindow-tasks-status-paused = Paused

## AI Window Agent chat messages
## Shown in the chat conversation while the Agent sets up or manages a monitor.

# The <a data-l10n-name="tasks"> element links to the tasks page. Its text is
# the page address; keep it and the element (with its name) unchanged.
# Variables:
#   $count (number) - The maximum number of watch tasks allowed
smartwindow-tasks-chat-limit-reached =
    { $count ->
        [one] You’ve got { $count } active watch task, which is the current limit. To create a new task, go to <a data-l10n-name="tasks">about:smartwindowtasks</a> and delete one you no longer need.
       *[other] You’ve got { $count } active watch tasks, which is the current limit. To create a new task, go to <a data-l10n-name="tasks">about:smartwindowtasks</a> and delete one you no longer need.
    }

smartwindow-tasks-chat-setup = Let’s create a task to watch this page. The more detail you include about what you’re looking for, the better.

# Shown when the user runs the watch command from a page that has no address
# to watch (for example an internal page or a blank tab). The <br/> starts a
# new line on display; the line break after it is only for readability.
# Variables:
#   $command (String) - The watch command as the user types it, including the
#     leading "/". It's the first keyword from smartbar-command-watch-keywords,
#     e.g. "/watch".
smartwindow-tasks-chat-page-not-watchable =
    I can’t watch this page — watching works on regular web pages, not { -brand-short-name }’s own screens.<br/>
    Open the page you want checked and type { $command } there.

# Fallback task name, used when the watched page has no
# title, and shown in place of the name of a task saved without one.
smartwindow-tasks-chat-default-name = Page Watch

# Task confirmation shown in chat after the user creates a task to watch a page.
# The <a data-l10n-name="tasks"> element links to the tasks page. Its text is
# the page address; keep it and the element (with its name) unchanged.
# Variables:
#   $monitorName (string) - The name of the page or target being watched
#   $time (date) - The scheduled check time
smartwindow-tasks-chat-watching-daily = I’ll check { $monitorName } daily at { DATETIME($time, hour: "numeric", minute: "2-digit") }. I’ll notify you when I find content matching your task. View or edit this task anytime at <a data-l10n-name="tasks">about:smartwindowtasks</a>.

# Task confirmation shown in chat after the user creates a task to watch a page.
# The <a data-l10n-name="tasks"> element links to the tasks page. Its text is
# the page address; keep it and the element (with its name) unchanged.
# Variables:
#   $monitorName (string) - The name of the page or target being watched
#   $time (date) - The scheduled check time, on the scheduled day of the week
smartwindow-tasks-chat-watching-weekly = I’ll check { $monitorName } weekly on { DATETIME($time, weekday: "long") } at { DATETIME($time, hour: "numeric", minute: "2-digit") }. I’ll notify you when I find content matching your task. View or edit this task anytime at <a data-l10n-name="tasks">about:smartwindowtasks</a>.

# Shown in place of the card when the user deletes a task from the chat.
# Variables:
#   $monitorName (string) - The name of the page or target that was being watched
smartwindow-tasks-chat-deleted = I’ve stopped watching { $monitorName } and removed this task.

# Shown in place of the card when the user cancels creating a task from the chat.
smartwindow-tasks-chat-canceled = Canceled. Is there anything else I can assist you with?

# Change-history row on a monitor card in chat when the check did not meet the task.
smartwindow-tasks-chat-history-no-match = Checked, didn’t meet your task. Check again later.

## Alert deletion confirmation

smartwindow-tasks-delete-dialog-title = Delete this task?

smartwindow-tasks-delete-dialog-message = { -smart-window-brand-name } won’t watch these pages anymore. To stop watching temporarily, pause instead.

smartwindow-tasks-delete-dialog-confirm-button = Delete

## Used in the header to show the last check result

smartwindow-tasks-last-result-match = Match
    .title = Match
smartwindow-tasks-last-result-no-match = No match
    .title = No match

# Shown when the most recent check failed, so there is no match to report.
smartwindow-tasks-last-result-could-not-check = Couldn’t check
    .title = Couldn’t check

## Used in the history table as a simple status badge

smartwindow-tasks-history-match = Match
smartwindow-tasks-history-no-match = No match
# Shown in place of Match / No match when the check itself failed to run.
smartwindow-tasks-history-could-not-check = Couldn’t check

## Notes shown beside a Couldn’t check badge, explaining why a check failed.
## One per failure the run can produce.

smartwindow-tasks-history-error-network = { -smart-window-brand-name } couldn’t connect to this page, so nothing was compared. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-timeout = The page took too long to respond. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-budget = { -smart-window-brand-name } has reached its weekly check limit. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-rate-limit = { -smart-window-brand-name } has reached its request limit for now. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-too-large = There was too much page content to compare in one check. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-capacity = { -smart-window-brand-name } is at capacity. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-upstream-rate-limit = { -smart-window-brand-name } is temporarily handling too many requests. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-connection-blocked = { -smart-window-brand-name } temporarily blocked requests from your connection. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-request-blocked = { -smart-window-brand-name } blocked this request for security reasons. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-request = { -smart-window-brand-name } couldn’t process this request. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-service-budget = { -smart-window-brand-name } has reached its usage limit. This task will try again at its next scheduled time.

# The service rejected the user's Mozilla account sign-in. This is not about a
# sign-in prompt on the page being watched.
smartwindow-tasks-history-error-auth = { -smart-window-brand-name } needs you to sign in to your { -mozilla-account-brand-name(capitalization: "sentence") }, so nothing was compared. Once you sign in, the next check should work.

smartwindow-tasks-history-error-content-extraction = This page couldn’t be read — it may have moved or been deleted. Check the address saved on this task.

smartwindow-tasks-history-error-canceled = You stopped this check before it finished, so nothing was compared.

smartwindow-tasks-history-error-interrupted = { -brand-short-name } closed while this check was running, so nothing was compared. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-model = { -smart-window-brand-name } couldn’t reach the service that reads pages. Nothing was compared. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-prompt-load = { -smart-window-brand-name } couldn’t load the instructions for this check, so nothing was compared. This task will try again at its next scheduled time.

smartwindow-tasks-history-error-unknown = Something went wrong on our side and this check didn’t run. Nothing was compared.

## Smartbar command palette
## Slash commands shown in the smartbar when the user types "/".

# Group header for the agent task commands (for example, /watch).
smartbar-command-tasks-header = Tasks
# Comma separated list of keywords that start the watch command, which creates
# a task that watches a page for changes. The user types a keyword after "/",
# for example "/watch". Each keyword must be a single word with no spaces and
# no leading "/". The first keyword is shown in the command palette. The
# English keyword "watch" always works in addition to these, and it's fine to
# include it, for example in English locales.
smartbar-command-watch-keywords = watch
smartbar-command-watch-description = Get notified when pages change
# Footer note shown at the bottom of the command palette, hinting that more
# task command types will be added later.
smartbar-command-coming-soon = More types of tasks are coming soon
