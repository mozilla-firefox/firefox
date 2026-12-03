/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef SECURITY_SANDBOX_SANDBOXBROKER_H_
#define SECURITY_SANDBOX_SANDBOXBROKER_H_

#include <stdint.h>
#include <windows.h>

#include "mozilla/Result.h"
#include "mozilla/ipc/EnvironmentMap.h"
#include "mozilla/ipc/LaunchError.h"
#include "mozilla/ipc/UtilityProcessSandboxing.h"
#include "nsCOMPtr.h"
#include "nsISupportsImpl.h"
#include "nsXULAppAPI.h"

namespace sandbox {
class BrokerServices;
class TargetPolicy;
}  // namespace sandbox

namespace mozilla {

enum GMPSandboxKind { Default, Widevine, Clearkey, Fake };

class SandboxBroker {
 public:
  SandboxBroker();

  static void Initialize(sandbox::BrokerServices* aBrokerServices,
                         const nsAString& aBinDir);

  static void EnsureLpacPermsissionsOnDir(const nsString& aDir);

  // Allows the MediaFoundation CDM process to use aDir as its store. Returns
  // false if that could not be done.
  static bool EnsureMFCDMDataPermissionsOnDir(const nsString& aDir);

  // Gets the temporary directory of the MediaFoundation CDM process when it
  // runs in its AppContainer. Returns false if that directory is not known.
  static bool GetMFCDMAppContainerTempDir(nsAString& aPath);

  /**
   * Caches directory service paths for use in policy rules. This should be
   * called once, on the main thread, after the profile has been set.
   */
  static void CacheGeckoDirs();

  Result<Ok, mozilla::ipc::LaunchError> LaunchApp(
      const wchar_t* aPath, const wchar_t* aArguments,
      base::EnvironmentMap& aEnvironment, GeckoProcessType aProcessType,
      const bool aEnableLogging, const IMAGE_THUNK_DATA* aCachedNtdllThunk,
      void** aProcessHandle);
  ~SandboxBroker();

  // Security levels for different types of processes
  void SetSecurityLevelForContentProcess(int32_t aSandboxLevel,
                                         bool aIsFileProcess);

  void SetSecurityLevelForGPUProcess(int32_t aSandboxLevel);
  bool SetSecurityLevelForRDDProcess();

  bool SetSecurityLevelForGMPlugin(GMPSandboxKind aGMPSandboxKind);
  bool SetSecurityLevelForUtilityProcess(mozilla::ipc::SandboxingKind aSandbox);

  // File system permissions
  bool AllowReadFile(wchar_t const* file);

  // Allow the child to load DLLs from network locations, for example a GMP in
  // a profile on a network share.
  void AllowRemoteImageLoads() { mAllowRemoteImageLoads = true; }

  /**
   * Share a HANDLE with the child process. The HANDLE will be made available
   * in the child process at the memory address
   * |reinterpret_cast<uintptr_t>(aHandle)|. It is the caller's responsibility
   * to communicate this address to the child.
   */
  void AddHandleToShare(HANDLE aHandle);

  bool IsWin32kLockedDown();

  // Set up dummy interceptions via the broker, so we can log calls.
  void ApplyLoggingConfig();

 private:
  static bool sRunningFromNetworkDrive;
  std::unique_ptr<sandbox::TargetPolicy> mPolicy;
  const char* mSandboxKindLabel = "unknown";
  bool mAllowRemoteImageLoads = false;
};

}  // namespace mozilla

#endif
