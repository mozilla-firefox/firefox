/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

import { _lazyForTestMocking } from "chrome://global/content/ml/MLEngine.worker.mjs";

/** @type {any} */
const lazy = {};
ChromeUtils.defineESModuleGetters(
  lazy,
  {
    createFileUrl: "chrome://global/content/ml/Utils.sys.mjs",
  },
  { global: "current" }
);

// Change the getBackend to a mocked version that doesn't actually do inference
// but does initiate model downloads

/**
 * @param {any} mlEngineWorker
 * @param {any} _
 * @param {any} [options]
 */
async function getBackend(
  mlEngineWorker,
  _,
  {
    modelHubUrlTemplate,
    modelHubRootUrl,
    modelId,
    modelRevision,
    modelFile,
    engineId,
  } = {}
) {
  const url = lazy.createFileUrl({
    model: modelId,
    revision: modelRevision,
    file: modelFile,
    urlTemplate: modelHubUrlTemplate,
    rootUrl: modelHubRootUrl,
  });

  if (engineId === "given-up") {
    // Stands in for a backend that does not load without its model.
    await mlEngineWorker.getModelFile(url);
  }

  await mlEngineWorker.getModelFile(url).catch(() => {});

  if (engineId === "fails-to-load") {
    throw new Error("The backend does not start with the model it fetched");
  }

  // Download Another file using engineId as revision
  const url2 = lazy.createFileUrl({
    model: modelId,
    revision: engineId,
    file: modelFile,
    urlTemplate: modelHubUrlTemplate,
    rootUrl: modelHubRootUrl,
  });
  await mlEngineWorker.getModelFile(url2).catch(() => {});

  if (engineId === "slow-init") {
    // Stands in for a backend that takes a while to load what it downloaded.
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  return {
    run: () => {},
  };
}

/** @type {any} */ (_lazyForTestMocking).getBackend = getBackend;
