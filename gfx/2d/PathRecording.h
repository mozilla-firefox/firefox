/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef MOZILLA_GFX_PATHRECORDING_H_
#define MOZILLA_GFX_PATHRECORDING_H_

#include "2D.h"
#include "PathHelpers.h"
#include "RecordingTypes.h"
#include "mozilla/Vector.h"

namespace mozilla {
namespace gfx {

class PathOps {
 public:
  PathOps() = default;

  template <class S>
  explicit PathOps(S& aStream);

  PathOps(const PathOps& aOther) {
    MOZ_RELEASE_ASSERT(
        mPathData.append(aOther.mPathData.begin(), aOther.mPathData.length()));
  }
  PathOps& operator=(const PathOps&) = delete;  // assign using std::move()!

  PathOps(PathOps&& aOther) = default;
  PathOps& operator=(PathOps&& aOther) = default;

  template <class S>
  void Record(S& aStream) const;

  bool StreamToSink(PathSink& aPathSink) const;

  bool CheckedStreamToSink(PathSink& aPathSink) const;

  void TransformedCopyTo(const Matrix& aTransform, PathOps& aDest) const;

  void TransformInPlace(const Matrix& aTransform);

  size_t NumberOfOps() const;

  void Clear() { mPathData.clear(); }

 private:
  // Each op is a single byte followed by its parameters, so the parameters are
  // not aligned.
  enum class OpType : uint8_t {
    OP_MOVETO = 0,
    OP_LINETO,
    OP_BEZIERTO,
    OP_QUADRATICBEZIERTO,
    OP_ARC_CW,
    OP_ARC_CCW,
    OP_CLOSE,
    OP_INVALID
  };

  template <typename T>
  void AppendPathOp(const T& aOpData) {
    MOZ_RELEASE_ASSERT(
        mPathData.append((const uint8_t*)(&aOpData), sizeof(aOpData)));
  }

  template <typename T>
  void AppendPathOp(const OpType& aOpType, const T& aOpParams) {
    MOZ_RELEASE_ASSERT(mPathData.reserve(mPathData.length() + sizeof(aOpType) +
                                         sizeof(aOpParams)));
    mPathData.infallibleAppend((const uint8_t*)&aOpType, sizeof(aOpType));
    mPathData.infallibleAppend((const uint8_t*)&aOpParams, sizeof(aOpParams));
  }

  struct TwoPoints {
    Point p1;
    Point p2;
  };

  struct ThreePoints {
    Point p1;
    Point p2;
    Point p3;
  };

  struct ArcParams {
    Matrix transform;
    float startAngle;
    float endAngle;

    Point GetOrigin() const { return transform.GetTranslation(); }
    Maybe<float> GetRadius() const;

    void ToSink(PathSink& aPathSink, bool aAntiClockwise) const;
  };

 public:
  void MoveTo(const Point& aPoint) { AppendPathOp(OpType::OP_MOVETO, aPoint); }

  void LineTo(const Point& aPoint) { AppendPathOp(OpType::OP_LINETO, aPoint); }

  void BezierTo(const Point& aCP1, const Point& aCP2, const Point& aCP3) {
    AppendPathOp(OpType::OP_BEZIERTO, ThreePoints{aCP1, aCP2, aCP3});
  }

  void QuadraticBezierTo(const Point& aCP1, const Point& aCP2) {
    AppendPathOp(OpType::OP_QUADRATICBEZIERTO, TwoPoints{aCP1, aCP2});
  }

  void Arc(const Matrix& aTransform, float aStartAngle, float aEndAngle,
           bool aAntiClockwise) {
    AppendPathOp(aAntiClockwise ? OpType::OP_ARC_CCW : OpType::OP_ARC_CW,
                 ArcParams{aTransform, aStartAngle, aEndAngle});
  }

  void Arc(const Point& aOrigin, float aRadius, float aStartAngle,
           float aEndAngle, bool aAntiClockwise) {
    Arc(Matrix(aRadius, 0.0f, 0.0f, aRadius, aOrigin.x, aOrigin.y), aStartAngle,
        aEndAngle, aAntiClockwise);
  }

  void Close() { AppendPathOp(OpType::OP_CLOSE); }

  Maybe<Path::Circle> AsCircle() const;
  Maybe<Path::Line> AsLine() const;
  Maybe<Rect> AsRect() const;

  bool IsActive() const { return !mPathData.empty(); }

  bool IsEmpty() const;

 private:
  // PathOps are not really kept around so we choose 256 bytes
  // to fit a reasonable number of ops. Subtract out the
  // size of mozilla::Vector which is at most 4*8 bytes
  // so that the total size of the allocation is 256.
  static constexpr size_t kInlineStorage = 256 - 4 * 8;
  mozilla::Vector<uint8_t, kInlineStorage> mPathData;
};

template <class S>
PathOps::PathOps(S& aStream) {
  ReadVector(aStream, mPathData);
}

template <class S>
inline void PathOps::Record(S& aStream) const {
  WriteVector(aStream, mPathData);
}

class PathRecording;
class DrawEventRecorderPrivate;

class PathBuilderRecording final : public PathBuilder {
 public:
  MOZ_DECLARE_REFCOUNTED_VIRTUAL_TYPENAME(PathBuilderRecording, override)

  PathBuilderRecording(BackendType aBackend, FillRule aFillRule);
  PathBuilderRecording(BackendType aBackend, FillRule aFillRule,
                       already_AddRefed<PathRecording> aPath);

  /* Move the current point in the path, any figure currently being drawn will
   * be considered closed during fill operations, however when stroking the
   * closing line segment will not be drawn.
   */
  void MoveTo(const Point& aPoint) final;

  /* Add a linesegment to the current figure */
  void LineTo(const Point& aPoint) final;

  /* Add a cubic bezier curve to the current figure */
  void BezierTo(const Point& aCP1, const Point& aCP2, const Point& aCP3) final;

  /* Add a quadratic bezier curve to the current figure */
  void QuadraticBezierTo(const Point& aCP1, const Point& aCP2) final;

  /* Close the current figure, this will essentially generate a line segment
   * from the current point to the starting point for the current figure
   */
  void Close() final;

  /* Add an arc to the current figure */
  void Arc(const Point& aOrigin, float aRadius, float aStartAngle,
           float aEndAngle, bool aAntiClockwise) final;

  already_AddRefed<Path> Finish() final;

  void Reset(FillRule aFillRule) final;

  void RecyclePath(already_AddRefed<Path> aPath) final;

  void Transform(const Matrix& aTransform) final;

  BackendType GetBackendType() const final { return BackendType::RECORDING; }

  bool IsActive() const final;

  Maybe<Path::Circle> AsCircle() const final;
  Maybe<Path::Line> AsLine() const final;

 private:
  friend class PathRecording;

  BackendType mBackendType;
  RefPtr<PathRecording> mPath;
};

class PathRecording final : public Path {
 public:
  MOZ_DECLARE_REFCOUNTED_VIRTUAL_TYPENAME(PathRecording, override)

  PathRecording(BackendType aBackend, FillRule aFillRule);
  PathRecording(BackendType aBackend, FillRule aFillRule,
                const Point& aCurrentPoint, const Point& aBeginPoint,
                const PathOps& aPathOps = PathOps());

  ~PathRecording();

  BackendType GetBackendType() const final { return BackendType::RECORDING; }
  already_AddRefed<PathBuilder> CopyToBuilder(
      FillRule aFillRule, already_AddRefed<PathBuilder> aBuilder) const final;
  already_AddRefed<PathBuilder> TransformedCopyToBuilder(
      const Matrix& aTransform, FillRule aFillRule,
      already_AddRefed<PathBuilder> aBuilder) const final;
  already_AddRefed<PathBuilder> MoveToBuilder(
      FillRule aFillRule, already_AddRefed<PathBuilder> aBuilder) final;

  bool ContainsPoint(const Point& aPoint,
                     const Matrix& aTransform) const final {
    EnsurePath();
    return mPath->ContainsPoint(aPoint, aTransform);
  }
  bool StrokeContainsPoint(const StrokeOptions& aStrokeOptions,
                           const Point& aPoint,
                           const Matrix& aTransform) const final {
    EnsurePath();
    return mPath->StrokeContainsPoint(aStrokeOptions, aPoint, aTransform);
  }

  Rect GetBounds(const Matrix& aTransform = Matrix()) const final {
    EnsurePath();
    return mPath->GetBounds(aTransform);
  }

  Rect GetStrokedBounds(const StrokeOptions& aStrokeOptions,
                        const Matrix& aTransform = Matrix()) const final {
    EnsurePath();
    return mPath->GetStrokedBounds(aStrokeOptions, aTransform);
  }

  Maybe<Path::Circle> AsCircle() const final { return mPathOps.AsCircle(); }
  Maybe<Path::Line> AsLine() const final { return mPathOps.AsLine(); }
  Maybe<Rect> AsRect() const final { return mPathOps.AsRect(); }

  void StreamToSink(PathSink* aSink) const final {
    mPathOps.StreamToSink(*aSink);
  }

  bool IsEmpty() const final { return mPathOps.IsEmpty(); }

 private:
  friend class DrawTargetWrapAndRecord;
  friend class DrawTargetRecording;
  friend class RecordedPathCreation;
  friend class PathBuilderRecording;

  void EnsurePath() const;
  void ResetCachedState();

  BackendType mBackendType;
  mutable RefPtr<Path> mPath;
  PathOps mPathOps;

  // Event recorders that have this path in their event stream.
  std::vector<RefPtr<DrawEventRecorderPrivate>> mStoredRecorders;
};

inline bool PathBuilderRecording::IsActive() const {
  return mPath->mPathOps.IsActive();
}

inline Maybe<Path::Circle> PathBuilderRecording::AsCircle() const {
  return mPath->mPathOps.AsCircle();
}

inline Maybe<Path::Line> PathBuilderRecording::AsLine() const {
  return mPath->mPathOps.AsLine();
}

}  // namespace gfx
}  // namespace mozilla

#endif /* MOZILLA_GFX_PATHRECORDING_H_ */
