/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// HttpLog.h should generally be included first
#include "nsHttpChunkedDecoder.h"

#include <string.h>

#include <algorithm>

#include "HttpLog.h"
#include "mozilla/ScopeExit.h"
#include "mozilla/TextUtils.h"
#include "mozilla/glean/NetwerkProtocolHttpMetrics.h"

namespace mozilla {
namespace net {

//-----------------------------------------------------------------------------
// nsHttpChunkedDecoder <public>
//-----------------------------------------------------------------------------

nsresult nsHttpChunkedDecoder::HandleChunkedContent(
    char* buf, uint32_t count, uint32_t* contentRead,
    uint32_t* contentRemaining) {
  LOG(("nsHttpChunkedDecoder::HandleChunkedContent [count=%u]\n", count));

  *contentRead = 0;

  // from RFC 9112 section 7.1, the chunked transfer coding is defined as:
  //
  //   chunked-body   = *chunk
  //                    last-chunk
  //                    trailer-section
  //                    CRLF
  //
  //   chunk          = chunk-size [ chunk-ext ] CRLF
  //                    chunk-data CRLF
  //   chunk-size     = 1*HEXDIG
  //   last-chunk     = 1*("0") [ chunk-ext ] CRLF
  //
  //   chunk-data     = 1*OCTET ; a sequence of chunk-size octets
  //
  //   chunk-ext      = *( BWS ";" BWS chunk-ext-name
  //                       [ BWS "=" BWS chunk-ext-val ] )
  //   chunk-ext-name = token
  //   chunk-ext-val  = token / quoted-string
  //
  //   trailer-section = *( field-line CRLF )
  //
  // The chunk-size field is a string of hex digits indicating the size of the
  // chunk-data in octets. The chunked transfer coding is complete when a chunk
  // with a chunk-size of zero is received, possibly followed by a trailer
  // section, and finally terminated by an empty line.

  while (count) {
    if (mChunkRemaining) {
      uint32_t amt = std::min(mChunkRemaining, count);

      count -= amt;
      mChunkRemaining -= amt;

      *contentRead += amt;
      buf += amt;
    } else if (mReachedEOF) {
      break;  // done
    } else {
      uint32_t bytesConsumed = 0;

      nsresult rv = ParseChunkRemaining(buf, count, &bytesConsumed);
      if (NS_FAILED(rv)) return rv;

      count -= bytesConsumed;

      if (count) {
        // shift buf by bytesConsumed
        memmove(buf, buf + bytesConsumed, count);
      }
    }
  }

  *contentRemaining = count;
  return NS_OK;
}

//-----------------------------------------------------------------------------
// nsHttpChunkedDecoder <private>
//-----------------------------------------------------------------------------

nsresult nsHttpChunkedDecoder::ParseChunkRemaining(char* buf, uint32_t count,
                                                   uint32_t* bytesConsumed) {
  MOZ_ASSERT(mChunkRemaining == 0, "chunk remaining should be zero");
  MOZ_ASSERT(count, "unexpected");

  *bytesConsumed = 0;

  char* p = static_cast<char*>(memchr(buf, '\n', count));
  uint32_t lineLen = p ? p - buf : count;  // line length, excluding the LF
  MOZ_ASSERT(mLineBuf.Length() <= kMaxLineLength);
  if (lineLen > kMaxLineLength - mLineBuf.Length()) {
    LOG(("chunked line too long; rejecting\n"));
    mLineBuf.Truncate();
    return NS_ERROR_UNEXPECTED;
  }

  if (!p) {
    // save the partial line - including any trailing CR, which we can only
    // interpret once we know whether a LF follows it - and wait for more data
    *bytesConsumed = count;
    mLineBuf.Append(buf, count);
    return NS_OK;
  }

  *bytesConsumed = lineLen + 1;  // length + newline

  // the line is parsed in place, unless mLineBuf holds the start of it
  auto clearLineBuf = MakeScopeExit([&] { mLineBuf.Truncate(); });
  nsDependentCSubstring line(buf, lineLen);
  if (!mLineBuf.IsEmpty()) {
    mLineBuf.Append(buf, lineLen);
    line.Rebind(mLineBuf.BeginReading(), mLineBuf.Length());
  }

  // RFC 9112 section 7.1 requires every chunked-framing line to end with CRLF.
  if (!line.IsEmpty() && line.Last() == '\r') {
    line.Rebind(line.BeginReading(), line.Length() - 1);
  } else {
    if (!mSawBareLF) {
      mSawBareLF = true;
      RecordLineEndings();
    }
    if (mRequireCRLF) {
      LOG(("chunked line not terminated by CRLF; rejecting\n"));
      return NS_ERROR_UNEXPECTED;
    }
  }

  // NUL is illegal in a chunk-size or trailer field line (RFC 9110 section
  // 5.5).
  if (line.FindChar('\0') != kNotFound) {
    LOG(("chunked line contains embedded NUL; rejecting\n"));
    return NS_ERROR_UNEXPECTED;
  }

  // RFC 9112 section 2.2 allows treating a bare CR as invalid.
  if (mRequireCRLF && line.FindChar('\r') != kNotFound) {
    LOG(("chunked line contains bare CR; rejecting\n"));
    return NS_ERROR_UNEXPECTED;
  }

  if (mWaitEOF) {
    if (!line.IsEmpty()) {
      if (LOG_ENABLED()) {
        nsAutoCString sanitized;
        LOG(("got trailer: %s\n",
             PromiseFlatCString(SanitizeHeaderLineForLog(line, sanitized))
                 .get()));
      }
      // allocate a header array for the trailers on demand
      if (!mTrailers) {
        mTrailers = std::make_unique<nsHttpHeaderArray>();
      }

      nsHttpAtom hdr;
      nsAutoCString headerNameOriginal;
      nsAutoCString val;
      if (NS_SUCCEEDED(mTrailers->ParseHeaderLine(line, &hdr,
                                                  &headerNameOriginal, &val))) {
        if (hdr == nsHttp::Server_Timing) {
          (void)mTrailers->SetHeaderFromNet(hdr, headerNameOriginal, val, true);
        }
      }
    } else {
      mWaitEOF = false;
      mReachedEOF = true;
      LOG(("reached end of chunked-body\n"));
      if (!mSawBareLF) {
        RecordLineEndings();
      }
    }
  } else if (mWaitChunkDataEnd) {
    if (!line.IsEmpty()) {
      LOG(("chunk-data not followed by a line terminator; rejecting\n"));
      return NS_ERROR_UNEXPECTED;
    }
    mWaitChunkDataEnd = false;
  } else {
    Maybe<uint32_t> size = ParseChunkSize(line, mRequireCRLF);
    if (!size) {
      LOG(("failed parsing chunk-size line [%s]\n",
           PromiseFlatCString(line).get()));
      return NS_ERROR_UNEXPECTED;
    }
    mChunkRemaining = *size;

    // we've discovered the last chunk
    if (mChunkRemaining == 0) {
      mWaitEOF = true;
    } else {
      mWaitChunkDataEnd = true;
    }
  }

  return NS_OK;
}

// Counts the response once: when the first bare LF is found, or at the end of
// the chunked body if there was none.
void nsHttpChunkedDecoder::RecordLineEndings() {
  bool proxied = mConnection == Connection::Proxied;
  nsLiteralCString label =
      proxied ? (mSawBareLF ? "proxied_bare_lf"_ns : "proxied_crlf"_ns)
              : (mSawBareLF ? "direct_bare_lf"_ns : "direct_crlf"_ns);
  glean::networking::http_chunked_line_endings.Get(label).Add(1);
}

// static
Maybe<uint32_t> nsHttpChunkedDecoder::ParseChunkSize(const nsACString& aLine,
                                                     bool aStrict) {
  // Chunk extensions are ignored, but in strict mode they may not contain
  // control characters other than HTAB.
  int32_t semicolon = aLine.FindChar(';');
  if (aStrict && semicolon != kNotFound) {
    for (char c : Span(aLine).From(semicolon + 1)) {
      if ((uint8_t(c) < 0x20 && c != '\t') || c == 0x7f) {
        return Nothing();
      }
    }
  }
  // Whitespace may follow the hex digits, but not precede them.
  nsDependentCSubstring size(
      aLine, 0, semicolon == kNotFound ? aLine.Length() : uint32_t(semicolon));
  while (!size.IsEmpty() && (size.Last() == ' ' || size.Last() == '\t')) {
    size.Rebind(size.BeginReading(), size.Length() - 1);
  }
  if (size.IsEmpty()) {
    return Nothing();
  }

  uint64_t value = 0;
  for (char c : Span(size)) {
    if (!IsAsciiHexDigit(c)) {
      return Nothing();
    }
    value = (value << 4) | AsciiAlphanumericToNumber(c);
    if (value > UINT32_MAX) {
      return Nothing();
    }
  }
  return Some(uint32_t(value));
}

}  // namespace net
}  // namespace mozilla
