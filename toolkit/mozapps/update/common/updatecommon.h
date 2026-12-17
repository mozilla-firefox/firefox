/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef UPDATECOMMON_H
#define UPDATECOMMON_H

#include "updatedefines.h"
#include <stdint.h>
#include <stdio.h>
#include <time.h>
#include "mozilla/Attributes.h"

class UpdateLog {
 public:
  static UpdateLog& GetPrimaryLog() {
    static UpdateLog primaryLog;
    return primaryLog;
  }

  void Init(NS_tchar* logFilePath);
  void Finish();
  void Flush();
  void Printf(const char* fmt, ...) MOZ_FORMAT_PRINTF(2, 3);
  void WarnPrintf(const char* fmt, ...) MOZ_FORMAT_PRINTF(2, 3);

  ~UpdateLog() { Finish(); }

 protected:
  UpdateLog() = default;
  void PrintTimestampPrefix();

  FILE* logFP = nullptr;
  NS_tchar mDstFilePath[MAXPATHLEN];
};

bool IsValidFullPath(NS_tchar* fullPath);
bool IsProgramFilesPath(NS_tchar* fullPath);
FILE* CreateAndOpenFile(NS_tchar* logFilePath, bool binary);
void LogToOS(const NS_tchar* message);

enum class WaitPidType { Wait, Stage, Replace };

/**
 * Parses the updater's wait-pid argument. Only the forms that
 * nsUpdateDriver.cpp sends are accepted: "-1" to stage an update, "<pid>" to
 * wait for that process before updating, and "<pid>/replace" to replace the
 * installation with a staged update.
 *
 * @param  aArg  The wait-pid argument.
 * @param  aType Set to the type of request.
 * @param  aPid  Set to the process id, or -1 when staging.
 * @return true if the argument has one of the accepted forms.
 */
bool ParseWaitPidArg(const NS_tchar* aArg, WaitPidType* aType, int64_t* aPid);

bool EnvHasValue(const char* name);

#define LOG_WARN(args) UpdateLog::GetPrimaryLog().WarnPrintf args
#define LOG(args) UpdateLog::GetPrimaryLog().Printf args
#define LogInit(FILEPATH_) UpdateLog::GetPrimaryLog().Init(FILEPATH_)
#define LogFinish() UpdateLog::GetPrimaryLog().Finish()
#define LogFlush() UpdateLog::GetPrimaryLog().Flush()

#endif
