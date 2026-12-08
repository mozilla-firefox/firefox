# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Short descriptions of page load errors. In Firefox, these replace the
## generic neterror-short-desc-* messages from toolkit/neterror/netError.ftl,
## which other applications use.

browser-neterror-short-desc-redirect-loop = { -brand-short-name } has detected that the server is redirecting the request for this address in a way that will never complete.
browser-neterror-short-desc-client-socket-misconfiguration = { -brand-short-name } doesn’t know how to communicate with the server.
browser-neterror-short-desc-net-reset = The connection to the server was reset while the page was loading.
browser-neterror-short-desc-net-offline = { -brand-short-name } is currently in offline mode and can’t browse the Web.
browser-neterror-short-desc-proxy-resolve-failure = { -brand-short-name } is configured to use a proxy server that can’t be found.
browser-neterror-short-desc-proxy-connect-failure = { -brand-short-name } is configured to use a proxy server that is refusing connections.

## Short descriptions of page load errors
## Variables:
##   $url (String) - The address that could not be loaded.

browser-neterror-short-desc-file-not-found = { -brand-short-name } can’t find the file at { $url }.

## Short descriptions of page load errors
## Variables:
##   $hostname (String) - The host name of the server, e.g. "example.com".

browser-neterror-short-desc-dns-not-found = We can’t connect to the server at { $hostname }.
browser-neterror-short-desc-net-timeout = The server at { $hostname } is taking too long to respond.

## Short descriptions of page load errors
## Variables:
##   $hostAndPort (String) - The host name and port of the server, e.g. "example.com:8080".

browser-neterror-short-desc-connection-failure = { -brand-short-name } can’t establish a connection to the server at { $hostAndPort }.
browser-neterror-short-desc-net-interrupt = The connection to { $hostAndPort } was interrupted while the page was loading.

## Short descriptions of page load errors
## Variables:
##   $protocols (String) - A comma-separated list of protocols, e.g. "foo, bar".

browser-neterror-short-desc-unknown-protocol-found = { -brand-short-name } doesn’t know how to open this address, because one of the following protocols ({ $protocols }) isn’t associated with any program or is not allowed in this context.
