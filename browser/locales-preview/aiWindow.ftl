# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Smart Page - A page generated from the content of the user's tabs

# The feature name. It stays here rather than in brandings.ftl until the Smart
# Page strings are exposed to localization.
-smart-page-brand-name =
    { $plural-form ->
        [true] Smart Pages
       *[false] Smart Page
    }

# Title given to a generated page when the model returns no title of its own and
# the user did not say what the page should focus on.
ai-tab-default-page-title = Generated page

# Shown in place of a generated page when it can't be displayed, for
# example because the user deleted it, the address is wrong, or it
# failed to load.
aitab-page-error-heading = This { -smart-page-brand-name } isn’t available
# Introduces the list of possible reasons the page can’t be displayed.
aitab-page-error-intro = Here’s what may have happened:
aitab-page-error-reason-deleted = <strong>The page was deleted.</strong> To create a new one, go to another tab in { -smart-window-brand-name } and ask in the sidebar.
aitab-page-error-reason-incorrect-link = <strong>The link is incorrect.</strong> Search for the page by name in the address bar.
aitab-page-error-reason-shared-link = <strong>The link was shared with you.</strong> { -smart-page-brand-name(plural-form: "true") } can’t be shared by link. Ask the sender for a PDF instead.

# Page context menu entry that builds a generated page from the current page.
main-context-menu-create-aitab =
    .label = Create { -smart-page-brand-name }
    .accesskey = C

# Tab context menu entry that builds a generated page from the tabs the menu
# was opened on.
tab-context-create-aitab =
    .label = Create { -smart-page-brand-name }

# Tab group menu entry that builds a generated page from the group's tabs.
tab-group-editor-action-create-aitab =
    .label = Create { -smart-page-brand-name }

# A rating cell in a generated table, for example "4.5 / 5". Both numbers
# arrive already formatted for the locale.
# Variables:
#   $value (String) - The item's rating.
#   $max (String) - The highest possible rating.
ai-tab-table-rating = { $value } / { $max }

## Smartbar command palette
## Slash commands shown in the smartbar when the user types "/".

# Comma separated list of keywords that start the research command, which
# researches a topic the user types after it. Follows the same rules as
# smartbar-command-watch-keywords, with "research" as the English keyword.
smartbar-command-research-keywords = research
smartbar-command-research-description = Compare options and get a report with sources

## Smart Page generated pages

# Shown above the title of a generated page that was created today.
aitab-created-today = Created today

# Shown above the title of a generated page created on an earlier date.
# Variables:
#   $date (number) - Timestamp of when the page was generated.
aitab-created-on = Created { DATETIME($date, month: "short", day: "numeric") }

# Button that re-fetches the sources a generated page was built from.
aitab-page-refresh-sources =
    .label = Refresh sources

# Replaces the refresh label while the sources are being re-fetched.
aitab-page-refreshing-sources =
    .label = Refreshing sources

# Icon-only button that deletes the generated page.
aitab-page-delete =
    .aria-label = Delete page
    .title = Delete page

aitab-page-delete-dialog-title = Delete this { -smart-page-brand-name }?
aitab-page-delete-dialog-message = This page will be permanently deleted. The sources used to create it won’t be affected.

aitab-page-delete-dialog-cancel =
    .label = Cancel

aitab-page-delete-dialog-confirm =
    .label = Delete

# Credit at the bottom of a generated page.
aitab-page-footer-brand = { -smart-window-brand-name }

smartwindow-aitab-creating = Creating your { -smart-page-brand-name }
smartwindow-aitab-updating = Updating your { -smart-page-brand-name }
smartwindow-aitab-creating-an-aitab-failed = Tried to create { -smart-page-brand-name }, but couldn’t
smartwindow-aitab-updating-an-aitab-failed =  Tried to update { -smart-page-brand-name }, but couldn’t

# "Open here" opens aitab url in the current tab
smartwindow-aitab-open-current =
    .label = Open here
# "Open in new tab" opens a new browser tab with the AITab url in it
smartwindow-aitab-open-new =
    .label = Open in new tab

# When the user asked for a Smart Page, this is displayed on the tab while
# the Smart Page is created.
smartwindow-aitab-creating-notification = Creating your page. We’ll let you know when it’s ready.
smartwindow-aitab-creating-notification-stop =
    .label = Stop
# Replaces the infobar above once the page has been created.
# Variables:
#   $title (String) - The title of the created page.
smartwindow-aitab-ready-notification = { $title } is ready
smartwindow-aitab-ready-notification-open-current =
    .label = Open in this tab
smartwindow-aitab-ready-notification-open-new =
    .label = Open in new tab
# Displayed on the tab when the Smart Page could not be created.
smartwindow-aitab-failed-notification =
    .heading = Something went wrong
    .message = Try again later
smartwindow-aitab-failed-notification-dismiss =
    .label = Dismiss

smartwindow-aitab-response-card-title = Your { -smart-page-brand-name } is ready
# Replaces the title above once the page has been deleted.
smartwindow-aitab-response-card-title-deleted = { -smart-page-brand-name } deleted
smartwindow-aitab-created-an-aitab = Created { -smart-page-brand-name }
smartwindow-aitab-updated-an-aitab = Updated { -smart-page-brand-name }
smartwindow-aitab-empty-chat-message = Want to make changes to your { -smart-page-brand-name }? Ask in the chat to add or remove content.

# Variables:
#   $tags (Number) - Number of sources used to create the AITab
smart-window-aitab-sources-count = { $tags ->
    [one] { $tags } source
   *[other] { $tags } sources
}

## "Pick up where you left off" cards for resuming browsing or chat journeys.
## A "journey" is a past browsing or chat session the user was in the middle
## of - for example, a set of tabs open toward some task, or an ongoing
## conversation - that the user can pick back up from where they left off.

# Variables:
#   $count (Number) - Number of tabs in the journey
aiwindow-resume-card-tab-count =
    { $count ->
        [one] { $count } tab
       *[other] { $count } tabs
    }
# Variables:
#   $text (String) - The journey title
aiwindow-resume-card-menu =
    .aria-label = More options for { $text }
aiwindow-resume-card-open-tabs = Open tabs
aiwindow-resume-card-snooze = Snooze until tomorrow
aiwindow-resume-card-dismiss-menu = Dismiss

## Resume section
## Toggles between showing a couple of "Pick up where you left off" resume
## cards and showing all of them.

aiwindow-resume-section-heading = Jump back in
# Variables:
#   $count (Number) - Total number of resume cards in the section
aiwindow-resume-section-show-more = Show more ({ $count })
# Variables:
#   $count (Number) - Total number of resume cards in the section
aiwindow-resume-section-show-less = Show less ({ $count })

# Shown in place of the cards when there are no journeys to suggest yet. A
# "journey" is a past browsing or chat session the user can pick back up
# from where they left off.
aiwindow-resume-section-empty-no-suggestions-heading = Nothing to suggest right now
aiwindow-resume-section-empty-no-suggestions-description = When there’s something to pick back up, you’ll see it here.
# Shown in place of the cards when the user has dismissed every suggestion.
aiwindow-resume-section-empty-all-dismissed-heading = All caught up
aiwindow-resume-section-empty-all-dismissed-description = That’s all the suggestions for now. Check back later for more.
aiwindow-resume-section-hide = Hide for now

## Clarifying question card
## A card the assistant shows to ask the user a question before it continues
## (for example, before starting a research report). The user picks one of the
## listed answers, types their own, or skips.

# Variables:
#   $current (Number) - The number of the question being shown, starting at 1
#   $total (Number) - How many questions there are in total
ai-clarifying-question-progress = Question { $current } of { $total }
# Badge on the answer the assistant suggests.
ai-clarifying-question-recommended = Recommended
# Text box where the user types their own answer instead of picking one.
ai-clarifying-question-custom-answer =
    .placeholder = Something else
    .aria-label = Something else
ai-clarifying-question-skip =
    .label = Skip
ai-clarifying-question-send =
    .label = Send
ai-clarifying-question-close =
    .title = Close questions

## Page Suggestions
## Suggested next steps for the current page, shown above the webpage.

smart-actions-toolbar =
    .aria-label = Page Suggestions

## Page actions that start a task watching the page for changes. Each
## -condition message fills in what the task's form watches for.

smart-actions-watch-live =
    .label = Watch for updates
    .tooltiptext = Create a task that checks this story for new updates
smart-actions-watch-live-condition = There’s a new update

## Page actions that create a Smart Page.

smart-actions-smart-page-recipe =
    .label = Make a recipe { -smart-page-brand-name }
    .tooltiptext = Create a { -smart-page-brand-name } from this recipe
smart-actions-smart-page-recipe-focus = A clear version of this recipe

## Page actions that move around the page.

smart-actions-jump-recipe =
    .label = Jump to the recipe
    .tooltiptext = Scroll to the recipe

## Labels and tooltips for the button asking for page suggestions, which
## changes in place as the request state changes.

smart-actions-suggest =
    .label = Suggest next steps
    .tooltiptext = Ask { -smart-window-brand-name } what to do next on this page
smart-actions-suggest-loading =
    .label = Preparing suggestions…
smart-actions-suggest-error =
    .label = Couldn’t get suggestions, try again
    .tooltiptext = Ask { -smart-window-brand-name } again
smart-actions-suggest-empty =
    .label = No suggestions for this page
    .tooltiptext = Ask { -smart-window-brand-name } again

## Smart Window digest modal
## The dialog that holds the digest form.

smartwindow-digest-modal-create =
    .aria-label = Create a digest
smartwindow-digest-modal-edit =
    .aria-label = Edit digest
smartwindow-digest-modal-close =
    .aria-label = Close

## Smart Window confirmation card
## A card asking the user to confirm an action.

smartwindow-confirmation-cancel =
    .label = Cancel

## Smart Window digest delete confirmation
## The dialog asking the user to confirm deleting a digest.

smartwindow-digest-delete-modal =
    .aria-label = Delete this digest?
smartwindow-digest-delete-heading = Delete this digest?
smartwindow-digest-delete-message = This deletes the digest’s content, stops any scheduled updates, and removes it from your new tab page.
smartwindow-digest-delete-confirm =
    .label = Delete

## Smart Window digest delete button
## The trash button shown on hover of a digest's prompt. Its
## accessible name depends on whether the digest is suggested or enabled.
## Variables:
##   $text (String) - The label of the prompt, which is the digest's title, for example "Morning News"

# For a suggested digest. Dismisses the digest and removes its prompt right away.
aiwindow-digest-dismiss =
    .aria-label = Dismiss { $text }
# For an enabled digest. Asks for confirmation before deleting the digest.
aiwindow-digest-delete =
    .aria-label = Delete { $text }

## Smart Window digest prompt menu
## Opened by right-clicking a digest's prompt. An enabled digest offers
## Edit and Delete; a suggested digest offers Dismiss, which turns it off.

smartwindow-digest-prompt-menu-edit = Edit
smartwindow-digest-prompt-menu-dismiss = Dismiss
smartwindow-digest-prompt-menu-delete = Delete

## Smart Window digest toast
## Shown after the user creates a digest. Variables:
##   $title (String) - The digest's topic, for example "Nutrition research".

smartwindow-digest-toast-created-daily =
    .heading = Daily digest created for “{ $title }”
    .message = Find it on your new tab.
smartwindow-digest-toast-created-weekly =
    .heading = Weekly digest created for “{ $title }”
    .message = Find it on your new tab.
smartwindow-digest-toast-created =
    .heading = Digest created for “{ $title }”
    .message = Find it on your new tab.
smartwindow-digest-toast-view =
    .label = View digest

## Shown when creating, editing or deleting a digest fails.

smartwindow-digest-toast-error-create =
    .heading = Couldn’t create digest
    .message = Something went wrong. Try again.
smartwindow-digest-toast-error-edit =
    .heading = Couldn’t save changes
    .message = Something went wrong. Try again.
smartwindow-digest-toast-error-delete =
    .heading = Couldn’t delete digest
    .message = Something went wrong. Try again.

# Confirmation shown below the toolbar after the user saves changes to a digest.
confirmation-hint-digest-updated = Digest updated

## Smart Window digest form
## Used to create a digest, or edit an existing one. A digest is a summary
## about a topic that is refreshed on a schedule the user sets.

smartwindow-digest-form-create-heading = Create a digest
smartwindow-digest-form-edit-heading = Edit digest
smartwindow-digest-form-create-subheading = You’ll get a summary about this topic on a schedule you set.
smartwindow-digest-form-edit-subheading = Change how this digest is set up.
# Label above the digest's topic, which is generated and can't be edited
smartwindow-digest-form-topic-label = Topic
smartwindow-digest-form-description =
    .label = What to cover
    .placeholder = Describe what you want to follow and what kind of updates matter to you.
# Info button beside the digest's topic. Opens a popup explaining where the
# digest's topic came from.
smartwindow-digest-form-memory-tooltip-trigger =
    .aria-label = Where this topic came from
# Shown in the popup opened by the info button beside the digest's topic. The
# link opens Smart Window's memory settings.
smartwindow-digest-form-memory-tooltip = This topic is based on <a data-l10n-name="memories-link">your memories</a>
smartwindow-digest-form-sources =
    .label = Preferred sources
    .placeholder = Add a website
smartwindow-digest-form-frequency =
    .label = How often to update
smartwindow-digest-form-frequency-daily =
    .label = Daily
smartwindow-digest-form-frequency-weekly =
    .label = Weekly
# The digest only updates when the user asks for it
smartwindow-digest-form-frequency-on-demand =
    .label = On demand
# Shown beside the frequency dropdown when Weekly is selected
smartwindow-digest-form-day =
    .label = Day
smartwindow-digest-form-time =
    .label = Time
smartwindow-digest-form-length =
    .label = Digest length
smartwindow-digest-form-length-standard =
    .label = Standard
smartwindow-digest-form-length-short =
    .label = Short
smartwindow-digest-form-required-note = * Required
# Note shown at the bottom of the create form indicating required fields
# The asterisk (*) marks form fields that must be filled in.
smartwindow-digest-form-cancel =
    .label = Cancel
smartwindow-digest-form-create =
    .label = Create
smartwindow-digest-form-save =
    .label = Save changes
smartwindow-digest-form-error-description = Enter what you want this digest to cover.
smartwindow-digest-form-error-url = Enter a valid website address.
