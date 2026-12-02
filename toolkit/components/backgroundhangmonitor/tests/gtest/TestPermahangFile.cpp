/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

#include "gtest/gtest.h"
#include "mozilla/HangDetails.h"
#include "nsDirectoryServiceDefs.h"
#include "nsDirectoryServiceUtils.h"

using namespace mozilla;

TEST(PermahangFile, RoundTrip)
{
  nsCOMPtr<nsIFile> file;
  ASSERT_TRUE(NS_SUCCEEDED(
      NS_GetSpecialDirectory(NS_OS_TEMP_DIR, getter_AddRefs(file))));
  ASSERT_TRUE(NS_SUCCEEDED(file->AppendNative("permahang_test.bin"_ns)));
  ASSERT_TRUE(
      NS_SUCCEEDED(file->CreateUnique(nsIFile::NORMAL_FILE_TYPE, 0600)));

  HangDetails details;
  details.duration() = TimeDuration::FromMilliseconds(12345);
  details.process() = "default"_ns;
  details.remoteType() = "prealloc"_ns;
  details.threadName() = "Gecko"_ns;
  details.runnableName() = "SomeRunnable"_ns;
  details.annotations().AppendElement(
      HangAnnotation(u"Key"_ns, u"Value \u00e9"_ns));

  const char strings[] = "buffered";
  details.stack().strbuffer().AppendElements(
      reinterpret_cast<const int8_t*>(strings), sizeof(strings));

  auto& stack = details.stack().stack();
  stack.AppendElement(HangEntry(nsCString("label")));
  stack.AppendElement(HangEntryBufOffset(0));
  stack.AppendElement(HangEntryProgCounter(
      reinterpret_cast<uintptr_t>(&ReadHangDetailsFromFile)));
  stack.AppendElement(HangEntryProgCounter(1));
  stack.AppendElement(HangEntryContent());
  stack.AppendElement(HangEntryJit());
  stack.AppendElement(HangEntryWasm());
  stack.AppendElement(HangEntryChromeScript());
  stack.AppendElement(HangEntrySuppressed());

  ASSERT_TRUE(WriteHangDetailsToFile(details, file).isOk());
  auto result = ReadHangDetailsFromFile(file);
  file->Remove(false);
  ASSERT_TRUE(result.isOk());
  HangDetails read = result.unwrap();

  EXPECT_EQ(read.duration().ToMilliseconds(), 12345);
  EXPECT_TRUE(read.process().EqualsLiteral("default"));
  EXPECT_TRUE(read.remoteType().EqualsLiteral("prealloc"));
  EXPECT_TRUE(read.threadName().EqualsLiteral("Gecko"));
  EXPECT_TRUE(read.runnableName().EqualsLiteral("SomeRunnable"));

  ASSERT_EQ(read.annotations().Length(), 2u);
  EXPECT_TRUE(read.annotations()[0].name().EqualsLiteral("Unrecovered"));
  EXPECT_TRUE(read.annotations()[1].name().EqualsLiteral("Key"));
  EXPECT_TRUE(read.annotations()[1].value().Equals(u"Value \u00e9"_ns));

  const auto& readStack = read.stack().stack();
  ASSERT_EQ(readStack.Length(), 9u);
  ASSERT_EQ(readStack[0].type(), HangEntry::TnsCString);
  EXPECT_TRUE(readStack[0].get_nsCString().EqualsLiteral("label"));
  ASSERT_EQ(readStack[1].type(), HangEntry::TnsCString);
  EXPECT_TRUE(readStack[1].get_nsCString().EqualsLiteral("buffered"));
  ASSERT_EQ(readStack[2].type(), HangEntry::THangEntryModOffset);
  EXPECT_EQ(readStack[2].get_HangEntryModOffset().module(), 0u);
  EXPECT_EQ(readStack[3].type(), HangEntry::THangEntryProgCounter);
  EXPECT_EQ(readStack[4].type(), HangEntry::THangEntryContent);
  EXPECT_EQ(readStack[5].type(), HangEntry::THangEntryJit);
  EXPECT_EQ(readStack[6].type(), HangEntry::THangEntryWasm);
  EXPECT_EQ(readStack[7].type(), HangEntry::THangEntryChromeScript);
  EXPECT_EQ(readStack[8].type(), HangEntry::THangEntrySuppressed);

  const auto& modules = read.stack().modules();
  ASSERT_EQ(modules.Length(), 1u);
  EXPECT_FALSE(modules[0].name().IsEmpty());
  EXPECT_TRUE(modules[0].breakpadId().Equals(
      details.stack().modules()[0].breakpadId()));
}
