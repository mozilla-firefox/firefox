/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/TextDecoder.h"

#include <stdint.h>

#include "js/SharedArrayBuffer.h"
#include "mozilla/Chunks.h"
#include "mozilla/Encoding.h"
#include "mozilla/Maybe.h"
#include "mozilla/ScopeExit.h"
#include "mozilla/dom/BufferSourceBinding.h"
#include "mozilla/dom/UnionTypes.h"
#include "nsContentUtils.h"

namespace mozilla::dom {

void TextDecoder::Init(const nsAString& aLabel,
                       const TextDecoderOptions& aOptions, ErrorResult& aRv) {
  // Let encoding be the result of getting an encoding from label.
  // If encoding is failure or replacement, throw a RangeError
  // (https://encoding.spec.whatwg.org/#dom-textdecoder).
  const Encoding* encoding = Encoding::ForLabelNoReplacement(aLabel);
  if (!encoding) {
    NS_ConvertUTF16toUTF8 label(aLabel);
    label.Trim(" \t\n\f\r");
    aRv.ThrowRangeError<MSG_ENCODING_NOT_SUPPORTED>(label);
    return;
  }
  InitWithEncoding(WrapNotNull(encoding), aOptions);
}

void TextDecoder::InitWithEncoding(NotNull<const Encoding*> aEncoding,
                                   const TextDecoderOptions& aOptions) {
  aEncoding->Name(mEncoding);
  // Store the flags passed via our options dictionary.
  mFatal = aOptions.mFatal;
  mIgnoreBOM = aOptions.mIgnoreBOM;

  // Create a decoder object for mEncoding.
  if (mIgnoreBOM) {
    mDecoder = aEncoding->NewDecoderWithoutBOMHandling();
  } else {
    mDecoder = aEncoding->NewDecoderWithBOMRemoval();
  }
}

void TextDecoderCommon::ResetDecoder() {
  if (mIgnoreBOM) {
    mDecoder->Encoding()->NewDecoderWithoutBOMHandlingInto(*mDecoder);
  } else {
    mDecoder->Encoding()->NewDecoderWithBOMRemovalInto(*mDecoder);
  }
}

void TextDecoderCommon::DecodeNative(Span<const uint8_t> aInput,
                                     const bool aShared, const bool aStream,
                                     nsAString& aOutDecodedString,
                                     ErrorResult& aRv) {
  aOutDecodedString.Truncate();

  // We want to reset the decoder in all cases except when we
  // reach the end of the method with `aStream` set to `true`.
  auto resetState = mozilla::MakeScopeExit([&] {
    // This reuses existing memory, so it's OK to do this even
    // when we fail on OOM.
    ResetDecoder();
  });

  CheckedInt<nsAString::size_type> needed =
      mDecoder->MaxUTF16BufferLength(aInput.Length());
  if (!needed.isValid()) {
    aRv.Throw(NS_ERROR_OUT_OF_MEMORY);
    return;
  }

  auto output = aOutDecodedString.GetMutableData(needed.value(), fallible);
  if (!output) {
    aRv.Throw(NS_ERROR_OUT_OF_MEMORY);
    return;
  }

  size_t written;
  if (aShared) {
    Maybe<size_t> sharedWritten = DecodeShared(aInput, aStream, *output);
    if (!sharedWritten) {
      aRv.ThrowTypeError<MSG_DOM_DECODING_FAILED>();
      return;
    }
    written = *sharedWritten;
  } else {
    uint32_t result;
    size_t read;
    if (mFatal) {
      std::tie(result, read, written) =
          mDecoder->DecodeToUTF16WithoutReplacement(aInput, *output, !aStream);
      if (result != kInputEmpty) {
        aRv.ThrowTypeError<MSG_DOM_DECODING_FAILED>();
        return;
      }
    } else {
      std::tie(result, read, written, std::ignore) =
          mDecoder->DecodeToUTF16(aInput, *output, !aStream);
    }
    MOZ_ASSERT(result == kInputEmpty);
    MOZ_ASSERT(read == aInput.Length());
  }
  MOZ_ASSERT(written <= aOutDecodedString.Length());

  if (!aOutDecodedString.SetLength(written, fallible)) {
    aRv.Throw(NS_ERROR_OUT_OF_MEMORY);
    return;
  }
  if (aStream) {
    resetState.release();
  }
}

MOZ_NEVER_INLINE Maybe<size_t> TextDecoderCommon::DecodeShared(
    Span<const uint8_t> aInput, const bool aStream, Span<char16_t> aOutput) {
  static constexpr size_t kIntermediateBufferSize = 1024;

  // Shared memory may be modified concurrently, so it is copied to this
  // buffer one chunk at a time before being handed to the decoder.
  uint8_t intermediate[kIntermediateBufferSize];
  size_t totalWritten = 0;

  auto decodeChunk = [&](Span<const uint8_t> aChunk, bool aLast) {
    uint32_t result;
    size_t read;
    size_t written;
    if (mFatal) {
      std::tie(result, read, written) =
          mDecoder->DecodeToUTF16WithoutReplacement(
              aChunk, aOutput.From(totalWritten), aLast);
      if (result != kInputEmpty) {
        return false;
      }
    } else {
      std::tie(result, read, written, std::ignore) =
          mDecoder->DecodeToUTF16(aChunk, aOutput.From(totalWritten), aLast);
    }
    MOZ_ASSERT(result == kInputEmpty);
    MOZ_ASSERT(read == aChunk.Length());
    totalWritten += written;
    return true;
  };

  for (Span<const uint8_t> chunk : Chunks(aInput, sizeof(intermediate))) {
    JS::MemcpySafeWhenRacy(intermediate, chunk.Elements(), chunk.Length());
    if (!decodeChunk(Span(intermediate, chunk.Length()), false)) {
      return Nothing();
    }
  }
  if (!aStream && !decodeChunk(Span<const uint8_t>(), true)) {
    return Nothing();
  }
  return Some(totalWritten);
}

template <typename T>
static bool IsShared(const T& aBuffer) {
  if (aBuffer.IsArrayBuffer()) {
    return JS::IsSharedArrayBufferObject(aBuffer.GetAsArrayBuffer().Obj());
  }
  return JS::IsArrayBufferViewShared(aBuffer.GetAsArrayBufferView().Obj());
}

template <typename T>
void TextDecoderCommon::DecodeBufferSourceImpl(const T& aInput,
                                               const bool aStream,
                                               nsAString& aOutDecodedString,
                                               ErrorResult& aRv) {
  const bool shared = IsShared(aInput);
  ProcessTypedArrays(
      aInput, [&](const Span<const uint8_t>& aData, JS::AutoCheckCannotGC&&) {
        DecodeNative(aData, shared, aStream, aOutDecodedString, aRv);
      });
}

void TextDecoderCommon::DecodeBufferSource(
    const AllowSharedBufferSource& aInput, const bool aStream,
    nsAString& aOutDecodedString, ErrorResult& aRv) {
  DecodeBufferSourceImpl(aInput, aStream, aOutDecodedString, aRv);
}

void TextDecoderCommon::DecodeBufferSource(
    const OwningAllowSharedBufferSource& aInput, const bool aStream,
    nsAString& aOutDecodedString, ErrorResult& aRv) {
  DecodeBufferSourceImpl(aInput, aStream, aOutDecodedString, aRv);
}

void TextDecoder::Decode(const Optional<AllowSharedBufferSource>& aBuffer,
                         const TextDecodeOptions& aOptions,
                         nsAString& aOutDecodedString, ErrorResult& aRv) {
  if (!aBuffer.WasPassed()) {
    DecodeNative(nullptr, false, aOptions.mStream, aOutDecodedString, aRv);
    return;
  }

  DecodeBufferSource(aBuffer.Value(), aOptions.mStream, aOutDecodedString, aRv);
}

void TextDecoderCommon::GetEncoding(nsAString& aEncoding) {
  CopyASCIItoUTF16(mEncoding, aEncoding);
  nsContentUtils::ASCIIToLower(aEncoding);
}

}  // namespace mozilla::dom
