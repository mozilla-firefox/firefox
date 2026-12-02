# Test signatures

The signatures in `test_remote_settings_signatures.js` are produced with the
`secp384r1` test key from `security/manager/tools/pykey.py`, which matches the
`collection_signing_ee.pem` certificate in this folder.

They are computed on the canonical JSON payload built by
`RemoteSettingsWorker.canonicalStringify()`, for example:

```json
{"collection":"main/signed","data":[],"last_modified":"1000"}
```

If the serialization changes, the signatures have to be regenerated.

## Regenerate a signature

1. Obtain the exact payloads by temporarily adding this line after the
   `canonicalStringify()` call in `validateCollectionSignature()`
   (`services/settings/RemoteSettingsClient.sys.mjs`):

   ```js
   dump(`SERIALIZED ${serialized}\n`);
   ```

   And run the test:

   ```sh
   ./mach xpcshell-test services/settings/test/unit/test_remote_settings_signatures.js
   ```

   The test stops at the first invalid signature, so you may have to repeat
   steps 1 to 3 until it passes.

2. Sign each payload (from the root of the repository):

   ```sh
   printf '%s' '<payload>' | ./mach python -c '
   import base64, sys
   sys.path.append("security/manager/tools")
   import pykey
   data = sys.stdin.buffer.read()
   sig = pykey.ECCKey("secp384r1").signRaw(b"Content-Signature:\x00" + data, pykey.HASH_SHA384)
   print(base64.urlsafe_b64encode(sig).decode())
   '
   ```

   Use `printf '%s'` and not `echo`, to avoid signing a trailing newline.
   Signing is deterministic: the same payload always gives the same signature.

3. Replace the matching `signature` values in the test file.

4. Remove the `dump()` line.
