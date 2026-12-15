#[cfg(not(target_has_atomic = "64"))]
use core::sync::atomic::AtomicU32;
#[cfg(target_has_atomic = "64")]
use core::sync::atomic::AtomicU64;
use core::sync::atomic::Ordering;

/// A 64-bit value which threads can read and write at the same time, with relaxed
/// ordering. Readers can see a mix of old and new values from concurrent writes, so
/// the users of this type check with a sequence number or a state that no write
/// overlapped their reads.
///
/// On targets with 64-bit atomics this is an `AtomicU64`, whose relaxed loads and
/// stores compile to plain loads and stores. Other targets store two `AtomicU32`
/// halves.
#[derive(Default)]
pub struct AtomicWord {
    #[cfg(target_has_atomic = "64")]
    value: AtomicU64,
    #[cfg(not(target_has_atomic = "64"))]
    halves: [AtomicU32; 2],
}

impl AtomicWord {
    #[inline(always)]
    pub fn load(&self) -> u64 {
        #[cfg(target_has_atomic = "64")]
        {
            self.value.load(Ordering::Relaxed)
        }
        #[cfg(not(target_has_atomic = "64"))]
        {
            let low = self.halves[0].load(Ordering::Relaxed);
            let high = self.halves[1].load(Ordering::Relaxed);
            u64::from(low) | (u64::from(high) << 32)
        }
    }

    #[inline(always)]
    pub fn store(&self, value: u64) {
        #[cfg(target_has_atomic = "64")]
        {
            self.value.store(value, Ordering::Relaxed)
        }
        #[cfg(not(target_has_atomic = "64"))]
        {
            self.halves[0].store(value as u32, Ordering::Relaxed);
            self.halves[1].store((value >> 32) as u32, Ordering::Relaxed);
        }
    }
}
