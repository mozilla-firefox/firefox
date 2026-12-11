#[derive(Debug, Clone)]
pub enum UnwindResult<R> {
    ExecRule(R),
    /// Execute the rule without caching it for the address.
    ExecRuleUncached(R),
    Uncacheable(u64),
    /// The step failed because of the current register values, not because of the
    /// unwind information alone, so nothing is cached for this address.
    UncacheableError(crate::Error),
    /// Like `Uncacheable`, but the frame was a signal trampoline: the address is where its
    /// caller was interrupted, not a return address.
    Interrupted(u64),
}
