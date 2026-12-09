const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

// Stamp an array buffer with a pattern; verified by verify_chunk below.
function init(array) {
  for (var i = 0; i < array.length; i++) {
    array[i] = i % 256;
  }
}

// The file below, PARTS copies of a PART_LENGTH blob, is larger than 2**32
// bytes to exercise potential truncation of nsIInputStream::Read's count
// parameter. The parts all share a single copy of the data, so that the file
// costs little memory.
const PART_LENGTH = 2 ** 20;
const PARTS = 2 ** 12 + 1;

// Get a large file (bigger than 4GB!)
function get_file() {
  const buff = new Uint8Array(PART_LENGTH);

  // Stamp with pattern.
  init(buff);

  const blob = new Blob([buff]);
  return new File(new Array(PARTS).fill(blob), "large");
}

function expected_byte(index) {
  return index % 256;
}

// Coprime to the 256-byte pattern so that the samples cover every byte value.
const VERIFY_STRIDE = 64 * 1024 + 1;

// Verify that the chunks the stream receives are contiguous slices of the
// file. Checking every byte in JS takes most of the test's run time, so only
// every VERIFY_STRIDE-th byte and the last byte of each chunk are checked;
// the total length is checked once the stream is done.
function verify_chunk(chunk, verification_state) {
  const start = verification_state.total_index;
  const check = j => {
    if (chunk[j] != expected_byte(start + j)) {
      throw new Error(
        `Mismatch: chunk[${j}] (${chunk[j]}) != ${expected_byte(start + j)} (total_index ${start + j})`
      );
    }
  };
  for (let j = 0; j < chunk.length; j += VERIFY_STRIDE) {
    check(j);
  }
  check(chunk.length - 1);
  verification_state.total_index += chunk.length;

  // Each 256 MiB chunk stays alive until the cycle collector frees what holds
  // it, which xpcshell rarely runs on its own. Without this, the chunks of a
  // whole file pile up and several instances of the test running in parallel
  // run out of memory.
  Cu.forceCC();
  Cu.forceGC();
}

// Pipe To Testing: Win32 can't handle the file size created in this test and OOMs.
add_task(
  {
    skip_if: () => AppConstants.platform == "win" && !Services.appinfo.is64Bit,
  },
  async () => {
    var chunk_verification_state = {
      total_index: 0,
    };

    const file = get_file();

    await file.stream().pipeTo(
      new WritableStream({
        write(chunk) {
          verify_chunk(chunk, chunk_verification_state);
        },
      })
    );
    Assert.equal(chunk_verification_state.total_index, file.size);
  }
);

// Do the same test as above, but this time don't use pipeTo.
add_task(
  {
    skip_if: () => AppConstants.platform == "win" && !Services.appinfo.is64Bit,
  },
  async () => {
    var file = get_file();

    var chunk_verification_state = {
      total_index: 0,
    };

    var streamReader = file.stream().getReader();

    while (true) {
      var res = await streamReader.read();
      if (res.done) {
        break;
      }
      var chunk = res.value;
      verify_chunk(chunk, chunk_verification_state);
    }
    Assert.equal(chunk_verification_state.total_index, file.size);
  }
);
