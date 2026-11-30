/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

var { SpreadArgs } = ExtensionCommon;

var { ExtensionError } = ExtensionUtils;

this.devtools_network = class extends ExtensionAPI {
  getAPI(context) {
    return {
      devtools: {
        network: {
          onNavigated: new EventManager({
            context,
            name: "devtools.onNavigated",
            register: fire => {
              const listener = url => {
                fire.async(url);
              };

              const promise = context.addOnNavigatedListener(listener);
              return () => {
                promise.then(() => {
                  context.removeOnNavigatedListener(listener);
                });
              };
            },
          }).api(),

          getHAR: function () {
            return context.devToolsToolbox.getHARFromNetMonitor(
              context.extension.policy
            );
          },

          onRequestFinished: new EventManager({
            context,
            name: "devtools.network.onRequestFinished",
            register: fire => {
              const listener = data => {
                fire.async(data);
              };

              const toolbox = context.devToolsToolbox;
              toolbox.addRequestFinishedListener(
                listener,
                context.extension.policy
              );

              return () => {
                toolbox.removeRequestFinishedListener(listener);
              };
            },
          }).api(),

          // The following method is used internally to allow the request API
          // piece that is running in the child process to ask the parent process
          // to fetch response content from the back-end.
          Request: {
            async getContent(requestId) {
              const response =
                await context.devToolsToolbox.fetchResponseContent(
                  requestId,
                  context.extension.policy
                );
              if (!response) {
                throw new ExtensionError("Response no longer available");
              }
              const { content } = response;
              return new SpreadArgs([content.text, content.mimeType]);
            },
          },
        },
      },
    };
  }
};
