use super::{AuxvError, AuxvPair, auxv_key};
use libc::c_ulong;
use std::io;

/// An iterator returning auxv key-value pairs produced by the "/proc/pid/auxv" format
pub(super) struct ProcfsAuxvIter<R>(Option<R>);

impl<R> ProcfsAuxvIter<R> {
    pub(super) fn new(reader: R) -> Self {
        Self(Some(reader))
    }
}

impl<R: io::Read> ProcfsAuxvIter<R> {
    fn next_result(&mut self) -> Result<Option<AuxvPair>, AuxvError> {
        // take() the reader to ensure None or Some(Err) will fuse the iterator
        let Some(mut reader) = self.0.take() else {
            return Ok(None);
        };

        let mut buf = [0u8; size_of::<c_ulong>()];

        reader.read_exact(&mut buf).map_err(AuxvError::IOError)?;
        let key = c_ulong::from_ne_bytes(buf);
        reader.read_exact(&mut buf).map_err(AuxvError::IOError)?;
        let value = c_ulong::from_ne_bytes(buf);

        if key == auxv_key::AT_NULL {
            return Ok(None);
        }

        self.0 = Some(reader);

        Ok(Some(AuxvPair { key, value }))
    }
}

impl<R: io::Read> Iterator for ProcfsAuxvIter<R> {
    type Item = Result<AuxvPair, AuxvError>;
    fn next(&mut self) -> Option<Self::Item> {
        self.next_result().transpose()
    }
}
