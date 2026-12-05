/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_llama_backend_h
#define mozilla_llama_backend_h

#include <functional>
#include "LlamaRuntimeLinker.h"
#include "ggml.h"
#include "ggml-backend.h"
#include "ggml-cpu.h"
#include "mozilla/dom/HWInferenceBinding.h"
#include "mozilla/Result.h"
#include "mozilla/ResultVariant.h"
#include "mozilla/UniquePtr.h"
#include "nsString.h"
#include "nsTArray.h"

namespace mozilla::llama {

struct Error {
  nsCString mMessage;
};

using ChatMessageResult = mozilla::Result<nsCString, Error>;
using ResultStatus = mozilla::Result<mozilla::Ok, Error>;

struct LlamaChatMessage {
  nsCString mRole;
  nsCString mContent;
};

struct LlamaFormatChatOptions {
  nsTArray<LlamaChatMessage> mMessages;
  // Ends the prompt with the opening of an assistant turn.
  bool mAddAssistant = true;
};

enum class LlamaChatPhase : uint8_t { Prompt, Generation };

struct LlamaChatResponse {
  nsCString mPiece;
  nsTArray<int32_t> mTokens;
  LlamaChatPhase mPhase = LlamaChatPhase::Prompt;
  bool mIsPhaseCompleted = false;
};

enum class LlamaKVCacheDtype : uint8_t {
  F32,
  F16,
  Q8_0,
  Q5_1,
  Q5_0,
  Q4_1,
  Q4_0,
};

struct LlamaContextOptions {
  // Sets llama.cpp n_batch and n_ubatch.
  uint32_t mNBatch = 512;
  uint32_t mNSeqMax = 1;
  int32_t mNThreads = 0;
  int32_t mNThreadsBatch = 0;
  // Quantized values require mFlashAttn, which llama.cpp enforces.
  LlamaKVCacheDtype mKCacheDtype = LlamaKVCacheDtype::F16;
  LlamaKVCacheDtype mVCacheDtype = LlamaKVCacheDtype::F16;
  bool mFlashAttn = false;
  bool mNoPerf = false;
  bool mSwaFull = true;
};

struct LlamaModelOptions {
  bool mUseMmap = true;
  bool mUseMlock = false;
  bool mCheckTensors = false;
  dom::HWInferencePlacement mPlacement;
  LlamaContextOptions mContext;
};

enum class LlamaSamplerType : uint8_t {
  LogitBias,
  TopK,
  TopP,
  Temperature,
  Dist,
};

struct LlamaSamplerConfig {
  LlamaSamplerType mType = LlamaSamplerType::Dist;
  int32_t mTopK = 40;
  float mTopP = 0.95f;
  // Tokens top-p always keeps.
  int32_t mMinKeep = 0;
  float mTemp = 0.80f;
  nsTArray<llama_logit_bias> mLogitBias;
  // Only the dist sampler reads this. The default lets llama.cpp choose.
  uint32_t mSeed = LLAMA_DEFAULT_SEED;
};

struct LlamaChatOptions {
  // Empty selects greedy decoding.
  nsTArray<LlamaSamplerConfig> mSamplers;
  nsCString mPrompt;
  int32_t mMaxGeneratedTokens = 512;
  bool mStopOnEndOfGenerationTokens = true;
  nsTArray<int32_t> mStopTokens;
  bool mAddBosAndEos = true;
  bool mParseSpecialTokens = true;
  int32_t mMaxCharsPerToken = 256;
  bool mRenderSpecialTokens = true;
};

ggml_type GgmlTypeFromKVCacheDtype(LlamaKVCacheDtype aDtype);

// A ggml device that initialised for real. Its strings belong to llama.cpp,
// which stays loaded until the process exits.
struct Device {
  ggml_backend_dev_t mHandle;
  // Physical id where the backend reports one, else its name.
  const char* mId;
  const char* mDescription;
  dom::HWInferenceDeviceKind mKind;
};

// The devices of this process, enumerated and probed once.
const nsTArray<Device>& Devices(const LlamaLibWrapper* aLib);

// LlamaBackend is a low-level, internal interface to the llama.cpp engine.
// It encapsulates model loading, prompt formatting, context setup, and
// token-by-token generation with streaming callbacks.
//
// This class is **not** exposed to JS or WebIDL — it's intended for internal
// orchestration only, typically via TextGenerationChild.
//
// Usage Pattern:
// 1. Construct the class using the default constructor.
// 2. Call `Reinitialize(...)` to load a model.
// 3. (Optional) Use `FormatChat(...)` to build a prompt from chat messages.
// 4. Call `Generate(...)` to start streaming token output. Each call creates
// a context for its prompt and maxGeneratedTokens.
// 5. To load another model, call `Reinitialize(...)`.
//
// At the moment, this class is not thread-safe, as it holds the context state
// `mThreadpool`, `mThreadpoolBatch` as members.
class LlamaBackend {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(LlamaBackend)

  // Default constructor. Call Reinitialize before use.
  LlamaBackend() = default;

  // Loads the model. The context is created by Generate, sized to its
  // request.
  ResultStatus Reinitialize(const LlamaModelOptions& aOptions, FILE* aFp);

  // Converts structured chat messages into a flat prompt string.
  // Useful for models expecting a plain-text prompt.
  ChatMessageResult FormatChat(const LlamaFormatChatOptions& aOptions);

  // Generates a sequence of tokens using the current model/context.
  // Calls `aTokenCallback` with each token; supports early termination via
  // `aCancelCallback`. The generation has the prompt phase followed by the
  // generation phase.  Message sent to aTokenCallback
  //  will have an identifier for each phase along with a boolean
  // indicating if the phase is completed. Note that the callbacks are called
  // synchronously. `Reinitialize` must be call at least once before calling
  // this function.
  ResultStatus Generate(
      const LlamaChatOptions& aOptions,
      std::function<ResultStatus(const LlamaChatResponse&)> aTokenCallback,
      std::function<bool()> aCancelCallback);

  // Id of the device that loaded the model.
  const nsCString& DeviceId() const { return mDevice; }
  dom::HWInferenceDeviceKind DeviceKind() const { return mDeviceKind; }

  // Cap on a generation's budget: the context the model was trained on.
  int32_t MaxGeneratedTokens() const;

  // Custom deleters for managing llama.cpp and ggml resources
  struct GgmlThreadpoolDeleter {
    void operator()(struct ggml_threadpool* aTp) const;
  };

  struct LlamaModelDeleter {
    void operator()(llama_model* aModel) const;
  };

  struct LlamaContextDeleter {
    void operator()(llama_context* aCtx) const;
  };

  struct LlamaSamplerDeleter {
    void operator()(llama_sampler* aSmpl) const;
  };

  // Smart pointer types for safe resource cleanup
  using GgmlThreadpoolUPtr =
      mozilla::UniquePtr<struct ggml_threadpool, GgmlThreadpoolDeleter>;
  using LlamaModelUPtr = mozilla::UniquePtr<llama_model, LlamaModelDeleter>;
  using LlamaContextUPtr =
      mozilla::UniquePtr<llama_context, LlamaContextDeleter>;
  using LlamaSamplerUPtr =
      mozilla::UniquePtr<llama_sampler, LlamaSamplerDeleter>;

  // sampler result alias
  using SamplerResult = mozilla::Result<LlamaSamplerUPtr, Error>;
  using ContextResult = mozilla::Result<LlamaContextUPtr, Error>;

  // Protected because RefPtr requires a non-public destructor
 protected:
  ~LlamaBackend();

 private:
  SamplerResult InitializeSampler(const nsTArray<LlamaSamplerConfig>& aSamplers,
                                  const llama_vocab* vocab);

  // Loads on the first device matching aOptions.mPlacement that takes the
  // model.
  ResultStatus LoadOnFirstDevice(const LlamaModelOptions& aOptions, FILE* aFp,
                                 llama_model_params aParams);

  ResultStatus CreateThreadpools();
  ContextResult CreateContext(int aNumContext);

  // Pointer to the dynamically loaded llama library
  LlamaLibWrapper* mLib = nullptr;

  // Holds the model data. Initialized once & reused across generation sessions.
  LlamaModelUPtr mModel;

  // Threadpool used for processing single tokens, usually during decoding.
  // Initialized with the model & reused across generation sessions.
  GgmlThreadpoolUPtr mThreadpool;

  // Used for processing multiple tokens at a time during prompt processing.
  // Initialized once & reused across generation session. This uses mThreadpool
  // if the configured number of threads are identical.
  GgmlThreadpoolUPtr mThreadpoolBatch;

  LlamaModelOptions mModelOptions;

  nsCString mDevice;
  dom::HWInferenceDeviceKind mDeviceKind = dom::HWInferenceDeviceKind::Cpu;

  // Cached model name/info string for logging (e.g. "Smollm2 360M 8k ...")
  nsCString mModelGeneralName;
};

// Alias for shared pointer type
using LlamaBackendSPtr = RefPtr<LlamaBackend>;

}  // namespace mozilla::llama

#endif
