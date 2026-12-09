/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <cstring>

#include "gtest/gtest.h"
#include "mozilla/net/DNS.h"
#include "mozilla/net/neqo_glue_ffi_generated.h"
#include "nsError.h"
#include "prio.h"

using mozilla::net::NetAddr;

static nsresult CollectSendAddr(void* aContext, uint16_t aFamily,
                                const uint8_t* aAddr, uint16_t aPort,
                                uint32_t aFlowinfo, uint32_t aScopeId,
                                const uint8_t*, uint32_t) {
  return mozilla::net::RawBytesToNetAddr(aFamily, aAddr, aPort, aFlowinfo,
                                         aScopeId,
                                         static_cast<NetAddr*>(aContext));
}

static void ExpectRoundTrip(const NetAddr& aAddr) {
  NetAddr result;
  ASSERT_EQ(mozilla::net::neqo_glue_test_netaddr_send_roundtrip(
                &aAddr, &result, CollectSendAddr),
            NS_OK);
  EXPECT_EQ(result.raw.family, aAddr.raw.family);
  if (aAddr.raw.family == AF_INET6) {
    EXPECT_EQ(result.inet6.port, aAddr.inet6.port);
    EXPECT_EQ(0, memcmp(result.inet6.ip.u8, aAddr.inet6.ip.u8, 16));
    EXPECT_EQ(result.inet6.flowinfo, 0U);
    EXPECT_EQ(result.inet6.scope_id, aAddr.inet6.scope_id);
  } else {
    EXPECT_EQ(result.inet.port, aAddr.inet.port);
    EXPECT_EQ(result.inet.ip, aAddr.inet.ip);
  }
}

TEST(TestNeqoNetAddr, IPv6LinkLocalKeepsScopeDropsFlowinfo)
{
  NetAddr addr;
  addr.inet6.family = AF_INET6;
  addr.inet6.port = htons(4433);
  addr.inet6.flowinfo = 0x12345;
  const uint8_t ip[16] = {0xfe, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1};
  memcpy(addr.inet6.ip.u8, ip, sizeof(ip));
  addr.inet6.scope_id = 7;
  ExpectRoundTrip(addr);
}

TEST(TestNeqoNetAddr, IPv4)
{
  NetAddr addr;
  addr.inet.family = AF_INET;
  addr.inet.port = htons(443);
  addr.inet.ip = htonl(0x7f000001);
  ExpectRoundTrip(addr);
}
