/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/TextEncoder.h"

#include <algorithm>

#include "js/Exception.h"
#include "js/SharedArrayBuffer.h"
#include "js/String.h"
#include "mozilla/ErrorResult.h"
#include "mozilla/Latin1.h"
#include "mozilla/Span.h"
#include "mozilla/Utf8.h"
#include "nsReadableUtils.h"

namespace mozilla::dom {

void TextEncoder::Encode(JSContext* aCx, JS::Handle<JSObject*> aObj,
                         const nsACString& aUtf8String,
                         JS::MutableHandle<JSObject*> aRetval,
                         ErrorResult& aRv) {
  JSAutoRealm ar(aCx, aObj);
  JSObject* outView = Uint8Array::Create(aCx, aUtf8String, aRv);
  if (aRv.Failed()) {
    return;
  }

  aRetval.set(outView);
}

void TextEncoder::EncodeInto(JSContext* aCx, JS::Handle<JSString*> aSrc,
                             const Uint8Array& aDst,
                             TextEncoderEncodeIntoResult& aResult,
                             OOMReporter& aError) {
  if (JS::IsArrayBufferViewShared(aDst.Obj())) {
    EncodeIntoShared(aCx, aSrc, aDst, aResult, aError);
    return;
  }
  DebugOnly<size_t> dstLength = 0;
  auto maybe = aDst.ProcessData(
      [&](const Span<uint8_t>& aData, JS::AutoCheckCannotGC&&) {
        dstLength = aData.Length();
        return JS_EncodeStringToUTF8BufferPartial(aCx, aSrc,
                                                  AsWritableChars(aData));
      });
  if (!maybe) {
    aError.ReportOOM();
    return;
  }
  size_t read;
  size_t written;
  std::tie(read, written) = *maybe;
  MOZ_ASSERT(written <= dstLength);
  aResult.mRead.Construct() = read;
  aResult.mWritten.Construct() = written;
}

/**
 * Returns tuple of number code units read and number of code units written.
 * aConvert is the concrete conversion function: either
 * ConvertUtf16toUtf8Partial or ConvertLatin1toUtf8Partial.
 */
template <typename Char>
static std::tuple<size_t, size_t> EncodeIntoSharedBuffer(
    Span<const Char> aSrc, Span<uint8_t> aDst,
    std::tuple<size_t, size_t> (*aConvert)(Span<const Char>, Span<char>)) {
  static constexpr size_t kIntermediateBufferSize = 1024;

  size_t read = 0;
  size_t written = 0;
  while (read < aSrc.Length()) {
    // Shared memory may be accessed concurrently, so the output is produced
    // into this buffer and then copied.
    char intermediate[kIntermediateBufferSize];
    Span<char> dst(intermediate,
                   std::min(sizeof(intermediate), aDst.Length() - written));
    auto [chunkRead, chunkWritten] = aConvert(aSrc.From(read), dst);
    if (!chunkRead) {
      break;
    }
    JS::MemcpySafeWhenRacy(aDst.Elements() + written, intermediate,
                           chunkWritten);
    read += chunkRead;
    written += chunkWritten;
  }
  return {read, written};
}

MOZ_NEVER_INLINE void TextEncoder::EncodeIntoShared(
    JSContext* aCx, JS::Handle<JSString*> aSrc, const Uint8Array& aDst,
    TextEncoderEncodeIntoResult& aResult, OOMReporter& aError) {
  JSLinearString* linear = JS_EnsureLinearString(aCx, aSrc);
  if (!linear) {
    JS_ClearPendingException(aCx);
    aError.ReportOOM();
    return;
  }
  auto [read, written] = aDst.ProcessData([&](const Span<uint8_t>& aData,
                                              JS::AutoCheckCannotGC&& aNoGC) {
    // `linear` is not rooted. That's OK because nothing can GC between
    // JS_EnsureLinearString and here: before taking its AutoCheckCannotGC,
    // ProcessData only pins the array's length, which just sets a flag.
    size_t length = JS::GetLinearStringLength(linear);
    if (JS::LinearStringHasLatin1Chars(linear)) {
      return EncodeIntoSharedBuffer(
          AsChars(Span(JS::GetLatin1LinearStringChars(aNoGC, linear), length)),
          aData, ConvertLatin1toUtf8Partial);
    }
    return EncodeIntoSharedBuffer(
        Span(JS::GetTwoByteLinearStringChars(aNoGC, linear), length), aData,
        ConvertUtf16toUtf8Partial);
  });
  aResult.mRead.Construct() = read;
  aResult.mWritten.Construct() = written;
}

void TextEncoder::GetEncoding(nsACString& aEncoding) {
  aEncoding.AssignLiteral("utf-8");
}

}  // namespace mozilla::dom
