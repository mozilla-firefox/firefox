/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "COLRFonts.h"
#include "gfxFontUtils.h"
#include "gfxPlatform.h"
#include "gtest/gtest.h"
#include "mozilla/gfx/DrawEventRecorder.h"

#ifdef MOZ_WIDGET_GTK
#  include "FontPaletteCache.h"
#  include "ScaledFontFontconfig.h"
#  include "UnscaledFontFreeType.h"
#  include "gfxFcPlatformFontList.h"
#  include "harfbuzz/hb-ot.h"
#  include "mozilla/ScopeExit.h"
#endif

using namespace mozilla;
using namespace mozilla::gfx;

namespace {

// Supply outlines without depending on an installed font. Like ScaledFontBase,
// GetPathForGlyphs returns a path for the requested destination backend.
class COLRTestFont final : public ScaledFont {
 public:
  COLRTestFont() : ScaledFont(nullptr) {}

  FontType GetType() const override { return FontType::UNKNOWN; }
  Float GetSize() const override { return 100.0f; }

  already_AddRefed<Path> GetPathForGlyphs(const GlyphBuffer& aBuffer,
                                          const DrawTarget* aTarget) override {
    RefPtr<PathBuilder> builder = aTarget->CreatePathBuilder();
    CopyGlyphsToBuilder(aBuffer, builder);
    return builder->Finish();
  }

  void CopyGlyphsToBuilder(const GlyphBuffer& aBuffer, PathBuilder* aBuilder,
                           const Matrix* aTransformHint = nullptr) override {
    for (uint32_t i = 0; i < aBuffer.mNumGlyphs; ++i) {
      const Glyph& glyph = aBuffer.mGlyphs[i];
      Point p = glyph.mPosition;
      switch (glyph.mIndex) {
        case 1:
          aBuilder->MoveTo(p);
          aBuilder->QuadraticBezierTo(p + Point(50, 100), p + Point(100, 0));
          break;
        case 2:
          aBuilder->MoveTo(p);
          aBuilder->BezierTo(p + Point(0, 120), p + Point(100, 120),
                             p + Point(100, 0));
          break;
        case 3:
          aBuilder->MoveTo(p + Point(-10, -20));
          aBuilder->LineTo(p + Point(10, -20));
          aBuilder->LineTo(p + Point(10, 10));
          aBuilder->LineTo(p + Point(-10, 10));
          break;
        default:
          continue;
      }
      aBuilder->Close();
    }
  }
};

// Three outline glyphs, a composite containing translated/referenced/layered
// glyphs, and a glyph with an explicit clip box. Offsets in comments are from
// the start of the corresponding OpenType table.
// clang-format off
const uint8_t kCOLR[] = {
    // COLRv1 header: BaseGlyphList at 34, LayerList at 150, ClipList at 129.
    0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 34, 0, 0, 0, 150, 0, 0, 0, 129, 0, 0, 0, 0, 0, 0, 0, 0,
    // BaseGlyphList (34).
    0, 0, 0, 5,
    0, 1, 0, 0, 0, 34,
    0, 2, 0, 0, 0, 45,
    0, 3, 0, 0, 0, 56,
    0, 4, 0, 0, 0, 67,
    0, 5, 0, 0, 0, 92,
    // PaintGlyph + PaintSolid (68, 79, 90).
    10, 0, 0, 6, 0, 1, 2, 0, 0, 0x40, 0,
    10, 0, 0, 6, 0, 2, 2, 0, 0, 0x40, 0,
    10, 0, 0, 6, 0, 3, 2, 0, 0, 0x40, 0,
    // PaintComposite, SRC_OVER (101).
    32, 0, 0, 8, 3, 0, 0, 19,
    // PaintTranslate + PaintColrGlyph: glyph 1, translated (200, 40) (109).
    14, 0, 0, 8, 0, 200, 0, 40, 11, 0, 1,
    // PaintColrLayers (120).
    1, 2, 0, 0, 0, 0,
    // PaintColrGlyph: glyph 1 (126).
    11, 0, 1,
    // ClipList and ClipBox: glyph 5, (-5, -10) to (50, 80) (129).
    1, 0, 0, 0, 1, 0, 5, 0, 5, 0, 0, 12,
    1, 0xff, 0xfb, 0xff, 0xf6, 0, 50, 0, 80,
    // LayerList and two PaintColrGlyph records (150).
    0, 0, 0, 2, 0, 0, 0, 12, 0, 0, 0, 15,
    11, 0, 2, 11, 0, 3,
};
// clang-format on

const uint8_t kCPAL[] = {0, 0, 0,  1, 0, 1, 0, 1, 0,
                         0, 0, 14, 0, 0, 0, 0, 0, 255};

}  // namespace

TEST(COLRFonts, BoundsMatchDrawTargetBackend)
{
  gfxPlatform::GetPlatform();
  gfxFontUtils::AutoHBBlob colr(
      hb_blob_create(reinterpret_cast<const char*>(kCOLR), sizeof(kCOLR),
                     HB_MEMORY_MODE_READONLY, nullptr, nullptr));
  gfxFontUtils::AutoHBBlob cpal(
      hb_blob_create(reinterpret_cast<const char*>(kCPAL), sizeof(kCPAL),
                     HB_MEMORY_MODE_READONLY, nullptr, nullptr));
  ASSERT_TRUE(COLRFonts::ValidateColorGlyphs(colr, cpal));

  RefPtr<ScaledFont> font = MakeRefPtr<COLRTestFont>();
  RefPtr<DrawTarget> skia = Factory::CreateDrawTarget(
      BackendType::SKIA, IntSize(1, 1), SurfaceFormat::B8G8R8A8);
  ASSERT_TRUE(skia);
  RefPtr<DrawEventRecorderMemory> recorder =
      MakeRefPtr<DrawEventRecorderMemory>();
  RefPtr<DrawTarget> recording =
      Factory::CreateRecordingDrawTarget(recorder, skia, IntRect(0, 0, 1, 1));
  ASSERT_TRUE(recording);
  RefPtr<DrawTarget> targets[] = {
      recording, skia,
      Factory::CreateDrawTarget(BackendType::CAIRO, IntSize(1, 1),
                                SurfaceFormat::B8G8R8A8),
      recording, skia};

  // Skia (also used for recordings) reports control-point bounds for curves.
  const Rect expectedSkia[] = {
      Rect(0, 0, 100, 100),      // Quadratic: control-point bounds, not tight.
      Rect(0, 0, 100, 120),      // Cubic: likewise.
      Rect(-10, -20, 20, 30),    // Straight lines are unchanged.
      Rect(-10, -40, 310, 160),  // Composite, transform, layers and references.
      Rect(-5, -80, 55, 90),     // Explicit clip overrides the outline.
      Rect(),                    // No COLRv1 glyph.
  };
  // Cairo reports tight bounds for curves.
  const Rect expectedCairo[] = {
      Rect(0, 0, 100, 50),       // Quadratic: tight.
      Rect(0, 0, 100, 90),       // Cubic: tight.
      Rect(-10, -20, 20, 30),    // Straight lines are unchanged.
      Rect(-10, -40, 310, 130),  // Composite, transform, layers and references.
      Rect(-5, -80, 55, 90),     // Explicit clip overrides the outline.
      Rect(),                    // No COLRv1 glyph.
  };
  static_assert(std::size(expectedSkia) == std::size(expectedCairo));
  for (auto& target : targets) {
    ASSERT_TRUE(target);
    SCOPED_TRACE(int(target->GetBackendType()));
    const Rect* expected = target->GetBackendType() == BackendType::CAIRO
                               ? expectedCairo
                               : expectedSkia;
    for (const Matrix& transform :
         {Matrix(), Matrix(2, 0.5, -0.25, 0.5, 13, 17)}) {
      target->SetTransform(transform);
      for (uint32_t i = 0; i < std::size(expectedSkia); ++i) {
        SCOPED_TRACE(i + 1);
        // Each call computes fresh bounds, as happens after glyph-extents
        // eviction. Alternating destinations must not leak between backends.
        EXPECT_EQ(expected[i],
                  COLRFonts::GetColorGlyphBounds(colr, hb_font_get_empty(),
                                                 i + 1, target, font, 1.0f));
      }
      EXPECT_TRUE(transform.ExactlyEquals(target->GetTransform()));
    }
  }
}

#ifdef MOZ_WIDGET_GTK
TEST(COLRFonts, NativeBoundsAndSyntheticBoldComposite)
{
  gfxPlatform::GetPlatform();
  gfxFontUtils::AutoHBBlob blob(hb_blob_create_from_file("CAhem.ttf"));
  ASSERT_GT(hb_blob_get_length(blob), 0u);
  hb_face_t* face = hb_face_create(blob, 0);
  hb_font_t* hbFont = hb_font_create(face);
  auto cleanup = MakeScopeExit([&] {
    hb_font_destroy(hbFont);
    hb_face_destroy(face);
  });
  hb_ot_font_set_funcs(hbFont);
  gfxFontUtils::AutoHBBlob colr(
      hb_face_reference_table(face, HB_TAG('C', 'O', 'L', 'R')));
  gfxFontUtils::AutoHBBlob cpal(
      hb_face_reference_table(face, HB_TAG('C', 'P', 'A', 'L')));
  ASSERT_TRUE(COLRFonts::ValidateColorGlyphs(colr, cpal));
  uint32_t glyph;
  ASSERT_TRUE(hb_font_get_nominal_glyph(hbFont, 'g', &glyph));
  const auto* graph = COLRFonts::GetGlyphPaintGraph(colr, glyph);
  ASSERT_TRUE(graph);
  auto palette = COLRFonts::CreateColorPalette(face, nullptr, nullptr, ""_ns);

  RefPtr<UnscaledFontFontconfig> unscaled =
      MakeRefPtr<UnscaledFontFontconfig>("CAhem.ttf");
  RefPtr<SharedFTFace> ftFace = unscaled->InitFace();
  ASSERT_TRUE(ftFace);
  const IntSize size(450, 450);
  RefPtr<DrawTarget> cairo = Factory::CreateDrawTarget(BackendType::CAIRO, size,
                                                       SurfaceFormat::B8G8R8A8);
  RefPtr<DrawTarget> skia = Factory::CreateDrawTarget(BackendType::SKIA, size,
                                                      SurfaceFormat::B8G8R8A8);
  ASSERT_TRUE(cairo);
  ASSERT_TRUE(skia);
  RefPtr<DrawEventRecorderMemory> recorder =
      MakeRefPtr<DrawEventRecorderMemory>();
  RefPtr<DrawTarget> recording = Factory::CreateRecordingDrawTarget(
      recorder, skia, IntRect(IntPoint(), size));
  ASSERT_TRUE(recording);

  for (bool bold : {false, true}) {
    SCOPED_TRACE(bold);
    FcPattern* pattern = FcPatternCreate();
    ASSERT_TRUE(pattern);
    // Match an unhinted printer font, including the supported synthesis option.
    FcPatternAddBool(pattern, "gfx.printing", FcTrue);
    FcPatternAddBool(pattern, FC_ANTIALIAS, FcTrue);
    FcPatternAddBool(pattern, FC_EMBOLDEN, bold);
    RefPtr<ScaledFont> font = MakeRefPtr<ScaledFontFontconfig>(
        do_AddRef(ftFace), pattern, unscaled, 300.0f);
    FcPatternDestroy(pattern);
    float f2p = font->GetSize() / hb_face_get_upem(face);
    Rect expectedSkia =
        COLRFonts::GetColorGlyphBounds(colr, hbFont, glyph, skia, font, f2p);
    ASSERT_FALSE(expectedSkia.IsEmpty());
    Rect expectedCairo =
        COLRFonts::GetColorGlyphBounds(colr, hbFont, glyph, cairo, font, f2p);
    ASSERT_FALSE(expectedCairo.IsEmpty());
    // A real Cairo font can depend on the target transform. Metric queries
    // must not inherit that dependency, even with synthesis enabled or a
    // singular target transform, nor leak results between backends.
    for (auto& target : {recording, cairo, skia, recording}) {
      SCOPED_TRACE(int(target->GetBackendType()));
      const Rect& expected = target->GetBackendType() == BackendType::CAIRO
                                 ? expectedCairo
                                 : expectedSkia;
      for (const Matrix& transform :
           {Matrix(), Matrix(2, 0.5, -0.25, 0.5, 13, 17),
            Matrix::Scaling(0, 0)}) {
        target->SetTransform(transform);
        EXPECT_EQ(expected, COLRFonts::GetColorGlyphBounds(colr, hbFont, glyph,
                                                           target, font, f2p));
        EXPECT_TRUE(transform.ExactlyEquals(target->GetTransform()));
      }
      target->SetTransform(Matrix());
    }

    // At sizes over 256px, COLRv1 painting can go directly to Cairo, without
    // the Skia raster cache. CAhem's 'g' composites two transformed square
    // outlines with no clip box. Its temporary surfaces must include Cairo's
    // synthetic bold, whose extent differs from Skia's synthesis.
    cairo->ClearRect(Rect(Point(), Size(size)));
    ASSERT_TRUE(COLRFonts::PaintGlyphGraph(
        colr, hbFont, graph, cairo, nullptr, font, DrawOptions(),
        Point(60, 300), sRGBColor(0, 0, 0, 1), &palette, glyph, f2p));
    RefPtr<SourceSurface> snapshot = cairo->Snapshot();
    ASSERT_TRUE(snapshot);
    RefPtr<DataSourceSurface> data = snapshot->GetDataSurface();
    ASSERT_TRUE(data);
    DataSourceSurface::ScopedMap map(data, DataSourceSurface::READ);
    ASSERT_TRUE(map.IsMapped());
    auto alpha = [&](int x, int y) {
      return map.GetData()[y * map.GetStride() + 4 * x + 3];
    };
    EXPECT_EQ(alpha(160, 100), 255);  // Interior of the upper-left square.
    EXPECT_EQ(alpha(250, 250), 255);  // Interior of the lower-right square.
    EXPECT_EQ(alpha(160, 55), bold ? 255 : 0);   // Beyond the unbolded top.
    EXPECT_EQ(alpha(365, 250), bold ? 255 : 0);  // Beyond the unbolded right.
  }
}

namespace {

// Exercise gfxFont's actual cache allocation and placement, while selecting
// native raster options explicitly rather than relying on installed defaults.
class COLRRasterTestFont final : public gfxFont {
 public:
  COLRRasterTestFont(gfxFontEntry* aEntry, const gfxFontStyle* aStyle,
                     ScaledFont* aScaledFont)
      : gfxFont(aScaledFont->GetUnscaledFont(), aEntry, aStyle),
        mScaledFont(aScaledFont) {
    mFUnitsConvFactor = aStyle->size / aEntry->UnitsPerEm();
  }

  FontType GetType() const override { return FONT_TYPE_FONTCONFIG; }
  already_AddRefed<ScaledFont> GetScaledFont(
      const TextRunDrawParams&) override {
    return do_AddRef(mScaledFont);
  }

  using gfxFont::RenderColorGlyph;

  bool HasCachedGlyph(uint32_t aGlyph, const sRGBColor& aCurrentColor) {
    AutoReadLock lock(mLock);
    return mColorGlyphCache && mColorGlyphCache->mCache.has(aGlyph);
  }

 private:
  const Metrics& GetHorizontalMetrics() const override { return mMetrics; }
  Metrics mMetrics{};
  RefPtr<ScaledFont> mScaledFont;
};

}  // namespace

TEST(COLRFonts, RasterCacheContainsAntialiasedInk)
{
  gfxPlatform::GetPlatform();
  RefPtr<FcPattern> pattern = dont_AddRef(FcPatternCreate());
  ASSERT_TRUE(pattern);
  FcPatternAddString(pattern, FC_FILE,
                     reinterpret_cast<const FcChar8*>("CAhem.ttf"));
  RefPtr<gfxFontconfigFontEntry> entry =
      MakeRefPtr<gfxFontconfigFontEntry>("CAhem"_ns, pattern, true);
  ASSERT_TRUE(entry->TryGetColorGlyphs());
  auto face = entry->GetHBFace();
  ASSERT_TRUE(face);
  hb_font_t* hbFont = hb_font_create(face);
  auto cleanup = MakeScopeExit([&] { hb_font_destroy(hbFont); });
  hb_ot_font_set_funcs(hbFont);
  auto* colr = entry->GetCOLR();
  RefPtr<FontPalette> palette = MakeRefPtr<FontPalette>(
      COLRFonts::CreateColorPalette(face, nullptr, nullptr, ""_ns));

  RefPtr<UnscaledFontFontconfig> unscaled =
      MakeRefPtr<UnscaledFontFontconfig>("CAhem.ttf");
  RefPtr<SharedFTFace> ftFace = unscaled->InitFace();
  ASSERT_TRUE(ftFace);
  const IntSize size(450, 450);
  const Point origin(60, 330);
  RefPtr<DrawTarget> uncropped = Factory::CreateDrawTarget(
      BackendType::SKIA, size * 2, SurfaceFormat::B8G8R8A8);
  ASSERT_TRUE(uncropped);
  uncropped->SetTransform(Matrix::Scaling(2, 2));
  FcPatternAddBool(pattern, FC_ANTIALIAS, FcTrue);

  for (bool printing : {false, true}) {
    SCOPED_TRACE(printing);
    FcPatternDel(pattern, "gfx.printing");
    FcPatternAddBool(pattern, "gfx.printing", printing);
    for (bool bold : {false, true}) {
      SCOPED_TRACE(bold);
      FcPatternDel(pattern, FC_EMBOLDEN);
      FcPatternAddBool(pattern, FC_EMBOLDEN, bold);
      // 84px (hinted) and 97px (unhinted) lose top/right AA pixels if the
      // outline is simply rounded out. Also check a larger cached glyph and
      // the non-OVER temporary raster path above the 256px cache cutoff.
      for (float fontSize : {84.0f, 97.0f, 200.0f, 300.0f}) {
        SCOPED_TRACE(fontSize);
        gfxFontStyle style;
        style.size = fontSize;
        RefPtr<ScaledFont> scaled = MakeRefPtr<ScaledFontFontconfig>(
            do_AddRef(ftFace), pattern, unscaled, fontSize);
        RefPtr<COLRRasterTestFont> font =
            MakeRefPtr<COLRRasterTestFont>(entry, &style, scaled);
        float f2p = fontSize / hb_face_get_upem(face);
        FontDrawParams params;
        params.hasTextShadow = false;
        params.scaledFont = scaled;
        params.palette = palette;
        params.currentColor = sRGBColor(0, 0, 0, 1);
        if (fontSize > 256.0f) {
          params.drawOptions.mCompositionOp = CompositionOp::OP_SOURCE;
        }

        // 'e' is a single outline; 'g' aggregates transformed layers in a
        // composite. Both must fit the outer raster-cache allocation.
        for (char ch : {'e', 'g'}) {
          SCOPED_TRACE(ch);
          uint32_t glyph;
          ASSERT_TRUE(hb_font_get_nominal_glyph(hbFont, ch, &glyph));
          const auto* graph = COLRFonts::GetGlyphPaintGraph(colr, glyph);
          ASSERT_TRUE(graph);
          uncropped->ClearRect(Rect(Point(), Size(size)));
          ASSERT_TRUE(COLRFonts::PaintGlyphGraph(
              colr, hbFont, graph, uncropped, nullptr, scaled, DrawOptions(),
              origin, params.currentColor, palette->Colors(), glyph, f2p));
          RefPtr<SourceSurface> reference = uncropped->Snapshot();
          ASSERT_TRUE(reference);

          // Populate through Cairo, then reuse on Skia and Cairo. Each expects
          // exactly the same ink as the uncropped 2x raster, including AA
          // edges.
          for (auto backend :
               {BackendType::CAIRO, BackendType::SKIA, BackendType::CAIRO}) {
            SCOPED_TRACE(int(backend));
            RefPtr<DrawTarget> actual = Factory::CreateDrawTarget(
                backend, size, SurfaceFormat::B8G8R8A8);
            RefPtr<DrawTarget> expected = Factory::CreateDrawTarget(
                backend, size, SurfaceFormat::B8G8R8A8);
            ASSERT_TRUE(actual);
            ASSERT_TRUE(expected);
            ASSERT_TRUE(font->RenderColorGlyph(actual, nullptr, nullptr, params,
                                               origin, glyph));
            EXPECT_EQ(font->HasCachedGlyph(glyph, params.currentColor),
                      fontSize <= 256.0f);
            expected->DrawSurface(reference, Rect(Point(), Size(size)),
                                  Rect(Point(), Size(size * 2)));
            RefPtr<SourceSurface> actualSnapshot = actual->Snapshot();
            RefPtr<SourceSurface> expectedSnapshot = expected->Snapshot();
            ASSERT_TRUE(actualSnapshot);
            ASSERT_TRUE(expectedSnapshot);
            RefPtr<DataSourceSurface> actualData =
                actualSnapshot->GetDataSurface();
            RefPtr<DataSourceSurface> expectedData =
                expectedSnapshot->GetDataSurface();
            ASSERT_TRUE(actualData);
            ASSERT_TRUE(expectedData);
            DataSourceSurface::ScopedMap actualMap(actualData,
                                                   DataSourceSurface::READ);
            DataSourceSurface::ScopedMap expectedMap(expectedData,
                                                     DataSourceSurface::READ);
            ASSERT_TRUE(actualMap.IsMapped());
            ASSERT_TRUE(expectedMap.IsMapped());
            uint32_t differences = 0;
            uint32_t painted = 0;
            for (int y = 0; y < size.height; ++y) {
              for (int x = 0; x < size.width; ++x) {
                uint8_t actualAlpha =
                    actualMap.GetData()[y * actualMap.GetStride() + 4 * x + 3];
                uint8_t expectedAlpha =
                    expectedMap
                        .GetData()[y * expectedMap.GetStride() + 4 * x + 3];
                differences += actualAlpha != expectedAlpha;
                painted += expectedAlpha != 0;
              }
            }
            EXPECT_GT(painted, 0u);
            EXPECT_EQ(differences, 0u);
          }
        }
      }
    }
  }
}
#endif
