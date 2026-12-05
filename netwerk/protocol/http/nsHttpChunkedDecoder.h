/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsHttpChunkedDecoder_h_
#define nsHttpChunkedDecoder_h_

#include "mozilla/Maybe.h"
#include "nsError.h"
#include "nsString.h"
#include "nsHttpHeaderArray.h"

namespace mozilla {
namespace net {

class nsHttpChunkedDecoder {
 public:
  // Longest accepted chunk-size or trailer line, counting every byte before
  // the LF.
  static constexpr uint32_t kMaxLineLength = 16 * 1024;

  // Whether the response came through an HTTP or HTTPS proxy without CONNECT.
  // Only used for telemetry.
  enum class Connection { Direct, Proxied };

  // aRequireCRLF: reject chunked lines that are not terminated by CRLF.
  nsHttpChunkedDecoder(Connection aConnection, bool aRequireCRLF)
      : mConnection(aConnection), mRequireCRLF(aRequireCRLF) {}
  ~nsHttpChunkedDecoder() = default;

  bool ReachedEOF() { return mReachedEOF; }

  // called by the transaction to handle chunked content.
  [[nodiscard]] nsresult HandleChunkedContent(char* buf, uint32_t count,
                                              uint32_t* contentRead,
                                              uint32_t* contentRemaining);

  nsHttpHeaderArray* Trailers() { return mTrailers.get(); }

  UniquePtr<nsHttpHeaderArray> TakeTrailers() { return std::move(mTrailers); }

  // How mush data is still missing(needs to arrive) from the current chunk.
  uint32_t GetChunkRemaining() { return mChunkRemaining; }

 private:
  [[nodiscard]] nsresult ParseChunkRemaining(char* buf, uint32_t count,
                                             uint32_t* bytesConsumed);

  // Parses a chunk-size line, without its line terminator. Returns Nothing()
  // if it is malformed or the size doesn't fit in 32 bits. aStrict also
  // rejects control characters in chunk extensions.
  static Maybe<uint32_t> ParseChunkSize(const nsACString& aLine, bool aStrict);

  void RecordLineEndings();

 private:
  UniquePtr<nsHttpHeaderArray> mTrailers;
  uint32_t mChunkRemaining{0};
  nsCString mLineBuf;  // may hold a partial line
  bool mReachedEOF{false};
  bool mWaitEOF{false};
  // The current chunk-data has been read and its CRLF is expected next.
  bool mWaitChunkDataEnd{false};
  bool mSawBareLF{false};
  const Connection mConnection;
  const bool mRequireCRLF;
};

}  // namespace net
}  // namespace mozilla

#endif
