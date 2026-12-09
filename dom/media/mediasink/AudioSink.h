/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
#ifndef AudioSink_h_
#define AudioSink_h_

#include "AudibilityMonitor.h"
#include "AudioStream.h"
#include "MediaEventSource.h"
#include "MediaInfo.h"
#include "MediaQueue.h"
#include "MediaSink.h"
#include "mozilla/Atomics.h"
#include "mozilla/Maybe.h"
#include "mozilla/Monitor.h"
#include "mozilla/MozPromise.h"
#include "mozilla/RefPtr.h"
#include "nsISupportsImpl.h"

namespace mozilla {

class AudioConverter;

class AudioSink : private AudioStream::DataSource {
 public:
  enum class InitializationType {
    // This AudioSink is being initialized for the first time
    INITIAL,
    UNMUTING
  };
  struct PlaybackParams {
    PlaybackParams(double aVolume, double aPlaybackRate, bool aPreservesPitch)
        : mVolume(aVolume),
          mPlaybackRate(aPlaybackRate),
          mPreservesPitch(aPreservesPitch) {}
    double mVolume;
    double mPlaybackRate;
    bool mPreservesPitch;
    nsString mStreamName;
  };

  // The amount of audio frames that is used to fuzz rounding errors.
  static constexpr int64_t kAudioFuzzFrames = 1;

  // Gaps in the input of up to this many frames are filled by repeating the
  // first frame of the next packet rather than with silence.
  static constexpr int64_t kMaxHeldGapFrames = 16;
  static_assert(kMaxHeldGapFrames > kAudioFuzzFrames);

  // Returns aFrames frames to play before aNextPacket, in its format: copies of
  // its first frame if aHoldFirstFrame, silence otherwise. The returned buffer
  // is empty if it can't be allocated.
  static AlignedAudioBuffer CreateGapBuffer(const AudioData& aNextPacket,
                                            int64_t aFrames,
                                            bool aHoldFirstFrame);

  AudioSink(AbstractThread* aThread, MediaQueue<AudioData>& aAudioQueue,
            const AudioInfo& aInfo, bool aShouldResistFingerprinting);

  ~AudioSink();

  // Allocate and initialize mAudioStream. Returns NS_OK on success.
  nsresult InitializeAudioStream(const RefPtr<AudioDeviceInfo>& aAudioDevice,
                                 InitializationType aInitializationType);

  // Start audio playback.  aStartTime is compared with MediaData::mTime to
  // identify the first audio frame to be played.
  RefPtr<MediaSink::EndedPromise> Start(const PlaybackParams& aParams,
                                        const media::TimeUnit& aStartTime);

  /*
   * All public functions are not thread-safe.
   * Called on the task queue of MDSM only.
   */
  media::TimeUnit GetPosition();
  media::TimeUnit GetEndTime() const;

  // Check whether we've pushed more frames to the audio stream than it
  // has played.
  bool HasUnplayedFrames();

  // The duration of the buffered frames.
  media::TimeUnit UnplayedDuration() const;

  // Shut down the AudioSink's resources.
  void ShutDown();

  // Reuse this sink and its still-running stream across a seek instead of
  // destroying and recreating them. PrepareForReuse detaches the audio-queue
  // listeners and drops the stale pre-seek audio; ResetForReuse rebases the
  // sink and its clock to |aStartTime| in place and returns a fresh ended
  // promise.
  void PrepareForReuse();
  RefPtr<MediaSink::EndedPromise> ResetForReuse(
      const PlaybackParams& aParams, const media::TimeUnit& aStartTime);

  void SetStreamKeepRunning(bool aKeepRunning) {
    if (mAudioStream) {
      mAudioStream->SetKeepRunningMode(aKeepRunning);
    }
  }

  bool IsErrored() const { return mErrored; }

  bool IsStreamDrained() const {
    return mAudioStream && mAudioStream->IsPlaybackCompleted();
  }

  bool IsCubebStarted() const {
    return mAudioStream && mAudioStream->IsCubebStarted();
  }

  void SetVolume(double aVolume);
  void SetStreamName(const nsAString& aStreamName);
  void SetPlaybackRate(double aPlaybackRate);
  void SetPreservesPitch(bool aPreservesPitch);
  void SetPlaying(bool aPlaying);

  MediaEventSource<bool>& AudibleEvent() { return mAudibleEvent; }

  void GetDebugInfo(dom::MediaSinkDebugInfo& aInfo);

  // This returns true if the audio callbacks are being called, and so the
  // audio stream-based clock is moving forward.
  bool AudioStreamCallbackStarted() {
    return mAudioStream && mAudioStream->CallbackStarted();
  }

  void UpdateStartTime(const media::TimeUnit& aStartTime) {
    mStartTime = aStartTime;
  }

 private:
  // Interface of AudioStream::DataSource.
  // Called on the callback thread of cubeb. Returns the number of frames that
  // were available.
  uint32_t PopFrames(AudioDataValue* aBuffer, uint32_t aFrames,
                     bool aAudioThreadChanged) override;
  bool Ended() const override;
  bool IsIntentionallySilent() const override { return mStoppedForSeek; }

  // Call only on the ring buffer consumer thread. This is the audio callback
  // thread, or the owner thread after stream shutdown. Dropping until the
  // consumer's popped total reaches the absolute push boundary avoids racing
  // the producer over a shared remaining count.
  void DiscardPreSeekSamples();

  // When shutting down, preserve unplayed audio for the current position in
  // two scenarios:
  // - If the audio is now captured to a MediaStream, whatever is enqueued in
  // the ring buffer needs to be played out now ;
  // - If the AudioSink is shutting down because the audio is muted, it's
  // important to keep the audio around in case it's quickly unmuted,
  // and in general to keep A/V sync correct when unmuted.
  void ReenqueueUnplayedAudioDataIfNeeded();

  void CheckIsAudible(const Span<AudioDataValue>& aInterleaved,
                      size_t aChannel);

  // The audio stream resource. Used on the task queue of MDSM only.
  RefPtr<AudioStream> mAudioStream;

  // The media data time of the first audio frame that was played.
  // We can add this to the audio stream position to determine
  // the current audio data time.
  media::TimeUnit mStartTime;

  // Keep the last good position returned from the audio stream. Used to ensure
  // position returned by GetPosition() is mono-increasing in spite of audio
  // stream error. Used on the task queue of MDSM only.
  media::TimeUnit mLastGoodPosition;

  // Used on the task queue of MDSM only.
  bool mPlaying;

  // PCM frames written to the stream so far. Written on the callback thread,
  // read on the MDSM thread.
  Atomic<int64_t> mWritten;

  // True if there is any error in processing audio data like overflow.
  Atomic<bool> mErrored;

  // Absolute sample totals over the sink's lifetime, used to drop the stale
  // pre-seek audio still queued when the stream is reused across a seek.
  // mTotalSamplesPushed counts every sample enqueued to the ring buffer and is
  // maintained on the owner thread; mTotalSamplesPopped counts samples dequeued
  // for playback or discard and belongs to the ring buffer consumer. The owner
  // thread takes over as consumer after shutting down the audio stream.
  // mDiscardUpToSampleCount is the push total below which samples are stale.
  // The owner thread writes it and the ring buffer consumer reads it, so it
  // must be atomic.
  Atomic<int64_t> mDiscardUpToSampleCount{0};
  int64_t mTotalSamplesPushed = 0;
  int64_t mTotalSamplesPopped = 0;

  // True if the sink is stopped for a seek that keeps its stream running.
  // Written on the owner thread, read on the audio callback thread.
  Atomic<bool> mStoppedForSeek{false};

  const RefPtr<AbstractThread> mOwnerThread;

  // Set the playback accounting fields to their initial values.
  void InitPlaybackState();

  void ApplyPlaybackParams(const PlaybackParams& aParams);

  void ConnectAudioQueues();

  // Audio Processing objects and methods
  void OnAudioPopped();
  void OnAudioPushed(const RefPtr<AudioData>& aSample);
  void NotifyAudioNeeded();
  // Drain the converter and add the output to the processed audio queue.
  // A maximum of aMaxFrames will be added.
  uint32_t DrainConverter(uint32_t aMaxFrames = UINT32_MAX);
  already_AddRefed<AudioData> CreateAudioFromBuffer(
      AlignedAudioBuffer&& aBuffer, AudioData* aReference);
  // Add data to the processsed queue return the number of frames added.
  uint32_t PushProcessedAudio(AudioData* aData);
  uint32_t AudioQueuedInRingBufferMS() const;
  uint32_t SampleToFrame(uint32_t aSamples) const;
  UniquePtr<AudioConverter> mConverter;
  UniquePtr<SPSCQueue<AudioDataValue>> mProcessedSPSCQueue;
  MediaEventListener mAudioQueueListener;
  MediaEventListener mAudioQueueFinishListener;
  MediaEventListener mProcessedQueueListener;
  // Number of frames processed from mAudioQueue. Used to determine gaps in
  // the input stream. It indicates the time in frames since playback started
  // at the current input framerate.
  int64_t mFramesParsed;
  Maybe<RefPtr<AudioData>> mLastProcessedPacket;
  media::TimeUnit mLastEndTime;
  // Never modifed after construction.
  uint32_t mOutputRate;
  uint32_t mOutputChannels;
  AudibilityMonitor mAudibilityMonitor;
  Atomic<bool> mIsAudioDataAudible;
  MediaEventProducer<bool> mAudibleEvent;
  // Only signed on the real-time audio thread.
  MediaEventProducer<void> mAudioPopped;

  Atomic<bool> mProcessedQueueFinished;
  MediaQueue<AudioData>& mAudioQueue;
  const float mProcessedQueueThresholdMS;
};

}  // namespace mozilla

#endif  // AudioSink_h_
