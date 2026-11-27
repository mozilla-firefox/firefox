/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "nsJPEGDecoder.h"

#include <cstdint>
#include <cstring>

#include "EXIF.h"
#include "ImageLogging.h"
#include "Orientation.h"
#include "SurfacePipeFactory.h"
#include "gfxColor.h"
#include "gfxPlatform.h"
#include "imgFrame.h"
#include "jerror.h"
#include "mozilla/CheckedInt.h"
#include "mozilla/EndianUtils.h"
#include "mozilla/StaticPrefs_gfx.h"
#include "mozilla/StaticPrefs_image.h"
#include "mozilla/UniquePtrExtensions.h"
#include "mozilla/gfx/Types.h"
#include "nsCRT.h"
#include "nspr.h"

using mozilla::gfx::SurfaceFormat;

namespace mozilla {
namespace image {

static mozilla::LazyLogModule sJPEGLog("JPEGDecoder");

static mozilla::LazyLogModule sJPEGDecoderAccountingLog(
    "JPEGDecoderAccounting");

static qcms_profile* GetICCProfile(struct jpeg_decompress_struct& info) {
  JOCTET* profilebuf;
  uint32_t profileLength;
  qcms_profile* profile = nullptr;

  if (jpeg_read_icc_profile(&info, &profilebuf, &profileLength)) {
    profile = qcms_profile_from_memory(profilebuf, profileLength);
    free(profilebuf);
  }

  return profile;
}

METHODDEF(void) init_source(j_decompress_ptr jd);
METHODDEF(boolean) fill_input_buffer(j_decompress_ptr jd);
METHODDEF(void) skip_input_data(j_decompress_ptr jd, long num_bytes);
METHODDEF(void) term_source(j_decompress_ptr jd);
METHODDEF(void) my_error_exit(j_common_ptr cinfo);
METHODDEF(void) progress_monitor(j_common_ptr info);

// Normal JFIF markers can't have more bytes than this.
#define MAX_JPEG_MARKER_LENGTH (((uint32_t)1 << 16) - 1)

nsJPEGDecoder::nsJPEGDecoder(RasterImage* aImage,
                             Decoder::DecodeStyle aDecodeStyle, bool aIsPDF)
    : Decoder(aImage),
      mLexer(Transition::ToUnbuffered(State::FINISHED_JPEG_DATA,
                                      State::JPEG_DATA, SIZE_MAX),
             Transition::TerminateSuccess()),
      mProfile(nullptr),
      mProfileLength(0),
      mCMSLine(nullptr),
      mDecodeStyle(aDecodeStyle),
      mIsPDF(aIsPDF) {
  this->mErr.pub.error_exit = nullptr;
  this->mErr.pub.emit_message = nullptr;
  this->mErr.pub.output_message = nullptr;
  this->mErr.pub.format_message = nullptr;
  this->mErr.pub.reset_error_mgr = nullptr;
  this->mErr.pub.msg_code = 0;
  this->mErr.pub.trace_level = 0;
  this->mErr.pub.num_warnings = 0;
  this->mErr.pub.jpeg_message_table = nullptr;
  this->mErr.pub.last_jpeg_message = 0;
  this->mErr.pub.addon_message_table = nullptr;
  this->mErr.pub.first_addon_message = 0;
  this->mErr.pub.last_addon_message = 0;
  mState = JPEG_HEADER;
  mReading = true;
  mImageData = nullptr;
  mMightBeMPO = false;
  mMPOColorSpace = JCS_UNKNOWN;
  mMPOScaleDenom = 1;
  mMPOOutputWidth = 0;
  mMPOOutputHeight = 0;

  mBytesToSkip = 0;
  memset(&mInfo, 0, sizeof(jpeg_decompress_struct));
  memset(&mSourceMgr, 0, sizeof(mSourceMgr));
  memset(&mProgressMgr, 0, sizeof(mProgressMgr));
  mInfo.client_data = (void*)this;

  mSegment = nullptr;
  mSegmentLen = 0;

  mBackBuffer = nullptr;
  mBackBufferLen = mBackBufferSize = mBackBufferUnreadLen = 0;

  MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
          ("nsJPEGDecoder::nsJPEGDecoder: Creating JPEG decoder %p", this));
}

nsJPEGDecoder::~nsJPEGDecoder() {
  // Step 8: Release JPEG decompression object
  mInfo.src = nullptr;
  jpeg_destroy_decompress(&mInfo);

  free(mBackBuffer);
  mBackBuffer = nullptr;

  delete[] mCMSLine;

  MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
          ("nsJPEGDecoder::~nsJPEGDecoder: Destroying JPEG decoder %p", this));
}

Maybe<glean::impl::MemoryDistributionMetric> nsJPEGDecoder::SpeedMetric()
    const {
  return Some(glean::image_decode::speed_jpeg);
}

nsresult nsJPEGDecoder::InitInternal() {
  // We set up the normal JPEG error routines, then override error_exit.
  mInfo.err = jpeg_std_error(&mErr.pub);
  //   mInfo.err = jpeg_std_error(&mErr.pub);
  mErr.pub.error_exit = my_error_exit;
  // Establish the setjmp return context for my_error_exit to use.
  if (setjmp(mErr.setjmp_buffer)) {
    // If we get here, the JPEG code has signaled an error, and initialization
    // has failed.
    return NS_ERROR_FAILURE;
  }

  // Step 1: allocate and initialize JPEG decompression object
  jpeg_create_decompress(&mInfo);
  // Set the source manager
  mInfo.src = &mSourceMgr;

  // Step 2: specify data source (eg, a file)

  // Setup callback functions.
  mSourceMgr.init_source = init_source;
  mSourceMgr.fill_input_buffer = fill_input_buffer;
  mSourceMgr.skip_input_data = skip_input_data;
  mSourceMgr.resync_to_restart = jpeg_resync_to_restart;
  mSourceMgr.term_source = term_source;

  mInfo.mem->max_memory_to_use = static_cast<long>(
      std::min<size_t>(SurfaceCache::MaximumCapacity(), LONG_MAX));

  mProgressMgr.progress_monitor = &progress_monitor;
  mInfo.progress = &mProgressMgr;

  // Record app markers for ICC data
  for (uint32_t m = 0; m < 16; m++) {
    jpeg_save_markers(&mInfo, JPEG_APP0 + m, 0xFFFF);
  }

  mMightBeMPO = StaticPrefs::gfx_stereoscopic_enabled_AtStartup() && !mIsPDF &&
                bool(GetDecoderFlags() & DecoderFlags::STEREO_PAIRS);

  return NS_OK;
}

nsresult nsJPEGDecoder::FinishInternal() {
  // Show what there is of a truncated MPO file.
  if (mState == JPEG_MPO_BUFFERING && !DecodeMPOStereoPair()) {
    return NS_ERROR_FAILURE;
  }

  // If we're not in any sort of error case, force our state to JPEG_DONE.
  if ((mState != JPEG_DONE && mState != JPEG_SINK_NON_JPEG_TRAILER) &&
      (mState != JPEG_ERROR) && !IsMetadataDecode()) {
    mState = JPEG_DONE;
  }

  return NS_OK;
}

LexerResult nsJPEGDecoder::DoDecode(SourceBufferIterator& aIterator,
                                    IResumable* aOnResume) {
  MOZ_ASSERT(!HasError(), "Shouldn't call DoDecode after error!");

  return mLexer.Lex(aIterator, aOnResume,
                    [this](State aState, const char* aData, size_t aLength) {
                      switch (aState) {
                        case State::JPEG_DATA:
                          return ReadJPEGData(aData, aLength);
                        case State::FINISHED_JPEG_DATA:
                          return FinishedJPEGData();
                      }
                      MOZ_CRASH("Unknown State");
                    });
}

LexerTransition<nsJPEGDecoder::State> nsJPEGDecoder::ReadJPEGData(
    const char* aData, size_t aLength) {
  mSegment = reinterpret_cast<const JOCTET*>(aData);
  mSegmentLen = aLength;

  if (mMightBeMPO && (mState == JPEG_HEADER || mState == JPEG_MPO_BUFFERING) &&
      !mMPOData.append(mSegment, aLength)) {
    mState = JPEG_ERROR;
    return Transition::TerminateFailure();
  }

  // Return here if there is a error within libjpeg.
  nsresult error_code;
  // This cast to nsresult makes sense because setjmp() returns whatever we
  // passed to longjmp(), which was actually an nsresult. These error codes
  // have been translated from libjpeg error codes, like so:
  // JERR_OUT_OF_MEMORY => NS_ERROR_OUT_OF_MEMORY
  // JERR_UNKNOWN_MARKER => NS_ERROR_ILLEGAL_VALUE
  // JERR_SOF_UNSUPPORTED =>  NS_ERROR_INVALID_CONTENT_ENCODING
  // <any other error> => NS_ERROR_FAILURE
  if ((error_code = static_cast<nsresult>(setjmp(mErr.setjmp_buffer))) !=
      NS_OK) {
    bool fatal = true;
    if (error_code == NS_ERROR_FAILURE) {
      // Error due to corrupt data. Make sure that we don't feed any more data
      // to libjpeg-turbo.
      mState = JPEG_SINK_NON_JPEG_TRAILER;
      MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
              ("} (setjmp returned NS_ERROR_FAILURE)"));
    } else if (error_code == NS_ERROR_ILLEGAL_VALUE) {
      // This is a recoverable error. Consume the marker and continue.
      mInfo.unread_marker = 0;
      fatal = false;
    } else if (error_code == NS_ERROR_INVALID_CONTENT_ENCODING) {
      // The content is encoding frames with a format that libjpeg can't handle.
      MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
              ("} (setjmp returned NS_ERROR_INVALID_CONTENT_ENCODING)"));
      // Check to see if we're in the done state, which indicates that we've
      // already processed the main JPEG data.
      bool inDoneState = (mState == JPEG_DONE);
      // Whether we succeed or fail, we shouldn't send any more data.
      mState = JPEG_SINK_NON_JPEG_TRAILER;

      // If we're in the done state, we exit successfully and attempt to
      // display the content we've already received. Otherwise, we fallthrough
      // and treat this as a fatal error.
      if (inDoneState) {
        return Transition::TerminateSuccess();
      }
    } else {
      // Error for another reason. (Possibly OOM.)
      mState = JPEG_ERROR;
      MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
              ("} (setjmp returned an error)"));
    }

    if (fatal) {
      return Transition::TerminateFailure();
    }
  }

  MOZ_LOG(sJPEGLog, LogLevel::Debug,
          ("[this=%p] nsJPEGDecoder::Write -- processing JPEG data\n", this));

  switch (mState) {
    case JPEG_HEADER: {
      LOG_SCOPE((mozilla::LogModule*)sJPEGLog,
                "nsJPEGDecoder::Write -- entering JPEG_HEADER"
                " case");

      // Step 3: read file parameters with jpeg_read_header()
      if (jpeg_read_header(&mInfo, TRUE) == JPEG_SUSPENDED) {
        MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                ("} (JPEG_SUSPENDED)"));
        return Transition::ContinueUnbuffered(
            State::JPEG_DATA);  // I/O suspension
      }

      // Post our size to the superclass
      EXIFData exif = ReadExifData();
      if (mMightBeMPO) {
        mMPO = ReadMPOStereoPair(exif.orientation);
        if (!mMPO) {
          mMightBeMPO = false;
          mMPOData.clearAndFree();
        }
      }
      if (mMPO) {
        // The images are decoded side by side, and laid out at the size of
        // one.
        Resolution resolution = exif.resolution;
        resolution.mX *= 2.0f;
        PostSize(2 * mInfo.image_width, mInfo.image_height, exif.orientation,
                 resolution);
        const gfx::Rect first(0.0f, 0.0f, 0.5f, 1.0f);
        const gfx::Rect second(0.5f, 0.0f, 0.5f, 1.0f);
        StereoViews views = mMPO->mFirstImageIsLeft
                                ? StereoViews{first, second}
                                : StereoViews{second, first};
        views.mViewScale = gfx::Size(2.0f, 1.0f);
        views.mLaidOutAsOneView = true;
        PostStereoViews(views);
      } else {
        PostSize(mInfo.image_width, mInfo.image_height, exif.orientation,
                 exif.resolution);
        if (GetOrientation().IsIdentity()) {
          if (Maybe<StereoViews> views = ReadJPSStereoViews()) {
            PostStereoViews(*views);
          }
        }
      }
      if (WantsFrameCount()) {
        PostFrameCount(/* aFrameCount */ 1);
      }
      if (!mMPO && mInfo.data_precision == 8 && !mInfo.arith_code) {
        if (mInfo.jpeg_color_space == JCS_GRAYSCALE) {
          PostEmbeddableJPEGColorSpace(EmbeddableJPEGColorSpace::Grayscale);
        } else if (mInfo.jpeg_color_space == JCS_YCbCr) {
          PostEmbeddableJPEGColorSpace(EmbeddableJPEGColorSpace::YCbCr);
        }
      }
      if (HasError()) {
        // Setting the size led to an error.
        mState = JPEG_ERROR;
        return Transition::TerminateFailure();
      }

      // If we're doing a metadata decode, we're done.
      if (IsMetadataDecode()) {
        return Transition::TerminateSuccess();
      }

      // We're doing a full decode.
      switch (mInfo.jpeg_color_space) {
        case JCS_GRAYSCALE:
        case JCS_RGB:
        case JCS_YCbCr:
          // By default, we will output directly to BGRA. If we need to apply
          // special color transforms, this may change.
          switch (SurfaceFormat::OS_RGBX) {
            case SurfaceFormat::B8G8R8X8:
              mInfo.out_color_space = JCS_EXT_BGRX;
              break;
            case SurfaceFormat::X8R8G8B8:
              mInfo.out_color_space = JCS_EXT_XRGB;
              break;
            case SurfaceFormat::R8G8B8X8:
              mInfo.out_color_space = JCS_EXT_RGBX;
              break;
            default:
              mState = JPEG_ERROR;
              return Transition::TerminateFailure();
          }
          break;
        case JCS_CMYK:
        case JCS_YCCK:
          // libjpeg can convert from YCCK to CMYK, but not to XRGB.
          mInfo.out_color_space = JCS_CMYK;
          break;
        default:
          mState = JPEG_ERROR;
          MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                  ("} (unknown colorspace (3))"));
          return Transition::TerminateFailure();
      }

      if (mCMSMode != CMSMode::Off) {
        if ((mInProfile = GetICCProfile(mInfo)) != nullptr &&
            GetCMSOutputProfile()) {
          uint32_t profileSpace = qcms_profile_get_color_space(mInProfile);

          qcms_data_type outputType = gfxPlatform::GetCMSOSRGBAType();
          Maybe<qcms_data_type> inputType;
          if (profileSpace == icSigRgbData) {
            // We can always color manage RGB profiles since it happens at the
            // end of the pipeline.
            inputType.emplace(outputType);
          } else if (profileSpace == icSigGrayData &&
                     mInfo.jpeg_color_space == JCS_GRAYSCALE && !mMPO) {
            // We can only color manage gray profiles if the original color
            // space is grayscale. This means we must downscale after color
            // management since the downscaler assumes BGRA.
            mInfo.out_color_space = JCS_GRAYSCALE;
            inputType.emplace(QCMS_DATA_GRAY_8);
          }

#if 0
          // We don't currently support CMYK profiles. The following
          // code dealt with lcms types. Add something like this
          // back when we gain support for CMYK.

          // Adobe Photoshop writes YCCK/CMYK files with inverted data
          if (mInfo.out_color_space == JCS_CMYK) {
            type |= FLAVOR_SH(mInfo.saw_Adobe_marker ? 1 : 0);
          }
#endif

          if (inputType) {
            // Calculate rendering intent.
            int intent = gfxPlatform::GetRenderingIntent();
            if (intent == -1) {
              intent = qcms_profile_get_rendering_intent(mInProfile);
            }

            // Create the color management transform.
            mTransform = qcms_transform_create(mInProfile, *inputType,
                                               GetCMSOutputProfile(),
                                               outputType, (qcms_intent)intent);
          }
        } else if (mCMSMode == CMSMode::All) {
          mTransform = GetCMSsRGBTransform(SurfaceFormat::OS_RGBX);
        }
      }

      // Use libjpeg-turbo DCT scaling to produce a reduced-size intermediate
      // image when we're downscaling significantly. This avoids decoding at
      // full resolution only to discard most of the data in the
      // DownscalingFilter. We restrict to SIMD-accelerated factors (1/2, 1/4,
      // 1/8) for performance.
      //
      // Skip IDCT scaling when the image has a non-whole number of MCUs in
      // either dimension: the encoder may have filled the trailing MCU
      // row/column with padding data that is harmless at full-size decode
      // (it's cropped) but can smear into visible pixels when downscaled.
      // See https://crbug.com/890745 and
      // https://github.com/libjpeg-turbo/libjpeg-turbo/issues/297.
      JDIMENSION mcuWidth = mInfo.max_h_samp_factor * DCTSIZE;
      JDIMENSION mcuHeight = mInfo.max_v_samp_factor * DCTSIZE;
      bool mcuAligned = mcuWidth != 0 && mcuHeight != 0 &&
                        mInfo.image_width % mcuWidth == 0 &&
                        mInfo.image_height % mcuHeight == 0;
      if (ExplicitOutputSize() && mcuAligned &&
          StaticPrefs::image_jpeg_dct_scaling_enabled()) {
        UnorientedIntSize targetSize =
            GetOrientation().ToUnoriented(OutputSize());
        float widthRatio =
            float(mInfo.image_width * (mMPO ? 2 : 1)) / float(targetSize.width);
        float heightRatio =
            float(mInfo.image_height) / float(targetSize.height);
        float minRatio = std::min(widthRatio, heightRatio);
        float minFactor =
            std::max(1.0f, StaticPrefs::image_jpeg_dct_scaling_min_factor());

        if (minRatio >= 8.0f * minFactor) {
          mInfo.scale_num = 1;
          mInfo.scale_denom = 8;
        } else if (minRatio >= 4.0f * minFactor) {
          mInfo.scale_num = 1;
          mInfo.scale_denom = 4;
        } else if (minRatio >= 2.0f * minFactor) {
          mInfo.scale_num = 1;
          mInfo.scale_denom = 2;
        }
      }

      // Don't allocate a giant and superfluous memory buffer
      // when not doing a progressive decode.
      mInfo.buffered_image =
          mDecodeStyle == PROGRESSIVE && jpeg_has_multiple_scans(&mInfo);

      /* Used to set up image size so arrays can be allocated */
      jpeg_calc_output_dimensions(&mInfo);

      // We don't want to use the pipe buffers directly because we don't want
      // any reads on non-BGRA or non-CMYK formatted data.
      if (mInfo.out_color_space == JCS_GRAYSCALE) {
        mCMSLine = new (std::nothrow) uint32_t[mInfo.output_width];
        if (!mCMSLine) {
          mState = JPEG_ERROR;
          MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                  ("} (could allocate buffer for color conversion)"));
          return Transition::TerminateFailure();
        }
      }

      // We handle the transform outside the pipeline if we are outputting in
      // grayscale, because the pipeline wants BGRA pixels, particularly the
      // downscaling filter, so we can't handle it after downscaling as would
      // be optimal.
      qcms_transform* pipeTransform =
          mInfo.out_color_space != JCS_GRAYSCALE ? mTransform : nullptr;

      // Swizzling can convert from CMYK/inverted CMYK for us.
      SurfaceFormat inFormat = SurfaceFormat::OS_RGBX;
      if (mInfo.out_color_space == JCS_CMYK) {
        inFormat = mIsPDF ? SurfaceFormat::CMYK : SurfaceFormat::InvertedCMYK;
      }

      OrientedIntSize pipeInputSize =
          GetOrientation().ToOriented(UnorientedIntSize(
              mInfo.output_width * (mMPO ? 2 : 1), mInfo.output_height));
      Maybe<SurfacePipe> pipe = SurfacePipeFactory::CreateReorientSurfacePipe(
          this, pipeInputSize, OutputSize(), inFormat, SurfaceFormat::OS_RGBX,
          pipeTransform, GetOrientation(), SurfacePipeFlags());
      if (!pipe) {
        mState = JPEG_ERROR;
        MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                ("} (could not initialize surface pipe)"));
        return Transition::TerminateFailure();
      }

      mPipe = std::move(*pipe);

      MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
              ("        JPEGDecoderAccounting: nsJPEGDecoder::"
               "Write -- created image frame with %ux%u pixels",
               mInfo.image_width, mInfo.image_height));

      if (mMPO) {
        mMPOColorSpace = mInfo.out_color_space;
        mMPOScaleDenom = mInfo.scale_denom;
        mMPOOutputWidth = mInfo.output_width;
        mMPOOutputHeight = mInfo.output_height;
        jpeg_abort_decompress(&mInfo);
        mState = JPEG_MPO_BUFFERING;
        return DecodeMPOStereoPairIfRead();
      }

      mState = JPEG_START_DECOMPRESS;
      [[fallthrough]];  // to start decompressing.
    }

    case JPEG_START_DECOMPRESS: {
      LOG_SCOPE((mozilla::LogModule*)sJPEGLog,
                "nsJPEGDecoder::Write -- entering"
                " JPEG_START_DECOMPRESS case");
      // Step 4: set parameters for decompression

      // FIXME -- Should reset dct_method and dither mode
      // for final pass of progressive JPEG

      mInfo.dct_method = JDCT_ISLOW;
      mInfo.dither_mode = JDITHER_FS;
      mInfo.do_fancy_upsampling = TRUE;
      mInfo.enable_2pass_quant = FALSE;
      mInfo.do_block_smoothing = TRUE;

      // Step 5: Start decompressor
      if (jpeg_start_decompress(&mInfo) == FALSE) {
        MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                ("} (I/O suspension after jpeg_start_decompress())"));
        return Transition::ContinueUnbuffered(
            State::JPEG_DATA);  // I/O suspension
      }

      // If this is a progressive JPEG ...
      mState = mInfo.buffered_image ? JPEG_DECOMPRESS_PROGRESSIVE
                                    : JPEG_DECOMPRESS_SEQUENTIAL;
      [[fallthrough]];  // to decompress sequential JPEG.
    }

    case JPEG_DECOMPRESS_SEQUENTIAL: {
      if (mState == JPEG_DECOMPRESS_SEQUENTIAL) {
        LOG_SCOPE((mozilla::LogModule*)sJPEGLog,
                  "nsJPEGDecoder::Write -- "
                  "JPEG_DECOMPRESS_SEQUENTIAL case");

        switch (OutputScanlines()) {
          case WriteState::NEED_MORE_DATA:
            MOZ_LOG(
                sJPEGDecoderAccountingLog, LogLevel::Debug,
                ("} (I/O suspension after OutputScanlines() - SEQUENTIAL)"));
            return Transition::ContinueUnbuffered(
                State::JPEG_DATA);  // I/O suspension
          case WriteState::FINISHED:
            NS_ASSERTION(mInfo.output_scanline == mInfo.output_height,
                         "We didn't process all of the data!");
            mState = JPEG_DONE;
            break;
          case WriteState::FAILURE:
            mState = JPEG_ERROR;
            MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                    ("} (Error in pipeline from OutputScalines())"));
            return Transition::TerminateFailure();
        }
      }
      [[fallthrough]];  // to decompress progressive JPEG.
    }

    case JPEG_DECOMPRESS_PROGRESSIVE: {
      if (mState == JPEG_DECOMPRESS_PROGRESSIVE) {
        LOG_SCOPE((mozilla::LogModule*)sJPEGLog,
                  "nsJPEGDecoder::Write -- JPEG_DECOMPRESS_PROGRESSIVE case");
        auto AllComponentsSeen = [](jpeg_decompress_struct& info) -> bool {
          // Without coefficient state (lossless, non-interleaved sequential)
          // we can't prove per-component completion, so require the whole
          // input before displaying.
          if (!info.coef_bits) {
            return jpeg_input_complete(&info);
          }
          bool all_components_seen = true;
          for (int c = 0; c < info.num_components; ++c) {
            bool current_component_seen = info.coef_bits[c][0] != -1;
            all_components_seen &= current_component_seen;
          }
          return all_components_seen;
        };
        int status;
        int scan_to_display_first = 0;
        bool all_components_seen;
        all_components_seen = AllComponentsSeen(mInfo);
        if (all_components_seen) {
          scan_to_display_first = mInfo.input_scan_number;
        }

        do {
          status = jpeg_consume_input(&mInfo);

          if (status == JPEG_REACHED_SOS || status == JPEG_REACHED_EOI ||
              status == JPEG_SUSPENDED) {
            // record the first scan where all components are present
            all_components_seen = AllComponentsSeen(mInfo);
            if (!scan_to_display_first && all_components_seen) {
              scan_to_display_first = mInfo.input_scan_number;
            }
          }
        } while ((status != JPEG_SUSPENDED) && (status != JPEG_REACHED_EOI));

        if (!all_components_seen) {
          return Transition::ContinueUnbuffered(
              State::JPEG_DATA);  // I/O suspension
        }
        // make sure we never try to access the non-exsitent scan 0
        if (!scan_to_display_first) {
          scan_to_display_first = 1;
        }
        while (mState != JPEG_DONE) {
          if (mInfo.output_scanline == 0) {
            int scan = mInfo.input_scan_number;

            // if we haven't displayed anything yet (output_scan_number==0)
            // and we have enough data for a complete scan, force output
            // of the last full scan,  but only if this last scan has seen
            // DC data from all components
            if ((mInfo.output_scan_number == 0) &&
                (scan > scan_to_display_first) &&
                (status != JPEG_REACHED_EOI)) {
              scan--;
            }
            MOZ_ASSERT(scan > 0, "scan number to small!");
            if (!jpeg_start_output(&mInfo, scan)) {
              MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                      ("} (I/O suspension after jpeg_start_output() -"
                       " PROGRESSIVE)"));
              return Transition::ContinueUnbuffered(
                  State::JPEG_DATA);  // I/O suspension
            }
          }

          if (mInfo.output_scanline == 0xffffff) {
            mInfo.output_scanline = 0;
          }

          switch (OutputScanlines()) {
            case WriteState::NEED_MORE_DATA:
              if (mInfo.output_scanline == 0) {
                // didn't manage to read any lines - flag so we don't call
                // jpeg_start_output() multiple times for the same scan
                mInfo.output_scanline = 0xffffff;
              }
              MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                      ("} (I/O suspension after OutputScanlines() - "
                       "PROGRESSIVE)"));
              return Transition::ContinueUnbuffered(
                  State::JPEG_DATA);  // I/O suspension
            case WriteState::FINISHED:
              NS_ASSERTION(mInfo.output_scanline == mInfo.output_height,
                           "We didn't process all of the data!");

              if (!jpeg_finish_output(&mInfo)) {
                MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                        ("} (I/O suspension after jpeg_finish_output() -"
                         " PROGRESSIVE)"));
                return Transition::ContinueUnbuffered(
                    State::JPEG_DATA);  // I/O suspension
              }

              if (jpeg_input_complete(&mInfo) &&
                  (mInfo.input_scan_number == mInfo.output_scan_number)) {
                mState = JPEG_DONE;
              } else {
                mInfo.output_scanline = 0;
                mPipe.ResetToFirstRow();
              }
              break;
            case WriteState::FAILURE:
              mState = JPEG_ERROR;
              MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                      ("} (Error in pipeline from OutputScalines())"));
              return Transition::TerminateFailure();
          }
        }
      }
      [[fallthrough]];  // to finish decompressing.
    }

    case JPEG_DONE: {
      LOG_SCOPE((mozilla::LogModule*)sJPEGLog,
                "nsJPEGDecoder::ProcessData -- entering"
                " JPEG_DONE case");

      // Step 7: Finish decompression

      if (jpeg_finish_decompress(&mInfo) == FALSE) {
        MOZ_LOG(sJPEGDecoderAccountingLog, LogLevel::Debug,
                ("} (I/O suspension after jpeg_finish_decompress() - DONE)"));
        return Transition::ContinueUnbuffered(
            State::JPEG_DATA);  // I/O suspension
      }

      // Make sure we don't feed any more data to libjpeg-turbo.
      mState = JPEG_SINK_NON_JPEG_TRAILER;

      // We're done.
      return Transition::TerminateSuccess();
    }
    case JPEG_SINK_NON_JPEG_TRAILER:
      MOZ_LOG(sJPEGLog, LogLevel::Debug,
              ("[this=%p] nsJPEGDecoder::ProcessData -- entering"
               " JPEG_SINK_NON_JPEG_TRAILER case\n",
               this));

      MOZ_ASSERT_UNREACHABLE(
          "Should stop getting data after entering state "
          "JPEG_SINK_NON_JPEG_TRAILER");

      return Transition::TerminateSuccess();

    case JPEG_MPO_BUFFERING:
      return DecodeMPOStereoPairIfRead();

    case JPEG_ERROR:
      MOZ_ASSERT_UNREACHABLE(
          "Should stop getting data after entering state "
          "JPEG_ERROR");

      return Transition::TerminateFailure();
  }

  MOZ_ASSERT_UNREACHABLE("Escaped the JPEG decoder state machine");
  return Transition::TerminateFailure();
}  // namespace image

LexerTransition<nsJPEGDecoder::State> nsJPEGDecoder::FinishedJPEGData() {
  // Since we set up an unbuffered read for SIZE_MAX bytes, if we actually read
  // all that data something is really wrong.
  MOZ_ASSERT_UNREACHABLE("Read the entire address space?");
  return Transition::TerminateFailure();
}

EXIFData nsJPEGDecoder::ReadExifData() const {
  jpeg_saved_marker_ptr marker;

  // Locate the APP1 marker, where EXIF data is stored, in the marker list.
  for (marker = mInfo.marker_list; marker != nullptr; marker = marker->next) {
    if (marker->marker == JPEG_APP0 + 1) {
      break;
    }
  }

  // If we're at the end of the list, there's no EXIF data.
  if (!marker) {
    return EXIFData();
  }

  return EXIFParser::Parse(/* aExpectExifIdCode = */ true, marker->data,
                           static_cast<uint32_t>(marker->data_length),
                           gfx::IntSize(mInfo.image_width, mInfo.image_height));
}

// A JPS image is a stereoscopic pair, described by an APP3 marker holding
// "_JPSJPS_", a 16-bit length, then a 32-bit descriptor, most significant byte
// first: the gap between the views, flags, the layout, and the media type.
Maybe<StereoViews> nsJPEGDecoder::ReadJPSStereoViews() const {
  for (jpeg_saved_marker_ptr marker = mInfo.marker_list; marker;
       marker = marker->next) {
    if (marker->marker != JPEG_APP0 + 3 || marker->data_length < 14 ||
        memcmp(marker->data, "_JPSJPS_", 8) != 0) {
      continue;
    }

    const uint8_t gap = marker->data[10];
    const uint8_t flags = marker->data[11];
    const uint8_t layout = marker->data[12];
    const uint8_t mediaType = marker->data[13];
    constexpr uint8_t kStereo = 0x01;
    constexpr uint8_t kSideBySide = 0x02;
    constexpr uint8_t kOverUnder = 0x03;
    constexpr uint8_t kHalfHeight = 0x01;
    constexpr uint8_t kHalfWidth = 0x02;
    constexpr uint8_t kLeftFirst = 0x04;
    if (mediaType != kStereo ||
        (layout != kSideBySide && layout != kOverUnder)) {
      return Nothing();
    }

    const bool sideBySide = layout == kSideBySide;
    const uint32_t extent = sideBySide ? mInfo.image_width : mInfo.image_height;
    if (extent <= gap + 1u) {
      return Nothing();
    }
    const uint32_t viewExtent = (extent - gap) / 2;
    const float size = float(viewExtent) / float(extent);
    const float secondStart = float(viewExtent + gap) / float(extent);
    const gfx::Rect first = sideBySide ? gfx::Rect(0.0f, 0.0f, size, 1.0f)
                                       : gfx::Rect(0.0f, 0.0f, 1.0f, size);
    const gfx::Rect second = sideBySide
                                 ? gfx::Rect(secondStart, 0.0f, size, 1.0f)
                                 : gfx::Rect(0.0f, secondStart, 1.0f, size);
    // Without the flag, the view of the right eye comes first, for cross-eyed
    // viewing.
    StereoViews views = (flags & kLeftFirst) ? StereoViews{first, second}
                                             : StereoViews{second, first};
    views.mViewScale = gfx::Size((flags & kHalfWidth) ? 2.0f : 1.0f,
                                 (flags & kHalfHeight) ? 2.0f : 1.0f);
    return Some(views);
  }
  return Nothing();
}

// Finds where the MP header of an MPO file starts, after the identifier of the
// APP2 marker holding it, which the offsets of its index are relative to.
static Maybe<size_t> FindMPHeader(Span<const uint8_t> aData) {
  if (aData.Length() < 2 || aData[0] != 0xFF || aData[1] != 0xD8) {
    return Nothing();
  }
  size_t pos = 2;
  while (pos + 4 <= aData.Length()) {
    if (aData[pos] != 0xFF) {
      return Nothing();
    }
    const uint8_t marker = aData[pos + 1];
    if (marker == 0xFF) {
      // A fill byte.
      pos++;
      continue;
    }
    if (marker == 0xDA || marker == 0xD9) {
      // The start of the image data, or its end.
      return Nothing();
    }
    const size_t length = (size_t(aData[pos + 2]) << 8) | aData[pos + 3];
    if (length < 2) {
      return Nothing();
    }
    if (marker == 0xE2 && length >= 6 && pos + 8 <= aData.Length() &&
        memcmp(&aData[pos + 4], "MPF", 4) == 0) {
      return Some(pos + 8);
    }
    pos += 2 + length;
  }
  return Nothing();
}

// A stereoscopic MPO file (CIPA DC-007) starts with an image whose APP2 marker
// holds an index of the images of the file. The first two are disparity
// images, which their attributes number from left to right.
Maybe<nsJPEGDecoder::MPOStereoPair> nsJPEGDecoder::ReadMPOStereoPair(
    const Orientation& aOrientation) const {
  if (!aOrientation.IsIdentity() || mInfo.data_precision != 8 ||
      (mInfo.jpeg_color_space != JCS_YCbCr &&
       mInfo.jpeg_color_space != JCS_GRAYSCALE &&
       mInfo.jpeg_color_space != JCS_RGB)) {
    return Nothing();
  }

  jpeg_saved_marker_ptr marker = mInfo.marker_list;
  while (marker &&
         (marker->marker != JPEG_APP0 + 2 || marker->data_length < 12 ||
          memcmp(marker->data, "MPF", 4) != 0)) {
    marker = marker->next;
  }
  if (!marker) {
    return Nothing();
  }

  const uint8_t* header = marker->data + 4;
  const uint32_t headerLength = marker->data_length - 4;
  bool bigEndian;
  if (memcmp(header, "MM\0*", 4) == 0) {
    bigEndian = true;
  } else if (memcmp(header, "II*\0", 4) == 0) {
    bigEndian = false;
  } else {
    return Nothing();
  }
  auto read16 = [&](uint32_t aOffset) -> Maybe<uint16_t> {
    if (aOffset > headerLength || headerLength - aOffset < 2) {
      return Nothing();
    }
    return Some(bigEndian ? BigEndian::readUint16(header + aOffset)
                          : LittleEndian::readUint16(header + aOffset));
  };
  auto read32 = [&](uint32_t aOffset) -> Maybe<uint32_t> {
    if (aOffset > headerLength || headerLength - aOffset < 4) {
      return Nothing();
    }
    return Some(bigEndian ? BigEndian::readUint32(header + aOffset)
                          : LittleEndian::readUint32(header + aOffset));
  };
  // Calls aEntry with the tag and value of each entry of the IFD at aOffset,
  // and returns the offset of the next IFD.
  auto readIFD = [&](uint32_t aOffset, auto aEntry) -> Maybe<uint32_t> {
    const Maybe<uint16_t> count = read16(aOffset);
    if (!count) {
      return Nothing();
    }
    for (uint32_t i = 0; i < *count; i++) {
      const uint32_t entry = aOffset + 2 + 12 * i;
      const Maybe<uint16_t> tag = read16(entry);
      const Maybe<uint32_t> value = read32(entry + 8);
      if (!tag || !value) {
        return Nothing();
      }
      aEntry(*tag, *value);
    }
    return read32(aOffset + 2 + 12 * *count);
  };

  constexpr uint16_t kNumberOfImages = 0xB001;
  constexpr uint16_t kMPEntry = 0xB002;
  constexpr uint16_t kMPIndividualNum = 0xB101;
  uint32_t numberOfImages = 0;
  uint32_t entries = 0;
  const Maybe<uint32_t> indexIFD = read32(4);
  const Maybe<uint32_t> attributeIFD =
      indexIFD ? readIFD(*indexIFD,
                         [&](uint16_t aTag, uint32_t aValue) {
                           if (aTag == kNumberOfImages) {
                             numberOfImages = aValue;
                           } else if (aTag == kMPEntry) {
                             entries = aValue;
                           }
                         })
               : Nothing();
  if (!attributeIFD || numberOfImages < 2) {
    return Nothing();
  }

  // Each entry is the attributes, the size and the offset of an image.
  constexpr uint32_t kDisparityImage = 0x020002;
  auto readEntry =
      [&](uint32_t aIndex) -> Maybe<std::pair<uint32_t, uint32_t>> {
    const uint32_t entry = entries + 16 * aIndex;
    const Maybe<uint32_t> attributes = read32(entry);
    const Maybe<uint32_t> size = read32(entry + 4);
    const Maybe<uint32_t> offset = read32(entry + 8);
    // The format must be JPEG.
    if (!attributes || !size || !offset || *size == 0 ||
        (*attributes & 0x07FFFFFF) != kDisparityImage) {
      return Nothing();
    }
    return Some(std::make_pair(*size, *offset));
  };
  const auto firstEntry = readEntry(0);
  const auto secondEntry = readEntry(1);
  if (!firstEntry || !secondEntry || firstEntry->second != 0 ||
      secondEntry->second == 0) {
    return Nothing();
  }

  uint32_t firstNumber = 1;
  if (*attributeIFD) {
    (void)readIFD(*attributeIFD, [&](uint16_t aTag, uint32_t aValue) {
      if (aTag == kMPIndividualNum) {
        firstNumber = aValue;
      }
    });
  }

  const Maybe<size_t> mpHeader =
      FindMPHeader(Span(mMPOData.begin(), mMPOData.length()));
  if (!mpHeader) {
    return Nothing();
  }
  const CheckedInt<size_t> secondStart =
      CheckedInt<size_t>(*mpHeader) + secondEntry->second;
  const CheckedInt<size_t> secondEnd = secondStart + secondEntry->first;
  if (!secondEnd.isValid() || secondStart.value() <= *mpHeader) {
    return Nothing();
  }
  return Some(MPOStereoPair{firstEntry->first, secondStart.value(),
                            secondEnd.value(), firstNumber <= 1});
}

LexerTransition<nsJPEGDecoder::State>
nsJPEGDecoder::DecodeMPOStereoPairIfRead() {
  if (mMPOData.length() < mMPO->mSecondImageEnd) {
    return Transition::ContinueUnbuffered(State::JPEG_DATA);
  }
  return DecodeMPOStereoPair() ? Transition::TerminateSuccess()
                               : Transition::TerminateFailure();
}

bool nsJPEGDecoder::DecodeMPOImage(Span<const uint8_t> aData, uint32_t* aRows) {
  struct jpeg_decompress_struct info;
  struct jpeg_progress_mgr progress;
  decoder_error_mgr err;
  memset(&info, 0, sizeof(info));
  memset(&progress, 0, sizeof(progress));
  info.err = jpeg_std_error(&err.pub);
  err.pub.error_exit = my_error_exit;
  if (setjmp(err.setjmp_buffer)) {
    jpeg_destroy_decompress(&info);
    return false;
  }

  jpeg_create_decompress(&info);
  info.mem->max_memory_to_use = static_cast<long>(
      std::min<size_t>(SurfaceCache::MaximumCapacity(), LONG_MAX));
  progress.progress_monitor = &progress_monitor;
  info.progress = &progress;
  jpeg_mem_src(&info, aData.Elements(), aData.Length());
  jpeg_read_header(&info, TRUE);

  info.out_color_space = mMPOColorSpace;
  info.scale_num = 1;
  info.scale_denom = mMPOScaleDenom;
  info.dct_method = JDCT_ISLOW;
  info.dither_mode = JDITHER_FS;
  info.do_fancy_upsampling = TRUE;
  info.enable_2pass_quant = FALSE;
  info.do_block_smoothing = TRUE;
  jpeg_calc_output_dimensions(&info);
  if (info.output_width != mMPOOutputWidth ||
      info.output_height != mMPOOutputHeight) {
    jpeg_destroy_decompress(&info);
    return false;
  }

  jpeg_start_decompress(&info);
  while (info.output_scanline < info.output_height) {
    JSAMPROW row = reinterpret_cast<JSAMPROW>(
        aRows + size_t(info.output_scanline) * info.output_width);
    if (jpeg_read_scanlines(&info, &row, 1) != 1) {
      break;
    }
  }
  jpeg_destroy_decompress(&info);
  return true;
}

bool nsJPEGDecoder::DecodeMPOStereoPair() {
  const size_t width = mMPOOutputWidth;
  const CheckedInt<size_t> pixels =
      CheckedInt<size_t>(width) * mMPOOutputHeight;
  UniquePtr<uint32_t[]> first, second, row;
  if (pixels.isValid()) {
    first = MakeUniqueFallible<uint32_t[]>(pixels.value());
    second = MakeUniqueFallible<uint32_t[]>(pixels.value());
    row = MakeUniqueFallible<uint32_t[]>(2 * width);
  }
  const Span<const uint8_t> data(mMPOData.begin(), mMPOData.length());
  if (!first || !second || !row ||
      !DecodeMPOImage(data.To(std::min(mMPO->mFirstImageEnd, data.Length())),
                      first.get())) {
    mState = JPEG_ERROR;
    return false;
  }

  // Without the second image, both eyes see the first one.
  const uint32_t* secondRows = first.get();
  if (mMPO->mSecondImageStart < data.Length() &&
      DecodeMPOImage(
          data.Subspan(mMPO->mSecondImageStart,
                       std::min(mMPO->mSecondImageEnd, data.Length()) -
                           mMPO->mSecondImageStart),
          second.get())) {
    secondRows = second.get();
  }

  for (size_t y = 0; y < mMPOOutputHeight; y++) {
    memcpy(row.get(), first.get() + y * width, width * sizeof(uint32_t));
    memcpy(row.get() + width, secondRows + y * width, width * sizeof(uint32_t));
    if (mPipe.WriteBuffer(row.get()) != WriteState::NEED_MORE_DATA) {
      break;
    }
  }
  if (Maybe<SurfaceInvalidRect> invalidRect = mPipe.TakeInvalidRect()) {
    PostInvalidation(invalidRect->mInputSpaceRect,
                     Some(invalidRect->mOutputSpaceRect));
  }

  mMPOData.clearAndFree();
  mState = JPEG_SINK_NON_JPEG_TRAILER;
  NotifyDone();
  return true;
}

void nsJPEGDecoder::NotifyDone() {
  PostFrameStop(Opacity::FULLY_OPAQUE);
  PostDecodeDone();
}

WriteState nsJPEGDecoder::OutputScanlines() {
  auto result = mPipe.WritePixelBlocks<uint32_t>(
      [&](uint32_t* aPixelBlock, int32_t aBlockSize) {
        JSAMPROW sampleRow = (JSAMPROW)(mCMSLine ? mCMSLine : aPixelBlock);
        if (jpeg_read_scanlines(&mInfo, &sampleRow, 1) != 1) {
          return std::make_tuple(/* aWritten */ 0,
                                 Some(WriteState::NEED_MORE_DATA));
        }

        if (mInfo.out_color_space == JCS_GRAYSCALE) {
          // The transform here does both color management, and converts the
          // pixels from grayscale to BGRA. This is why we do it here, instead
          // of using ColorManagementFilter in the SurfacePipe, because the
          // other filters (e.g. DownscalingFilter) require BGRA pixels.
          MOZ_ASSERT(mCMSLine);
          qcms_transform_data(mTransform, mCMSLine, aPixelBlock,
                              mInfo.output_width);
        }

        return std::make_tuple(aBlockSize, Maybe<WriteState>());
      });

  Maybe<SurfaceInvalidRect> invalidRect = mPipe.TakeInvalidRect();
  if (invalidRect) {
    PostInvalidation(invalidRect->mInputSpaceRect,
                     Some(invalidRect->mOutputSpaceRect));
  }

  return result;
}

// Override the standard error method in the IJG JPEG decoder code.
METHODDEF(void)
my_error_exit(j_common_ptr cinfo) {
  decoder_error_mgr* err = (decoder_error_mgr*)cinfo->err;

  // Convert error to a browser error code
  nsresult error_code;
  switch (err->pub.msg_code) {
    case JERR_OUT_OF_MEMORY:
      error_code = NS_ERROR_OUT_OF_MEMORY;
      break;
    case JERR_UNKNOWN_MARKER:
      error_code = NS_ERROR_ILLEGAL_VALUE;
      break;
    case JERR_SOF_UNSUPPORTED:
      error_code = NS_ERROR_INVALID_CONTENT_ENCODING;
      break;
    default:
      error_code = NS_ERROR_FAILURE;
  }

#ifdef DEBUG
  char buffer[JMSG_LENGTH_MAX];

  // Create the message
  (*err->pub.format_message)(cinfo, buffer);

  fprintf(stderr, "JPEG decoding error:\n%s\n", buffer);
#endif

  // Return control to the setjmp point.  We pass an nsresult masquerading as
  // an int, which works because the setjmp() caller casts it back.
  longjmp(err->setjmp_buffer, static_cast<int>(error_code));
}

static void progress_monitor(j_common_ptr info) {
  int scan = ((j_decompress_ptr)info)->input_scan_number;
  // Progressive images with a very large number of scans can cause the decoder
  // to hang. Here we use the progress monitor to abort on a very large number
  // of scans. 1000 is arbitrary, but much larger than the number of scans we
  // might expect in a normal image.
  if (scan >= 1000) {
    my_error_exit(info);
  }
}

/*******************************************************************************
 * This is the callback routine from the IJG JPEG library used to supply new
 * data to the decompressor when its input buffer is exhausted.  It juggles
 * multiple buffers in an attempt to avoid unnecessary copying of input data.
 *
 * (A simpler scheme is possible: It's much easier to use only a single
 * buffer; when fill_input_buffer() is called, move any unconsumed data
 * (beyond the current pointer/count) down to the beginning of this buffer and
 * then load new data into the remaining buffer space.  This approach requires
 * a little more data copying but is far easier to get right.)
 *
 * At any one time, the JPEG decompressor is either reading from the necko
 * input buffer, which is volatile across top-level calls to the IJG library,
 * or the "backtrack" buffer.  The backtrack buffer contains the remaining
 * unconsumed data from the necko buffer after parsing was suspended due
 * to insufficient data in some previous call to the IJG library.
 *
 * When suspending, the decompressor will back up to a convenient restart
 * point (typically the start of the current MCU). The variables
 * next_input_byte & bytes_in_buffer indicate where the restart point will be
 * if the current call returns FALSE.  Data beyond this point must be
 * rescanned after resumption, so it must be preserved in case the decompressor
 * decides to backtrack.
 *
 * Returns:
 *  TRUE if additional data is available, FALSE if no data present and
 *   the JPEG library should therefore suspend processing of input stream
 ******************************************************************************/

/******************************************************************************/
/* data source manager method                                                 */
/******************************************************************************/

/******************************************************************************/
/* data source manager method
        Initialize source.  This is called by jpeg_read_header() before any
        data is actually read.  May leave
        bytes_in_buffer set to 0 (in which case a fill_input_buffer() call
        will occur immediately).
*/
METHODDEF(void)
init_source(j_decompress_ptr jd) {}

/******************************************************************************/
/* data source manager method
        Skip num_bytes worth of data.  The buffer pointer and count should
        be advanced over num_bytes input bytes, refilling the buffer as
        needed.  This is used to skip over a potentially large amount of
        uninteresting data (such as an APPn marker).  In some applications
        it may be possible to optimize away the reading of the skipped data,
        but it's not clear that being smart is worth much trouble; large
        skips are uncommon.  bytes_in_buffer may be zero on return.
        A zero or negative skip count should be treated as a no-op.
*/
METHODDEF(void)
skip_input_data(j_decompress_ptr jd, long num_bytes) {
  struct jpeg_source_mgr* src = jd->src;
  nsJPEGDecoder* decoder = (nsJPEGDecoder*)(jd->client_data);

  if (num_bytes > (long)src->bytes_in_buffer) {
    // Can't skip it all right now until we get more data from
    // network stream. Set things up so that fill_input_buffer
    // will skip remaining amount.
    decoder->mBytesToSkip = (size_t)num_bytes - src->bytes_in_buffer;
    src->next_input_byte += src->bytes_in_buffer;
    src->bytes_in_buffer = 0;

  } else {
    // Simple case. Just advance buffer pointer

    src->bytes_in_buffer -= (size_t)num_bytes;
    src->next_input_byte += num_bytes;
  }
}

/******************************************************************************/
/* data source manager method
        This is called whenever bytes_in_buffer has reached zero and more
        data is wanted.  In typical applications, it should read fresh data
        into the buffer (ignoring the current state of next_input_byte and
        bytes_in_buffer), reset the pointer & count to the start of the
        buffer, and return TRUE indicating that the buffer has been reloaded.
        It is not necessary to fill the buffer entirely, only to obtain at
        least one more byte.  bytes_in_buffer MUST be set to a positive value
        if TRUE is returned.  A FALSE return should only be used when I/O
        suspension is desired.
*/
METHODDEF(boolean)
fill_input_buffer(j_decompress_ptr jd) {
  struct jpeg_source_mgr* src = jd->src;
  nsJPEGDecoder* decoder = (nsJPEGDecoder*)(jd->client_data);

  if (decoder->mReading) {
    const JOCTET* new_buffer = decoder->mSegment;
    uint32_t new_buflen = decoder->mSegmentLen;

    if (!new_buffer || new_buflen == 0) {
      return false;  // suspend
    }

    decoder->mSegmentLen = 0;

    if (decoder->mBytesToSkip) {
      if (decoder->mBytesToSkip < new_buflen) {
        // All done skipping bytes; Return what's left.
        new_buffer += decoder->mBytesToSkip;
        new_buflen -= decoder->mBytesToSkip;
        decoder->mBytesToSkip = 0;
      } else {
        // Still need to skip some more data in the future
        decoder->mBytesToSkip -= (size_t)new_buflen;
        return false;  // suspend
      }
    }

    decoder->mBackBufferUnreadLen = src->bytes_in_buffer;

    src->next_input_byte = new_buffer;
    src->bytes_in_buffer = (size_t)new_buflen;
    decoder->mReading = false;

    return true;
  }

  if (src->next_input_byte != decoder->mSegment) {
    // Backtrack data has been permanently consumed.
    decoder->mBackBufferUnreadLen = 0;
    decoder->mBackBufferLen = 0;
  }

  // Save remainder of netlib buffer in backtrack buffer
  const uint32_t new_backtrack_buflen =
      src->bytes_in_buffer + decoder->mBackBufferLen;

  // Make sure backtrack buffer is big enough to hold new data.
  if (decoder->mBackBufferSize < new_backtrack_buflen) {
    // Check for malformed MARKER segment lengths, before allocating space
    // for it
    if (new_backtrack_buflen > MAX_JPEG_MARKER_LENGTH) {
      my_error_exit((j_common_ptr)(&decoder->mInfo));
    }

    // Round up to multiple of 256 bytes.
    const size_t roundup_buflen = ((new_backtrack_buflen + 255) >> 8) << 8;
    JOCTET* buf = (JOCTET*)realloc(decoder->mBackBuffer, roundup_buflen);
    // Check for OOM
    if (!buf) {
      decoder->mInfo.err->msg_code = JERR_OUT_OF_MEMORY;
      my_error_exit((j_common_ptr)(&decoder->mInfo));
    }
    decoder->mBackBuffer = buf;
    decoder->mBackBufferSize = roundup_buflen;
  }

  // Ensure we actually have a backtrack buffer. Without it, then we know that
  // there is no data to copy and bytes_in_buffer is already zero.
  if (decoder->mBackBuffer) {
    // Copy remainder of netlib segment into backtrack buffer.
    memmove(decoder->mBackBuffer + decoder->mBackBufferLen,
            src->next_input_byte, src->bytes_in_buffer);
  } else {
    MOZ_ASSERT(src->bytes_in_buffer == 0);
    MOZ_ASSERT(decoder->mBackBufferLen == 0);
    MOZ_ASSERT(decoder->mBackBufferUnreadLen == 0);
  }

  // Point to start of data to be rescanned.
  src->next_input_byte = decoder->mBackBuffer + decoder->mBackBufferLen -
                         decoder->mBackBufferUnreadLen;
  src->bytes_in_buffer += decoder->mBackBufferUnreadLen;
  decoder->mBackBufferLen = (size_t)new_backtrack_buflen;
  decoder->mReading = true;

  return false;
}

/******************************************************************************/
/* data source manager method */
/*
 * Terminate source --- called by jpeg_finish_decompress() after all
 * data has been read to clean up JPEG source manager. NOT called by
 * jpeg_abort() or jpeg_destroy().
 */
METHODDEF(void)
term_source(j_decompress_ptr jd) {
  nsJPEGDecoder* decoder = (nsJPEGDecoder*)(jd->client_data);

  // This function shouldn't be called if we ran into an error we didn't
  // recover from.
  MOZ_ASSERT(decoder->mState != JPEG_ERROR,
             "Calling term_source on a JPEG with mState == JPEG_ERROR!");

  // Notify using a helper method to get around protectedness issues.
  decoder->NotifyDone();
}

}  // namespace image
}  // namespace mozilla
