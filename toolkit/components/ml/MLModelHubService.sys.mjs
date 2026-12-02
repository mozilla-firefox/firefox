/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  ModelHub: "chrome://global/content/ml/ModelHub.sys.mjs",
  MLEngineParent:
    "moz-src:///toolkit/components/ml/actors/MLEngineParent.sys.mjs",
  console: () => {
    return console.createInstance({
      maxLogLevelPref: "browser.ml.logLevel",
      logModule: "MLModelHubService",
    });
  },
});

// Thin XPCOM layer around ModelHub.sys.mjs, to be able to interact with it from
// native code.
export class MLModelHubService {
  constructor() {
    this._modelHub = null;
    this._activeDownloads = new Map();
  }

  classID = Components.ID("{e381b167-cb68-429c-9d57-35acf9054505}");
  QueryInterface = ChromeUtils.generateQI([Ci.nsIMLModelHub]);

  async _getModelHub() {
    if (!this._modelHub) {
      const MODEL_HUB_ROOT_URL = Services.prefs.getStringPref(
        "browser.ml.modelHubRootUrl"
      );
      const MODEL_HUB_URL_TEMPLATE = Services.prefs.getStringPref(
        "browser.ml.modelHubUrlTemplate"
      );
      this._modelHub = new lazy.ModelHub({
        MODEL_HUB_ROOT_URL,
        MODEL_HUB_URL_TEMPLATE,
        allowDenyList: await lazy.MLEngineParent.getAllowDenyList(),
      });
    }

    return this._modelHub;
  }

  async isModelAvailable(aEngineId, aModel, aRevision, aFilename) {
    if (!aEngineId || !aModel || !aRevision || !aFilename) {
      lazy.console.error(
        `isModelAvailable, invalid arguments: {aEngineId: ${aEngineId},
         aModel: ${aModel}, aRevision: ${aRevision}, aFilename: ${aFilename}}`
      );
      return false;
    }

    try {
      const modelHub = await this._getModelHub();

      lazy.console.debug(
        `[XPCOM] Checking actual availability for ${aEngineId}:${aModel}/${aRevision}/${aFilename}`
      );

      const isAvailable = await modelHub.isModelAvailable(aModel, aRevision, {
        file: aFilename,
      });

      lazy.console.debug(
        `[XPCOM] Model ${aEngineId}:${aModel}@${aRevision} availability: ${isAvailable}`
      );

      return isAvailable;
    } catch (error) {
      lazy.console.error(
        `[XPCOM] ERROR: Exception checking model availability for ${aEngineId}:${aModel}@${aRevision}: ${error}`
      );
      return false;
    }
  }

  async isModelInstalled(aEngineId, aModel, aRevision, aFilename) {
    if (!aEngineId || !aModel || !aRevision || !aFilename) {
      lazy.console.error(
        `isModelInstalled, invalid arguments: {aEngineId: ${aEngineId},
         aModel: ${aModel}, aRevision: ${aRevision}, aFilename: ${aFilename}}`
      );
      return false;
    }

    try {
      const modelHub = await this._getModelHub();

      lazy.console.debug(
        `[XPCOM] Checking installed status for ${aEngineId}:${aModel}/${aRevision}/${aFilename}`
      );

      const isInstalled = await modelHub.isModelInstalled(aModel, aRevision, {
        file: aFilename,
      });

      lazy.console.debug(
        `[XPCOM] Model ${aEngineId}:${aModel}@${aRevision} installed: ${isInstalled}`
      );

      return isInstalled;
    } catch (error) {
      lazy.console.error(
        `[XPCOM] ERROR: Exception checking model installed status for ${aEngineId}:${aModel}@${aRevision}: ${error}`
      );
      return false;
    }
  }

  downloadModel(
    aEngineId,
    aTaskName,
    aModel,
    aRevision,
    aFiles,
    aProgressToken,
    aProgressCallback,
    aCompletionCallback
  ) {
    lazy.console.debug(
      `MLModelHubService.downloadModel called for ${aModel}@${aRevision} with ${
        aFiles ? aFiles.length : 0
      } files`
    );

    if (!aTaskName || !aModel || !aRevision || !aFiles || aFiles.length === 0) {
      const error = "Task name, model, revision, and files must be provided";
      lazy.console.error(`Download argument validation failed: ${error}`);
      if (aCompletionCallback) {
        try {
          aCompletionCallback.onError(error);
        } catch (e) {
          lazy.console.error("Error calling completion callback:", e);
        }
      }
      return error;
    }

    const sessionId = `${Date.now()}-${Math.random()}`;
    const downloadInfo = {
      sessionId,
      engineId: aEngineId,
      taskName: aTaskName,
      model: aModel,
      revision: aRevision,
      files: Array.from(aFiles),
      progressToken: aProgressToken,
      abortController: new AbortController(),
      progressCallback: aProgressCallback,
      completionCallback: aCompletionCallback,
      downloadedFiles: new Map(),
      totalFiles: aFiles.length,
      completedFiles: 0,
    };

    this._activeDownloads.set(sessionId, downloadInfo);

    lazy.console.debug(
      `Created download session ${sessionId} for ${aModel}@${aRevision}, starting async download`
    );

    this._startDownload(downloadInfo).catch(async error => {
      lazy.console.error(`Download failed for session ${sessionId}:`, error);
      await this._recordDownload(downloadInfo);
      this._completeDownload(sessionId, false, error.message);
    });

    return sessionId;
  }

  cancelDownload(aProgressToken) {
    for (const downloadInfo of this._activeDownloads.values()) {
      if (downloadInfo.progressToken === aProgressToken) {
        lazy.console.debug(
          `Cancelling download session ${downloadInfo.sessionId}`
        );
        downloadInfo.abortController.abort();
        return;
      }
    }
  }

  async _startDownload(downloadInfo) {
    const modelHub = await this._getModelHub();
    const {
      sessionId,
      engineId,
      taskName,
      model,
      revision,
      files,
      progressCallback,
      abortController,
    } = downloadInfo;

    lazy.console.debug(
      `Starting download session ${sessionId} for model ${model}@${revision} (${
        files.length
      } files)`
    );

    let currentFileIndex = 0;
    let totalLoaded = 0;

    for (const file of files) {
      try {
        lazy.console.debug(
          `Downloading file ${currentFileIndex + 1}/${
            files.length
          }: ${file} for model ${model}/${revision}`
        );

        let lastLogTime = Date.now();
        let lastLoggedBytes = 0;
        const progressWrapper = progressCallback
          ? progressData => {
              const {
                progress,
                totalLoaded: fileTotalLoaded,
                total,
              } = progressData;

              if (progressCallback) {
                try {
                  const fileProgress = (currentFileIndex / files.length) * 100;
                  const overallProgress = Math.floor(
                    fileProgress + (progress || 0) / files.length
                  );

                  const now = Date.now();
                  if (now - lastLogTime >= 1000) {
                    const bytesDownloaded = fileTotalLoaded - lastLoggedBytes;
                    const timeDiff = (now - lastLogTime) / 1000;
                    const speed = bytesDownloaded / timeDiff;
                    const speedMBps = (speed / (1024 * 1024)).toFixed(2);

                    lazy.console.debug(
                      `Download progress - File: ${file}, Progress: ${progress.toFixed(
                        1
                      )}%, Overall: ${overallProgress}%, Loaded: ${fileTotalLoaded}/${total} bytes, Speed: ${speedMBps} MB/s`
                    );

                    lastLogTime = now;
                    lastLoggedBytes = fileTotalLoaded;
                  }

                  progressCallback.onProgress(
                    overallProgress,
                    progressData.currentLoaded || 0,
                    fileTotalLoaded || 0,
                    total || 0
                  );
                } catch (e) {
                  lazy.console.error("Error calling progress callback:", e);
                }
              }
            }
          : null;

        const [localPath, headers] = await modelHub.getModelDataAsFile({
          engineId,
          taskName,
          model,
          revision,
          file,
          progressCallback: progressWrapper,
          abortSignal: abortController.signal,
          featureId: taskName,
          sessionId,
        });

        downloadInfo.downloadedFiles.set(file, { localPath, headers });
        downloadInfo.completedFiles++;
        currentFileIndex++;

        if (headers && headers.fileSize) {
          totalLoaded += headers.fileSize;
        }

        lazy.console.debug(
          `Successfully downloaded file ${file} to ${localPath} (size: ${
            headers?.fileSize || "unknown"
          } bytes)`
        );
      } catch (error) {
        lazy.console.error(`Failed to download file ${file}:`, error);
        throw error;
      }
    }

    lazy.console.debug(
      `Download session ${sessionId} completed successfully - downloaded
       ${files.length} files, total size: ${totalLoaded} bytes`
    );
    await this._recordDownload(downloadInfo);
    this._completeDownload(sessionId, true);
  }

  /**
   * Records the model_download event of a download session that ended. Never
   * rejects.
   *
   * @param {object} downloadInfo - The session, as downloadModel creates it.
   * @param {string} downloadInfo.sessionId
   * @param {string} downloadInfo.engineId
   * @param {string} downloadInfo.taskName
   * @param {string} downloadInfo.model
   * @param {string} downloadInfo.revision
   */
  async _recordDownload({ sessionId, engineId, taskName, model, revision }) {
    try {
      const modelHub = await this._getModelHub();
      await modelHub.notifyModelDownloadComplete({
        engineId,
        model,
        revision,
        featureId: taskName,
        sessionId,
      });
    } catch (error) {
      lazy.console.error(`Failed to record download ${sessionId}:`, error);
    }
  }

  _completeDownload(sessionId, success, errorMessage = null) {
    const downloadInfo = this._activeDownloads.get(sessionId);
    if (!downloadInfo) {
      lazy.console.error(`Download session ${sessionId} not found`);
      return;
    }

    const { completionCallback, model, revision } = downloadInfo;

    lazy.console.debug(
      `Completing download session ${sessionId} for ${model}@${revision} - success: ${success}`
    );

    if (completionCallback) {
      try {
        if (success) {
          completionCallback.onSuccess(model, revision);
        } else {
          completionCallback.onError(errorMessage || "Unknown error");
        }
      } catch (e) {
        lazy.console.error("Error calling completion callback:", e);
      }
    }

    this._activeDownloads.delete(sessionId);
  }

  async getModelBlob(aEngineId, aTaskName, aModel, aRevision, aFile) {
    lazy.console.debug(
      `getModelBlob called for ${aModel}/${aRevision}/${aFile} with engine ${aEngineId} and task ${aTaskName}`
    );

    if (!aEngineId || !aTaskName || !aModel || !aRevision || !aFile) {
      lazy.console.error(
        "ERROR: Engine ID, task name, model, revision, and file must be provided"
      );
      throw new Error(
        "Engine ID, task name, model, revision, and file must be provided"
      );
    }

    try {
      const modelHub = await this._getModelHub();
      const MODEL_HUB_ROOT_URL = Services.prefs.getStringPref(
        "browser.ml.modelHubRootUrl"
      );
      const MODEL_HUB_URL_TEMPLATE = Services.prefs.getStringPref(
        "browser.ml.modelHubUrlTemplate"
      );

      const sessionId = `${aTaskName}-${Date.now()}`;
      let result;
      try {
        result = await modelHub.getModelFileAsBlob({
          engineId: aEngineId,
          taskName: aTaskName,
          model: aModel,
          revision: aRevision,
          file: aFile,
          modelHubRootUrl: MODEL_HUB_ROOT_URL,
          modelHubUrlTemplate: MODEL_HUB_URL_TEMPLATE,
          progressCallback: null,
          featureId: aTaskName,
          sessionId,
        });
      } finally {
        await this._recordDownload({
          sessionId,
          engineId: aEngineId,
          taskName: aTaskName,
          model: aModel,
          revision: aRevision,
        });
      }

      if (!result || !Array.isArray(result) || result.length < 1) {
        lazy.console.error(
          `ERROR: Invalid result from getModelFileAsBlob:`,
          result
        );
        throw new Error("Invalid result from getModelFileAsBlob");
      }

      const [blob] = result;

      if (!blob) {
        lazy.console.error("ERROR: No blob returned from getModelFileAsBlob");
        throw new Error("No blob returned");
      }

      return blob;
    } catch (error) {
      lazy.console.error(`[XPCOM] ERROR in getModelBlob:`, error, error.stack);
      throw error;
    }
  }
}
