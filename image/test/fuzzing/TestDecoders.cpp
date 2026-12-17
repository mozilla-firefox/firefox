/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <algorithm>
#include <atomic>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <numeric>
#include <vector>

#include "Common.h"
#include "FuzzingInterfaceStream.h"
#include "ImageOps.h"
#include "gtest/gtest.h"
#include "imgIContainer.h"
#include "imgITools.h"
#include "mozilla/MemoryChecking.h"
#include "mozilla/Preferences.h"
#include "mozilla/RefPtr.h"
#include "mozilla/gfx/2D.h"
#include "nsCOMPtr.h"
#include "nsComponentManagerUtils.h"
#include "nsIInputStream.h"
#include "nsIRunnable.h"
#include "nsIThread.h"
#include "nsStreamUtils.h"
#include "nsString.h"
#include "nsStringStream.h"
#include "nsThreadUtils.h"

using namespace mozilla;
using namespace mozilla::gfx;
using namespace mozilla::image;

// When MOZ_FUZZ_IMAGE_UNINIT is set, every input is decoded twice with heap
// allocations filled with a different byte pattern each time. Any difference
// in the decoded pixels means uninitialized heap memory reached the output.
static bool sDetectUninit = false;
static std::atomic<int> sMallocFillByte{-1};

#ifdef MOZ_ASAN
extern "C" int MOZ_ASAN_VISIBILITY __sanitizer_install_malloc_and_free_hooks(
    void (*aMallocHook)(const volatile void*, size_t),
    void (*aFreeHook)(const volatile void*));
extern "C" void* MOZ_ASAN_VISIBILITY __asan_region_is_poisoned(void* aBeg,
                                                               size_t aSize);

// Parsers may reserve huge buffers based on untrusted sizes and never touch
// most of them, so cap the fill to avoid committing all of that memory.
static constexpr size_t kMaxMallocFillSize = 64 * 1024 * 1024;

// ASan's own malloc fill (the malloc_fill_byte option) runs before the hook for
// malloc, new, memalign and realloc, but not for calloc. Large calloc chunks
// come straight from mmap, which ASan assumes is already zero, so it skips
// clearing them, and the hook runs after allocation. Filling those would break
// the zero guarantee, so only fill chunks that still carry the native fill.
static int sNativeFillByte = -1;

// The hooks run on every thread, so keep them out of coverage feedback.
__attribute__((no_sanitize("coverage"))) static void FillMallocHook(
    const volatile void* aPtr, size_t aSize) {
  int fill = sMallocFillByte.load(std::memory_order_relaxed);
  if (fill < 0) {
    return;
  }
  // ASan reports malloc(0) to hooks as a poisoned 1-byte block, so only fill
  // the addressable prefix.
  char* ptr = static_cast<char*>(const_cast<void*>(aPtr));
  size_t len = std::min(aSize, kMaxMallocFillSize);
  if (char* poisoned =
          static_cast<char*>(__asan_region_is_poisoned(ptr, len))) {
    len = poisoned - ptr;
  }
  if (len == 0 || static_cast<uint8_t>(*ptr) != sNativeFillByte) {
    return;
  }
  memset(ptr, fill, len);
}

__attribute__((no_sanitize("coverage"))) static void NoopFreeHook(
    const volatile void*) {}

// Returns the first byte of a fresh malloc of aSize, which is ASan's native
// malloc fill if that option is active, or -1 if the allocation failed.
static int ReadNativeFillByte(size_t aSize) {
  volatile uint8_t* p = static_cast<volatile uint8_t*>(malloc(aSize));
  int value = p ? int(p[0]) : -1;
  free(const_cast<uint8_t*>(p));
  return value;
}

// Checks that the hook fills malloc'd memory but leaves calloc'd memory zero,
// for a small and a large allocation.
static bool HookRespectsCalloc() {
  const uint8_t kProbeFill = sNativeFillByte == 0x5A ? 0xA5 : 0x5A;
  bool ok = true;
  sMallocFillByte = kProbeFill;
  for (size_t size : {size_t(16), size_t(8 * 1024 * 1024)}) {
    volatile uint8_t* m = static_cast<volatile uint8_t*>(malloc(size));
    volatile uint8_t* c = static_cast<volatile uint8_t*>(calloc(size, 1));
    ok = ok && m && c && m[0] == kProbeFill && c[0] == 0 && c[size - 1] == 0;
    free(const_cast<uint8_t*>(m));
    free(const_cast<uint8_t*>(c));
  }
  sMallocFillByte = -1;
  return ok;
}

// Sanitizer hooks must be installed before other threads start.
static void __attribute__((constructor)) InstallUninitDetectionHooks() {
  if (!getenv("MOZ_FUZZ_IMAGE_UNINIT")) {
    return;
  }
  // The hook tells malloc from calloc by ASan's native malloc fill, so small
  // and large mallocs must both carry the same non-zero fill byte.
  int small = ReadNativeFillByte(16);
  int large = ReadNativeFillByte(8 * 1024 * 1024);
  if (small <= 0 || small != large) {
    fprintf(stderr,
            "MOZ_FUZZ_IMAGE_UNINIT needs ASan's malloc_fill_byte to be "
            "non-zero and max_malloc_fill_size to be non-zero; got first "
            "bytes %d (small malloc) and %d (large malloc).\n",
            small, large);
    return;
  }
  sNativeFillByte = small;
  if (!__sanitizer_install_malloc_and_free_hooks(FillMallocHook,
                                                 NoopFreeHook)) {
    return;
  }
  if (!HookRespectsCalloc()) {
    fprintf(stderr,
            "MOZ_FUZZ_IMAGE_UNINIT self-test failed: the malloc hook must "
            "fill malloc but not calloc.\n");
    return;
  }
  sDetectUninit = true;
}
#endif

// Prevents x being optimized away if it has no side-effects.
// If optimized away, tools like ASan wouldn't be able to detect
// faulty memory accesses.
#define DUMMY_IF(x) \
  if (x) {          \
    volatile int v; \
    v = 0;          \
    (void)v;        \
  }

class DecodeToSurfaceRunnableFuzzing : public Runnable {
 public:
  DecodeToSurfaceRunnableFuzzing(RefPtr<SourceSurface>& aSurface,
                                 nsIInputStream* aInputStream,
                                 const char* mimeType)
      : mozilla::Runnable("DecodeToSurfaceRunnableFuzzing"),
        mSurface(aSurface),
        mInputStream(aInputStream),
        mMimeType(mimeType) {}

  NS_IMETHOD Run() override {
    Go();
    return NS_OK;
  }

  void Go() {
    mSurface = ImageOps::DecodeToSurface(mInputStream.forget(), mMimeType,
                                         imgIContainer::DECODE_FLAGS_DEFAULT);
    if (!mSurface) return;

    if (mSurface->GetType() == SurfaceType::DATA) {
      if (mSurface->GetFormat() == SurfaceFormat::OS_RGBX ||
          mSurface->GetFormat() == SurfaceFormat::OS_RGBA) {
        DUMMY_IF(IntSize(1, 1) == mSurface->GetSize());
        DUMMY_IF(IsSolidColor(mSurface, BGRAColor::Green(), 1));
      }
    }
  }

 private:
  RefPtr<SourceSurface>& mSurface;
  nsCOMPtr<nsIInputStream> mInputStream;
  nsAutoCString mMimeType;
};

static RefPtr<SourceSurface> DecodeOffMainThread(
    nsCOMPtr<nsIInputStream> inputStream, const char* mimeType) {
  nsCOMPtr<nsIThread> thread;
  nsresult rv =
      NS_NewNamedThread("Decoder Test", getter_AddRefs(thread), nullptr);
  MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

  // We run the DecodeToSurface tests off-main-thread to ensure that
  // DecodeToSurface doesn't require any other main-thread-only code.
  RefPtr<SourceSurface> surface;
  nsCOMPtr<nsIRunnable> runnable =
      new DecodeToSurfaceRunnableFuzzing(surface, inputStream, mimeType);
  NS_DispatchAndSpinEventLoopUntilComplete("RunDecodeToSurfaceFuzzing"_ns,
                                           thread, runnable.forget());

  thread->Shutdown();
  return surface;
}

struct DecodedImage {
  bool mValid = false;
  IntSize mSize;
  SurfaceFormat mFormat = SurfaceFormat::UNKNOWN;
  std::vector<uint8_t> mPixels;

  bool operator==(const DecodedImage&) const = default;
};

static DecodedImage DecodeWithMallocFill(const nsACString& aData,
                                         const char* aMimeType, uint8_t aFill) {
  nsCOMPtr<nsIInputStream> stream;
  MOZ_RELEASE_ASSERT(
      NS_SUCCEEDED(NS_NewCStringInputStream(getter_AddRefs(stream), aData)));

  sMallocFillByte = aFill;
  RefPtr<SourceSurface> surface = DecodeOffMainThread(stream, aMimeType);
  sMallocFillByte = -1;

  DecodedImage result;
  if (!surface) {
    return result;
  }
  RefPtr<DataSourceSurface> data = surface->GetDataSurface();
  if (!data) {
    return result;
  }
  DataSourceSurface::ScopedMap map(data, DataSourceSurface::READ);
  if (!map.IsMapped()) {
    return result;
  }
  result.mValid = true;
  result.mSize = data->GetSize();
  result.mFormat = data->GetFormat();
  size_t rowBytes = size_t(result.mSize.width) * BytesPerPixel(result.mFormat);
  result.mPixels.resize(rowBytes * result.mSize.height);
  for (int32_t y = 0; y < result.mSize.height; ++y) {
    memcpy(result.mPixels.data() + y * rowBytes,
           map.GetData() + size_t(y) * map.GetStride(), rowBytes);
  }
  return result;
}

static void ReportUninit(const DecodedImage& aA, const DecodedImage& aB) {
  fprintf(stderr,
          "Decoded output depends on uninitialized heap memory:\n"
          "  pass A: valid=%d size=%dx%d format=%d\n"
          "  pass B: valid=%d size=%dx%d format=%d\n",
          aA.mValid, aA.mSize.width, aA.mSize.height, int(aA.mFormat),
          aB.mValid, aB.mSize.width, aB.mSize.height, int(aB.mFormat));
  if (aA.mPixels.size() == aB.mPixels.size()) {
    auto [diffA, diffB] =
        std::mismatch(aA.mPixels.begin(), aA.mPixels.end(), aB.mPixels.begin());
    if (diffA != aA.mPixels.end()) {
      size_t i = diffA - aA.mPixels.begin();
      size_t bpp = BytesPerPixel(aA.mFormat);
      size_t rowBytes = size_t(aA.mSize.width) * bpp;
      size_t diffs = std::inner_product(aA.mPixels.begin(), aA.mPixels.end(),
                                        aB.mPixels.begin(), size_t(0),
                                        std::plus<>(), std::not_equal_to<>());
      fprintf(stderr,
              "  first diff at x=%zu y=%zu byte=%zu: %02x vs %02x\n"
              "  %zu of %zu bytes differ\n",
              (i % rowBytes) / bpp, i / rowBytes, i % bpp, *diffA, *diffB,
              diffs, aA.mPixels.size());
    }
  }
  MOZ_CRASH("Image decoder used uninitialized heap memory");
}

static int RunDecodeToSurfaceFuzzing(nsCOMPtr<nsIInputStream> inputStream,
                                     const char* mimeType) {
  uint64_t len;
  inputStream->Available(&len);
  if (len <= 0) {
    return 0;
  }

  // Ensure CMS state is initialized on the main thread.
  gfxPlatform::GetCMSMode();

  if (sDetectUninit) {
    nsAutoCString data;
    MOZ_RELEASE_ASSERT(
        NS_SUCCEEDED(NS_ConsumeStream(inputStream, UINT32_MAX, data)));
    DecodedImage a = DecodeWithMallocFill(data, mimeType, 0xA5);
    DecodedImage b = DecodeWithMallocFill(data, mimeType, 0x5A);
    if (a != b) {
      ReportUninit(a, b);
    }
    return 0;
  }

  // The returned SourceSurface is released here, on the main thread.
  DecodeOffMainThread(inputStream, mimeType);
  return 0;
}

static int RunDecodeToSurfaceFuzzingJPEG(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/jpeg");
}

static int RunDecodeToSurfaceFuzzingGIF(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/gif");
}

static int RunDecodeToSurfaceFuzzingICO(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/ico");
}

static int RunDecodeToSurfaceFuzzingBMP(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/bmp");
}

static int RunDecodeToSurfaceFuzzingPNG(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/png");
}

static int RunDecodeToSurfaceFuzzingWebP(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/webp");
}

static int RunDecodeToSurfaceFuzzingAVIF(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/avif");
}

#ifdef MOZ_JXL
static int RunDecodeToSurfaceFuzzingJXL(nsCOMPtr<nsIInputStream> inputStream) {
  return RunDecodeToSurfaceFuzzing(inputStream, "image/jxl");
}
#endif

int FuzzingInitImage(int* argc, char*** argv) {
  if (getenv("MOZ_FUZZ_IMAGE_UNINIT") && !sDetectUninit) {
    std::cerr
        << "MOZ_FUZZ_IMAGE_UNINIT is unavailable: it requires an ASan build "
           "with working malloc fill"
        << std::endl;
    return 1;
  }

  Preferences::SetInt("image.mem.max_legal_imgframe_size_kb", 65536);
#ifdef MOZ_JXL
  Preferences::SetBool("image.jxl.enabled", true);
#endif

  nsCOMPtr<imgITools> imgTools =
      do_CreateInstance("@mozilla.org/image/tools;1");
  if (imgTools == nullptr) {
    std::cerr << "Initializing image tools failed" << std::endl;
    return 1;
  }

  return 0;
}

MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingJPEG,
                             ImageJPEG);

MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingGIF,
                             ImageGIF);

MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingICO,
                             ImageICO);

MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingBMP,
                             ImageBMP);

MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingPNG,
                             ImagePNG);

MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingWebP,
                             ImageWebP);

MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingAVIF,
                             ImageAVIF);

#ifdef MOZ_JXL
MOZ_FUZZING_INTERFACE_STREAM(FuzzingInitImage, RunDecodeToSurfaceFuzzingJXL,
                             ImageJXL);
#endif
