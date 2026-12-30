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

## Research in chat
## Replies and the research card shown in the chat after the user runs the
## research command.

# Reply shown right after a research report starts, above the research card.
smartwindow-research-chat-started = I’m researching this in the background and will put what I find in a report.

# Reply shown when the user runs the research command without a topic.
# Variables:
#   $command (String) - The research command as the user types it, including
#     the leading "/". It's the first keyword from
#     smartbar-command-research-keywords, e.g. "/research".
smartwindow-research-chat-no-topic = Type what you’d like researched after { $command }.

# Reply shown when too many research reports are already running. The link
# text is the page address; keep it and the element (with its name) unchanged.
# Variables:
#   $count (number) - The maximum number of research reports that can run at once
smartwindow-research-chat-limit-reached =
    { $count ->
        [one] You’ve got { $count } research report running, which is the current limit. Try again once it finishes. You can check on it at <a data-l10n-name="tasks">about:smartwindowtasks</a>.
       *[other] You’ve got { $count } research reports running, which is the current limit. Try again once one finishes. You can check on them at <a data-l10n-name="tasks">about:smartwindowtasks</a>.
    }

# Reply shown when a research report couldn't start for any other reason.
smartwindow-research-chat-failed = The research report couldn’t start. Try again in a moment.

# Label of the action log row in the research card, shown once a report has
# started. Expanding the row lists the tab the report reads, if any.
smartwindow-research-card-started-log = Started research report

# Row in the research card's action log, above the tabs sent with the
# research request.
# Variables:
#   $count (number) - Number of tabs sent
smartwindow-research-card-tabs-log =
    { $count ->
        [1] Included this tab
       *[other] Included { $count } tabs
    }

# Shown in the research card under the action log. The link text is the page
# address; keep it and the element (with its name) unchanged.
smartwindow-research-card-tasks-note = This chat can’t change the report once it starts. To check on it, go to <a data-l10n-name="tasks">about:smartwindowtasks</a>.

## Research on the Tasks page
## The group of research reports on about:smartwindowtasks.

# Heading for the group of research reports on the Tasks page.
smartwindow-tasks-page-group-research = Research

# Under an expanded research report, next to the icons of the pages it read.
# This counts pages the research read, which can differ from the sources
# listed in the finished report.
# Variables:
#   $count (number) - The number of pages the report read
smartwindow-research-item-sources =
    { $count ->
        [one] { $count } page read
       *[other] { $count } pages read
    }

# Same as smartwindow-research-item-sources, when some of the pages read were
# the user's open tabs.
# Variables:
#   $count (number) - The number of pages the report read
#   $tabCount (number) - How many of those pages were the user's tabs
smartwindow-research-item-sources-with-tabs =
    { $count ->
        [one] { $count } page read · { $tabCount } from your tabs
       *[other] { $count } pages read · { $tabCount } from your tabs
    }

# Button that opens a finished research report.
smartwindow-research-item-open-report = Open report
# Button on a research report that is still running. Stops the research and
# deletes the report.
smartwindow-research-item-stop-and-delete = Stop and delete
# Button that deletes a research report that has stopped running.
smartwindow-research-item-delete = Delete

## Status shown under a research report's title on the Tasks page.

smartwindow-research-item-status-running = Researching
smartwindow-research-item-status-ready = Ready
# The research stopped because of an error, so there is no report.
smartwindow-research-item-status-failed = Couldn’t finish
# The research was stopped before it finished, so there is no report.
smartwindow-research-item-status-stopped = Stopped

## Bar shown at the top of the window for each research report started in it,
## updated as the report runs.
## Variables:
##   $topic (String) - Short title of what is being researched, e.g. "Havasupai gear"

smartwindow-research-notification-running = Researching your { $topic }.
smartwindow-research-notification-ready = Your { $topic } report is ready.
smartwindow-research-notification-failed = Your { $topic } report couldn’t finish.
# Link to the Tasks page, where research reports are listed.
smartwindow-research-notification-manage =
    .value = Manage in Tasks
# Stops the research and deletes the report.
smartwindow-research-notification-stop-and-delete =
    .label = Stop and delete
# Opens the finished research report.
smartwindow-research-notification-open =
    .label = Open
# Starts the research again from the beginning.
smartwindow-research-notification-try-again =
    .label = Try again

## Dialog asking to confirm Stop and delete on a running research report.

smartwindow-research-delete-dialog-title = Are you sure you want to delete this report?
smartwindow-research-delete-dialog-message = Research will stop and you’ll lose what’s been found so far.
# Button that closes the dialog and lets the research continue.
smartwindow-research-delete-dialog-cancel = Keep going
# Button that stops the research and deletes the report.
smartwindow-research-delete-dialog-confirm = Delete report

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
# Displayed instead of the message above when nothing went wrong, but a Smart
# Page can't be made from these pages.
# Variables:
#   $sourceCount (Number) - The number of pages it would be made from.
smartwindow-aitab-declined-notification =
    .heading = Can’t create this { -smart-page-brand-name }
    .message =
        { $sourceCount ->
            [1] Try a different page
           *[other] Try different pages
        }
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

## Suggestions toolbar
## Suggested next steps for the current page, shown above the webpage.

smart-actions-toolbar =
    .aria-label = Suggestions

## Whether suggestions show above the webpage, chosen from their options
## menu, the toolbar context menu and View > Toolbars.

smart-actions-visibility =
    .label = Suggestions Toolbar
    .accesskey = u
smart-actions-always-show =
    .label = Show When Available
    .accesskey = A
smart-actions-never-show =
    .label = Never Show
    .accesskey = N
# The button after the suggestions above the webpage that opens their
# options menu. It shows only an icon.
smart-actions-options =
    .aria-label = Suggestions toolbar options
    .tooltiptext = Suggestions toolbar options
# Asks for the page’s suggestions again.
smart-actions-refresh =
    .label = Reload Suggestions
    .accesskey = l
# Submenu for choosing which kinds of suggestions show.
smart-actions-customize =
    .label = Customize Suggestions
    .accesskey = z
smart-actions-customize-back =
    .label = Back to Search Results
    .accesskey = B
smart-actions-customize-chat =
    .label = Page Questions
    .accesskey = P
smart-actions-customize-smart-page =
    .label = { -smart-page-brand-name }
    .accesskey = m
smart-actions-customize-group =
    .label = Tab Groups
    .accesskey = T
smart-actions-customize-jump =
    .label = Page Sections
    .accesskey = c
smart-actions-customize-resume =
    .label = Related Past Journeys
    .accesskey = R
smart-actions-customize-search =
    .label = Searches
    .accesskey = S
smart-actions-customize-watch =
    .label = Page Watching
    .accesskey = W
# Checked, Smart Window tries features still in development, like more kinds
# of suggestions, and the suggestions options menu shows items for trying
# them out.
smart-actions-experimental =
    .label = Experimental features
    .accesskey = x

## Checkbox in Smart Window settings for showing suggestions above the
## webpage.

smart-actions-setting =
    .label = Show suggestions toolbar
    .description = Get ideas for questions to ask and searches to try on each page.

## The Show Suggestions submenu in the Smart Window sidebar’s menu, for
## choosing where suggestions show.

smart-actions-placement = Show Suggestions
# "Toolbar" is the suggestions toolbar above the webpage.
smart-actions-placement-toolbar = In Toolbar and Sidebar
smart-actions-placement-sidebar = Only in Sidebar

## Page actions that start a task watching the page for changes. Each
## -condition message fills in what the task's form watches for.
## Variables:
##   $price (String) - The page's price in the user's locale, like "$129"

smart-actions-watch-product =
    .label = Watch this product
    .tooltiptext = Create a task that checks this product for changes, like a lower price
smart-actions-watch-product-condition = The price drops
smart-actions-watch-price =
    .label = Watch for a drop below { $price }
    .tooltiptext = Create a task that checks this product for a lower price
smart-actions-watch-price-condition = The price drops below { $price }
smart-actions-watch-restock =
    .label = Tell me when it’s back
    .tooltiptext = Create a task that checks this product for when it’s back in stock
smart-actions-watch-restock-condition = It’s back in stock
# Shown when one or two sizes are sold out, and they’re at least half of them.
# Variables:
#   $sizes (String) - Those sizes, like "S or L"
smart-actions-watch-sizes =
    .label = Tell me when { $sizes } is back
    .tooltiptext = Create a task that checks this product for when these sizes are back in stock
# Shown when more than two sizes are sold out, and they’re at least half of them.
smart-actions-watch-more-sizes =
    .label = Tell me when more sizes are back
    .tooltiptext = Create a task that checks this product for when these sizes are back in stock
# Variables:
#   $sizes (String) - The sizes that are sold out, like "S or L"
smart-actions-watch-sizes-condition = Size { $sizes } is back in stock
smart-actions-watch-trip-price =
    .label = Watch for a drop below { $price }
    .tooltiptext = Create a task that checks this trip for a lower price or new dates
smart-actions-watch-trip-price-condition = The price drops below { $price } or new dates open
smart-actions-watch-stay =
    .label = Watch this stay
    .tooltiptext = Create a task that checks this place to stay for a lower price
smart-actions-watch-stay-condition = The price for these dates drops
smart-actions-watch-event =
    .label = Watch this event
    .tooltiptext = Create a task that checks this event for changes, like new dates or tickets
smart-actions-watch-event-condition = The dates, tickets or place change
smart-actions-watch-live =
    .label = Watch for updates
    .tooltiptext = Create a task that checks this story for new updates
smart-actions-watch-live-condition = There’s a new update
smart-actions-watch-profile =
    .label = Watch for new activity
    .tooltiptext = Create a task that checks this profile for new posts or projects
smart-actions-watch-profile-condition = They post or publish something new
# Variables:
#   $version (String) - The app's version as its page declares it, like "2.4.1"
smart-actions-watch-release =
    .label = Watch for a version after { $version }
    .tooltiptext = Create a task that checks this app for a new version
# Variables:
#   $version (String) - The app's version as its page declares it, like "2.4.1"
smart-actions-watch-release-condition = A version newer than { $version } is released

## Page actions that create a Smart Page.

# Variables:
#   $count (Number) - Number of open tabs about the same kind of thing, like
#   products or recipes, that the page compares, at least 2
smart-actions-compare =
    .label =
        { $count ->
           *[other] Compare { $count } similar tabs
        }
    .tooltiptext = Create a { -smart-page-brand-name } comparing your open tabs like this one
# Shown with exactly one other open tab like this one.
# Variables:
#   $name (String) - That tab's brand as its page declares it, like "Gazelle".
#   Otherwise the first word of the other product's name, like "Ultimate", or
#   its site, like "amazon.com".
smart-actions-compare-with =
    .label = Compare with { $name }
    .tooltiptext = Create a { -smart-page-brand-name } comparing this page with your { $name } tab
# Shown with exactly one other open tab like this one, when its page declares
# a price.
# Variables:
#   $name (String) - As in smart-actions-compare-with
#   $price (String) - That tab's price in the user's locale, like "$129"
smart-actions-compare-with-price =
    .label = Compare with { $name } at { $price }
    .tooltiptext = Create a { -smart-page-brand-name } comparing this page with your { $name } tab
smart-actions-smart-page-recipe =
    .label = Make a recipe { -smart-page-brand-name }
    .tooltiptext = Create a { -smart-page-brand-name } from this recipe
smart-actions-smart-page-recipe-focus = A clear version of this recipe

## The one Smart Page a page's declared details make most useful. Each -focus
## message isn't shown on the button: it's sent to the assistant as what to
## make, and can show as the page's title.
## Variables:
##   $brand (String) - A product's brand
##   $count (Number) - How many steps or stops the page lists
##   $hours (Number) - How many hours it takes, rounded to the half hour, like
##     1.5 or 2, or 0 when it's under an hour and a half
##   $minutes (Number) - Minutes the recipe says it takes
##   $org (String) - Who is hiring, like "Mozilla"
##   $os (String) - This device's platform: macosx, win or linux
##   $servings (Number) - How many the recipe serves
##   $venue (String) - Where an event happens, like "Red Rocks"

smart-actions-smart-page-cook-along =
    .label =
        { $hours ->
            [0] Cook-along: ready in { $minutes } min
           *[other] Cook-along: ready in { $hours } hours
        }
    .tooltiptext = Create a { -smart-page-brand-name } that walks you through cooking this, step by step
smart-actions-smart-page-cook-along-focus =
    { $minutes ->
       *[other] A cook-along of this recipe, one step at a time with timers, ready in { $minutes } minutes
    }
smart-actions-smart-page-scale =
    .label = Halve or double: serves { $servings }
    .tooltiptext = Create a { -smart-page-brand-name } with this recipe for fewer or more people
smart-actions-smart-page-scale-focus =
    { $servings ->
       *[other] This recipe’s amounts for half and double its { $servings } servings
    }
smart-actions-smart-page-step-by-step =
    .label =
        { $count ->
           *[other] Step by step: { $count } steps
        }
    .tooltiptext = Create a { -smart-page-brand-name } with one step at a time
smart-actions-smart-page-step-by-step-focus =
    { $count ->
       *[other] The { $count } steps, one at a time, each with what to watch out for
    }
smart-actions-smart-page-day-by-day =
    .label =
        { $count ->
           *[other] Day by day: { $count } stops
        }
    .tooltiptext = Create a { -smart-page-brand-name } with this trip’s stops, day by day
smart-actions-smart-page-day-by-day-focus =
    { $count ->
       *[other] The trip’s { $count } stops, day by day, with what to see at each
    }
smart-actions-smart-page-packing-list =
    .label = Packing list for this trip
    .tooltiptext = Create a { -smart-page-brand-name } with what to pack
smart-actions-smart-page-packing-list-focus = A packing list for this trip’s activities and places
smart-actions-smart-page-night-out =
    .label = Plan your night at { $venue }
    .tooltiptext = Create a { -smart-page-brand-name } planning this event
smart-actions-smart-page-night-out-focus = A plan for the evening at { $venue }: when to arrive, food nearby and getting home
smart-actions-smart-page-day-out =
    .label = Plan your day at { $venue }
    .tooltiptext = Create a { -smart-page-brand-name } planning this event
smart-actions-smart-page-day-out-focus = A plan for the day at { $venue }: when to arrive, food nearby and getting home
smart-actions-smart-page-interview =
    .label = Interview prep for { $org }
    .tooltiptext = Create a { -smart-page-brand-name } to prepare for this job’s interview
smart-actions-smart-page-interview-focus = Interview preparation for this role at { $org }: likely questions and what to brush up on
smart-actions-smart-page-setup =
    .label =
        { $os ->
            [macosx] Setup steps for macOS
            [win] Setup steps for Windows
           *[other] Setup steps for Linux
        }
    .tooltiptext = Create a { -smart-page-brand-name } with setup steps for this device
smart-actions-smart-page-setup-focus =
    { $os ->
        [macosx] Steps to install and set this up on macOS
        [win] Steps to install and set this up on Windows
       *[other] Steps to install and set this up on Linux
    }
smart-actions-smart-page-spec-sheet-brand =
    .label = { $brand } spec sheet
    .tooltiptext = Create a { -smart-page-brand-name } with this product’s specs
smart-actions-smart-page-spec-sheet-brand-focus = A spec sheet for this { $brand } product, with what each spec means
smart-actions-smart-page-spec-sheet =
    .label = Spec sheet
    .tooltiptext = Create a { -smart-page-brand-name } with this product’s specs
smart-actions-smart-page-spec-sheet-focus = A spec sheet for this product, with what each spec means

## Grouping the open tabs about the same kind of thing as the current page.

# Variables:
#   $name (String) - What all the tabs' pages declare, like the product line
#     "Tarmac" or the brand "Specialized"
smart-actions-group-named =
    .label = Group my { $name } tabs
    .tooltiptext = Create a tab group with this page and related tabs
smart-actions-group-recipes =
    .label = Group my recipes
    .tooltiptext = { smart-actions-group-named.tooltiptext }
smart-actions-group-trips =
    .label = Group my trips
    .tooltiptext = { smart-actions-group-named.tooltiptext }
smart-actions-group-stays =
    .label = Group my places to stay
    .tooltiptext = { smart-actions-group-named.tooltiptext }
smart-actions-group-products =
    .label = Group my products
    .tooltiptext = { smart-actions-group-named.tooltiptext }
# The group's name when the assistant gives it none.
smart-actions-group-name = Related tabs

## Page actions that move around the page or its history.

smart-actions-jump-recipe =
    .label = Jump to the recipe
    .tooltiptext = Scroll to the recipe
smart-actions-jump-steps =
    .label = Jump to the steps
    .tooltiptext = Scroll to the first step
smart-actions-back-to-results =
    .label = Back to results
    .tooltiptext = Go back to the search results this page came from
# Offered on a page that belongs to a journey, the pages someone browsed for
# one goal that Smart Window remembers, to reopen them and pick it up again.
# Variables:
#   $headline (String) - The journey's title as Smart Window's model wrote
#     it, like "Pick up your trip planning". It's shown as written, so keep
#     the variable as it is.
#   $count (Number) - How many of the journey's pages it reopens.
smart-actions-resume-journey =
    .tooltiptext =
        { $count ->
            [one] { $headline } ({ $count } page)
           *[other] { $headline } ({ $count } pages)
        }

## The page's suggested next steps from Smart Window's model. Their tooltips
## say what each does, which otherwise only its icon shows, and also describe
## it to screen readers.
## Variables:
##   $label (String) - The suggestion as Smart Window's model wrote it, shown
##     as written.

smart-actions-model-chat =
    .label = { $label }
    .tooltiptext = Ask { -smart-window-brand-name }: { $label }
smart-actions-model-jump =
    .label = { $label }
    .tooltiptext = Go to this part of the page: { $label }
smart-actions-model-search =
    .label = { $label }
    .tooltiptext = Search the web for “{ $label }”
smart-actions-model-smart-page =
    .label = { $label }
    .tooltiptext = Make a Smart Page: { $label }
smart-actions-model-watch =
    .label = { $label }
    .tooltiptext = Watch for a change: { $label }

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
# Shown instead of suggestions on a page that might be private: its title or
# web address mentions something sensitive, like a health condition, money, a
# legal matter, politics or religion, or has personal details, like an email
# address or a phone or card number. Smart Window asks about such a page only
# when this is clicked.
smart-actions-suggest-sensitive =
    .label = Show suggestions for this page
    .tooltiptext = This page might be private, so { -smart-window-brand-name } doesn’t look at it until you click
# The button shows unavailable while the service asks the browser to wait.
smart-actions-suggest-paused =
    .label = Suggestions paused for now
    .tooltiptext = { -smart-window-brand-name } will suggest next steps again soon

## Experimental items in the suggestions options menu, for trying out
## suggestions and sharing what the assistant answered. They show only
## while Experimental items is checked, and the ones that say where a
## suggestion came from or copy it only when the menu opens on a suggestion.

# Shown on an action the browser offers from what it already knows about the
# page, without sending the page anywhere.
smart-actions-menu-from-local =
    .label = Found on this device
# Shown on an action the assistant suggested after reading the page.
smart-actions-menu-from-model =
    .label = Suggested by { -smart-window-brand-name }
smart-actions-menu-copy-action =
    .label = Copy action details
    .accesskey = i
smart-actions-menu-auto-suggest =
    .label = Suggest on every page
    .accesskey = n
smart-actions-menu-local-actions =
    .label = Show actions found on this device
    .accesskey = h
# Unchecked, a suggested search opens its results in the current tab.
smart-actions-menu-search-in-tab =
    .label = Open searches in a new tab
    .accesskey = w
# Checked, a suggested question above the webpage is asked in the
# sidebar’s current conversation, and picking it again scrolls back to it.
# Unchecked, each one starts a new conversation.
smart-actions-menu-continue-chat =
    .label = Continue the sidebar conversation
    .accesskey = s
# Checked, opening the sidebar while suggestions show above the webpage
# moves their suggested questions into the sidebar’s conversation starters.
# Unchecked, they stay above the webpage and the sidebar shows them too.
smart-actions-menu-chats-to-sidebar =
    .label = Move chats to the sidebar
    .accesskey = v
# Checked, the Smart Window sidebar’s menu offers Show Suggestions, for
# choosing whether suggestions show above the webpage or only in the
# sidebar.
smart-actions-menu-sidebar-menu =
    .label = Suggestions in sidebar menu
    .accesskey = m
# Prompt settings for suggestions. Checkboxes use the untranslated
# placeholder name, such as {page_text}.
smart-actions-menu-prompt =
    .label = Prompt placeholders
    .accesskey = t
smart-actions-menu-copy-details =
    .label = Copy debugging details
    .accesskey = d
# Copies exactly what was sent to the assistant for each recent page in this
# window, including the page details it read, and what it answered, so the
# same requests can be tried again with different instructions.
smart-actions-menu-copy-prompts =
    .label = Copy prompts for evaluation
    .accesskey = p
# Leaves these experimental items and their checkbox out of the menu, while
# what they turned on, like more kinds of suggestions, keeps working.
smart-actions-menu-hide-experimental =
    .label = Hide experimental items
    .accesskey = e

## Smart Window digest create menu
## A button in the starter row that opens a menu of digests suggested from the
## user's memories. Choosing one opens the form to create that digest.

smartwindow-digest-create-menu-trigger =
    .label = Create a digest
# "memories" is a link to the settings for managing memories.
smartwindow-digest-create-menu-header = Suggestions from your <a data-l10n-name="memories-link">memories</a>
smartwindow-digest-create-menu-coming-soon = Coming soon: create a custom digest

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
