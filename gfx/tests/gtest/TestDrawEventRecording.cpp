/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <algorithm>
#include <cstdlib>
#include <functional>
#include <iterator>
#include <vector>

#include "RecordedEventImpl.h"
#include "gfxPlatform.h"
#include "gtest/gtest.h"
#include "mozilla/gfx/2D.h"
#include "mozilla/gfx/Blur.h"
#include "mozilla/gfx/DrawEventRecorder.h"
#include "mozilla/gfx/Filters.h"
#include "mozilla/gfx/InlineTranslator.h"
#include "mozilla/layers/WebRenderDrawEventRecorder.h"

using namespace mozilla;
using namespace mozilla::gfx;

static const IntSize kSize(64, 64);

static already_AddRefed<DataSourceSurface> MakeCheckerboard() {
  RefPtr<DataSourceSurface> surface = Factory::CreateDataSourceSurface(
      IntSize(8, 8), SurfaceFormat::B8G8R8A8, true);
  DataSourceSurface::ScopedMap map(surface, DataSourceSurface::WRITE);
  for (int32_t y = 0; y < 8; y++) {
    uint32_t* row =
        reinterpret_cast<uint32_t*>(map.GetData() + y * map.GetStride());
    for (int32_t x = 0; x < 8; x++) {
      row[x] = (x + y) % 2 ? 0xff00ff00 : 0x80000080;
    }
  }
  return surface.forget();
}

// Draws content that references gradient stops, surfaces and filter nodes, so
// that the recording contains object references.
static void DrawContent(DrawTarget* aDT) {
  GradientStop stops[2] = {{0.0f, DeviceColor(1.0f, 0.0f, 0.0f, 1.0f)},
                           {1.0f, DeviceColor(0.0f, 0.0f, 1.0f, 0.5f)}};
  RefPtr<GradientStops> gradientStops =
      aDT->CreateGradientStops(stops, 2, ExtendMode::CLAMP);
  aDT->FillRect(
      Rect(0, 0, 32, 32),
      LinearGradientPattern(Point(0, 0), Point(32, 32), gradientStops));
  aDT->FillRect(Rect(32, 0, 32, 32),
                RadialGradientPattern(Point(48, 16), Point(48, 16), 0.0f, 16.0f,
                                      gradientStops));

  RefPtr<DataSourceSurface> surface = MakeCheckerboard();
  aDT->FillRect(Rect(0, 32, 32, 32),
                SurfacePattern(surface, ExtendMode::REPEAT));

  RefPtr<FilterNode> blur = aDT->CreateFilter(FilterType::GAUSSIAN_BLUR);
  blur->SetAttribute(ATT_GAUSSIAN_BLUR_STD_DEVIATION, 3.0f);
  blur->SetInput(IN_GAUSSIAN_BLUR_IN, surface);
  aDT->DrawFilter(blur, Rect(0, 0, 8, 8), Point(44, 44));
}

static std::vector<char> Record(bool aDeterministic,
                                const Matrix& aTransform = Matrix(),
                                Float* aOutMaxBlur = nullptr) {
  RefPtr<DrawTarget> referenceDT = Factory::CreateDrawTarget(
      BackendType::SKIA, IntSize(1, 1), SurfaceFormat::B8G8R8A8);
  RefPtr<DrawEventRecorderMemory> recorder =
      MakeAndAddRef<DrawEventRecorderMemory>();
  if (aDeterministic) {
    recorder->UseDeterministicReferenceIds();
  }
  {
    RefPtr<DrawTarget> dt = Factory::CreateRecordingDrawTarget(
        recorder, referenceDT, IntRect(IntPoint(), kSize));
    dt->SetTransform(aTransform);
    DrawContent(dt);
  }
  if (aOutMaxBlur) {
    *aOutMaxBlur = recorder->MaxBlurStdDeviation();
  }
  return std::vector<char>(
      recorder->mOutputStream.mData,
      recorder->mOutputStream.mData + recorder->mOutputStream.mLength);
}

static std::vector<uint8_t> Replay(std::vector<char>& aRecording) {
  RefPtr<DrawTarget> dt = Factory::CreateDrawTarget(BackendType::SKIA, kSize,
                                                    SurfaceFormat::B8G8R8A8);
  InlineTranslator translator(dt);
  EXPECT_TRUE(
      translator.TranslateRecording(aRecording.data(), aRecording.size()));
  RefPtr<SourceSurface> snapshot = dt->Snapshot();
  RefPtr<DataSourceSurface> data = snapshot->GetDataSurface();
  DataSourceSurface::ScopedMap map(data, DataSourceSurface::READ);
  std::vector<uint8_t> pixels;
  for (int32_t y = 0; y < kSize.height; y++) {
    const uint8_t* row = map.GetData() + y * map.GetStride();
    pixels.insert(pixels.end(), row, row + kSize.width * 4);
  }
  return pixels;
}

TEST(Moz2D, DeterministicRecordingIsReproducible)
{
  gfxPlatform::GetPlatform();
  std::vector<char> first = Record(true);
  std::vector<char> second = Record(true);
  EXPECT_FALSE(first.empty());
  EXPECT_EQ(first, second);
}

TEST(Moz2D, DeterministicRecordingReplaysLikeRegularRecording)
{
  gfxPlatform::GetPlatform();
  std::vector<char> deterministic = Record(true);
  std::vector<char> regular = Record(false);
  std::vector<uint8_t> expected = Replay(regular);
  std::vector<uint8_t> actual = Replay(deterministic);
  bool drewSomething = false;
  for (uint8_t value : expected) {
    drewSomething |= value != 0;
  }
  EXPECT_TRUE(drewSomething);
  EXPECT_EQ(expected, actual);
}

TEST(Moz2D, RecordingTracksMaxBlurStdDeviation)
{
  gfxPlatform::GetPlatform();
  Float maxBlur = 0.0f;
  Record(false, Matrix(), &maxBlur);
  EXPECT_FLOAT_EQ(maxBlur, 3.0f);
  Record(false, Matrix::Scaling(2.0f, 0.5f), &maxBlur);
  EXPECT_FLOAT_EQ(maxBlur, 6.0f);
}

TEST(Moz2D, RecordingClampsBlurStdDeviationLikeSoftwareFilters)
{
  gfxPlatform::GetPlatform();
  RefPtr<DrawTarget> referenceDT = Factory::CreateDrawTarget(
      BackendType::SKIA, IntSize(1, 1), SurfaceFormat::B8G8R8A8);
  RefPtr<DrawEventRecorderMemory> recorder =
      MakeAndAddRef<DrawEventRecorderMemory>();
  RefPtr<DrawTarget> dt = Factory::CreateRecordingDrawTarget(
      recorder, referenceDT, IntRect(IntPoint(), kSize));
  dt->SetTransform(Matrix::Scaling(2.0f, 2.0f));
  RefPtr<DataSourceSurface> surface = MakeCheckerboard();
  RefPtr<FilterNode> blur = dt->CreateFilter(FilterType::GAUSSIAN_BLUR);
  blur->SetAttribute(ATT_GAUSSIAN_BLUR_STD_DEVIATION, 250.0f);
  blur->SetInput(IN_GAUSSIAN_BLUR_IN, surface);
  dt->DrawFilter(blur, Rect(0, 0, 8, 8), Point());
  EXPECT_FLOAT_EQ(recorder->MaxBlurStdDeviation(),
                  2.0f * GaussianBlur::kMaxSoftwareStdDeviation);
}

TEST(Moz2D, RecordingWritesZeroedPadding)
{
  static_assert(sizeof(DrawOptions) >
                sizeof(Float) + sizeof(CompositionOp) + sizeof(AntialiasMode));
  alignas(DrawOptions) unsigned char dirty[sizeof(DrawOptions)];
  alignas(DrawOptions) unsigned char clean[sizeof(DrawOptions)];
  memset(dirty, 0xAB, sizeof(dirty));
  memset(clean, 0, sizeof(clean));
  new (dirty) DrawOptions(0.5f, CompositionOp::OP_SOURCE, AntialiasMode::NONE);
  new (clean) DrawOptions(0.5f, CompositionOp::OP_SOURCE, AntialiasMode::NONE);

  MemStream dirtyStream;
  MemStream cleanStream;
  WriteElement(dirtyStream, *reinterpret_cast<DrawOptions*>(dirty));
  WriteElement(cleanStream, *reinterpret_cast<DrawOptions*>(clean));
  ASSERT_EQ(dirtyStream.mLength, cleanStream.mLength);
  EXPECT_EQ(memcmp(dirtyStream.mData, cleanStream.mData, dirtyStream.mLength),
            0);
}

TEST(Moz2D, RecordingKeepsDrawOptions)
{
  const struct {
    DrawOptions mOptions;
    size_t mSize;
  } tests[] = {
      {DrawOptions(), 1},
      {DrawOptions(1.0f, CompositionOp::OP_CLEAR, AntialiasMode::NONE), 1},
      {DrawOptions(1.0f, CompositionOp::OP_DARKEN, AntialiasMode::GRAY), 1},
      {DrawOptions(1.0f, CompositionOp::OP_LUMINOSITY, AntialiasMode::SUBPIXEL),
       1},
      {DrawOptions(0.5f), 5},
      {DrawOptions(0.0f, CompositionOp::OP_CLEAR, AntialiasMode::NONE), 5},
      {DrawOptions(0.5f, CompositionOp::OP_LUMINOSITY, AntialiasMode::DEFAULT),
       5},
  };
  for (const auto& test : tests) {
    MemStream stream;
    WriteElement(stream, test.mOptions);
    EXPECT_EQ(stream.mLength, test.mSize);
    MemReader reader(stream.mData, stream.mLength);
    DrawOptions options(0.25f, CompositionOp::OP_XOR);
    ReadElement(reader, options);
    EXPECT_TRUE(reader.good());
    EXPECT_EQ(options.mAlpha, test.mOptions.mAlpha);
    EXPECT_EQ(options.mCompositionOp, test.mOptions.mCompositionOp);
    EXPECT_EQ(options.mAntialiasMode, test.mOptions.mAntialiasMode);
  }
}

TEST(Moz2D, RecordingKeepsExactMatrices)
{
  const struct {
    Matrix mMatrix;
    size_t mSize;
  } tests[] = {
      {Matrix(), 1},
      {Matrix::Translation(3.5f, -2.0f), 9},
      {Matrix(1, 0, 0, 1, -0.0f, 0), 9},
      {Matrix::Scaling(2.0f, 2.0f), 13},
      {Matrix(-3, 0, 0, -3, 4, 5), 13},
      {Matrix::Scaling(2.0f, 0.5f), 17},
      {Matrix(1, 0, 0, 2, 4, 5), 17},
      {Matrix(0.0f, 0, 0, -0.0f, 0, 0), 17},
      {Matrix(2, 0, 0, -3, 4, 5), 17},
      {Matrix(1, -0.0f, 0, 1, 0, 0), 25},
      {Matrix(1, 2, 3, 4, 5, 6), 25},
      {Matrix(0, 1, -1, 0, 0, 0), 25},
  };
  for (const auto& test : tests) {
    MemStream stream;
    WriteElement(stream, test.mMatrix);
    EXPECT_EQ(stream.mLength, test.mSize);
    MemReader reader(stream.mData, stream.mLength);
    Matrix matrix(9, 9, 9, 9, 9, 9);
    ReadElement(reader, matrix);
    EXPECT_TRUE(reader.good());
    EXPECT_EQ(memcmp(&matrix, &test.mMatrix, sizeof(Matrix)), 0);
  }

  const char invalid[] = {5};
  MemReader reader(invalid, sizeof(invalid));
  Matrix matrix;
  ReadElement(reader, matrix);
  EXPECT_FALSE(reader.good());
}

TEST(Moz2D, RecordingKeepsStrokeOptions)
{
  const Float dashes[] = {1.0f, 2.0f, 3.0f};
  const size_t dashCount = std::size(dashes);
  const Float defaultLimit = StrokeOptions::kDefaultMiterLimit;
  const struct {
    StrokeOptions mOptions;
    size_t mSize;
  } tests[] = {
      {StrokeOptions(2.5f, JoinStyle::BEVEL, CapStyle::BUTT), 5},
      {StrokeOptions(2.5f, JoinStyle::ROUND, CapStyle::ROUND), 5},
      {StrokeOptions(2.5f, JoinStyle::MITER, CapStyle::SQUARE), 5},
      {StrokeOptions(2.5f, JoinStyle::MITER_OR_BEVEL, CapStyle::BUTT), 5},
      {StrokeOptions(2.5f, JoinStyle::MITER, CapStyle::BUTT, 4.0f), 9},
      {StrokeOptions(2.5f, JoinStyle::BEVEL, CapStyle::ROUND, defaultLimit,
                     dashCount, dashes, 0.5f),
       17 + sizeof(dashes)},
      {StrokeOptions(2.5f, JoinStyle::MITER_OR_BEVEL, CapStyle::SQUARE, 4.0f,
                     dashCount, dashes, 0.5f),
       21 + sizeof(dashes)},
  };
  for (const auto& test : tests) {
    MemStream stream;
    RecordedStrokeOptionsMixin().RecordStrokeOptions(stream, test.mOptions);
    EXPECT_EQ(stream.mLength, test.mSize);
    MemReader reader(stream.mData, stream.mLength);
    RecordedStrokeOptionsMixin storage;
    StrokeOptions options;
    storage.ReadStrokeOptions(reader, options);
    EXPECT_TRUE(reader.good());
    EXPECT_TRUE(reader.mData == reader.mEnd);
    EXPECT_EQ(options, test.mOptions);
  }
}

static std::vector<char> RecordWith(
    const std::function<void(DrawTarget*)>& aDraw) {
  RefPtr<DrawTarget> referenceDT = Factory::CreateDrawTarget(
      BackendType::SKIA, IntSize(1, 1), SurfaceFormat::B8G8R8A8);
  RefPtr<DrawEventRecorderMemory> recorder =
      MakeAndAddRef<DrawEventRecorderMemory>();
  recorder->UseDeterministicReferenceIds();
  RefPtr<DrawTarget> dt = Factory::CreateRecordingDrawTarget(
      recorder, referenceDT, IntRect(IntPoint(), kSize));
  aDraw(dt);
  return std::vector<char>(
      recorder->mOutputStream.mData,
      recorder->mOutputStream.mData + recorder->mOutputStream.mLength);
}

// Replaying a recording into another recorder gives the same bytes only if
// everything was read back exactly as it was written.
static void ExpectLossless(const std::function<void(DrawTarget*)>& aDraw) {
  std::vector<char> recording = RecordWith(aDraw);
  std::vector<char> replayed = RecordWith([&](DrawTarget* aDT) {
    InlineTranslator translator(aDT);
    EXPECT_TRUE(
        translator.TranslateRecording(recording.data(), recording.size()));
  });
  EXPECT_EQ(recording, replayed);
}

static size_t SizeOf(const std::function<void(DrawTarget*)>& aDraw) {
  return RecordWith(aDraw).size() - RecordWith([](DrawTarget*) {}).size();
}

static already_AddRefed<Path> MakePathWithAllOps(DrawTarget* aDT) {
  RefPtr<PathBuilder> builder = aDT->CreatePathBuilder();
  builder->MoveTo(Point(4, 4));
  builder->LineTo(Point(40, 6));
  builder->QuadraticBezierTo(Point(60, 20), Point(44, 40));
  builder->BezierTo(Point(40, 60), Point(20, 60), Point(10, 40));
  builder->Close();
  builder->Arc(Point(32, 32), 8.0f, 0.0f, 3.0f, false);
  builder->Arc(Point(20, 20), 6.0f, 3.0f, 0.5f, true);
  return builder->Finish();
}

TEST(Moz2D, RecordingKeepsPaths)
{
  gfxPlatform::GetPlatform();
  const ColorPattern black(DeviceColor(0, 0, 0));
  ExpectLossless([&](DrawTarget* aDT) {
    RefPtr<Path> path = MakePathWithAllOps(aDT);
    aDT->Fill(path, black);
  });

  auto fillLines = [&](DrawTarget* aDT, int32_t aLines) {
    RefPtr<PathBuilder> builder = aDT->CreatePathBuilder();
    builder->MoveTo(Point(1, 2));
    for (int32_t i = 0; i < aLines; i++) {
      builder->LineTo(Point(i, i * i));
    }
    RefPtr<Path> path = builder->Finish();
    aDT->Fill(path, black);
  };
  EXPECT_EQ(SizeOf([&](DrawTarget* aDT) { fillLines(aDT, 12); }) -
                SizeOf([&](DrawTarget* aDT) { fillLines(aDT, 2); }),
            10 * (1 + sizeof(Point)));
}

TEST(Moz2D, RecordedPathTransforms)
{
  gfxPlatform::GetPlatform();
  const Matrix transform(0.5f, 0.25f, -0.25f, 0.5f, 20.0f, 10.0f);
  auto draw = [&](bool aTransformPath) {
    std::vector<char> recording = RecordWith([&](DrawTarget* aDT) {
      RefPtr<Path> path = MakePathWithAllOps(aDT);
      if (aTransformPath) {
        // Sharing the path makes the first call copy it. The second one can
        // transform it in place.
        RefPtr<Path> shared = path;
        Path::Transform(path, Matrix::Scaling(2.0f, 2.0f));
        Path::Transform(path, Matrix::Scaling(0.5f, 0.5f) * transform);
      } else {
        aDT->SetTransform(transform);
      }
      aDT->Fill(path, ColorPattern(DeviceColor(0, 0, 0)));
    });
    return Replay(recording);
  };
  std::vector<uint8_t> expected = draw(false);
  std::vector<uint8_t> actual = draw(true);
  ASSERT_EQ(expected.size(), actual.size());
  int32_t maxDifference = 0;
  for (size_t i = 0; i < expected.size(); i++) {
    maxDifference =
        std::max(maxDifference, std::abs(int32_t(expected[i]) - actual[i]));
  }
  // Curves may be flattened slightly differently.
  EXPECT_LE(maxDifference, 8);
}

TEST(Moz2D, BlobItemsReplayInAnyOrder)
{
  gfxPlatform::GetPlatform();
  using mozilla::layers::WebRenderDrawEventRecorder;
  using mozilla::layers::WebRenderTranslator;

  const IntRect bounds(IntPoint(), kSize);
  const ColorPattern red(DeviceColor(1, 0, 0));
  const ColorPattern green(DeviceColor(0, 1, 0));
  const ColorPattern blue(DeviceColor(0, 0, 1));
  const Rect rect(0, 0, 8, 8);
  const Matrix translation = Matrix::Translation(16, 0);

  // Paints four items that don't overlap. The third one draws nothing.
  auto paint = [&](DrawTarget* aDT) {
    aDT->FillRect(rect, red);
    aDT->FlushItem(bounds);

    // The transform stays in place for the next items.
    aDT->SetTransform(translation);
    aDT->FillRect(rect, green);
    aDT->FlushItem(bounds);

    aDT->FlushItem(bounds);

    aDT->PushClipRect(Rect(0, 16, 32, 32));
    RefPtr<DrawTarget> similar =
        aDT->CreateSimilarDrawTarget(IntSize(8, 8), SurfaceFormat::B8G8R8A8);
    similar->FillRect(rect, blue);
    RefPtr<SourceSurface> snapshot = similar->Snapshot();
    aDT->DrawSurface(snapshot, Rect(0, 16, 8, 8), rect);
    aDT->PopClip();
    snapshot = nullptr;
    similar = nullptr;
    aDT->FlushItem(bounds);
  };

  RefPtr<DrawTarget> referenceDT = Factory::CreateDrawTarget(
      BackendType::SKIA, IntSize(1, 1), SurfaceFormat::B8G8R8A8);
  std::vector<size_t> ends;
  RefPtr<WebRenderDrawEventRecorder> recorder =
      MakeAndAddRef<WebRenderDrawEventRecorder>(
          [&](MemStream& aStream, std::vector<RefPtr<ScaledFont>>&) {
            ends.push_back(aStream.mLength);
          });
  RefPtr<DrawTarget> recordingDT =
      Factory::CreateRecordingDrawTarget(recorder, referenceDT, bounds);
  paint(recordingDT);
  ASSERT_EQ(ends.size(), 4u);
  EXPECT_EQ(ends[1], ends[2]);

  auto pixels = [](DrawTarget* aDT) {
    RefPtr<SourceSurface> snapshot = aDT->Snapshot();
    RefPtr<DataSourceSurface> data = snapshot->GetDataSurface();
    DataSourceSurface::ScopedMap map(data, DataSourceSurface::READ);
    std::vector<uint8_t> result;
    for (int32_t y = 0; y < kSize.height; y++) {
      const uint8_t* row = map.GetData() + y * map.GetStride();
      result.insert(result.end(), row, row + kSize.width * 4);
    }
    return result;
  };

  RefPtr<DrawTarget> expectedDT = Factory::CreateDrawTarget(
      BackendType::SKIA, kSize, SurfaceFormat::B8G8R8A8);
  paint(expectedDT);

  for (bool reverse : {false, true}) {
    RefPtr<DrawTarget> dt = Factory::CreateDrawTarget(BackendType::SKIA, kSize,
                                                      SurfaceFormat::B8G8R8A8);
    for (size_t i = 0; i < ends.size(); i++) {
      const size_t item = reverse ? ends.size() - 1 - i : i;
      const size_t begin = item ? ends[item - 1] : 0;
      WebRenderTranslator translator(dt, wr::IdNamespace{0});
      EXPECT_TRUE(translator.TranslateItem(
          recorder->mOutputStream.mData + begin, ends[item] - begin))
          << translator.GetError();
    }
    EXPECT_EQ(pixels(dt), pixels(expectedDT));
  }
}

TEST(Moz2D, BlobWithoutItems)
{
  gfxPlatform::GetPlatform();
  using mozilla::layers::WebRenderDrawEventRecorder;

  RefPtr<DrawTarget> referenceDT = Factory::CreateDrawTarget(
      BackendType::SKIA, IntSize(1, 1), SurfaceFormat::B8G8R8A8);
  RefPtr<WebRenderDrawEventRecorder> recorder =
      MakeAndAddRef<WebRenderDrawEventRecorder>(
          [](MemStream&, std::vector<RefPtr<ScaledFont>>&) {});
  RefPtr<DrawTarget> recordingDT = Factory::CreateRecordingDrawTarget(
      recorder, referenceDT, IntRect(IntPoint(), kSize));

  // The offset of the index is still written.
  EXPECT_FALSE(recorder->Finish());
  EXPECT_TRUE(recorder->mOutputStream.mValid);
  EXPECT_EQ(recorder->mOutputStream.mLength, sizeof(size_t));
}
