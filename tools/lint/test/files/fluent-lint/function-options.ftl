# $count (Number) - Number of items.
number-valid = { NUMBER($count, minimumFractionDigits: 2, useGrouping: "false", style: "currency", currency: "EUR") } items
# $count (Number) - Number of items.
number-unknown = { NUMBER($count, maxFractionalUnits: 2) } items
# $count (Number) - Number of items.
number-values = { NUMBER($count, maximumFractionDigits: "2", minimumIntegerDigits: 1.5, style: "percentage", useGrouping: 0, currency: 1) }
# $date (Date) - A date.
datetime-valid = { DATETIME($date, month: "long", hour: "2-digit", hourCycle: "h23") }
# $date (Date) - A date.
datetime-invalid = { DATETIME($date, hour12: "false", month: "full", day: 2) }
# $count (Number) - Number of items.
other-function = { PLATFORM(foo: "bar") }
# $count (Number) - Number of items.
select-selector =
    { NUMBER($count, tpye: "ordinal") ->
        [one] { $count }st
       *[other] { $count }th
    }
# $count (Number) - Number of items.
nested-function = { NUMBER(NUMBER($count, tpye: "ordinal")) }
