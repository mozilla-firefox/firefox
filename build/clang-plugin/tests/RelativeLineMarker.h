#line 1 RELATIVE_LINE_MARKER_NAME
struct RELATIVE_LINE_MARKER_CTOR {
#if RELATIVE_LINE_MARKER_IN_THIRD_PARTY
  RELATIVE_LINE_MARKER_CTOR(int);
#else
  RELATIVE_LINE_MARKER_CTOR(int); // expected-error-re {{bad implicit conversion constructor for 'Relative{{.*}}FirstPartyCtor'}} expected-note {{consider adding the explicit keyword to the constructor}}
#endif
};
#undef RELATIVE_LINE_MARKER_NAME
#undef RELATIVE_LINE_MARKER_CTOR
#undef RELATIVE_LINE_MARKER_IN_THIRD_PARTY
