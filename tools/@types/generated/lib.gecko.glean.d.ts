/**
 * NOTE: Do not modify this file by hand.
 * Content was generated from glean .yaml files.
 * If you're updating some of the sources, see README for instructions.
 */

interface GleanImpl {

  a11y: {
    alwaysUnderlineLinks: GleanBoolean;
    backplate: GleanBoolean;
    consumers: GleanCustomDistribution;
    hcmBackground: GleanQuantity;
    hcmForeground: GleanQuantity;
    instantiators: GleanString;
    invertColors: GleanBoolean;
    theme: Record<"always"|"default"|"never", GleanBoolean>;
    treeUpdateTiming: GleanTimingDistribution;
  }

  fullscreen: {
    change: GleanTimingDistribution;
  }

  browserApplicationmenu: {
    setAsDefault: GleanEventNoExtras;
  }

  browserEngagement: {
    bookmarksToolbarBookmarkAdded: GleanCounter;
    bookmarksToolbarBookmarkOpened: GleanCounter;
    totalTopVisits: Record<"false"|"true", GleanCounter>;
    sessionrestoreInterstitial: Record<string, GleanCounter>;
    tabExplicitUnload: GleanEventWithExtras<{ all_tabs_unloaded?: string|boolean, memory_after?: string|number, memory_before?: string|number, tabs_unloaded?: string|number, time_to_unload_in_ms?: string|number, unload_selected_tab?: string|boolean }>;
    tabReloadCount: GleanCounter;
    tabUnloadCount: GleanCounter;
    tabUnloadToReload: GleanTimingDistribution;
    activeTicks: GleanCounter;
    activeTicksNonSynthesized: GleanCounter;
    consecutiveActiveTicks: Record<"active_ticks"|"active_ticks_non_synthesized", GleanCustomDistribution>;
    inactivePeriodDuration: Record<"active_ticks"|"active_ticks_non_synthesized", GleanTimingDistribution>;
    loadedTabCount: GleanCustomDistribution;
    maxConcurrentTabCount: GleanQuantity;
    maxConcurrentTabPinnedCount: GleanQuantity;
    maxConcurrentVerticalTabCount: GleanQuantity;
    maxConcurrentVerticalTabPinnedCount: GleanQuantity;
    maxConcurrentWindowCount: GleanQuantity;
    profileCount: GleanQuantity;
    tabCount: GleanCustomDistribution;
    tabOpenEventCount: GleanCounter;
    tabPinnedEventCount: GleanCounter;
    unfilteredUriCount: GleanCounter;
    uniqueDomainsCount: GleanQuantity;
    uriCount: GleanCounter;
    uriCountNormalMode: GleanCounter;
    verticalTabOpenEventCount: GleanCounter;
    verticalTabPinnedEventCount: GleanCounter;
    windowOpenEventCount: GleanCounter;
    sessionTimeExcludingSuspend: GleanQuantity;
    sessionTimeIncludingSuspend: GleanQuantity;
  }

  browserTimings: {
    newWindow: GleanTimingDistribution;
    pageLoad: GleanTimingDistribution;
    pageReloadNormal: GleanTimingDistribution;
    pageReloadSkipCache: GleanTimingDistribution;
    startupTimeline: Record<"blankWindowShown"|"delayedStartupFinished"|"delayedStartupStarted", GleanQuantity>;
    tabClick: GleanTimingDistribution;
    lastShutdown: GleanQuantity;
  }

  networking: {
    captivePortalBannerDisplayTime: Record<"abort"|"dismiss"|"success", GleanCounter>;
    captivePortalBannerDisplayed: GleanCounter;
    cacheMetadataFirstReadTime: GleanTimingDistribution;
    cacheMetadataSecondReadTime: GleanTimingDistribution;
    cacheMetadataSize: GleanMemoryDistribution;
    cookieAccessFixupDiff: GleanCustomDistribution;
    cookieChipsPartitionLimitOverflow: GleanCustomDistribution;
    cookieCountPartByKey: GleanCustomDistribution;
    cookieCountPartitioned: GleanCustomDistribution;
    cookieCountTotal: GleanCustomDistribution;
    cookieCountUnpartByKey: GleanCustomDistribution;
    cookieCountUnpartitioned: GleanCustomDistribution;
    cookieCreationFixupDiff: GleanCustomDistribution;
    cookieDbValidation: Record<"eOK"|"eRejectedAttributeDomainOversize"|"eRejectedAttributeExpiryOversize"|"eRejectedAttributePathOversize"|"eRejectedEmptyNameAndValue"|"eRejectedForNonSameSiteness"|"eRejectedHttpOnlyButFromScript"|"eRejectedInvalidCharName"|"eRejectedInvalidCharValue"|"eRejectedInvalidDomain"|"eRejectedInvalidPath"|"eRejectedInvalidPrefix"|"eRejectedNameValueOversize"|"eRejectedNoneRequiresSecure"|"eRejectedPartitionedRequiresSecure"|"eRejectedSecureButNonHttps", GleanCounter>;
    cookiePurgeEntryMax: GleanCustomDistribution;
    cookiePurgeMax: GleanCustomDistribution;
    cookieTimestampFixedCount: Record<"creationTime"|"lastAccessed", GleanCounter>;
    dnsFailedLookupTime: GleanTimingDistribution;
    dnsLookupTime: GleanTimingDistribution;
    dnsNativeCount: Record<"https_private"|"https_regular"|"private"|"regular", GleanCounter>;
    dnsNativeHttpsCallTime: GleanTimingDistribution;
    dnsRenewalTime: GleanTimingDistribution;
    dnsRenewalTimeForTtl: GleanTimingDistribution;
    dohDdrDiscovery: Record<"cert_match"|"connection"|"dohpath"|"svcb_result"|"total", GleanCounter>;
    dohDdrResult: Record<"network_changed"|"no_cert_match"|"no_connection"|"no_dohpath"|"no_native_support"|"no_resolver_addrs"|"no_svcb"|"query_failed"|"success"|"tls_failed", GleanCounter>;
    http3ChannelOnstartSuccess: GleanDualLabeledCounter;
    http1DownloadThroughput: GleanCustomDistribution;
    http1DownloadThroughput100: GleanCustomDistribution;
    http1DownloadThroughput1050: GleanCustomDistribution;
    http1DownloadThroughput50100: GleanCustomDistribution;
    http1UploadThroughput: GleanCustomDistribution;
    http1UploadThroughput100: GleanCustomDistribution;
    http1UploadThroughput1050: GleanCustomDistribution;
    http1UploadThroughput50100: GleanCustomDistribution;
    http2DownloadThroughput: GleanCustomDistribution;
    http2DownloadThroughput100: GleanCustomDistribution;
    http2DownloadThroughput1050: GleanCustomDistribution;
    http2DownloadThroughput50100: GleanCustomDistribution;
    http2UploadThroughput: GleanCustomDistribution;
    http2UploadThroughput100: GleanCustomDistribution;
    http2UploadThroughput1050: GleanCustomDistribution;
    http2UploadThroughput50100: GleanCustomDistribution;
    http3CongestionEventCount: GleanCustomDistribution;
    http3CongestionEventReason: Record<"ecn-ce"|"loss", GleanCounter>;
    http3CongestionWindowGrowth: Record<"had_growth"|"no_growth"|"no_growth_but_exit"|"no_growth_then_exit_then_growth", GleanCounter>;
    http3ConnectionCloseReason: Record<"AckedUnsentPacket"|"Application"|"ApplicationError"|"ConnectionIdLimitExceeded"|"ConnectionIdsExhausted"|"ConnectionRefused"|"ConnectionState"|"CryptoAlert"|"CryptoBufferExceeded"|"CryptoError"|"DecodingFrame"|"DecryptError"|"DisabledVersion"|"EchRetry"|"FinalSizeError"|"FlowControlError"|"FrameEncodingError"|"IdleTimeout"|"IntegerOverflow"|"InternalError"|"InvalidInput"|"InvalidMigration"|"InvalidPacket"|"InvalidResumptionToken"|"InvalidRetry"|"InvalidStreamId"|"InvalidToken"|"KeyUpdateBlocked"|"KeysDiscarded"|"KeysExhausted"|"KeysPending"|"NoAvailablePath"|"NoError"|"NoMoreData"|"NotAvailable"|"NotConnected"|"PacketNumberOverlap"|"PeerApplicationError"|"PeerError"|"ProtocolViolation"|"QlogError"|"StatelessReset"|"StreamLimitError"|"StreamStateError"|"TooManyPtos"|"TooMuchData"|"TransportParameterError"|"UnexpectedMessage"|"UnknownConnectionId"|"UnknownFrameType"|"VersionNegotiation"|"WrongRole", GleanCounter>;
    http3DownloadThroughput: GleanCustomDistribution;
    http3DownloadThroughput100: GleanCustomDistribution;
    http3DownloadThroughput1050: GleanCustomDistribution;
    http3DownloadThroughput50100: GleanCustomDistribution;
    http3EcnCeEct0RatioReceived: GleanCustomDistribution;
    http3EcnCeEct0RatioSent: GleanCustomDistribution;
    http3EcnEctReceived: Record<"ce-only"|"ect0"|"ect0-and-ce"|"ect0-and-ect1"|"ect1"|"ect1-and-ce"|"none", GleanCounter>;
    http3EcnPathCapability: Record<"black-hole"|"bleaching"|"capable"|"received-unsent-ect-1", GleanCounter>;
    http3FinalCwnd: GleanMemoryDistribution;
    http3FinalWMax: GleanMemoryDistribution;
    http3HystartCssEntries: Record<"exited_ce"|"exited_hystart"|"not_exited", GleanCustomDistribution>;
    http3HystartCssRoundsFinished: Record<"exited_ce"|"exited_hystart"|"not_exited", GleanCustomDistribution>;
    http3LossRatio: GleanCustomDistribution;
    http3LossRatioFiltered: GleanCustomDistribution;
    http3MaxConsecutivePtos: GleanCustomDistribution;
    http3MaxConsecutivePtosByReason: Record<"Ack"|"CloseOther"|"Discarded"|"IdleTimeout"|"TooManyPtos", GleanCustomDistribution>;
    http3MinRtt: GleanCustomDistribution;
    http3PeerMaxUdpPayload: GleanCustomDistribution;
    http3QuicFrameCount: Record<"ack_frequency_rx"|"ack_frequency_tx"|"ack_rx"|"ack_tx"|"connection_close_rx"|"connection_close_tx"|"crypto_rx"|"crypto_tx"|"data_blocked_rx"|"data_blocked_tx"|"datagram_rx"|"datagram_tx"|"handshake_done_rx"|"handshake_done_tx"|"max_data_rx"|"max_data_tx"|"max_stream_data_rx"|"max_stream_data_tx"|"max_streams_rx"|"max_streams_tx"|"new_connection_id_rx"|"new_connection_id_tx"|"new_token_rx"|"new_token_tx"|"padding_rx"|"padding_tx"|"path_challenge_rx"|"path_challenge_tx"|"path_response_rx"|"path_response_tx"|"ping_rx"|"ping_tx"|"reset_stream_rx"|"reset_stream_tx"|"retire_connection_id_rx"|"retire_connection_id_tx"|"stop_sending_rx"|"stop_sending_tx"|"stream_data_blocked_rx"|"stream_data_blocked_tx"|"stream_rx"|"stream_tx"|"streams_blocked_rx"|"streams_blocked_tx", GleanCounter>;
    http3QuicVersion: Record<"v1"|"v2", GleanCounter>;
    http3Rtt: GleanCustomDistribution;
    http3RttVar: GleanCustomDistribution;
    http3SearchEmptyBufferBdpEstimate: GleanMemoryDistribution;
    http3SearchFirstRttVsMinRtt: GleanCustomDistribution;
    http3SearchFirstRttVsSecondRtt: GleanCustomDistribution;
    http3SearchFullBufferBdpEstimate: GleanMemoryDistribution;
    http3SearchLookbackBins: GleanCustomDistribution;
    http3SearchMaxNormDiff: Record<"exited_ce"|"exited_search"|"not_exited", GleanCustomDistribution>;
    http3SearchMaxPassedBins: GleanCustomDistribution;
    http3SearchResetCount: Record<"exited_ce"|"exited_search"|"not_exited", GleanCustomDistribution>;
    http3SearchRttInflated: Record<"inflated"|"never_inflated", GleanCounter>;
    http3SearchZeroBytesSent: Record<"exited_ce"|"exited_search"|"not_exited", GleanCustomDistribution>;
    http3SlowStartExitAccuracy: Record<"ce_exit"|"heuristic_exit", GleanCustomDistribution>;
    http3SlowStartExitAccuracyWMax: Record<"ce_exit"|"heuristic_exit", GleanCustomDistribution>;
    http3SlowStartExitCwnd: GleanMemoryDistribution;
    http3SlowStartExitDirectionHeuristic: Record<"exact"|"overshoot"|"undershoot", GleanCounter>;
    http3SlowStartExitDirectionLoss: Record<"exact"|"overshoot"|"undershoot", GleanCounter>;
    http3SlowStartExitReason: Record<"ce"|"heuristic", GleanCounter>;
    http3SlowStartExited: Record<"exited"|"not_exited", GleanCounter>;
    http3SlowStartExitedFiltered: Record<"exited"|"not_exited", GleanCounter>;
    http3SpuriousCongestionEventRatio: GleanCustomDistribution;
    http3UdpDatagramSegmentSizeReceived: GleanMemoryDistribution;
    http3UdpDatagramSegmentSizeSent: GleanMemoryDistribution;
    http3UdpDatagramSegmentsReceived: GleanCustomDistribution;
    http3UdpDatagramSegmentsSent: GleanCustomDistribution;
    http3UdpDatagramSizeReceived: GleanMemoryDistribution;
    http3UdpDatagramSizeSent: GleanMemoryDistribution;
    http3UploadThroughput: GleanCustomDistribution;
    http3UploadThroughput100: GleanCustomDistribution;
    http3UploadThroughput1050: GleanCustomDistribution;
    http3UploadThroughput110: GleanCustomDistribution;
    http3UploadThroughput50100: GleanCustomDistribution;
    httpChannelDisposition: Record<"http_cancelled"|"http_disk"|"http_net_early_fail"|"http_net_late_fail"|"http_net_ok"|"https_cancelled"|"https_disk"|"https_net_early_fail"|"https_net_late_fail"|"https_net_ok", GleanCounter>;
    httpChannelDispositionDisabledNoReason: Record<"cancel"|"disk"|"net_early_fail"|"net_late_fail"|"net_ok", GleanCounter>;
    httpChannelDispositionDisabledUpgrade: Record<"cancel"|"disk"|"net_early_fail"|"net_late_fail"|"net_ok", GleanCounter>;
    httpChannelDispositionDisabledWont: Record<"cancel"|"disk"|"net_early_fail"|"net_late_fail"|"net_ok", GleanCounter>;
    httpChannelDispositionEnabledNoReason: Record<"cancel"|"disk"|"net_early_fail"|"net_late_fail"|"net_ok", GleanCounter>;
    httpChannelDispositionEnabledUpgrade: Record<"cancel"|"disk"|"net_early_fail"|"net_late_fail"|"net_ok", GleanCounter>;
    httpChannelDispositionEnabledWont: Record<"cancel"|"disk"|"net_early_fail"|"net_late_fail"|"net_ok", GleanCounter>;
    httpChannelDispositionUpgrade: GleanDualLabeledCounter;
    httpChannelOnstartStatus: Record<"fail"|"successful", GleanCounter>;
    httpChannelOnstartSuccessHttpsRr: Record<"failure"|"failure_ech_used"|"success"|"success_ech_used", GleanCounter>;
    httpChannelPageOpenToFirstSent: GleanTimingDistribution;
    httpChannelPageOpenToFirstSentHttpsRr: GleanTimingDistribution;
    httpChannelSubOpenToFirstSent: GleanTimingDistribution;
    httpChannelSubOpenToFirstSentHttpsRr: GleanTimingDistribution;
    httpOnstartSuspendTotalTime: GleanTimingDistribution;
    httpRedirectToSchemeSubresource: Record<string, GleanCounter>;
    httpRedirectToSchemeTopLevel: Record<string, GleanCounter>;
    httpResponseStatusCode: Record<"200_ok"|"301_moved_permanently"|"302_found"|"304_not_modified"|"307_temporary_redirect"|"308_permanent_redirect"|"400_bad_request"|"401_unauthorized"|"403_forbidden"|"404_not_found"|"421_misdirected_request"|"425_too_early"|"429_too_many_requests"|"other"|"other_4xx"|"other_5xx", GleanCounter>;
    httpResponseVersion: Record<"http_1"|"http_2"|"http_3"|"unknown", GleanCounter>;
    httpToHttpsUpgradeReason: Record<"already_https"|"csp_uir"|"hsts"|"https_first_schemeless_upgrade"|"https_first_schemeless_upgrade_downgrade"|"https_first_upgrade"|"https_first_upgrade_downgrade"|"https_only_upgrade"|"https_only_upgrade_downgrade"|"https_rr"|"no_upgrade"|"no_upgrade_https"|"not_initialized"|"not_initialized_https"|"skip_upgrade"|"upgrade_exception"|"web_extension_upgrade", GleanCounter>;
    httpsHttpOrLocal: Record<"load_is_http"|"load_is_http_for_local_domain"|"load_is_https", GleanCounter>;
    httpsRrPresented: Record<"none"|"presented"|"presented_with_http3", GleanCounter>;
    localNetworkAccess: Record<"failure"|"private_to_local_http"|"private_to_local_https"|"public_to_local_http"|"public_to_local_https"|"public_to_private_http"|"public_to_private_https"|"success", GleanCounter>;
    localNetworkAccessConnection: GleanEventWithExtras<{ initiator?: string, is_secure_context?: string|boolean, load_success?: string|boolean, prompt_action?: string, protocol?: string, target_host?: string, target_ip?: string, target_port?: string|number, top_level_site?: string }>;
    localNetworkAccessPromptsShown: Record<"local_network"|"local_network_cross_site"|"localhost"|"localhost_cross_site", GleanCounter>;
    localNetworkBlockedTracker: GleanCounter;
    osSocketLimitReached: GleanCounter;
    prcloseUdpBlockingTimeConnectivityChange: GleanTimingDistribution;
    prcloseUdpBlockingTimeLinkChange: GleanTimingDistribution;
    prcloseUdpBlockingTimeNormal: GleanTimingDistribution;
    prcloseUdpBlockingTimeOffline: GleanTimingDistribution;
    prcloseUdpBlockingTimeShutdown: GleanTimingDistribution;
    proxyFastPathUsed: GleanCounter;
    proxyInfoType: Record<"direct"|"http"|"https"|"socks4"|"socks4a"|"socks5"|"socks5h"|"unknown", GleanCounter>;
    residualCacheFolderCount: GleanCounter;
    residualCacheFolderRemoval: Record<"failure"|"success", GleanCounter>;
    sqliteCookiesBlockMainThread: GleanTimingDistribution;
    sqliteCookiesTimeToBlockMainThread: GleanTimingDistribution;
    transFoundInPendingQueue: GleanCounter;
    trrCompleteLoad: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrDnsEnd: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrDnsStart: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrFirstSentToLastReceived: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrOpenToFirstReceived: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrOpenToFirstSent: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrRequestCount: Record<"private"|"regular", GleanCounter>;
    trrRequestCountPerConn: Record<"dns.shaw.ca_h1"|"dns.shaw.ca_h2"|"dns.shaw.ca_h3"|"doh.xfinity.com_h1"|"doh.xfinity.com_h2"|"doh.xfinity.com_h3"|"dooh.cloudflare-dns.com_h1"|"dooh.cloudflare-dns.com_h2"|"dooh.cloudflare-dns.com_h3"|"firefox.dns.nextdns.io_h1"|"firefox.dns.nextdns.io_h2"|"firefox.dns.nextdns.io_h3"|"mozilla.cloudflare-dns.com_h1"|"mozilla.cloudflare-dns.com_h2"|"mozilla.cloudflare-dns.com_h3"|"private.canadianshield.cira.ca_h1"|"private.canadianshield.cira.ca_h2"|"private.canadianshield.cira.ca_h3", GleanCounter>;
    trrRequestSize: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanMemoryDistribution>;
    trrResponseSize: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanMemoryDistribution>;
    trrTcpConnection: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrTlsHandshake: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    connectionAddressType: Record<"http_1_ipv4"|"http_1_ipv6"|"http_2_ipv4"|"http_2_ipv6"|"http_3_ipv4"|"http_3_ipv6", GleanCounter>;
    dataTransferredV3Kb: Record<string, GleanCounter>;
    http3Enabled: GleanBoolean;
    httpChunkedLineEndings: Record<"direct_bare_lf"|"direct_crlf"|"proxied_bare_lf"|"proxied_crlf", GleanCounter>;
    httpsRecordState: Record<"all_excluded"|"invalid"|"no_default_alpn"|"others"|"succeeded"|"unmatched_cname", GleanCounter>;
    httpsRrPrefsUsage: GleanQuantity;
    trrConnectionCycleCount: Record<string, GleanCounter>;
    loadingCertsTask: GleanQuantity;
    nssInitialization: GleanQuantity;
    dohHeuristicEverTripped: Record<string, GleanBoolean>;
    dohHeuristicsAttempts: GleanCounter;
    dohHeuristicsPassCount: GleanCounter;
    dohHeuristicsResult: GleanQuantity;
  }

  securityUiProtectionspopup: {
    clickCookies: GleanEventNoExtras;
    clickCryptominers: GleanEventNoExtras;
    clickEtpToggleOff: GleanEventNoExtras;
    clickEtpToggleOn: GleanEventNoExtras;
    clickFingerprinters: GleanEventNoExtras;
    clickFullReport: GleanEventNoExtras;
    clickMilestoneMessage: GleanEventNoExtras;
    clickProtectionspopupCfr: GleanEventWithExtras<{ message?: string, value?: string }>;
    clickSettings: GleanEventNoExtras;
    clickSocial: GleanEventNoExtras;
    clickSubviewSettings: GleanEventWithExtras<{ value?: string }>;
    clickTrackers: GleanEventNoExtras;
    openProtectionsPopup: GleanEventWithExtras<{ openingReason?: string, smartblockEmbedTogglesShown?: string|boolean }>;
    openProtectionspopupCfr: GleanEventWithExtras<{ message?: string, value?: string }>;
  }

  smartWindow: {
    accumulatedTimeToFirstChunk: GleanEventWithExtras<{ chat_id?: string, context_length?: string|number, context_message_count?: string|number, duration?: string|number, location?: string, message_seq?: string|number, model?: string, model_request_count?: string|number, output_tokens?: string|number, request_id?: string, tool_call_count?: string|number, turn_index?: string|number }>;
    actionsToolbarBlockedActions: GleanStringList;
    actionsToolbarBlockedKinds: GleanStringList;
    actionsToolbarClick: GleanEventWithExtras<{ chat_id?: string, count?: string|number, flow_id?: string, group_id?: string, impression_id?: string, input?: string, length?: string|number, model?: string, pages_back?: string|number, position?: string|number, repeated?: string|boolean, scroll_percent?: string|number, scroll_px?: string|number, shown_ms?: string|number, source?: string, surface?: string, tab_count?: string|number, type?: string, where?: string }>;
    actionsToolbarClickFailed: GleanEventWithExtras<{ error?: string, filename?: string, lineno?: string|number, source?: string, surface?: string, type?: string }>;
    actionsToolbarClickShare: Record<"back_to_results"|"chat"|"group"|"jump"|"resume"|"search"|"smart_page"|"watch", GleanQuantity>;
    actionsToolbarCreated: GleanEventWithExtras<{ action_id?: string, flow_id?: string, origin_id?: string, source?: string, surface?: string, type?: string }>;
    actionsToolbarDisabledActions: GleanStringList;
    actionsToolbarMenuCommand: GleanEventWithExtras<{ checked?: string|boolean, id?: string, menu?: string }>;
    actionsToolbarMenuShown: GleanEventWithExtras<{ button?: string, experimental?: string|boolean, menu?: string }>;
    actionsToolbarModelTypes: GleanStringList;
    actionsToolbarRequest: GleanEventWithExtras<{ answered?: string|number, automatic?: string|boolean, cached_input_tokens?: string|number, duration_ms?: string|number, error?: string, error_type?: string, failed_step?: string, filename?: string, flow_id?: string, http_status?: string|number, input_tokens?: string|number, lineno?: string|number, model?: string, output_tokens?: string|number, prompt_version?: string, result?: string, skip_reason?: string, suggestions?: string|number }>;
    actionsToolbarSettings: Record<"auto_suggest"|"continue_chat"|"enabled"|"experimental"|"experimental_menu"|"local_actions"|"move_chats_to_sidebar"|"open_search_in_tab"|"sidebar_menu"|"visible", GleanBoolean>;
    actionsToolbarShown: GleanEventWithExtras<{ cached?: string|boolean, count?: string|number, cut_off?: string|number, flow_id?: string, lengths?: string, model?: string, same_page?: string|boolean, sources?: string, surface?: string, types?: string }>;
    actionsToolbarVisibility: GleanEventWithExtras<{ source?: string, visible?: string|boolean }>;
    addTabsClick: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, tabs_available?: string|number, tabs_preselected?: string|number }>;
    addTabsSelection: GleanEventWithExtras<{ chat_id?: string, location?: string, mention_type?: string, message_seq?: string|number, tabs_available?: string|number, tabs_preselected?: string|number, tabs_selected?: string|number }>;
    agentActiveActions: Record<"monitor", GleanQuantity>;
    agentCommandRemove: GleanEventWithExtras<{ agent?: string, chat_id?: string, location?: string, message_seq?: string|number, source?: string }>;
    agentCommandSelect: GleanEventWithExtras<{ agent?: string, chat_id?: string, commands_available?: string|number, location?: string, message_seq?: string|number, source?: string }>;
    agentCommandStart: GleanEventWithExtras<{ chat_id?: string, commands_available?: string|number, location?: string, message_seq?: string|number, source?: string }>;
    agentPausedActions: Record<"monitor", GleanQuantity>;
    agenticActionCreateComplete: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, chat_id?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, error_code?: string, length?: string|number, message_seq?: string|number, monitors?: string|number, prompt_version?: string, schedule_type?: string, source?: string, success?: string|boolean, urls?: string|number }>;
    agenticActionCreateSubmit: GleanEventWithExtras<{ agent?: string, chat_id?: string, check_time?: string, check_weekday?: string|number, length?: string|number, message_seq?: string|number, monitors?: string|number, schedule_type?: string, source?: string, urls?: string|number }>;
    agenticActionDelete: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, chat_id?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, length?: string|number, message_seq?: string|number, monitors?: string|number, prompt_version?: string, schedule_type?: string, source?: string, urls?: string|number }>;
    agenticActionEditComplete: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, chat_id?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, length?: string|number, message_seq?: string|number, monitors?: string|number, prompt_version?: string, schedule_type?: string, source?: string, urls?: string|number }>;
    agenticActionExecuteCancel: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, check_time?: string, check_weekday?: string|number, duration?: string|number, enabled?: string|boolean, error_code?: string, execution_seq?: string|number, length?: string|number, model?: string, monitors?: string|number, prompt_version?: string, reason?: string, schedule_type?: string, urls?: string|number }>;
    agenticActionExecuteComplete: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, check_time?: string, check_weekday?: string|number, delay?: string|number, duration?: string|number, enabled?: string|boolean, error_code?: string, execution_seq?: string|number, latency?: string|number, length?: string|number, model?: string, monitors?: string|number, outcome?: string|boolean, prompt_version?: string, reason?: string, schedule_type?: string, success?: string|boolean, urls?: string|number }>;
    agenticActionExecuteRequest: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, check_time?: string, check_weekday?: string|number, delay?: string|number, enabled?: string|boolean, execution_seq?: string|number, length?: string|number, monitors?: string|number, prompt_version?: string, reason?: string, schedule_type?: string, urls?: string|number }>;
    agenticActionExecuteStart: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, execution_seq?: string|number, length?: string|number, model?: string, monitors?: string|number, prompt_version?: string, reason?: string, schedule_type?: string, urls?: string|number }>;
    agenticActionNotificationClose: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, execution_seq?: string|number, length?: string|number, monitors?: string|number, notification_type?: string, outcome?: string|boolean, prompt_version?: string, reason?: string, schedule_type?: string, urls?: string|number }>;
    agenticActionNotificationDisplay: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, execution_seq?: string|number, length?: string|number, monitors?: string|number, notification_type?: string, outcome?: string|boolean, prompt_version?: string, schedule_type?: string, urls?: string|number }>;
    agenticActionPause: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, chat_id?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, length?: string|number, message_seq?: string|number, monitors?: string|number, prompt_version?: string, reason?: string, schedule_type?: string, source?: string, urls?: string|number }>;
    agenticActionResume: GleanEventWithExtras<{ action_id?: string, active_age?: string|number, age?: string|number, agent?: string, chat_id?: string, check_time?: string, check_weekday?: string|number, enabled?: string|boolean, length?: string|number, message_seq?: string|number, monitors?: string|number, prompt_version?: string, schedule_type?: string, source?: string, urls?: string|number }>;
    aitabCardStateChanged: GleanEventWithExtras<{ card_state?: string, chat_id?: string }>;
    aitabCreateComplete: GleanEventWithExtras<{ components_converted?: string, components_used?: string, error?: string, filename?: string, how_initiated?: string, is_success?: string|boolean, lineno?: string|number, num_chars_out?: string|number, num_chars_read?: string|number, retry_reason?: string, seconds_elapsed?: string|number }>;
    aitabCreateInitiate: GleanEventWithExtras<{ how_initiated?: string, num_tabs?: string|number, num_tabs_total_attempted?: string|number, raw_content_len?: string|number }>;
    aitabDelete: GleanEventWithExtras<{ origin_id?: string }>;
    aitabEditComplete: GleanEventWithExtras<{ components_converted?: string, components_used?: string, error?: string, filename?: string, how_initiated?: string, is_success?: string|boolean, lineno?: string|number, num_chars_out?: string|number, num_chars_read?: string|number, retry_reason?: string, seconds_elapsed?: string|number }>;
    aitabEditInitiate: GleanEventWithExtras<{ how_initiated?: string, num_tabs?: string|number, raw_content_len?: string|number }>;
    aitabLinkClick: GleanEventWithExtras<{ component_type?: string, origin_id?: string, result?: string }>;
    aitabOpen: GleanEventWithExtras<{ card_state?: string, chat_id?: string, open_target?: string }>;
    aitabView: GleanEventWithExtras<{ font?: string, origin_id?: string, outcome?: string }>;
    authImpl: GleanString;
    authImplSwitched: GleanEventWithExtras<{ from?: string, reason?: string, to?: string }>;
    autoTabGroupAccepted: GleanEventWithExtras<{ grouped_id?: string|number, grouped_tabs?: string|number, source?: string }>;
    autoTabGroupCompleted: GleanEventWithExtras<{ error_type?: string, grouped_id?: string|number, grouped_tabs?: string|number, source?: string, success?: string|boolean }>;
    autoTabGroupMenuOpened: GleanEventWithExtras<{ source?: string, tabs?: string|number }>;
    autoTabGroupSuggested: GleanEventWithExtras<{ grouped_id?: string|number, grouped_tabs?: string|number, total_length?: string|number }>;
    autoTabGroupWindowDisplay: GleanEventWithExtras<{ groups?: string|number, suggested_groups?: string|number, time?: string|number, waited_out?: string|boolean }>;
    autoTabGroupingCompleted: GleanEventWithExtras<{ error_type?: string, grouped_tabs?: string|number, groups?: string|number, success?: string|boolean, tabs?: string|number, time?: string|number, total_length?: string|number }>;
    autoTabGroupingRequested: GleanEventWithExtras<{ tabs?: string|number }>;
    autoTabGroupingStarted: GleanEventWithExtras<{ tabs?: string|number, total_length?: string|number }>;
    autoTabUngroupCompleted: GleanEventWithExtras<{ error_type?: string, grouped_id?: string|number, grouped_tabs?: string|number, source?: string, success?: string|boolean }>;
    autoTabUngroupRequested: GleanEventWithExtras<{ grouped_id?: string|number, grouped_tabs?: string|number, source?: string }>;
    bookmarkbar: Record<"opened", GleanCounter>;
    browserActionComplete: GleanEventWithExtras<{ action?: string, chat_id?: string, error?: string, location?: string, message_seq?: string|number, model?: string, prompt_version?: string, result?: string, tabs_affected?: string|number, trigger?: string, undo_available?: string|boolean }>;
    browserActionPrompt: GleanEventWithExtras<{ action?: string, candidates?: string|number, chat_id?: string, entrypoint?: string, location?: string, message_seq?: string|number, preselected?: string|number, prompt_type?: string, reason?: string }>;
    browserActionPromptResponse: GleanEventWithExtras<{ action?: string, chat_id?: string, entrypoint?: string, location?: string, message_seq?: string|number, prompt_type?: string, reason?: string, response?: string, selected?: string|number }>;
    browserActionPromptToggleAll: GleanEventWithExtras<{ action?: string, candidates?: string|number, chat_id?: string, entrypoint?: string, location?: string, message_seq?: string|number, prompt_type?: string, toggle?: string }>;
    browserActionSubmit: GleanEventWithExtras<{ action?: string, chat_id?: string, location?: string, mentions?: string|number, message_seq?: string|number, model?: string, prompt_version?: string, submit_type?: string, tabs_open?: string|number, trigger?: string }>;
    browserActionUndo: GleanEventWithExtras<{ action?: string, chat_id?: string, error?: string, location?: string, message_seq?: string|number, result?: string, tabs_restored?: string|number, time_delta?: string|number }>;
    chatPreviousSession: GleanEventWithExtras<{ tabs?: string|number }>;
    chatRetrieved: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, time_delta?: string|number }>;
    chatStorage: GleanQuantity;
    chatSubmit: GleanEventWithExtras<{ auth_provider?: string, chat_id?: string, chat_version?: string, detected_intent?: string, length?: string|number, location?: string, mentions?: string|number, message_seq?: string|number, model?: string, submit_type?: string, tabs?: string|number, turn_number?: string|number }>;
    classicSwitch: GleanEventWithExtras<{ duration_ms?: string|number, opened_tabs?: string|number }>;
    clientError: GleanEventWithExtras<{ chat_id?: string, component?: string, filename?: string, lineno?: string|number, location?: string, message?: string, message_seq?: string|number, model?: string, name?: string, source?: string }>;
    closeDuplicateTabsCompleted: GleanEventWithExtras<{ duplicate_tabs?: string|number, error_type?: string, success?: string|boolean, tabs?: string|number, time?: string|number }>;
    closeDuplicateTabsRequested: GleanEventWithExtras<{ tabs?: string|number }>;
    closeDuplicateTabsStarted: GleanEventWithExtras<{ tabs?: string|number, total_length?: string|number }>;
    closeWindow: GleanEventWithExtras<{ duration_ms?: string|number, opened_tabs?: string|number }>;
    duplicateTabsClosed: GleanEventWithExtras<{ duplicate_tabs?: string|number, error_type?: string, success?: string|boolean }>;
    enabled: GleanBoolean;
    formFillClassifyRequest: GleanEventWithExtras<{ fields_total?: string|number, flow_id?: string, model?: string, prompt_version?: string, trigger?: string, window_mode?: string }>;
    formFillClassifyResponse: GleanEventWithExtras<{ error?: string|boolean, error_message?: string, fields_typed?: string|number, fields_unknown?: string|number, flow_id?: string, latency_ms?: string|number, page_type?: string, window_mode?: string }>;
    formFillField: GleanEventWithExtras<{ confidence?: string, field_kind?: string, field_seq?: string|number, filled?: string|boolean, flow_id?: string, input_type?: string, pre_llm_confidence?: string|number, pre_llm_field_kind?: string, pre_llm_source?: string, source?: string, token_available?: string|boolean, token_kind?: string, window_mode?: string }>;
    formFillFieldOutcome: GleanEventWithExtras<{ confidence?: string, field_kind?: string, field_seq?: string|number, filled_length?: string|number, final_length?: string|number, flow_id?: string, outcome?: string, source?: string, window_mode?: string }>;
    formFillFieldReviewOutcome: GleanEventWithExtras<{ field_seq?: string|number, flow_id?: string, generated_length?: string|number, outcome?: string, reviewed_length?: string|number, window_mode?: string }>;
    formFillGenerateRequest: GleanEventWithExtras<{ flow_id?: string, memories?: string|number, memories_similarity_avg?: string|number, memories_similarity_max?: string|number, memories_similarity_min?: string|number, model?: string, prompt_version?: string, tabs?: string|number, threshold?: string, tokens_available?: string|number, window_mode?: string }>;
    formFillGenerateResponse: GleanEventWithExtras<{ batches_failed?: string|number, batches_total?: string|number, error?: string|boolean, error_message?: string, fields_filled?: string|number, flow_id?: string, latency_ms?: string|number, memories_used?: string|number, memories_used_similarity_avg?: string|number, memories_used_similarity_max?: string|number, memories_used_similarity_min?: string|number, tabs_used?: string|number, window_mode?: string }>;
    formRelevantTabsOutcome: GleanEventWithExtras<{ editor_opens?: string|number, editor_result?: string, flow_id?: string, tabs_added?: string|number, tabs_final?: string|number, tabs_kept?: string|number, tabs_removed?: string|number, window_mode?: string }>;
    formRelevantTabsRequest: GleanEventWithExtras<{ flow_id?: string, model?: string, prompt_version?: string, tabs_sent?: string|number, threshold?: string, window_mode?: string }>;
    formRelevantTabsResponse: GleanEventWithExtras<{ error?: string|boolean, error_message?: string, flow_id?: string, latency_ms?: string|number, tabs_high?: string|number, tabs_low?: string|number, tabs_medium?: string|number, tabs_selected?: string|number, tabs_used?: string|number, window_mode?: string }>;
    getPageContent: GleanEventWithExtras<{ chat_id?: string, error_type?: string, length?: string|number, location?: string, message_seq?: string|number, outcome?: string, time?: string|number }>;
    historyClick: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, position?: string|number, total?: string|number }>;
    historyDisplayed: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, reason?: string, total?: string|number }>;
    intentChangePreview: GleanEventWithExtras<{ chat_id?: string, current_intent?: string, location?: string, message_seq?: string|number }>;
    journeysGenerationRun: GleanEventWithExtras<{ error_stage?: string, error_type?: string, generation_batches?: string|number, generation_batches_skipped?: string|number, inference_backend?: string, journey_memory_candidates?: string|number, journeys_eligible_after?: string|number, journeys_generated?: string|number, journeys_with_followups?: string|number, memories_eligible?: string|number, outcome?: string, save_new?: string|number }>;
    journeysMaintenanceRun: GleanEventWithExtras<{ error_type?: string, journeys_after?: string|number, journeys_before?: string|number, journeys_eligible_after?: string|number, journeys_removed?: string|number, outcome?: string }>;
    largestReplyTextUpdateGap: GleanEventWithExtras<{ chat_id?: string, context_length?: string|number, context_message_count?: string|number, duration?: string|number, location?: string, message_seq?: string|number, model?: string, model_request_count?: string|number, output_tokens?: string|number, request_id?: string, tool_call_count?: string|number, turn_index?: string|number }>;
    launchCommandInvoked: GleanEventWithExtras<{ auth_provider?: string, fxa?: string|boolean, new_window?: string|boolean, trigger?: string }>;
    linkClick: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number }>;
    llmajBasedTelemetry: GleanEventWithExtras<{ attribute_name?: string, attribute_value?: string, chat_id?: string, chat_version?: string, judge_model?: string, model?: string, record_type?: string, telemetry_name?: string, telemetry_version?: string, trigger_sampled?: string|boolean, trigger_sampling_probability?: string|number, triggers?: string, turn_number?: string|number, uniform_sampled?: string|boolean, uniform_sampling_probability?: string|number }>;
    memoriesCount: Record<"conversation"|"history"|"session", GleanQuantity>;
    memoriesGenerationRun: GleanEventWithExtras<{ chat_messages_kept?: string|number, chat_messages_pulled?: string|number, error_stage?: string, error_type?: string, filter_dropped?: string|number, generation_batches?: string|number, generation_batches_skipped?: string|number, generation_candidates?: string|number, generation_triggered?: string|boolean, history_rows_kept?: string|number, history_rows_pulled?: string|number, inference_backend?: string, is_first_run?: string|boolean, memories_after?: string|number, memories_before?: string|number, merge_components_removed?: string|number, merge_groups_proposed?: string|number, merge_groups_saved?: string|number, merge_status?: string, outcome?: string, save_new?: string|number, save_updated?: string|number, sessions_built?: string|number, sessions_processed?: string|number, sessions_processed_events?: string|number, sessions_processed_events_max?: string|number, sessions_processed_events_min?: string|number, sessions_skipped?: string|number }>;
    memoriesLastUpdated: GleanDatetime;
    memoriesMaintenanceRun: GleanEventWithExtras<{ demoted_to_long_term?: string|number, demoted_to_short_term?: string|number, error_type?: string, memories_after?: string|number, memories_aged?: string|number, memories_before?: string|number, memories_decayed?: string|number, memories_skipped?: string|number, outcome?: string, promoted_to_durable?: string|number, promoted_to_long_term?: string|number, soft_deleted_removed?: string|number }>;
    memoriesNuke: GleanEventNoExtras;
    memoriesOptin: Record<"generate_from_conversation"|"generate_from_history", GleanBoolean>;
    memoriesPanelDisplayed: GleanEventWithExtras<{ memories?: string|number, source?: string }>;
    memoriesToggle: GleanEventWithExtras<{ chat_id?: string, location?: string, memories?: string|number, message_seq?: string|number, toggle?: string|boolean }>;
    memoryApplied: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number }>;
    memoryAppliedClick: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number }>;
    memoryRemovedPanel: GleanEventWithExtras<{ in_use?: string|number, memories?: string|number, trigger?: string }>;
    mentionRemove: GleanEventWithExtras<{ chat_id?: string, location?: string, mentions?: string|number, message_seq?: string|number }>;
    mentionSelect: GleanEventWithExtras<{ chat_id?: string, length?: string|number, location?: string, mention_type?: string, mentions_available?: string|number, message_seq?: string|number }>;
    mentionStart: GleanEventWithExtras<{ chat_id?: string, location?: string, mentions_available?: string|number, message_seq?: string|number }>;
    model: GleanString;
    modelRequest: GleanEventWithExtras<{ chat_id?: string, detected_intent?: string, intent?: string, location?: string, memories?: string|number, message_seq?: string|number, request_id?: string, tokens?: string|number }>;
    modelResponse: GleanEventWithExtras<{ auth_provider?: string, chat_id?: string, duration?: string|number, error?: string, error_code?: string|number, http_status?: string|number, intent?: string, is_retry?: string|boolean, latency?: string|number, location?: string, memories?: string|number, message_seq?: string|number, model?: string, request_id?: string, tokens?: string|number }>;
    navigateSubmit: GleanEventWithExtras<{ chat_id?: string, detected_intent?: string, length?: string|number, location?: string, message_seq?: string|number, model?: string, submit_type?: string }>;
    onboardingBackNavigate: GleanEventWithExtras<{ message_id?: string }>;
    onboardingComplete: GleanEventWithExtras<{ memory_source?: string, model?: string, setdefault_source?: string }>;
    onboardingMemoriesNavigate: GleanEventWithExtras<{ source?: string }>;
    onboardingMemoriesSettings: GleanEventWithExtras<{ source?: string }>;
    onboardingModelNavigate: GleanEventWithExtras<{ model?: string }>;
    onboardingModelSelected: GleanEventWithExtras<{ model?: string }>;
    onboardingScreenImpression: GleanEventWithExtras<{ message_id?: string }>;
    onboardingSetdefaultNavigate: GleanEventWithExtras<{ source?: string }>;
    onboardingSetdefaultSettings: GleanEventWithExtras<{ source?: string }>;
    openWindow: GleanEventWithExtras<{ auth_provider?: string, fxa?: string|boolean, onboarding?: string|boolean, opened_tabs?: string|number, trigger?: string }>;
    quickPromptClicked: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, starter?: string|boolean, starter_type?: string }>;
    quickPromptDisplayed: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, prompts?: string|number, resume_prompts?: string|number }>;
    removeTab: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, tabs_selected?: string|number }>;
    resumeCardAction: GleanEventWithExtras<{ action?: string, chat_id?: string, component_summaries?: string|number, last_visit_age?: string|number, location?: string, memory_age?: string|number, memory_strength?: string, message_seq?: string|number, position?: string|number, rank?: string|number }>;
    resumeCardImpression: GleanEventWithExtras<{ chat_id?: string, component_summaries?: string|number, last_visit_age?: string|number, location?: string, memory_age?: string|number, memory_strength?: string, message_seq?: string|number, position?: string|number, rank?: string|number }>;
    resumeCardsDisplayed: GleanEventWithExtras<{ cards?: string|number, chat_id?: string, location?: string, message_seq?: string|number, state?: string, total_cards?: string|number }>;
    resumeSectionAction: GleanEventWithExtras<{ action?: string, chat_id?: string, location?: string, message_seq?: string|number }>;
    retryNoMemories: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number }>;
    searchHandoff: GleanEventWithExtras<{ chat_id?: string, location?: string, message_seq?: string|number, model?: string, provider?: string, reason?: string }>;
    searchSubmit: GleanEventWithExtras<{ chat_id?: string, detected_intent?: string, length?: string|number, location?: string, message_seq?: string|number, model?: string, provider?: string, submit_type?: string }>;
    searchTheWeb: GleanEventWithExtras<{ chat_id?: string, error?: string, http_status?: string|number, location?: string, message_seq?: string|number, processing_duration?: string|number, results_retrieved?: string|number, results_returned?: string|number, retrieval_duration?: string|number, snippet_chars_returned?: string|number, snippet_chars_truncated?: string|number, total_duration?: string|number }>;
    setDefaultOptin: GleanBoolean;
    settingsMemories: GleanEventWithExtras<{ enabled?: string|boolean, type?: string }>;
    settingsModel: GleanEventWithExtras<{ new_model?: string, previous_model?: string }>;
    sidebarClose: GleanEventWithExtras<{ chat_id?: string, message_seq?: string|number }>;
    sidebarOpen: GleanEventWithExtras<{ chat_id?: string, message_seq?: string|number }>;
    sidebarOpenByDefault: GleanBoolean;
    sidebarOpenByDefaultChange: GleanEventWithExtras<{ enabled?: string|boolean }>;
    signinFlowCompleted: GleanEventWithExtras<{ auth_provider?: string, outcome?: string }>;
    signinFlowStarted: GleanEventWithExtras<{ auth_provider?: string, reason?: string }>;
    tabsOpened: GleanCounter;
    timeToFirstActionLog: GleanEventWithExtras<{ chat_id?: string, context_length?: string|number, context_message_count?: string|number, latency?: string|number, location?: string, message_seq?: string|number, model?: string, request_id?: string, turn_index?: string|number }>;
    timeToFirstCharacter: GleanEventWithExtras<{ chat_id?: string, context_length?: string|number, context_message_count?: string|number, latency?: string|number, location?: string, message_seq?: string|number, model?: string, request_id?: string, turn_index?: string|number }>;
    timeToTurnComplete: GleanEventWithExtras<{ chat_id?: string, context_length?: string|number, context_message_count?: string|number, duration?: string|number, location?: string, message_seq?: string|number, model?: string, model_request_count?: string|number, output_tokens?: string|number, request_id?: string, tool_call_count?: string|number, turn_index?: string|number }>;
    toolCall: GleanEventWithExtras<{ chat_id?: string, error?: string, location?: string, message_seq?: string|number, model?: string, prompt_version?: string, tool_name?: string }>;
    topsitesClick: GleanEventWithExtras<{ position?: string|number, visible_topsites?: string|number }>;
    topsitesEnabled: GleanBoolean;
    topsitesImpression: GleanEventWithExtras<{ visible_topsites?: string|number }>;
    uriLoad: GleanEventWithExtras<{ model?: string }>;
  }

  messagingSystem: {
    addonVersion: GleanString;
    browserSessionId: GleanUuid;
    bucketId: GleanString;
    clientId: GleanUuid;
    event: GleanString;
    eventContext: GleanText;
    eventContextParseError: GleanCounter;
    eventPage: GleanString;
    eventReason: GleanString;
    eventScreenFamily: GleanText;
    eventScreenId: GleanText;
    eventScreenIndex: GleanQuantity;
    eventScreenInitials: GleanText;
    eventSource: GleanString;
    gleanPingForPingFailures: GleanCounter;
    impressionId: GleanUuid;
    invalidNestedData: Record<string, GleanCounter>;
    lastWindowCloseTriggerBypassed: GleanCounter;
    locale: GleanString;
    messageId: GleanText;
    messageRequestTime: GleanTimingDistribution;
    pingType: GleanString;
    source: GleanString;
    unknownKeyCount: GleanCounter;
    unknownKeys: Record<string, GleanCounter>;
  }

  messagingSystemAttribution: {
    campaign: GleanString;
    content: GleanString;
    dlsource: GleanString;
    dltoken: GleanString;
    experiment: GleanString;
    medium: GleanString;
    msclkid: GleanString;
    msstoresignedin: GleanString;
    source: GleanString;
    ua: GleanString;
    unknownKeys: Record<string, GleanCounter>;
    variation: GleanString;
  }

  microsurvey: {
    addonVersion: GleanString;
    appBuildId: GleanString;
    appChannel: GleanString;
    appDisplayVersion: GleanString;
    bucketId: GleanString;
    event: GleanString;
    eventContext: GleanText;
    eventContextParseError: GleanCounter;
    eventInputValue: GleanText;
    eventPage: GleanString;
    eventReason: GleanString;
    eventScreenFamily: GleanText;
    eventScreenId: GleanText;
    eventScreenIndex: GleanQuantity;
    eventScreenInitials: GleanText;
    eventSource: GleanString;
    gleanPingForPingFailures: GleanCounter;
    impressionId: GleanUuid;
    invalidNestedData: Record<string, GleanCounter>;
    locale: GleanString;
    messageId: GleanText;
    os: GleanString;
    osVersion: GleanString;
    pingType: GleanString;
    source: GleanString;
    unknownKeyCount: GleanCounter;
    unknownKeys: Record<string, GleanCounter>;
    windowsBuildNumber: GleanQuantity;
  }

  microsurveyAttribution: {
    campaign: GleanString;
    content: GleanString;
    dlsource: GleanString;
    dltoken: GleanString;
    experiment: GleanString;
    medium: GleanString;
    msclkid: GleanString;
    msstoresignedin: GleanString;
    source: GleanString;
    ua: GleanString;
    unknownKeys: Record<string, GleanCounter>;
    variation: GleanString;
  }

  microsurveySmartWindow: {
    chat: GleanObject;
    userFeedbackData: GleanObject;
  }

  gleanAttribution: {
    ext: GleanObject;
  }

  gleanDistribution: {
    ext: GleanObject;
  }

  browserBackup: {
    archiveDisabledReason: GleanString;
    archiveEnabled: GleanBoolean;
    backupDetectionComplete: GleanEventWithExtras<{ backup_timestamp?: string|number, count?: string|number, location?: string, restore_id?: string, source?: string }>;
    backupStart: GleanEventWithExtras<{ reason?: string }>;
    backupThrottled: GleanEventNoExtras;
    browserExtensionDataSize: GleanQuantity;
    changeLocation: GleanEventNoExtras;
    compressedArchiveSize: GleanMemoryDistribution;
    cookiesSize: GleanQuantity;
    created: GleanEventWithExtras<{ encrypted?: string|boolean, location?: string, size?: string|number }>;
    credentialsDataSize: GleanQuantity;
    enabled: GleanBoolean;
    error: GleanEventWithExtras<{ backup_step?: string, error_code?: string }>;
    extensionStorePermissionsDataSize: GleanQuantity;
    extensionsJsonSize: GleanQuantity;
    extensionsStorageSize: GleanQuantity;
    extensionsXpiDirectorySize: GleanQuantity;
    faviconsSize: GleanQuantity;
    faviconsTime: GleanTimingDistribution;
    formHistorySize: GleanQuantity;
    locationOnDevice: GleanQuantity;
    miscDataSize: GleanQuantity;
    passwordAdded: GleanEventNoExtras;
    passwordChanged: GleanEventNoExtras;
    passwordRemoved: GleanEventNoExtras;
    placesSize: GleanQuantity;
    placesTime: GleanTimingDistribution;
    preferencesSize: GleanQuantity;
    profDDiskSpace: GleanQuantity;
    pswdEncrypted: GleanBoolean;
    restoreComplete: GleanEventWithExtras<{ backup_os_build_number?: string, backup_os_name?: string, backup_os_version?: string, backup_version?: string, restore_id?: string }>;
    restoreDisabledReason: GleanString;
    restoreEnabled: GleanBoolean;
    restoreFailed: GleanEventWithExtras<{ backup_os_build_number?: string, backup_os_name?: string, backup_os_version?: string, backup_version?: string, error_detail?: string, error_type?: string, restore_id?: string, restore_step?: string }>;
    restoreFileChosen: GleanEventWithExtras<{ app_name?: string, backup_timestamp?: string|number, build_id?: string, encryption?: string|boolean, location?: string, os_build_number?: string, os_name?: string, os_version?: string, restore_id?: string, telemetry_enabled?: string|boolean, valid?: string|boolean, version?: string }>;
    restoreStarted: GleanEventWithExtras<{ backup_os_build_number?: string, backup_os_name?: string, backup_os_version?: string, backup_version?: string, replace?: string|boolean, restore_id?: string }>;
    restoredProfileData: GleanObject;
    restoredProfileLaunched: GleanEventWithExtras<{ restore_id?: string }>;
    schedulerEnabled: GleanBoolean;
    schedulerToggleSource: GleanString;
    securityDataSize: GleanQuantity;
    sessionStoreBackupsDirectorySize: GleanQuantity;
    sessionStoreSize: GleanQuantity;
    storageSyncSize: GleanQuantity;
    toggleOff: GleanEventNoExtras;
    toggleOn: GleanEventWithExtras<{ encrypted?: string|boolean, location?: string }>;
    totalBackupSize: GleanMemoryDistribution;
    totalBackupTime: GleanTimingDistribution;
  }

  containers: {
    addContainerClicked: GleanEventWithExtras<{ source?: string }>;
    containerCreated: GleanEventWithExtras<{ container_id?: string }>;
    containerDeleted: GleanEventWithExtras<{ container_id?: string }>;
    containerModified: GleanEventWithExtras<{ container_id?: string }>;
    containerProfileLoaded: GleanEventWithExtras<{ containers?: string|number }>;
    containerTabClosed: GleanEventWithExtras<{ container_id?: string }>;
    containerTabOpened: GleanEventWithExtras<{ container_id?: string, source?: string }>;
    containersEnabled: GleanEventWithExtras<{ enabled?: string|boolean }>;
    manageContainersOpened: GleanEventWithExtras<{ source?: string }>;
    tabAssignedContainer: GleanEventWithExtras<{ from_container_id?: string, to_container_id?: string }>;
  }

  trustpanel: {
    breachAlertDiscoveredMonitor: GleanEventNoExtras;
    breachAlertDismissed: GleanEventWithExtras<{ breach_status?: string }>;
    breachAlertShieldAnimated: GleanEventWithExtras<{ breach_status?: string }>;
    clearCookiesCancelled: GleanEventNoExtras;
    clearCookiesConfirmed: GleanEventNoExtras;
    clearCookiesOpened: GleanEventNoExtras;
    closed: GleanEventWithExtras<{ closing_reason?: string, duration_ms?: string|number, opening_reason?: string }>;
    opened: GleanEventWithExtras<{ breach_status?: string, opening_reason?: string, smartblock_embed_toggles_shown?: string|boolean, trackers_blocked?: string|boolean }>;
    securityInfoCertExceptionRemoved: GleanEventNoExtras;
    securityInfoHttpsOnlyChanged: GleanEventWithExtras<{ setting?: string }>;
    securityInfoOpened: GleanEventWithExtras<{ connection?: string }>;
    securityInfoPageInfoOpened: GleanEventNoExtras;
    siteIssueOpened: GleanEventNoExtras;
    smartblockToggled: GleanEventWithExtras<{ is_block?: string|boolean, opening_reason?: string, shim_id?: string }>;
    trackerCountShown: GleanEventWithExtras<{ first_site_load_in_tab?: string|boolean, first_visit?: string|boolean }>;
    trackerCountToggled: GleanEventWithExtras<{ enabled?: string|boolean }>;
    trackerListOpened: GleanEventNoExtras;
  }

  customize: {
    opened: GleanEventWithExtras<{ entry_point?: string, tab_orientation?: string }>;
    restoreDefaults: GleanEventNoExtras;
    undoRestore: GleanEventNoExtras;
  }

  fireButton: {
    activated: GleanEventWithExtras<{ flow?: string }>;
    chooseClicked: GleanEventNoExtras;
    flowCompleted: GleanEventWithExtras<{ flow?: string, outcome?: string, surface?: string }>;
  }

  browserCustomkeys: {
    actions: Record<"change"|"clear"|"reset"|"reset_all", GleanCounter>;
    opened: GleanCounter;
  }

  downloads: {
    panelShown: GleanCounter;
    addedFileExtension: GleanEventWithExtras<{ value?: string }>;
    fileOpened: GleanCounter;
    userActionOnBlockedDownload: Record<string, GleanCustomDistribution>;
  }

  extensionsButton: {
    openViaAppMenu: GleanEventWithExtras<{ is_extensions_button_visible?: string|boolean, is_extensions_panel_empty?: string|boolean }>;
    prefersHiddenButton: GleanBoolean;
    temporarilyUnhidden: Record<"addon_install_doorhanger"|"attention_blocklist"|"attention_permission_denied"|"customize"|"extension_browser_action_popup"|"extension_controlled_setting"|"extension_permission_prompt"|"extensions_panel_showing", GleanCounter>;
    toggleVisibility: GleanEventWithExtras<{ is_customizing?: string|boolean, is_extensions_panel_empty?: string|boolean, is_temporarily_shown?: string|boolean, should_hide?: string|boolean }>;
  }

  firefoxview: {
    cumulativeSearches: Record<"history"|"opentabs"|"recentbrowsing"|"recentlyclosed"|"syncedtabs", GleanCustomDistribution>;
    clickSendTab: GleanEventWithExtras<{ action?: string, device_count?: string }>;
    sendTabExposed: GleanEventWithExtras<{ device_count?: string }>;
    sendTabOpened: GleanEventWithExtras<{ device_count?: string }>;
  }

  firefoxviewNext: {
    browserContextMenuTabs: GleanEventWithExtras<{ menu_action?: string, page?: string }>;
    cardCollapsedCardContainer: GleanEventWithExtras<{ data_type?: string }>;
    cardExpandedCardContainer: GleanEventWithExtras<{ data_type?: string }>;
    changePageNavigation: GleanEventWithExtras<{ page?: string, source?: string }>;
    closeOpenTabTabs: GleanEventNoExtras;
    contextMenuTabs: GleanEventWithExtras<{ data_type?: string, menu_action?: string }>;
    dismissClosedTabTabs: GleanEventWithExtras<{ delta?: string, page?: string, position?: string|number }>;
    enteredFirefoxview: GleanEventWithExtras<{ page?: string }>;
    fxaContinueSync: GleanEventNoExtras;
    fxaMobileSync: GleanEventWithExtras<{ has_devices?: string|boolean }>;
    historyVisits: GleanEventNoExtras;
    openTabTabs: GleanEventWithExtras<{ page?: string, window?: string }>;
    recentlyClosedTabs: GleanEventWithExtras<{ delta?: string, page?: string, position?: string|number }>;
    searchInitiatedSearch: GleanEventWithExtras<{ page?: string }>;
    searchShowAllShowallbutton: GleanEventWithExtras<{ section?: string }>;
    showAllHistoryTabs: GleanEventNoExtras;
    sortHistoryTabs: GleanEventWithExtras<{ search_start?: string, sort_type?: string }>;
    syncedTabsTabs: GleanEventWithExtras<{ page?: string }>;
    tabSelectedToolbarbutton: GleanEventNoExtras;
  }

  genaiChatbot: {
    badges: GleanString;
    contextmenuChoose: GleanEventWithExtras<{ provider?: string }>;
    contextmenuPromptClick: GleanEventWithExtras<{ prompt?: string, provider?: string, selection?: string|number }>;
    contextmenuRemove: GleanEventWithExtras<{ provider?: string }>;
    enabled: GleanBoolean;
    keyboardShortcut: GleanEventWithExtras<{ enabled?: string|boolean, sidebar?: string }>;
    menu: GleanBoolean;
    onboardingClose: GleanEventWithExtras<{ provider?: string, step?: string|number }>;
    onboardingFinish: GleanEventWithExtras<{ provider?: string, step?: string|number }>;
    onboardingLearnMore: GleanEventWithExtras<{ provider?: string, step?: string|number }>;
    onboardingProviderChoiceDisplayed: GleanEventWithExtras<{ provider?: string, step?: string|number }>;
    onboardingProviderSelection: GleanEventWithExtras<{ provider?: string, step?: string|number }>;
    onboardingProviderTerms: GleanEventWithExtras<{ provider?: string, step?: string|number, text?: string }>;
    page: GleanBoolean;
    promptClick: GleanEventWithExtras<{ content_type?: string, prompt?: string, provider?: string, selection?: string|number, smart_window?: string|boolean, source?: string }>;
    provider: GleanString;
    providerChange: GleanEventWithExtras<{ current?: string, previous?: string, surface?: string }>;
    shortcuts: GleanBoolean;
    shortcutsCustom: GleanBoolean;
    shortcutsDisplayed: GleanEventWithExtras<{ delay?: string|number, inputType?: string, selection?: string|number }>;
    shortcutsExpanded: GleanEventWithExtras<{ provider?: string, selection?: string|number, warning?: string|boolean }>;
    shortcutsHideClick: GleanEventWithExtras<{ selection?: string|number }>;
    shortcutsPromptClick: GleanEventWithExtras<{ prompt?: string, provider?: string, selection?: string|number }>;
    sidebar: GleanBoolean;
    sidebarCloseClick: GleanEventWithExtras<{ provider?: string }>;
    sidebarMoreMenuClick: GleanEventWithExtras<{ action?: string, provider?: string }>;
    sidebarMoreMenuDisplay: GleanEventWithExtras<{ provider?: string }>;
    sidebarProviderMenuClick: GleanEventWithExtras<{ action?: string, provider?: string }>;
    sidebarToggle: GleanEventWithExtras<{ opened?: string|boolean, provider?: string, reason?: string, version?: string }>;
    summarizePage: GleanEventWithExtras<{ provider?: string, source?: string }>;
  }

  genaiLinkpreview: {
    aiOptin: GleanBoolean;
    cardAiConsent: GleanEventWithExtras<{ option?: string }>;
    cardClose: GleanEventWithExtras<{ duration?: string|number, tab?: string }>;
    cardLink: GleanEventWithExtras<{ key_points?: string|boolean, source?: string, tab?: string }>;
    enabled: GleanBoolean;
    fetch: GleanEventWithExtras<{ description?: string|boolean, image?: string|boolean, length?: string|number, outcome?: string, sitename?: string|boolean, skipped?: string|boolean, tab?: string, time?: string|number, title?: string|boolean }>;
    generate: GleanEventWithExtras<{ delay?: string|number, download?: string|number, latency?: string|number, outcome?: string, sentences?: string|number, time?: string|number }>;
    keyPoints: GleanBoolean;
    keyPointsToggle: GleanEventWithExtras<{ expand?: string|boolean }>;
    onboardingCard: GleanEventWithExtras<{ action?: string, type?: string }>;
    prefChanged: GleanEventWithExtras<{ enabled?: string|boolean, pref?: string }>;
    shortcut: GleanString;
    smokeTest: GleanEventWithExtras<{ flow_id?: string, matches_pinned?: string|boolean, model_id?: string, model_revision?: string, output_hash?: string }>;
    start: GleanEventWithExtras<{ cached?: string|boolean, source?: string, tab?: string }>;
  }

  selectionMenu: {
    actionClick: GleanEventWithExtras<{ action?: string, selection?: string|number, smart_window?: string|boolean }>;
    copyEnabled: GleanBoolean;
    dismissed: GleanEventWithExtras<{ duration?: string|number, interacted?: string|boolean, smart_window?: string|boolean }>;
    displayed: GleanEventWithExtras<{ delay?: string|number, selection?: string|number, smart_window?: string|boolean }>;
    enabled: GleanBoolean;
    menuClick: GleanEventWithExtras<{ item?: string }>;
    menuShown: GleanEventWithExtras<{ ai?: string, copy?: string, search?: string }>;
    optionToggled: GleanEventWithExtras<{ action?: string, enabled?: string|boolean, source?: string }>;
    searchEnabled: GleanBoolean;
    suppressed: GleanEventWithExtras<{ reason?: string }>;
  }

  ipprotection: {
    alertButtonClicked: GleanEventWithExtras<{ buttonType?: string|number, reason?: string }>;
    bandwidthUsedThreshold: GleanEventWithExtras<{ percentage?: string|number }>;
    clickUpgradeButton: GleanEventNoExtras;
    enrollment: GleanEventWithExtras<{ enrolled?: string|boolean, reason?: string }>;
    exclusionToggled: GleanEventWithExtras<{ excluded?: string|boolean }>;
    getStarted: GleanEventNoExtras;
    locationChanged: GleanEventWithExtras<{ location?: string }>;
    locationSelectorButtonClicked: GleanEventNoExtras;
    promoClicked: GleanEventWithExtras<{ entrypoint?: string, promo?: string }>;
    promoSeen: GleanEventWithExtras<{ entrypoint?: string, promo?: string }>;
    removedFromToolbar: GleanEventNoExtras;
    rulesPageOpened: GleanEventWithExtras<{ entrypoint?: string }>;
    breakageMessageDismissed: GleanEventNoExtras;
    breakageMessageShown: GleanEventNoExtras;
    error: GleanEventWithExtras<{ reason?: string, source?: string }>;
    exclusionAdded: GleanCounter;
    gpiEnrollment: GleanEventWithExtras<{ hadPreviousJwt?: string|boolean, httpStatus?: string|number, reason?: string }>;
    paused: GleanEventWithExtras<{ wasActive?: string|boolean }>;
    started: GleanEventWithExtras<{ inPrivateBrowsing?: string|boolean, userAction?: string|boolean }>;
    stopped: GleanEventWithExtras<{ duration?: string, userAction?: string|boolean }>;
  }

  backgroundUpdate: {
    reasonsToNotUpdate: GleanStringList;
    timeLastUpdateScheduled: GleanDatetime;
    automaticRestartAttempted: GleanBoolean;
    automaticRestartSuccess: GleanBoolean;
    clientId: GleanUuid;
    daysSinceLastBrowsed: GleanQuantity;
    debounced: GleanCounter;
    exitCodeException: GleanBoolean;
    exitCodeSuccess: GleanBoolean;
    finalState: GleanString;
    reasons: GleanStringList;
    states: GleanStringList;
    targetingEnvCurrentDate: GleanDatetime;
    targetingEnvFirefoxVersion: GleanQuantity;
    targetingEnvProfileAge: GleanDatetime;
    targetingException: GleanBoolean;
    targetingExists: GleanBoolean;
    targetingVersion: GleanQuantity;
    throttled: GleanBoolean;
    throttlingPreventedUpdates: GleanCounter;
  }

  browser: {
    aiControlChanged: GleanEventWithExtras<{ feature?: string, selection?: string }>;
    aiControlIsBlocking: Record<string, GleanBoolean>;
    attributionErrors: Record<"decode_error"|"empty_error"|"null_error"|"quarantine_error"|"read_error"|"write_error", GleanCounter>;
    defaultAtLaunch: GleanBoolean;
    globalAiControlIsBlocking: GleanBoolean;
    globalAiControlToggled: GleanEventWithExtras<{ blocked?: string|boolean }>;
    isUserDefault: Record<"false"|"true", GleanCounter>;
    isUserDefaultError: Record<"false"|"true", GleanCounter>;
    setDefaultAlwaysCheck: Record<"false"|"true", GleanCounter>;
    setDefaultDialogPromptRawcount: GleanCustomDistribution;
    setDefaultError: Record<"false"|"true", GleanCounter>;
    setDefaultPdfHandlerAttempt: GleanEventWithExtras<{ method?: string, result_is_default?: string|boolean, success?: string|boolean }>;
    setDefaultPdfHandlerModernSettingsResult: Record<"Failure"|"Success", GleanCounter>;
    setDefaultPdfHandlerUserChoiceResult: Record<"ErrBuild"|"ErrExeHash"|"ErrExeOther"|"ErrExeProgID"|"ErrExeRejected"|"ErrExeTimeout"|"ErrHash"|"ErrLaunchExe"|"ErrOther"|"ErrProgID"|"Success", GleanCounter>;
    setDefaultProtocolHandlerAttempt: GleanEventWithExtras<{ method?: string, protocol?: string, result_is_default?: string|boolean, success?: string|boolean }>;
    setDefaultProtocolHandlerModernSettingsResult: Record<"Failure"|"Success", GleanCounter>;
    setDefaultResult: GleanCustomDistribution;
    setDefaultUserChoiceResult: Record<"ErrBuild"|"ErrExeHash"|"ErrExeOther"|"ErrExeProgID"|"ErrExeRejected"|"ErrExeTimeout"|"ErrHash"|"ErrLaunchExe"|"ErrOther"|"ErrProgID"|"Success", GleanCounter>;
    referralCode: GleanString;
  }

  browserLaunchedToHandle: {
    systemNotification: GleanEventWithExtras<{ action?: string, name?: string }>;
  }

  browserStartup: {
    abouthomeCacheResult: GleanQuantity;
    abouthomeCacheShutdownwrite: GleanBoolean;
    kioskMode: GleanBoolean;
  }

  datasanitization: {
    privacyClearOnShutdownCache: GleanBoolean;
    privacyClearOnShutdownCookies: GleanBoolean;
    privacyClearOnShutdownDownloads: GleanBoolean;
    privacyClearOnShutdownFormdata: GleanBoolean;
    privacyClearOnShutdownHistory: GleanBoolean;
    privacyClearOnShutdownOfflineApps: GleanBoolean;
    privacyClearOnShutdownOpenWindows: GleanBoolean;
    privacyClearOnShutdownSessions: GleanBoolean;
    privacyClearOnShutdownSiteSettings: GleanBoolean;
    privacySanitizeSanitizeOnShutdown: GleanBoolean;
    sessionPermissionExceptions: GleanQuantity;
  }

  distribution: {
    mozillaonlineIgnored: GleanBoolean;
  }

  launchOnLogin: {
    userToggle: GleanEventWithExtras<{ enabled?: string|boolean }>;
  }

  osEnvironment: {
    invokedToHandle: Record<string, GleanCounter>;
    isDefaultHandler: Record<string, GleanBoolean>;
    isKeptInDock: GleanBoolean;
    isTaskbarPinned: GleanBoolean;
    isTaskbarPinnedPrivate: GleanBoolean;
    launchMethod: GleanString;
    launchOnLoginState: GleanString;
    launchedToHandle: Record<string, GleanCounter>;
    allowedAppSources: GleanString;
    isAdminWithoutUac: GleanBoolean;
  }

  primaryPassword: {
    enabled: GleanBoolean;
  }

  qrcode: {
    opened: GleanCounter;
  }

  security: {
    globalPrivacyControlEnabled: GleanQuantity;
    httpsOnlyModeEnabled: GleanQuantity;
    httpsOnlyModeEnabledPbm: GleanQuantity;
    clickfixClipboardWrite: Record<"bin_bash"|"cmd"|"conhost"|"curl"|"echo"|"iex"|"irm"|"mshta"|"msiexec"|"pcalua"|"powershell"|"runas"|"rundll32"|"start_process", GleanCounter>;
    fissionPrincipals: GleanEventWithExtras<{ principalType?: string, scheme?: string, value?: string }>;
    cspViolationInternalPage: GleanEventWithExtras<{ baseline?: string|boolean, blockeduridetails?: string, blockeduritype?: string, columnnumber?: string|number, directive?: string, linenumber?: string|number, sample?: string, selfdetails?: string, selftype?: string, sourcedetails?: string, sourcetype?: string }>;
    evalUsageParentProcess: GleanEventWithExtras<{ fileinfo?: string, value?: string }>;
    evalUsageSystemContext: GleanEventWithExtras<{ fileinfo?: string, value?: string }>;
    httpsOnlyModeUpgradeTime: Record<"sub_f_aborted"|"sub_f_cxnrefused"|"sub_f_other"|"sub_f_redirectloop"|"sub_f_ssl_badcertdm"|"sub_f_ssl_other"|"sub_f_ssl_selfsignd"|"sub_f_ssl_unkwnissr"|"sub_f_timeout"|"sub_successful"|"top_f_aborted"|"top_f_cxnrefused"|"top_f_other"|"top_f_redirectloop"|"top_f_ssl_badcertdm"|"top_f_ssl_other"|"top_f_ssl_selfsignd"|"top_f_ssl_unkwnissr"|"top_f_timeout"|"top_successful", GleanTimingDistribution>;
    httpsOnlyModeUpgradeType: GleanDualLabeledCounter;
    javascriptLoadParentProcess: GleanEventWithExtras<{ fileinfo?: string, value?: string }>;
    trustedTypesReadiness: Record<"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-0"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-sub_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-0"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-none_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-string_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-none_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-string_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-none_strictcsp-report_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-enforce_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-none_created-1_used-1_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-0_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-0_lib-1_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-0_js-1"|"doc-top_htmlsink-trusted_writesink-trusted_ttcsp-report_strictcsp-report_created-1_used-1_lib-1_js-1"|"excluded-sub_initial"|"excluded-sub_other"|"excluded-top_initial"|"excluded-top_other", GleanCounter>;
    unexpectedLoad: GleanEventWithExtras<{ contenttype?: string, filedetails?: string, redirects?: string, remotetype?: string, value?: string }>;
    prefUsageContentProcess: GleanEventWithExtras<{ value?: string }>;
    addonSignatureVerificationStatus: GleanCustomDistribution;
    clientAuthCertUsage: Record<string, GleanCounter>;
    contentSignatureVerificationErrors: GleanDualLabeledCounter;
    contentSignatureVerificationStatus: GleanCustomDistribution;
    ntlmModuleUsed: GleanCustomDistribution;
  }

  sslkeylogging: {
    enabled: GleanBoolean;
  }

  startMenu: {
    manuallyUnpinnedSinceLastLaunch: GleanEventNoExtras;
  }

  startup: {
    isCold: GleanBoolean;
    secondsSinceLastOsRestart: GleanQuantity;
    profileCount: GleanQuantity;
    profileDatabaseVersion: GleanString;
    profileSelectionReason: GleanString;
    profilesIniStatus: GleanString;
  }

  taskbar: {
    pinWinrt: GleanEventWithExtras<{ com_fallback?: string|boolean, hresult?: string, result?: string }>;
  }

  upgradeDialog: {
    triggerReason: GleanEventWithExtras<{ value?: string }>;
  }

  browserMigration: {
    bookmarksImportDuration: Record<string, GleanTimingDistribution>;
    bookmarksQuantity: Record<string, GleanCustomDistribution>;
    browserSelectedWizard: GleanEventWithExtras<{ migrator_key?: string }>;
    cardsImportDuration: Record<string, GleanTimingDistribution>;
    cardsQuantity: Record<string, GleanCustomDistribution>;
    chromePasswordFileWizard: GleanEventNoExtras;
    entryPointCategorical: Record<"bookmarks_toolbar"|"file_menu"|"firstrun"|"fxrefresh"|"help_menu"|"newtab"|"passwords"|"places"|"preferences"|"unknown", GleanCounter>;
    errors: Record<string, GleanCustomDistribution>;
    extensionsImportDuration: Record<string, GleanTimingDistribution>;
    extensionsQuantity: Record<string, GleanCustomDistribution>;
    getPermissionsWizard: GleanEventWithExtras<{ attempts?: string|number, granted?: string|boolean, migrator_key?: string }>;
    historyImportDuration: Record<string, GleanTimingDistribution>;
    historyQuantity: Record<string, GleanCustomDistribution>;
    linuxPermsWizard: GleanEventWithExtras<{ migrator_key?: string }>;
    loginsImportDuration: Record<string, GleanTimingDistribution>;
    loginsQuantity: Record<string, GleanCustomDistribution>;
    matchedExtensions: GleanStringList;
    migrationFinishedWizard: GleanEventWithExtras<{ bookmarks?: string, extensions?: string, formdata?: string, history?: string, migrator_key?: string, other?: string|number, passwords?: string, payment_methods?: string }>;
    migrationStartedWizard: GleanEventWithExtras<{ bookmarks?: string, extensions?: string, formdata?: string, history?: string, migrator_key?: string, other?: string|number, passwords?: string, payment_methods?: string }>;
    noBrowsersFoundWizard: GleanEventNoExtras;
    openedWizard: GleanEventNoExtras;
    profileSelectedWizard: GleanEventWithExtras<{ migrator_key?: string }>;
    resourceMigrated: GleanEventWithExtras<{ available?: string|number, entrypoint?: string, migrated?: string|number, migrator_key?: string, resource_type?: string }>;
    resourcesSelectedWizard: GleanEventWithExtras<{ bookmarks?: string, configured?: string, extensions?: string, formdata?: string, history?: string, migrator_key?: string, other?: string|number, passwords?: string, payment_methods?: string }>;
    safariPasswordFileWizard: GleanEventNoExtras;
    safariPermsWizard: GleanEventNoExtras;
    sourceBrowser: GleanCustomDistribution;
    unmatchedExtensions: GleanStringList;
    usage: Record<string, GleanCustomDistribution>;
  }

  migration: {
    discoveredMigrators: Record<string, GleanCounter>;
    timeToProduceMigratorList: GleanTimespan;
    uninstallerProfileRefresh: GleanBoolean;
  }

  miniWindow: {
    closed: GleanEventWithExtras<{ duration_ms?: string|number, method?: string, type?: string }>;
    created: GleanEventWithExtras<{ concurrent_open?: string|number, entry_point?: string, type?: string, was_last_tab?: string|boolean }>;
    openDuration: Record<"fragment"|"full_tab"|"url", GleanTimingDistribution>;
  }

  adsClient: {
    buildCacheError: Record<"builder_error"|"database_error"|"empty_db_path"|"invalid_max_size"|"invalid_ttl", GleanString>;
    clientError: Record<"record_click"|"record_impression"|"report_ad"|"request_ads", GleanString>;
    clientOperationTotal: Record<"new"|"record_click"|"record_impression"|"report_ad"|"request_ads", GleanCounter>;
    deserializationError: Record<"invalid_ad_item"|"invalid_array"|"invalid_structure", GleanString>;
    httpCacheOutcome: Record<"cleanup_failed"|"hit"|"lookup_failed"|"miss_not_cacheable"|"miss_stored"|"no_cache"|"store_failed"|"trim_failed", GleanString>;
  }

  contextualServicesTopsites: {
    click: Record<string, GleanCounter>;
    impression: Record<string, GleanCounter>;
  }

  deletionRequest: {
    contextId: GleanString;
    impressionId: GleanString;
    syncDeviceId: GleanString;
  }

  newtab: {
    abouthomeCacheConstruction: GleanTimingDistribution;
    activityStreamCtorSuccess: GleanBoolean;
    addonReadySuccess: GleanBoolean;
    addonXpiUsed: GleanBoolean;
    appearanceExploreMoreThemesClick: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    blockedSponsors: GleanStringList;
    carouselNavigate: GleanEventWithExtras<{ direction?: string, newtab_visit_id?: string, section?: string, section_position?: string, slide_index?: string|number }>;
    carouselToggleAutoplay: GleanEventWithExtras<{ newtab_visit_id?: string, paused?: string|boolean, section?: string, section_position?: string }>;
    closed: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    customizePanelOpen: GleanEventWithExtras<{ newtab_visit_id?: string, source?: string, subpanel?: string }>;
    customizePanelSubpanelOpen: GleanEventWithExtras<{ newtab_visit_id?: string, panel?: string }>;
    dwellTime: GleanTimingDistribution;
    featureHighlightDismiss: GleanEventWithExtras<{ feature?: string, newtab_visit_id?: string }>;
    featureHighlightImpression: GleanEventWithExtras<{ feature?: string, newtab_visit_id?: string }>;
    featureHighlightOpen: GleanEventWithExtras<{ feature?: string, newtab_visit_id?: string }>;
    highlightsEnabled: GleanBoolean;
    homepageCategory: GleanString;
    inlineSelectionClick: GleanEventWithExtras<{ is_followed?: string|boolean, newtab_visit_id?: string, section_position?: string, topic?: string, topic_position?: string }>;
    inlineSelectionImpression: GleanEventWithExtras<{ newtab_visit_id?: string, section_position?: string }>;
    locale: GleanString;
    metricRegistered: Record<string, GleanBoolean>;
    newtabCategory: GleanString;
    opened: GleanEventWithExtras<{ newtab_visit_id?: string, source?: string, window_inner_height?: string, window_inner_width?: string }>;
    openedPageDwellTime: Record<"story_organic"|"story_sponsored"|"topsite_organic"|"topsite_sponsored", GleanTimingDistribution>;
    pageLayoutVariant: GleanString;
    pingRegistered: Record<string, GleanBoolean>;
    promoCardClick: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    promoCardDismiss: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    promoCardImpression: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    scroll: GleanBoolean;
    scroll100: GleanBoolean;
    scroll250: GleanBoolean;
    sectionsBlockSection: GleanEventWithExtras<{ content_redacted?: string|boolean, event_source?: string, newtab_visit_id?: string, section_position?: string }>;
    sectionsFollowSection: GleanEventWithExtras<{ content_redacted?: string|boolean, event_source?: string, newtab_visit_id?: string, section_position?: string }>;
    sectionsImpression: GleanEventWithExtras<{ content_redacted?: string|boolean, is_section_followed?: string|boolean, layout_name?: string, newtab_visit_id?: string, section_position?: string }>;
    sectionsLearnMore: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    sectionsUnblockSection: GleanEventWithExtras<{ content_redacted?: string|boolean, event_source?: string, newtab_visit_id?: string, section_position?: string }>;
    sectionsUnfollowSection: GleanEventWithExtras<{ content_redacted?: string|boolean, event_source?: string, newtab_visit_id?: string, section_position?: string }>;
    selectedTopics: GleanStringList;
    sovAllocation: GleanStringList;
    spacesSwitch: GleanEventWithExtras<{ method?: string, newtab_visit_id?: string, previous_space?: string, space?: string }>;
    sponsNavTrafficRecvd: GleanMemoryDistribution;
    sponsNavTrafficSent: GleanMemoryDistribution;
    tooltipClick: GleanEventWithExtras<{ feature?: string, newtab_visit_id?: string }>;
    topicNavigationClick: GleanEventWithExtras<{ event_source?: string, newtab_visit_id?: string, topic?: string }>;
    topicSelectionDismiss: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    topicSelectionOpen: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    topicSelectionTopicsSaved: GleanEventWithExtras<{ first_save?: string|boolean, newtab_visit_id?: string, previous_topics?: string, topics?: string }>;
    wallpaperCategoryClick: GleanEventWithExtras<{ newtab_visit_id?: string, selected_category?: string }>;
    wallpaperClick: GleanEventWithExtras<{ had_previous_wallpaper?: string|boolean, had_uploaded_previously?: string|boolean, newtab_visit_id?: string, selected_wallpaper?: string }>;
    wallpaperHighlightCtaClick: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    wallpaperHighlightDismissed: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    wallpaperSavedAdd: GleanEventWithExtras<{ newtab_visit_id?: string, saved_wallpaper_count?: string|number, wallpaper_source?: string }>;
    wallpaperSavedClick: GleanEventWithExtras<{ newtab_visit_id?: string, saved_wallpaper_count?: string|number, wallpaper_source?: string }>;
    wallpaperSavedRemove: GleanEventWithExtras<{ newtab_visit_id?: string, saved_wallpaper_count?: string|number, wallpaper_source?: string, was_applied?: string|boolean }>;
    weatherDetectLocation: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    weatherEnabled: GleanBoolean;
    weatherImpression: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    weatherLoadError: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    weatherLocationSelected: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    weatherOpenProviderUrl: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    weatherOptInSelection: GleanEventWithExtras<{ newtab_visit_id?: string, user_selection?: string }>;
    widgetsContainerAction: GleanEventWithExtras<{ action_type?: string, action_value?: string, newtab_visit_id?: string, widget_size?: string }>;
    widgetsCustomWidgetsClick: GleanEventWithExtras<{ button?: string, newtab_visit_id?: string }>;
    widgetsEnabled: GleanEventWithExtras<{ enabled?: string|boolean, newtab_visit_id?: string, widget_name?: string, widget_size?: string, widget_source?: string, widget_variant?: string }>;
    widgetsEnabledList: GleanStringList;
    widgetsError: GleanEventWithExtras<{ error_type?: string, newtab_visit_id?: string, widget_name?: string, widget_size?: string, widget_variant?: string }>;
    widgetsHomeList: GleanStringList;
    widgetsImpression: GleanEventWithExtras<{ newtab_visit_id?: string, widget_location?: string, widget_name?: string, widget_size?: string, widget_variant?: string }>;
    widgetsListsChangeDisplay: GleanEventWithExtras<{ display_status?: string|boolean, newtab_visit_id?: string }>;
    widgetsListsImpression: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    widgetsListsUserEvent: GleanEventWithExtras<{ newtab_visit_id?: string, user_action?: string }>;
    widgetsMerinoResult: GleanDualLabeledCounter;
    widgetsReady: GleanEventWithExtras<{ newtab_visit_id?: string, widget_location?: string, widget_name?: string, widget_size?: string, widget_variant?: string }>;
    widgetsTimerChangeDisplay: GleanEventWithExtras<{ display_status?: string|boolean, newtab_visit_id?: string }>;
    widgetsTimerImpression: GleanEventWithExtras<{ newtab_visit_id?: string }>;
    widgetsTimerToggleNotification: GleanEventWithExtras<{ display_status?: string|boolean, newtab_visit_id?: string }>;
    widgetsTimerUserEvent: GleanEventWithExtras<{ newtab_visit_id?: string, user_action?: string }>;
    widgetsUserEvent: GleanEventWithExtras<{ action_value?: string, newtab_visit_id?: string, user_action?: string, widget_location?: string, widget_name?: string, widget_size?: string, widget_source?: string, widget_variant?: string }>;
  }

  newtabSearch: {
    enabled: GleanBoolean;
    issued: GleanEventWithExtras<{ newtab_visit_id?: string, search_access_point?: string, telemetry_id?: string }>;
  }

  newtabContent: {
    click: GleanEventWithExtras<{ corpus_item_id?: string, dwell_time?: string|number, format?: string, is_section_followed?: string|boolean, is_sponsored?: string|boolean, layout_name?: string, matches_selected_topic?: string, position?: string|number, received_rank?: string|number, recommended_at?: string|number, scheduled_corpus_item_id?: string, section?: string, section_position?: string, selected_topics?: string, source_section_id?: string, topic?: string, variant_id?: string|number }>;
    coarseOs: GleanString;
    country: GleanString;
    dismiss: GleanEventWithExtras<{ corpus_item_id?: string, format?: string, is_section_followed?: string|boolean, is_sponsored?: string|boolean, position?: string|number, received_rank?: string|number, recommended_at?: string|number, scheduled_corpus_item_id?: string, section?: string, section_position?: string }>;
    experimentBranch: GleanString;
    experimentName: GleanString;
    followedSections: GleanStringList;
    impression: GleanEventWithExtras<{ corpus_item_id?: string, format?: string, is_section_followed?: string|boolean, is_sponsored?: string|boolean, layout_name?: string, position?: string|number, received_rank?: string|number, recommended_at?: string|number, scheduled_corpus_item_id?: string, section?: string, section_position?: string, selected_topics?: string, source_section_id?: string, topic?: string, variant_id?: string|number }>;
    inferredInterests: GleanObject;
    pingVersion: GleanQuantity;
    reportContentOpen: GleanEventWithExtras<{ corpus_item_id?: string, scheduled_corpus_item_id?: string }>;
    reportContentSubmit: GleanEventWithExtras<{ card_type?: string, corpus_item_id?: string, report_reason?: string, scheduled_corpus_item_id?: string, section?: string, section_position?: string, title?: string, topic?: string, url?: string }>;
    sectionsBlockSection: GleanEventWithExtras<{ event_source?: string, section?: string, section_position?: string }>;
    sectionsFollowSection: GleanEventWithExtras<{ event_source?: string, section?: string, section_position?: string }>;
    sectionsImpression: GleanEventWithExtras<{ is_section_followed?: string|boolean, layout_name?: string, section?: string, section_position?: string }>;
    sectionsUnblockSection: GleanEventWithExtras<{ event_source?: string, section?: string, section_position?: string }>;
    sectionsUnfollowSection: GleanEventWithExtras<{ event_source?: string, section?: string, section_position?: string }>;
    storiesFeedResult: Record<"bad_response"|"endpoint_disallowed"|"http_4xx"|"http_5xx"|"network"|"ohttp_config"|"success"|"timeout", GleanCounter>;
    storiesFeedState: GleanString;
    surfaceId: GleanString;
    surfaceIdRejected: GleanEventNoExtras;
    topSitesClick: GleanEventWithExtras<{ advertiser_name?: string, frecency_boosted?: string|boolean, frecency_boosted_has_exposure?: string|boolean, is_sponsored?: string|boolean, position?: string|number, visible_topsites?: string|number }>;
    topSitesDismiss: GleanEventWithExtras<{ advertiser_name?: string, is_sponsored?: string|boolean, position?: string|number }>;
    topSitesImpression: GleanEventWithExtras<{ advertiser_name?: string, frecency_boosted?: string|boolean, frecency_boosted_has_exposure?: string|boolean, is_sponsored?: string|boolean, position?: string|number, visible_topsites?: string|number }>;
    topSitesShowPrivacyClick: GleanEventWithExtras<{ advertiser_name?: string, position?: string|number }>;
    utcOffset: GleanQuantity;
  }

  pocket: {
    click: GleanEventWithExtras<{ background?: string|boolean, card_column?: string|number, content_redacted?: string|boolean, corpus_item_id?: string, event_source?: string, format?: string, is_section_followed?: string|boolean, is_sponsored?: string|boolean, layout_name?: string, matches_selected_topic?: string, newtab_visit_id?: string, position?: string|number, received_rank?: string|number, recommended_at?: string|number, scheduled_corpus_item_id?: string, section_position?: string }>;
    dismiss: GleanEventWithExtras<{ content_redacted?: string|boolean, corpus_item_id?: string, format?: string, is_section_followed?: string|boolean, is_sponsored?: string|boolean, newtab_visit_id?: string, position?: string|number, received_rank?: string|number, recommended_at?: string|number, scheduled_corpus_item_id?: string, section_position?: string }>;
    enabled: GleanBoolean;
    impression: GleanEventWithExtras<{ card_column?: string|number, content_redacted?: string|boolean, corpus_item_id?: string, format?: string, is_ad_eligible_position?: string|boolean, is_section_followed?: string|boolean, is_sponsored?: string|boolean, layout_name?: string, newtab_visit_id?: string, position?: string|number, received_rank?: string|number, recommended_at?: string|number, scheduled_corpus_item_id?: string, section_position?: string }>;
    isSignedIn: GleanBoolean;
    save: GleanEventWithExtras<{ corpus_item_id?: string, format?: string, is_section_followed?: string|boolean, is_sponsored?: string|boolean, matches_selected_topic?: string, newtab_visit_id?: string, position?: string|number, received_rank?: string|number, recommended_at?: string|number, scheduled_corpus_item_id?: string, section?: string, section_position?: string, selected_topics?: string, topic?: string }>;
    spocPlaceholderDuration: GleanTimingDistribution;
    sponsoredStoriesEnabled: GleanBoolean;
    topicClick: GleanEventWithExtras<{ newtab_visit_id?: string, topic?: string }>;
  }

  topsites: {
    add: GleanEventWithExtras<{ newtab_visit_id?: string, position?: string|number }>;
    changeDisplay: GleanEventWithExtras<{ newtab_visit_id?: string, rows?: string|number }>;
    click: GleanEventWithExtras<{ advertiser_name?: string, background?: string|boolean, event_source?: string, is_pinned?: string|boolean, is_sponsored?: string|boolean, newtab_visit_id?: string, position?: string|number, smart_scores?: string, smart_weights?: string, visible_topsites?: string|number }>;
    dismiss: GleanEventWithExtras<{ advertiser_name?: string, content_redacted?: string|boolean, is_sponsored?: string|boolean, newtab_visit_id?: string, position?: string|number }>;
    edit: GleanEventWithExtras<{ has_title_changed?: string|boolean, has_url_changed?: string|boolean, newtab_visit_id?: string, position?: string|number }>;
    enabled: GleanBoolean;
    impression: GleanEventWithExtras<{ advertiser_name?: string, is_ad_eligible_position?: string|boolean, is_pinned?: string|boolean, is_sponsored?: string|boolean, newtab_visit_id?: string, position?: string|number, smart_scores?: string, smart_weights?: string, visible_topsites?: string|number }>;
    pin: GleanEventWithExtras<{ newtab_visit_id?: string, position?: string|number }>;
    pinnedCount: GleanQuantity;
    prefChanged: GleanEventWithExtras<{ new_value?: string|boolean, pref_name?: string }>;
    rows: GleanQuantity;
    showPrivacyClick: GleanEventWithExtras<{ advertiser_name?: string, newtab_visit_id?: string, position?: string|number }>;
    sponsoredEnabled: GleanBoolean;
    sponsoredTilesConfigured: GleanQuantity;
    sponsoredTilesReceived: GleanText;
    unpin: GleanEventWithExtras<{ newtab_visit_id?: string, position?: string|number }>;
  }

  bookmarksSidebar: {
    cumulativeSearches: GleanCustomDistribution;
  }

  bookmarksToolbar: {
    init: GleanTimingDistribution;
  }

  historySidebar: {
    cumulativeFilterCount: GleanCustomDistribution;
    cumulativeSearches: GleanCustomDistribution;
    filterType: Record<"day"|"dayandsite"|"lastvisited"|"site"|"visited", GleanCounter>;
    lastvisitedTreeQueryTime: GleanTimingDistribution;
  }

  library: {
    cumulativeBookmarkSearches: GleanCustomDistribution;
    cumulativeHistorySearches: GleanCustomDistribution;
    historySearchTime: GleanTimingDistribution;
    link: Record<string, GleanCounter>;
    opened: Record<string, GleanCounter>;
    search: Record<string, GleanCounter>;
  }

  aboutpreferences: {
    change: GleanEventWithExtras<{ pane?: string, session?: string, setting?: string }>;
    close: GleanEventWithExtras<{ session?: string }>;
    showClick: GleanEventWithExtras<{ session?: string, value?: string }>;
    showHash: GleanEventWithExtras<{ session?: string, value?: string }>;
    showInitial: GleanEventWithExtras<{ session?: string, value?: string }>;
  }

  intlUiBrowserLanguage: {
    addDialog: GleanEventWithExtras<{ installId?: string, value?: string }>;
    applyMain: GleanEventNoExtras;
    reorderMain: GleanEventNoExtras;
  }

  networkProxySettings: {
    proxyTypePreference: GleanEventWithExtras<{ value?: string }>;
  }

  privacyUiEtp: {
    trackerCountToggled: GleanEventWithExtras<{ enabled?: string|boolean }>;
  }

  privacyUiFppClick: {
    checkbox: GleanEventWithExtras<{ checked?: string|boolean }>;
    menu: GleanEventWithExtras<{ value?: string }>;
  }

  securityDohSettings: {
    modeChangedButton: GleanEventWithExtras<{ value?: string }>;
    providerChoiceValue: GleanEventWithExtras<{ value?: string }>;
  }

  securityPreferencesWarnings: {
    warningDismissed: GleanEventNoExtras;
    warningFixed: GleanEventNoExtras;
    warningsShown: GleanEventWithExtras<{ count?: string|number }>;
  }

  windowLock: {
    toggled: GleanEventWithExtras<{ checked?: string|boolean }>;
    authenticate: GleanEventWithExtras<{ result?: string }>;
    locked: GleanEventWithExtras<{ trigger?: string }>;
  }

  aboutprivatebrowsing: {
    basicsModalShown: GleanEventNoExtras;
    clickPrivateWindowBasicsLink: GleanEventNoExtras;
    introAnimationPlayed: GleanEventNoExtras;
  }

  privateBrowsingResetPbm: {
    confirmPanel: GleanEventWithExtras<{ action?: string, reason?: string }>;
    resetAction: GleanEventWithExtras<{ did_confirm?: string|boolean }>;
  }

  profileLock: {
    failedLockCount: GleanQuantity;
  }

  profiles: {
    active: GleanBoolean;
    currentMissing: GleanEventWithExtras<{ profile_count?: string|number }>;
    profileCount: GleanQuantity;
    creationDate: GleanQuantity;
    creationPlace: Record<"legacy_existing"|"legacy_forced"|"xdg_config"|"xdg_default", GleanCounter>;
    daysSinceInstall: GleanQuantity;
    daysSinceUpdate: GleanQuantity;
    firstUseDate: GleanQuantity;
    otherProfiles: GleanObject;
    pathInProfilesIni: GleanBoolean;
    recoveredFromBackup: GleanQuantity;
    resetDate: GleanQuantity;
    source: GleanString;
    storeIdInProfilesIni: GleanBoolean;
    storeIdMismatch: GleanBoolean;
  }

  profilesDefault: {
    updated: GleanEventNoExtras;
  }

  profilesDelete: {
    cancel: GleanEventNoExtras;
    confirm: GleanEventNoExtras;
    displayed: GleanEventNoExtras;
  }

  profilesError: {
    avatar: GleanEventNoExtras;
  }

  profilesExisting: {
    alert: GleanEventWithExtras<{ value?: string }>;
    avatar: GleanEventWithExtras<{ value?: string }>;
    closed: GleanEventWithExtras<{ value?: string }>;
    deleted: GleanEventNoExtras;
    displayed: GleanEventNoExtras;
    learnMore: GleanEventNoExtras;
    name: GleanEventNoExtras;
    shortcut: GleanEventWithExtras<{ value?: string }>;
    theme: GleanEventWithExtras<{ value?: string }>;
  }

  profilesNew: {
    alert: GleanEventWithExtras<{ value?: string }>;
    avatar: GleanEventWithExtras<{ value?: string }>;
    closed: GleanEventWithExtras<{ value?: string }>;
    deleted: GleanEventNoExtras;
    displayed: GleanEventNoExtras;
    learnMore: GleanEventNoExtras;
    name: GleanEventNoExtras;
    theme: GleanEventWithExtras<{ value?: string }>;
  }

  profilesSelectorWindow: {
    launch: GleanEventNoExtras;
    showAtStartup: GleanEventWithExtras<{ value?: string }>;
  }

  securityUiProtections: {
    clickLwAboutLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickLwOpenButton: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickLwSyncLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickMobileAppLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickMtrAboutLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickMtrReportLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickMtrSignupButton: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickSettingsLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickTrackersAboutLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickVpnAppLinkAndroid: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickVpnAppLinkIos: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickVpnBannerClose: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickVpnBannerLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    clickVpnCardLink: GleanEventWithExtras<{ category?: string, value?: string }>;
    closeProtectionReport: GleanEventWithExtras<{ category?: string, value?: string }>;
    showProtectionReport: GleanEventWithExtras<{ category?: string, value?: string }>;
    showVpnBanner: GleanEventWithExtras<{ category?: string, value?: string }>;
  }

  referrals: {
    entrypointClicked: GleanEventWithExtras<{ entrypoint?: string }>;
  }

  screenshots: {
    canceledContextMenu: GleanEventNoExtras;
    canceledEscape: GleanEventNoExtras;
    canceledNavigation: GleanEventNoExtras;
    canceledOverlayCancel: GleanEventNoExtras;
    canceledPreviewCancel: GleanEventNoExtras;
    canceledQuickActions: GleanEventNoExtras;
    canceledSharePanel: GleanEventNoExtras;
    canceledShortcut: GleanEventNoExtras;
    canceledToolbarButton: GleanEventNoExtras;
    copyOverlayCopy: GleanEventWithExtras<{ element?: string, fullpage?: string, move?: string, region?: string, resize?: string, visible?: string }>;
    copyPreviewCopy: GleanEventWithExtras<{ element?: string, fullpage?: string, move?: string, region?: string, resize?: string, visible?: string }>;
    downloadOverlayDownload: GleanEventWithExtras<{ element?: string, fullpage?: string, move?: string, region?: string, resize?: string, visible?: string }>;
    downloadPreviewDownload: GleanEventWithExtras<{ element?: string, fullpage?: string, move?: string, region?: string, resize?: string, visible?: string }>;
    failedScreenshotTooLarge: GleanEventNoExtras;
    selectedElement: GleanEventNoExtras;
    selectedFullPage: GleanEventNoExtras;
    selectedRegionSelection: GleanEventNoExtras;
    selectedVisible: GleanEventNoExtras;
    startedContextMenu: GleanEventNoExtras;
    startedOverlayRetry: GleanEventNoExtras;
    startedPreviewRetry: GleanEventNoExtras;
    startedQuickActions: GleanEventNoExtras;
    startedSharePanel: GleanEventNoExtras;
    startedShortcut: GleanEventNoExtras;
    startedToolbarButton: GleanEventNoExtras;
  }

  browserEngagementNavigation: {
    aboutHome: Record<string, GleanCounter>;
    aboutNewtab: Record<string, GleanCounter>;
    contextmenu: Record<string, GleanCounter>;
    contextmenuVisual: Record<string, GleanCounter>;
    errorpage: Record<string, GleanCounter>;
    newtabSearchWidget: Record<string, GleanCounter>;
    newtabSearchbar: Record<string, GleanCounter>;
    privateNewtabSearchbar: Record<string, GleanCounter>;
    searchbar: Record<string, GleanCounter>;
    smartbar: Record<string, GleanCounter>;
    smartwindowActions: Record<string, GleanCounter>;
    smartwindowAssistant: Record<string, GleanCounter>;
    textSelection: Record<string, GleanCounter>;
    urlbar: Record<string, GleanCounter>;
    urlbarHandoff: Record<string, GleanCounter>;
    urlbarPersisted: Record<string, GleanCounter>;
    urlbarSearchmode: Record<string, GleanCounter>;
    webextension: Record<string, GleanCounter>;
  }

  browserSearchAdclicks: {
    aboutHome: Record<string, GleanCounter>;
    aboutNewtab: Record<string, GleanCounter>;
    contextmenu: Record<string, GleanCounter>;
    contextmenuVisual: Record<string, GleanCounter>;
    reload: Record<string, GleanCounter>;
    searchbar: Record<string, GleanCounter>;
    system: Record<string, GleanCounter>;
    tabhistory: Record<string, GleanCounter>;
    unknown: Record<string, GleanCounter>;
    urlbar: Record<string, GleanCounter>;
    urlbarHandoff: Record<string, GleanCounter>;
    urlbarPersisted: Record<string, GleanCounter>;
    urlbarSearchmode: Record<string, GleanCounter>;
    webextension: Record<string, GleanCounter>;
  }

  browserSearchContent: {
    aboutHome: Record<string, GleanCounter>;
    aboutNewtab: Record<string, GleanCounter>;
    contextmenu: Record<string, GleanCounter>;
    contextmenuVisual: Record<string, GleanCounter>;
    reload: Record<string, GleanCounter>;
    searchbar: Record<string, GleanCounter>;
    system: Record<string, GleanCounter>;
    tabhistory: Record<string, GleanCounter>;
    unknown: Record<string, GleanCounter>;
    urlbar: Record<string, GleanCounter>;
    urlbarHandoff: Record<string, GleanCounter>;
    urlbarPersisted: Record<string, GleanCounter>;
    urlbarSearchmode: Record<string, GleanCounter>;
    webextension: Record<string, GleanCounter>;
  }

  browserSearchWithads: {
    aboutHome: Record<string, GleanCounter>;
    aboutNewtab: Record<string, GleanCounter>;
    contextmenu: Record<string, GleanCounter>;
    contextmenuVisual: Record<string, GleanCounter>;
    reload: Record<string, GleanCounter>;
    searchbar: Record<string, GleanCounter>;
    system: Record<string, GleanCounter>;
    tabhistory: Record<string, GleanCounter>;
    unknown: Record<string, GleanCounter>;
    urlbar: Record<string, GleanCounter>;
    urlbarHandoff: Record<string, GleanCounter>;
    urlbarPersisted: Record<string, GleanCounter>;
    urlbarSearchmode: Record<string, GleanCounter>;
    webextension: Record<string, GleanCounter>;
  }

  newtabSearchAd: {
    click: GleanEventWithExtras<{ is_follow_on?: string|boolean, is_tagged?: string|boolean, newtab_visit_id?: string, search_access_point?: string, telemetry_id?: string }>;
    impression: GleanEventWithExtras<{ is_follow_on?: string|boolean, is_tagged?: string|boolean, newtab_visit_id?: string, search_access_point?: string, telemetry_id?: string }>;
  }

  sap: {
    counts: GleanEventWithExtras<{ overridden_by_third_party?: string|boolean, partner_code?: string, provider_id?: string, provider_name?: string, source?: string }>;
    deprecatedCounts: Record<string, GleanCounter>;
    searchFormCounts: GleanEventWithExtras<{ provider_id?: string, source?: string }>;
  }

  sapImpressionCounts: {
    contextmenuVisual: Record<string, GleanCounter>;
    textSelection: Record<string, GleanCounter>;
  }

  searchbar: {
    selectedResultMethod: Record<"click"|"enter"|"enterSelection", GleanCounter>;
  }

  serp: {
    abandonment: GleanEventWithExtras<{ impression_id?: string, reason?: string }>;
    adImpression: GleanEventWithExtras<{ ads_hidden?: string|number, ads_loaded?: string|number, ads_visible?: string|number, component?: string, impression_id?: string }>;
    adsBlockedCount: Record<"beyond_viewport"|"hidden_child"|"hidden_parent", GleanCounter>;
    categorization: GleanEventWithExtras<{ app_version?: string|number, channel?: string, is_shopping_page?: string|boolean, mappings_version?: string|number, num_ads_clicked?: string|number, num_ads_hidden?: string|number, num_ads_loaded?: string|number, num_ads_visible?: string|number, organic_category?: string|number, organic_num_domains?: string|number, organic_num_inconclusive?: string|number, organic_num_unknown?: string|number, partner_code?: string, provider?: string, region?: string, sponsored_category?: string|number, sponsored_num_domains?: string|number, sponsored_num_inconclusive?: string|number, sponsored_num_unknown?: string|number, tagged?: string|boolean }>;
    categorizationDuration: GleanTimingDistribution;
    categorizationNoMapFound: GleanCounter;
    dclAdImpression: GleanEventWithExtras<{ ads_hidden?: string|number, ads_loaded?: string|number, ads_visible?: string|number, component?: string, impression_id?: string }>;
    dclImpression: GleanEventWithExtras<{ categorization_ms?: string|number, has_ai_summary?: string|boolean, impression_id?: string, ms_since_dcl?: string|number, ready_state?: string, scan?: string, shopping_tab_displayed?: string|boolean }>;
    engagement: GleanEventWithExtras<{ action?: string, impression_id?: string, target?: string }>;
    experimentInfo: GleanObject;
    impression: GleanEventWithExtras<{ has_ai_summary?: string|boolean, impression_id?: string, is_private?: string|boolean, is_shopping_page?: string|boolean, is_signed_in?: string|boolean, partner_code?: string, prescan?: string, provider?: string, scan?: string, search_mode?: string, shopping_tab_displayed?: string|boolean, source?: string, tagged?: string|boolean }>;
  }

  urlbarSearchmode: {
    bookmarkmenu: Record<string, GleanCounter>;
    handoff: Record<string, GleanCounter>;
    historymenu: Record<string, GleanCounter>;
    keywordoffer: Record<string, GleanCounter>;
    messagingSystem: Record<string, GleanCounter>;
    oneoff: Record<string, GleanCounter>;
    other: Record<string, GleanCounter>;
    searchbutton: Record<string, GleanCounter>;
    shortcut: Record<string, GleanCounter>;
    tabmenu: Record<string, GleanCounter>;
    tabtosearch: Record<string, GleanCounter>;
    tabtosearchOnboard: Record<string, GleanCounter>;
    topsitesNewtab: Record<string, GleanCounter>;
    topsitesUrlbar: Record<string, GleanCounter>;
    touchbar: Record<string, GleanCounter>;
    typed: Record<string, GleanCounter>;
    urlLikeQuery: GleanRate;
  }

  sessionRestore: {
    allFilesCorrupt: Record<"false"|"true", GleanCounter>;
    autoRestoreDurationUntilEagerTabsRestored: GleanTimingDistribution;
    backupCanBeLoadedSessionFile: GleanEventWithExtras<{ can_load?: string, loadfail_reason?: string, path_key?: string }>;
    collectAllWindowsData: GleanTimingDistribution;
    collectData: GleanTimingDistribution;
    collectSessionHistory: GleanTimingDistribution;
    corruptFile: Record<"false"|"true", GleanCounter>;
    emptySessionWrite: GleanEventWithExtras<{ closed_windows?: string|number, is_final_write?: string|boolean, prev_size_bytes?: string|number, prev_tabs?: string|number, prev_windows?: string|number, run_state?: string, size_bytes?: string|number, windows?: string|number }>;
    fileSizeBytes: GleanMemoryDistribution;
    manualRestoreDurationUntilEagerTabsRestored: GleanTimingDistribution;
    newTabOnRestoreEnabled: GleanBoolean;
    numberOfEagerTabsRestored: GleanCustomDistribution;
    numberOfTabsRestored: GleanCustomDistribution;
    numberOfWindowsRestored: GleanCustomDistribution;
    readFile: GleanTimingDistribution;
    restorePageOutcome: GleanEventWithExtras<{ outcome?: string, show_reason?: string, single_tabs_restored?: string|number, tabs_offered?: string|number, tabs_selected?: string|number, windows_offered?: string|number, windows_selected?: string|number }>;
    restoreWindow: GleanTimingDistribution;
    shutdownFlushAllOutcomes: Record<"abnormal_content_shutdown"|"complete"|"oop_frameloader_crashed"|"timed_out", GleanCounter>;
    shutdownOk: Record<"false"|"true", GleanCounter>;
    shutdownSuccessSessionStartup: GleanEventWithExtras<{ shutdown_ok?: string, shutdown_reason?: string }>;
    shutdownType: Record<"async"|"sync", GleanCounter>;
    startupInitSession: GleanTimingDistribution;
    startupOnloadInitialWindow: GleanTimingDistribution;
    startupSessionAutoRestored: GleanEventWithExtras<{ new_tab_action?: string }>;
    startupSessionAvailability: GleanEventWithExtras<{ clean?: string, clean_backup?: string, clears_history_on_shutdown?: string|boolean, closed_windows?: string|number, format?: string, new_profile?: string|boolean, origin?: string, previous_push_run?: string, previous_shutdown?: string, receive_push_messages?: string|boolean, recovery?: string, recovery_backup?: string, restarted_by_os?: string|boolean, resume_from_crash?: string|boolean, resume_session_once?: string|boolean, resuming_after_os_restart?: string|boolean, startup_page_is_resume?: string|boolean, tabs?: string|number, upgrade_backup?: string, windows?: string|number }>;
    startupSessionDecision: GleanEventWithExtras<{ action?: string, init_error?: string, interstitial_reason?: string, permanent_private?: string|boolean, previous_session_crashed?: string|boolean, resume_reason?: string, session_type?: string }>;
    startupSessionOutcome: GleanEventWithExtras<{ outcome?: string }>;
    startupTimeline: Record<"sessionRestoreInitialized"|"sessionRestoreRestoring", GleanQuantity>;
    tabGroupIntegrityChecked: Record<"closed_group"|"closed_window_group"|"closed_window_grouped_tab"|"open_window_group"|"open_window_grouped_tab"|"saved_group", GleanCounter>;
    tabGroupIntegrityProblems: Record<"closed_group_without_tabs"|"closed_window_check_failed"|"closed_window_group_without_tabs"|"closed_window_tab_missing_group"|"last_session_check_failed"|"open_window_check_failed"|"open_window_group_without_tabs"|"open_window_tab_missing_group"|"saved_group_not_object"|"saved_group_stale_restore_flag"|"saved_group_without_tabs"|"saved_groups_check_failed", GleanCounter>;
    windowFeaturesMismatchIgnored: GleanEventWithExtras<{ entry_point?: string, existing_features?: string, requested_features?: string }>;
    writeAttempts: GleanCounter;
    writeFailure: GleanEventWithExtras<{ cause?: string, is_final_write?: string|boolean, session_written?: string|boolean, step?: string }>;
    writeFile: GleanTimingDistribution;
    writeOutcome: Record<"failed"|"session_written_backup_failed"|"success", GleanCounter>;
  }

  collectionShare: {
    ctaClicked: GleanEventWithExtras<{ button?: string, signed_in?: string|boolean }>;
    dialogOpen: GleanEventWithExtras<{ share_type?: string, signed_in?: string|boolean }>;
    error: GleanEventWithExtras<{ error_type?: string, status_code?: string|number }>;
  }

  shareButton: {
    impression: GleanEventWithExtras<{ action?: string, is_shareable?: string|boolean }>;
  }

  customIcon: {
    changed: GleanEventWithExtras<{ icon_id?: string }>;
    current: GleanString;
  }

  bookmarks: {
    sidebarToggle: GleanEventWithExtras<{ opened?: string|boolean, version?: string }>;
  }

  browserUiInteraction: {
    sidebarBookmarks: Record<"add_bookmark_cancelled"|"add_bookmark_confirmed"|"add_bookmark_folder_cancelled"|"add_bookmark_folder_confirmed"|"add_separator"|"copy_bookmark_url"|"cut_bookmark"|"edit_bookmark_cancelled"|"edit_bookmark_confirmed"|"open_all_bookmarks"|"open_in_new_container_tab"|"open_in_new_tab"|"open_in_new_window"|"open_in_private_window"|"rename_bookmark_folder_cancelled"|"rename_bookmark_folder_confirmed"|"search"|"sort_bookmarks_by_name", GleanCounter>;
    sidebarHistory: Record<"bookmark_tab_cancelled"|"bookmark_tab_confirmed"|"clear_all_website_data_cancelled"|"clear_all_website_data_confirmed"|"clear_history_cancelled"|"clear_history_confirmed"|"copy_link"|"delete_from_history"|"open_in_new_container_tab"|"open_in_new_tab"|"open_in_new_window"|"open_in_private_window"|"search", GleanCounter>;
    sidebarSortHistory: GleanEventWithExtras<{ sort_type?: string }>;
    sidebarSyncedTabs: Record<"bookmark_tab_cancelled"|"bookmark_tab_confirmed"|"close_tab_on_connected_device"|"copy_link"|"open_in_new_window"|"open_in_private_window"|"search", GleanCounter>;
    allTabsPanelDragstartTabEventCount: GleanCounter;
    allTabsPanelEntrypoint: Record<string, GleanCounter>;
    listAllTabsAction: Record<"close_all_duplicates"|"search_tabs"|"tabs_from_devices", GleanCounter>;
    tabMovement: Record<"from_external_app_next_to_active_tab"|"from_external_app_tab_strip_end"|"not_from_external_app", GleanCounter>;
    textrecognitionError: GleanCounter;
    appMenu: Record<string, GleanCounter>;
    bookmarksBar: Record<string, GleanCounter>;
    contentContext: Record<string, GleanCounter>;
    menuBar: Record<string, GleanCounter>;
    navBar: Record<string, GleanCounter>;
    overflowMenu: Record<string, GleanCounter>;
    pageactionPanel: Record<string, GleanCounter>;
    pageactionUrlbar: Record<string, GleanCounter>;
    pinnedOverflowMenu: Record<string, GleanCounter>;
    preferencesPaneAbout: Record<string, GleanCounter>;
    preferencesPaneAccessibility: Record<string, GleanCounter>;
    preferencesPaneAi: Record<string, GleanCounter>;
    preferencesPaneAppearance: Record<string, GleanCounter>;
    preferencesPaneContainers: Record<string, GleanCounter>;
    preferencesPaneDownloads: Record<string, GleanCounter>;
    preferencesPaneExperimental: Record<string, GleanCounter>;
    preferencesPaneGeneral: Record<string, GleanCounter>;
    preferencesPaneHome: Record<string, GleanCounter>;
    preferencesPaneLanguages: Record<string, GleanCounter>;
    preferencesPaneMoreFromMozilla: Record<string, GleanCounter>;
    preferencesPanePasswordsAutofill: Record<string, GleanCounter>;
    preferencesPanePermissionsData: Record<string, GleanCounter>;
    preferencesPanePrivacy: Record<string, GleanCounter>;
    preferencesPaneSearch: Record<string, GleanCounter>;
    preferencesPaneSearchResults: Record<string, GleanCounter>;
    preferencesPaneSync: Record<string, GleanCounter>;
    preferencesPaneTabsBrowsing: Record<string, GleanCounter>;
    preferencesPaneUnknown: Record<string, GleanCounter>;
    tabsBar: Record<string, GleanCounter>;
    tabsContext: Record<string, GleanCounter>;
    tabsContextEntrypoint: Record<string, GleanCounter>;
    unifiedExtensionsArea: Record<string, GleanCounter>;
    verticalTabsContainer: Record<string, GleanCounter>;
    keyboard: Record<string, GleanCounter>;
  }

  contextualManager: {
    passwordsEnabled: GleanEventWithExtras<{ checked?: string|boolean }>;
    sidebarToggle: GleanEventWithExtras<{ opened?: string|boolean, version?: string }>;
    notificationInteraction: GleanEventWithExtras<{ action_type?: string, notification_detail?: string }>;
    notificationShown: GleanEventWithExtras<{ notification_detail?: string }>;
    recordsInteraction: GleanEventWithExtras<{ interaction_type?: string }>;
    recordsUpdate: GleanEventWithExtras<{ change_type?: string }>;
    toolbarAction: GleanEventWithExtras<{ option_name?: string, trigger?: string }>;
  }

  extension: {
    sidebarToggle: GleanEventWithExtras<{ addon_id?: string, addon_name?: string, opened?: string|boolean, version?: string }>;
  }

  history: {
    sidebarToggle: GleanEventWithExtras<{ opened?: string|boolean, version?: string }>;
  }

  pinnedTabs: {
    activations: Record<"horizontal_bar"|"sidebar", GleanCounter>;
    close: GleanEventWithExtras<{ layout?: string }>;
    count: Record<"horizontal_bar"|"sidebar", GleanQuantity>;
    pin: GleanEventWithExtras<{ layout?: string, source?: string }>;
  }

  sidebar: {
    addonIconClick: GleanEventWithExtras<{ addon_id?: string, sidebar_open?: string|boolean }>;
    bookmarksIconClick: GleanEventWithExtras<{ sidebar_open?: string|boolean }>;
    chatbotIconClick: GleanEventWithExtras<{ sidebar_open?: string|boolean }>;
    displaySettings: GleanString;
    expand: GleanEventNoExtras;
    historyIconClick: GleanEventWithExtras<{ sidebar_open?: string|boolean }>;
    keyboardShortcut: GleanEventWithExtras<{ opened?: string|boolean, panel?: string }>;
    link: Record<string, GleanCounter>;
    openTabsIconClick: GleanEventWithExtras<{ sidebar_open?: string|boolean }>;
    passwordsIconClick: GleanEventWithExtras<{ sidebar_open?: string|boolean }>;
    positionSettings: GleanString;
    resize: GleanEventWithExtras<{ current?: string|number, percentage?: string|number, previous?: string|number }>;
    search: Record<string, GleanCounter>;
    syncedTabsIconClick: GleanEventWithExtras<{ sidebar_open?: string|boolean }>;
    tabsLayout: GleanString;
    width: GleanQuantity;
  }

  sidebarCustomize: {
    bookmarksEnabled: GleanEventWithExtras<{ checked?: string|boolean }>;
    chatbotEnabled: GleanEventWithExtras<{ checked?: string|boolean }>;
    expandOnHoverEnabled: GleanEventWithExtras<{ checked?: string|boolean }>;
    extensionsClicked: GleanEventNoExtras;
    firefoxSettingsClicked: GleanEventNoExtras;
    historyEnabled: GleanEventWithExtras<{ checked?: string|boolean }>;
    iconClick: GleanEventNoExtras;
    panelToggle: GleanEventWithExtras<{ opened?: string|boolean }>;
    sidebarDisplay: GleanEventWithExtras<{ preference?: string }>;
    sidebarPosition: GleanEventWithExtras<{ position?: string }>;
    syncedTabsEnabled: GleanEventWithExtras<{ checked?: string|boolean }>;
    tabsDisplay: GleanEventWithExtras<{ checked?: string|boolean }>;
    tabsLayout: GleanEventWithExtras<{ orientation?: string }>;
  }

  syncedTabs: {
    sidebarToggle: GleanEventWithExtras<{ opened?: string|boolean, synced_tabs_loaded?: string|boolean, version?: string }>;
    clickFxaAppMenu: GleanEventWithExtras<{ filter?: string, tab_pos?: string }>;
    clickFxaAvatarMenu: GleanEventWithExtras<{ filter?: string, tab_pos?: string }>;
    clickSyncedTabsSidebar: GleanEventWithExtras<{ filter?: string, tab_pos?: string }>;
  }

  browserTabclose: {
    permitUnloadTime: GleanTimingDistribution;
    timeAnim: GleanTimingDistribution;
    timeNoAnim: GleanTimingDistribution;
  }

  browserTabswitch: {
    spinnerVisible: GleanTimingDistribution;
    spinnerVisibleTrigger: Record<"none"|"onEndSwapDocShells"|"onLayersReady"|"onLoadTimeout"|"onSizeModeOrOcc"|"postActions"|"preActions", GleanCounter>;
    total: GleanTimingDistribution;
    update: GleanTimingDistribution;
  }

  linkHandling: {
    openFromExternalApp: GleanEventWithExtras<{ next_to_active_tab?: string|boolean }>;
    openNextToActiveTabSettingsChange: GleanEventWithExtras<{ checked?: string|boolean }>;
    openNextToActiveTabSettingsEnabled: GleanBoolean;
  }

  performanceInteraction: {
    tabSwitchComposite: GleanTimingDistribution;
    keypressPresentLatency: GleanTimingDistribution;
    mouseupClickPresentLatency: GleanTimingDistribution;
  }

  splitview: {
    end: GleanEventWithExtras<{ tab_layout?: string, trigger?: string }>;
    resize: GleanEventWithExtras<{ width?: string|number }>;
    reverse: GleanEventWithExtras<{ trigger?: string }>;
    start: GleanEventWithExtras<{ tab_layout?: string, tabgroup?: string, trigger?: string }>;
    uriCount: Record<"1"|"2", GleanCounter>;
  }

  tab: {
    actions: Record<"activate"|"adopt"|"close"|"detach"|"move"|"pin"|"unpin", GleanCounter>;
    interaction: GleanEventWithExtras<{ action?: string, layout?: string, source?: string, tab_count?: string|number }>;
    staleDragRecovery: Record<"session_ended"|"session_live", GleanCounter>;
    tabCount: Record<"activate"|"adopt"|"close"|"detach"|"move"|"pin"|"unpin", GleanCounter>;
  }

  tabgroup: {
    activeGroups: Record<"collapsed"|"expanded", GleanQuantity>;
    addTab: GleanEventWithExtras<{ group_type?: string, layout?: string, source?: string, tabs?: string|number }>;
    createGroup: GleanEventWithExtras<{ id?: string, layout?: string, source?: string, tabs?: string|number }>;
    delete: GleanEventWithExtras<{ id?: string, source?: string }>;
    groupInteractions: Record<"change_color"|"collapse"|"copy_all_links"|"delete"|"expand"|"hover_preview"|"move_window"|"open_appmenu_list"|"open_recent"|"open_suggest"|"open_tabmenu"|"open_toolbar_list"|"rename"|"reopen"|"save"|"ungroup", GleanCounter>;
    reopen: GleanEventWithExtras<{ id?: string, layout?: string, source?: string, type?: string }>;
    save: GleanEventWithExtras<{ id?: string, user_triggered?: string|boolean }>;
    savedGroups: GleanQuantity;
    smartTab: GleanEventWithExtras<{ enabled?: string|boolean }>;
    smartTabEnabled: GleanBoolean;
    smartTabOptin: GleanEventWithExtras<{ step?: string }>;
    smartTabSuggest: GleanEventWithExtras<{ action?: string, backend?: string, id?: string, model_revision?: string, tabs_approved?: string|number, tabs_in_group?: string|number, tabs_in_window?: string|number, tabs_removed?: string|number, tabs_suggested?: string|number }>;
    smartTabTopic: GleanEventWithExtras<{ action?: string, backend?: string, id?: string, label_reason?: string, levenshtein_distance?: string|number, ml_label_length?: string|number, model_revision?: string, tabs_in_group?: string|number, user_label_length?: string|number }>;
    tabCountInGroups: Record<"inside"|"outside", GleanQuantity>;
    tabInteractions: Record<"activate_collapsed"|"activate_expanded"|"add"|"close_tab_other"|"close_tabmenu"|"close_tabstrip"|"duplicate"|"new"|"remove_new_window"|"remove_other_window"|"remove_same_window"|"reorder", GleanCounter>;
    tabsPerActiveGroup: Record<"average"|"max"|"median"|"min", GleanQuantity>;
    tabsPerSavedGroup: Record<"average"|"max"|"median"|"min", GleanQuantity>;
    ungroup: GleanEventWithExtras<{ id?: string, source?: string }>;
  }

  tabNotes: {
    added: GleanEventWithExtras<{ note_length?: string|number, source?: string }>;
    deleted: GleanEventWithExtras<{ note_age_hours?: string|number, source?: string }>;
    edited: GleanEventWithExtras<{ note_length?: string|number, source?: string }>;
    expanded: GleanEventWithExtras<{ note_length?: string|number }>;
  }

  webApp: {
    activate: GleanEventNoExtras;
    eject: GleanEventNoExtras;
    install: GleanEventNoExtras;
    installedWebAppCount: GleanQuantity;
    moveToTaskbar: GleanEventNoExtras;
    pin: GleanEventWithExtras<{ result?: string }>;
    uninstall: GleanEventNoExtras;
    unpin: GleanEventWithExtras<{ removal_result?: string, result?: string }>;
    usageTime: GleanTimingDistribution;
  }

  textRecognition: {
    apiPerformance: GleanTimingDistribution;
    interactionTiming: GleanTimingDistribution;
    textLength: GleanCustomDistribution;
  }

  quickSuggest: {
    advertiser: GleanString;
    blockId: GleanString;
    contextId: GleanUuid;
    country: GleanString;
    experimentBranch: GleanString;
    experimentName: GleanString;
    iabCategory: GleanString;
    improveSuggestExperience: GleanBoolean;
    isClicked: GleanBoolean;
    matchType: GleanString;
    pingType: GleanString;
    position: GleanQuantity;
    reportingUrl: GleanUrl;
    requestId: GleanString;
    source: GleanString;
    suggestedIndex: GleanString;
    suggestedIndexRelativeToGroup: GleanBoolean;
    suggestionId: GleanString;
  }

  suggest: {
    ingestDownloadTime: Record<"amo-suggestions"|"amp"|"configuration"|"icon"|"mdn-suggestions"|"weather"|"wikipedia"|"yelp-suggestions", GleanTimingDistribution>;
    ingestTime: Record<"amo-suggestions"|"amp"|"configuration"|"icon"|"mdn-suggestions"|"weather"|"wikipedia"|"yelp-suggestions", GleanTimingDistribution>;
    queryTime: Record<"amo"|"amp"|"mdn"|"weather"|"wikipedia"|"yelp", GleanTimingDistribution>;
  }

  suggestRelevance: {
    outcome: Record<"boosted"|"decreased", GleanCounter>;
    status: Record<"failure"|"success", GleanCounter>;
  }

  urlbar: {
    abandonment: GleanEventWithExtras<{ abandonment_type?: string, actions?: string, available_semantic_sources?: string, chat_id?: string, groups?: string, intent?: string, interaction?: string, location?: string, model?: string, n_chars?: string|number, n_results?: string|number, n_words?: string|number, results?: string, sap?: string, search_engine_default_id?: string, search_mode?: string, semantic_distances?: string, window_mode?: string }>;
    autocompleteFirstResultTime: GleanTimingDistribution;
    autocompleteSixthResultTime: GleanTimingDistribution;
    autofillDeletion: GleanCounter;
    bounce: GleanEventWithExtras<{ chat_id?: string, engagement_type?: string, intent?: string, interaction?: string, location?: string, model?: string, n_chars?: string|number, n_results?: string|number, n_words?: string|number, provider?: string, results?: string, sap?: string, search_engine_default_id?: string, search_mode?: string, selected_position?: string|number, selected_result?: string, threshold?: string|number, view_time?: string|number, window_mode?: string }>;
    disable: GleanEventWithExtras<{ chat_id?: string, feature?: string, intent?: string, interaction?: string, location?: string, model?: string, n_chars?: string|number, n_results?: string|number, n_words?: string|number, results?: string, sap?: string, search_engine_default_id?: string, search_mode?: string, selected_result?: string, window_mode?: string }>;
    engagement: GleanEventWithExtras<{ actions?: string, available_semantic_sources?: string, chat_id?: string, engagement_type?: string, groups?: string, intent?: string, interaction?: string, location?: string, model?: string, modifiers?: string, n_chars?: string|number, n_results?: string|number, n_words?: string|number, provider?: string, results?: string, sap?: string, search_engine_default_id?: string, search_mode?: string, selected_position?: string|number, selected_result?: string, semantic_distances?: string, window_mode?: string }>;
    exposure: GleanEventWithExtras<{ results?: string, sap?: string, terminal?: string }>;
    heuristicResultMissing: GleanRate;
    keywordExposure: GleanEventWithExtras<{ keyword?: string, result?: string, sap?: string, terminal?: string|boolean }>;
    prefMaxResults: GleanQuantity;
    prefSuggestAll: GleanBoolean;
    prefSuggestOnlineAvailable: GleanBoolean;
    prefSuggestOnlineEnabled: GleanBoolean;
    prefSuggestSponsored: GleanBoolean;
    prefSuggestTopsites: GleanBoolean;
  }

  urlbarAutofill: {
    inputContextMenuDismissal: Record<"dismiss"|"forget", GleanCounter>;
    reintegration: Record<"origin"|"url", GleanCounter>;
    reintegrationAfterBackspace: Record<"origin"|"url", GleanTimingDistribution>;
  }

  urlbarMerino: {
    latencyByResponseStatus: Record<string, GleanTimingDistribution>;
  }

  urlbarPersistedsearchterms: {
    revertByPopupCount: GleanCounter;
    viewCount: GleanCounter;
  }

  urlbarQuickaction: {
    picked: Record<string, GleanCounter>;
  }

  urlbarTrending: {
    block: GleanCounter;
  }

  urlbarUnifiedsearchbutton: {
    opened: GleanCounter;
    picked: Record<string, GleanCounter>;
  }

  urlbarZeroprefix2: {
    abandonment: Record<"newtab_searchbar"|"private_newtab_searchbar"|"searchbar"|"smartbar"|"urlbar", GleanCounter>;
    engagement: Record<"newtab_searchbar"|"private_newtab_searchbar"|"searchbar"|"smartbar"|"urlbar", GleanCounter>;
    exposure: Record<"newtab_searchbar"|"private_newtab_searchbar"|"searchbar"|"smartbar"|"urlbar", GleanCounter>;
  }

  customWidgets: {
    changeSize: GleanEventWithExtras<{ size?: string }>;
    menuClick: GleanEventWithExtras<{ item?: string }>;
    moveToNewtab: GleanEventNoExtras;
    moveToSidebar: GleanEventNoExtras;
  }

  widgetGeneration: {
    created: GleanEventWithExtras<{ cached_tokens?: string|number, completion_tokens?: string|number, duration?: string|number, effort?: string, model?: string, prompt_tokens?: string|number, prompt_version?: string, turns?: string|number }>;
    failed: GleanEventWithExtras<{ code?: string, http_status?: string|number, name?: string }>;
  }

  addonsSearchDetection: {
    etldChangeOther: GleanEventWithExtras<{ addonId?: string, addonVersion?: string, from?: string, to?: string, value?: string }>;
    etldChangeWebrequest: GleanEventWithExtras<{ addonId?: string, addonVersion?: string, from?: string, to?: string, value?: string }>;
    sameSiteRedirect: GleanEventWithExtras<{ addonId?: string, addonVersion?: string, origin?: string, paramChanged?: string }>;
  }

  browserContentCrash: {
    dumpUnavailable: GleanCounter;
    notSubmitted: GleanCounter;
  }

  browserSanitizer: {
    cache: GleanTimingDistribution;
    cookies: GleanTimingDistribution;
    dialogClosed: GleanEventWithExtras<{ entry_point?: string, outcome?: string }>;
    dialogOpened: GleanEventWithExtras<{ entry_point?: string }>;
    downloads: GleanTimingDistribution;
    formdata: GleanTimingDistribution;
    history: GleanTimingDistribution;
    openwindows: GleanTimingDistribution;
    sessions: GleanTimingDistribution;
    sitesettings: GleanTimingDistribution;
    total: GleanTimingDistribution;
  }

  browserUi: {
    customizedWidgets: Record<string, GleanCounter>;
    mirrorForToolbarWidgets: Record<string, GleanBoolean>;
    toolbarWidgets: GleanObject;
  }

  browserUsage: {
    interaction: GleanEventWithExtras<{ flow_id?: string, source?: string, widget_id?: string }>;
  }

  contextualServices: {
    contextId: GleanUuid;
  }

  homepage: {
    preferenceIgnore: GleanEventWithExtras<{ value?: string, webExtensionId?: string }>;
  }

  installation: {
    firstSeenFull: GleanEventWithExtras<{ admin_user?: string, build_id?: string, default_path?: string, from_msi?: string, install_existed?: string, profdir_existed?: string, silent?: string, version?: string }>;
    firstSeenMsix: GleanEventWithExtras<{ admin_user?: string, build_id?: string, default_path?: string, from_msi?: string, install_existed?: string, profdir_existed?: string, silent?: string, version?: string }>;
    firstSeenStub: GleanEventWithExtras<{ admin_user?: string, build_id?: string, default_path?: string, from_msi?: string, install_existed?: string, profdir_existed?: string, silent?: string, version?: string }>;
  }

  installationFirstSeen: {
    adminUser: GleanBoolean;
    defaultPath: GleanBoolean;
    failureReason: GleanString;
    fromMsi: GleanBoolean;
    installExisted: GleanBoolean;
    installerType: GleanString;
    profdirExisted: GleanBoolean;
    silent: GleanBoolean;
    version: GleanString;
  }

  linkIconSizesAttr: {
    dimension: GleanCustomDistribution;
    usage: GleanCustomDistribution;
  }

  privacyReducedPageProtection: {
    bannerShown: GleanCounter;
    disableClicked: GleanCounter;
    reloadClicked: GleanCounter;
  }

  themePicker: {
    appearance: GleanString;
    change: GleanEventWithExtras<{ appearance?: string, layout?: string, native_theme?: string|boolean, property?: string, session?: string, source?: string, theme_id?: string }>;
    nativeTheme: GleanBoolean;
    shown: GleanEventWithExtras<{ layout?: string, session?: string, source?: string }>;
  }

  timestamps: {
    aboutHomeTopsitesFirstPaint: GleanQuantity;
    firstPaint: GleanQuantity;
    firstPaintTwo: GleanQuantity;
  }

  uiDensity: {
    mode: GleanEventWithExtras<{ auto_adjustments_prior?: string|number, current?: string, device_pixel_ratio?: string, effective?: string, on_startup?: string|boolean, previous?: string, touch_capable?: string, window_height?: string|number, window_width?: string|number }>;
  }

  webNotificationPermission: {
    centerPermissionChanged: GleanEventWithExtras<{ new_state?: string, previous_state?: string, site_category?: string }>;
    closedDeliveryEnabled: GleanBoolean;
    iconClicked: GleanEventWithExtras<{ site_category?: string }>;
    iconShown: GleanEventWithExtras<{ site_category?: string }>;
    permissionRevokedPreferences: GleanEventWithExtras<{ site_category?: string }>;
    permissionRevokedToolbar: GleanEventWithExtras<{ site_category?: string }>;
    promptBlocked: GleanEventWithExtras<{ reason?: string, site_category?: string }>;
    promptInteraction: GleanEventWithExtras<{ action?: string, is_persistent?: string|boolean, site_category?: string }>;
    promptShown: GleanEventWithExtras<{ site_category?: string, trigger?: string }>;
    sitesAlways: GleanQuantity;
    sitesBlocked: GleanQuantity;
    sitesWhenOpen: GleanQuantity;
  }

  devtoolsAccessibility: {
    accessibleContextMenuItemActivated: Record<string, GleanCounter>;
    accessibleContextMenuOpened: GleanCounter;
    auditActivated: Record<string, GleanCounter>;
    nodeInspectedCount: GleanCounter;
    selectAccessibleForNode: Record<string, GleanCounter>;
    simulationActivated: Record<string, GleanCounter>;
    openedCount: GleanCounter;
    pickerUsedCount: GleanCounter;
  }

  devtools: {
    coldToolboxOpenDelay: Record<string, GleanTimingDistribution>;
    currentTheme: Record<string, GleanCounter>;
    toolboxHost: GleanCustomDistribution;
    toolboxPageReloadDelay: Record<string, GleanTimingDistribution>;
    warmToolboxOpenDelay: Record<string, GleanTimingDistribution>;
    aboutdebuggingOpenedCount: GleanCounter;
    aboutdebuggingTimeActive: GleanTimingDistribution;
    accessibilityPickerTimeActive: GleanTimingDistribution;
    accessibilityServiceTimeActive: GleanTimingDistribution;
    accessibilityTimeActive: GleanTimingDistribution;
    animationinspectorOpenedCount: GleanCounter;
    animationinspectorTimeActive: GleanTimingDistribution;
    browserconsoleOpenedCount: GleanCounter;
    browserconsoleTimeActive: GleanTimingDistribution;
    changesviewTimeActive: GleanTimingDistribution;
    compatibilityviewOpenedCount: GleanCounter;
    compatibilityviewTimeActive: GleanTimingDistribution;
    computedviewOpenedCount: GleanCounter;
    computedviewTimeActive: GleanTimingDistribution;
    customOpenedCount: GleanCounter;
    customTimeActive: GleanTimingDistribution;
    domOpenedCount: GleanCounter;
    domTimeActive: GleanTimingDistribution;
    entryPoint: Record<"CommandLine"|"ContextMenu"|"HamburgerMenu"|"KeyShortcut"|"SessionRestore"|"SystemMenu", GleanCounter>;
    eyedropperOpenedCount: GleanCounter;
    flexboxHighlighterTimeActive: GleanTimingDistribution;
    fontinspectorOpenedCount: GleanCounter;
    fontinspectorTimeActive: GleanTimingDistribution;
    gridHighlighterTimeActive: GleanTimingDistribution;
    inspectorOpenedCount: GleanCounter;
    inspectorTimeActive: GleanTimingDistribution;
    jsbrowserdebuggerOpenedCount: GleanCounter;
    jsbrowserdebuggerTimeActive: GleanTimingDistribution;
    jsdebuggerOpenedCount: GleanCounter;
    jsdebuggerTimeActive: GleanTimingDistribution;
    jsprofilerOpenedCount: GleanCounter;
    jsprofilerTimeActive: GleanTimingDistribution;
    layoutviewOpenedCount: GleanCounter;
    layoutviewTimeActive: GleanTimingDistribution;
    memoryOpenedCount: GleanCounter;
    memoryTimeActive: GleanTimingDistribution;
    menuEyedropperOpenedCount: GleanCounter;
    netmonitorOpenedCount: GleanCounter;
    netmonitorTimeActive: GleanTimingDistribution;
    optionsOpenedCount: GleanCounter;
    optionsTimeActive: GleanTimingDistribution;
    pickerEyedropperOpenedCount: GleanCounter;
    responsiveOpenedCount: GleanCounter;
    responsiveTimeActive: GleanTimingDistribution;
    ruleviewOpenedCount: GleanCounter;
    ruleviewTimeActive: GleanTimingDistribution;
    storageOpenedCount: GleanCounter;
    storageTimeActive: GleanTimingDistribution;
    styleeditorOpenedCount: GleanCounter;
    styleeditorTimeActive: GleanTimingDistribution;
    toolboxOpenedCount: GleanCounter;
    toolboxTimeActive: GleanTimingDistribution;
    webconsoleOpenedCount: GleanCounter;
    webconsoleTimeActive: GleanTimingDistribution;
    heapSnapshotEdgeCount: GleanCustomDistribution;
    heapSnapshotNodeCount: GleanCustomDistribution;
    readHeapSnapshot: GleanTimingDistribution;
    saveHeapSnapshot: GleanTimingDistribution;
  }

  devtoolsTool: {
    registered: Record<string, GleanBoolean>;
  }

  devtoolsToolbox: {
    tabsReordered: Record<string, GleanCounter>;
  }

  devtoolsGridGridinspector: {
    opened: GleanCounter;
  }

  devtoolsInspector: {
    fonteditorFontTypeDisplayed: Record<"nonvariable"|"variable", GleanCounter>;
    newRootToReloadDelay: GleanTimingDistribution;
    nodeSelectionCount: GleanCounter;
    numberOfCssGridsInAPage: GleanCustomDistribution;
    threePaneEnabled: Record<string, GleanCounter>;
  }

  devtoolsLayoutFlexboxhighlighter: {
    opened: GleanCounter;
  }

  devtoolsMarkupFlexboxhighlighter: {
    opened: GleanCounter;
  }

  devtoolsMarkupGridinspector: {
    opened: GleanCounter;
  }

  devtoolsMarkupScrollableBadge: {
    clicked: GleanCounter;
  }

  devtoolsRulesFlexboxhighlighter: {
    opened: GleanCounter;
  }

  devtoolsRulesGridinspector: {
    opened: GleanCounter;
  }

  devtoolsShadowdom: {
    revealLinkClicked: GleanBoolean;
    shadowRootDisplayed: GleanBoolean;
    shadowRootExpanded: GleanBoolean;
  }

  devtoolsTooltip: {
    shown: Record<string, GleanCounter>;
  }

  devtoolsResponsive: {
    openTrigger: Record<string, GleanCounter>;
    toolboxOpenedFirst: GleanCounter;
  }

  devtoolsChangesview: {
    openedCount: GleanCounter;
  }

  devtoolsDebuggerStylesheets: {
    linksOpenedInDebuggerCount: GleanCounter;
    stylesheetPrefDisabledCount: GleanCounter;
    stylesheetPrefEnabledCount: GleanCounter;
    stylesheetsEditedCount: GleanCounter;
    stylesheetsOpenedCount: GleanCounter;
  }

  devtoolsLocalmodeMappings: {
    addPermanentFromNotification: GleanCounter;
    addPermanentFromOptions: GleanCounter;
    addTransient: GleanCounter;
    count: GleanQuantity;
  }

  devtoolsMain: {
    activateResponsiveDesign: GleanEventWithExtras<{ host?: string, session_id?: string, value?: string, width?: string }>;
    activateSplitConsole: GleanEventWithExtras<{ host?: string, session_id?: string, value?: string, width?: string }>;
    addBreakpointDebugger: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    blackboxDebugger: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    closeAdbgAboutdebugging: GleanEventWithExtras<{ session_id?: string, value?: string, width?: string }>;
    closeTools: GleanEventWithExtras<{ host?: string, session_id?: string, value?: string, width?: string }>;
    connectionAttemptAboutdebugging: GleanEventWithExtras<{ connection_id?: string, connection_type?: string, runtime_id?: string, session_id?: string, status?: string, value?: string }>;
    continueDebugger: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    deactivateResponsiveDesign: GleanEventWithExtras<{ host?: string, session_id?: string, value?: string, width?: string }>;
    deactivateSplitConsole: GleanEventWithExtras<{ host?: string, session_id?: string, value?: string, width?: string }>;
    deviceAddedAboutdebugging: GleanEventWithExtras<{ connection_type?: string, device_name?: string, session_id?: string, value?: string }>;
    deviceRemovedAboutdebugging: GleanEventWithExtras<{ connection_type?: string, device_name?: string, session_id?: string, value?: string }>;
    editHtmlInspector: GleanEventWithExtras<{ made_changes?: string, session_id?: string, time_open?: string, value?: string }>;
    editResendNetmonitor: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    editRuleRuleview: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    enterAccessibility: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterApplication: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterDom: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterFakeTool4242: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterInspector: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterJsdebugger: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterMemory: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterNetmonitor: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterOptions: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterOther: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterPerformance: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterStorage: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterStyleeditor: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterTestBlankPanel: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterTestTool: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterTestTool1072208: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterTesttool1: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterTesttool2: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterWebconsole: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    enterWhatsnew: GleanEventWithExtras<{ cold?: string, host?: string, message_count?: string, panel_name?: string, session_id?: string, start_state?: string, value?: string, width?: string }>;
    executeJsWebconsole: GleanEventWithExtras<{ input?: string, lines?: string, session_id?: string, value?: string }>;
    exitAccessibility: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitApplication: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitDom: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitFakeTool4242: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitInspector: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitJsdebugger: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitMemory: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitNetmonitor: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitOptions: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitOther: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitPerformance: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitStorage: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitStyleeditor: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitTestBlankPanel: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitTestTool: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitTestTool1072208: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitTesttool1: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitTesttool2: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitWebconsole: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    exitWhatsnew: GleanEventWithExtras<{ host?: string, next_panel?: string, panel_name?: string, reason?: string, session_id?: string, value?: string, width?: string }>;
    filtersChangedNetmonitor: GleanEventWithExtras<{ active?: string, inactive?: string, session_id?: string, trigger?: string, value?: string }>;
    filtersChangedWebconsole: GleanEventWithExtras<{ active?: string, inactive?: string, session_id?: string, trigger?: string, value?: string }>;
    inspectAboutdebugging: GleanEventWithExtras<{ runtime_type?: string, session_id?: string, target_type?: string, value?: string }>;
    jumpToDefinitionWebconsole: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    jumpToSourceWebconsole: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    objectExpandedWebconsole: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    openAdbgAboutdebugging: GleanEventWithExtras<{ session_id?: string, value?: string, width?: string }>;
    openTools: GleanEventWithExtras<{ entrypoint?: string, first_panel?: string, host?: string, session_id?: string, shortcut?: string, splitconsole?: string, value?: string, width?: string }>;
    pauseDebugger: GleanEventWithExtras<{ lib_stacks?: string, reason?: string, session_id?: string, value?: string }>;
    pauseOnExceptionsDebugger: GleanEventWithExtras<{ caught_exceptio?: string, exceptions?: string, session_id?: string, value?: string }>;
    persistChangedNetmonitor: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    persistChangedWebconsole: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    prettyPrintDebugger: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    removeBreakpointDebugger: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    reverseSearchWebconsole: GleanEventWithExtras<{ functionality?: string, session_id?: string, value?: string }>;
    runtimeAddedAboutdebugging: GleanEventWithExtras<{ connection_type?: string, device_name?: string, runtime_id?: string, runtime_name?: string, session_id?: string, value?: string }>;
    runtimeConnectedAboutdebugging: GleanEventWithExtras<{ connection_type?: string, device_name?: string, runtime_id?: string, runtime_name?: string, runtime_os?: string, runtime_version?: string, session_id?: string, value?: string }>;
    runtimeDisconnectedAboutdebugging: GleanEventWithExtras<{ connection_type?: string, device_name?: string, runtime_id?: string, runtime_name?: string, session_id?: string, value?: string }>;
    runtimeRemovedAboutdebugging: GleanEventWithExtras<{ connection_type?: string, device_name?: string, runtime_id?: string, runtime_name?: string, session_id?: string, value?: string }>;
    selectPageAboutdebugging: GleanEventWithExtras<{ page_type?: string, session_id?: string, value?: string }>;
    selectPageApplication: GleanEventWithExtras<{ page_type?: string, session_id?: string, value?: string }>;
    selectWsFrameNetmonitor: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    showProfilerAboutdebugging: GleanEventWithExtras<{ runtime_id?: string, session_id?: string, value?: string }>;
    sidepanelChangedInspector: GleanEventWithExtras<{ newpanel?: string, oldpanel?: string, os?: string, session_id?: string, value?: string }>;
    sidepanelChangedNetmonitor: GleanEventWithExtras<{ newpanel?: string, oldpanel?: string, os?: string, session_id?: string, value?: string }>;
    startWorkerApplication: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    throttleChangedNetmonitor: GleanEventWithExtras<{ mode?: string, session_id?: string, value?: string }>;
    toolTimerAnimationinspector: GleanEventWithExtras<{ os?: string, session_id?: string, time_open?: string, value?: string }>;
    toolTimerChangesview: GleanEventWithExtras<{ os?: string, session_id?: string, time_open?: string, value?: string }>;
    toolTimerCompatibilityview: GleanEventWithExtras<{ os?: string, session_id?: string, time_open?: string, value?: string }>;
    toolTimerComputedview: GleanEventWithExtras<{ os?: string, session_id?: string, time_open?: string, value?: string }>;
    toolTimerFontinspector: GleanEventWithExtras<{ os?: string, session_id?: string, time_open?: string, value?: string }>;
    toolTimerLayoutview: GleanEventWithExtras<{ os?: string, session_id?: string, time_open?: string, value?: string }>;
    toolTimerRuleview: GleanEventWithExtras<{ os?: string, session_id?: string, time_open?: string, value?: string }>;
    toolboxComponentError: GleanEventWithExtras<{ component_stack?: string, error_name?: string, stack?: string }>;
    toolboxServerError: GleanEventWithExtras<{ descriptor_type?: string, error_name?: string, host_type?: string, is_destroying?: string|boolean, is_local_tab?: string|boolean, is_window_closed?: string|boolean, packet_error?: string, packet_target?: string, packet_type?: string, server_content_process_stack?: string, server_stack?: string, session_duration?: string|number, session_id?: string, stack?: string }>;
    unregisterWorkerApplication: GleanEventWithExtras<{ session_id?: string, value?: string }>;
    updateConnPromptAboutdebugging: GleanEventWithExtras<{ prompt_enabled?: string, runtime_id?: string, session_id?: string, value?: string }>;
  }

  devtoolsStyleeditorStylesheets: {
    linksOpenedInStyleEditorCount: GleanCounter;
    stylesheetsEditedCount: GleanCounter;
    stylesheetsOpenedCount: GleanCounter;
  }

  devtoolsConsole: {
    javascriptErrorDisplayed: Record<string, GleanCounter>;
  }

  bfcache: {
    combo: Record<"BFCache_Success"|"Beforeunload"|"Other"|"Page_Loading"|"Remote_Subframes"|"Req"|"SPD_Unload_Req_Peer"|"Success_Not_Toplevel"|"Unload"|"Unload_Req"|"Unload_Req_MSE"|"Unload_Req_Peer"|"Unload_Req_Peer_MSE", GleanCounter>;
    pageRestored: Record<"false"|"true", GleanCounter>;
  }

  page: {
    loadError: GleanDualLabeledCounter;
  }

  performancePage: {
    totalContentPageLoad: GleanTimingDistribution;
    nonBlankPaint: GleanTimingDistribution;
  }

  useCounter: {
    contentDocumentsDestroyed: GleanCounter;
    dedicatedWorkersDestroyed: GleanCounter;
    serviceWorkersDestroyed: GleanCounter;
    sharedWorkersDestroyed: GleanCounter;
    topLevelContentDocumentsDestroyed: GleanCounter;
  }

  useCounterCssDoc: {
    backgroundRepeatX: GleanCounter;
    backgroundRepeatY: GleanCounter;
    bufferedRendering: GleanCounter;
    colorRendering: GleanCounter;
    cssAccentColor: GleanCounter;
    cssAlignContent: GleanCounter;
    cssAlignItems: GleanCounter;
    cssAlignSelf: GleanCounter;
    cssAlignmentBaseline: GleanCounter;
    cssAll: GleanCounter;
    cssAnchorName: GleanCounter;
    cssAnchorScope: GleanCounter;
    cssAnimation: GleanCounter;
    cssAnimationComposition: GleanCounter;
    cssAnimationDelay: GleanCounter;
    cssAnimationDirection: GleanCounter;
    cssAnimationDuration: GleanCounter;
    cssAnimationFillMode: GleanCounter;
    cssAnimationIterationCount: GleanCounter;
    cssAnimationName: GleanCounter;
    cssAnimationPlayState: GleanCounter;
    cssAnimationRange: GleanCounter;
    cssAnimationRangeEnd: GleanCounter;
    cssAnimationRangeStart: GleanCounter;
    cssAnimationTimeline: GleanCounter;
    cssAnimationTimingFunction: GleanCounter;
    cssAppearance: GleanCounter;
    cssAspectRatio: GleanCounter;
    cssBackdropFilter: GleanCounter;
    cssBackfaceVisibility: GleanCounter;
    cssBackground: GleanCounter;
    cssBackgroundAttachment: GleanCounter;
    cssBackgroundBlendMode: GleanCounter;
    cssBackgroundClip: GleanCounter;
    cssBackgroundColor: GleanCounter;
    cssBackgroundImage: GleanCounter;
    cssBackgroundOrigin: GleanCounter;
    cssBackgroundPosition: GleanCounter;
    cssBackgroundPositionX: GleanCounter;
    cssBackgroundPositionY: GleanCounter;
    cssBackgroundRepeat: GleanCounter;
    cssBackgroundSize: GleanCounter;
    cssBaselineShift: GleanCounter;
    cssBaselineSource: GleanCounter;
    cssBlockSize: GleanCounter;
    cssBorder: GleanCounter;
    cssBorderBlock: GleanCounter;
    cssBorderBlockColor: GleanCounter;
    cssBorderBlockEnd: GleanCounter;
    cssBorderBlockEndColor: GleanCounter;
    cssBorderBlockEndStyle: GleanCounter;
    cssBorderBlockEndWidth: GleanCounter;
    cssBorderBlockStart: GleanCounter;
    cssBorderBlockStartColor: GleanCounter;
    cssBorderBlockStartStyle: GleanCounter;
    cssBorderBlockStartWidth: GleanCounter;
    cssBorderBlockStyle: GleanCounter;
    cssBorderBlockWidth: GleanCounter;
    cssBorderBottom: GleanCounter;
    cssBorderBottomColor: GleanCounter;
    cssBorderBottomLeftRadius: GleanCounter;
    cssBorderBottomRightRadius: GleanCounter;
    cssBorderBottomStyle: GleanCounter;
    cssBorderBottomWidth: GleanCounter;
    cssBorderCollapse: GleanCounter;
    cssBorderColor: GleanCounter;
    cssBorderEndEndRadius: GleanCounter;
    cssBorderEndStartRadius: GleanCounter;
    cssBorderImage: GleanCounter;
    cssBorderImageOutset: GleanCounter;
    cssBorderImageRepeat: GleanCounter;
    cssBorderImageSlice: GleanCounter;
    cssBorderImageSource: GleanCounter;
    cssBorderImageWidth: GleanCounter;
    cssBorderInline: GleanCounter;
    cssBorderInlineColor: GleanCounter;
    cssBorderInlineEnd: GleanCounter;
    cssBorderInlineEndColor: GleanCounter;
    cssBorderInlineEndStyle: GleanCounter;
    cssBorderInlineEndWidth: GleanCounter;
    cssBorderInlineStart: GleanCounter;
    cssBorderInlineStartColor: GleanCounter;
    cssBorderInlineStartStyle: GleanCounter;
    cssBorderInlineStartWidth: GleanCounter;
    cssBorderInlineStyle: GleanCounter;
    cssBorderInlineWidth: GleanCounter;
    cssBorderLeft: GleanCounter;
    cssBorderLeftColor: GleanCounter;
    cssBorderLeftStyle: GleanCounter;
    cssBorderLeftWidth: GleanCounter;
    cssBorderRadius: GleanCounter;
    cssBorderRight: GleanCounter;
    cssBorderRightColor: GleanCounter;
    cssBorderRightStyle: GleanCounter;
    cssBorderRightWidth: GleanCounter;
    cssBorderShape: GleanCounter;
    cssBorderSpacing: GleanCounter;
    cssBorderStartEndRadius: GleanCounter;
    cssBorderStartStartRadius: GleanCounter;
    cssBorderStyle: GleanCounter;
    cssBorderTop: GleanCounter;
    cssBorderTopColor: GleanCounter;
    cssBorderTopLeftRadius: GleanCounter;
    cssBorderTopRightRadius: GleanCounter;
    cssBorderTopStyle: GleanCounter;
    cssBorderTopWidth: GleanCounter;
    cssBorderWidth: GleanCounter;
    cssBottom: GleanCounter;
    cssBoxDecorationBreak: GleanCounter;
    cssBoxShadow: GleanCounter;
    cssBoxSizing: GleanCounter;
    cssBreakAfter: GleanCounter;
    cssBreakBefore: GleanCounter;
    cssBreakInside: GleanCounter;
    cssCaptionSide: GleanCounter;
    cssCaretColor: GleanCounter;
    cssClear: GleanCounter;
    cssClip: GleanCounter;
    cssClipPath: GleanCounter;
    cssClipRule: GleanCounter;
    cssColor: GleanCounter;
    cssColorAdjust: GleanCounter;
    cssColorInterpolation: GleanCounter;
    cssColorInterpolationFilters: GleanCounter;
    cssColorScheme: GleanCounter;
    cssColumnCount: GleanCounter;
    cssColumnFill: GleanCounter;
    cssColumnGap: GleanCounter;
    cssColumnRule: GleanCounter;
    cssColumnRuleColor: GleanCounter;
    cssColumnRuleStyle: GleanCounter;
    cssColumnRuleWidth: GleanCounter;
    cssColumnSpan: GleanCounter;
    cssColumnWidth: GleanCounter;
    cssColumns: GleanCounter;
    cssContain: GleanCounter;
    cssContainIntrinsicBlockSize: GleanCounter;
    cssContainIntrinsicHeight: GleanCounter;
    cssContainIntrinsicInlineSize: GleanCounter;
    cssContainIntrinsicSize: GleanCounter;
    cssContainIntrinsicWidth: GleanCounter;
    cssContainer: GleanCounter;
    cssContainerName: GleanCounter;
    cssContainerType: GleanCounter;
    cssContent: GleanCounter;
    cssContentVisibility: GleanCounter;
    cssCornerBlockEndShape: GleanCounter;
    cssCornerBlockStartShape: GleanCounter;
    cssCornerBottomLeftShape: GleanCounter;
    cssCornerBottomRightShape: GleanCounter;
    cssCornerBottomShape: GleanCounter;
    cssCornerEndEndShape: GleanCounter;
    cssCornerEndStartShape: GleanCounter;
    cssCornerInlineEndShape: GleanCounter;
    cssCornerInlineStartShape: GleanCounter;
    cssCornerLeftShape: GleanCounter;
    cssCornerRightShape: GleanCounter;
    cssCornerShape: GleanCounter;
    cssCornerStartEndShape: GleanCounter;
    cssCornerStartStartShape: GleanCounter;
    cssCornerTopLeftShape: GleanCounter;
    cssCornerTopRightShape: GleanCounter;
    cssCornerTopShape: GleanCounter;
    cssCounterIncrement: GleanCounter;
    cssCounterReset: GleanCounter;
    cssCounterSet: GleanCounter;
    cssCursor: GleanCounter;
    cssCx: GleanCounter;
    cssCy: GleanCounter;
    cssD: GleanCounter;
    cssDirection: GleanCounter;
    cssDisplay: GleanCounter;
    cssDominantBaseline: GleanCounter;
    cssEmptyCells: GleanCounter;
    cssFieldSizing: GleanCounter;
    cssFill: GleanCounter;
    cssFillOpacity: GleanCounter;
    cssFillRule: GleanCounter;
    cssFilter: GleanCounter;
    cssFitTolerance: GleanCounter;
    cssFlex: GleanCounter;
    cssFlexBasis: GleanCounter;
    cssFlexDirection: GleanCounter;
    cssFlexFlow: GleanCounter;
    cssFlexGrow: GleanCounter;
    cssFlexShrink: GleanCounter;
    cssFlexWrap: GleanCounter;
    cssFloat: GleanCounter;
    cssFloodColor: GleanCounter;
    cssFloodOpacity: GleanCounter;
    cssFlowTolerance: GleanCounter;
    cssFont: GleanCounter;
    cssFontFamily: GleanCounter;
    cssFontFeatureSettings: GleanCounter;
    cssFontKerning: GleanCounter;
    cssFontLanguageOverride: GleanCounter;
    cssFontOpticalSizing: GleanCounter;
    cssFontPalette: GleanCounter;
    cssFontSize: GleanCounter;
    cssFontSizeAdjust: GleanCounter;
    cssFontStretch: GleanCounter;
    cssFontStyle: GleanCounter;
    cssFontSynthesis: GleanCounter;
    cssFontSynthesisPosition: GleanCounter;
    cssFontSynthesisSmallCaps: GleanCounter;
    cssFontSynthesisStyle: GleanCounter;
    cssFontSynthesisWeight: GleanCounter;
    cssFontVariant: GleanCounter;
    cssFontVariantAlternates: GleanCounter;
    cssFontVariantCaps: GleanCounter;
    cssFontVariantEastAsian: GleanCounter;
    cssFontVariantEmoji: GleanCounter;
    cssFontVariantLigatures: GleanCounter;
    cssFontVariantNumeric: GleanCounter;
    cssFontVariantPosition: GleanCounter;
    cssFontVariationSettings: GleanCounter;
    cssFontWeight: GleanCounter;
    cssFontWidth: GleanCounter;
    cssForcedColorAdjust: GleanCounter;
    cssGap: GleanCounter;
    cssGrid: GleanCounter;
    cssGridArea: GleanCounter;
    cssGridAutoColumns: GleanCounter;
    cssGridAutoFlow: GleanCounter;
    cssGridAutoRows: GleanCounter;
    cssGridColumn: GleanCounter;
    cssGridColumnEnd: GleanCounter;
    cssGridColumnGap: GleanCounter;
    cssGridColumnStart: GleanCounter;
    cssGridGap: GleanCounter;
    cssGridRow: GleanCounter;
    cssGridRowEnd: GleanCounter;
    cssGridRowGap: GleanCounter;
    cssGridRowStart: GleanCounter;
    cssGridTemplate: GleanCounter;
    cssGridTemplateAreas: GleanCounter;
    cssGridTemplateColumns: GleanCounter;
    cssGridTemplateRows: GleanCounter;
    cssHeight: GleanCounter;
    cssHyphenateCharacter: GleanCounter;
    cssHyphenateLimitChars: GleanCounter;
    cssHyphens: GleanCounter;
    cssImageOrientation: GleanCounter;
    cssImageRendering: GleanCounter;
    cssImeMode: GleanCounter;
    cssInitialLetter: GleanCounter;
    cssInlineSize: GleanCounter;
    cssInset: GleanCounter;
    cssInsetBlock: GleanCounter;
    cssInsetBlockEnd: GleanCounter;
    cssInsetBlockStart: GleanCounter;
    cssInsetInline: GleanCounter;
    cssInsetInlineEnd: GleanCounter;
    cssInsetInlineStart: GleanCounter;
    cssIsolation: GleanCounter;
    cssJustifyContent: GleanCounter;
    cssJustifyItems: GleanCounter;
    cssJustifySelf: GleanCounter;
    cssLeft: GleanCounter;
    cssLetterSpacing: GleanCounter;
    cssLightingColor: GleanCounter;
    cssLineBreak: GleanCounter;
    cssLineClamp: GleanCounter;
    cssLineHeight: GleanCounter;
    cssLinkParameters: GleanCounter;
    cssListStyle: GleanCounter;
    cssListStyleImage: GleanCounter;
    cssListStylePosition: GleanCounter;
    cssListStyleType: GleanCounter;
    cssMargin: GleanCounter;
    cssMarginBlock: GleanCounter;
    cssMarginBlockEnd: GleanCounter;
    cssMarginBlockStart: GleanCounter;
    cssMarginBottom: GleanCounter;
    cssMarginInline: GleanCounter;
    cssMarginInlineEnd: GleanCounter;
    cssMarginInlineStart: GleanCounter;
    cssMarginLeft: GleanCounter;
    cssMarginRight: GleanCounter;
    cssMarginTop: GleanCounter;
    cssMarginTrim: GleanCounter;
    cssMarker: GleanCounter;
    cssMarkerEnd: GleanCounter;
    cssMarkerMid: GleanCounter;
    cssMarkerStart: GleanCounter;
    cssMask: GleanCounter;
    cssMaskClip: GleanCounter;
    cssMaskComposite: GleanCounter;
    cssMaskImage: GleanCounter;
    cssMaskMode: GleanCounter;
    cssMaskOrigin: GleanCounter;
    cssMaskPosition: GleanCounter;
    cssMaskPositionX: GleanCounter;
    cssMaskPositionY: GleanCounter;
    cssMaskRepeat: GleanCounter;
    cssMaskSize: GleanCounter;
    cssMaskType: GleanCounter;
    cssMathDepth: GleanCounter;
    cssMathShift: GleanCounter;
    cssMathStyle: GleanCounter;
    cssMaxBlockSize: GleanCounter;
    cssMaxHeight: GleanCounter;
    cssMaxInlineSize: GleanCounter;
    cssMaxWidth: GleanCounter;
    cssMinBlockSize: GleanCounter;
    cssMinHeight: GleanCounter;
    cssMinInlineSize: GleanCounter;
    cssMinWidth: GleanCounter;
    cssMixBlendMode: GleanCounter;
    cssMozAnimation: GleanCounter;
    cssMozAnimationDelay: GleanCounter;
    cssMozAnimationDirection: GleanCounter;
    cssMozAnimationDuration: GleanCounter;
    cssMozAnimationFillMode: GleanCounter;
    cssMozAnimationIterationCount: GleanCounter;
    cssMozAnimationName: GleanCounter;
    cssMozAnimationPlayState: GleanCounter;
    cssMozAnimationTimingFunction: GleanCounter;
    cssMozAppearance: GleanCounter;
    cssMozBackfaceVisibility: GleanCounter;
    cssMozBorderEnd: GleanCounter;
    cssMozBorderEndColor: GleanCounter;
    cssMozBorderEndStyle: GleanCounter;
    cssMozBorderEndWidth: GleanCounter;
    cssMozBorderImage: GleanCounter;
    cssMozBorderStart: GleanCounter;
    cssMozBorderStartColor: GleanCounter;
    cssMozBorderStartStyle: GleanCounter;
    cssMozBorderStartWidth: GleanCounter;
    cssMozBoxAlign: GleanCounter;
    cssMozBoxCollapse: GleanCounter;
    cssMozBoxDirection: GleanCounter;
    cssMozBoxFlex: GleanCounter;
    cssMozBoxOrdinalGroup: GleanCounter;
    cssMozBoxOrient: GleanCounter;
    cssMozBoxPack: GleanCounter;
    cssMozBoxSizing: GleanCounter;
    cssMozContextProperties: GleanCounter;
    cssMozControlCharacterVisibility: GleanCounter;
    cssMozDefaultAppearance: GleanCounter;
    cssMozFloatEdge: GleanCounter;
    cssMozFontFeatureSettings: GleanCounter;
    cssMozFontLanguageOverride: GleanCounter;
    cssMozForceBrokenImageIcon: GleanCounter;
    cssMozHyphens: GleanCounter;
    cssMozImageDecoding: GleanCounter;
    cssMozInert: GleanCounter;
    cssMozLineScrollAmount: GleanCounter;
    cssMozMarginEnd: GleanCounter;
    cssMozMarginStart: GleanCounter;
    cssMozMathVariant: GleanCounter;
    cssMozMinFontSizeRatio: GleanCounter;
    cssMozOrient: GleanCounter;
    cssMozOsxFontSmoothing: GleanCounter;
    cssMozPaddingEnd: GleanCounter;
    cssMozPaddingStart: GleanCounter;
    cssMozPerspective: GleanCounter;
    cssMozPerspectiveOrigin: GleanCounter;
    cssMozScrollbarInsetBlock: GleanCounter;
    cssMozScrollbarInsetInline: GleanCounter;
    cssMozSubtreeHiddenOnlyVisually: GleanCounter;
    cssMozTabSize: GleanCounter;
    cssMozTextSizeAdjust: GleanCounter;
    cssMozTheme: GleanCounter;
    cssMozTopLayer: GleanCounter;
    cssMozTransform: GleanCounter;
    cssMozTransformOrigin: GleanCounter;
    cssMozTransformStyle: GleanCounter;
    cssMozTransition: GleanCounter;
    cssMozTransitionDelay: GleanCounter;
    cssMozTransitionDuration: GleanCounter;
    cssMozTransitionProperty: GleanCounter;
    cssMozTransitionTimingFunction: GleanCounter;
    cssMozUserFocus: GleanCounter;
    cssMozUserSelect: GleanCounter;
    cssMozWindowDragging: GleanCounter;
    cssMozWindowInputRegionMargin: GleanCounter;
    cssMozWindowOpacity: GleanCounter;
    cssMozWindowShadow: GleanCounter;
    cssMozWindowTransform: GleanCounter;
    cssObjectFit: GleanCounter;
    cssObjectPosition: GleanCounter;
    cssOffset: GleanCounter;
    cssOffsetAnchor: GleanCounter;
    cssOffsetDistance: GleanCounter;
    cssOffsetPath: GleanCounter;
    cssOffsetPosition: GleanCounter;
    cssOffsetRotate: GleanCounter;
    cssOpacity: GleanCounter;
    cssOrder: GleanCounter;
    cssOutline: GleanCounter;
    cssOutlineColor: GleanCounter;
    cssOutlineOffset: GleanCounter;
    cssOutlineStyle: GleanCounter;
    cssOutlineWidth: GleanCounter;
    cssOverflow: GleanCounter;
    cssOverflowAnchor: GleanCounter;
    cssOverflowBlock: GleanCounter;
    cssOverflowClipMargin: GleanCounter;
    cssOverflowInline: GleanCounter;
    cssOverflowWrap: GleanCounter;
    cssOverflowX: GleanCounter;
    cssOverflowY: GleanCounter;
    cssOverscrollBehavior: GleanCounter;
    cssOverscrollBehaviorBlock: GleanCounter;
    cssOverscrollBehaviorInline: GleanCounter;
    cssOverscrollBehaviorX: GleanCounter;
    cssOverscrollBehaviorY: GleanCounter;
    cssPadding: GleanCounter;
    cssPaddingBlock: GleanCounter;
    cssPaddingBlockEnd: GleanCounter;
    cssPaddingBlockStart: GleanCounter;
    cssPaddingBottom: GleanCounter;
    cssPaddingInline: GleanCounter;
    cssPaddingInlineEnd: GleanCounter;
    cssPaddingInlineStart: GleanCounter;
    cssPaddingLeft: GleanCounter;
    cssPaddingRight: GleanCounter;
    cssPaddingTop: GleanCounter;
    cssPage: GleanCounter;
    cssPageBreakAfter: GleanCounter;
    cssPageBreakBefore: GleanCounter;
    cssPageBreakInside: GleanCounter;
    cssPageOrientation: GleanCounter;
    cssPaintOrder: GleanCounter;
    cssPerspective: GleanCounter;
    cssPerspectiveOrigin: GleanCounter;
    cssPlaceContent: GleanCounter;
    cssPlaceItems: GleanCounter;
    cssPlaceSelf: GleanCounter;
    cssPointerEvents: GleanCounter;
    cssPosition: GleanCounter;
    cssPositionAnchor: GleanCounter;
    cssPositionArea: GleanCounter;
    cssPositionTry: GleanCounter;
    cssPositionTryFallbacks: GleanCounter;
    cssPositionTryOrder: GleanCounter;
    cssPositionVisibility: GleanCounter;
    cssPrintColorAdjust: GleanCounter;
    cssQuotes: GleanCounter;
    cssR: GleanCounter;
    cssResize: GleanCounter;
    cssRight: GleanCounter;
    cssRotate: GleanCounter;
    cssRowGap: GleanCounter;
    cssRubyAlign: GleanCounter;
    cssRubyPosition: GleanCounter;
    cssRx: GleanCounter;
    cssRy: GleanCounter;
    cssScale: GleanCounter;
    cssScrollBehavior: GleanCounter;
    cssScrollMargin: GleanCounter;
    cssScrollMarginBlock: GleanCounter;
    cssScrollMarginBlockEnd: GleanCounter;
    cssScrollMarginBlockStart: GleanCounter;
    cssScrollMarginBottom: GleanCounter;
    cssScrollMarginInline: GleanCounter;
    cssScrollMarginInlineEnd: GleanCounter;
    cssScrollMarginInlineStart: GleanCounter;
    cssScrollMarginLeft: GleanCounter;
    cssScrollMarginRight: GleanCounter;
    cssScrollMarginTop: GleanCounter;
    cssScrollPadding: GleanCounter;
    cssScrollPaddingBlock: GleanCounter;
    cssScrollPaddingBlockEnd: GleanCounter;
    cssScrollPaddingBlockStart: GleanCounter;
    cssScrollPaddingBottom: GleanCounter;
    cssScrollPaddingInline: GleanCounter;
    cssScrollPaddingInlineEnd: GleanCounter;
    cssScrollPaddingInlineStart: GleanCounter;
    cssScrollPaddingLeft: GleanCounter;
    cssScrollPaddingRight: GleanCounter;
    cssScrollPaddingTop: GleanCounter;
    cssScrollSnapAlign: GleanCounter;
    cssScrollSnapStop: GleanCounter;
    cssScrollSnapType: GleanCounter;
    cssScrollTimeline: GleanCounter;
    cssScrollTimelineAxis: GleanCounter;
    cssScrollTimelineName: GleanCounter;
    cssScrollbarColor: GleanCounter;
    cssScrollbarGutter: GleanCounter;
    cssScrollbarWidth: GleanCounter;
    cssShapeImageThreshold: GleanCounter;
    cssShapeMargin: GleanCounter;
    cssShapeOutside: GleanCounter;
    cssShapeRendering: GleanCounter;
    cssSize: GleanCounter;
    cssStopColor: GleanCounter;
    cssStopOpacity: GleanCounter;
    cssStroke: GleanCounter;
    cssStrokeDasharray: GleanCounter;
    cssStrokeDashoffset: GleanCounter;
    cssStrokeLinecap: GleanCounter;
    cssStrokeLinejoin: GleanCounter;
    cssStrokeMiterlimit: GleanCounter;
    cssStrokeOpacity: GleanCounter;
    cssStrokeWidth: GleanCounter;
    cssTabSize: GleanCounter;
    cssTableLayout: GleanCounter;
    cssTextAlign: GleanCounter;
    cssTextAlignLast: GleanCounter;
    cssTextAnchor: GleanCounter;
    cssTextAutospace: GleanCounter;
    cssTextAutospaceSize: GleanCounter;
    cssTextBox: GleanCounter;
    cssTextBoxEdge: GleanCounter;
    cssTextBoxTrim: GleanCounter;
    cssTextCombineUpright: GleanCounter;
    cssTextDecoration: GleanCounter;
    cssTextDecorationColor: GleanCounter;
    cssTextDecorationInset: GleanCounter;
    cssTextDecorationLine: GleanCounter;
    cssTextDecorationSkipInk: GleanCounter;
    cssTextDecorationStyle: GleanCounter;
    cssTextDecorationThickness: GleanCounter;
    cssTextEmphasis: GleanCounter;
    cssTextEmphasisColor: GleanCounter;
    cssTextEmphasisPosition: GleanCounter;
    cssTextEmphasisStyle: GleanCounter;
    cssTextIndent: GleanCounter;
    cssTextJustify: GleanCounter;
    cssTextOrientation: GleanCounter;
    cssTextOverflow: GleanCounter;
    cssTextRendering: GleanCounter;
    cssTextShadow: GleanCounter;
    cssTextTransform: GleanCounter;
    cssTextUnderlineOffset: GleanCounter;
    cssTextUnderlinePosition: GleanCounter;
    cssTextWrap: GleanCounter;
    cssTextWrapMode: GleanCounter;
    cssTextWrapStyle: GleanCounter;
    cssTimelineScope: GleanCounter;
    cssTop: GleanCounter;
    cssTouchAction: GleanCounter;
    cssTransform: GleanCounter;
    cssTransformBox: GleanCounter;
    cssTransformOrigin: GleanCounter;
    cssTransformStyle: GleanCounter;
    cssTransition: GleanCounter;
    cssTransitionBehavior: GleanCounter;
    cssTransitionDelay: GleanCounter;
    cssTransitionDuration: GleanCounter;
    cssTransitionProperty: GleanCounter;
    cssTransitionTimingFunction: GleanCounter;
    cssTranslate: GleanCounter;
    cssUnicodeBidi: GleanCounter;
    cssUserSelect: GleanCounter;
    cssVectorEffect: GleanCounter;
    cssVerticalAlign: GleanCounter;
    cssViewTimeline: GleanCounter;
    cssViewTimelineAxis: GleanCounter;
    cssViewTimelineInset: GleanCounter;
    cssViewTimelineName: GleanCounter;
    cssViewTransitionClass: GleanCounter;
    cssViewTransitionName: GleanCounter;
    cssVisibility: GleanCounter;
    cssWebkitAlignContent: GleanCounter;
    cssWebkitAlignItems: GleanCounter;
    cssWebkitAlignSelf: GleanCounter;
    cssWebkitAnimation: GleanCounter;
    cssWebkitAnimationDelay: GleanCounter;
    cssWebkitAnimationDirection: GleanCounter;
    cssWebkitAnimationDuration: GleanCounter;
    cssWebkitAnimationFillMode: GleanCounter;
    cssWebkitAnimationIterationCount: GleanCounter;
    cssWebkitAnimationName: GleanCounter;
    cssWebkitAnimationPlayState: GleanCounter;
    cssWebkitAnimationTimingFunction: GleanCounter;
    cssWebkitAppearance: GleanCounter;
    cssWebkitBackfaceVisibility: GleanCounter;
    cssWebkitBackgroundClip: GleanCounter;
    cssWebkitBackgroundOrigin: GleanCounter;
    cssWebkitBackgroundSize: GleanCounter;
    cssWebkitBorderBottomLeftRadius: GleanCounter;
    cssWebkitBorderBottomRightRadius: GleanCounter;
    cssWebkitBorderImage: GleanCounter;
    cssWebkitBorderRadius: GleanCounter;
    cssWebkitBorderTopLeftRadius: GleanCounter;
    cssWebkitBorderTopRightRadius: GleanCounter;
    cssWebkitBoxAlign: GleanCounter;
    cssWebkitBoxDecorationBreak: GleanCounter;
    cssWebkitBoxDirection: GleanCounter;
    cssWebkitBoxFlex: GleanCounter;
    cssWebkitBoxOrdinalGroup: GleanCounter;
    cssWebkitBoxOrient: GleanCounter;
    cssWebkitBoxPack: GleanCounter;
    cssWebkitBoxShadow: GleanCounter;
    cssWebkitBoxSizing: GleanCounter;
    cssWebkitClipPath: GleanCounter;
    cssWebkitFilter: GleanCounter;
    cssWebkitFlex: GleanCounter;
    cssWebkitFlexBasis: GleanCounter;
    cssWebkitFlexDirection: GleanCounter;
    cssWebkitFlexFlow: GleanCounter;
    cssWebkitFlexGrow: GleanCounter;
    cssWebkitFlexShrink: GleanCounter;
    cssWebkitFlexWrap: GleanCounter;
    cssWebkitFontFeatureSettings: GleanCounter;
    cssWebkitFontSmoothing: GleanCounter;
    cssWebkitJustifyContent: GleanCounter;
    cssWebkitLineClamp: GleanCounter;
    cssWebkitMask: GleanCounter;
    cssWebkitMaskClip: GleanCounter;
    cssWebkitMaskComposite: GleanCounter;
    cssWebkitMaskImage: GleanCounter;
    cssWebkitMaskOrigin: GleanCounter;
    cssWebkitMaskPosition: GleanCounter;
    cssWebkitMaskPositionX: GleanCounter;
    cssWebkitMaskPositionY: GleanCounter;
    cssWebkitMaskRepeat: GleanCounter;
    cssWebkitMaskSize: GleanCounter;
    cssWebkitOrder: GleanCounter;
    cssWebkitPerspective: GleanCounter;
    cssWebkitPerspectiveOrigin: GleanCounter;
    cssWebkitTextFillColor: GleanCounter;
    cssWebkitTextSecurity: GleanCounter;
    cssWebkitTextSizeAdjust: GleanCounter;
    cssWebkitTextStroke: GleanCounter;
    cssWebkitTextStrokeColor: GleanCounter;
    cssWebkitTextStrokeWidth: GleanCounter;
    cssWebkitTransform: GleanCounter;
    cssWebkitTransformOrigin: GleanCounter;
    cssWebkitTransformStyle: GleanCounter;
    cssWebkitTransition: GleanCounter;
    cssWebkitTransitionDelay: GleanCounter;
    cssWebkitTransitionDuration: GleanCounter;
    cssWebkitTransitionProperty: GleanCounter;
    cssWebkitTransitionTimingFunction: GleanCounter;
    cssWebkitUserSelect: GleanCounter;
    cssWhiteSpace: GleanCounter;
    cssWhiteSpaceCollapse: GleanCounter;
    cssWidth: GleanCounter;
    cssWillChange: GleanCounter;
    cssWordBreak: GleanCounter;
    cssWordSpacing: GleanCounter;
    cssWordWrap: GleanCounter;
    cssWritingMode: GleanCounter;
    cssX: GleanCounter;
    cssXLang: GleanCounter;
    cssXSpan: GleanCounter;
    cssXTextScale: GleanCounter;
    cssY: GleanCounter;
    cssZIndex: GleanCounter;
    cssZoom: GleanCounter;
    maxZoom: GleanCounter;
    minZoom: GleanCounter;
    orientation: GleanCounter;
    orphans: GleanCounter;
    speak: GleanCounter;
    textSizeAdjust: GleanCounter;
    userZoom: GleanCounter;
    webkitAppRegion: GleanCounter;
    webkitBorderAfter: GleanCounter;
    webkitBorderAfterColor: GleanCounter;
    webkitBorderAfterStyle: GleanCounter;
    webkitBorderAfterWidth: GleanCounter;
    webkitBorderBefore: GleanCounter;
    webkitBorderBeforeColor: GleanCounter;
    webkitBorderBeforeStyle: GleanCounter;
    webkitBorderBeforeWidth: GleanCounter;
    webkitBorderEnd: GleanCounter;
    webkitBorderEndColor: GleanCounter;
    webkitBorderEndStyle: GleanCounter;
    webkitBorderEndWidth: GleanCounter;
    webkitBorderHorizontalSpacing: GleanCounter;
    webkitBorderStart: GleanCounter;
    webkitBorderStartColor: GleanCounter;
    webkitBorderStartStyle: GleanCounter;
    webkitBorderStartWidth: GleanCounter;
    webkitBorderVerticalSpacing: GleanCounter;
    webkitBoxReflect: GleanCounter;
    webkitColumnBreakAfter: GleanCounter;
    webkitColumnBreakBefore: GleanCounter;
    webkitColumnBreakInside: GleanCounter;
    webkitColumnCount: GleanCounter;
    webkitColumnGap: GleanCounter;
    webkitColumnRule: GleanCounter;
    webkitColumnRuleColor: GleanCounter;
    webkitColumnRuleStyle: GleanCounter;
    webkitColumnRuleWidth: GleanCounter;
    webkitColumnSpan: GleanCounter;
    webkitColumnWidth: GleanCounter;
    webkitColumns: GleanCounter;
    webkitFontSizeDelta: GleanCounter;
    webkitHighlight: GleanCounter;
    webkitHyphenateCharacter: GleanCounter;
    webkitLineBreak: GleanCounter;
    webkitLocale: GleanCounter;
    webkitLogicalHeight: GleanCounter;
    webkitLogicalWidth: GleanCounter;
    webkitMarginAfter: GleanCounter;
    webkitMarginAfterCollapse: GleanCounter;
    webkitMarginBefore: GleanCounter;
    webkitMarginBeforeCollapse: GleanCounter;
    webkitMarginBottomCollapse: GleanCounter;
    webkitMarginCollapse: GleanCounter;
    webkitMarginEnd: GleanCounter;
    webkitMarginStart: GleanCounter;
    webkitMarginTopCollapse: GleanCounter;
    webkitMaskBoxImage: GleanCounter;
    webkitMaskBoxImageOutset: GleanCounter;
    webkitMaskBoxImageRepeat: GleanCounter;
    webkitMaskBoxImageSlice: GleanCounter;
    webkitMaskBoxImageSource: GleanCounter;
    webkitMaskBoxImageWidth: GleanCounter;
    webkitMaskRepeatX: GleanCounter;
    webkitMaskRepeatY: GleanCounter;
    webkitMaxLogicalHeight: GleanCounter;
    webkitMaxLogicalWidth: GleanCounter;
    webkitMinLogicalHeight: GleanCounter;
    webkitMinLogicalWidth: GleanCounter;
    webkitOpacity: GleanCounter;
    webkitPaddingAfter: GleanCounter;
    webkitPaddingBefore: GleanCounter;
    webkitPaddingEnd: GleanCounter;
    webkitPaddingStart: GleanCounter;
    webkitPerspectiveOriginX: GleanCounter;
    webkitPerspectiveOriginY: GleanCounter;
    webkitPrintColorAdjust: GleanCounter;
    webkitRtlOrdering: GleanCounter;
    webkitRubyPosition: GleanCounter;
    webkitShapeImageThreshold: GleanCounter;
    webkitShapeMargin: GleanCounter;
    webkitShapeOutside: GleanCounter;
    webkitTapHighlightColor: GleanCounter;
    webkitTextCombine: GleanCounter;
    webkitTextDecorationsInEffect: GleanCounter;
    webkitTextEmphasis: GleanCounter;
    webkitTextEmphasisColor: GleanCounter;
    webkitTextEmphasisPosition: GleanCounter;
    webkitTextEmphasisStyle: GleanCounter;
    webkitTextOrientation: GleanCounter;
    webkitTransformOriginX: GleanCounter;
    webkitTransformOriginY: GleanCounter;
    webkitTransformOriginZ: GleanCounter;
    webkitUserDrag: GleanCounter;
    webkitUserModify: GleanCounter;
    webkitWritingMode: GleanCounter;
    widows: GleanCounter;
  }

  useCounterCssPage: {
    backgroundRepeatX: GleanCounter;
    backgroundRepeatY: GleanCounter;
    bufferedRendering: GleanCounter;
    colorRendering: GleanCounter;
    cssAccentColor: GleanCounter;
    cssAlignContent: GleanCounter;
    cssAlignItems: GleanCounter;
    cssAlignSelf: GleanCounter;
    cssAlignmentBaseline: GleanCounter;
    cssAll: GleanCounter;
    cssAnchorName: GleanCounter;
    cssAnchorScope: GleanCounter;
    cssAnimation: GleanCounter;
    cssAnimationComposition: GleanCounter;
    cssAnimationDelay: GleanCounter;
    cssAnimationDirection: GleanCounter;
    cssAnimationDuration: GleanCounter;
    cssAnimationFillMode: GleanCounter;
    cssAnimationIterationCount: GleanCounter;
    cssAnimationName: GleanCounter;
    cssAnimationPlayState: GleanCounter;
    cssAnimationRange: GleanCounter;
    cssAnimationRangeEnd: GleanCounter;
    cssAnimationRangeStart: GleanCounter;
    cssAnimationTimeline: GleanCounter;
    cssAnimationTimingFunction: GleanCounter;
    cssAppearance: GleanCounter;
    cssAspectRatio: GleanCounter;
    cssBackdropFilter: GleanCounter;
    cssBackfaceVisibility: GleanCounter;
    cssBackground: GleanCounter;
    cssBackgroundAttachment: GleanCounter;
    cssBackgroundBlendMode: GleanCounter;
    cssBackgroundClip: GleanCounter;
    cssBackgroundColor: GleanCounter;
    cssBackgroundImage: GleanCounter;
    cssBackgroundOrigin: GleanCounter;
    cssBackgroundPosition: GleanCounter;
    cssBackgroundPositionX: GleanCounter;
    cssBackgroundPositionY: GleanCounter;
    cssBackgroundRepeat: GleanCounter;
    cssBackgroundSize: GleanCounter;
    cssBaselineShift: GleanCounter;
    cssBaselineSource: GleanCounter;
    cssBlockSize: GleanCounter;
    cssBorder: GleanCounter;
    cssBorderBlock: GleanCounter;
    cssBorderBlockColor: GleanCounter;
    cssBorderBlockEnd: GleanCounter;
    cssBorderBlockEndColor: GleanCounter;
    cssBorderBlockEndStyle: GleanCounter;
    cssBorderBlockEndWidth: GleanCounter;
    cssBorderBlockStart: GleanCounter;
    cssBorderBlockStartColor: GleanCounter;
    cssBorderBlockStartStyle: GleanCounter;
    cssBorderBlockStartWidth: GleanCounter;
    cssBorderBlockStyle: GleanCounter;
    cssBorderBlockWidth: GleanCounter;
    cssBorderBottom: GleanCounter;
    cssBorderBottomColor: GleanCounter;
    cssBorderBottomLeftRadius: GleanCounter;
    cssBorderBottomRightRadius: GleanCounter;
    cssBorderBottomStyle: GleanCounter;
    cssBorderBottomWidth: GleanCounter;
    cssBorderCollapse: GleanCounter;
    cssBorderColor: GleanCounter;
    cssBorderEndEndRadius: GleanCounter;
    cssBorderEndStartRadius: GleanCounter;
    cssBorderImage: GleanCounter;
    cssBorderImageOutset: GleanCounter;
    cssBorderImageRepeat: GleanCounter;
    cssBorderImageSlice: GleanCounter;
    cssBorderImageSource: GleanCounter;
    cssBorderImageWidth: GleanCounter;
    cssBorderInline: GleanCounter;
    cssBorderInlineColor: GleanCounter;
    cssBorderInlineEnd: GleanCounter;
    cssBorderInlineEndColor: GleanCounter;
    cssBorderInlineEndStyle: GleanCounter;
    cssBorderInlineEndWidth: GleanCounter;
    cssBorderInlineStart: GleanCounter;
    cssBorderInlineStartColor: GleanCounter;
    cssBorderInlineStartStyle: GleanCounter;
    cssBorderInlineStartWidth: GleanCounter;
    cssBorderInlineStyle: GleanCounter;
    cssBorderInlineWidth: GleanCounter;
    cssBorderLeft: GleanCounter;
    cssBorderLeftColor: GleanCounter;
    cssBorderLeftStyle: GleanCounter;
    cssBorderLeftWidth: GleanCounter;
    cssBorderRadius: GleanCounter;
    cssBorderRight: GleanCounter;
    cssBorderRightColor: GleanCounter;
    cssBorderRightStyle: GleanCounter;
    cssBorderRightWidth: GleanCounter;
    cssBorderShape: GleanCounter;
    cssBorderSpacing: GleanCounter;
    cssBorderStartEndRadius: GleanCounter;
    cssBorderStartStartRadius: GleanCounter;
    cssBorderStyle: GleanCounter;
    cssBorderTop: GleanCounter;
    cssBorderTopColor: GleanCounter;
    cssBorderTopLeftRadius: GleanCounter;
    cssBorderTopRightRadius: GleanCounter;
    cssBorderTopStyle: GleanCounter;
    cssBorderTopWidth: GleanCounter;
    cssBorderWidth: GleanCounter;
    cssBottom: GleanCounter;
    cssBoxDecorationBreak: GleanCounter;
    cssBoxShadow: GleanCounter;
    cssBoxSizing: GleanCounter;
    cssBreakAfter: GleanCounter;
    cssBreakBefore: GleanCounter;
    cssBreakInside: GleanCounter;
    cssCaptionSide: GleanCounter;
    cssCaretColor: GleanCounter;
    cssClear: GleanCounter;
    cssClip: GleanCounter;
    cssClipPath: GleanCounter;
    cssClipRule: GleanCounter;
    cssColor: GleanCounter;
    cssColorAdjust: GleanCounter;
    cssColorInterpolation: GleanCounter;
    cssColorInterpolationFilters: GleanCounter;
    cssColorScheme: GleanCounter;
    cssColumnCount: GleanCounter;
    cssColumnFill: GleanCounter;
    cssColumnGap: GleanCounter;
    cssColumnRule: GleanCounter;
    cssColumnRuleColor: GleanCounter;
    cssColumnRuleStyle: GleanCounter;
    cssColumnRuleWidth: GleanCounter;
    cssColumnSpan: GleanCounter;
    cssColumnWidth: GleanCounter;
    cssColumns: GleanCounter;
    cssContain: GleanCounter;
    cssContainIntrinsicBlockSize: GleanCounter;
    cssContainIntrinsicHeight: GleanCounter;
    cssContainIntrinsicInlineSize: GleanCounter;
    cssContainIntrinsicSize: GleanCounter;
    cssContainIntrinsicWidth: GleanCounter;
    cssContainer: GleanCounter;
    cssContainerName: GleanCounter;
    cssContainerType: GleanCounter;
    cssContent: GleanCounter;
    cssContentVisibility: GleanCounter;
    cssCornerBlockEndShape: GleanCounter;
    cssCornerBlockStartShape: GleanCounter;
    cssCornerBottomLeftShape: GleanCounter;
    cssCornerBottomRightShape: GleanCounter;
    cssCornerBottomShape: GleanCounter;
    cssCornerEndEndShape: GleanCounter;
    cssCornerEndStartShape: GleanCounter;
    cssCornerInlineEndShape: GleanCounter;
    cssCornerInlineStartShape: GleanCounter;
    cssCornerLeftShape: GleanCounter;
    cssCornerRightShape: GleanCounter;
    cssCornerShape: GleanCounter;
    cssCornerStartEndShape: GleanCounter;
    cssCornerStartStartShape: GleanCounter;
    cssCornerTopLeftShape: GleanCounter;
    cssCornerTopRightShape: GleanCounter;
    cssCornerTopShape: GleanCounter;
    cssCounterIncrement: GleanCounter;
    cssCounterReset: GleanCounter;
    cssCounterSet: GleanCounter;
    cssCursor: GleanCounter;
    cssCx: GleanCounter;
    cssCy: GleanCounter;
    cssD: GleanCounter;
    cssDirection: GleanCounter;
    cssDisplay: GleanCounter;
    cssDominantBaseline: GleanCounter;
    cssEmptyCells: GleanCounter;
    cssFieldSizing: GleanCounter;
    cssFill: GleanCounter;
    cssFillOpacity: GleanCounter;
    cssFillRule: GleanCounter;
    cssFilter: GleanCounter;
    cssFitTolerance: GleanCounter;
    cssFlex: GleanCounter;
    cssFlexBasis: GleanCounter;
    cssFlexDirection: GleanCounter;
    cssFlexFlow: GleanCounter;
    cssFlexGrow: GleanCounter;
    cssFlexShrink: GleanCounter;
    cssFlexWrap: GleanCounter;
    cssFloat: GleanCounter;
    cssFloodColor: GleanCounter;
    cssFloodOpacity: GleanCounter;
    cssFlowTolerance: GleanCounter;
    cssFont: GleanCounter;
    cssFontFamily: GleanCounter;
    cssFontFeatureSettings: GleanCounter;
    cssFontKerning: GleanCounter;
    cssFontLanguageOverride: GleanCounter;
    cssFontOpticalSizing: GleanCounter;
    cssFontPalette: GleanCounter;
    cssFontSize: GleanCounter;
    cssFontSizeAdjust: GleanCounter;
    cssFontStretch: GleanCounter;
    cssFontStyle: GleanCounter;
    cssFontSynthesis: GleanCounter;
    cssFontSynthesisPosition: GleanCounter;
    cssFontSynthesisSmallCaps: GleanCounter;
    cssFontSynthesisStyle: GleanCounter;
    cssFontSynthesisWeight: GleanCounter;
    cssFontVariant: GleanCounter;
    cssFontVariantAlternates: GleanCounter;
    cssFontVariantCaps: GleanCounter;
    cssFontVariantEastAsian: GleanCounter;
    cssFontVariantEmoji: GleanCounter;
    cssFontVariantLigatures: GleanCounter;
    cssFontVariantNumeric: GleanCounter;
    cssFontVariantPosition: GleanCounter;
    cssFontVariationSettings: GleanCounter;
    cssFontWeight: GleanCounter;
    cssFontWidth: GleanCounter;
    cssForcedColorAdjust: GleanCounter;
    cssGap: GleanCounter;
    cssGrid: GleanCounter;
    cssGridArea: GleanCounter;
    cssGridAutoColumns: GleanCounter;
    cssGridAutoFlow: GleanCounter;
    cssGridAutoRows: GleanCounter;
    cssGridColumn: GleanCounter;
    cssGridColumnEnd: GleanCounter;
    cssGridColumnGap: GleanCounter;
    cssGridColumnStart: GleanCounter;
    cssGridGap: GleanCounter;
    cssGridRow: GleanCounter;
    cssGridRowEnd: GleanCounter;
    cssGridRowGap: GleanCounter;
    cssGridRowStart: GleanCounter;
    cssGridTemplate: GleanCounter;
    cssGridTemplateAreas: GleanCounter;
    cssGridTemplateColumns: GleanCounter;
    cssGridTemplateRows: GleanCounter;
    cssHeight: GleanCounter;
    cssHyphenateCharacter: GleanCounter;
    cssHyphenateLimitChars: GleanCounter;
    cssHyphens: GleanCounter;
    cssImageOrientation: GleanCounter;
    cssImageRendering: GleanCounter;
    cssImeMode: GleanCounter;
    cssInitialLetter: GleanCounter;
    cssInlineSize: GleanCounter;
    cssInset: GleanCounter;
    cssInsetBlock: GleanCounter;
    cssInsetBlockEnd: GleanCounter;
    cssInsetBlockStart: GleanCounter;
    cssInsetInline: GleanCounter;
    cssInsetInlineEnd: GleanCounter;
    cssInsetInlineStart: GleanCounter;
    cssIsolation: GleanCounter;
    cssJustifyContent: GleanCounter;
    cssJustifyItems: GleanCounter;
    cssJustifySelf: GleanCounter;
    cssLeft: GleanCounter;
    cssLetterSpacing: GleanCounter;
    cssLightingColor: GleanCounter;
    cssLineBreak: GleanCounter;
    cssLineClamp: GleanCounter;
    cssLineHeight: GleanCounter;
    cssLinkParameters: GleanCounter;
    cssListStyle: GleanCounter;
    cssListStyleImage: GleanCounter;
    cssListStylePosition: GleanCounter;
    cssListStyleType: GleanCounter;
    cssMargin: GleanCounter;
    cssMarginBlock: GleanCounter;
    cssMarginBlockEnd: GleanCounter;
    cssMarginBlockStart: GleanCounter;
    cssMarginBottom: GleanCounter;
    cssMarginInline: GleanCounter;
    cssMarginInlineEnd: GleanCounter;
    cssMarginInlineStart: GleanCounter;
    cssMarginLeft: GleanCounter;
    cssMarginRight: GleanCounter;
    cssMarginTop: GleanCounter;
    cssMarginTrim: GleanCounter;
    cssMarker: GleanCounter;
    cssMarkerEnd: GleanCounter;
    cssMarkerMid: GleanCounter;
    cssMarkerStart: GleanCounter;
    cssMask: GleanCounter;
    cssMaskClip: GleanCounter;
    cssMaskComposite: GleanCounter;
    cssMaskImage: GleanCounter;
    cssMaskMode: GleanCounter;
    cssMaskOrigin: GleanCounter;
    cssMaskPosition: GleanCounter;
    cssMaskPositionX: GleanCounter;
    cssMaskPositionY: GleanCounter;
    cssMaskRepeat: GleanCounter;
    cssMaskSize: GleanCounter;
    cssMaskType: GleanCounter;
    cssMathDepth: GleanCounter;
    cssMathShift: GleanCounter;
    cssMathStyle: GleanCounter;
    cssMaxBlockSize: GleanCounter;
    cssMaxHeight: GleanCounter;
    cssMaxInlineSize: GleanCounter;
    cssMaxWidth: GleanCounter;
    cssMinBlockSize: GleanCounter;
    cssMinHeight: GleanCounter;
    cssMinInlineSize: GleanCounter;
    cssMinWidth: GleanCounter;
    cssMixBlendMode: GleanCounter;
    cssMozAnimation: GleanCounter;
    cssMozAnimationDelay: GleanCounter;
    cssMozAnimationDirection: GleanCounter;
    cssMozAnimationDuration: GleanCounter;
    cssMozAnimationFillMode: GleanCounter;
    cssMozAnimationIterationCount: GleanCounter;
    cssMozAnimationName: GleanCounter;
    cssMozAnimationPlayState: GleanCounter;
    cssMozAnimationTimingFunction: GleanCounter;
    cssMozAppearance: GleanCounter;
    cssMozBackfaceVisibility: GleanCounter;
    cssMozBorderEnd: GleanCounter;
    cssMozBorderEndColor: GleanCounter;
    cssMozBorderEndStyle: GleanCounter;
    cssMozBorderEndWidth: GleanCounter;
    cssMozBorderImage: GleanCounter;
    cssMozBorderStart: GleanCounter;
    cssMozBorderStartColor: GleanCounter;
    cssMozBorderStartStyle: GleanCounter;
    cssMozBorderStartWidth: GleanCounter;
    cssMozBoxAlign: GleanCounter;
    cssMozBoxCollapse: GleanCounter;
    cssMozBoxDirection: GleanCounter;
    cssMozBoxFlex: GleanCounter;
    cssMozBoxOrdinalGroup: GleanCounter;
    cssMozBoxOrient: GleanCounter;
    cssMozBoxPack: GleanCounter;
    cssMozBoxSizing: GleanCounter;
    cssMozContextProperties: GleanCounter;
    cssMozControlCharacterVisibility: GleanCounter;
    cssMozDefaultAppearance: GleanCounter;
    cssMozFloatEdge: GleanCounter;
    cssMozFontFeatureSettings: GleanCounter;
    cssMozFontLanguageOverride: GleanCounter;
    cssMozForceBrokenImageIcon: GleanCounter;
    cssMozHyphens: GleanCounter;
    cssMozImageDecoding: GleanCounter;
    cssMozInert: GleanCounter;
    cssMozLineScrollAmount: GleanCounter;
    cssMozMarginEnd: GleanCounter;
    cssMozMarginStart: GleanCounter;
    cssMozMathVariant: GleanCounter;
    cssMozMinFontSizeRatio: GleanCounter;
    cssMozOrient: GleanCounter;
    cssMozOsxFontSmoothing: GleanCounter;
    cssMozPaddingEnd: GleanCounter;
    cssMozPaddingStart: GleanCounter;
    cssMozPerspective: GleanCounter;
    cssMozPerspectiveOrigin: GleanCounter;
    cssMozScrollbarInsetBlock: GleanCounter;
    cssMozScrollbarInsetInline: GleanCounter;
    cssMozSubtreeHiddenOnlyVisually: GleanCounter;
    cssMozTabSize: GleanCounter;
    cssMozTextSizeAdjust: GleanCounter;
    cssMozTheme: GleanCounter;
    cssMozTopLayer: GleanCounter;
    cssMozTransform: GleanCounter;
    cssMozTransformOrigin: GleanCounter;
    cssMozTransformStyle: GleanCounter;
    cssMozTransition: GleanCounter;
    cssMozTransitionDelay: GleanCounter;
    cssMozTransitionDuration: GleanCounter;
    cssMozTransitionProperty: GleanCounter;
    cssMozTransitionTimingFunction: GleanCounter;
    cssMozUserFocus: GleanCounter;
    cssMozUserSelect: GleanCounter;
    cssMozWindowDragging: GleanCounter;
    cssMozWindowInputRegionMargin: GleanCounter;
    cssMozWindowOpacity: GleanCounter;
    cssMozWindowShadow: GleanCounter;
    cssMozWindowTransform: GleanCounter;
    cssObjectFit: GleanCounter;
    cssObjectPosition: GleanCounter;
    cssOffset: GleanCounter;
    cssOffsetAnchor: GleanCounter;
    cssOffsetDistance: GleanCounter;
    cssOffsetPath: GleanCounter;
    cssOffsetPosition: GleanCounter;
    cssOffsetRotate: GleanCounter;
    cssOpacity: GleanCounter;
    cssOrder: GleanCounter;
    cssOutline: GleanCounter;
    cssOutlineColor: GleanCounter;
    cssOutlineOffset: GleanCounter;
    cssOutlineStyle: GleanCounter;
    cssOutlineWidth: GleanCounter;
    cssOverflow: GleanCounter;
    cssOverflowAnchor: GleanCounter;
    cssOverflowBlock: GleanCounter;
    cssOverflowClipMargin: GleanCounter;
    cssOverflowInline: GleanCounter;
    cssOverflowWrap: GleanCounter;
    cssOverflowX: GleanCounter;
    cssOverflowY: GleanCounter;
    cssOverscrollBehavior: GleanCounter;
    cssOverscrollBehaviorBlock: GleanCounter;
    cssOverscrollBehaviorInline: GleanCounter;
    cssOverscrollBehaviorX: GleanCounter;
    cssOverscrollBehaviorY: GleanCounter;
    cssPadding: GleanCounter;
    cssPaddingBlock: GleanCounter;
    cssPaddingBlockEnd: GleanCounter;
    cssPaddingBlockStart: GleanCounter;
    cssPaddingBottom: GleanCounter;
    cssPaddingInline: GleanCounter;
    cssPaddingInlineEnd: GleanCounter;
    cssPaddingInlineStart: GleanCounter;
    cssPaddingLeft: GleanCounter;
    cssPaddingRight: GleanCounter;
    cssPaddingTop: GleanCounter;
    cssPage: GleanCounter;
    cssPageBreakAfter: GleanCounter;
    cssPageBreakBefore: GleanCounter;
    cssPageBreakInside: GleanCounter;
    cssPageOrientation: GleanCounter;
    cssPaintOrder: GleanCounter;
    cssPerspective: GleanCounter;
    cssPerspectiveOrigin: GleanCounter;
    cssPlaceContent: GleanCounter;
    cssPlaceItems: GleanCounter;
    cssPlaceSelf: GleanCounter;
    cssPointerEvents: GleanCounter;
    cssPosition: GleanCounter;
    cssPositionAnchor: GleanCounter;
    cssPositionArea: GleanCounter;
    cssPositionTry: GleanCounter;
    cssPositionTryFallbacks: GleanCounter;
    cssPositionTryOrder: GleanCounter;
    cssPositionVisibility: GleanCounter;
    cssPrintColorAdjust: GleanCounter;
    cssQuotes: GleanCounter;
    cssR: GleanCounter;
    cssResize: GleanCounter;
    cssRight: GleanCounter;
    cssRotate: GleanCounter;
    cssRowGap: GleanCounter;
    cssRubyAlign: GleanCounter;
    cssRubyPosition: GleanCounter;
    cssRx: GleanCounter;
    cssRy: GleanCounter;
    cssScale: GleanCounter;
    cssScrollBehavior: GleanCounter;
    cssScrollMargin: GleanCounter;
    cssScrollMarginBlock: GleanCounter;
    cssScrollMarginBlockEnd: GleanCounter;
    cssScrollMarginBlockStart: GleanCounter;
    cssScrollMarginBottom: GleanCounter;
    cssScrollMarginInline: GleanCounter;
    cssScrollMarginInlineEnd: GleanCounter;
    cssScrollMarginInlineStart: GleanCounter;
    cssScrollMarginLeft: GleanCounter;
    cssScrollMarginRight: GleanCounter;
    cssScrollMarginTop: GleanCounter;
    cssScrollPadding: GleanCounter;
    cssScrollPaddingBlock: GleanCounter;
    cssScrollPaddingBlockEnd: GleanCounter;
    cssScrollPaddingBlockStart: GleanCounter;
    cssScrollPaddingBottom: GleanCounter;
    cssScrollPaddingInline: GleanCounter;
    cssScrollPaddingInlineEnd: GleanCounter;
    cssScrollPaddingInlineStart: GleanCounter;
    cssScrollPaddingLeft: GleanCounter;
    cssScrollPaddingRight: GleanCounter;
    cssScrollPaddingTop: GleanCounter;
    cssScrollSnapAlign: GleanCounter;
    cssScrollSnapStop: GleanCounter;
    cssScrollSnapType: GleanCounter;
    cssScrollTimeline: GleanCounter;
    cssScrollTimelineAxis: GleanCounter;
    cssScrollTimelineName: GleanCounter;
    cssScrollbarColor: GleanCounter;
    cssScrollbarGutter: GleanCounter;
    cssScrollbarWidth: GleanCounter;
    cssShapeImageThreshold: GleanCounter;
    cssShapeMargin: GleanCounter;
    cssShapeOutside: GleanCounter;
    cssShapeRendering: GleanCounter;
    cssSize: GleanCounter;
    cssStopColor: GleanCounter;
    cssStopOpacity: GleanCounter;
    cssStroke: GleanCounter;
    cssStrokeDasharray: GleanCounter;
    cssStrokeDashoffset: GleanCounter;
    cssStrokeLinecap: GleanCounter;
    cssStrokeLinejoin: GleanCounter;
    cssStrokeMiterlimit: GleanCounter;
    cssStrokeOpacity: GleanCounter;
    cssStrokeWidth: GleanCounter;
    cssTabSize: GleanCounter;
    cssTableLayout: GleanCounter;
    cssTextAlign: GleanCounter;
    cssTextAlignLast: GleanCounter;
    cssTextAnchor: GleanCounter;
    cssTextAutospace: GleanCounter;
    cssTextAutospaceSize: GleanCounter;
    cssTextBox: GleanCounter;
    cssTextBoxEdge: GleanCounter;
    cssTextBoxTrim: GleanCounter;
    cssTextCombineUpright: GleanCounter;
    cssTextDecoration: GleanCounter;
    cssTextDecorationColor: GleanCounter;
    cssTextDecorationInset: GleanCounter;
    cssTextDecorationLine: GleanCounter;
    cssTextDecorationSkipInk: GleanCounter;
    cssTextDecorationStyle: GleanCounter;
    cssTextDecorationThickness: GleanCounter;
    cssTextEmphasis: GleanCounter;
    cssTextEmphasisColor: GleanCounter;
    cssTextEmphasisPosition: GleanCounter;
    cssTextEmphasisStyle: GleanCounter;
    cssTextIndent: GleanCounter;
    cssTextJustify: GleanCounter;
    cssTextOrientation: GleanCounter;
    cssTextOverflow: GleanCounter;
    cssTextRendering: GleanCounter;
    cssTextShadow: GleanCounter;
    cssTextTransform: GleanCounter;
    cssTextUnderlineOffset: GleanCounter;
    cssTextUnderlinePosition: GleanCounter;
    cssTextWrap: GleanCounter;
    cssTextWrapMode: GleanCounter;
    cssTextWrapStyle: GleanCounter;
    cssTimelineScope: GleanCounter;
    cssTop: GleanCounter;
    cssTouchAction: GleanCounter;
    cssTransform: GleanCounter;
    cssTransformBox: GleanCounter;
    cssTransformOrigin: GleanCounter;
    cssTransformStyle: GleanCounter;
    cssTransition: GleanCounter;
    cssTransitionBehavior: GleanCounter;
    cssTransitionDelay: GleanCounter;
    cssTransitionDuration: GleanCounter;
    cssTransitionProperty: GleanCounter;
    cssTransitionTimingFunction: GleanCounter;
    cssTranslate: GleanCounter;
    cssUnicodeBidi: GleanCounter;
    cssUserSelect: GleanCounter;
    cssVectorEffect: GleanCounter;
    cssVerticalAlign: GleanCounter;
    cssViewTimeline: GleanCounter;
    cssViewTimelineAxis: GleanCounter;
    cssViewTimelineInset: GleanCounter;
    cssViewTimelineName: GleanCounter;
    cssViewTransitionClass: GleanCounter;
    cssViewTransitionName: GleanCounter;
    cssVisibility: GleanCounter;
    cssWebkitAlignContent: GleanCounter;
    cssWebkitAlignItems: GleanCounter;
    cssWebkitAlignSelf: GleanCounter;
    cssWebkitAnimation: GleanCounter;
    cssWebkitAnimationDelay: GleanCounter;
    cssWebkitAnimationDirection: GleanCounter;
    cssWebkitAnimationDuration: GleanCounter;
    cssWebkitAnimationFillMode: GleanCounter;
    cssWebkitAnimationIterationCount: GleanCounter;
    cssWebkitAnimationName: GleanCounter;
    cssWebkitAnimationPlayState: GleanCounter;
    cssWebkitAnimationTimingFunction: GleanCounter;
    cssWebkitAppearance: GleanCounter;
    cssWebkitBackfaceVisibility: GleanCounter;
    cssWebkitBackgroundClip: GleanCounter;
    cssWebkitBackgroundOrigin: GleanCounter;
    cssWebkitBackgroundSize: GleanCounter;
    cssWebkitBorderBottomLeftRadius: GleanCounter;
    cssWebkitBorderBottomRightRadius: GleanCounter;
    cssWebkitBorderImage: GleanCounter;
    cssWebkitBorderRadius: GleanCounter;
    cssWebkitBorderTopLeftRadius: GleanCounter;
    cssWebkitBorderTopRightRadius: GleanCounter;
    cssWebkitBoxAlign: GleanCounter;
    cssWebkitBoxDecorationBreak: GleanCounter;
    cssWebkitBoxDirection: GleanCounter;
    cssWebkitBoxFlex: GleanCounter;
    cssWebkitBoxOrdinalGroup: GleanCounter;
    cssWebkitBoxOrient: GleanCounter;
    cssWebkitBoxPack: GleanCounter;
    cssWebkitBoxShadow: GleanCounter;
    cssWebkitBoxSizing: GleanCounter;
    cssWebkitClipPath: GleanCounter;
    cssWebkitFilter: GleanCounter;
    cssWebkitFlex: GleanCounter;
    cssWebkitFlexBasis: GleanCounter;
    cssWebkitFlexDirection: GleanCounter;
    cssWebkitFlexFlow: GleanCounter;
    cssWebkitFlexGrow: GleanCounter;
    cssWebkitFlexShrink: GleanCounter;
    cssWebkitFlexWrap: GleanCounter;
    cssWebkitFontFeatureSettings: GleanCounter;
    cssWebkitFontSmoothing: GleanCounter;
    cssWebkitJustifyContent: GleanCounter;
    cssWebkitLineClamp: GleanCounter;
    cssWebkitMask: GleanCounter;
    cssWebkitMaskClip: GleanCounter;
    cssWebkitMaskComposite: GleanCounter;
    cssWebkitMaskImage: GleanCounter;
    cssWebkitMaskOrigin: GleanCounter;
    cssWebkitMaskPosition: GleanCounter;
    cssWebkitMaskPositionX: GleanCounter;
    cssWebkitMaskPositionY: GleanCounter;
    cssWebkitMaskRepeat: GleanCounter;
    cssWebkitMaskSize: GleanCounter;
    cssWebkitOrder: GleanCounter;
    cssWebkitPerspective: GleanCounter;
    cssWebkitPerspectiveOrigin: GleanCounter;
    cssWebkitTextFillColor: GleanCounter;
    cssWebkitTextSecurity: GleanCounter;
    cssWebkitTextSizeAdjust: GleanCounter;
    cssWebkitTextStroke: GleanCounter;
    cssWebkitTextStrokeColor: GleanCounter;
    cssWebkitTextStrokeWidth: GleanCounter;
    cssWebkitTransform: GleanCounter;
    cssWebkitTransformOrigin: GleanCounter;
    cssWebkitTransformStyle: GleanCounter;
    cssWebkitTransition: GleanCounter;
    cssWebkitTransitionDelay: GleanCounter;
    cssWebkitTransitionDuration: GleanCounter;
    cssWebkitTransitionProperty: GleanCounter;
    cssWebkitTransitionTimingFunction: GleanCounter;
    cssWebkitUserSelect: GleanCounter;
    cssWhiteSpace: GleanCounter;
    cssWhiteSpaceCollapse: GleanCounter;
    cssWidth: GleanCounter;
    cssWillChange: GleanCounter;
    cssWordBreak: GleanCounter;
    cssWordSpacing: GleanCounter;
    cssWordWrap: GleanCounter;
    cssWritingMode: GleanCounter;
    cssX: GleanCounter;
    cssXLang: GleanCounter;
    cssXSpan: GleanCounter;
    cssXTextScale: GleanCounter;
    cssY: GleanCounter;
    cssZIndex: GleanCounter;
    cssZoom: GleanCounter;
    maxZoom: GleanCounter;
    minZoom: GleanCounter;
    orientation: GleanCounter;
    orphans: GleanCounter;
    speak: GleanCounter;
    textSizeAdjust: GleanCounter;
    userZoom: GleanCounter;
    webkitAppRegion: GleanCounter;
    webkitBorderAfter: GleanCounter;
    webkitBorderAfterColor: GleanCounter;
    webkitBorderAfterStyle: GleanCounter;
    webkitBorderAfterWidth: GleanCounter;
    webkitBorderBefore: GleanCounter;
    webkitBorderBeforeColor: GleanCounter;
    webkitBorderBeforeStyle: GleanCounter;
    webkitBorderBeforeWidth: GleanCounter;
    webkitBorderEnd: GleanCounter;
    webkitBorderEndColor: GleanCounter;
    webkitBorderEndStyle: GleanCounter;
    webkitBorderEndWidth: GleanCounter;
    webkitBorderHorizontalSpacing: GleanCounter;
    webkitBorderStart: GleanCounter;
    webkitBorderStartColor: GleanCounter;
    webkitBorderStartStyle: GleanCounter;
    webkitBorderStartWidth: GleanCounter;
    webkitBorderVerticalSpacing: GleanCounter;
    webkitBoxReflect: GleanCounter;
    webkitColumnBreakAfter: GleanCounter;
    webkitColumnBreakBefore: GleanCounter;
    webkitColumnBreakInside: GleanCounter;
    webkitColumnCount: GleanCounter;
    webkitColumnGap: GleanCounter;
    webkitColumnRule: GleanCounter;
    webkitColumnRuleColor: GleanCounter;
    webkitColumnRuleStyle: GleanCounter;
    webkitColumnRuleWidth: GleanCounter;
    webkitColumnSpan: GleanCounter;
    webkitColumnWidth: GleanCounter;
    webkitColumns: GleanCounter;
    webkitFontSizeDelta: GleanCounter;
    webkitHighlight: GleanCounter;
    webkitHyphenateCharacter: GleanCounter;
    webkitLineBreak: GleanCounter;
    webkitLocale: GleanCounter;
    webkitLogicalHeight: GleanCounter;
    webkitLogicalWidth: GleanCounter;
    webkitMarginAfter: GleanCounter;
    webkitMarginAfterCollapse: GleanCounter;
    webkitMarginBefore: GleanCounter;
    webkitMarginBeforeCollapse: GleanCounter;
    webkitMarginBottomCollapse: GleanCounter;
    webkitMarginCollapse: GleanCounter;
    webkitMarginEnd: GleanCounter;
    webkitMarginStart: GleanCounter;
    webkitMarginTopCollapse: GleanCounter;
    webkitMaskBoxImage: GleanCounter;
    webkitMaskBoxImageOutset: GleanCounter;
    webkitMaskBoxImageRepeat: GleanCounter;
    webkitMaskBoxImageSlice: GleanCounter;
    webkitMaskBoxImageSource: GleanCounter;
    webkitMaskBoxImageWidth: GleanCounter;
    webkitMaskRepeatX: GleanCounter;
    webkitMaskRepeatY: GleanCounter;
    webkitMaxLogicalHeight: GleanCounter;
    webkitMaxLogicalWidth: GleanCounter;
    webkitMinLogicalHeight: GleanCounter;
    webkitMinLogicalWidth: GleanCounter;
    webkitOpacity: GleanCounter;
    webkitPaddingAfter: GleanCounter;
    webkitPaddingBefore: GleanCounter;
    webkitPaddingEnd: GleanCounter;
    webkitPaddingStart: GleanCounter;
    webkitPerspectiveOriginX: GleanCounter;
    webkitPerspectiveOriginY: GleanCounter;
    webkitPrintColorAdjust: GleanCounter;
    webkitRtlOrdering: GleanCounter;
    webkitRubyPosition: GleanCounter;
    webkitShapeImageThreshold: GleanCounter;
    webkitShapeMargin: GleanCounter;
    webkitShapeOutside: GleanCounter;
    webkitTapHighlightColor: GleanCounter;
    webkitTextCombine: GleanCounter;
    webkitTextDecorationsInEffect: GleanCounter;
    webkitTextEmphasis: GleanCounter;
    webkitTextEmphasisColor: GleanCounter;
    webkitTextEmphasisPosition: GleanCounter;
    webkitTextEmphasisStyle: GleanCounter;
    webkitTextOrientation: GleanCounter;
    webkitTransformOriginX: GleanCounter;
    webkitTransformOriginY: GleanCounter;
    webkitTransformOriginZ: GleanCounter;
    webkitUserDrag: GleanCounter;
    webkitUserModify: GleanCounter;
    webkitWritingMode: GleanCounter;
    widows: GleanCounter;
  }

  useCounterDeprecatedOpsDoc: {
    ambientLightEvent: GleanCounter;
    ckeditor4CompatHack: GleanCounter;
    components: GleanCounter;
    createImageBitmapCanvasRenderingContext2D: GleanCounter;
    csscontainerRuleSingleCondition: GleanCounter;
    deprecatedTestingAttribute: GleanCounter;
    deprecatedTestingInterface: GleanCounter;
    deprecatedTestingMethod: GleanCounter;
    documentReleaseCapture: GleanCounter;
    drawWindowCanvasRenderingContext2D: GleanCounter;
    elementReleaseCapture: GleanCounter;
    elementSetCapture: GleanCounter;
    externalAddSearchProvider: GleanCounter;
    formSubmissionUntrustedEvent: GleanCounter;
    fullscreenAttribute: GleanCounter;
    gamepadHand: GleanCounter;
    gamepadHapticActuators: GleanCounter;
    gamepadPose: GleanCounter;
    gwtrichTextAreaCompatHack: GleanCounter;
    idbindexMozGetAll: GleanCounter;
    idbindexMozGetAllKeys: GleanCounter;
    idbobjectStoreCreateIndexLocale: GleanCounter;
    idbobjectStoreMozGetAll: GleanCounter;
    imageBitmapRenderingContextTransferImageBitmap: GleanCounter;
    importXulintoContent: GleanCounter;
    initMouseEvent: GleanCounter;
    initNsmouseEvent: GleanCounter;
    installTriggerDeprecated: GleanCounter;
    lenientSetter: GleanCounter;
    lenientThis: GleanCounter;
    mathMlDeprecatedHrefLinkOnNonAnchorElement: GleanCounter;
    mathMlDeprecatedMathSpaceValue2: GleanCounter;
    mathMlDeprecatedMathVariant: GleanCounter;
    mathMlDeprecatedMoExplicitAccent: GleanCounter;
    mathMlDeprecatedMoverNonExplicitAccent: GleanCounter;
    mathMlDeprecatedMunderNonExplicitAccentunder: GleanCounter;
    motionEvent: GleanCounter;
    mouseEventMozPressure: GleanCounter;
    mozInputSource: GleanCounter;
    mozRequestFullScreenDeprecatedPrefix: GleanCounter;
    mozfullscreenchangeDeprecatedPrefix: GleanCounter;
    mozfullscreenerrorDeprecatedPrefix: GleanCounter;
    mozlockorientationDeprecated: GleanCounter;
    mozorientationDeprecated: GleanCounter;
    mozorientationchangeDeprecated: GleanCounter;
    mozunlockorientationDeprecated: GleanCounter;
    navigatorGetUserMedia: GleanCounter;
    nodeIteratorDetach: GleanCounter;
    offscreenCanvasToBlob: GleanCounter;
    oldZecompatHack: GleanCounter;
    orientationEvent: GleanCounter;
    proximityEvent: GleanCounter;
    rtcpeerConnectionGetStreams: GleanCounter;
    svgdeselectAll: GleanCounter;
    svguseInlineEventHandler: GleanCounter;
    syncXmlhttpRequestDeprecated: GleanCounter;
    synologyFileStationCompatHack: GleanCounter;
    useOfCaptureEvents: GleanCounter;
    useOfReleaseEvents: GleanCounter;
    windowCcOntrollers: GleanCounter;
    xsltdeprecated: GleanCounter;
  }

  useCounterDeprecatedOpsPage: {
    ambientLightEvent: GleanCounter;
    ckeditor4CompatHack: GleanCounter;
    components: GleanCounter;
    createImageBitmapCanvasRenderingContext2D: GleanCounter;
    csscontainerRuleSingleCondition: GleanCounter;
    deprecatedTestingAttribute: GleanCounter;
    deprecatedTestingInterface: GleanCounter;
    deprecatedTestingMethod: GleanCounter;
    documentReleaseCapture: GleanCounter;
    drawWindowCanvasRenderingContext2D: GleanCounter;
    elementReleaseCapture: GleanCounter;
    elementSetCapture: GleanCounter;
    externalAddSearchProvider: GleanCounter;
    formSubmissionUntrustedEvent: GleanCounter;
    fullscreenAttribute: GleanCounter;
    gamepadHand: GleanCounter;
    gamepadHapticActuators: GleanCounter;
    gamepadPose: GleanCounter;
    gwtrichTextAreaCompatHack: GleanCounter;
    idbindexMozGetAll: GleanCounter;
    idbindexMozGetAllKeys: GleanCounter;
    idbobjectStoreCreateIndexLocale: GleanCounter;
    idbobjectStoreMozGetAll: GleanCounter;
    imageBitmapRenderingContextTransferImageBitmap: GleanCounter;
    importXulintoContent: GleanCounter;
    initMouseEvent: GleanCounter;
    initNsmouseEvent: GleanCounter;
    installTriggerDeprecated: GleanCounter;
    lenientSetter: GleanCounter;
    lenientThis: GleanCounter;
    mathMlDeprecatedHrefLinkOnNonAnchorElement: GleanCounter;
    mathMlDeprecatedMathSpaceValue2: GleanCounter;
    mathMlDeprecatedMathVariant: GleanCounter;
    mathMlDeprecatedMoExplicitAccent: GleanCounter;
    mathMlDeprecatedMoverNonExplicitAccent: GleanCounter;
    mathMlDeprecatedMunderNonExplicitAccentunder: GleanCounter;
    motionEvent: GleanCounter;
    mouseEventMozPressure: GleanCounter;
    mozInputSource: GleanCounter;
    mozRequestFullScreenDeprecatedPrefix: GleanCounter;
    mozfullscreenchangeDeprecatedPrefix: GleanCounter;
    mozfullscreenerrorDeprecatedPrefix: GleanCounter;
    mozlockorientationDeprecated: GleanCounter;
    mozorientationDeprecated: GleanCounter;
    mozorientationchangeDeprecated: GleanCounter;
    mozunlockorientationDeprecated: GleanCounter;
    navigatorGetUserMedia: GleanCounter;
    nodeIteratorDetach: GleanCounter;
    offscreenCanvasToBlob: GleanCounter;
    oldZecompatHack: GleanCounter;
    orientationEvent: GleanCounter;
    proximityEvent: GleanCounter;
    rtcpeerConnectionGetStreams: GleanCounter;
    svgdeselectAll: GleanCounter;
    svguseInlineEventHandler: GleanCounter;
    syncXmlhttpRequestDeprecated: GleanCounter;
    synologyFileStationCompatHack: GleanCounter;
    useOfCaptureEvents: GleanCounter;
    useOfReleaseEvents: GleanCounter;
    windowCcOntrollers: GleanCounter;
    xsltdeprecated: GleanCounter;
  }

  useCounterDoc: {
    akamaiForbidden: GleanCounter;
    akamaiUsed: GleanCounter;
    akamaiWafBlocked: GleanCounter;
    componentsShimResolved: GleanCounter;
    consoleAssert: GleanCounter;
    consoleClear: GleanCounter;
    consoleCount: GleanCounter;
    consoleCountreset: GleanCounter;
    consoleDebug: GleanCounter;
    consoleDir: GleanCounter;
    consoleDirxml: GleanCounter;
    consoleError: GleanCounter;
    consoleException: GleanCounter;
    consoleGroup: GleanCounter;
    consoleGroupcollapsed: GleanCounter;
    consoleGroupend: GleanCounter;
    consoleInfo: GleanCounter;
    consoleLog: GleanCounter;
    consoleProfile: GleanCounter;
    consoleProfileend: GleanCounter;
    consoleTable: GleanCounter;
    consoleTime: GleanCounter;
    consoleTimeend: GleanCounter;
    consoleTimelog: GleanCounter;
    consoleTimestamp: GleanCounter;
    consoleTrace: GleanCounter;
    consoleWarn: GleanCounter;
    cookiestoreDelete: GleanCounter;
    cookiestoreGet: GleanCounter;
    cookiestoreGetall: GleanCounter;
    cookiestoreSet: GleanCounter;
    customelementregistryDefine: GleanCounter;
    customizedBuiltin: GleanCounter;
    datatransferAddelement: GleanCounter;
    datatransferMozcleardataat: GleanCounter;
    datatransferMozcursorGetter: GleanCounter;
    datatransferMozcursorSetter: GleanCounter;
    datatransferMozgetdataat: GleanCounter;
    datatransferMozitemcountGetter: GleanCounter;
    datatransferMozitemcountSetter: GleanCounter;
    datatransferMozsetdataat: GleanCounter;
    datatransferMozsourcenodeGetter: GleanCounter;
    datatransferMozsourcenodeSetter: GleanCounter;
    datatransferMoztypesat: GleanCounter;
    datatransferMozusercancelledGetter: GleanCounter;
    datatransferMozusercancelledSetter: GleanCounter;
    documentExecCommandContentReadOnly: GleanCounter;
    documentMozsetimageelement: GleanCounter;
    documentOpen: GleanCounter;
    documentParsehtml: GleanCounter;
    documentParsehtmlunsafe: GleanCounter;
    documentQueryCommandStateOrValueContentReadOnly: GleanCounter;
    documentQueryCommandStateOrValueInsertBrOnReturn: GleanCounter;
    documentQueryCommandSupportedOrEnabledContentReadOnly: GleanCounter;
    documentQueryCommandSupportedOrEnabledInsertBrOnReturn: GleanCounter;
    domparserFastPath: GleanCounter;
    domparserFastPathRejected: GleanCounter;
    domparserParsefromstring: GleanCounter;
    editContextCanvas: GleanCounter;
    editcontextConstructor: GleanCounter;
    elementAttachshadow: GleanCounter;
    elementReleasecapture: GleanCounter;
    elementReleasepointercapture: GleanCounter;
    elementRequestfullscreen: GleanCounter;
    elementRequestpointerlock: GleanCounter;
    elementSetcapture: GleanCounter;
    elementSethtml: GleanCounter;
    elementSethtmlunsafe: GleanCounter;
    elementSetpointercapture: GleanCounter;
    enumerateDevicesInsec: GleanCounter;
    enumerateDevicesUnfocused: GleanCounter;
    feBlend: GleanCounter;
    feColorMatrix: GleanCounter;
    feComponentTransfer: GleanCounter;
    feComposite: GleanCounter;
    feConvolveMatrix: GleanCounter;
    feDiffuseLighting: GleanCounter;
    feDisplacementMap: GleanCounter;
    feFlood: GleanCounter;
    feGaussianBlur: GleanCounter;
    feImage: GleanCounter;
    feMerge: GleanCounter;
    feMorphology: GleanCounter;
    feOffset: GleanCounter;
    feSpecularLighting: GleanCounter;
    feTile: GleanCounter;
    feTurbulence: GleanCounter;
    fileSystemFileHandleMove: GleanCounter;
    fileSystemHandleMoveStringifiedObject: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandle: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandleUsvstring: GleanCounter;
    filesystemhandleMoveUsvstring: GleanCounter;
    getUserMediaInsec: GleanCounter;
    getUserMediaUnfocused: GleanCounter;
    gridAutoFlowInitialValueChange: GleanCounter;
    htmldialogelementShow: GleanCounter;
    htmldocumentCaretrangefrompoint: GleanCounter;
    htmldocumentExitpictureinpicture: GleanCounter;
    htmldocumentFeaturepolicy: GleanCounter;
    htmldocumentNamedGetterHit: GleanCounter;
    htmldocumentOnbeforecopy: GleanCounter;
    htmldocumentOnbeforecut: GleanCounter;
    htmldocumentOnbeforepaste: GleanCounter;
    htmldocumentOncancel: GleanCounter;
    htmldocumentOnfreeze: GleanCounter;
    htmldocumentOnmousewheel: GleanCounter;
    htmldocumentOnresume: GleanCounter;
    htmldocumentOnsearch: GleanCounter;
    htmldocumentOnwebkitfullscreenchange: GleanCounter;
    htmldocumentOnwebkitfullscreenerror: GleanCounter;
    htmldocumentPictureinpictureelement: GleanCounter;
    htmldocumentPictureinpictureenabled: GleanCounter;
    htmldocumentRegisterelement: GleanCounter;
    htmldocumentWasdiscarded: GleanCounter;
    htmldocumentWebkitcancelfullscreen: GleanCounter;
    htmldocumentWebkitcurrentfullscreenelement: GleanCounter;
    htmldocumentWebkitexitfullscreen: GleanCounter;
    htmldocumentWebkitfullscreenelement: GleanCounter;
    htmldocumentWebkitfullscreenenabled: GleanCounter;
    htmldocumentWebkithidden: GleanCounter;
    htmldocumentWebkitisfullscreen: GleanCounter;
    htmldocumentWebkitvisibilitystate: GleanCounter;
    htmldocumentXmlencoding: GleanCounter;
    htmldocumentXmlstandalone: GleanCounter;
    htmldocumentXmlversion: GleanCounter;
    htmlvideoelementRequestpictureinpicture: GleanCounter;
    innerHtmlFastPath: GleanCounter;
    innerHtmlFastPathRejected: GleanCounter;
    invalidTextDirectives: GleanCounter;
    jsDateparse: GleanCounter;
    jsDateparseImplDef: GleanCounter;
    jsIcStubOom: GleanCounter;
    jsIcStubTooLarge: GleanCounter;
    jsIsHtmlddaFuse: GleanCounter;
    jsLargeOomRecovered: GleanCounter;
    jsLargeOomReported: GleanCounter;
    jsLegacyLangSubtag: GleanCounter;
    jsOptimizeArraySpeciesFuse: GleanCounter;
    jsOptimizeGetIteratorFuse: GleanCounter;
    jsOptimizePromiseLookupFuse: GleanCounter;
    jsSmallOomRecovered: GleanCounter;
    jsSmallOomReported: GleanCounter;
    jsSuperCallInEvalInNestedClassComputedKey: GleanCounter;
    jsSuperCallInNestedClassComputedKey: GleanCounter;
    jsSuperCallInNestedClassHeritage: GleanCounter;
    jsWasm: GleanCounter;
    jsWasmLegacyExceptions: GleanCounter;
    locationAncestororiginsGetter: GleanCounter;
    locationAncestororiginsSetter: GleanCounter;
    mathMlused: GleanCounter;
    mediadevicesEnumeratedevices: GleanCounter;
    mediadevicesGetdisplaymedia: GleanCounter;
    mediadevicesGetusermedia: GleanCounter;
    midiaccessGranted: GleanCounter;
    mixedContentNotUpgradedAudioFailure: GleanCounter;
    mixedContentNotUpgradedAudioSuccess: GleanCounter;
    mixedContentNotUpgradedImageFailure: GleanCounter;
    mixedContentNotUpgradedImageSuccess: GleanCounter;
    mixedContentNotUpgradedVideoFailure: GleanCounter;
    mixedContentNotUpgradedVideoSuccess: GleanCounter;
    mixedContentUpgradedAudioFailure: GleanCounter;
    mixedContentUpgradedAudioSuccess: GleanCounter;
    mixedContentUpgradedImageFailure: GleanCounter;
    mixedContentUpgradedImageSuccess: GleanCounter;
    mixedContentUpgradedVideoFailure: GleanCounter;
    mixedContentUpgradedVideoSuccess: GleanCounter;
    mlsDeriveexporter: GleanCounter;
    mlsGeneratecredentialbasic: GleanCounter;
    mlsGeneratekeypackage: GleanCounter;
    mlsGeneratesignaturekeypair: GleanCounter;
    mlsGroupadd: GleanCounter;
    mlsGroupclose: GleanCounter;
    mlsGroupcreate: GleanCounter;
    mlsGroupjoin: GleanCounter;
    mlsGroupmembers: GleanCounter;
    mlsGroupproposeadd: GleanCounter;
    mlsGroupproposeremove: GleanCounter;
    mlsGroupremove: GleanCounter;
    mlsReceive: GleanCounter;
    mlsSend: GleanCounter;
    mlsStatedelete: GleanCounter;
    mlsStatedeletegroup: GleanCounter;
    navigateEventInterceptWithPrecommitHandler: GleanCounter;
    navigateeventDownloadrequestGetter: GleanCounter;
    navigateeventDownloadrequestSetter: GleanCounter;
    navigateeventFormdataGetter: GleanCounter;
    navigateeventFormdataSetter: GleanCounter;
    navigateeventHasuavisualtransitionGetter: GleanCounter;
    navigateeventHasuavisualtransitionSetter: GleanCounter;
    navigateeventIntercept: GleanCounter;
    navigateeventScroll: GleanCounter;
    navigateeventSourceelementGetter: GleanCounter;
    navigateeventSourceelementSetter: GleanCounter;
    navigationBack: GleanCounter;
    navigationEntries: GleanCounter;
    navigationForward: GleanCounter;
    navigationNavigate: GleanCounter;
    navigationOncurrententrychange: GleanCounter;
    navigationOnnavigate: GleanCounter;
    navigationOnnavigateerror: GleanCounter;
    navigationOnnavigatesuccess: GleanCounter;
    navigationReload: GleanCounter;
    navigationTraverseto: GleanCounter;
    navigationUpdatecurrententry: GleanCounter;
    navigationactivationEntryGetter: GleanCounter;
    navigationactivationEntrySetter: GleanCounter;
    navigationactivationFromGetter: GleanCounter;
    navigationactivationFromSetter: GleanCounter;
    navigationactivationNavigationtypeGetter: GleanCounter;
    navigationactivationNavigationtypeSetter: GleanCounter;
    navigationhistoryentryGetstate: GleanCounter;
    navigationprecommitcontrollerAddhandler: GleanCounter;
    navigationprecommitcontrollerRedirect: GleanCounter;
    navigationtransitionCommittedGetter: GleanCounter;
    navigationtransitionCommittedSetter: GleanCounter;
    navigationtransitionFinishedGetter: GleanCounter;
    navigationtransitionFinishedSetter: GleanCounter;
    navigationtransitionFromGetter: GleanCounter;
    navigationtransitionFromSetter: GleanCounter;
    navigationtransitionNavigationtypeGetter: GleanCounter;
    navigationtransitionNavigationtypeSetter: GleanCounter;
    navigationtransitionToGetter: GleanCounter;
    navigationtransitionToSetter: GleanCounter;
    navigatorMozgetusermedia: GleanCounter;
    navigatorRequestmidiaccess: GleanCounter;
    notificationoptionsActions: GleanCounter;
    notificationoptionsBadge: GleanCounter;
    notificationoptionsImage: GleanCounter;
    notificationoptionsNavigate: GleanCounter;
    notificationoptionsRenotify: GleanCounter;
    notificationoptionsRequireinteraction: GleanCounter;
    notificationoptionsTimestamp: GleanCounter;
    notificationoptionsVibrate: GleanCounter;
    ondommousescroll: GleanCounter;
    onmozmousepixelscroll: GleanCounter;
    percentageStrokeWidthInSvg: GleanCounter;
    percentageStrokeWidthInSvgtext: GleanCounter;
    permissionsPolicyHeader: GleanCounter;
    permissionsPolicyNonEmptyAllowAttribute: GleanCounter;
    privateBrowsingCachesDelete: GleanCounter;
    privateBrowsingCachesHas: GleanCounter;
    privateBrowsingCachesKeys: GleanCounter;
    privateBrowsingCachesMatch: GleanCounter;
    privateBrowsingCachesOpen: GleanCounter;
    privateBrowsingIdbfactoryDeleteDatabase: GleanCounter;
    privateBrowsingIdbfactoryOpen: GleanCounter;
    privateBrowsingNavigatorServiceWorker: GleanCounter;
    pushmanagerSubscribe: GleanCounter;
    pushsubscriptionUnsubscribe: GleanCounter;
    rangeCreatecontextualfragment: GleanCounter;
    reportingobserverConstructor: GleanCounter;
    requestedKeyboardLock: GleanCounter;
    requestedPointerLockUnadjustedMovement: GleanCounter;
    sanitizerConfigAttributes: GleanCounter;
    sanitizerConfigComments: GleanCounter;
    sanitizerConfigDataAttributes: GleanCounter;
    sanitizerConfigElementAttributes: GleanCounter;
    sanitizerConfigElementRemoveAttributes: GleanCounter;
    sanitizerConfigElements: GleanCounter;
    sanitizerConfigJavascriptUrls: GleanCounter;
    sanitizerConfigProcessingInstructions: GleanCounter;
    sanitizerConfigRemoveAttributes: GleanCounter;
    sanitizerConfigRemoveElements: GleanCounter;
    sanitizerConfigRemoveProcessingInstructions: GleanCounter;
    sanitizerConfigReplaceWithChildrenElements: GleanCounter;
    sanitizerConstructor: GleanCounter;
    sanitizerDefaultConfig: GleanCounter;
    sanitizerEmptyConfig: GleanCounter;
    sanitizerInvalidConfig: GleanCounter;
    sanitizerRemoveunsafe: GleanCounter;
    schedulerPosttask: GleanCounter;
    serialGetports: GleanCounter;
    serialRequestport: GleanCounter;
    serialportOpen: GleanCounter;
    shadowrootSethtml: GleanCounter;
    shadowrootSethtmlunsafe: GleanCounter;
    speculationRulesDocumentSource: GleanCounter;
    speculationRulesEagernessConservative: GleanCounter;
    speculationRulesEagernessEager: GleanCounter;
    speculationRulesEagernessImmediate: GleanCounter;
    speculationRulesEagernessModerate: GleanCounter;
    speculationRulesHeader: GleanCounter;
    speculationRulesListSource: GleanCounter;
    speculationRulesPrefetch: GleanCounter;
    speculationRulesScriptTag: GleanCounter;
    speculationRulesTag: GleanCounter;
    speechrecognitionAvailable: GleanCounter;
    speechrecognitionInstall: GleanCounter;
    speechrecognitionStart: GleanCounter;
    svgsvgelementCurrentscaleGetter: GleanCounter;
    svgsvgelementCurrentscaleSetter: GleanCounter;
    svgsvgelementGetelementbyid: GleanCounter;
    textDirectiveNotCreated: GleanCounter;
    textDirectivePages: GleanCounter;
    videodecoderConstructor: GleanCounter;
    videoencoderConstructor: GleanCounter;
    wakelockRequest: GleanCounter;
    webgpuRenderOutput: GleanCounter;
    webgpuRequestAdapter: GleanCounter;
    windowAbsoluteorientationsensor: GleanCounter;
    windowAccelerometer: GleanCounter;
    windowBackgroundfetchmanager: GleanCounter;
    windowBackgroundfetchrecord: GleanCounter;
    windowBackgroundfetchregistration: GleanCounter;
    windowBeforeinstallpromptevent: GleanCounter;
    windowBluetooth: GleanCounter;
    windowBluetoothcharacteristicproperties: GleanCounter;
    windowBluetoothdevice: GleanCounter;
    windowBluetoothremotegattcharacteristic: GleanCounter;
    windowBluetoothremotegattdescriptor: GleanCounter;
    windowBluetoothremotegattserver: GleanCounter;
    windowBluetoothremotegattservice: GleanCounter;
    windowBluetoothuuid: GleanCounter;
    windowCanvascapturemediastreamtrack: GleanCounter;
    windowChrome: GleanCounter;
    windowClipboarditem: GleanCounter;
    windowCssimagevalue: GleanCounter;
    windowCsskeywordvalue: GleanCounter;
    windowCssmathclamp: GleanCounter;
    windowCssmathinvert: GleanCounter;
    windowCssmathmax: GleanCounter;
    windowCssmathmin: GleanCounter;
    windowCssmathnegate: GleanCounter;
    windowCssmathproduct: GleanCounter;
    windowCssmathsum: GleanCounter;
    windowCssmathvalue: GleanCounter;
    windowCssmatrixcomponent: GleanCounter;
    windowCssnumericarray: GleanCounter;
    windowCssnumericvalue: GleanCounter;
    windowCssperspective: GleanCounter;
    windowCsspositionvalue: GleanCounter;
    windowCsspropertyrule: GleanCounter;
    windowCssrotate: GleanCounter;
    windowCssscale: GleanCounter;
    windowCssskew: GleanCounter;
    windowCssskewx: GleanCounter;
    windowCssskewy: GleanCounter;
    windowCssstylevalue: GleanCounter;
    windowCsstransformcomponent: GleanCounter;
    windowCsstransformvalue: GleanCounter;
    windowCsstranslate: GleanCounter;
    windowCssunitvalue: GleanCounter;
    windowCssunparsedvalue: GleanCounter;
    windowCssvariablereferencevalue: GleanCounter;
    windowDefaultstatus: GleanCounter;
    windowDevicemotioneventacceleration: GleanCounter;
    windowDevicemotioneventrotationrate: GleanCounter;
    windowDomerror: GleanCounter;
    windowEnterpictureinpictureevent: GleanCounter;
    windowExternal: GleanCounter;
    windowFederatedcredential: GleanCounter;
    windowGyroscope: GleanCounter;
    windowHtmlcontentelement: GleanCounter;
    windowHtmlshadowelement: GleanCounter;
    windowImagecapture: GleanCounter;
    windowInputdevicecapabilities: GleanCounter;
    windowInputdeviceinfo: GleanCounter;
    windowKeyboard: GleanCounter;
    windowKeyboardlayoutmap: GleanCounter;
    windowLinearaccelerationsensor: GleanCounter;
    windowMediasettingsrange: GleanCounter;
    windowNetworkinformation: GleanCounter;
    windowOffscreenbuffering: GleanCounter;
    windowOnbeforeinstallprompt: GleanCounter;
    windowOncancel: GleanCounter;
    windowOnmousewheel: GleanCounter;
    windowOnorientationchange: GleanCounter;
    windowOnsearch: GleanCounter;
    windowOnselectionchange: GleanCounter;
    windowOpenEmptyUrl: GleanCounter;
    windowOpendatabase: GleanCounter;
    windowOrientationGetter: GleanCounter;
    windowOrientationSetter: GleanCounter;
    windowOrientationsensor: GleanCounter;
    windowOverconstrainederror: GleanCounter;
    windowPasswordcredential: GleanCounter;
    windowPaymentaddress: GleanCounter;
    windowPaymentinstruments: GleanCounter;
    windowPaymentmanager: GleanCounter;
    windowPaymentmethodchangeevent: GleanCounter;
    windowPaymentrequest: GleanCounter;
    windowPaymentrequestupdateevent: GleanCounter;
    windowPaymentresponse: GleanCounter;
    windowPerformancelongtasktiming: GleanCounter;
    windowPhotocapabilities: GleanCounter;
    windowPictureinpictureevent: GleanCounter;
    windowPictureinpicturewindow: GleanCounter;
    windowPresentation: GleanCounter;
    windowPresentationavailability: GleanCounter;
    windowPresentationconnection: GleanCounter;
    windowPresentationconnectionavailableevent: GleanCounter;
    windowPresentationconnectioncloseevent: GleanCounter;
    windowPresentationconnectionlist: GleanCounter;
    windowPresentationreceiver: GleanCounter;
    windowPresentationrequest: GleanCounter;
    windowRelativeorientationsensor: GleanCounter;
    windowRemoteplayback: GleanCounter;
    windowRtcerror: GleanCounter;
    windowRtcerrorevent: GleanCounter;
    windowRtcicetransport: GleanCounter;
    windowRtcpeerconnectioniceerrorevent: GleanCounter;
    windowSensor: GleanCounter;
    windowSensorerrorevent: GleanCounter;
    windowSidebarGetter: GleanCounter;
    windowSidebarSetter: GleanCounter;
    windowSpeechrecognitionalternative: GleanCounter;
    windowSpeechrecognitionresult: GleanCounter;
    windowSpeechrecognitionresultlist: GleanCounter;
    windowStylemedia: GleanCounter;
    windowStylepropertymap: GleanCounter;
    windowStylepropertymapreadonly: GleanCounter;
    windowSvgdiscardelement: GleanCounter;
    windowSyncmanager: GleanCounter;
    windowTaskattributiontiming: GleanCounter;
    windowTextevent: GleanCounter;
    windowTouch: GleanCounter;
    windowTouchevent: GleanCounter;
    windowTouchlist: GleanCounter;
    windowUsb: GleanCounter;
    windowUsbalternateinterface: GleanCounter;
    windowUsbconfiguration: GleanCounter;
    windowUsbconnectionevent: GleanCounter;
    windowUsbdevice: GleanCounter;
    windowUsbendpoint: GleanCounter;
    windowUsbinterface: GleanCounter;
    windowUsbintransferresult: GleanCounter;
    windowUsbisochronousintransferpacket: GleanCounter;
    windowUsbisochronousintransferresult: GleanCounter;
    windowUsbisochronousouttransferpacket: GleanCounter;
    windowUsbisochronousouttransferresult: GleanCounter;
    windowUsbouttransferresult: GleanCounter;
    windowWakelocksentinel: GleanCounter;
    windowWebkitcancelanimationframe: GleanCounter;
    windowWebkitmediastream: GleanCounter;
    windowWebkitmutationobserver: GleanCounter;
    windowWebkitrequestanimationframe: GleanCounter;
    windowWebkitrequestfilesystem: GleanCounter;
    windowWebkitresolvelocalfilesystemurl: GleanCounter;
    windowWebkitrtcpeerconnection: GleanCounter;
    windowWebkitspeechgrammar: GleanCounter;
    windowWebkitspeechgrammarlist: GleanCounter;
    windowWebkitspeechrecognition: GleanCounter;
    windowWebkitspeechrecognitionerror: GleanCounter;
    windowWebkitspeechrecognitionevent: GleanCounter;
    windowWebkitstorageinfo: GleanCounter;
    wrFilterFallback: GleanCounter;
    xslstylesheet: GleanCounter;
    xsltprocessorConstructor: GleanCounter;
    youTubeFlashEmbed: GleanCounter;
  }

  useCounterPage: {
    akamaiForbidden: GleanCounter;
    akamaiUsed: GleanCounter;
    akamaiWafBlocked: GleanCounter;
    componentsShimResolved: GleanCounter;
    consoleAssert: GleanCounter;
    consoleClear: GleanCounter;
    consoleCount: GleanCounter;
    consoleCountreset: GleanCounter;
    consoleDebug: GleanCounter;
    consoleDir: GleanCounter;
    consoleDirxml: GleanCounter;
    consoleError: GleanCounter;
    consoleException: GleanCounter;
    consoleGroup: GleanCounter;
    consoleGroupcollapsed: GleanCounter;
    consoleGroupend: GleanCounter;
    consoleInfo: GleanCounter;
    consoleLog: GleanCounter;
    consoleProfile: GleanCounter;
    consoleProfileend: GleanCounter;
    consoleTable: GleanCounter;
    consoleTime: GleanCounter;
    consoleTimeend: GleanCounter;
    consoleTimelog: GleanCounter;
    consoleTimestamp: GleanCounter;
    consoleTrace: GleanCounter;
    consoleWarn: GleanCounter;
    cookiestoreDelete: GleanCounter;
    cookiestoreGet: GleanCounter;
    cookiestoreGetall: GleanCounter;
    cookiestoreSet: GleanCounter;
    customelementregistryDefine: GleanCounter;
    customizedBuiltin: GleanCounter;
    datatransferAddelement: GleanCounter;
    datatransferMozcleardataat: GleanCounter;
    datatransferMozcursorGetter: GleanCounter;
    datatransferMozcursorSetter: GleanCounter;
    datatransferMozgetdataat: GleanCounter;
    datatransferMozitemcountGetter: GleanCounter;
    datatransferMozitemcountSetter: GleanCounter;
    datatransferMozsetdataat: GleanCounter;
    datatransferMozsourcenodeGetter: GleanCounter;
    datatransferMozsourcenodeSetter: GleanCounter;
    datatransferMoztypesat: GleanCounter;
    datatransferMozusercancelledGetter: GleanCounter;
    datatransferMozusercancelledSetter: GleanCounter;
    documentExecCommandContentReadOnly: GleanCounter;
    documentMozsetimageelement: GleanCounter;
    documentOpen: GleanCounter;
    documentParsehtml: GleanCounter;
    documentParsehtmlunsafe: GleanCounter;
    documentQueryCommandStateOrValueContentReadOnly: GleanCounter;
    documentQueryCommandStateOrValueInsertBrOnReturn: GleanCounter;
    documentQueryCommandSupportedOrEnabledContentReadOnly: GleanCounter;
    documentQueryCommandSupportedOrEnabledInsertBrOnReturn: GleanCounter;
    domparserFastPath: GleanCounter;
    domparserFastPathRejected: GleanCounter;
    domparserParsefromstring: GleanCounter;
    editContextCanvas: GleanCounter;
    editcontextConstructor: GleanCounter;
    elementAttachshadow: GleanCounter;
    elementReleasecapture: GleanCounter;
    elementReleasepointercapture: GleanCounter;
    elementRequestfullscreen: GleanCounter;
    elementRequestpointerlock: GleanCounter;
    elementSetcapture: GleanCounter;
    elementSethtml: GleanCounter;
    elementSethtmlunsafe: GleanCounter;
    elementSetpointercapture: GleanCounter;
    enumerateDevicesInsec: GleanCounter;
    enumerateDevicesUnfocused: GleanCounter;
    feBlend: GleanCounter;
    feColorMatrix: GleanCounter;
    feComponentTransfer: GleanCounter;
    feComposite: GleanCounter;
    feConvolveMatrix: GleanCounter;
    feDiffuseLighting: GleanCounter;
    feDisplacementMap: GleanCounter;
    feFlood: GleanCounter;
    feGaussianBlur: GleanCounter;
    feImage: GleanCounter;
    feMerge: GleanCounter;
    feMorphology: GleanCounter;
    feOffset: GleanCounter;
    feSpecularLighting: GleanCounter;
    feTile: GleanCounter;
    feTurbulence: GleanCounter;
    fileSystemFileHandleMove: GleanCounter;
    fileSystemHandleMoveStringifiedObject: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandle: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandleUsvstring: GleanCounter;
    filesystemhandleMoveUsvstring: GleanCounter;
    getUserMediaInsec: GleanCounter;
    getUserMediaUnfocused: GleanCounter;
    gridAutoFlowInitialValueChange: GleanCounter;
    htmldialogelementShow: GleanCounter;
    htmldocumentCaretrangefrompoint: GleanCounter;
    htmldocumentExitpictureinpicture: GleanCounter;
    htmldocumentFeaturepolicy: GleanCounter;
    htmldocumentNamedGetterHit: GleanCounter;
    htmldocumentOnbeforecopy: GleanCounter;
    htmldocumentOnbeforecut: GleanCounter;
    htmldocumentOnbeforepaste: GleanCounter;
    htmldocumentOncancel: GleanCounter;
    htmldocumentOnfreeze: GleanCounter;
    htmldocumentOnmousewheel: GleanCounter;
    htmldocumentOnresume: GleanCounter;
    htmldocumentOnsearch: GleanCounter;
    htmldocumentOnwebkitfullscreenchange: GleanCounter;
    htmldocumentOnwebkitfullscreenerror: GleanCounter;
    htmldocumentPictureinpictureelement: GleanCounter;
    htmldocumentPictureinpictureenabled: GleanCounter;
    htmldocumentRegisterelement: GleanCounter;
    htmldocumentWasdiscarded: GleanCounter;
    htmldocumentWebkitcancelfullscreen: GleanCounter;
    htmldocumentWebkitcurrentfullscreenelement: GleanCounter;
    htmldocumentWebkitexitfullscreen: GleanCounter;
    htmldocumentWebkitfullscreenelement: GleanCounter;
    htmldocumentWebkitfullscreenenabled: GleanCounter;
    htmldocumentWebkithidden: GleanCounter;
    htmldocumentWebkitisfullscreen: GleanCounter;
    htmldocumentWebkitvisibilitystate: GleanCounter;
    htmldocumentXmlencoding: GleanCounter;
    htmldocumentXmlstandalone: GleanCounter;
    htmldocumentXmlversion: GleanCounter;
    htmlvideoelementRequestpictureinpicture: GleanCounter;
    innerHtmlFastPath: GleanCounter;
    innerHtmlFastPathRejected: GleanCounter;
    invalidTextDirectives: GleanCounter;
    jsDateparse: GleanCounter;
    jsDateparseImplDef: GleanCounter;
    jsIcStubOom: GleanCounter;
    jsIcStubTooLarge: GleanCounter;
    jsIsHtmlddaFuse: GleanCounter;
    jsLargeOomRecovered: GleanCounter;
    jsLargeOomReported: GleanCounter;
    jsLegacyLangSubtag: GleanCounter;
    jsOptimizeArraySpeciesFuse: GleanCounter;
    jsOptimizeGetIteratorFuse: GleanCounter;
    jsOptimizePromiseLookupFuse: GleanCounter;
    jsSmallOomRecovered: GleanCounter;
    jsSmallOomReported: GleanCounter;
    jsSuperCallInEvalInNestedClassComputedKey: GleanCounter;
    jsSuperCallInNestedClassComputedKey: GleanCounter;
    jsSuperCallInNestedClassHeritage: GleanCounter;
    jsWasm: GleanCounter;
    jsWasmLegacyExceptions: GleanCounter;
    locationAncestororiginsGetter: GleanCounter;
    locationAncestororiginsSetter: GleanCounter;
    mathMlused: GleanCounter;
    mediadevicesEnumeratedevices: GleanCounter;
    mediadevicesGetdisplaymedia: GleanCounter;
    mediadevicesGetusermedia: GleanCounter;
    midiaccessGranted: GleanCounter;
    mixedContentNotUpgradedAudioFailure: GleanCounter;
    mixedContentNotUpgradedAudioSuccess: GleanCounter;
    mixedContentNotUpgradedImageFailure: GleanCounter;
    mixedContentNotUpgradedImageSuccess: GleanCounter;
    mixedContentNotUpgradedVideoFailure: GleanCounter;
    mixedContentNotUpgradedVideoSuccess: GleanCounter;
    mixedContentUpgradedAudioFailure: GleanCounter;
    mixedContentUpgradedAudioSuccess: GleanCounter;
    mixedContentUpgradedImageFailure: GleanCounter;
    mixedContentUpgradedImageSuccess: GleanCounter;
    mixedContentUpgradedVideoFailure: GleanCounter;
    mixedContentUpgradedVideoSuccess: GleanCounter;
    mlsDeriveexporter: GleanCounter;
    mlsGeneratecredentialbasic: GleanCounter;
    mlsGeneratekeypackage: GleanCounter;
    mlsGeneratesignaturekeypair: GleanCounter;
    mlsGroupadd: GleanCounter;
    mlsGroupclose: GleanCounter;
    mlsGroupcreate: GleanCounter;
    mlsGroupjoin: GleanCounter;
    mlsGroupmembers: GleanCounter;
    mlsGroupproposeadd: GleanCounter;
    mlsGroupproposeremove: GleanCounter;
    mlsGroupremove: GleanCounter;
    mlsReceive: GleanCounter;
    mlsSend: GleanCounter;
    mlsStatedelete: GleanCounter;
    mlsStatedeletegroup: GleanCounter;
    navigateEventInterceptWithPrecommitHandler: GleanCounter;
    navigateeventDownloadrequestGetter: GleanCounter;
    navigateeventDownloadrequestSetter: GleanCounter;
    navigateeventFormdataGetter: GleanCounter;
    navigateeventFormdataSetter: GleanCounter;
    navigateeventHasuavisualtransitionGetter: GleanCounter;
    navigateeventHasuavisualtransitionSetter: GleanCounter;
    navigateeventIntercept: GleanCounter;
    navigateeventScroll: GleanCounter;
    navigateeventSourceelementGetter: GleanCounter;
    navigateeventSourceelementSetter: GleanCounter;
    navigationBack: GleanCounter;
    navigationEntries: GleanCounter;
    navigationForward: GleanCounter;
    navigationNavigate: GleanCounter;
    navigationOncurrententrychange: GleanCounter;
    navigationOnnavigate: GleanCounter;
    navigationOnnavigateerror: GleanCounter;
    navigationOnnavigatesuccess: GleanCounter;
    navigationReload: GleanCounter;
    navigationTraverseto: GleanCounter;
    navigationUpdatecurrententry: GleanCounter;
    navigationactivationEntryGetter: GleanCounter;
    navigationactivationEntrySetter: GleanCounter;
    navigationactivationFromGetter: GleanCounter;
    navigationactivationFromSetter: GleanCounter;
    navigationactivationNavigationtypeGetter: GleanCounter;
    navigationactivationNavigationtypeSetter: GleanCounter;
    navigationhistoryentryGetstate: GleanCounter;
    navigationprecommitcontrollerAddhandler: GleanCounter;
    navigationprecommitcontrollerRedirect: GleanCounter;
    navigationtransitionCommittedGetter: GleanCounter;
    navigationtransitionCommittedSetter: GleanCounter;
    navigationtransitionFinishedGetter: GleanCounter;
    navigationtransitionFinishedSetter: GleanCounter;
    navigationtransitionFromGetter: GleanCounter;
    navigationtransitionFromSetter: GleanCounter;
    navigationtransitionNavigationtypeGetter: GleanCounter;
    navigationtransitionNavigationtypeSetter: GleanCounter;
    navigationtransitionToGetter: GleanCounter;
    navigationtransitionToSetter: GleanCounter;
    navigatorMozgetusermedia: GleanCounter;
    navigatorRequestmidiaccess: GleanCounter;
    notificationoptionsActions: GleanCounter;
    notificationoptionsBadge: GleanCounter;
    notificationoptionsImage: GleanCounter;
    notificationoptionsNavigate: GleanCounter;
    notificationoptionsRenotify: GleanCounter;
    notificationoptionsRequireinteraction: GleanCounter;
    notificationoptionsTimestamp: GleanCounter;
    notificationoptionsVibrate: GleanCounter;
    ondommousescroll: GleanCounter;
    onmozmousepixelscroll: GleanCounter;
    percentageStrokeWidthInSvg: GleanCounter;
    percentageStrokeWidthInSvgtext: GleanCounter;
    permissionsPolicyHeader: GleanCounter;
    permissionsPolicyNonEmptyAllowAttribute: GleanCounter;
    privateBrowsingCachesDelete: GleanCounter;
    privateBrowsingCachesHas: GleanCounter;
    privateBrowsingCachesKeys: GleanCounter;
    privateBrowsingCachesMatch: GleanCounter;
    privateBrowsingCachesOpen: GleanCounter;
    privateBrowsingIdbfactoryDeleteDatabase: GleanCounter;
    privateBrowsingIdbfactoryOpen: GleanCounter;
    privateBrowsingNavigatorServiceWorker: GleanCounter;
    pushmanagerSubscribe: GleanCounter;
    pushsubscriptionUnsubscribe: GleanCounter;
    rangeCreatecontextualfragment: GleanCounter;
    reportingobserverConstructor: GleanCounter;
    requestedKeyboardLock: GleanCounter;
    requestedPointerLockUnadjustedMovement: GleanCounter;
    sanitizerConfigAttributes: GleanCounter;
    sanitizerConfigComments: GleanCounter;
    sanitizerConfigDataAttributes: GleanCounter;
    sanitizerConfigElementAttributes: GleanCounter;
    sanitizerConfigElementRemoveAttributes: GleanCounter;
    sanitizerConfigElements: GleanCounter;
    sanitizerConfigJavascriptUrls: GleanCounter;
    sanitizerConfigProcessingInstructions: GleanCounter;
    sanitizerConfigRemoveAttributes: GleanCounter;
    sanitizerConfigRemoveElements: GleanCounter;
    sanitizerConfigRemoveProcessingInstructions: GleanCounter;
    sanitizerConfigReplaceWithChildrenElements: GleanCounter;
    sanitizerConstructor: GleanCounter;
    sanitizerDefaultConfig: GleanCounter;
    sanitizerEmptyConfig: GleanCounter;
    sanitizerInvalidConfig: GleanCounter;
    sanitizerRemoveunsafe: GleanCounter;
    schedulerPosttask: GleanCounter;
    serialGetports: GleanCounter;
    serialRequestport: GleanCounter;
    serialportOpen: GleanCounter;
    shadowrootSethtml: GleanCounter;
    shadowrootSethtmlunsafe: GleanCounter;
    speculationRulesDocumentSource: GleanCounter;
    speculationRulesEagernessConservative: GleanCounter;
    speculationRulesEagernessEager: GleanCounter;
    speculationRulesEagernessImmediate: GleanCounter;
    speculationRulesEagernessModerate: GleanCounter;
    speculationRulesHeader: GleanCounter;
    speculationRulesListSource: GleanCounter;
    speculationRulesPrefetch: GleanCounter;
    speculationRulesScriptTag: GleanCounter;
    speculationRulesTag: GleanCounter;
    speechrecognitionAvailable: GleanCounter;
    speechrecognitionInstall: GleanCounter;
    speechrecognitionStart: GleanCounter;
    svgsvgelementCurrentscaleGetter: GleanCounter;
    svgsvgelementCurrentscaleSetter: GleanCounter;
    svgsvgelementGetelementbyid: GleanCounter;
    textDirectiveNotCreated: GleanCounter;
    textDirectivePages: GleanCounter;
    videodecoderConstructor: GleanCounter;
    videoencoderConstructor: GleanCounter;
    wakelockRequest: GleanCounter;
    webgpuRenderOutput: GleanCounter;
    webgpuRequestAdapter: GleanCounter;
    windowAbsoluteorientationsensor: GleanCounter;
    windowAccelerometer: GleanCounter;
    windowBackgroundfetchmanager: GleanCounter;
    windowBackgroundfetchrecord: GleanCounter;
    windowBackgroundfetchregistration: GleanCounter;
    windowBeforeinstallpromptevent: GleanCounter;
    windowBluetooth: GleanCounter;
    windowBluetoothcharacteristicproperties: GleanCounter;
    windowBluetoothdevice: GleanCounter;
    windowBluetoothremotegattcharacteristic: GleanCounter;
    windowBluetoothremotegattdescriptor: GleanCounter;
    windowBluetoothremotegattserver: GleanCounter;
    windowBluetoothremotegattservice: GleanCounter;
    windowBluetoothuuid: GleanCounter;
    windowCanvascapturemediastreamtrack: GleanCounter;
    windowChrome: GleanCounter;
    windowClipboarditem: GleanCounter;
    windowCssimagevalue: GleanCounter;
    windowCsskeywordvalue: GleanCounter;
    windowCssmathclamp: GleanCounter;
    windowCssmathinvert: GleanCounter;
    windowCssmathmax: GleanCounter;
    windowCssmathmin: GleanCounter;
    windowCssmathnegate: GleanCounter;
    windowCssmathproduct: GleanCounter;
    windowCssmathsum: GleanCounter;
    windowCssmathvalue: GleanCounter;
    windowCssmatrixcomponent: GleanCounter;
    windowCssnumericarray: GleanCounter;
    windowCssnumericvalue: GleanCounter;
    windowCssperspective: GleanCounter;
    windowCsspositionvalue: GleanCounter;
    windowCsspropertyrule: GleanCounter;
    windowCssrotate: GleanCounter;
    windowCssscale: GleanCounter;
    windowCssskew: GleanCounter;
    windowCssskewx: GleanCounter;
    windowCssskewy: GleanCounter;
    windowCssstylevalue: GleanCounter;
    windowCsstransformcomponent: GleanCounter;
    windowCsstransformvalue: GleanCounter;
    windowCsstranslate: GleanCounter;
    windowCssunitvalue: GleanCounter;
    windowCssunparsedvalue: GleanCounter;
    windowCssvariablereferencevalue: GleanCounter;
    windowDefaultstatus: GleanCounter;
    windowDevicemotioneventacceleration: GleanCounter;
    windowDevicemotioneventrotationrate: GleanCounter;
    windowDomerror: GleanCounter;
    windowEnterpictureinpictureevent: GleanCounter;
    windowExternal: GleanCounter;
    windowFederatedcredential: GleanCounter;
    windowGyroscope: GleanCounter;
    windowHtmlcontentelement: GleanCounter;
    windowHtmlshadowelement: GleanCounter;
    windowImagecapture: GleanCounter;
    windowInputdevicecapabilities: GleanCounter;
    windowInputdeviceinfo: GleanCounter;
    windowKeyboard: GleanCounter;
    windowKeyboardlayoutmap: GleanCounter;
    windowLinearaccelerationsensor: GleanCounter;
    windowMediasettingsrange: GleanCounter;
    windowNetworkinformation: GleanCounter;
    windowOffscreenbuffering: GleanCounter;
    windowOnbeforeinstallprompt: GleanCounter;
    windowOncancel: GleanCounter;
    windowOnmousewheel: GleanCounter;
    windowOnorientationchange: GleanCounter;
    windowOnsearch: GleanCounter;
    windowOnselectionchange: GleanCounter;
    windowOpenEmptyUrl: GleanCounter;
    windowOpendatabase: GleanCounter;
    windowOrientationGetter: GleanCounter;
    windowOrientationSetter: GleanCounter;
    windowOrientationsensor: GleanCounter;
    windowOverconstrainederror: GleanCounter;
    windowPasswordcredential: GleanCounter;
    windowPaymentaddress: GleanCounter;
    windowPaymentinstruments: GleanCounter;
    windowPaymentmanager: GleanCounter;
    windowPaymentmethodchangeevent: GleanCounter;
    windowPaymentrequest: GleanCounter;
    windowPaymentrequestupdateevent: GleanCounter;
    windowPaymentresponse: GleanCounter;
    windowPerformancelongtasktiming: GleanCounter;
    windowPhotocapabilities: GleanCounter;
    windowPictureinpictureevent: GleanCounter;
    windowPictureinpicturewindow: GleanCounter;
    windowPresentation: GleanCounter;
    windowPresentationavailability: GleanCounter;
    windowPresentationconnection: GleanCounter;
    windowPresentationconnectionavailableevent: GleanCounter;
    windowPresentationconnectioncloseevent: GleanCounter;
    windowPresentationconnectionlist: GleanCounter;
    windowPresentationreceiver: GleanCounter;
    windowPresentationrequest: GleanCounter;
    windowRelativeorientationsensor: GleanCounter;
    windowRemoteplayback: GleanCounter;
    windowRtcerror: GleanCounter;
    windowRtcerrorevent: GleanCounter;
    windowRtcicetransport: GleanCounter;
    windowRtcpeerconnectioniceerrorevent: GleanCounter;
    windowSensor: GleanCounter;
    windowSensorerrorevent: GleanCounter;
    windowSidebarGetter: GleanCounter;
    windowSidebarSetter: GleanCounter;
    windowSpeechrecognitionalternative: GleanCounter;
    windowSpeechrecognitionresult: GleanCounter;
    windowSpeechrecognitionresultlist: GleanCounter;
    windowStylemedia: GleanCounter;
    windowStylepropertymap: GleanCounter;
    windowStylepropertymapreadonly: GleanCounter;
    windowSvgdiscardelement: GleanCounter;
    windowSyncmanager: GleanCounter;
    windowTaskattributiontiming: GleanCounter;
    windowTextevent: GleanCounter;
    windowTouch: GleanCounter;
    windowTouchevent: GleanCounter;
    windowTouchlist: GleanCounter;
    windowUsb: GleanCounter;
    windowUsbalternateinterface: GleanCounter;
    windowUsbconfiguration: GleanCounter;
    windowUsbconnectionevent: GleanCounter;
    windowUsbdevice: GleanCounter;
    windowUsbendpoint: GleanCounter;
    windowUsbinterface: GleanCounter;
    windowUsbintransferresult: GleanCounter;
    windowUsbisochronousintransferpacket: GleanCounter;
    windowUsbisochronousintransferresult: GleanCounter;
    windowUsbisochronousouttransferpacket: GleanCounter;
    windowUsbisochronousouttransferresult: GleanCounter;
    windowUsbouttransferresult: GleanCounter;
    windowWakelocksentinel: GleanCounter;
    windowWebkitcancelanimationframe: GleanCounter;
    windowWebkitmediastream: GleanCounter;
    windowWebkitmutationobserver: GleanCounter;
    windowWebkitrequestanimationframe: GleanCounter;
    windowWebkitrequestfilesystem: GleanCounter;
    windowWebkitresolvelocalfilesystemurl: GleanCounter;
    windowWebkitrtcpeerconnection: GleanCounter;
    windowWebkitspeechgrammar: GleanCounter;
    windowWebkitspeechgrammarlist: GleanCounter;
    windowWebkitspeechrecognition: GleanCounter;
    windowWebkitspeechrecognitionerror: GleanCounter;
    windowWebkitspeechrecognitionevent: GleanCounter;
    windowWebkitstorageinfo: GleanCounter;
    wrFilterFallback: GleanCounter;
    xslstylesheet: GleanCounter;
    xsltprocessorConstructor: GleanCounter;
    youTubeFlashEmbed: GleanCounter;
  }

  useCounterWorkerDedicated: {
    consoleAssert: GleanCounter;
    consoleClear: GleanCounter;
    consoleCount: GleanCounter;
    consoleCountreset: GleanCounter;
    consoleDebug: GleanCounter;
    consoleDir: GleanCounter;
    consoleDirxml: GleanCounter;
    consoleError: GleanCounter;
    consoleException: GleanCounter;
    consoleGroup: GleanCounter;
    consoleGroupcollapsed: GleanCounter;
    consoleGroupend: GleanCounter;
    consoleInfo: GleanCounter;
    consoleLog: GleanCounter;
    consoleProfile: GleanCounter;
    consoleProfileend: GleanCounter;
    consoleTable: GleanCounter;
    consoleTime: GleanCounter;
    consoleTimeend: GleanCounter;
    consoleTimelog: GleanCounter;
    consoleTimestamp: GleanCounter;
    consoleTrace: GleanCounter;
    consoleWarn: GleanCounter;
    cookiestoreDelete: GleanCounter;
    cookiestoreGet: GleanCounter;
    cookiestoreGetall: GleanCounter;
    cookiestoreSet: GleanCounter;
    fileSystemFileHandleMove: GleanCounter;
    fileSystemHandleMoveStringifiedObject: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandle: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandleUsvstring: GleanCounter;
    filesystemhandleMoveUsvstring: GleanCounter;
    mlsDeriveexporter: GleanCounter;
    mlsGeneratecredentialbasic: GleanCounter;
    mlsGeneratekeypackage: GleanCounter;
    mlsGeneratesignaturekeypair: GleanCounter;
    mlsGroupadd: GleanCounter;
    mlsGroupclose: GleanCounter;
    mlsGroupcreate: GleanCounter;
    mlsGroupjoin: GleanCounter;
    mlsGroupmembers: GleanCounter;
    mlsGroupproposeadd: GleanCounter;
    mlsGroupproposeremove: GleanCounter;
    mlsGroupremove: GleanCounter;
    mlsReceive: GleanCounter;
    mlsSend: GleanCounter;
    mlsStatedelete: GleanCounter;
    mlsStatedeletegroup: GleanCounter;
    notificationoptionsActions: GleanCounter;
    notificationoptionsBadge: GleanCounter;
    notificationoptionsImage: GleanCounter;
    notificationoptionsNavigate: GleanCounter;
    notificationoptionsRenotify: GleanCounter;
    notificationoptionsRequireinteraction: GleanCounter;
    notificationoptionsTimestamp: GleanCounter;
    notificationoptionsVibrate: GleanCounter;
    privateBrowsingCachesDelete: GleanCounter;
    privateBrowsingCachesHas: GleanCounter;
    privateBrowsingCachesKeys: GleanCounter;
    privateBrowsingCachesMatch: GleanCounter;
    privateBrowsingCachesOpen: GleanCounter;
    privateBrowsingIdbfactoryDeleteDatabase: GleanCounter;
    privateBrowsingIdbfactoryOpen: GleanCounter;
    pushmanagerSubscribe: GleanCounter;
    pushsubscriptionUnsubscribe: GleanCounter;
    reportingobserverConstructor: GleanCounter;
    schedulerPosttask: GleanCounter;
    serialGetports: GleanCounter;
    serialportOpen: GleanCounter;
    videodecoderConstructor: GleanCounter;
    videoencoderConstructor: GleanCounter;
    webgpuRequestAdapter: GleanCounter;
  }

  useCounterWorkerService: {
    consoleAssert: GleanCounter;
    consoleClear: GleanCounter;
    consoleCount: GleanCounter;
    consoleCountreset: GleanCounter;
    consoleDebug: GleanCounter;
    consoleDir: GleanCounter;
    consoleDirxml: GleanCounter;
    consoleError: GleanCounter;
    consoleException: GleanCounter;
    consoleGroup: GleanCounter;
    consoleGroupcollapsed: GleanCounter;
    consoleGroupend: GleanCounter;
    consoleInfo: GleanCounter;
    consoleLog: GleanCounter;
    consoleProfile: GleanCounter;
    consoleProfileend: GleanCounter;
    consoleTable: GleanCounter;
    consoleTime: GleanCounter;
    consoleTimeend: GleanCounter;
    consoleTimelog: GleanCounter;
    consoleTimestamp: GleanCounter;
    consoleTrace: GleanCounter;
    consoleWarn: GleanCounter;
    cookiestoreDelete: GleanCounter;
    cookiestoreGet: GleanCounter;
    cookiestoreGetall: GleanCounter;
    cookiestoreSet: GleanCounter;
    fileSystemFileHandleMove: GleanCounter;
    fileSystemHandleMoveStringifiedObject: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandle: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandleUsvstring: GleanCounter;
    filesystemhandleMoveUsvstring: GleanCounter;
    mlsDeriveexporter: GleanCounter;
    mlsGeneratecredentialbasic: GleanCounter;
    mlsGeneratekeypackage: GleanCounter;
    mlsGeneratesignaturekeypair: GleanCounter;
    mlsGroupadd: GleanCounter;
    mlsGroupclose: GleanCounter;
    mlsGroupcreate: GleanCounter;
    mlsGroupjoin: GleanCounter;
    mlsGroupmembers: GleanCounter;
    mlsGroupproposeadd: GleanCounter;
    mlsGroupproposeremove: GleanCounter;
    mlsGroupremove: GleanCounter;
    mlsReceive: GleanCounter;
    mlsSend: GleanCounter;
    mlsStatedelete: GleanCounter;
    mlsStatedeletegroup: GleanCounter;
    notificationoptionsActions: GleanCounter;
    notificationoptionsBadge: GleanCounter;
    notificationoptionsImage: GleanCounter;
    notificationoptionsNavigate: GleanCounter;
    notificationoptionsRenotify: GleanCounter;
    notificationoptionsRequireinteraction: GleanCounter;
    notificationoptionsTimestamp: GleanCounter;
    notificationoptionsVibrate: GleanCounter;
    privateBrowsingCachesDelete: GleanCounter;
    privateBrowsingCachesHas: GleanCounter;
    privateBrowsingCachesKeys: GleanCounter;
    privateBrowsingCachesMatch: GleanCounter;
    privateBrowsingCachesOpen: GleanCounter;
    privateBrowsingIdbfactoryDeleteDatabase: GleanCounter;
    privateBrowsingIdbfactoryOpen: GleanCounter;
    pushmanagerSubscribe: GleanCounter;
    pushsubscriptionUnsubscribe: GleanCounter;
    reportingobserverConstructor: GleanCounter;
    schedulerPosttask: GleanCounter;
    serialGetports: GleanCounter;
    serialportOpen: GleanCounter;
    videodecoderConstructor: GleanCounter;
    videoencoderConstructor: GleanCounter;
    webgpuRequestAdapter: GleanCounter;
  }

  useCounterWorkerShared: {
    consoleAssert: GleanCounter;
    consoleClear: GleanCounter;
    consoleCount: GleanCounter;
    consoleCountreset: GleanCounter;
    consoleDebug: GleanCounter;
    consoleDir: GleanCounter;
    consoleDirxml: GleanCounter;
    consoleError: GleanCounter;
    consoleException: GleanCounter;
    consoleGroup: GleanCounter;
    consoleGroupcollapsed: GleanCounter;
    consoleGroupend: GleanCounter;
    consoleInfo: GleanCounter;
    consoleLog: GleanCounter;
    consoleProfile: GleanCounter;
    consoleProfileend: GleanCounter;
    consoleTable: GleanCounter;
    consoleTime: GleanCounter;
    consoleTimeend: GleanCounter;
    consoleTimelog: GleanCounter;
    consoleTimestamp: GleanCounter;
    consoleTrace: GleanCounter;
    consoleWarn: GleanCounter;
    cookiestoreDelete: GleanCounter;
    cookiestoreGet: GleanCounter;
    cookiestoreGetall: GleanCounter;
    cookiestoreSet: GleanCounter;
    fileSystemFileHandleMove: GleanCounter;
    fileSystemHandleMoveStringifiedObject: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandle: GleanCounter;
    filesystemhandleMoveFilesystemdirectoryhandleUsvstring: GleanCounter;
    filesystemhandleMoveUsvstring: GleanCounter;
    mlsDeriveexporter: GleanCounter;
    mlsGeneratecredentialbasic: GleanCounter;
    mlsGeneratekeypackage: GleanCounter;
    mlsGeneratesignaturekeypair: GleanCounter;
    mlsGroupadd: GleanCounter;
    mlsGroupclose: GleanCounter;
    mlsGroupcreate: GleanCounter;
    mlsGroupjoin: GleanCounter;
    mlsGroupmembers: GleanCounter;
    mlsGroupproposeadd: GleanCounter;
    mlsGroupproposeremove: GleanCounter;
    mlsGroupremove: GleanCounter;
    mlsReceive: GleanCounter;
    mlsSend: GleanCounter;
    mlsStatedelete: GleanCounter;
    mlsStatedeletegroup: GleanCounter;
    notificationoptionsActions: GleanCounter;
    notificationoptionsBadge: GleanCounter;
    notificationoptionsImage: GleanCounter;
    notificationoptionsNavigate: GleanCounter;
    notificationoptionsRenotify: GleanCounter;
    notificationoptionsRequireinteraction: GleanCounter;
    notificationoptionsTimestamp: GleanCounter;
    notificationoptionsVibrate: GleanCounter;
    privateBrowsingCachesDelete: GleanCounter;
    privateBrowsingCachesHas: GleanCounter;
    privateBrowsingCachesKeys: GleanCounter;
    privateBrowsingCachesMatch: GleanCounter;
    privateBrowsingCachesOpen: GleanCounter;
    privateBrowsingIdbfactoryDeleteDatabase: GleanCounter;
    privateBrowsingIdbfactoryOpen: GleanCounter;
    pushmanagerSubscribe: GleanCounter;
    pushsubscriptionUnsubscribe: GleanCounter;
    reportingobserverConstructor: GleanCounter;
    schedulerPosttask: GleanCounter;
    serialGetports: GleanCounter;
    serialportOpen: GleanCounter;
    videodecoderConstructor: GleanCounter;
    videoencoderConstructor: GleanCounter;
    webgpuRequestAdapter: GleanCounter;
  }

  cache: {
    schemaInitError: Record<"future_version"|"other", GleanCounter>;
  }

  canvas: {
    used2d: Record<"false"|"true", GleanCounter>;
    webgl2Success: Record<"false"|"true", GleanCounter>;
    webglAcclFailureId: Record<string, GleanCounter>;
    webglFailureId: Record<string, GleanCounter>;
    webglSuccess: Record<"false"|"true", GleanCounter>;
    webglUsed: Record<"false"|"true", GleanCounter>;
  }

  geolocation: {
    accuracy: GleanCustomDistribution;
    fallback: Record<"none"|"on_error"|"on_timeout", GleanCounter>;
    geoclueErrorCode: Record<string, GleanCounter>;
    geolocationCacheHit: Record<"NetworkGeolocationProvider"|"nsGeolocationRequest", GleanCounter>;
    geolocationService: Record<"geoclue"|"network_ip"|"network_wifi_and_ip"|"system", GleanCounter>;
    linuxPortalError: Record<"cant_read_response"|"empty_response", GleanCounter>;
    linuxProvider: Record<"geoclue"|"none"|"portal", GleanBoolean>;
    macosErrorCode: Record<string, GleanCounter>;
    networkFailures: Record<"network_ip"|"network_wifi_and_ip", GleanCounter>;
    networkLinkChange: Record<"changed"|"down"|"unknown"|"up", GleanCounter>;
    networkProvider: Record<"beacondb"|"google"|"other"|"unknown", GleanCounter>;
    persistedCache: Record<"absent"|"adopted"|"rejected"|"superseded", GleanCounter>;
    requestActivation: Record<"full_activated"|"has_been_activated"|"none", GleanCounter>;
    requestResult: Record<"permission_denied"|"position_unavailable"|"success"|"timeout", GleanCounter>;
    windowsFailure: GleanDualLabeledCounter;
  }

  idbMaintenance: {
    fallbackFullrestoreMetadata: GleanCounter;
    metadataRestored: GleanCounter;
    unknownMetadata: GleanCounter;
  }

  localstorageDatabase: {
    finalFlushDataLoss: GleanCounter;
    newObjectSetupTime: GleanTimingDistribution;
    requestAllowToCloseResponseTime: GleanTimingDistribution;
  }

  localstorageRequest: {
    prepareDatastoreProcessingTime: GleanTimingDistribution;
    recvCancelCounter: GleanCounter;
    sendCancelCounter: GleanCounter;
  }

  mediadrm: {
    decryption: Record<"has_hardware_clearlead"|"has_hardware_decryption"|"has_software_clearlead"|"has_wmf", GleanBoolean>;
    emePlayback: GleanEventWithExtras<{ key_system?: string, played_time?: string|number, resolution?: string, video_codec?: string }>;
  }

  hls: {
    canplayRequested: GleanCounter;
    canplaySupported: GleanCounter;
    mediaLoad: GleanEventWithExtras<{ media_content_type?: string }>;
  }

  gmp: {
    updateXmlFetchResult: Record<"content_sig_abort"|"content_sig_failed"|"content_sig_invalid"|"content_sig_missing_data"|"content_sig_net_request_error"|"content_sig_net_timeout"|"content_sig_success"|"content_sig_unknown_error"|"content_sig_xml_parse_error", GleanCounter>;
  }

  media: {
    audiblePlayTimePercent: Record<string, GleanCustomDistribution>;
    backgroundAudioPlayback: GleanEventNoExtras;
    captureStreamUsage: Record<"AudioSourceNodeCaptured"|"CaptureStream"|"MozAudioCaptured"|"MozCaptureStream"|"MozCaptureStreamUntilEnded"|"WindowAudioCaptured", GleanCounter>;
    codecUsed: Record<string, GleanCounter>;
    elementInPageCount: GleanCounter;
    error: GleanDualLabeledCounter;
    mediaPlayTime: Record<string, GleanTimingDistribution>;
    mkvCodecType: Record<"AudioAac"|"AudioFlac"|"AudioMp3"|"AudioOpus"|"AudioPcm"|"AudioVorbis"|"NoCodecSpecified"|"VideoAv1"|"VideoAvc"|"VideoHevc"|"VideoVp8"|"VideoVp9", GleanCounter>;
    mkvContentCount: GleanCounter;
    mseSourceBufferType: Record<"AudioAac"|"AudioMp2t"|"AudioMp4"|"AudioMpeg"|"AudioWebm"|"VideoHevc"|"VideoMp2t"|"VideoMp4"|"VideoWebm", GleanCounter>;
    mutedByContentAttributeRuntime: GleanCounter;
    mutedPlayTimePercent: Record<string, GleanCustomDistribution>;
    videoClearkeyPlayTime: GleanTimingDistribution;
    videoDroppedCompositorFramesProportionExponential: GleanCustomDistribution;
    videoDroppedDecodedFramesProportionExponential: GleanCustomDistribution;
    videoDroppedFramesProportion: GleanCustomDistribution;
    videoDroppedFramesProportionExponential: GleanCustomDistribution;
    videoDroppedSinkFramesProportionExponential: GleanCustomDistribution;
    videoEncryptedPlayTime: GleanTimingDistribution;
    videoHardwareDecodingSupport: Record<string, GleanBoolean>;
    videoHdHardwareDecodingSupport: Record<string, GleanBoolean>;
    videoHdrPlayTime: GleanTimingDistribution;
    videoHiddenPlayTime: GleanTimingDistribution;
    videoHiddenPlayTimePercentage: Record<string, GleanCustomDistribution>;
    videoPlayTime: GleanTimingDistribution;
    videoVisiblePlayTime: Record<string, GleanTimingDistribution>;
    videoWidevinePlayTime: GleanTimingDistribution;
    decoderBackendUsed: GleanCustomDistribution;
    wmfCodecNoExtension: Record<"av1"|"hevc", GleanBoolean>;
  }

  mediaAudio: {
    backend: Record<"aaudio"|"alsa"|"audiounit"|"audiounit-rust"|"jack"|"opensl"|"oss"|"pulse"|"pulse-rust"|"sndio"|"sunaudio"|"unknown"|"wasapi"|"winmm", GleanCounter>;
    initFailure: Record<"first"|"other", GleanCounter>;
  }

  mediaAudioFocus: {
    interruptCount: Record<"system_permanent"|"system_transient", GleanCounter>;
    interruptOutcome: GleanEventWithExtras<{ cause?: string, outcome?: string }>;
    platformFocusType: Record<"ambient"|"auto"|"play_and_record"|"playback"|"transient"|"transient_solo", GleanCounter>;
    resumeDecision: Record<"media"|"web_audio"|"web_speech", GleanCounter>;
  }

  mediaAudioSession: {
    apiUsed: GleanCounter;
    effectiveAutoType: Record<"ambient"|"auto"|"play_and_record"|"playback"|"transient"|"transient_solo", GleanCounter>;
    inactivatedByArbitration: GleanCounter;
    selectedChanged: GleanCounter;
    typeSet: Record<"ambient"|"auto"|"play_and_record"|"playback"|"transient"|"transient_solo", GleanCounter>;
  }

  mediaPlayback: {
    deviceHardwareDecoderSupport: Record<"av1"|"h264"|"hevc"|"vp8"|"vp9", GleanBoolean>;
    encryptedDecodeError: GleanDualLabeledCounter;
    firstFrameLoaded: GleanEventWithExtras<{ buffering_time?: string|number, decoder_name?: string, first_frame_loaded_time?: string|number, hls_decoder?: string|boolean, is_hardware_decoding?: string|boolean, is_hdr?: string|boolean, key_system?: string, metadata_loaded_time?: string|number, playback_type?: string, resolution?: string, total_waiting_data_time?: string|number, video_codec?: string }>;
    notSupportedVideoPerMimeType: Record<string, GleanCounter>;
    unencryptedHwDecodeError: GleanDualLabeledCounter;
    unencryptedSwDecodeError: GleanDualLabeledCounter;
  }

  mediaRecorder: {
    mimeTypeQuery: Record<"empty"|"mkv_aac"|"mkv_av1"|"mkv_flac"|"mkv_h264"|"mkv_h265"|"mkv_opus"|"mkv_others"|"mkv_pcm"|"mkv_unspecified"|"mkv_vorbis"|"mkv_vp8"|"mkv_vp9"|"mp4_aac"|"mp4_av1"|"mp4_flac"|"mp4_h264"|"mp4_h265"|"mp4_opus"|"mp4_others"|"mp4_unspecified"|"mp4_vp9"|"ogg_flac"|"ogg_opus"|"ogg_others"|"ogg_unspecified"|"ogg_vorbis"|"ogg_vp8"|"ogg_vp9"|"others"|"webm_av1"|"webm_opus"|"webm_others"|"webm_unspecified"|"webm_vorbis"|"webm_vp8"|"webm_vp9", GleanCounter>;
  }

  mediaMp4Parse: {
    numSampleDescriptionEntries: GleanCustomDistribution;
    sampleDescriptionEntriesHaveMultipleCodecs: Record<"false"|"true", GleanCounter>;
    sampleDescriptionEntriesHaveMultipleCrypto: Record<"false"|"true", GleanCounter>;
  }

  mfcdm: {
    emePlayback: GleanEventWithExtras<{ dropped_frames?: string|number, ended_in_error?: string|boolean, key_system?: string, last_platform_error?: string|number, played_time?: string|number, rendered_frames?: string|number, resolution?: string, video_codec?: string }>;
    error: GleanEventWithExtras<{ adapter_device_id?: string, adapter_driver_version?: string, adapter_vendor_id?: string, audio_codec?: string, current_state?: string, error_name?: string, key_system?: string, platform_error?: string|number, resolution?: string, video_codec?: string }>;
    protectedReadiness: GleanEventWithExtras<{ adapter_device_id?: string, adapter_driver_version?: string, adapter_vendor_id?: string, gate_wait_ms?: string|number, key_system?: string, phase?: string, platform_error?: string|number, reaction?: string, readiness?: string, recovery_count?: string|number }>;
    recovery: GleanEventWithExtras<{ attempts?: string|number, current_state?: string, key_system?: string, platform_error?: string|number, recovered?: string|boolean }>;
  }

  codecStats: {
    audioPreferredCodec: Record<string, GleanCounter>;
    otherFecSignaled: Record<string, GleanCounter>;
    ulpfecNegotiated: Record<"negotiated"|"not_negotiated", GleanCounter>;
    videoPreferredCodec: Record<string, GleanCounter>;
  }

  rtcpeerconnection: {
    countRtcpMuxPolicyNegotiate: GleanCounter;
  }

  rtcrtpsender: {
    count: GleanDenominator;
    countSetparametersCompat: GleanDenominator;
    usedSendencodings: GleanNumerator;
  }

  rtcrtpsenderSetparameters: {
    failLengthChanged: GleanNumerator;
    failNoEncodings: GleanNumerator;
    failNoGetparameters: GleanNumerator;
    failNoTransactionid: GleanNumerator;
    failOther: GleanNumerator;
    failRidChanged: GleanNumerator;
    failStaleTransactionid: GleanNumerator;
    warnLengthChanged: GleanNumerator;
    warnNoGetparameters: GleanNumerator;
    warnNoTransactionid: GleanNumerator;
  }

  webrtc: {
    audioQualityInboundBandwidthKbits: GleanCustomDistribution;
    audioQualityInboundJitter: GleanTimingDistribution;
    audioQualityInboundPacketlossRate: GleanCustomDistribution;
    audioQualityOutboundJitter: GleanTimingDistribution;
    audioQualityOutboundPacketlossRate: GleanCustomDistribution;
    audioQualityOutboundRtt: GleanTimingDistribution;
    avCallDuration: GleanTimingDistribution;
    callCount3: GleanCounter;
    callDuration: GleanTimingDistribution;
    callType: GleanCustomDistribution;
    datachannelNegotiated: Record<"false"|"true", GleanCounter>;
    getUserMediaSourceGranted: Record<"application"|"audiocapture"|"browser"|"camera"|"microphone"|"other"|"screen"|"window", GleanCounter>;
    getUserMediaType: GleanCustomDistribution;
    gmpInitSuccess: Record<"false"|"true", GleanCounter>;
    h264Enabled: Record<"false"|"true", GleanCounter>;
    hardwareH264Enabled: Record<"false"|"true", GleanCounter>;
    hasH264Hardware: Record<"false"|"true", GleanCounter>;
    maxAudioReceiveTrack: GleanCustomDistribution;
    maxAudioSendTrack: GleanCustomDistribution;
    maxVideoReceiveTrack: GleanCustomDistribution;
    maxVideoSendTrack: GleanCustomDistribution;
    renegotiations: GleanCustomDistribution;
    softwareH264Enabled: Record<"false"|"true", GleanCounter>;
    videoDecoderBitrateAvgPerCallKbps: GleanCustomDistribution;
    videoDecoderBitrateStdDevPerCallKbps: GleanCustomDistribution;
    videoDecoderDiscardedPacketsPerCallPpm: GleanCustomDistribution;
    videoDecoderFramerate10xStdDevPerCall: GleanCustomDistribution;
    videoDecoderFramerateAvgPerCall: GleanCustomDistribution;
    videoEncoderBitrateAvgPerCallKbps: GleanCustomDistribution;
    videoEncoderBitrateStdDevPerCallKbps: GleanCustomDistribution;
    videoEncoderFramerate10xStdDevPerCall: GleanCustomDistribution;
    videoEncoderFramerateAvgPerCall: GleanCustomDistribution;
    videoQualityInboundBandwidthKbits: GleanCustomDistribution;
    videoQualityInboundJitter: GleanTimingDistribution;
    videoQualityInboundPacketlossRate: GleanCustomDistribution;
    videoQualityOutboundJitter: GleanTimingDistribution;
    videoQualityOutboundPacketlossRate: GleanCustomDistribution;
    videoQualityOutboundRtt: GleanTimingDistribution;
  }

  webrtcSignaling: {
    audioMsectionNegotiated: GleanEventWithExtras<{ codecs?: string, direction?: string, has_rtcp_mux?: string|boolean, pc_id?: string, pc_negotiation_count?: string|number, preferred_recv_codec?: string, preferred_send_codec?: string }>;
    sdpNegotiated: GleanEventWithExtras<{ bundle_policy?: string, ice_transport_policy?: string, is_remote_ice_lite?: string|boolean, negotiation_count?: string|number, num_msections_audio_recvonly?: string|number, num_msections_audio_sendonly?: string|number, num_msections_audio_sendrecv?: string|number, num_msections_data?: string|number, num_msections_video_recvonly?: string|number, num_msections_video_sendonly?: string|number, num_msections_video_sendrecv?: string|number, num_transports?: string|number, pc_id?: string }>;
    videoMsectionNegotiated: GleanEventWithExtras<{ codecs?: string, direction?: string, has_rtcp_mux?: string|boolean, num_send_simulcast_layers?: string|number, pc_id?: string, pc_negotiation_count?: string|number, preferred_recv_codec?: string, preferred_send_codec?: string }>;
  }

  webrtcVideo: {
    recvCodecUsed: Record<string, GleanCounter>;
    sendCodecUsed: Record<string, GleanCounter>;
  }

  webrtcdtls: {
    cipher: Record<string, GleanCounter>;
    clientHandshakeResult: Record<string, GleanCounter>;
    clientHandshakeStartedCounter: GleanCounter;
    keyExchangeAlgorithm: GleanCustomDistribution;
    protocolVersion: Record<string, GleanCounter>;
    serverHandshakeResult: Record<string, GleanCounter>;
    serverHandshakeStartedCounter: GleanCounter;
    srtpCipher: Record<string, GleanCounter>;
  }

  mediaSpeechRecognition: {
    availability: Record<"available"|"downloadable"|"downloading"|"unavailable", GleanCounter>;
    error: Record<"aborted"|"audio_capture"|"bad_grammar"|"language_not_supported"|"network"|"no_speech"|"not_allowed"|"phrases_not_supported"|"service_not_allowed", GleanCounter>;
    inferenceRealtimeFactor: GleanCustomDistribution;
    initFailure: Record<"backend_creation_failed"|"concurrent_session"|"engine_library_load_failed"|"language_not_supported"|"model_fd_failed"|"model_fetch_failed"|"model_install_unavailable"|"model_load_failed"|"model_not_installed"|"no_utility_process"|"stream_begin_failed"|"thread_creation_failed", GleanCounter>;
    modelLoadTime: GleanTimingDistribution;
    resultLatency: GleanTimingDistribution;
    sessionEnded: GleanEventWithExtras<{ duration?: string|number, error_code?: string, outcome?: string, session_id?: string }>;
    sessionInitTime: GleanTimingDistribution;
    sessionStarted: GleanEventWithExtras<{ lang?: string, lang_source?: string, model_id?: string, model_locale?: string, session_id?: string }>;
  }

  dom: {
    blinkFilesystemUsed: Record<"false"|"true", GleanCounter>;
    forgetSkippableDuringIdle: GleanCustomDistribution;
    forgetSkippableFrequency: GleanCustomDistribution;
    fullscreenTransitionBlack: GleanTimingDistribution;
    gcInProgress: Record<string, GleanTimingDistribution>;
    gcSliceDuringIdle: GleanCustomDistribution;
    scriptLoadingSource: Record<"AltData"|"Inline"|"Source"|"SourceFallback", GleanCounter>;
    scriptMemoryCacheEverHit: GleanCustomDistribution;
    scriptMemoryCacheRefCount: GleanCustomDistribution;
    slowScriptNoticeCount: GleanCounter;
    slowScriptPageCount: GleanCounter;
    storageAccessApiUi: Record<"Allow"|"AllowAutomatically"|"AllowOnAnySite"|"Deny"|"Request", GleanCounter>;
    webkitDirectoryUsed: Record<"false"|"true", GleanCounter>;
    xmlhttprequestAsyncOrSync: Record<"false"|"true", GleanCounter>;
  }

  domContentprocess: {
    buildIdMismatch: GleanCounter;
    buildIdMismatchFalsePositive: GleanCounter;
    launchIsSync: Record<"false"|"true", GleanCounter>;
    launchMainthread: GleanTimingDistribution;
    launchTotal: GleanTimingDistribution;
    osPriorityChangeConsidered: GleanCounter;
    osPriorityLowered: GleanCounter;
    osPriorityRaised: GleanCounter;
    syncLaunch: GleanTimingDistribution;
  }

  domFragmentParsing: {
    domParser: Record<"fallback_over_100k"|"fallback_under_100k"|"fallback_under_10k"|"fallback_under_1k"|"fast_over_100k"|"fast_under_100k"|"fast_under_10k"|"fast_under_1k"|"full_over_100k"|"full_under_100k"|"full_under_10k"|"full_under_1k", GleanTimingDistribution>;
    domParserFastPathRejected: Record<"over_100k"|"under_100k"|"under_10k"|"under_1k", GleanTimingDistribution>;
    innerHtml: Record<"fallback_over_100k"|"fallback_under_100k"|"fallback_under_10k"|"fallback_under_1k"|"fast_over_100k"|"fast_under_100k"|"fast_under_10k"|"fast_under_1k"|"full_over_100k"|"full_under_100k"|"full_under_10k"|"full_under_1k", GleanTimingDistribution>;
    innerHtmlFastPathRejected: Record<"over_100k"|"under_100k"|"under_10k"|"under_1k", GleanTimingDistribution>;
  }

  domParentprocess: {
    privateWindowUsed: GleanBoolean;
    processLaunchErrors: Record<string, GleanCounter>;
  }

  domTextfragment: {
    createDirective: GleanTimingDistribution;
    findDirectives: GleanTimingDistribution;
  }

  perf: {
    coldApplinkMainToLoadUri: GleanTimingDistribution;
    coldApplinkProcessLaunchToLoadUri: GleanTimingDistribution;
    dnsFirstByte: Record<string, GleanTimingDistribution>;
    largestContentfulPaint: GleanTimingDistribution;
    largestContentfulPaintFromResponseStart: GleanTimingDistribution;
    pageLoad: GleanEventWithExtras<{ android_app_link_launch_type?: string|number, android_app_link_to_navigation_start?: string|number, android_isolation_category?: string|number, cache_disposition?: string|number, delazify_time?: string|number, dns_lookup_time?: string|number, document_features?: string|number, fcp_time?: string|number, http_ver?: string|number, inp_longest?: string|number, inp_p75?: string|number, inp_p98?: string|number, interaction_count?: string|number, is_active_client?: string|boolean, js_exec_time?: string|number, keypress_max_duration?: string|number, lcp_time?: string|number, load_time?: string|number, load_type?: string, loaded_in_foreground?: string|boolean, mouse_click?: string|number, network_type?: string|number, proxy_type?: string|number, redirect_count?: string|number, redirect_time?: string|number, response_time?: string|number, same_origin_nav?: string|boolean, script_from_necko_serialized?: string|number, script_from_necko_text?: string|number, script_memory_cache_evicted_dirty?: string|number, script_memory_cache_revived?: string|number, script_memory_cache_use?: string|number, time_to_connect_start?: string|number, time_to_request_start?: string|number, tls_handshake_time?: string|number, trr_domain?: string, user_features?: string|number }>;
    pageLoadDomain: GleanEventWithExtras<{ app_version_major?: string|number, channel?: string, country?: string, document_features?: string|number, domain?: string, http_ver?: string|number, is_active_client?: string|boolean, is_first_daily_load?: string|boolean, lcp_time?: string|number, load_type?: string, loaded_in_foreground?: string|boolean, same_origin_nav?: string|boolean }>;
  }

  performancePageload: {
    fcp: GleanTimingDistribution;
    fcpResponsestart: GleanTimingDistribution;
    loadTime: GleanTimingDistribution;
    loadTimeResponsestart: GleanTimingDistribution;
  }

  performanceTime: {
    domComplete: GleanTimingDistribution;
    domContentLoadedEnd: GleanTimingDistribution;
    domContentLoadedStart: GleanTimingDistribution;
    domInteractive: GleanTimingDistribution;
    loadEventEnd: GleanTimingDistribution;
    loadEventStart: GleanTimingDistribution;
    toDomLoading: GleanTimingDistribution;
    responseStart: GleanTimingDistribution;
  }

  speculationRules: {
    prefetchLimited: Record<"immediate_budget_full"|"inflight_queued"|"non_immediate_evicted"|"total_bytes_exceeded", GleanCounter>;
    prefetchTransferSize: Record<"incomplete"|"unused"|"used", GleanMemoryDistribution>;
    prefetchWaitDuration: Record<"matched"|"prefetch_unusable"|"timed_out", GleanTimingDistribution>;
  }

  webNotification: {
    clicked: GleanEventWithExtras<{ action?: string, app_state_before_click?: string, site_category?: string }>;
    dismissed: GleanEventWithExtras<{ site_category?: string }>;
    ignored: GleanEventWithExtras<{ site_category?: string }>;
    insecureContextPermissionRequest: GleanCounter;
    permissionOrigin: Record<"first_party"|"nested_first_party"|"third_party", GleanCounter>;
    pushSubscribeOrigin: Record<"first_party"|"nested_first_party"|"third_party", GleanCounter>;
    requestPermissionOrigin: Record<"first_party"|"nested_first_party"|"third_party", GleanCounter>;
    showOrigin: Record<"first_party"|"nested_first_party"|"third_party", GleanCounter>;
    shown: GleanEventWithExtras<{ site_category?: string }>;
  }

  webPush: {
    apiNotify: GleanCounter;
    contentEncoding: Record<"aes128gcm"|"aesgcm", GleanCounter>;
    declarative: GleanCounter;
    declarativeMutable: GleanCounter;
    detectedDuplicatedMessageIds: GleanCounter;
    errorCode: Record<"decryption_error"|"internal_error"|"not_delivered"|"uncaught_exception"|"unhandled_rejection", GleanCounter>;
  }

  domQuota: {
    firstInitializationAttempt: GleanDualLabeledCounter;
    infoLoadTime: Record<string, GleanTimingDistribution>;
    shutdownTime: Record<string, GleanTimingDistribution>;
  }

  domQuotaTry: {
    errorStep: GleanEventWithExtras<{ context?: string, frame_id?: string, process_id?: string, result?: string, seq?: string|number, severity?: string, source_file?: string, source_line?: string|number, stack_id?: string }>;
  }

  quotamanager: {
    hadTemporaryStorageUsageUnderflow: GleanBoolean;
    restoreOriginDirectoryMetadataCounter: GleanCounter;
    storageInitCorruptionError: GleanDualLabeledCounter;
    temporaryStorageUsageUnderflow: GleanEventWithExtras<{ call_site?: string, magnitude?: string|number }>;
    usageUnderflow: GleanEventWithExtras<{ call_site?: string, client?: string, magnitude?: string|number }>;
  }

  quotamanagerInitializeRepository: {
    numberOfIterations: Record<"default"|"persistent"|"private"|"temporary", GleanCustomDistribution>;
  }

  quotamanagerInitializeTemporarystorage: {
    nonPersistedZeroUsageOrigins: GleanCustomDistribution;
    totalTimeExcludingSuspend: GleanTimingDistribution;
  }

  quotamanagerShutdown: {
    totalTimeExcludingSuspend: GleanTimingDistribution;
  }

  httpsfirst: {
    downgradeTime: GleanTimingDistribution;
    downgradeTimeSchemeless: GleanTimingDistribution;
    downgraded: GleanDenominator;
    downgradedOnTimer: GleanNumerator;
    downgradedOnTimerSchemeless: GleanNumerator;
    downgradedSchemeless: GleanDenominator;
    upgraded: GleanCounter;
    upgradedSchemeless: GleanCounter;
  }

  mixedContent: {
    hsts: GleanCustomDistribution;
  }

  securityUi: {
    events: GleanCustomDistribution;
  }

  serviceWorker: {
    fetchEventChannelReset: Record<string, GleanTimingDistribution>;
    fetchEventDispatch: Record<string, GleanTimingDistribution>;
    fetchEventFinishSynthesizedResponse: Record<string, GleanTimingDistribution>;
    fetchInterceptionDuration: Record<string, GleanTimingDistribution>;
    isolatedLaunchTime: GleanTimingDistribution;
    launchTime: GleanTimingDistribution;
    registrationLoading: GleanTimingDistribution;
    running: Record<"All"|"Fetch", GleanCustomDistribution>;
  }

  webauthnCreate: {
    authenticatorAttachment: Record<"cross-platform"|"platform"|"unknown", GleanCounter>;
    failure: GleanCounter;
    passkey: GleanCounter;
    success: GleanCounter;
  }

  webauthnGet: {
    authenticatorAttachment: Record<"cross-platform"|"platform"|"unknown", GleanCounter>;
    failure: GleanCounter;
    success: GleanCounter;
  }

  workers: {
    dedicatedWorkerSpawnGetsQueued: GleanCounter;
    serviceWorkerSpawnGetsQueued: GleanCounter;
    sharedWorkerSpawnGetsQueued: GleanCounter;
    syncWorkerOperation: Record<string, GleanTimingDistribution>;
  }

  permissions: {
    defectiveSqlRemoved: GleanCounter;
    sqlCorrupted: GleanCounter;
    unusedPermissionAgeAtExpiry: GleanCustomDistribution;
    unusedPermissionModifiedAgeAtExpiry: GleanCustomDistribution;
    unusedPermissionsExpiredByType: Record<string, GleanCounter>;
  }

  apzZoom: {
    activity: Record<"false"|"true", GleanCounter>;
    pinchsource: GleanCustomDistribution;
  }

  fontlist: {
    badFallbackFont: Record<"false"|"true", GleanCounter>;
    bundledfontsActivate: GleanTimingDistribution;
    dwritefontDelayedinitCollect: GleanTimingDistribution;
    dwritefontDelayedinitCount: GleanCustomDistribution;
    dwritefontDelayedinitTotal: GleanTimingDistribution;
    dwritefontInitProblem: GleanCustomDistribution;
    fontCacheHit: Record<"false"|"true", GleanCounter>;
    fontPathSetBuildTime: GleanTimingDistribution;
    fontPathSetBuilt: GleanBoolean;
    initfacenamelists: GleanTimingDistribution;
    initotherfamilynames: GleanTimingDistribution;
    initotherfamilynamesNoDeferring: GleanTimingDistribution;
    macInitTotal: GleanTimingDistribution;
    systemFontFallback: GleanTimingDistribution;
    systemFontFallbackFirst: GleanTimingDistribution;
  }

  gfx: {
    compositeFrameRoundtripTime: GleanTimingDistribution;
    compositeSwapTime: GleanCustomDistribution;
    compositeTime: GleanTimingDistribution;
    contentFailedToAcquireDevice: GleanCustomDistribution;
    crash: GleanCustomDistribution;
    deviceResetReason: GleanCustomDistribution;
    forcedDeviceResetReason: GleanCustomDistribution;
    graphicsDriverStartupTest: GleanCustomDistribution;
    linuxWindowProtocol: GleanString;
    macosVideoLowPower: Record<"FailBacking"|"FailEnqueue"|"FailMacOSVersion"|"FailMultipleVideo"|"FailOverlaid"|"FailPref"|"FailSurface"|"FailWindowed"|"LowPower"|"NotVideo", GleanCounter>;
    osCompositor: GleanBoolean;
    sanityTest: GleanCustomDistribution;
    scrollPresentLatency: GleanTimingDistribution;
    skippedComposites: GleanCounter;
    supportsHdr: GleanBoolean;
    adapters: GleanObject;
    contentBackend: GleanString;
    dwriteEnabled: GleanBoolean;
    headless: GleanBoolean;
    monitors: GleanObject;
    targetFrameRate: GleanQuantity;
    textScaleFactor: GleanString;
  }

  gfxAdapterPrimary: {
    description: GleanString;
    deviceId: GleanString;
    driverDate: GleanString;
    driverFiles: GleanString;
    driverVendor: GleanString;
    driverVersion: GleanString;
    ram: GleanQuantity;
    subsystemId: GleanString;
    vendorId: GleanString;
  }

  gfxCheckerboard: {
    duration: GleanTimingDistribution;
    peakPixelCount: GleanCustomDistribution;
    potentialDuration: GleanTimingDistribution;
    severity: GleanCustomDistribution;
  }

  gfxContent: {
    fullPaintTime: GleanTimingDistribution;
    largePaintPhaseWeightFull: Record<"dl"|"fb"|"sb"|"wrdl", GleanCustomDistribution>;
    largePaintPhaseWeightPartial: Record<"dl"|"fb"|"sb"|"wrdl", GleanCustomDistribution>;
    paintTime: GleanTimingDistribution;
    smallPaintPhaseWeightFull: Record<"dl"|"fb"|"sb"|"wrdl", GleanCustomDistribution>;
    smallPaintPhaseWeightPartial: Record<"dl"|"fb"|"sb"|"wrdl", GleanCustomDistribution>;
  }

  gfxContentFrameTime: {
    fromPaint: GleanCustomDistribution;
    fromVsync: GleanCustomDistribution;
    reason: Record<"missed_composite"|"missed_composite_long"|"missed_composite_low"|"missed_composite_mid"|"no_vsync"|"no_vsync_no_id"|"on_time"|"slow_composite", GleanCounter>;
    withSvg: GleanCustomDistribution;
    withoutResourceUpload: GleanCustomDistribution;
    withoutUpload: GleanCustomDistribution;
  }

  gfxDisplay: {
    count: GleanQuantity;
    primaryHeight: GleanQuantity;
    primaryWidth: GleanQuantity;
    scaling: GleanCustomDistribution;
  }

  gfxFeature: {
    webrender: GleanString;
  }

  gfxHdr: {
    windowsDisplayColorspaceBitfield: GleanQuantity;
  }

  gfxStatus: {
    compositor: GleanString;
    headless: GleanBoolean;
    lastCompositorGeckoVersion: GleanString;
  }

  gpuProcess: {
    crashFallbacks: Record<"decoding_disabled"|"disabled"|"none", GleanCounter>;
    featureStatus: GleanString;
    initializationTime: GleanTimingDistribution;
    launchTime: GleanTimingDistribution;
    totalLaunchAttempts: GleanQuantity;
    unstableLaunchAttempts: GleanQuantity;
  }

  paint: {
    buildDisplaylistTime: GleanTimingDistribution;
  }

  webfont: {
    compressionWoff: GleanCustomDistribution;
    compressionWoff2: GleanCustomDistribution;
    downloadTime: GleanTimingDistribution;
    fonttype: GleanCustomDistribution;
    perPage: GleanCounter;
    size: GleanMemoryDistribution;
    sizePerPage: GleanMemoryDistribution;
    srctype: GleanCustomDistribution;
  }

  webgpu: {
    exposeAdapter: GleanDualLabeledCounter;
  }

  wr: {
    framebuildTime: GleanTimingDistribution;
    gpuWaitTime: GleanTimingDistribution;
    rasterizeBlobsTime: GleanTimingDistribution;
    rasterizeGlyphsTime: GleanTimingDistribution;
    rendererTime: GleanTimingDistribution;
    rendererTimeNoSc: GleanTimingDistribution;
    scenebuildTime: GleanTimingDistribution;
    sceneswapTime: GleanTimingDistribution;
    shaderloadTime: GleanTimingDistribution;
    textureCacheUpdateTime: GleanTimingDistribution;
    timeToFrameBuild: GleanTimingDistribution;
    timeToRenderStart: GleanTimingDistribution;
  }

  avif: {
    a1lx: Record<"absent"|"present", GleanCounter>;
    a1op: Record<"absent"|"present", GleanCounter>;
    alpha: Record<"absent"|"present", GleanCounter>;
    aomDecodeError: Record<"abi_mismatch"|"corrupt_frame"|"error"|"incapable"|"invalid_param"|"mem_error"|"unsup_bitstream"|"unsup_feature", GleanCounter>;
    bitDepth: Record<"color_10"|"color_12"|"color_16"|"color_8"|"unknown", GleanCounter>;
    cicpCp: Record<"bt2020"|"bt470bg"|"bt470m"|"bt601"|"bt709"|"ebu3213"|"generic_film"|"reserved"|"reserved_13"|"reserved_14"|"reserved_15"|"reserved_16"|"reserved_17"|"reserved_18"|"reserved_19"|"reserved_20"|"reserved_21"|"reserved_3"|"reserved_rest"|"smpte240"|"smpte431"|"smpte432"|"unspecified"|"xyz", GleanCounter>;
    cicpMc: Record<"bt2020_cl"|"bt2020_ncl"|"bt470bg"|"bt601"|"bt709"|"chromat_cl"|"chromat_ncl"|"fcc"|"ictcp"|"identity"|"reserved"|"reserved_rest"|"smpte2085"|"smpte240"|"unspecified"|"ycgco", GleanCounter>;
    cicpTc: Record<"bt2020_10bit"|"bt2020_12bit"|"bt470bg"|"bt470m"|"bt601"|"bt709"|"bt_1361"|"hlg"|"iec61966"|"linear"|"log_100"|"log_100_sqrt10"|"reserved"|"reserved_3"|"reserved_rest"|"smpte2084"|"smpte240"|"smpte428"|"srgb"|"unspecified", GleanCounter>;
    clap: Record<"absent"|"present", GleanCounter>;
    colr: Record<"absent"|"both"|"icc"|"nclx", GleanCounter>;
    dav1dGetPictureReturnValue: GleanEventWithExtras<{ value?: string }>;
    decodeResult: Record<"ConvertYCbCr_failure"|"a1lx_essential"|"a1op_no_essential"|"alpha_y_bpc_mismatch"|"alpha_y_sz_mismatch"|"construction_method"|"decode_error"|"frame_size_changed"|"ftyp_not_first"|"image_item_type"|"invalid_cicp"|"invalid_parse_status"|"ispe_mismatch"|"item_loc_not_found"|"item_type_missing"|"lsel_no_essential"|"missing_brand"|"multiple_moov"|"no_image"|"no_item_data_box"|"no_moov"|"no_primary_item"|"no_samples"|"out_of_memory"|"parse_error"|"pipe_init_error"|"render_size_mismatch"|"size_overflow"|"success"|"txform_no_essential"|"uncategorized"|"write_buffer_error", GleanCounter>;
    decoder: Record<"aom"|"dav1d", GleanCounter>;
    grid: Record<"absent"|"present", GleanCounter>;
    ipro: Record<"absent"|"present", GleanCounter>;
    ispe: Record<"absent"|"bitstream_mismatch"|"valid", GleanCounter>;
    lsel: Record<"absent"|"present", GleanCounter>;
    majorBrand: Record<"avif"|"avis"|"other", GleanCounter>;
    pasp: Record<"absent"|"invalid"|"nonsquare"|"square", GleanCounter>;
    pixi: Record<"absent"|"bitstream_mismatch"|"valid", GleanCounter>;
    sequence: Record<"absent"|"present", GleanCounter>;
    yuvColorSpace: Record<"bt2020"|"bt601"|"bt709"|"identity"|"unknown", GleanCounter>;
  }

  imageDecode: {
    chunks: GleanCustomDistribution;
    count: GleanCustomDistribution;
    onDrawLatency: GleanTimingDistribution;
    speedAvif: GleanMemoryDistribution;
    speedGif: GleanMemoryDistribution;
    speedJpeg: GleanMemoryDistribution;
    speedJxl: GleanMemoryDistribution;
    speedPng: GleanMemoryDistribution;
    speedWebp: GleanMemoryDistribution;
    time: GleanTimingDistribution;
  }

  jxl: {
    animated: Record<"absent"|"present", GleanCounter>;
    decodeResult: Record<"decode_error"|"invalid_frame_duration"|"no_basic_info"|"no_frame"|"out_of_memory"|"partial_frame"|"pipe_init_error"|"size_overflow"|"success"|"write_error", GleanCounter>;
    hdr: Record<"absent"|"present", GleanCounter>;
  }

  intl: {
    acceptLanguages: GleanStringList;
    appLocales: GleanStringList;
    availableLocales: GleanStringList;
    regionalPrefsLocales: GleanStringList;
    requestedLocales: GleanStringList;
    systemLocales: GleanStringList;
  }

  ipc: {
    transactionCancel: Record<"false"|"true", GleanCounter>;
  }

  process: {
    childLaunch: GleanTimingDistribution;
  }

  subprocess: {
    abnormalAbort: Record<string, GleanCounter>;
    crashesWithDump: Record<string, GleanCounter>;
    killHard: Record<string, GleanCounter>;
    launchFailure: Record<string, GleanCounter>;
  }

  javascriptSelfHostedCache: {
    hits: GleanNumerator;
    total: GleanDenominator;
  }

  javascriptGc: {
    animation: Record<string, GleanTimingDistribution>;
    budget: Record<string, GleanTimingDistribution>;
    budgetOverrun: Record<string, GleanTimingDistribution>;
    budgetWasIncreased: Record<"false"|"true", GleanCounter>;
    bufferAllocHeapBytes: Record<string, GleanMemoryDistribution>;
    bufferAllocHeapDensity: GleanCustomDistribution;
    compactTime: Record<string, GleanTimingDistribution>;
    effectiveness: GleanCustomDistribution;
    grayBitsValid: Record<"false"|"true", GleanCounter>;
    isZoneGc: Record<"false"|"true", GleanCounter>;
    markGray: Record<string, GleanTimingDistribution>;
    markRate: GleanCustomDistribution;
    markRootsTime: Record<string, GleanTimingDistribution>;
    markStackMaxCapacity: Record<string, GleanMemoryDistribution>;
    markTime: Record<string, GleanTimingDistribution>;
    markWeak: Record<string, GleanTimingDistribution>;
    maxPause: Record<string, GleanTimingDistribution>;
    minorReason: Record<"ABORT_GC"|"ALLOC_TRIGGER"|"API"|"BG_TASK_FINISHED"|"CC_FINISHED"|"CC_FORCED"|"COMPARTMENT_REVIVED"|"COMPONENT_UTILS"|"DEBUG_GC"|"DESTROY_RUNTIME"|"DISABLE_GENERATIONAL_GC"|"DOCSHELL"|"DOM_IPC"|"DOM_TESTUTILS"|"DOM_UTILS"|"DOM_WINDOW_UTILS"|"DOM_WORKER"|"EAGER_ALLOC_TRIGGER"|"EAGER_NURSERY_COLLECTION"|"EVICT_NURSERY"|"FINISH_GC"|"FULL_CELL_PTR_BIGINT_BUFFER"|"FULL_CELL_PTR_GETTER_SETTER_BUFFER"|"FULL_CELL_PTR_OBJ_BUFFER"|"FULL_CELL_PTR_STR_BUFFER"|"FULL_GC_TIMER"|"FULL_GENERIC_BUFFER"|"FULL_SHAPE_BUFFER"|"FULL_SLOT_BUFFER"|"FULL_VALUE_BUFFER"|"FULL_WASM_ANYREF_BUFFER"|"FULL_WHOLE_CELL_BUFFER"|"HTML_PARSER"|"INTER_SLICE_GC"|"LAST_DITCH"|"LOAD_END"|"MEM_PRESSURE"|"NSJSCONTEXT_DESTROY"|"NURSERY_MALLOC_BUFFERS"|"NURSERY_TRAILERS"|"OUT_OF_NURSERY"|"PAGE_HIDE"|"PREPARE_FOR_PAGELOAD"|"PREPARE_FOR_TRACING"|"RESET"|"ROOTS_REMOVED"|"SET_DOC_SHELL"|"SHARED_MEMORY_LIMIT"|"SHUTDOWN_CC"|"TOO_MUCH_JIT_CODE"|"TOO_MUCH_MALLOC"|"TOO_MUCH_WASM_MEMORY"|"UNUSED1"|"UNUSED2"|"UNUSED3"|"USER_INACTIVE"|"WORKER_SHUTDOWN"|"XPCONNECT_SHUTDOWN", GleanCounter>;
    minorReasonLong: Record<"ABORT_GC"|"ALLOC_TRIGGER"|"API"|"BG_TASK_FINISHED"|"CC_FINISHED"|"CC_FORCED"|"COMPARTMENT_REVIVED"|"COMPONENT_UTILS"|"DEBUG_GC"|"DESTROY_RUNTIME"|"DISABLE_GENERATIONAL_GC"|"DOCSHELL"|"DOM_IPC"|"DOM_TESTUTILS"|"DOM_UTILS"|"DOM_WINDOW_UTILS"|"DOM_WORKER"|"EAGER_ALLOC_TRIGGER"|"EAGER_NURSERY_COLLECTION"|"EVICT_NURSERY"|"FINISH_GC"|"FULL_CELL_PTR_BIGINT_BUFFER"|"FULL_CELL_PTR_GETTER_SETTER_BUFFER"|"FULL_CELL_PTR_OBJ_BUFFER"|"FULL_CELL_PTR_STR_BUFFER"|"FULL_GC_TIMER"|"FULL_GENERIC_BUFFER"|"FULL_SHAPE_BUFFER"|"FULL_SLOT_BUFFER"|"FULL_VALUE_BUFFER"|"FULL_WASM_ANYREF_BUFFER"|"FULL_WHOLE_CELL_BUFFER"|"HTML_PARSER"|"INTER_SLICE_GC"|"LAST_DITCH"|"LOAD_END"|"MEM_PRESSURE"|"NSJSCONTEXT_DESTROY"|"NURSERY_MALLOC_BUFFERS"|"NURSERY_TRAILERS"|"OUT_OF_NURSERY"|"PAGE_HIDE"|"PREPARE_FOR_PAGELOAD"|"PREPARE_FOR_TRACING"|"RESET"|"ROOTS_REMOVED"|"SET_DOC_SHELL"|"SHARED_MEMORY_LIMIT"|"SHUTDOWN_CC"|"TOO_MUCH_JIT_CODE"|"TOO_MUCH_MALLOC"|"TOO_MUCH_WASM_MEMORY"|"UNUSED1"|"UNUSED2"|"UNUSED3"|"USER_INACTIVE"|"WORKER_SHUTDOWN"|"XPCONNECT_SHUTDOWN", GleanCounter>;
    minorTime: Record<string, GleanTimingDistribution>;
    mmu50: GleanCustomDistribution;
    nonIncremental: Record<"false"|"true", GleanCounter>;
    nonIncrementalReason: Record<"AbortRequested"|"CompartmentRevived"|"GCBytesTrigger"|"GrayRootBufferingFailed"|"IncrementalDisabled"|"JitCodeBytesTrigger"|"MallocBytesTrigger"|"ModeChange"|"NonIncrementalRequested"|"None"|"Unused1"|"ZoneChange", GleanCounter>;
    nurseryBytes: Record<string, GleanMemoryDistribution>;
    nurseryPromotionRate: GleanCustomDistribution;
    parallelMarkInterruptions: GleanCustomDistribution;
    parallelMarkSpeedup: GleanCustomDistribution;
    parallelMarkUsed: Record<"false"|"true", GleanCounter>;
    parallelMarkUtilization: GleanCustomDistribution;
    prepareTime: Record<string, GleanTimingDistribution>;
    pretenureCount: GleanCustomDistribution;
    reason: Record<"ABORT_GC"|"ALLOC_TRIGGER"|"API"|"BG_TASK_FINISHED"|"CC_FINISHED"|"CC_FORCED"|"COMPARTMENT_REVIVED"|"COMPONENT_UTILS"|"DEBUG_GC"|"DESTROY_RUNTIME"|"DISABLE_GENERATIONAL_GC"|"DOCSHELL"|"DOM_IPC"|"DOM_TESTUTILS"|"DOM_UTILS"|"DOM_WINDOW_UTILS"|"DOM_WORKER"|"EAGER_ALLOC_TRIGGER"|"EAGER_NURSERY_COLLECTION"|"EVICT_NURSERY"|"FINISH_GC"|"FULL_CELL_PTR_BIGINT_BUFFER"|"FULL_CELL_PTR_GETTER_SETTER_BUFFER"|"FULL_CELL_PTR_OBJ_BUFFER"|"FULL_CELL_PTR_STR_BUFFER"|"FULL_GC_TIMER"|"FULL_GENERIC_BUFFER"|"FULL_SHAPE_BUFFER"|"FULL_SLOT_BUFFER"|"FULL_VALUE_BUFFER"|"FULL_WASM_ANYREF_BUFFER"|"FULL_WHOLE_CELL_BUFFER"|"HTML_PARSER"|"INTER_SLICE_GC"|"LAST_DITCH"|"LOAD_END"|"MEM_PRESSURE"|"NSJSCONTEXT_DESTROY"|"NURSERY_MALLOC_BUFFERS"|"NURSERY_TRAILERS"|"OUT_OF_NURSERY"|"PAGE_HIDE"|"PREPARE_FOR_PAGELOAD"|"PREPARE_FOR_TRACING"|"RESET"|"ROOTS_REMOVED"|"SET_DOC_SHELL"|"SHARED_MEMORY_LIMIT"|"SHUTDOWN_CC"|"TOO_MUCH_JIT_CODE"|"TOO_MUCH_MALLOC"|"TOO_MUCH_WASM_MEMORY"|"UNUSED1"|"UNUSED2"|"UNUSED3"|"USER_INACTIVE"|"WORKER_SHUTDOWN"|"XPCONNECT_SHUTDOWN", GleanCounter>;
    reset: Record<"false"|"true", GleanCounter>;
    resetReason: Record<"AbortRequested"|"CompartmentRevived"|"GCBytesTrigger"|"GrayRootBufferingFailed"|"IncrementalDisabled"|"JitCodeBytesTrigger"|"MallocBytesTrigger"|"ModeChange"|"NonIncrementalRequested"|"None"|"Unused1"|"ZoneChange", GleanCounter>;
    sliceCount: GleanCustomDistribution;
    sliceTime: Record<string, GleanTimingDistribution>;
    sliceWasLong: Record<"false"|"true", GleanCounter>;
    slowPhase: Record<"COMPACT"|"COMPACT_MOVE"|"COMPACT_UPDATE"|"COMPACT_UPDATE_CELLS"|"DECOMMIT"|"DESTROY"|"EVICT_NURSERY"|"EVICT_NURSERY_FOR_MAJOR_GC"|"FINALIZE_END"|"FINALIZE_START"|"FIND_DEAD_COMPARTMENTS"|"GC_BEGIN"|"GC_END"|"JOIN_PARALLEL_TASKS"|"MARK"|"MARK_CCWS"|"MARK_DELAYED"|"MARK_DISCARD_CODE"|"MARK_EMBEDDING"|"MARK_GRAY"|"MARK_GRAY_WEAK"|"MARK_INCOMING_GRAY"|"MARK_ROOTS"|"MARK_RUNTIME_DATA"|"MARK_STACK"|"MARK_WEAK"|"MINOR_GC"|"MUTATOR"|"PARALLEL_MARK"|"PARALLEL_MARK_MARK"|"PARALLEL_MARK_OTHER"|"PARALLEL_MARK_WAIT"|"PREPARE"|"PURGE"|"PURGE_PROP_MAP_TABLES"|"PURGE_SOURCE_URLS"|"RELAZIFY_FUNCTIONS"|"SWEEP"|"SWEEP_ATOMS_TABLE"|"SWEEP_BASE_SHAPE"|"SWEEP_CC_WRAPPER"|"SWEEP_COMPARTMENTS"|"SWEEP_COMPRESSION"|"SWEEP_FINALIZATION_OBSERVERS"|"SWEEP_INITIAL_SHAPE"|"SWEEP_INNER_VIEWS"|"SWEEP_JIT_DATA"|"SWEEP_JIT_SCRIPTS"|"SWEEP_MISC"|"SWEEP_PROP_MAP"|"SWEEP_REGEXP"|"SWEEP_UNIQUEIDS"|"SWEEP_WEAKMAPS"|"SWEEP_WEAK_CACHES"|"SWEEP_WEAK_POINTERS"|"TRACE_HEAP"|"UNMARK"|"UNMARK_WEAKMAPS"|"UPDATE_ATOMS_BITMAP"|"WAIT_BACKGROUND_THREAD"|"WEAK_COMPARTMENT_CALLBACK"|"WEAK_ZONES_CALLBACK", GleanCounter>;
    slowTask: Record<"COMPACT"|"COMPACT_MOVE"|"COMPACT_UPDATE"|"COMPACT_UPDATE_CELLS"|"DECOMMIT"|"DESTROY"|"EVICT_NURSERY"|"EVICT_NURSERY_FOR_MAJOR_GC"|"FINALIZE_END"|"FINALIZE_START"|"FIND_DEAD_COMPARTMENTS"|"GC_BEGIN"|"GC_END"|"JOIN_PARALLEL_TASKS"|"MARK"|"MARK_CCWS"|"MARK_DELAYED"|"MARK_DISCARD_CODE"|"MARK_EMBEDDING"|"MARK_GRAY"|"MARK_GRAY_WEAK"|"MARK_INCOMING_GRAY"|"MARK_ROOTS"|"MARK_RUNTIME_DATA"|"MARK_STACK"|"MARK_WEAK"|"MINOR_GC"|"MUTATOR"|"PARALLEL_MARK"|"PARALLEL_MARK_MARK"|"PARALLEL_MARK_OTHER"|"PARALLEL_MARK_WAIT"|"PREPARE"|"PURGE"|"PURGE_PROP_MAP_TABLES"|"PURGE_SOURCE_URLS"|"RELAZIFY_FUNCTIONS"|"SWEEP"|"SWEEP_ATOMS_TABLE"|"SWEEP_BASE_SHAPE"|"SWEEP_CC_WRAPPER"|"SWEEP_COMPARTMENTS"|"SWEEP_COMPRESSION"|"SWEEP_FINALIZATION_OBSERVERS"|"SWEEP_INITIAL_SHAPE"|"SWEEP_INNER_VIEWS"|"SWEEP_JIT_DATA"|"SWEEP_JIT_SCRIPTS"|"SWEEP_MISC"|"SWEEP_PROP_MAP"|"SWEEP_REGEXP"|"SWEEP_UNIQUEIDS"|"SWEEP_WEAKMAPS"|"SWEEP_WEAK_CACHES"|"SWEEP_WEAK_POINTERS"|"TRACE_HEAP"|"UNMARK"|"UNMARK_WEAKMAPS"|"UPDATE_ATOMS_BITMAP"|"WAIT_BACKGROUND_THREAD"|"WEAK_COMPARTMENT_CALLBACK"|"WEAK_ZONES_CALLBACK", GleanCounter>;
    sweepTime: Record<string, GleanTimingDistribution>;
    taskStartDelay: Record<string, GleanTimingDistribution>;
    tenuredSurvivalRate: GleanCustomDistribution;
    timeBetween: Record<string, GleanTimingDistribution>;
    timeBetweenMinor: Record<string, GleanTimingDistribution>;
    timeBetweenSlices: Record<string, GleanTimingDistribution>;
    totalTime: Record<string, GleanTimingDistribution>;
    zoneCount: GleanCustomDistribution;
    zonesCollected: GleanCustomDistribution;
  }

  scriptPreloader: {
    mainthreadRecompile: GleanCounter;
    waitTime: GleanTimingDistribution;
  }

  slowScriptWarning: {
    notifyDelay: GleanTimingDistribution;
    shownBrowser: GleanEventWithExtras<{ hang_duration?: string, uri_type?: string }>;
    shownContent: GleanEventWithExtras<{ end_reason?: string, hang_duration?: string, n_tab_deselect?: string|number, uptime?: string, uri_type?: string, wait_count?: string|number }>;
  }

  layout: {
    globalStylesheetNotFound: GleanCounter;
    inputEventQueuedClick: GleanTimingDistribution;
    inputEventQueuedKeyboard: GleanTimingDistribution;
    inputEventResponse: GleanTimingDistribution;
    inputEventResponseCoalesced: GleanTimingDistribution;
    loadInputEventResponse: GleanTimingDistribution;
    longReflowInterruptible: Record<"false"|"true", GleanCounter>;
    paintRasterizeTime: GleanTimingDistribution;
    refreshDriverChromeFrameDelay: GleanTimingDistribution;
    refreshDriverContentFrameDelay: GleanTimingDistribution;
    refreshDriverTick: GleanTimingDistribution;
    timeToFirstInteraction: GleanTimingDistribution;
  }

  geckoview: {
    documentSiteOrigins: GleanCustomDistribution;
    pageLoadProgressTime: GleanTimingDistribution;
    pageLoadTime: GleanTimingDistribution;
    pageReloadTime: GleanTimingDistribution;
    perDocumentSiteOrigins: GleanCustomDistribution;
    scrollCaptureOutcome: Record<"canceled"|"complete"|"failed"|"partial", GleanCounter>;
    scrollCaptureTileResult: Record<"canceled_before"|"canceled_inflight"|"empty_rect"|"invalid_surface"|"no_metrics"|"outside_content"|"paint_error"|"success", GleanCounter>;
  }

  zeroByteLoad: {
    loadCss: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadDtd: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadFtl: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadHtml: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadJs: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadJson: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadOthers: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadPng: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadProperties: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadSvg: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadXhtml: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
    loadXml: GleanEventWithExtras<{ cancel_reason?: string, cancelled?: string|boolean, file_name?: string, status?: string, sync?: string|boolean }>;
  }

  preferences: {
    prefsFileFirstParseError: GleanString;
    prefsFileWasInvalid: GleanBoolean;
    userPrefs: GleanObject;
  }

  network: {
    cacheEntryCount: Record<"SMARTSIZE"|"USERDEFINEDSIZE", GleanCustomDistribution>;
    cacheEntryCountShare: Record<"IMAGE"|"JAVASCRIPT"|"MEDIA"|"OTHER"|"STYLESHEET"|"UNKNOWN"|"WASM", GleanCustomDistribution>;
    cacheSize: Record<"SMARTSIZE"|"USERDEFINEDSIZE", GleanMemoryDistribution>;
    cacheSizeShare: Record<"IMAGE"|"JAVASCRIPT"|"MEDIA"|"OTHER"|"STYLESHEET"|"UNKNOWN"|"WASM", GleanCustomDistribution>;
    cacheV2InputStreamStatus: GleanCustomDistribution;
    cacheV2OutputStreamStatus: GleanCustomDistribution;
    diskCache2ShutdownClearPrivate: GleanTimingDistribution;
    httpCacheEntryAliveTime: GleanTimingDistribution;
    httpCacheEntryReloadTime: GleanTimingDistribution;
    httpCacheEntryReuseCount: GleanCustomDistribution;
    akamaiDocumentLoads: Record<"forbidden"|"ok"|"waf_blocked", GleanCounter>;
    akamaiWafBlocked: GleanBoolean;
    akamaiWafBlockedSubresource: GleanBoolean;
    appleFastDatapathProbe: Record<"available"|"pref_disabled"|"probe_failed"|"socket_failed"|"symbols_missing", GleanCounter>;
    appleFastDatapathUsed: GleanBoolean;
    backgroundfilesaverThreadCount: GleanCustomDistribution;
    contentDecodingErrorReport: GleanEventWithExtras<{ error_type?: string, top_level_site?: string }>;
    id: GleanCustomDistribution;
    idOnline: Record<"absent"|"present", GleanCounter>;
    ipv4AndIpv6AddressConnectivity: GleanCustomDistribution;
    relPreloadMissRatio: Record<"TYPE_FETCH_UNUSED"|"TYPE_FETCH_USED"|"TYPE_FONT_UNUSED"|"TYPE_FONT_USED"|"TYPE_IMAGE_UNUSED"|"TYPE_IMAGE_USED"|"TYPE_SCRIPT_UNUSED"|"TYPE_SCRIPT_USED"|"TYPE_STYLE_UNUSED"|"TYPE_STYLE_USED", GleanCounter>;
    sslTokenCacheDbErrors: Record<"delete"|"open"|"read"|"schema"|"write", GleanCounter>;
    sslTokenCacheEarlyConnections: GleanCounter;
    sslTokenCacheEvictions: GleanCounter;
    sslTokenCacheExpired: GleanCounter;
    sslTokenCacheHits: Record<"hit"|"miss", GleanCounter>;
    sslTokenCacheLoadTime: GleanTimingDistribution;
    sslTokenCachePersistenceRecordsLoaded: GleanCounter;
    sslTokenCacheWrappedNotPersisted: GleanCounter;
    sslTokenResumption: GleanDualLabeledCounter;
    urlclassifierHarmfulAddonBlock: GleanEventWithExtras<{ addon_id?: string, addon_version?: string, etld?: string, table?: string }>;
    alpnMismatchCount: Record<string, GleanCounter>;
    backPressureSuspensionCpType: GleanCustomDistribution;
    backPressureSuspensionDelayTime: GleanTimingDistribution;
    backPressureSuspensionRate: Record<"NotSuspended"|"NotSuspendedLocal"|"Suspended"|"SuspendedLocal", GleanCounter>;
    byteRangeRequest: Record<"cacheable"|"not_cacheable", GleanCounter>;
    cacheHitMissStatPerCacheSize: Record<string, GleanCounter>;
    cacheHitRatePerCacheSize: Record<string, GleanCustomDistribution>;
    cacheHitTime: GleanTimingDistribution;
    cacheMissTime: GleanTimingDistribution;
    cacheReadTime: GleanTimingDistribution;
    completeLoad: GleanTimingDistribution;
    completeLoadCached: GleanTimingDistribution;
    completeLoadNet: GleanTimingDistribution;
    corsAuthorizationHeader: Record<"allowed"|"covered_by_wildcard"|"disallowed", GleanCounter>;
    dnsEnd: GleanTimingDistribution;
    dnsStart: GleanTimingDistribution;
    firstFromCache: GleanTimingDistribution;
    firstSentToLastReceived: GleanTimingDistribution;
    fontDownloadEnd: GleanTimingDistribution;
    http3CompleteLoad: Record<"supports_http3_page"|"supports_http3_sub"|"uses_http3_page"|"uses_http3_sub", GleanTimingDistribution>;
    http3FirstSentToLastReceived: Record<"supports_http3_page"|"supports_http3_sub"|"uses_http3_page"|"uses_http3_sub", GleanTimingDistribution>;
    http3OpenToFirstReceived: Record<"supports_http3_page"|"supports_http3_sub"|"uses_http3_page"|"uses_http3_sub", GleanTimingDistribution>;
    http3OpenToFirstSent: Record<"supports_http3_page"|"supports_http3_sub"|"uses_http3_page"|"uses_http3_sub", GleanTimingDistribution>;
    http3TlsHandshake: Record<"supports_http3_page"|"supports_http3_sub"|"uses_http3_page"|"uses_http3_sub", GleanTimingDistribution>;
    httpRevalidation: GleanTimingDistribution;
    noVarySearchHeaderReceived: GleanCounter;
    noVarySearchHitByRule: Record<"allowlist"|"blocklist"|"exact_match"|"ignore_all", GleanCounter>;
    noVarySearchMatch: Record<"matched"|"not_matched", GleanCounter>;
    noVarySearchParseError: GleanCounter;
    noVarySearchRuleType: Record<"allowlist"|"blocklist"|"exact_match"|"ignore_all", GleanCounter>;
    openToFirstReceived: GleanTimingDistribution;
    openToFirstSent: GleanTimingDistribution;
    pageLoadSize: Record<"page"|"subresources", GleanMemoryDistribution>;
    retriedSystemChannelAddonStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    retriedSystemChannelAddonversionStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    retriedSystemChannelOtherStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    retriedSystemChannelRemoteSettingsStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    retriedSystemChannelTelemetryStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    retriedSystemChannelUpdateStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    subCacheReadTime: GleanTimingDistribution;
    subCompleteLoad: GleanTimingDistribution;
    subCompleteLoadCached: GleanTimingDistribution;
    subCompleteLoadNet: GleanTimingDistribution;
    subDnsEnd: GleanTimingDistribution;
    subDnsStart: GleanTimingDistribution;
    subFirstFromCache: GleanTimingDistribution;
    subFirstSentToLastReceived: GleanTimingDistribution;
    subHttpRevalidation: GleanTimingDistribution;
    subOpenToFirstReceived: GleanTimingDistribution;
    subOpenToFirstSent: GleanTimingDistribution;
    subTcpConnection: GleanTimingDistribution;
    subTlsHandshake: GleanTimingDistribution;
    supHttp3TcpConnection: Record<"supports_http3_page"|"supports_http3_sub", GleanTimingDistribution>;
    systemChannelAddonStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    systemChannelAddonversionStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    systemChannelOtherStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    systemChannelRemoteSettingsStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    systemChannelSuccessOrFailure: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    systemChannelTelemetryStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    systemChannelUpdateStatus: Record<"cancel"|"connect_fail"|"connectivity"|"dns"|"http_status"|"offline"|"ok"|"other"|"partial"|"refused"|"reset"|"timeout"|"tls_fail", GleanCounter>;
    tcpConnection: GleanTimingDistribution;
    tlsEarlyDataAccepted: Record<"accepted"|"rejected", GleanCounter>;
    tlsEarlyDataBytesWritten: GleanCustomDistribution;
    tlsEarlyDataNegotiated: Record<"available_and_used"|"available_but_not_used"|"not_available", GleanCounter>;
    tlsHandshake: GleanTimingDistribution;
    trrIdleCloseTimeH1: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrIdleCloseTimeH2: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
    trrIdleCloseTimeH3: Record<"dns.shaw.ca"|"dns.shaw.ca_2"|"dns.shaw.ca_3"|"doh.xfinity.com"|"doh.xfinity.com_2"|"doh.xfinity.com_3"|"dooh.cloudflare-dns.com"|"dooh.cloudflare-dns.com_2"|"dooh.cloudflare-dns.com_3"|"firefox.dns.nextdns.io"|"firefox.dns.nextdns.io_2"|"firefox.dns.nextdns.io_3"|"mozilla.cloudflare-dns.com"|"mozilla.cloudflare-dns.com_2"|"mozilla.cloudflare-dns.com_3"|"private.canadianshield.cira.ca"|"private.canadianshield.cira.ca_2"|"private.canadianshield.cira.ca_3", GleanTimingDistribution>;
  }

  dns: {
    byTypeCleanupAge: GleanTimingDistribution;
    byTypeFailedLookupTime: GleanTimingDistribution;
    byTypePrematureEviction: GleanTimingDistribution;
    cacheMissReason: GleanDualLabeledCounter;
    cleanupAge: GleanTimingDistribution;
    httpsRrLookupTime: Record<"doh"|"native", GleanTimingDistribution>;
    lookupAlgorithm: Record<"nativeOnly"|"trrFirst"|"trrOnly"|"trrRace"|"trrShadow", GleanCounter>;
    lookupDisposition: GleanDualLabeledCounter;
    lookupMethod: GleanCustomDistribution;
    nativeLookupTime: GleanTimingDistribution;
    nativeQueuing: GleanTimingDistribution;
    negativeEviction: GleanDualLabeledCounter;
    prematureEviction: GleanTimingDistribution;
    trrAttemptCount: Record<string, GleanCustomDistribution>;
    trrBlacklisted: GleanDualLabeledCounter;
    trrDisabled: GleanDualLabeledCounter;
    trrFirst: GleanDualLabeledCounter;
    trrHttp30rttState: Record<"conn_closed_by_necko"|"conn_error"|"not_used"|"rejected"|"succeeded", GleanCounter>;
    trrHttp30rttStateDuration: Record<"conn_closed_by_necko"|"conn_error"|"not_used"|"rejected"|"succeeded", GleanTimingDistribution>;
    trrHttpVersion: GleanDualLabeledCounter;
    trrLookupTime: Record<string, GleanTimingDistribution>;
    trrNsVerfified: GleanDualLabeledCounter;
    trrProcessingTime: GleanTimingDistribution;
    trrRelevantSkipReasonNativeFailed: Record<string, GleanCustomDistribution>;
    trrRelevantSkipReasonNativeSuccess: Record<string, GleanCustomDistribution>;
    trrRelevantSkipReasonTrrFirst: Record<string, GleanCustomDistribution>;
    trrRelevantSkipReasonTrrFirstTypeRec: Record<string, GleanCustomDistribution>;
    trrSkipReasonNativeFailed: Record<string, GleanCustomDistribution>;
    trrSkipReasonNativeSuccess: Record<string, GleanCustomDistribution>;
    trrSkipReasonRetryFailed: Record<string, GleanCustomDistribution>;
    trrSkipReasonRetrySuccess: Record<string, GleanCustomDistribution>;
    trrSkipReasonStrictMode: Record<string, GleanCustomDistribution>;
    trrSkipReasonTrrFirst: Record<string, GleanCustomDistribution>;
    trrSuccess: GleanDualLabeledCounter;
  }

  networkCookies: {
    sqliteOpenReadahead: GleanTimingDistribution;
  }

  networkDns: {
    trrConfirmationContext: GleanEventWithExtras<{ attemptCount?: string|number, captivePortal?: string, contextReason?: string, failedLookups?: string, networkID?: string, results?: string, time?: string, trigger?: string, value?: string|number }>;
  }

  networkSso: {
    entraSuccess: Record<"both_headers_missing"|"broker_error"|"device_headers_missing"|"invalid_controller_setup"|"invalid_cookie"|"no_credential"|"prt_headers_missing"|"success", GleanCounter>;
    totalEntraUses: GleanCounter;
  }

  http: {
    altsvcH3ExpiredStaleness: GleanTimingDistribution;
    altsvcMappingChangedTarget: Record<"false"|"true", GleanCounter>;
    cacheDisposition: GleanDualLabeledCounter;
    cacheLmInconsistent: Record<"false"|"true", GleanCounter>;
    channelDisposition: GleanCustomDistribution;
    channelOnstartSuccess: Record<"false"|"true", GleanCounter>;
    channelPageOnstartSuccessTrr: Record<string, GleanCustomDistribution>;
    channelSubOnstartSuccessTrr: Record<string, GleanCustomDistribution>;
    connectionEntryCacheHit: Record<"false"|"true", GleanCounter>;
    contentEncoding: GleanCustomDistribution;
    dnsHttpssvcRecordReceivingStage: GleanCustomDistribution;
    dntUsage: GleanCustomDistribution;
    echconfigSuccessRate: Record<"EchConfigFailed"|"EchConfigSucceeded"|"NoEchConfigFailed"|"NoEchConfigSucceeded", GleanCounter>;
    http2FailBeforeSettings: Record<"false"|"true", GleanCounter>;
    kbreadPerConn2: GleanMemoryDistribution;
    pageloadIsSsl: Record<"false"|"true", GleanCounter>;
    requestPerConn: GleanCustomDistribution;
    requestPerPage: GleanCustomDistribution;
    requestPerPageFromCache: GleanCustomDistribution;
    scriptBlockIncorrectMime: Record<"CORS_origin"|"app_json"|"app_octet_stream"|"app_xml"|"audio"|"cross_origin"|"empty"|"image"|"importScript_load"|"javaScript"|"same_origin"|"script_load"|"serviceworker_load"|"text_csv"|"text_html"|"text_json"|"text_plain"|"text_xml"|"unknown"|"video"|"worker_load"|"worklet_load", GleanCounter>;
    subitemFirstByteLatencyTime: GleanTimingDistribution;
    subitemOpenLatencyTime: GleanTimingDistribution;
    tlsEarlyDataNegotiated: GleanCustomDistribution;
    trafficAnalysis: GleanDualLabeledCounter;
    transactionEchRetryEchFailedCount: GleanCustomDistribution;
    transactionEchRetryOthersCount: GleanCustomDistribution;
    transactionEchRetryWithEchCount: GleanCustomDistribution;
    transactionEchRetryWithoutEchCount: GleanCustomDistribution;
    transactionIsSsl: Record<"false"|"true", GleanCounter>;
    transactionRetryCount: Record<"failure"|"success", GleanCustomDistribution>;
    transactionUseAltsvc: Record<"false"|"true", GleanCounter>;
    transactionWaitTimeHttp: GleanTimingDistribution;
    transactionWaitTimeHttp3: GleanTimingDistribution;
    transactionWaitTimeSpdy: GleanTimingDistribution;
  }

  http3: {
    blockedByStreamLimitPerConn: GleanCustomDistribution;
    connectionCloseCode: Record<string, GleanCustomDistribution>;
    countsPto: Record<string, GleanCustomDistribution>;
    dropDgrams: GleanCustomDistribution;
    echOutcome: Record<"GREASE"|"NONE"|"REAL", GleanCustomDistribution>;
    lateAck: Record<"ack"|"pto", GleanCustomDistribution>;
    lateAckRatio: Record<"ack"|"pto", GleanCustomDistribution>;
    receivedSentDgrams: Record<"received"|"sent", GleanCustomDistribution>;
    requestPerConn: GleanCustomDistribution;
    savedDgrams: GleanCustomDistribution;
    sendingBlockedByFlowControlPerTrans: GleanCustomDistribution;
    staleDcbDczCacheEntriesPurged: GleanCounter;
    timerDelayed: GleanTimingDistribution;
    transBlockedByStreamLimitPerConn: GleanCustomDistribution;
    transSendingBlockedByFlowControlPerConn: GleanCustomDistribution;
  }

  netwerk: {
    happyEyeballsCancelledAttemptCount: GleanCustomDistribution;
    happyEyeballsConnectionAttemptCount: Record<"failed"|"succeeded", GleanCustomDistribution>;
    happyEyeballsDnsAnswerSpread: GleanCustomDistribution;
    happyEyeballsDnsAnswerSpreadV2: Record<"until_end"|"until_first_attempt", GleanTimingDistribution>;
    happyEyeballsDnsResolutionTime: Record<"a"|"aaaa"|"https", GleanCustomDistribution>;
    happyEyeballsEndToEndTimeFailed: GleanCustomDistribution;
    happyEyeballsEndToEndTimeSucceeded: GleanCustomDistribution;
    happyEyeballsH3Discovery: Record<"altsvc_only"|"both"|"https_rr_only"|"none", GleanCounter>;
    happyEyeballsH3DiscoveryByResolver: GleanDualLabeledCounter;
    happyEyeballsHttpsRrFeatures: Record<"ech"|"h3_alpn"|"ipv4hint"|"ipv6hint"|"total", GleanCounter>;
    happyEyeballsHttpsRrFeaturesByResolver: GleanDualLabeledCounter;
    happyEyeballsLastAnswerToAttempt: Record<"address_negative"|"address_timeout"|"both_timeout"|"https_negative"|"https_timeout"|"no_wait", GleanCustomDistribution>;
    happyEyeballsTimeToFirstAttempt: GleanCustomDistribution;
    happyEyeballsWinningAttemptIndex: GleanCustomDistribution;
    http30rttState: Record<"conn_closed_by_necko"|"conn_error"|"not_used"|"rejected"|"succeeded", GleanCounter>;
    http30rttStateDuration: Record<"conn_closed_by_necko"|"conn_error"|"not_used"|"rejected"|"succeeded", GleanTimingDistribution>;
    http3TimeToReuseIdleConnection: Record<"failed"|"succeeded", GleanTimingDistribution>;
    parentConnectTimeout: GleanCounter;
  }

  opaqueResponseBlocking: {
    crossOriginOpaqueResponseCount: GleanCounter;
    javascriptValidationCount: GleanCounter;
  }

  orb: {
    blockInitiator: Record<"BEACON"|"BLOCKED_FETCH"|"CSP_REPORT"|"DTD"|"EXCLUDED"|"FILTERED_FETCH"|"FONT"|"IMAGE"|"IMAGESET"|"INVALID"|"JSON"|"MEDIA"|"OTHER"|"PING"|"PROXIED_WEBRTC_MEDIA"|"SCRIPT"|"SPECULATIVE"|"STYLESHEET"|"TEXT"|"UA_FONT"|"WEB_MANIFEST"|"WEB_TRANSPORT"|"XMLHTTPREQUEST"|"XSLT", GleanCounter>;
    blockReason: Record<"AFTER_SNIFF_CT_FAIL"|"AFTER_SNIFF_MEDIA"|"AFTER_SNIFF_NOSNIFF"|"AFTER_SNIFF_STA_CODE"|"JS_VALIDATION_FAILED"|"MEDIA_INCORRECT_RESP"|"MEDIA_NOT_INITIAL"|"MIME_NEVER_SNIFFED"|"NOSNIFF_BLC_OR_TEXTP"|"RESP_206_BLCLISTED"|"RESP_206_NO_FIRST", GleanCounter>;
    didEverBlockResponse: Record<"false"|"true", GleanCounter>;
    javascriptValidation: Record<"failure"|"javascript"|"json"|"other", GleanTimingDistribution>;
    receiveDataForValidation: Record<"failure"|"javascript"|"json"|"other", GleanTimingDistribution>;
  }

  spdy: {
    continuedHeaders: GleanMemoryDistribution;
    goawayLocal: GleanCustomDistribution;
    goawayPeer: GleanCustomDistribution;
    kbreadPerConn: GleanMemoryDistribution;
    parallelStreams: GleanCustomDistribution;
    requestPerConn: GleanCustomDistribution;
    serverInitiatedStreams: GleanCustomDistribution;
    settingsMaxStreams: GleanCustomDistribution;
  }

  websockets: {
    handshakeType: GleanCustomDistribution;
  }

  ysod: {
    shownYsod: GleanEventWithExtras<{ destroyed?: string, error_code?: string|number, hidden?: string|boolean, last_line?: string, last_line_len?: string|number, location?: string, value?: string }>;
  }

  certSignatureCache: {
    hits: GleanNumerator;
    total: GleanDenominator;
  }

  certTrustCache: {
    hits: GleanNumerator;
    total: GleanDenominator;
  }

  certVerifier: {
    certRevocationMechanisms: Record<"CRLite"|"CachedOCSP"|"OCSP"|"OneCRL"|"ShortValidity"|"StapledOCSP", GleanCounter>;
    crliteNotCoveredCertAge: GleanTimingDistribution;
    crliteStatus: Record<"no_filter"|"not_covered"|"not_enrolled"|"not_revoked"|"revoked_in_filter"|"revoked_in_stash", GleanCounter>;
  }

  sctSignatureCache: {
    hits: GleanNumerator;
    total: GleanDenominator;
  }

  cert: {
    chainKeySizeStatus: GleanCustomDistribution;
    evStatus: GleanCustomDistribution;
    validationHttpRequestResult: GleanCustomDistribution;
    validationSuccessByCa2: GleanCustomDistribution;
  }

  certCompression: {
    failures: Record<"brotli"|"zlib"|"zstd", GleanCounter>;
  }

  certPinning: {
    failuresByCa2: GleanCustomDistribution;
    mozResultsByHost: GleanCustomDistribution;
    mozTestResultsByHost: GleanCustomDistribution;
    results: Record<"false"|"true", GleanCounter>;
    testResults: Record<"false"|"true", GleanCounter>;
  }

  certVerificationTime: {
    failure: GleanTimingDistribution;
    success: GleanTimingDistribution;
  }

  dataStorage: {
    alternateServices: GleanQuantity;
    clientAuthRememberList: GleanQuantity;
    siteIntegrityServiceState: GleanQuantity;
    siteSecurityServiceState: GleanQuantity;
  }

  nss: {
    initializationFallbacks: Record<"NO_DB_INIT"|"READ_ONLY"|"RENAME_MODULE_DB"|"RENAME_MODULE_DB_READ_ONLY", GleanCounter>;
  }

  ocspRequestTime: {
    cancel: GleanTimingDistribution;
    failure: GleanTimingDistribution;
    success: GleanTimingDistribution;
  }

  oskeystore: {
    returnCodes: GleanEventWithExtras<{ function?: string, result?: string }>;
  }

  pkcs11: {
    builtinRootsModuleSource: Record<"gre_directory"|"none"|"nss3_directory"|"os_library_path"|"xul", GleanCounter>;
    fipsEnabled: GleanBoolean;
    thirdPartyModuleProfileEntries: GleanStringList;
    thirdPartyModuleSignatureType: GleanEventWithExtras<{ filename?: string, signature?: string }>;
    thirdPartyModulesLoaded: GleanQuantity;
  }

  ssl: {
    bytesBeforeCertCallback: GleanMemoryDistribution;
    certErrorOverrides: GleanCustomDistribution;
    certVerificationErrors: GleanCustomDistribution;
    ctPolicyNonCompliantConnectionsByCa2: GleanCustomDistribution;
    ocspStapling: GleanCustomDistribution;
    permanentCertErrorOverrides: GleanCustomDistribution;
    resumedSession: Record<"false"|"true", GleanCounter>;
    sctsFromTiledLogsPerConnection: GleanCustomDistribution;
    sctsOrigin: GleanCustomDistribution;
    sctsPerConnection: GleanCustomDistribution;
    sctsVerificationStatus: GleanCustomDistribution;
    timeUntilHandshakeFinishedKeyedByKa: Record<string, GleanTimingDistribution>;
    timeUntilReady: GleanTimingDistribution;
    timeUntilReadyConservative: GleanTimingDistribution;
    timeUntilReadyEch: GleanTimingDistribution;
    timeUntilReadyEchGrease: GleanTimingDistribution;
    timeUntilReadyFirstTry: GleanTimingDistribution;
    tls10IntoleranceReasonPost: GleanCustomDistribution;
    tls10IntoleranceReasonPre: GleanCustomDistribution;
    tls11IntoleranceReasonPost: GleanCustomDistribution;
    tls11IntoleranceReasonPre: GleanCustomDistribution;
    tls12IntoleranceReasonPost: GleanCustomDistribution;
    tls12IntoleranceReasonPre: GleanCustomDistribution;
    tls13IntoleranceReasonPost: GleanCustomDistribution;
    tls13IntoleranceReasonPre: GleanCustomDistribution;
    versionFallbackInappropriate: GleanCustomDistribution;
  }

  tls: {
    authAlgorithm: Record<"dsa"|"ecdh_ecdsa"|"ecdh_rsa"|"ecdsa"|"kea_unused"|"mldsa44"|"mldsa65"|"mldsa87"|"none"|"psk"|"rsa_key_exchange"|"rsa_pss"|"rsa_sign"|"tls13_any", GleanCounter>;
    authEcdsaCurve: Record<"p256"|"p384"|"p521", GleanCounter>;
    certChainSignatureEcdsaP256: GleanNumerator;
    certChainSignatureEcdsaP384: GleanNumerator;
    certChainSignatureEcdsaP521: GleanNumerator;
    certChainSignatureMldsa44: GleanNumerator;
    certChainSignatureMldsa65: GleanNumerator;
    certChainSignatureMldsa87: GleanNumerator;
    certChainSignatureRsaPkcs1: GleanNumerator;
    certChainSignatureRsaPss: GleanNumerator;
    certificateVerifications: GleanDenominator;
    cipherSuite: GleanCustomDistribution;
    keaEcdheCurve: Record<"curve25519"|"p256"|"p384"|"p521", GleanCounter>;
    keyExchangeAlgorithm: GleanDualLabeledCounter;
    npnType: Record<"alpn"|"in0rtt"|"negotiated"|"no-overlap"|"none", GleanCounter>;
    reasonsForNotFalseStarting: Record<"cipherSuite"|"cipherSuite_kea"|"kea"|"none"|"version"|"version_cipherSuite"|"version_cipherSuite_kea"|"version_kea", GleanCounter>;
    signatureScheme: GleanDualLabeledCounter;
  }

  tlsHandshake: {
    completed: Record<"false_start_not_allowed"|"false_start_not_chosen"|"false_started"|"resumed", GleanCounter>;
    privacy: Record<"DNS"|"DNS_ECH"|"ECH"|"Revocation"|"Revocation_DNS"|"Revocation_DNS_ECH"|"Revocation_ECH"|"TLS1.3"|"TLS1.3_DNS"|"TLS1.3_DNS_ECH"|"TLS1.3_ECH"|"TLS1.3_Revocation"|"TLS1.3_Revocation_DNS"|"TLS1.3_Revocation_ECH"|"all"|"none", GleanCounter>;
    result: GleanDualLabeledCounter;
    version: Record<"tls1.0"|"tls1.1"|"tls1.2"|"tls1.3", GleanCounter>;
  }

  verificationUsedCertFrom: {
    builtInRootsModule: GleanNumerator;
    nssCertDb: GleanNumerator;
    pkcs11Module: GleanNumerator;
    preloadedIntermediates: GleanNumerator;
    thirdPartyCertificates: GleanNumerator;
    tlsHandshake: GleanNumerator;
  }

  sandbox: {
    contentWin32kLockdownState: GleanQuantity;
    effectiveContentProcessLevel: GleanQuantity;
    fontFileAllowed: GleanBoolean;
    fontFileDenied: GleanBoolean;
    launchAttempts: Record<"gmplugin.clearkey"|"gmplugin.default"|"gmplugin.fake"|"gmplugin.widevine"|"gpu"|"rdd"|"tab.default"|"tab.file"|"utility.audio_decoding_wmf"|"utility.generic"|"utility.hw_inference"|"utility.mf_media_engine_cdm"|"utility.pkcs11_module"|"utility.windows_file_dialog"|"utility.windows_utils", GleanCounter>;
    launchFailed: GleanEventWithExtras<{ result_code?: string|number, sandbox_kind?: string, win32_error?: string|number }>;
    launchFailures: Record<"gmplugin.clearkey"|"gmplugin.default"|"gmplugin.fake"|"gmplugin.widevine"|"gpu"|"rdd"|"tab.default"|"tab.file"|"utility.audio_decoding_wmf"|"utility.generic"|"utility.hw_inference"|"utility.mf_media_engine_cdm"|"utility.pkcs11_module"|"utility.windows_file_dialog"|"utility.windows_utils", GleanCounter>;
    rejectedSyscalls: Record<string, GleanCounter>;
  }

  clientAssociation: {
    legacyClientId: GleanUuid;
    uid: GleanString;
  }

  fxa: {
    accountEnabled: GleanBoolean;
    closetabReceived: GleanEventWithExtras<{ flow_id?: string, hashed_device_id?: string, reason?: string, server_time?: string, stream_id?: string }>;
    closetabSent: GleanEventWithExtras<{ flow_id?: string, hashed_device_id?: string, server_time?: string, stream_id?: string }>;
    connectAccount: GleanEventWithExtras<{ fxa?: string, sync?: string, value?: string }>;
    disconnectAccount: GleanEventWithExtras<{ fxa?: string, sync?: string, value?: string }>;
    sendtabReceived: GleanEventWithExtras<{ flow_id?: string, hashed_device_id?: string, reason?: string, server_time?: string, stream_id?: string }>;
    sendtabSent: GleanEventWithExtras<{ flow_id?: string, hashed_device_id?: string, server_time?: string, stream_id?: string }>;
    syncEnabled: GleanBoolean;
  }

  syncSettings: {
    cwtsUpgradeNoticeDismissed: GleanEventNoExtras;
    cwtsUpgradeNoticeLinkClicked: GleanEventWithExtras<{ surface?: string }>;
    cwtsUpgradeNoticeShown: GleanEventWithExtras<{ surface?: string }>;
    openChooseWhatToSyncMenu: GleanEventWithExtras<{ why?: string }>;
    save: GleanEventWithExtras<{ disabled_engines?: string, enabled_engines?: string }>;
  }

  uptakeRemotecontentResult: {
    uptakeRemotesettings: GleanEventWithExtras<{ age?: string, duration?: string, errorName?: string, source?: string, timestamp?: string, trigger?: string, value?: string }>;
  }

  fxaAppMenu: {
    clickAccountSettings: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickCad: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickLogin: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickMonitorCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickOpenMonitor: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickOpenSend: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickRelayCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSendTab: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncNow: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncSettings: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncTabs: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncTabsSidebar: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickToolbarIcon: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickUnverSyncSettings: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickViewAllSyncedTabs: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickVpnCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    sendTabExposed: GleanEventWithExtras<{ device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    sendTabOpened: GleanEventWithExtras<{ device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
  }

  fxaAvatarMenu: {
    clickAccountSettings: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickCad: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickLogin: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickMonitorCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickOpenMonitor: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickOpenSend: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickRelayCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSendTab: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncNow: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncSettings: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncTabs: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickSyncTabsSidebar: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickToolbarIcon: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickUnverSyncSettings: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickViewAllSyncedTabs: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    clickVpnCta: GleanEventWithExtras<{ action?: string, device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    copyPrimaryProfile: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    createNewProfileCtaButton: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    createNewProfileCtaLabel: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    createNewProfileSubmenu: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    editPrimaryProfile: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    getFirefoxForMobileCta: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    launchSecondaryProfile: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    launchSecondaryProfileAllProfiles: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    manageAllProfiles: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    managePrimaryProfile: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    manageProfiles: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    sendTabExposed: GleanEventWithExtras<{ device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    sendTabOpened: GleanEventWithExtras<{ device_count?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    syncYourDataCta: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    syncedDeviceSubmenu: GleanEventWithExtras<{ device_count?: string, device_type?: string, fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string }>;
    viewAllProfiles: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
    whatAreProfiles: GleanEventWithExtras<{ fxa_avatar?: string, fxa_status?: string, fxa_sync_on?: string, profile_count?: string|number }>;
  }

  pageContextMenu: {
    clickSendTab: GleanEventWithExtras<{ action?: string, context_type?: string, device_count?: string }>;
    sendTabExposed: GleanEventWithExtras<{ context_type?: string, device_count?: string }>;
    sendTabOpened: GleanEventWithExtras<{ context_type?: string, device_count?: string }>;
  }

  sendTabToolbar: {
    clickSendTab: GleanEventWithExtras<{ action?: string, device_count?: string }>;
    sendTabOpened: GleanEventWithExtras<{ device_count?: string }>;
  }

  sync: {
    deviceCountDesktop: GleanCustomDistribution;
    deviceCountMobile: GleanCustomDistribution;
    maintenanceFixBookmarks: GleanEventNoExtras;
    maintenanceRunBookmarks: GleanEventNoExtras;
  }

  syncClient: {
    processcommand: GleanEventWithExtras<{ command?: string, flow_id?: string, server_time?: string }>;
    sendcommand: GleanEventWithExtras<{ command?: string, device_id?: string, flow_id?: string, reason?: string, server_time?: string }>;
  }

  syncMergeDialog: {
    clicked: GleanEventWithExtras<{ option_clicked?: string, variant_shown?: string }>;
  }

  syncs: {
    discarded: GleanQuantity;
    hashedDeviceId: GleanString;
    hashedFxaUid: GleanString;
    migrations: GleanObject;
    sessionStartDate: GleanDatetime;
    syncNodeType: GleanString;
    syncs: GleanObject;
  }

  tabContextMenu: {
    clickSendTab: GleanEventWithExtras<{ action?: string, device_count?: string }>;
    sendTabExposed: GleanEventWithExtras<{ device_count?: string }>;
    sendTabOpened: GleanEventWithExtras<{ device_count?: string }>;
  }

  startupCache: {
    requests: Record<"HitDisk"|"HitMemory"|"Miss", GleanCounter>;
  }

  sqliteStore: {
    failedNormalize: GleanCounter;
    open: GleanDualLabeledCounter;
    query: GleanDualLabeledCounter;
    slowStatements: GleanObject;
  }

  resourceMonitor: {
    panelOpened: GleanEventWithExtras<{ open_type?: string, total_cpu_hundredths?: string|number, total_ram_mb?: string|number, total_tab_count?: string|number }>;
    tabActionTaken: GleanEventWithExtras<{ action_source?: string, action_type?: string, tab_count?: string|number, tab_cpu_hundredths?: string|number, tab_ram_mb?: string|number, total_cpu_hundredths?: string|number, total_ram_mb?: string|number, total_tab_count?: string|number }>;
  }

  bounceTrackingProtection: {
    mode: GleanQuantity;
    numHostsPerPurgeRun: GleanCustomDistribution;
    purgeAction: GleanEventWithExtras<{ bounce_time?: string|number, is_dry_run?: string|boolean, site_host?: string, success?: string|boolean }>;
    purgeCount: Record<"dry"|"failure"|"success", GleanCounter>;
    purgeCountClassifiedTracker: GleanCounter;
    purgeDuration: GleanTimingDistribution;
  }

  contentblocking: {
    canvasFingerprintingPerTab2: Record<"found"|"not_found", GleanCounter>;
    canvasFingerprintingTypeAliasBySourcePerTab2: GleanDualLabeledCounter;
    canvasFingerprintingTypeTextBySourcePerTab2: GleanDualLabeledCounter;
    category: GleanQuantity;
    cookieBehavior: GleanCustomDistribution;
    cryptominersBlockedCount: Record<"allowed"|"blocked"|"pageLoad", GleanCounter>;
    cryptominingBlockingEnabled: GleanBoolean;
    emailTrackerCount: Record<"base_email_webapp"|"base_normal"|"content_email_webapp"|"content_normal", GleanCounter>;
    emailTrackerEmbeddedPerTab: Record<"all_emailapp"|"all_normal"|"base_emailapp"|"base_normal"|"content_emailapp"|"content_normal", GleanCustomDistribution>;
    fingerprintersBlockedCount: Record<"allowed"|"blocked"|"pageLoad", GleanCounter>;
    fingerprintingBlockingEnabled: GleanBoolean;
    fontFingerprintingPerTab: Record<"false"|"true", GleanCounter>;
    queryStrippingCount: Record<"Navigation"|"Redirect"|"StripForNavigation"|"StripForRedirect", GleanCounter>;
    queryStrippingCountByParam: Record<"param___hsfp"|"param___hssc"|"param___hstc"|"param___s"|"param__hsenc"|"param__openstat"|"param_dclid"|"param_fbclid"|"param_gbraid"|"param_gclid"|"param_hsctatracking"|"param_mc_eid"|"param_mkt_tok"|"param_msclkid"|"param_oly_anon_id"|"param_oly_enc_id"|"param_twclid"|"param_vero_id"|"param_wbraid"|"param_wickedid"|"param_yclid"|"param_ysclid", GleanCounter>;
    queryStrippingParamCount: GleanCustomDistribution;
    storageAccessGrantedCount: Record<"Navigation"|"Navigation_CT"|"Opener"|"OpenerAfterUI"|"OpenerAfterUI_CT"|"Opener_CT"|"Redirect"|"RedirectTracker"|"RedirectTracker_CT"|"Redirect_CT"|"StorageAccessAPI"|"StorageAccessAPI_CT"|"StorageGranted"|"StorageGranted_CT", GleanCounter>;
    storageAccessRemainingDays: GleanCustomDistribution;
    stripOnShareLengthDecrease: GleanCustomDistribution;
    stripOnShareParamsRemoved: GleanCustomDistribution;
    tpAllowlistBaselineEnabled: GleanBoolean;
    tpAllowlistConvenienceEnabled: GleanBoolean;
    trackersBlockedCount: GleanCounter;
    trackingProtectionEnabled: Record<"false"|"true", GleanCounter>;
    trackingProtectionPbmDisabled: Record<"false"|"true", GleanCounter>;
    trackingProtectionShield: GleanCustomDistribution;
  }

  cookiePurging: {
    duration: GleanTimingDistribution;
    intervalHours: GleanTimingDistribution;
    originsPurged: GleanCustomDistribution;
    trackersUserInteractionRemainingDays: GleanTimingDistribution;
    trackersWithUserInteraction: GleanCustomDistribution;
  }

  hangs: {
    modules: GleanObject;
    reports: GleanObject;
  }

  backgroundTasksRmdirBase: {
    elapsedMs: GleanQuantity;
    metricBase: GleanEventNoExtras;
    removalCount: GleanQuantity;
    retryCount: GleanQuantity;
    succeeded: GleanBoolean;
    suffixEverFailed: GleanBoolean;
    suffixRemovalCount: GleanQuantity;
    wasFirst: GleanBoolean;
  }

  backgroundTasksRmdirHttpCache: {
    elapsedMs: GleanQuantity;
    metricBase: GleanEventNoExtras;
    removalCount: GleanQuantity;
    retryCount: GleanQuantity;
    succeeded: GleanBoolean;
    suffixEverFailed: GleanBoolean;
    suffixRemovalCount: GleanQuantity;
    wasFirst: GleanBoolean;
  }

  backgroundTasksRmdirQuota: {
    elapsedMs: GleanQuantity;
    metricBase: GleanEventNoExtras;
    removalCount: GleanQuantity;
    retryCount: GleanQuantity;
    succeeded: GleanBoolean;
    suffixEverFailed: GleanBoolean;
    suffixRemovalCount: GleanQuantity;
    wasFirst: GleanBoolean;
  }

  captchaDetection: {
    arkoselabsOc: GleanCounter;
    arkoselabsOcPbm: GleanCounter;
    arkoselabsPc: GleanCounter;
    arkoselabsPcPbm: GleanCounter;
    arkoselabsPf: GleanCounter;
    arkoselabsPfPbm: GleanCounter;
    arkoselabsSolutionsRequired: GleanCustomDistribution;
    arkoselabsSolutionsRequiredPbm: GleanCustomDistribution;
    cloudflareTurnstileCc: GleanCounter;
    cloudflareTurnstileCcPbm: GleanCounter;
    cloudflareTurnstileCf: GleanCounter;
    cloudflareTurnstileCfPbm: GleanCounter;
    cloudflareTurnstileOc: GleanCounter;
    cloudflareTurnstileOcPbm: GleanCounter;
    datadomeBl: GleanCounter;
    datadomeBlPbm: GleanCounter;
    datadomeOc: GleanCounter;
    datadomeOcPbm: GleanCounter;
    datadomePc: GleanCounter;
    datadomePcPbm: GleanCounter;
    datadomePs: GleanCounter;
    datadomePsPbm: GleanCounter;
    googleRecaptchaV2Ac: GleanCounter;
    googleRecaptchaV2AcPbm: GleanCounter;
    googleRecaptchaV2Oc: GleanCounter;
    googleRecaptchaV2OcPbm: GleanCounter;
    googleRecaptchaV2Pc: GleanCounter;
    googleRecaptchaV2PcPbm: GleanCounter;
    googleRecaptchaV2Ps: GleanCounter;
    googleRecaptchaV2PsPbm: GleanCounter;
    hcaptchaAc: GleanCounter;
    hcaptchaAcPbm: GleanCounter;
    hcaptchaOc: GleanCounter;
    hcaptchaOcPbm: GleanCounter;
    hcaptchaPc: GleanCounter;
    hcaptchaPcPbm: GleanCounter;
    hcaptchaPs: GleanCounter;
    hcaptchaPsPbm: GleanCounter;
    networkCookieCookiebehavior: GleanString;
    networkCookieCookiebehaviorOptinpartitioning: GleanBoolean;
    networkCookieCookiebehaviorOptinpartitioningPbm: GleanBoolean;
    pagesVisited: GleanCounter;
    pagesVisitedPbm: GleanCounter;
    privacyFingerprintingprotection: GleanBoolean;
    privacyFingerprintingprotectionPbm: GleanBoolean;
    privacyResistfingerprinting: GleanBoolean;
    privacyResistfingerprintingPbmode: GleanBoolean;
    privacyTrackingprotectionCryptominingEnabled: GleanBoolean;
    privacyTrackingprotectionEnabled: GleanBoolean;
    privacyTrackingprotectionFingerprintingEnabled: GleanBoolean;
    privacyTrackingprotectionPbmEnabled: GleanBoolean;
  }

  privateBrowsingCleanup: {
    duration: GleanTimingDistribution;
    errorRate: GleanRate;
  }

  contentAnalysis: {
    agentName: GleanString;
    allowUrlRegexListSet: GleanBoolean;
    bypassForSameTabOperations: GleanBoolean;
    clientSignature: GleanString;
    connectionAttempt: GleanCounter;
    connectionAttemptRetry: GleanCounter;
    connectionFailure: Record<string, GleanCounter>;
    defaultResult: GleanQuantity;
    denyUrlRegexListSet: GleanBoolean;
    interceptionPointsTurnedOff: GleanStringList;
    requestAllowedByAllowUrl: GleanCounter;
    requestBlockedByDenyUrl: GleanCounter;
    requestSentByAnalysisType: Record<string, GleanCounter>;
    requestSentByReason: Record<string, GleanCounter>;
    responseAction: Record<string, GleanCounter>;
    responseDurationByAnalysisType: Record<string, GleanTimingDistribution>;
    showBlockedResult: GleanBoolean;
    timeoutResult: GleanQuantity;
  }

  relevancyClassify: {
    duration: GleanTimingDistribution;
    fail: GleanEventWithExtras<{ reason?: string }>;
    succeed: GleanEventWithExtras<{ input_classified_size?: string|number, input_inconclusive_size?: string|number, input_size?: string|number, interest_top_1_hits?: string|number, interest_top_2_hits?: string|number, interest_top_3_hits?: string|number, output_interest_size?: string|number }>;
  }

  crash: {
    compressedStoreSize: GleanMemoryDistribution;
    submitAttempt: Record<"content-crash"|"content-hang"|"forkserver-crash"|"forkserver-hang"|"gmplugin-crash"|"gmplugin-hang"|"gpu-crash"|"gpu-hang"|"main-crash"|"main-hang"|"plugin-crash"|"plugin-hang"|"rdd-crash"|"rdd-hang"|"sandboxbroker-crash"|"sandboxbroker-hang"|"socket-crash"|"socket-hang"|"utility-crash"|"utility-hang"|"vr-crash"|"vr-hang", GleanCounter>;
    submitSuccess: GleanDualLabeledCounter;
  }

  crashSubmission: {
    channelStatus: Record<string, GleanCounter>;
    collectorErrors: Record<string, GleanCounter>;
    failure: GleanCounter;
    failureEvent: GleanEventWithExtras<{ id?: string, reason?: string }>;
    pending: GleanCounter;
    success: GleanCounter;
  }

  doh: {
    evaluateV2Heuristics: GleanEventWithExtras<{ canaries?: string, captiveState?: string, enterprise?: string, evaluateReason?: string, filtering?: string, networkID?: string, platform?: string, steeredProvider?: string, value?: string }>;
    regionChanged: GleanEventWithExtras<{ new_region?: string, old_region?: string, trigger?: string }>;
    stateDisabled: GleanEventWithExtras<{ value?: string }>;
    stateEnabled: GleanEventWithExtras<{ value?: string }>;
    stateManuallyDisabled: GleanEventWithExtras<{ value?: string }>;
    statePolicyDisabled: GleanEventWithExtras<{ value?: string }>;
    stateRollback: GleanEventWithExtras<{ value?: string }>;
    stateShutdown: GleanEventWithExtras<{ value?: string }>;
    stateUidisabled: GleanEventWithExtras<{ value?: string }>;
    stateUiok: GleanEventWithExtras<{ value?: string }>;
    stateUninstalled: GleanEventWithExtras<{ value?: string }>;
  }

  securityDohTrrPerformance: {
    resolvedRecord: GleanEventWithExtras<{ captivePortal?: string, domain?: string, networkUnstable?: string, retryCount?: string, status?: string, time?: string, trr?: string, value?: string }>;
    trrselectDryrunresult: GleanEventWithExtras<{ value?: string }>;
  }

  policies: {
    count: GleanQuantity;
    isEnterprise: GleanBoolean;
  }

  extensions: {
    allowExecuteScriptInMozExtension: GleanBoolean;
    matchMozExtensionDocument: GleanEventWithExtras<{ addon_id?: string, is_top_level_frame?: string|boolean, restricted?: string|boolean }>;
    processEvent: Record<"crashed_bg"|"crashed_fg"|"crashed_over_threshold_bg"|"crashed_over_threshold_fg"|"created_bg"|"created_fg", GleanCounter>;
    startupCacheLoadTime: GleanTimespan;
    startupCacheReadErrors: Record<string, GleanCounter>;
    startupCacheWriteBytelength: GleanQuantity;
    useRemotePolicy: GleanBoolean;
    useRemotePref: GleanBoolean;
  }

  extensionsApisDnr: {
    evaluateRulesCountMax: GleanQuantity;
    evaluateRulesTime: GleanTimingDistribution;
    startupCacheEntries: Record<"hit"|"miss", GleanCounter>;
    startupCacheReadSize: GleanMemoryDistribution;
    startupCacheReadTime: GleanTimingDistribution;
    startupCacheWriteSize: GleanMemoryDistribution;
    startupCacheWriteTime: GleanTimingDistribution;
    validateRulesTime: GleanTimingDistribution;
  }

  extensionsCounters: {
    browserActionPreloadResult: Record<"clearAfterHover"|"clearAfterMousedown"|"popupShown", GleanCounter>;
    browserActionPreloadResultByAddonid: GleanDualLabeledCounter;
    eventPageIdleResult: Record<"downloads_saveAs"|"launchWebAuthFlow"|"permissions_request"|"reset_event"|"reset_listeners"|"reset_nativeapp"|"reset_other"|"reset_parentapicall"|"reset_streamfilter"|"suspend", GleanCounter>;
    eventPageIdleResultByAddonid: GleanDualLabeledCounter;
  }

  extensionsData: {
    migrateResult: GleanEventWithExtras<{ addon_id?: string, backend?: string, data_migrated?: string, error_name?: string, has_jsonfile?: string, has_olddata?: string }>;
    migrateResultCount: Record<"failure"|"success", GleanCounter>;
    storageLocalCorruptedReset: GleanEventWithExtras<{ addon_id?: string, after_reset?: string|boolean, is_addon_active?: string|boolean, reason?: string, reset_disabled?: string|boolean, reset_error_name?: string }>;
    storageLocalError: GleanEventWithExtras<{ addon_id?: string, error_name?: string, method?: string }>;
    syncUsageQuotas: GleanEventWithExtras<{ addon_id?: string, backend?: string, items_count?: string|number, items_over_quota?: string|number, total_size_bytes?: string|number }>;
  }

  extensionsTiming: {
    backgroundPageLoad: GleanTimingDistribution;
    backgroundPageLoadByAddonid: Record<string, GleanTimingDistribution>;
    browserActionPopupOpen: GleanTimingDistribution;
    browserActionPopupOpenByAddonid: Record<string, GleanTimingDistribution>;
    contentScriptInjection: GleanTimingDistribution;
    contentScriptInjectionByAddonid: Record<string, GleanTimingDistribution>;
    eventPageRunningTime: GleanCustomDistribution;
    eventPageRunningTimeByAddonid: Record<string, GleanTimingDistribution>;
    extensionStartup: GleanTimingDistribution;
    extensionStartupByAddonid: Record<string, GleanTimingDistribution>;
    pageActionPopupOpen: GleanTimingDistribution;
    pageActionPopupOpenByAddonid: Record<string, GleanTimingDistribution>;
    storageLocalGetIdb: GleanTimingDistribution;
    storageLocalGetIdbByAddonid: Record<string, GleanTimingDistribution>;
    storageLocalSetIdb: GleanTimingDistribution;
    storageLocalSetIdbByAddonid: Record<string, GleanTimingDistribution>;
  }

  address: {
    addManage: GleanEventWithExtras<{ value?: string }>;
    cancelCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    cancelEditDoorhanger: GleanEventWithExtras<{ value?: string }>;
    cancelUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    clearedAddressForm: GleanEventWithExtras<{ field_name?: string, value?: string }>;
    deleteManage: GleanEventWithExtras<{ value?: string }>;
    detectedAddressForm: GleanEventWithExtras<{ address_level1?: string, address_level2?: string, address_line1?: string, address_line2?: string, address_line3?: string, country?: string, postal_code?: string, street_address?: string, value?: string }>;
    detectedAddressFormExt: GleanEventWithExtras<{ additional_name?: string, email?: string, family_name?: string, given_name?: string, mlversion?: string, name?: string, organization?: string, tel?: string, value?: string }>;
    disableCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    disableEditDoorhanger: GleanEventWithExtras<{ value?: string }>;
    disableUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    editManage: GleanEventWithExtras<{ value?: string }>;
    filledAddressForm: GleanEventWithExtras<{ address_level1?: string, address_level2?: string, address_line1?: string, address_line2?: string, address_line3?: string, country?: string, postal_code?: string, street_address?: string, value?: string }>;
    filledAddressFormExt: GleanEventWithExtras<{ additional_name?: string, email?: string, family_name?: string, given_name?: string, mlversion?: string, name?: string, organization?: string, tel?: string, value?: string }>;
    filledModifiedAddressForm: GleanEventWithExtras<{ address_level1?: string, address_level2?: string, address_line1?: string, address_line2?: string, address_line3?: string, country?: string, field_name?: string, postal_code?: string, street_address?: string, value?: string }>;
    filledOnFieldsUpdateAddressForm: GleanEventWithExtras<{ additional_name?: string, address_level1?: string, address_level2?: string, address_line1?: string, address_line2?: string, address_line3?: string, country?: string, email?: string, family_name?: string, given_name?: string, name?: string, organization?: string, postal_code?: string, street_address?: string, tel?: string, value?: string }>;
    learnMoreCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    learnMoreEditDoorhanger: GleanEventWithExtras<{ value?: string }>;
    learnMoreUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    popupShownAddressForm: GleanEventWithExtras<{ field_name?: string, value?: string }>;
    prefCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    prefEditDoorhanger: GleanEventWithExtras<{ value?: string }>;
    prefUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    saveCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    saveEditDoorhanger: GleanEventWithExtras<{ value?: string }>;
    saveUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    showCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    showEditDoorhanger: GleanEventWithExtras<{ value?: string }>;
    showEntryManage: GleanEventWithExtras<{ value?: string }>;
    showManage: GleanEventWithExtras<{ value?: string }>;
    showUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    submittedAddressForm: GleanEventWithExtras<{ address_level1?: string, address_level2?: string, address_line1?: string, address_line2?: string, address_line3?: string, country?: string, postal_code?: string, street_address?: string, value?: string }>;
    submittedAddressFormExt: GleanEventWithExtras<{ additional_name?: string, email?: string, family_name?: string, given_name?: string, mlversion?: string, name?: string, organization?: string, tel?: string, value?: string }>;
    updateCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    updateEditDoorhanger: GleanEventWithExtras<{ value?: string }>;
    updateUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
  }

  creditcard: {
    addManage: GleanEventWithExtras<{ value?: string }>;
    cancelCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    cancelUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    clearedCcFormV2: GleanEventWithExtras<{ cc_csc?: string, cc_exp?: string, cc_exp_month?: string, cc_exp_year?: string, cc_name?: string, cc_number?: string, cc_type?: string, field_name?: string, value?: string }>;
    deleteManage: GleanEventWithExtras<{ value?: string }>;
    detectedCcFormV2: GleanEventWithExtras<{ cc_csc?: string, cc_exp?: string, cc_exp_month?: string, cc_exp_year?: string, cc_name?: string, cc_number?: string, cc_type?: string, field_name?: string, value?: string }>;
    detectedCcNumberFieldsCount: Record<"cc_number_fields_1"|"cc_number_fields_2"|"cc_number_fields_3"|"cc_number_fields_4"|"cc_number_fields_other", GleanCounter>;
    disableCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    disableUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    editManage: GleanEventWithExtras<{ value?: string }>;
    filledCcFormV2: GleanEventWithExtras<{ cc_csc?: string, cc_exp?: string, cc_exp_month?: string, cc_exp_year?: string, cc_name?: string, cc_number?: string, cc_type?: string, field_name?: string, has_label?: string|boolean, value?: string }>;
    filledModifiedCcFormV2: GleanEventWithExtras<{ cc_csc?: string, cc_exp?: string, cc_exp_month?: string, cc_exp_year?: string, cc_name?: string, cc_number?: string, cc_type?: string, field_name?: string, value?: string }>;
    filledOnFieldsUpdateCcFormV2: GleanEventWithExtras<{ cc_csc?: string, cc_exp?: string, cc_exp_month?: string, cc_exp_year?: string, cc_name?: string, cc_number?: string, cc_type?: string, value?: string }>;
    osKeystoreDecrypt: GleanEventWithExtras<{ errorResult?: string, isDecryptSuccess?: string|boolean, trigger?: string }>;
    popupShownCcFormV2: GleanEventWithExtras<{ cc_csc?: string, cc_exp?: string, cc_exp_month?: string, cc_exp_year?: string, cc_name?: string, cc_number?: string, cc_type?: string, field_name?: string, value?: string }>;
    saveCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    saveUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    showCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    showEntryManage: GleanEventWithExtras<{ value?: string }>;
    showManage: GleanEventWithExtras<{ value?: string }>;
    showUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
    submittedCcFormV2: GleanEventWithExtras<{ cc_csc?: string, cc_exp?: string, cc_exp_month?: string, cc_exp_year?: string, cc_name?: string, cc_number?: string, cc_type?: string, field_name?: string, value?: string }>;
    updateCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    updateUpdateDoorhanger: GleanEventWithExtras<{ value?: string }>;
  }

  formautofill: {
    availability: GleanBoolean;
    dropdownSuppressed: GleanEventWithExtras<{ category?: string, field_name?: string }>;
    dropdownSuppressedTotal: GleanEventWithExtras<{ count?: string|number }>;
    formSubmissionHeuristic: Record<"form-removal-after-fetch"|"form-submit-event"|"iframe-pagehide"|"page-navigation", GleanCounter>;
    iframeLayoutDetection: GleanEventWithExtras<{ category?: string, cross_origin?: string, flow_id?: string, iframe?: string, iframe_count?: string|number, main_frame?: string, sandboxed?: string }>;
    osAuthEnabled: GleanBoolean;
    promptShownOsReauth: GleanEventWithExtras<{ result?: string, trigger?: string }>;
    requireOsReauthToggle: GleanEventWithExtras<{ toggle_state?: string|boolean }>;
  }

  formautofillAddresses: {
    autofillProfilesCount: GleanQuantity;
    migrateRecordDivergence: GleanEventWithExtras<{ added?: string, changed?: string, dropped?: string, run_id?: string }>;
    migrateToRust: GleanEventWithExtras<{ attempt?: string|number, direction?: string, diverged?: string|number, duration_ms?: string|number, error_code?: string, error_message?: string, failed?: string|number, failed_deletions?: string|number, migrated?: string|number, result?: string, run_id?: string, source_total?: string|number, target_total?: string|number }>;
  }

  formautofillCreditcards: {
    autofillProfilesCount: GleanQuantity;
    cvvManageAction: GleanEventWithExtras<{ action?: string }>;
    cvvPromptAction: GleanEventWithExtras<{ action?: string, cvv_saving_enabled?: string|boolean, flow_id?: string, prompt_type?: string }>;
    cvvPromptShown: GleanEventWithExtras<{ flow_id?: string, prompt_type?: string }>;
    cvvSavingEnabled: GleanBoolean;
    cvvSavingToggled: GleanEventWithExtras<{ enabled?: string|boolean, had_saved_cvv?: string|boolean, source?: string }>;
    migrateNssKeyFallback: GleanEventWithExtras<{ recovered?: string|boolean }>;
    migrateRecordDivergence: GleanEventWithExtras<{ added?: string, changed?: string, dropped?: string, run_id?: string }>;
    migrateToRust: GleanEventWithExtras<{ attempt?: string|number, direction?: string, diverged?: string|number, drop_reason?: string, duration_ms?: string|number, error_code?: string, error_message?: string, failed?: string|number, failed_deletions?: string|number, migrated?: string|number, result?: string, run_id?: string, source_total?: string|number, target_total?: string|number }>;
    migrateToRustBlocked: GleanEventWithExtras<{ dry_run?: string|boolean, reason?: string }>;
    savedCount: GleanQuantity;
    savedCvvCount: GleanQuantity;
    storeError: GleanEventWithExtras<{ error_type?: string, has_cvv?: string|boolean, operation?: string }>;
  }

  passport: {
    addManage: GleanEventNoExtras;
    cancelCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    clearedPassportForm: GleanEventWithExtras<{ additional_name?: string, country?: string, expiry_date?: string, expiry_date_day?: string, expiry_date_month?: string, expiry_date_year?: string, family_name?: string, field_name?: string, given_name?: string, issue_date?: string, issue_date_day?: string, issue_date_month?: string, issue_date_year?: string, name?: string, number?: string, value?: string }>;
    deleteManage: GleanEventNoExtras;
    detectedPassportForm: GleanEventWithExtras<{ additional_name?: string, country?: string, expiry_date?: string, expiry_date_day?: string, expiry_date_month?: string, expiry_date_year?: string, family_name?: string, field_name?: string, given_name?: string, issue_date?: string, issue_date_day?: string, issue_date_month?: string, issue_date_year?: string, name?: string, number?: string, value?: string }>;
    disableCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    editManage: GleanEventNoExtras;
    filledModifiedPassportForm: GleanEventWithExtras<{ additional_name?: string, country?: string, expiry_date?: string, expiry_date_day?: string, expiry_date_month?: string, expiry_date_year?: string, family_name?: string, field_name?: string, given_name?: string, issue_date?: string, issue_date_day?: string, issue_date_month?: string, issue_date_year?: string, name?: string, number?: string, value?: string }>;
    filledOnFieldsUpdatePassportForm: GleanEventWithExtras<{ additional_name?: string, country?: string, expiry_date?: string, expiry_date_day?: string, expiry_date_month?: string, expiry_date_year?: string, family_name?: string, field_name?: string, given_name?: string, issue_date?: string, issue_date_day?: string, issue_date_month?: string, issue_date_year?: string, name?: string, number?: string, value?: string }>;
    filledPassportForm: GleanEventWithExtras<{ additional_name?: string, country?: string, expiry_date?: string, expiry_date_day?: string, expiry_date_month?: string, expiry_date_year?: string, family_name?: string, field_name?: string, given_name?: string, issue_date?: string, issue_date_day?: string, issue_date_month?: string, issue_date_year?: string, name?: string, number?: string, value?: string }>;
    popupShownPassportForm: GleanEventWithExtras<{ additional_name?: string, country?: string, expiry_date?: string, expiry_date_day?: string, expiry_date_month?: string, expiry_date_year?: string, family_name?: string, field_name?: string, given_name?: string, issue_date?: string, issue_date_day?: string, issue_date_month?: string, issue_date_year?: string, name?: string, number?: string, value?: string }>;
    saveCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    showCaptureDoorhanger: GleanEventWithExtras<{ value?: string }>;
    showEntryManage: GleanEventNoExtras;
    showManage: GleanEventNoExtras;
    submittedPassportForm: GleanEventWithExtras<{ additional_name?: string, country?: string, expiry_date?: string, expiry_date_day?: string, expiry_date_month?: string, expiry_date_year?: string, family_name?: string, field_name?: string, given_name?: string, issue_date?: string, issue_date_day?: string, issue_date_month?: string, issue_date_year?: string, name?: string, number?: string, value?: string }>;
  }

  geckoTrace: {
    tracesData: GleanObject;
  }

  fog: {
    failedIdleRegistration: GleanBoolean;
    initializations: GleanTimingDistribution;
    initsDuringShutdown: GleanCounter;
    maxPingsPerMinute: GleanQuantity;
    unknownBackupKey: GleanCounter;
  }

  fogIpc: {
    bufferSizes: GleanMemoryDistribution;
    flushDurations: GleanTimingDistribution;
    flushFailures: GleanCounter;
    flushRejections: GleanCounter;
    replayFailures: GleanCounter;
    shutdownRegistrationFailures: GleanCounter;
  }

  testOnly: {
    anEvent: GleanEventNoExtras;
    badCode: GleanCounter;
    balloons: GleanObject;
    buttonJars: Record<string, GleanQuantity>;
    canWeFlagIt: GleanBoolean;
    canWeTimeIt: GleanTimespan;
    cheesyString: GleanString;
    cheesyStringList: GleanStringList;
    collectionDisabledCounter: GleanCounter;
    crashStack: GleanObject;
    defaultProducts: GleanCounter;
    desktopOnly: GleanCounter;
    disabledCounter: GleanCounter;
    doYouRemember: GleanMemoryDistribution;
    eventPingEvent: GleanEventNoExtras;
    expired: GleanCounter;
    expiredHist: GleanCustomDistribution;
    impressionIdOnly: GleanString;
    keyedCategories: GleanDualLabeledCounter;
    keyedExpired: Record<string, GleanCounter>;
    keyedMobileOnly: Record<string, GleanCounter>;
    keyedReleaseOptin: Record<string, GleanCounter>;
    keyedReleaseOptout: Record<string, GleanCounter>;
    mabelsBalloonLabels: Record<"celebratory"|"celebratory_and_snarky", GleanString>;
    mabelsBalloonStrings: Record<string, GleanString>;
    mabelsBathroomCounters: Record<string, GleanCounter>;
    mabelsCustomLabelLengths: Record<string, GleanCustomDistribution>;
    mabelsKitchenCounters: Record<string, GleanCounter>;
    mabelsLabelMaker: Record<string, GleanString>;
    mabelsLabeledCounters: Record<"1st_counter"|"clean"|"next_to_the_fridge", GleanCounter>;
    mabelsLikeBalloons: Record<string, GleanBoolean>;
    mabelsLikeLabeledBalloons: Record<"birthday_party"|"water", GleanBoolean>;
    mainOnly: GleanQuantity;
    meaningOfLife: GleanQuantity;
    mirrorTime: GleanTimespan;
    mirrorTimeNanos: GleanTimespan;
    mirrorsForLabeledBools: Record<string, GleanBoolean>;
    mobileOnly: GleanCounter;
    multiproduct: GleanCounter;
    objectPropertyNames: GleanObject;
    onePingOneBool: GleanBoolean;
    releaseOptin: GleanCounter;
    releaseOptout: GleanCounter;
    unexpired: GleanCounter;
    whatADate: GleanDatetime;
    whatDoYouRemember: Record<string, GleanMemoryDistribution>;
    whatIdIt: GleanUuid;
    whatTimeIsIt: GleanTimingDistribution;
    whereHasTheTimeGone: Record<string, GleanTimingDistribution>;
  }

  testOnlyIpc: {
    aBool: GleanBoolean;
    aCounter: GleanCounter;
    aCounterForHgram: GleanCounter;
    aCustomDist: GleanCustomDistribution;
    aDate: GleanDatetime;
    aDualLabeledCounter: GleanDualLabeledCounter;
    aLabeledCounter: Record<string, GleanCounter>;
    aLabeledCounterForCategorical: Record<"CommonLabel"|"Label4"|"Label5"|"Label6", GleanCounter>;
    aLabeledCounterForHgram: Record<"false"|"true", GleanCounter>;
    aLabeledCounterForKeyedCountHgram: Record<string, GleanCounter>;
    aMemoryDist: GleanMemoryDistribution;
    aQuantity: GleanQuantity;
    aString: GleanString;
    aStringList: GleanStringList;
    aText: GleanText;
    aTimingDist: GleanTimingDistribution;
    aUrl: GleanUrl;
    aUuid: GleanUuid;
    anEvent: GleanEventWithExtras<{ extra1?: string, extra2?: string, value?: string }>;
    anExternalDenominator: GleanDenominator;
    anUnorderedBool: GleanBoolean;
    anUnorderedLabeledBoolean: Record<string, GleanBoolean>;
    anUnorderedQuantity: GleanQuantity;
    anotherDualLabeledCounter: GleanDualLabeledCounter;
    anotherLabeledCounter: Record<string, GleanCounter>;
    eventWithExtra: GleanEventWithExtras<{ extra1?: string, extra2?: string|number, extra3_longer_name?: string|boolean, extra4CamelCase?: string|boolean }>;
    irate: GleanRate;
    noExtraEvent: GleanEventNoExtras;
    rateWithExternalDenominator: GleanNumerator;
  }

  testOnlyJog: {
    aCounter: GleanCounter;
    anEvent: GleanEventWithExtras<{ extra1?: string, extra2?: string }>;
  }

  ipprotectionExclusions: {
    count: GleanQuantity;
    ruleApplied: GleanCounter;
  }

  ipprotectionInclusions: {
    count: GleanQuantity;
    ruleApplied: GleanCounter;
  }

  kvstore: {
    rkvMigration: Record<"already_imported"|"checkpoint_incomplete"|"cleanup_failed"|"import_failed"|"imported"|"unreadable", GleanCounter>;
    rkvRecovery: Record<"discarded"|"failed"|"rejected"|"renamed", GleanCounter>;
  }

  mediaSniffer: {
    mp4BrandPattern: Record<"ftyp_3gp"|"ftyp_3gp4"|"ftyp_M4A"|"ftyp_M4P"|"ftyp_M4V"|"ftyp_avc"|"ftyp_avif"|"ftyp_crx"|"ftyp_iso"|"ftyp_mmp4"|"ftyp_mp4"|"ftyp_qt", GleanCounter>;
  }

  messagingExperiments: {
    reachCfr: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFeatureCallout: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsBmbButton: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage1: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage10: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage11: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage12: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage13: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage14: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage15: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage16: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage17: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage18: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage19: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage2: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage20: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage21: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage22: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage23: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage24: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage25: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage3: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage4: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage5: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage6: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage7: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage8: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachFxmsMessage9: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachInfobar: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachMomentsPage: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    reachSpotlight: GleanEventWithExtras<{ branches?: string, message_id?: string, value?: string }>;
    targetingAttributeError: GleanEventWithExtras<{ source?: string, value?: string }>;
    targetingAttributeTimeout: GleanEventWithExtras<{ source?: string, value?: string }>;
  }

  firefoxAiRuntime: {
    engineCreation: GleanEventWithExtras<{ backend?: string, device_kind?: string, duration?: string|number, engine_id?: string, error?: string, failed_step?: string, flow_id?: string, host_process?: string, model_id?: string, outcome?: string, purpose?: string }>;
    engineRun: GleanEventWithExtras<{ average_chunk_time?: string|number, backend?: string, cached_input_tokens?: string|number, cpu_milliseconds?: string|number, device_kind?: string, engine_id?: string, error?: string, finish_reason?: string, flow_id?: string, host_process?: string, http_status?: string|number, input_tokens?: string|number, memory_bytes?: string|number, model_id?: string, outcome?: string, output_tokens?: string|number, purpose?: string, system_memory_mb?: string|number, time_to_first_chunk?: string|number, wall_milliseconds?: string|number }>;
    modelDeletion: GleanEventWithExtras<{ deleted_by?: string, model_id?: string, model_revision?: string }>;
    modelDownload: GleanEventWithExtras<{ bytes?: string|number, duration?: string|number, engine_id?: string, error?: string, failed_files?: string|number, files?: string|number, model_id?: string, model_revision?: string, outcome?: string, purpose?: string }>;
  }

  modelManagement: {
    detailsView: GleanEventWithExtras<{ extension_ids?: string, feature_ids?: string, model?: string, version?: string }>;
    listItemManage: GleanEventWithExtras<{ extension_ids?: string, feature_ids?: string, model?: string, version?: string }>;
    listView: GleanEventWithExtras<{ models?: string|number }>;
    modelCardLink: GleanEventWithExtras<{ extension_ids?: string, feature_ids?: string, model?: string, version?: string }>;
    removeConfirmation: GleanEventWithExtras<{ action?: string, extension_ids?: string, feature_ids?: string, model?: string, version?: string }>;
    removeInitiated: GleanEventWithExtras<{ extension_ids?: string, feature_ids?: string, last_install?: string|number, last_used?: string|number, model?: string, size?: string|number, source?: string, version?: string }>;
  }

  heartbeat: {
    closed: GleanDatetime;
    engaged: GleanDatetime;
    expired: GleanDatetime;
    flowId: GleanUuid;
    learnMore: GleanDatetime;
    offered: GleanDatetime;
    score: GleanQuantity;
    surveyId: GleanString;
    voted: GleanDatetime;
    windowClosed: GleanDatetime;
  }

  nimbusEvents: {
    databaseWrite: GleanEventWithExtras<{ success?: string|boolean }>;
    enrollFailed: GleanEventWithExtras<{ branch?: string, experiment?: string, reason?: string }>;
    enrollment: GleanEventWithExtras<{ branch?: string, experiment?: string, experiment_type?: string }>;
    enrollmentStatus: GleanEventWithExtras<{ branch?: string, conflict_slug?: string, error_string?: string, migration?: string, reason?: string, slug?: string, status?: string }>;
    exposure: GleanEventWithExtras<{ branch?: string, experiment?: string, feature_id?: string }>;
    isReady: GleanEventNoExtras;
    migration: GleanEventWithExtras<{ duration?: string|number, error_reason?: string, is_first_startup?: string|boolean, migration_id?: string, success?: string|boolean }>;
    remoteSettingsSyncError: GleanEventWithExtras<{ collection?: string, force_sync?: string|boolean, reason?: string, trigger?: string }>;
    rolloutsOptOut: GleanEventNoExtras;
    studiesOptOut: GleanEventNoExtras;
    unenrollFailed: GleanEventWithExtras<{ experiment?: string, reason?: string }>;
    unenrollment: GleanEventWithExtras<{ about_config_change?: string, branch?: string, changed_pref?: string, conflicting_slug?: string, experiment?: string, locale?: string, migration?: string, pref_name?: string, pref_type?: string, reason?: string }>;
    updateError: GleanEventWithExtras<{ during_shutdown?: string|boolean, error?: string, trigger?: string }>;
    validationFailed: GleanEventWithExtras<{ branch?: string, experiment?: string, l10n_ids?: string, locale?: string, reason?: string }>;
  }

  nimbusTargetingContext: {
    activeExperiments: GleanObject;
    activeRollouts: GleanObject;
    activeWebPushSubscriptionCount: GleanQuantity;
    addonsInfo: GleanObject;
    addressesSaved: GleanQuantity;
    allowedNotificationOrigins: GleanQuantity;
    archBits: GleanQuantity;
    attributionData: GleanObject;
    browserSettings: GleanObject;
    buildId: GleanQuantity;
    currentDate: GleanString;
    defaultPdfHandler: GleanObject;
    distributionId: GleanString;
    doesAppNeedPin: GleanBoolean;
    enrollmentsMap: GleanObject;
    firefoxVersion: GleanQuantity;
    forgetButtonAreaType: GleanString;
    hasActiveEnterprisePolicies: GleanBoolean;
    hasPinnedTabs: GleanBoolean;
    homePageSettings: GleanObject;
    isDefaultBrowser: GleanBoolean;
    isDefaultHandler: GleanObject;
    isFirstStartup: GleanBoolean;
    isFxAEnabled: GleanBoolean;
    isFxASignedIn: GleanBoolean;
    isMsix: GleanBoolean;
    launchOnLoginAllowedByPolicy: GleanBoolean;
    launchOnLoginEnabled: GleanBoolean;
    locale: GleanString;
    memoryMb: GleanQuantity;
    newtabAddonVersion: GleanString;
    newtabSettings: GleanObject;
    os: GleanObject;
    previousSessionEnd: GleanQuantity;
    primaryResolution: GleanObject;
    profileAgeCreated: GleanQuantity;
    profileGroupProfileCount: GleanQuantity;
    profileLastUse: GleanQuantity;
    region: GleanString;
    searchEngines: GleanObject;
    totalBookmarksCount: GleanQuantity;
    userMonthlyActivity: GleanObject;
    userPrefersReducedMotion: GleanBoolean;
    usesFirefoxSync: GleanBoolean;
    version: GleanString;
  }

  nimbusTargetingEnvironment: {
    attrEvalErrors: Record<"activeExperiments"|"activeRollouts"|"activeWebPushSubscriptionCount"|"addonsInfo"|"addressesSaved"|"allowedNotificationOrigins"|"archBits"|"attributionData"|"browserSettings"|"buildId"|"currentDate"|"defaultPDFHandler"|"distributionId"|"doesAppNeedPin"|"enrollmentsMap"|"firefoxVersion"|"forgetButtonAreaType"|"hasActiveEnterprisePolicies"|"hasPinnedTabs"|"homePageSettings"|"isDefaultBrowser"|"isDefaultHandler"|"isFirstStartup"|"isFxAEnabled"|"isFxASignedIn"|"isMSIX"|"launchOnLoginAllowedByPolicy"|"launchOnLoginEnabled"|"locale"|"memoryMB"|"newtabAddonVersion"|"newtabSettings"|"os"|"previousSessionEnd"|"primaryResolution"|"profileAgeCreated"|"profileGroupProfileCount"|"profileLastUse"|"region"|"searchEngines"|"totalBookmarksCount"|"userMonthlyActivity"|"userPrefersReducedMotion"|"usesFirefoxSync"|"version", GleanCounter>;
    prefTypeErrors: Record<"browser.ai.control.default"|"browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons"|"browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features"|"browser.newtabpage.activity-stream.feeds.section.highlights"|"browser.newtabpage.activity-stream.feeds.section.topstories"|"browser.newtabpage.activity-stream.feeds.topsites"|"browser.newtabpage.activity-stream.showSearch"|"browser.newtabpage.activity-stream.showSponsoredTopSites"|"browser.newtabpage.enabled"|"browser.profiles.created"|"browser.startup.page"|"browser.tabs.splitview.hasUsed"|"browser.toolbars.bookmarks.visibility"|"browser.urlbar.lastUrlbarSearchSeconds"|"browser.urlbar.showSearchSuggestionsFirst"|"browser.urlbar.suggest.quicksuggest.sponsored"|"media.videocontrols.picture-in-picture.enabled"|"media.videocontrols.picture-in-picture.video-toggle.enabled"|"media.videocontrols.picture-in-picture.video-toggle.has-used"|"messaging-system-action.testday"|"network.trr.mode"|"nimbus.qa.pref-1"|"nimbus.qa.pref-2"|"security.sandbox.content.level"|"termsofuse.acceptedDate"|"termsofuse.acceptedVersion"|"termsofuse.bypassNotification"|"termsofuse.firstAcceptedDate"|"trailhead.firstrun.didSeeAboutWelcome", GleanCounter>;
    prefValues: GleanObject;
    targetingContextValue: GleanText;
    userSetPrefs: GleanObject;
  }

  normandy: {
    enrollFailedNimbusExperiment: GleanEventWithExtras<{ addonId?: string, branch?: string, conflictingSlug?: string, detail?: string, enrollmentId?: string, prefBranch?: string, preference?: string, reason?: string, value?: string }>;
    enrollNimbusExperiment: GleanEventWithExtras<{ addonId?: string, addonVersion?: string, branch?: string, experimentType?: string, value?: string }>;
    exposeNimbusExperiment: GleanEventWithExtras<{ branchSlug?: string, featureId?: string, value?: string }>;
    unenrollFailedNimbusExperiment: GleanEventWithExtras<{ caller?: string, changedPref?: string, enrollmentId?: string, originalReason?: string, reason?: string, value?: string }>;
    unenrollNimbusExperiment: GleanEventWithExtras<{ addonId?: string, addonVersion?: string, branch?: string, changedPref?: string, conflictingSlug?: string, didResetValue?: string, enrollmentId?: string, prefName?: string, prefType?: string, reason?: string, value?: string }>;
    validationFailedNimbusExperiment: GleanEventWithExtras<{ branch?: string, l10n_ids?: string, locale?: string, reason?: string, value?: string }>;
  }

  pageExtractor: {
    phase: GleanEventWithExtras<{ canvas_count?: string|number, duration_ms?: string|number, error_name?: string, flow_id?: string, link_count?: string|number, phase?: string, process?: string, site_strategy?: string, status?: string, strategy?: string, text_length?: string|number }>;
  }

  formAutocomplete: {
    showLogins: GleanEventWithExtras<{ acFieldName?: string, fieldType?: string, generatedPasswo?: string, hadPrevious?: string, importableLogin?: string, insecureWarning?: string, login?: string, loginsFooter?: string, stringLength?: string, typeWasPassword?: string, value?: string|number }>;
  }

  pwmgr: {
    autocompleteFieldGeneratedpassword: GleanEventNoExtras;
    autocompleteShownGeneratedpassword: GleanEventNoExtras;
    breachAlertLinkClicked: GleanEventWithExtras<{ breach_name?: string }>;
    cancelExistingLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    cancelNewLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    copyPassword: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    copyUsername: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    deleteExistingLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    deleteNewLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    doorhangerSubmittedSave: GleanEventWithExtras<{ did_edit_pw?: string|boolean, did_edit_un?: string|boolean, did_select_pw?: string|boolean, did_select_un?: string|boolean }>;
    doorhangerSubmittedUpdate: GleanEventWithExtras<{ did_edit_pw?: string|boolean, did_edit_un?: string|boolean, did_select_pw?: string|boolean, did_select_un?: string|boolean }>;
    editExistingLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    filledFieldEditedGeneratedpassword: GleanEventNoExtras;
    filterList: GleanEventNoExtras;
    formAutofillResult: Record<"autocomplete_off"|"existing_password"|"existing_username"|"filled"|"filled_username_only_form"|"form_in_crossorigin_subframe"|"insecure"|"multiple_logins"|"no_autofill_forms"|"no_logins_fit"|"no_password_field"|"no_saved_logins"|"password_autocomplete_new_password"|"password_disabled_readonly"|"type_no_longer_password", GleanCounter>;
    hidePassword: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    importLoginsFromFileCategorical: Record<"added"|"error"|"modified"|"no_change", GleanCounter>;
    isUsernameOnlyForm: Record<"false"|"true", GleanCounter>;
    learnMoreVulnExistingLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    loginPageSafety: GleanCustomDistribution;
    mgmtMenuItemUsedExport: GleanEventNoExtras;
    mgmtMenuItemUsedExportComplete: GleanEventNoExtras;
    mgmtMenuItemUsedImportCsvComplete: GleanEventNoExtras;
    mgmtMenuItemUsedImportFromBrowser: GleanEventNoExtras;
    mgmtMenuItemUsedImportFromCsv: GleanEventNoExtras;
    mgmtMenuItemUsedPreferences: GleanEventNoExtras;
    newNewLogin: GleanEventNoExtras;
    numImprovedGeneratedPasswords: Record<"false"|"true", GleanCounter>;
    numSavedPasswords: GleanQuantity;
    openManagementAboutprotections: GleanEventNoExtras;
    openManagementAutocomplete: GleanEventNoExtras;
    openManagementContextmenu: GleanEventNoExtras;
    openManagementDirect: GleanEventNoExtras;
    openManagementMainmenu: GleanEventNoExtras;
    openManagementPageinfo: GleanEventNoExtras;
    openManagementPreferences: GleanEventNoExtras;
    openManagementSnippet: GleanEventNoExtras;
    openSiteExistingLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    osAuthEnabled: GleanBoolean;
    potentiallyBreachedPasswords: GleanQuantity;
    primaryPasswordPrompt: GleanEventWithExtras<{ result?: string, source?: string, trigger?: string }>;
    promptRememberAction: GleanCustomDistribution;
    promptShownOsReauth: GleanEventWithExtras<{ result?: string, trigger?: string }>;
    promptUpdateAction: GleanCustomDistribution;
    reauthenticateMasterPassword: GleanEventWithExtras<{ auto_admin?: string, require_signon?: string, value?: string }>;
    reauthenticateOsAuth: GleanEventWithExtras<{ auto_admin?: string, require_signon?: string, value?: string }>;
    requireOsReauthToggle: GleanEventWithExtras<{ toggle_state?: string|boolean }>;
    rustInitStatus: GleanEventWithExtras<{ backend?: string, create_rust_store_ms?: string|number, error_kind?: string, init_rust_components_ms?: string|number, result?: string, total_ms?: string|number }>;
    rustMigrationLoginError: GleanEventWithExtras<{ error_message?: string, metric_version?: string, run_id?: string }>;
    rustMigrationStatus: GleanEventWithExtras<{ attempt?: string|number, deferral_reason?: string, duration_ms?: string|number, end_state?: string, error_message?: string, metric_version?: string, number_of_logins_migrated?: string|number, number_of_logins_quarantined?: string|number, number_of_logins_to_migrate?: string|number, number_of_vulnerable_passwords?: string|number, primary_password_deferrals?: string|number, primary_password_set?: string|boolean, run_id?: string }>;
    rustRestoreLoginError: GleanEventWithExtras<{ error_message?: string, metric_version?: string, run_id?: string }>;
    rustRestoreStatus: GleanEventWithExtras<{ attempt?: string|number, duration_ms?: string|number, end_state?: string, error_message?: string, metric_version?: string, number_of_logins_added?: string|number, number_of_logins_failed?: string|number, number_of_logins_skipped?: string|number, number_of_logins_to_delete?: string|number, number_of_logins_to_restore?: string|number, number_of_logins_updated?: string|number, primary_password_set?: string|boolean, restore_version?: string|number, run_id?: string, state?: string }>;
    rustStorageCryptoError: GleanEventWithExtras<{ direction?: string, error_kind?: string, operation?: string }>;
    rustStoreDecryptability: GleanEventWithExtras<{ error_kind?: string, result?: string, total?: string|number, undecryptable?: string|number }>;
    saveExistingLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    saveNewLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    savedLoginUsedAuthLogin: GleanEventWithExtras<{ filled?: string|boolean }>;
    savedLoginUsedFormLogin: GleanEventWithExtras<{ filled?: string|boolean }>;
    savedLoginUsedFormPassword: GleanEventWithExtras<{ filled?: string|boolean }>;
    savedLoginUsedPromptLogin: GleanEventWithExtras<{ filled?: string|boolean }>;
    savingEnabled: GleanBoolean;
    selectExistingLogin: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    showPassword: GleanEventWithExtras<{ breached?: string|boolean, vulnerable?: string|boolean }>;
    signupFormDetection: GleanTimingDistribution;
    sortList: GleanEventWithExtras<{ sort_key?: string }>;
    storageOperationTime: GleanEventWithExtras<{ backend?: string, duration_ms?: string|number, operation?: string }>;
  }

  relayIntegration: {
    clickedFillUsername: GleanEventWithExtras<{ error_code?: string, value?: string }>;
    clickedOfferRelay: GleanEventWithExtras<{ scenario?: string, value?: string }>;
    disabledOptInPanel: GleanEventWithExtras<{ value?: string }>;
    disabledPrefChange: GleanEventNoExtras;
    enabledOptInPanel: GleanEventWithExtras<{ value?: string }>;
    enabledPrefChange: GleanEventNoExtras;
    getUnlimitedMasksReusePanel: GleanEventWithExtras<{ value?: string }>;
    placedEmailMask: GleanEventWithExtras<{ error_code?: string, value?: string }>;
    postponedOptInPanel: GleanEventWithExtras<{ value?: string }>;
    reuseMaskReusePanel: GleanEventWithExtras<{ value?: string }>;
    shownFillUsername: GleanEventWithExtras<{ error_code?: string, value?: string }>;
    shownOfferRelay: GleanEventWithExtras<{ scenario?: string, value?: string }>;
    shownOptInPanel: GleanEventWithExtras<{ value?: string }>;
    shownReusePanel: GleanEventWithExtras<{ error_code?: string, value?: string }>;
  }

  pdfjs: {
    buttons: Record<"cursor_hand_tool"|"cursor_select_tool"|"document_properties"|"first_page"|"last_page"|"page_rotate_ccw"|"page_rotate_cw"|"presentation_mode"|"presentation_mode_keyboard"|"scroll_horizontal"|"scroll_page"|"scroll_vertical"|"scroll_wrapped"|"spread_even"|"spread_none"|"spread_odd"|"view_bookmark", GleanCounter>;
    editing: Record<"freetext"|"ink"|"print"|"save"|"signature"|"stamp", GleanCounter>;
    geckoview: Record<"download_failed"|"download_succeeded"|"download_tapped"|"open_in_app_always"|"open_in_app_just_once"|"open_in_app_tapped"|"save_as_pdf_tapped", GleanCounter>;
    stamp: Record<"alt_text_cancel"|"alt_text_decorative"|"alt_text_description"|"alt_text_edit"|"alt_text_keyboard"|"alt_text_save"|"alt_text_tooltip"|"inserted_image", GleanCounter>;
    tagged: GleanCounter;
    timeToView: GleanCustomDistribution;
    used: GleanCounter;
  }

  pdfjsComment: {
    edit: Record<"deleted"|"edited", GleanCounter>;
    save: GleanEventWithExtras<{ deleted?: string|number, edited?: string|number }>;
    sidebar: GleanEventWithExtras<{ comments_count?: string|number }>;
  }

  pdfjsEditingHighlight: {
    color: Record<"blue"|"green"|"pink"|"red"|"yellow", GleanCounter>;
    colorChanged: GleanCounter;
    deleted: GleanCounter;
    edited: GleanCounter;
    kind: Record<"free_highlight"|"highlight", GleanCounter>;
    method: Record<"context_menu"|"floating_button"|"main_toolbar", GleanCounter>;
    numberOfColors: Record<"five"|"four"|"one"|"three"|"two", GleanCounter>;
    print: GleanCounter;
    save: GleanCounter;
    thickness: GleanCustomDistribution;
    thicknessChanged: GleanCounter;
    toggleVisibility: GleanCounter;
  }

  pdfjsImage: {
    addImageClick: GleanEventNoExtras;
    added: Record<"with_alt_text"|"without_alt_text", GleanCounter>;
    altTextEdit: Record<"ai_generation"|"ask_to_edit", GleanBoolean>;
    iconClick: GleanEventNoExtras;
    imageAdded: GleanEventWithExtras<{ alt_text_modal?: string|boolean, alt_text_type?: string }>;
    imageSelected: GleanEventWithExtras<{ alt_text_modal?: string|boolean }>;
  }

  pdfjsImageAltText: {
    aiGenerationCheck: GleanEventWithExtras<{ status?: string|boolean }>;
    calloutDismissed: GleanEventNoExtras;
    calloutDisplayed: GleanEventNoExtras;
    dismiss: GleanEventWithExtras<{ alt_text_type?: string, flow?: string }>;
    imageStatusLabelClicked: GleanEventWithExtras<{ label?: string }>;
    imageStatusLabelDisplayed: GleanEventWithExtras<{ label?: string }>;
    info: GleanEventWithExtras<{ topic?: string }>;
    modelDeleted: GleanEventNoExtras;
    modelDownloadComplete: GleanEventNoExtras;
    modelDownloadError: GleanEventWithExtras<{ error?: string }>;
    modelDownloadStart: GleanEventNoExtras;
    modelResult: GleanEventWithExtras<{ length?: string|number, time?: string|number }>;
    save: GleanEventWithExtras<{ alt_text_type?: string, flow?: string }>;
    settingsAiGenerationCheck: GleanEventWithExtras<{ status?: string|boolean }>;
    settingsDisplayed: GleanEventNoExtras;
    settingsEditAltTextCheck: GleanEventWithExtras<{ status?: string|boolean }>;
    userEdit: GleanEventWithExtras<{ total_words?: string|number, words_added?: string|number, words_removed?: string|number }>;
  }

  pdfjsOrganize: {
    action: Record<"copy"|"cut"|"delete"|"export_selected"|"merge"|"move"|"paste"|"save", GleanCounter>;
  }

  pdfjsSignature: {
    added: GleanEventWithExtras<{ has_alt_text?: string|number, has_no_alt_text?: string|number }>;
    clear: Record<"draw"|"text"|"type", GleanCounter>;
    created: GleanEventWithExtras<{ description_changed?: string|boolean, saved?: string|boolean, saved_count?: string|number, type?: string }>;
    deleteSaved: GleanEventWithExtras<{ saved_count?: string|number }>;
    editDescription: Record<"saved"|"unsaved", GleanCounter>;
    inserted: GleanEventWithExtras<{ has_been_saved?: string|boolean, has_description?: string|boolean }>;
  }

  pictureinpicture: {
    backgroundTabPlayingDuration: GleanTimingDistribution;
    closedMethodApi: GleanEventNoExtras;
    closedMethodBrowserCrash: GleanEventNoExtras;
    closedMethodCloseButton: GleanEventNoExtras;
    closedMethodClosePlayerShortcut: GleanEventNoExtras;
    closedMethodContextMenu: GleanEventNoExtras;
    closedMethodForegrounded: GleanEventNoExtras;
    closedMethodFullscreen: GleanEventNoExtras;
    closedMethodPagehide: GleanEventNoExtras;
    closedMethodSetupFailure: GleanEventNoExtras;
    closedMethodShortcut: GleanEventNoExtras;
    closedMethodUnpip: GleanEventNoExtras;
    closedMethodUrlBar: GleanEventNoExtras;
    closedMethodVideoElEmptied: GleanEventNoExtras;
    closedMethodVideoElRemove: GleanEventNoExtras;
    createPlayer: GleanEventWithExtras<{ ccEnabled?: string|boolean, height?: string|number, screenX?: string|number, screenY?: string|number, value?: string, webVTTSubtitles?: string|boolean, width?: string|number }>;
    disrespectDisableUrlBar: GleanEventNoExtras;
    foregroundTabPlayingDuration: GleanTimingDistribution;
    fullscreenPlayer: GleanEventWithExtras<{ enter?: string|boolean, value?: string }>;
    mostConcurrentPlayers: GleanQuantity;
    openedMethodApi: GleanEventWithExtras<{ callout?: string|boolean, disableDialog?: string|boolean, firstTimeToggle?: string|boolean }>;
    openedMethodAutoPip: GleanEventWithExtras<{ callout?: string|boolean, disableDialog?: string|boolean, firstTimeToggle?: string|boolean }>;
    openedMethodContextMenu: GleanEventWithExtras<{ callout?: string|boolean, disableDialog?: string|boolean, firstTimeToggle?: string|boolean }>;
    openedMethodShortcut: GleanEventWithExtras<{ callout?: string|boolean, disableDialog?: string|boolean, firstTimeToggle?: string|boolean }>;
    openedMethodToggle: GleanEventWithExtras<{ callout?: string|boolean, disableDialog?: string|boolean, firstTimeToggle?: string|boolean }>;
    openedMethodUrlBar: GleanEventWithExtras<{ callout?: string|boolean, disableDialog?: string|boolean, firstTimeToggle?: string|boolean }>;
    resizePlayer: GleanEventWithExtras<{ height?: string|number, value?: string, width?: string|number }>;
    sawToggleToggle: GleanEventWithExtras<{ firstTime?: string|boolean }>;
    subtitlesShownSubtitles: GleanEventWithExtras<{ webVTTSubtitles?: string|boolean }>;
    toggleEnabled: GleanBoolean;
    windowOpenDuration: GleanTimingDistribution;
  }

  pictureinpictureSettings: {
    disablePlayer: GleanEventNoExtras;
    disableSettings: GleanEventNoExtras;
    enableAutotriggerSettings: GleanEventNoExtras;
    enableSettings: GleanEventNoExtras;
  }

  pageIcon: {
    fitIconCount: GleanCounter;
    smallIconCount: GleanCounter;
  }

  pageLanguage: {
    languages: Record<"app_locale"|"de"|"en"|"es"|"fr"|"hi"|"other_1"|"other_2"|"other_3"|"pl"|"pt"|"zh", GleanQuantity>;
  }

  places: {
    annosPagesCount: GleanCustomDistribution;
    backupsBookmarkstree: GleanTimingDistribution;
    backupsDaysfromlast: GleanTimingDistribution;
    backupsTojson: GleanTimingDistribution;
    bookmarksCount: GleanCustomDistribution;
    connectionOpen: GleanDualLabeledCounter;
    databaseFaviconsFilesize: GleanMemoryDistribution;
    databaseFilesize: GleanMemoryDistribution;
    databaseSemanticHistoryDefragmentTime: GleanTimingDistribution;
    databaseSemanticHistoryFilesize: GleanMemoryDistribution;
    databaseSemanticHistoryNumEntries: GleanQuantity;
    databaseSemanticHistoryReindexTime: GleanTimingDistribution;
    databaseSemanticHistoryWastedPercentage: GleanQuantity;
    expirationStepsToClean: GleanCustomDistribution;
    exportTohtml: GleanTimingDistribution;
    frecencyRecalcChunkTime: GleanTimingDistribution;
    idleFrecencyDecayTime: GleanTimingDistribution;
    idleMaintenanceTime: GleanTimingDistribution;
    keywordsCount: GleanCustomDistribution;
    maintenanceDaysfromlast: GleanTimingDistribution;
    mostRecentExpiredVisit: GleanTimingDistribution;
    pagesCount: GleanCustomDistribution;
    pagesNeedFrecencyRecalculation: GleanQuantity;
    placesDatabaseCorruptionHandlingStage: Record<string, GleanString>;
    previousdayVisits: GleanQuantity;
    semanticHistoryChunkCalculateTime: GleanTimingDistribution;
    semanticHistoryFindChunksTime: GleanTimingDistribution;
    semanticHistoryIndexingStopped: Record<"failsafe"|"soft", GleanCounter>;
    semanticHistoryMaxChunksCount: GleanQuantity;
    sortedBookmarksPerc: GleanCustomDistribution;
    sponsoredVisitNoTriggeringUrl: GleanCounter;
    taggedBookmarksPerc: GleanCustomDistribution;
    tagsCount: GleanCustomDistribution;
  }

  printing: {
    dialogOpenedViaPreviewTm: GleanCounter;
    dialogViaPreviewCancelledTm: GleanCounter;
    error: Record<"ABORT"|"FAILURE"|"FALLBACK_PAPER_LIST"|"GFX_PRINTER_COULD_NOT_OPEN_FILE"|"GFX_PRINTER_DOC_IS_BUSY"|"GFX_PRINTER_ENDDOC"|"GFX_PRINTER_NAME_NOT_FOUND"|"GFX_PRINTER_NO_PRINTER_AVAILABLE"|"GFX_PRINTER_STARTDOC"|"GFX_PRINTER_STARTPAGE"|"LAST_USED_PRINTER"|"NOT_AVAILABLE"|"NOT_IMPLEMENTED"|"OUT_OF_MEMORY"|"PAPER_MARGINS"|"PRINTER_LIST"|"PRINTER_PROPERTIES"|"PRINTER_SETTINGS"|"PRINT_DESTINATIONS"|"PRINT_PREVIEW"|"UNEXPECTED"|"UNWRITEABLE_MARGIN", GleanCounter>;
    previewCancelledTm: GleanCounter;
    previewOpenedTm: GleanCounter;
    settingsChanged: Record<string, GleanCounter>;
    silentPrint: GleanCounter;
    targetType: Record<"pdf_file"|"pdf_unknown"|"unknown"|"xps_file", GleanCounter>;
  }

  power: {
    cpuTimeBogusValues: GleanCounter;
    cpuTimePerProcessTypeMs: Record<"extension"|"gmplugin"|"gpu"|"inference"|"parent.active"|"parent.active.playing-audio"|"parent.active.playing-video"|"parent.inactive"|"parent.inactive.playing-audio"|"parent.inactive.playing-video"|"prealloc"|"privilegedabout"|"rdd"|"socket"|"utility"|"web.background"|"web.background-perceivable"|"web.foreground", GleanCounter>;
    cpuTimePerTrackerTypeMs: Record<"ad"|"analytics"|"cryptomining"|"fingerprinting"|"social"|"unknown", GleanCounter>;
    energyPerProcessType: Record<"extension"|"gmplugin"|"gpu"|"inference"|"parent.active"|"parent.active.playing-audio"|"parent.active.playing-video"|"parent.inactive"|"parent.inactive.playing-audio"|"parent.inactive.playing-video"|"prealloc"|"privilegedabout"|"rdd"|"socket"|"utility"|"web.background"|"web.background-perceivable"|"web.foreground", GleanCounter>;
    gpuTimeBogusValues: GleanCounter;
    gpuTimePerProcessTypeMs: Record<"extension"|"gmplugin"|"gpu"|"inference"|"parent.active"|"parent.active.playing-audio"|"parent.active.playing-video"|"parent.inactive"|"parent.inactive.playing-audio"|"parent.inactive.playing-video"|"prealloc"|"privilegedabout"|"rdd"|"socket"|"utility"|"web.background"|"web.background-perceivable"|"web.foreground", GleanCounter>;
    totalCpuTimeMs: GleanCounter;
    totalGpuTimeMs: GleanCounter;
    totalThreadWakeups: GleanCounter;
    wakeupsPerProcessType: Record<"extension"|"gmplugin"|"gpu"|"inference"|"parent.active"|"parent.active.playing-audio"|"parent.active.playing-video"|"parent.inactive"|"parent.inactive.playing-audio"|"parent.inactive.playing-video"|"prealloc"|"privilegedabout"|"rdd"|"socket"|"utility"|"web.background"|"web.background-perceivable"|"web.foreground", GleanCounter>;
  }

  powerBattery: {
    percentageWhenUserActive: GleanCustomDistribution;
  }

  powerCpuMsPerThread: {
    contentBackground: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    contentForeground: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    gpuProcess: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    inferenceProcess: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    parentActive: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    parentInactive: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
  }

  powerWakeupsPerThread: {
    contentBackground: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    contentForeground: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    gpuProcess: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    inferenceProcess: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    parentActive: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
    parentInactive: Record<"androidui"|"asynclogger"|"audioipc"|"audioipc_callback_rpc"|"audioipc_client_callback"|"audioipc_client_rpc"|"audioipc_devicecollection_rpc"|"audioipc_server_callback"|"audioipc_server_rpc"|"backgroundthreadpool"|"bgiothreadpool"|"bgreadurls"|"bhmgr_monitor"|"bhmgr_processor"|"cameras_ipc"|"canvasrenderer"|"capturethread"|"classifier_update"|"com_mta"|"compositor"|"convolverworker"|"cookie"|"cubeboperation"|"datachannel_io"|"dns_resolver"|"dom_worker"|"dom_worklet"|"domcachethread"|"extensionprotocolhandler"|"font_loader"|"fontenumthread"|"fs_broker"|"geckomain"|"gmpthread"|"graphrunner"|"hrtfdatabaseldr"|"html5_parser"|"imagebridgechld"|"imageio"|"indexeddb"|"indexeddb_io"|"initfontlist"|"inotifyeventthread"|"ipc_i_o_child"|"ipc_i_o_parent"|"ipc_launch"|"ipdl_background"|"js_watchdog"|"jump_list"|"libwebrtcmodulethread"|"link_monitor"|"ls_thread"|"mdns_service"|"mediacache"|"mediadecoderstatemachine"|"mediapdecoder"|"mediasupervisor"|"mediatimer"|"mediatrackgrph"|"memorypoller"|"mozstorage"|"mtransport"|"netlink_monitor"|"onnx_worker"|"pacerthread"|"permission"|"playeventsound"|"processhangmon"|"profilerchild"|"proxyresolution"|"quotamanager_io"|"registerfonts"|"remotebackbuffer"|"remotelzystream"|"remvidchild"|"renderer"|"sandboxreporter"|"savescripts"|"socket_thread"|"softwarevsyncthread"|"sqldb_content-prefs_sqlite"|"sqldb_cookies_sqlite"|"sqldb_formhistory_sqlite"|"ssl_cert"|"startupcache"|"streamtrans"|"stylethread"|"swcomposite"|"taskcontroller"|"timer"|"toastbgthread"|"trr_background"|"untrusted_modules"|"url_classifier"|"videocapture"|"vsynciothread"|"webrtccallthread"|"webrtcworker"|"wincompositor"|"windowsvsyncthread"|"winwindowocclusioncalc"|"worker_launcher"|"wrrenderbackend"|"wrscenebuilder"|"wrscenebuilderlp"|"wrworker"|"wrworkerlp", GleanCounter>;
  }

  readermode: {
    buttonClick: GleanEventWithExtras<{ label?: string }>;
    downloadResult: GleanCustomDistribution;
    parseResult: GleanCustomDistribution;
    viewOff: GleanEventWithExtras<{ reader_time?: string, scroll_position?: string, subcategory?: string }>;
    viewOn: GleanEventWithExtras<{ reader_time?: string, scroll_position?: string, subcategory?: string }>;
  }

  brokenSiteReport: {
    breakageCategory: GleanString;
    description: GleanText;
    url: GleanUrl;
  }

  brokenSiteReportBrowserInfo: {
    addons: GleanObject;
    experiments: GleanObject;
  }

  brokenSiteReportBrowserInfoApp: {
    defaultLocales: GleanStringList;
    defaultUseragentString: GleanText;
    fissionEnabled: GleanBoolean;
  }

  brokenSiteReportBrowserInfoGraphics: {
    devicePixelRatio: GleanString;
    devicesJson: GleanText;
    driversJson: GleanText;
    featuresJson: GleanText;
    hasTouchScreen: GleanBoolean;
    monitorsJson: GleanText;
  }

  brokenSiteReportBrowserInfoPrefs: {
    cookieBehavior: GleanQuantity;
    forcedAcceleratedLayers: GleanBoolean;
    globalPrivacyControlEnabled: GleanBoolean;
    installtriggerEnabled: GleanBoolean;
    opaqueResponseBlocking: GleanBoolean;
    resistFingerprintingEnabled: GleanBoolean;
    softwareWebrender: GleanBoolean;
    thirdPartyCookieBlockingEnabled: GleanBoolean;
    thirdPartyCookieBlockingEnabledInPbm: GleanBoolean;
  }

  brokenSiteReportBrowserInfoSecurity: {
    antispyware: GleanStringList;
    antivirus: GleanStringList;
    firewall: GleanStringList;
  }

  brokenSiteReportBrowserInfoSystem: {
    isTablet: GleanBoolean;
    memory: GleanQuantity;
  }

  brokenSiteReportTabInfo: {
    languages: GleanStringList;
    useragentString: GleanText;
  }

  brokenSiteReportTabInfoAntitracking: {
    blockList: GleanString;
    blockedOrigins: GleanStringList;
    btpHasPurgedSite: GleanBoolean;
    btpPurgeHistory: GleanObject;
    etpCategory: GleanString;
    hasMixedActiveContentBlocked: GleanBoolean;
    hasMixedDisplayContentBlocked: GleanBoolean;
    hasTrackingContentBlocked: GleanBoolean;
    isPrivateBrowsing: GleanBoolean;
  }

  brokenSiteReportTabInfoFrameworks: {
    fastclick: GleanBoolean;
    marfeel: GleanBoolean;
    mobify: GleanBoolean;
  }

  webcompatreporting: {
    learnMore: GleanEventNoExtras;
    opened: GleanEventWithExtras<{ source?: string }>;
    previewed: GleanEventNoExtras;
    reasonDropdown: GleanEventWithExtras<{ setting?: string }>;
    send: GleanEventWithExtras<{ sent_with_blocked_trackers?: string|boolean }>;
    sendMoreInfo: GleanEventNoExtras;
  }

  applicationReputation: {
    binaryArchive: Record<"DmgFile"|"OtherBinaryFile"|"RarFile"|"ZipFile", GleanCounter>;
    binaryType: Record<"BinaryFile"|"MissingFilename"|"MozNonBinaryFile"|"NonBinaryFile"|"UnknownFile", GleanCounter>;
    local: GleanCustomDistribution;
    reason: Record<"DPDisabled"|"DangerousHostPrefOff"|"DangerousPrefOff"|"InternalError"|"LocalBlocklist"|"LocalWhitelist"|"NetworkError"|"NonBinaryFile"|"NotSet"|"RemoteLookupDisabled"|"UncommonPrefOff"|"UnwantedPrefOff"|"VerdictDangerous"|"VerdictDangerousHost"|"VerdictSafe"|"VerdictUncommon"|"VerdictUnknown"|"VerdictUnrecognized"|"VerdictUnwanted", GleanCounter>;
    remoteLookupResponseTime: GleanTimingDistribution;
    remoteLookupTimeout: Record<"false"|"true", GleanCounter>;
    server: GleanCustomDistribution;
    server2: Record<"ErrAlreadyConnected"|"ErrConnectionRefused"|"ErrDNSLookupQueue"|"ErrNetInadequate"|"ErrNetInterrupt"|"ErrNetPartial"|"ErrNetReset"|"ErrNetTimeout"|"ErrNotConnected"|"ErrOffline"|"ErrOthers"|"ErrPortAccess"|"ErrProxyConnection"|"ErrUnknownHost"|"ErrUnknownProxyHost"|"FailGetChannel"|"FailGetResponse"|"HTTP1xx"|"HTTP204"|"HTTP2xx"|"HTTP3xx"|"HTTP400"|"HTTP403"|"HTTP404"|"HTTP408"|"HTTP413"|"HTTP4xx"|"HTTP502_504_511"|"HTTP503"|"HTTP505"|"HTTP5xx"|"HTTPOthers"|"ResponseValid", GleanCounter>;
    serverVerdict: GleanCustomDistribution;
    serverVerdict2: GleanDualLabeledCounter;
    shouldBlock: Record<"false"|"true", GleanCounter>;
  }

  characteristics: {
    anyPointerType: GleanQuantity;
    audioChannels: GleanQuantity;
    audioCompressorGainReduction: GleanString;
    audioFingerprint: GleanQuantity;
    audioFingerprint2: GleanString;
    audioFloatFrequencySum: GleanString;
    audioFloatTimeDomainSum: GleanString;
    audioFrames: GleanQuantity;
    audioRate: GleanQuantity;
    audioUniqueSamples: GleanQuantity;
    availHeight: GleanQuantity;
    availLeft: GleanQuantity;
    availTop: GleanQuantity;
    availWidth: GleanQuantity;
    buildDate: GleanQuantity;
    cameraCount: GleanQuantity;
    canvasDpr: GleanString;
    canvasFeatureStatus: GleanString;
    canvasdata1: GleanString;
    canvasdata10: GleanString;
    canvasdata10Raw: GleanText;
    canvasdata10Software: GleanString;
    canvasdata10SoftwareRaw: GleanText;
    canvasdata11Webgl: GleanString;
    canvasdata11WebglRaw: GleanText;
    canvasdata11WebglSoftware: GleanString;
    canvasdata11WebglSoftwareRaw: GleanText;
    canvasdata12Fingerprintjs1: GleanString;
    canvasdata12Fingerprintjs1Raw: GleanText;
    canvasdata12Fingerprintjs1Software: GleanString;
    canvasdata12Fingerprintjs1SoftwareRaw: GleanText;
    canvasdata13Fingerprintjs2: GleanString;
    canvasdata13Fingerprintjs2Raw: GleanText;
    canvasdata13Fingerprintjs2Software: GleanString;
    canvasdata13Fingerprintjs2SoftwareRaw: GleanText;
    canvasdata1Raw: GleanText;
    canvasdata1Software: GleanString;
    canvasdata1SoftwareRaw: GleanText;
    canvasdata2: GleanString;
    canvasdata2Raw: GleanText;
    canvasdata2Software: GleanString;
    canvasdata2SoftwareRaw: GleanText;
    canvasdata3: GleanString;
    canvasdata3Raw: GleanText;
    canvasdata3Software: GleanString;
    canvasdata3SoftwareRaw: GleanText;
    canvasdata4: GleanString;
    canvasdata4Raw: GleanText;
    canvasdata4Software: GleanString;
    canvasdata4SoftwareRaw: GleanText;
    canvasdata5: GleanString;
    canvasdata5Raw: GleanText;
    canvasdata5Software: GleanString;
    canvasdata5SoftwareRaw: GleanText;
    canvasdata6: GleanString;
    canvasdata6Raw: GleanText;
    canvasdata6Software: GleanString;
    canvasdata6SoftwareRaw: GleanText;
    canvasdata7: GleanString;
    canvasdata7Raw: GleanText;
    canvasdata7Software: GleanString;
    canvasdata7SoftwareRaw: GleanText;
    canvasdata8: GleanString;
    canvasdata8Raw: GleanText;
    canvasdata8Software: GleanString;
    canvasdata8SoftwareRaw: GleanText;
    canvasdata9: GleanString;
    canvasdata9Raw: GleanText;
    canvasdata9Software: GleanString;
    canvasdata9SoftwareRaw: GleanText;
    changedMediaPrefs: GleanString;
    channel: GleanString;
    clientIdentifier: GleanUuid;
    clientrectsElementGbcr01: GleanString;
    clientrectsElementGbcr02: GleanString;
    clientrectsElementGbcr03: GleanString;
    clientrectsElementGbcr04: GleanString;
    clientrectsElementGbcr05: GleanString;
    clientrectsElementGbcr06: GleanString;
    clientrectsElementGbcr07: GleanString;
    clientrectsElementGbcr08: GleanString;
    clientrectsElementGbcr09: GleanString;
    clientrectsElementGbcr10: GleanString;
    clientrectsElementGbcr11: GleanString;
    clientrectsElementGbcr12: GleanString;
    clientrectsElementGcr01: GleanString;
    clientrectsElementGcr02: GleanString;
    clientrectsElementGcr03: GleanString;
    clientrectsElementGcr04: GleanString;
    clientrectsElementGcr05: GleanString;
    clientrectsElementGcr06: GleanString;
    clientrectsElementGcr07: GleanString;
    clientrectsElementGcr08: GleanString;
    clientrectsElementGcr09: GleanString;
    clientrectsElementGcr10: GleanString;
    clientrectsElementGcr11: GleanString;
    clientrectsElementGcr12: GleanString;
    clientrectsEmoji01: GleanString;
    clientrectsEmoji02: GleanString;
    clientrectsEmoji03: GleanString;
    clientrectsEmoji04: GleanString;
    clientrectsEmoji05: GleanString;
    clientrectsEmoji06: GleanString;
    clientrectsEmojiFontFamily: GleanString;
    clientrectsGhostDimensions: GleanString;
    clientrectsKnownDimensions: GleanString;
    clientrectsRangeGbcr01: GleanString;
    clientrectsRangeGbcr02: GleanString;
    clientrectsRangeGbcr03: GleanString;
    clientrectsRangeGbcr04: GleanString;
    clientrectsRangeGbcr05: GleanString;
    clientrectsRangeGbcr06: GleanString;
    clientrectsRangeGbcr07: GleanString;
    clientrectsRangeGbcr08: GleanString;
    clientrectsRangeGbcr09: GleanString;
    clientrectsRangeGbcr10: GleanString;
    clientrectsRangeGbcr11: GleanString;
    clientrectsRangeGbcr12: GleanString;
    clientrectsRangeGcr01: GleanString;
    clientrectsRangeGcr02: GleanString;
    clientrectsRangeGcr03: GleanString;
    clientrectsRangeGcr04: GleanString;
    clientrectsRangeGcr05: GleanString;
    clientrectsRangeGcr06: GleanString;
    clientrectsRangeGcr07: GleanString;
    clientrectsRangeGcr08: GleanString;
    clientrectsRangeGcr09: GleanString;
    clientrectsRangeGcr10: GleanString;
    clientrectsRangeGcr11: GleanString;
    clientrectsRangeGcr12: GleanString;
    clientrectsTextFontFamily: GleanString;
    colorAccentcolor: GleanQuantity;
    colorAccentcolortext: GleanQuantity;
    colorCanvas: GleanQuantity;
    colorCanvastext: GleanQuantity;
    colorHighlight: GleanQuantity;
    colorHighlighttext: GleanQuantity;
    colorScheme: GleanQuantity;
    colorSelecteditem: GleanQuantity;
    colorSelecteditemtext: GleanQuantity;
    cpuArch: GleanString;
    cpuModel: GleanString;
    cssSystemColors: GleanText;
    cssSystemFonts: GleanText;
    errors: GleanText;
    firefoxBinaryArch: GleanString;
    fontDefaultDefaultGroup: GleanString;
    fontDefaultModified: GleanQuantity;
    fontDefaultWestern: GleanString;
    fontHinting: GleanString;
    fontMinimumSizeDefaultGroup: GleanString;
    fontMinimumSizeModified: GleanQuantity;
    fontMinimumSizeWestern: GleanString;
    fontNameListCursiveModified: GleanQuantity;
    fontNameListEmojiModified: GleanBoolean;
    fontNameListMonospaceModified: GleanQuantity;
    fontNameListSansSerifModified: GleanQuantity;
    fontNameListSerifModified: GleanQuantity;
    fontNameMonospaceDefaultGroup: GleanString;
    fontNameMonospaceModified: GleanQuantity;
    fontNameMonospaceWestern: GleanString;
    fontNameSansSerifDefaultGroup: GleanString;
    fontNameSansSerifModified: GleanQuantity;
    fontNameSansSerifWestern: GleanString;
    fontNameSerifDefaultGroup: GleanString;
    fontNameSerifModified: GleanQuantity;
    fontNameSerifWestern: GleanString;
    fontRgbaOrder: GleanString;
    fontSizeMonospaceDefaultGroup: GleanString;
    fontSizeMonospaceModified: GleanQuantity;
    fontSizeMonospaceWestern: GleanString;
    fontSizeVariableDefaultGroup: GleanString;
    fontSizeVariableModified: GleanQuantity;
    fontSizeVariableWestern: GleanString;
    fontSmoothingType: GleanQuantity;
    fontsFpjsAllowlisted: GleanString;
    fontsFpjsNonallowlisted: GleanString;
    fontsVariantAAllowlisted: GleanString;
    fontsVariantANonallowlisted: GleanString;
    fontsVariantBAllowlisted: GleanString;
    fontsVariantBNonallowlisted: GleanString;
    fontsVariantCAllowlisted: GleanString;
    fontsVariantCNonallowlisted: GleanString;
    fontsVariantDAllowlisted: GleanString;
    fontsVariantDNonallowlisted: GleanString;
    fontsVariantEAllowlisted: GleanString;
    fontsVariantENonallowlisted: GleanString;
    fontsVariantFAllowlisted: GleanString;
    fontsVariantFNonallowlisted: GleanString;
    fontsVariantGAllowlisted: GleanString;
    fontsVariantGNonallowlisted: GleanString;
    fontsVariantHAllowlisted: GleanString;
    fontsVariantHNonallowlisted: GleanString;
    fontsVariantIAllowlisted: GleanString;
    fontsVariantINonallowlisted: GleanString;
    fpuControlState: GleanString;
    gamepads: GleanStringList;
    gl2Alpha: GleanString;
    gl2AlphaSoftware: GleanString;
    gl2Antialias: GleanString;
    gl2AntialiasSoftware: GleanString;
    gl2ContextType: GleanString;
    gl2ContextTypeSoftware: GleanString;
    gl2Extensions: GleanText;
    gl2ExtensionsRaw: GleanText;
    gl2ExtensionsRawSoftware: GleanText;
    gl2ExtensionsSoftware: GleanText;
    gl2FragmentShader: GleanString;
    gl2FragmentShaderSoftware: GleanString;
    gl2MinimalSource: GleanText;
    gl2MinimalSourceSoftware: GleanText;
    gl2Params: GleanText;
    gl2ParamsExtensions: GleanText;
    gl2ParamsExtensionsSoftware: GleanText;
    gl2ParamsSoftware: GleanText;
    gl2PrecisionFragment: GleanText;
    gl2PrecisionFragmentSoftware: GleanText;
    gl2PrecisionVertex: GleanText;
    gl2PrecisionVertexSoftware: GleanText;
    gl2Renderer: GleanString;
    gl2RendererRaw: GleanString;
    gl2RendererRawSoftware: GleanString;
    gl2RendererSoftware: GleanString;
    gl2Vendor: GleanString;
    gl2VendorRaw: GleanString;
    gl2VendorRawSoftware: GleanString;
    gl2VendorSoftware: GleanString;
    gl2VersionRaw: GleanString;
    gl2VersionRawSoftware: GleanString;
    gl2VertexShader: GleanString;
    gl2VertexShaderSoftware: GleanString;
    glAlpha: GleanString;
    glAlphaSoftware: GleanString;
    glAntialias: GleanString;
    glAntialiasSoftware: GleanString;
    glContextType: GleanString;
    glContextTypeSoftware: GleanString;
    glExtensions: GleanText;
    glExtensionsRaw: GleanText;
    glExtensionsRawSoftware: GleanText;
    glExtensionsSoftware: GleanText;
    glFragmentShader: GleanString;
    glFragmentShaderSoftware: GleanString;
    glMinimalSource: GleanText;
    glMinimalSourceSoftware: GleanText;
    glParams: GleanText;
    glParamsExtensions: GleanText;
    glParamsExtensionsSoftware: GleanText;
    glParamsSoftware: GleanText;
    glPrecisionFragment: GleanText;
    glPrecisionFragmentSoftware: GleanText;
    glPrecisionVertex: GleanText;
    glPrecisionVertexSoftware: GleanText;
    glRenderer: GleanString;
    glRendererRaw: GleanString;
    glRendererRawSoftware: GleanString;
    glRendererSoftware: GleanString;
    glVendor: GleanString;
    glVendorRaw: GleanString;
    glVendorRawSoftware: GleanString;
    glVendorSoftware: GleanString;
    glVersionRaw: GleanString;
    glVersionRawSoftware: GleanString;
    glVertexShader: GleanString;
    glVertexShaderSoftware: GleanString;
    groupCount: GleanQuantity;
    groupCountWoSpeakers: GleanQuantity;
    iceOrder: GleanQuantity;
    iceSd: GleanQuantity;
    innerHeight: GleanQuantity;
    innerWidth: GleanQuantity;
    intlLocale: GleanString;
    invertedColors: GleanBoolean;
    jsErrors: GleanText;
    keyboardLayout: GleanString;
    languages: GleanString;
    machineModelName: GleanString;
    mathOps: GleanText;
    mathOpsFdlibm: GleanText;
    mathOpsFdlibm2: GleanText;
    mathml1: GleanString;
    mathml10: GleanString;
    mathml2: GleanString;
    mathml3: GleanString;
    mathml4: GleanString;
    mathml5: GleanString;
    mathml6: GleanString;
    mathml7: GleanString;
    mathml8: GleanString;
    mathml9: GleanString;
    mathmlDiagFontFamily: GleanString;
    mathmlDiagPrefsModified: GleanString;
    mathmlDiagValues: GleanText;
    maxTouchPoints: GleanQuantity;
    mediaCapabilitiesH264: GleanText;
    mediaCapabilitiesNotEfficient: GleanText;
    mediaCapabilitiesNotSmooth: GleanText;
    mediaCapabilitiesUnsupported: GleanText;
    microphoneCount: GleanQuantity;
    missingFonts: GleanText;
    monochrome: GleanBoolean;
    motionDecimals: GleanQuantity;
    motionFreq: GleanQuantity;
    orientationDecimals: GleanQuantity;
    orientationFreq: GleanQuantity;
    orientationabsDecimals: GleanQuantity;
    orientationabsFreq: GleanQuantity;
    osDistro: GleanString;
    osDistroId: GleanString;
    osDistroVersion: GleanString;
    osName: GleanString;
    osVersion: GleanString;
    oscpu: GleanString;
    outerHeight: GleanQuantity;
    outerWidth: GleanQuantity;
    pdfViewer: GleanBoolean;
    pixelRatio: GleanString;
    platform: GleanString;
    pointerHeight: GleanQuantity;
    pointerPressure: GleanString;
    pointerTangentinalPressure: GleanString;
    pointerTiltx: GleanQuantity;
    pointerTilty: GleanQuantity;
    pointerTwist: GleanQuantity;
    pointerType: GleanQuantity;
    pointerWidth: GleanQuantity;
    prefersContrast: GleanQuantity;
    prefersReducedMotion: GleanBoolean;
    prefersReducedTransparency: GleanBoolean;
    prefsBlockPopups: GleanBoolean;
    prefsBrowserDisplayUseDocumentFonts: GleanBoolean;
    prefsGeneralAutoscroll: GleanBoolean;
    prefsGeneralSmoothscroll: GleanBoolean;
    prefsIntlAcceptLanguages: GleanString;
    prefsMediaEmeEnabled: GleanBoolean;
    prefsNetworkCookieCookiebehavior: GleanQuantity;
    prefsOverlayScrollbars: GleanBoolean;
    prefsPrivacyDonottrackheaderEnabled: GleanBoolean;
    prefsPrivacyGlobalprivacycontrolEnabled: GleanBoolean;
    prefsZoomTextOnly: GleanBoolean;
    processorCount: GleanQuantity;
    screenHeight: GleanQuantity;
    screenWidth: GleanQuantity;
    screens: GleanText;
    sdpCodecList: GleanText;
    sizeMode: GleanQuantity;
    speakerCount: GleanQuantity;
    storageQuota: GleanQuantity;
    submissionSchema: GleanQuantity;
    svgBbox: GleanString;
    svgComputedTextLength: GleanString;
    svgEmojiSet: GleanString;
    svgExtentOfChar: GleanString;
    svgSubstringLength: GleanString;
    systemLocale: GleanString;
    targetFrameRate: GleanQuantity;
    textAntiAliasing: GleanString;
    timezone: GleanString;
    timezoneOffsetWeb: GleanString;
    timezoneWeb: GleanString;
    touchRotationAngle: GleanString;
    useDocumentColors: GleanBoolean;
    userAgent: GleanText;
    usingAcceleratedCanvas: GleanBoolean;
    version: GleanString;
    voicesAllSsdeep: GleanString;
    voicesCount: GleanQuantity;
    voicesDefault: GleanString;
    voicesLocalCount: GleanQuantity;
    voicesLocalSsdeep: GleanString;
    voicesNonlocalSsdeep: GleanString;
    voicesSample: GleanText;
    voicesSha1: GleanText;
    webauthnCapabilities: GleanText;
    wgpuIsFallbackAdapter: GleanBoolean;
    wgpuMaxbindgroups: GleanQuantity;
    wgpuMaxbindgroupsplusvertexbuffers: GleanQuantity;
    wgpuMaxbindingsperbindgroup: GleanQuantity;
    wgpuMaxbuffersize: GleanQuantity;
    wgpuMaxcolorattachmentbytespersample: GleanQuantity;
    wgpuMaxcolorattachments: GleanQuantity;
    wgpuMaxcomputeinvocationsperworkgroup: GleanQuantity;
    wgpuMaxcomputeworkgroupsizex: GleanQuantity;
    wgpuMaxcomputeworkgroupsizey: GleanQuantity;
    wgpuMaxcomputeworkgroupsizez: GleanQuantity;
    wgpuMaxcomputeworkgroupsperdimension: GleanQuantity;
    wgpuMaxcomputeworkgroupstoragesize: GleanQuantity;
    wgpuMaxdynamicstoragebuffersperpipelinelayout: GleanQuantity;
    wgpuMaxdynamicuniformbuffersperpipelinelayout: GleanQuantity;
    wgpuMaxinterstageshadervariables: GleanQuantity;
    wgpuMaxsampledtexturespershaderstage: GleanQuantity;
    wgpuMaxsamplerspershaderstage: GleanQuantity;
    wgpuMaxstoragebufferbindingsize: GleanQuantity;
    wgpuMaxstoragebufferspershaderstage: GleanQuantity;
    wgpuMaxstoragetexturespershaderstage: GleanQuantity;
    wgpuMaxtexturearraylayers: GleanQuantity;
    wgpuMaxtexturedimension1d: GleanQuantity;
    wgpuMaxtexturedimension2d: GleanQuantity;
    wgpuMaxtexturedimension3d: GleanQuantity;
    wgpuMaxuniformbufferbindingsize: GleanQuantity;
    wgpuMaxuniformbufferspershaderstage: GleanQuantity;
    wgpuMaxvertexattributes: GleanQuantity;
    wgpuMaxvertexbufferarraystride: GleanQuantity;
    wgpuMaxvertexbuffers: GleanQuantity;
    wgpuMinstoragebufferoffsetalignment: GleanQuantity;
    wgpuMinuniformbufferoffsetalignment: GleanQuantity;
    wgpuMissingFeatures: GleanString;
    zoomCount: GleanQuantity;
  }

  fingerprintingProtection: {
    canvasNoiseCalculateTime2: GleanTimingDistribution;
  }

  autocomplete: {
    dropdownClosed: GleanEventWithExtras<{ close_reason?: string, flow_id?: string, record_type?: string }>;
    dropdownShown: GleanEventWithExtras<{ flow_id?: string, record_type?: string, reopened_after_removal?: string|boolean }>;
    recordDialogInteraction: GleanEventWithExtras<{ flow_id?: string, interaction_type?: string, record_type?: string, update_type?: string }>;
    recordInteraction: GleanEventWithExtras<{ flow_id?: string, interaction_type?: string, record_type?: string }>;
  }

  browserSearchinit: {
    engineInvalidWebextension: Record<string, GleanQuantity>;
    insecureOpensearchEngineCount: GleanQuantity;
    insecureOpensearchUpdateCount: GleanQuantity;
    secureOpensearchEngineCount: GleanQuantity;
    secureOpensearchUpdateCount: GleanQuantity;
  }

  searchCounts: {
    hiddenEngines: Record<"disabled"|"oneOff", GleanQuantity>;
    totals: Record<"addon"|"appProvidedConfig"|"openSearch"|"policy"|"user"|"userInstalledConfig", GleanQuantity>;
  }

  searchEngineDefault: {
    changed: GleanEventWithExtras<{ change_reason?: string, new_display_name?: string, new_engine_id?: string, new_load_path?: string, new_submission_url?: string, previous_engine_id?: string }>;
    displayName: GleanString;
    engineId: GleanString;
    loadPath: GleanString;
    overriddenByThirdParty: GleanBoolean;
    partnerCode: GleanString;
    providerId: GleanString;
    submissionUrl: GleanUrl;
  }

  searchEnginePrivate: {
    changed: GleanEventWithExtras<{ change_reason?: string, new_display_name?: string, new_engine_id?: string, new_load_path?: string, new_submission_url?: string, previous_engine_id?: string }>;
    displayName: GleanString;
    engineId: GleanString;
    loadPath: GleanString;
    overriddenByThirdParty: GleanBoolean;
    partnerCode: GleanString;
    providerId: GleanString;
    submissionUrl: GleanUrl;
  }

  searchService: {
    initializationStatus: Record<"failedFetchEngines"|"failedLoadEngines"|"failedLoadSettingsAddonManager"|"failedSettings"|"settingsCorrupt"|"success", GleanCounter>;
    startupTime: GleanTimingDistribution;
  }

  searchSuggestions: {
    latency: Record<string, GleanTimingDistribution>;
  }

  legacyTelemetry: {
    clientId: GleanUuid;
    profileGroupId: GleanUuid;
    sessionId: GleanUuid;
    sessionStartDate: GleanDatetime;
  }

  onboardingOptOut: {
    activeExperiments: GleanObject;
    activeRollouts: GleanObject;
    enrollmentsMap: GleanObject;
  }

  startupIo: {
    read: Record<"sessionRestore"|"windowVisible", GleanQuantity>;
    write: Record<"sessionRestore"|"windowVisible", GleanQuantity>;
  }

  telemetry: {
    archiveCheckingOverQuota: GleanTimingDistribution;
    archiveDirectoriesCount: GleanCustomDistribution;
    archiveEvictedOldDirs: GleanCustomDistribution;
    archiveEvictedOverQuota: GleanCustomDistribution;
    archiveEvictingDirs: GleanTimingDistribution;
    archiveEvictingOverQuota: GleanTimingDistribution;
    archiveOldestDirectoryAge: GleanCustomDistribution;
    archiveScanPingCount: GleanCustomDistribution;
    archiveSessionPingCount: GleanCounter;
    archiveSize: GleanMemoryDistribution;
    compress: GleanTimingDistribution;
    dataUploadOptin: GleanBoolean;
    discardedArchivedPingsSize: GleanMemoryDistribution;
    discardedPendingPingsSize: GleanMemoryDistribution;
    discardedSendPingsSize: GleanMemoryDistribution;
    eventPingSent: Record<"max"|"periodic"|"shutdown", GleanCounter>;
    eventRecordingError: Record<"Expired"|"Extra"|"ExtraKey"|"UnknownEvent"|"Value", GleanCounter>;
    eventRegistrationError: Record<"Category"|"ExtraKeys"|"Method"|"Name"|"Object"|"Other", GleanCounter>;
    invalidPayloadSubmitted: GleanCounter;
    invalidPingTypeSubmitted: Record<string, GleanCounter>;
    pendingCheckingOverQuota: GleanTimingDistribution;
    pendingEvictingOverQuota: GleanTimingDistribution;
    pendingLoadFailureParse: GleanCounter;
    pendingLoadFailureRead: GleanCounter;
    pendingPingsAge: GleanTimingDistribution;
    pendingPingsEvictedOverQuota: GleanCustomDistribution;
    pendingPingsSize: GleanMemoryDistribution;
    pingEvictedForServerErrors: GleanCounter;
    pingSizeExceededArchived: GleanCounter;
    pingSizeExceededPending: GleanCounter;
    pingSizeExceededSend: GleanCounter;
    pingSubmissionWaitingClientid: GleanCounter;
    sendFailure: GleanTimingDistribution;
    sendFailureType: Record<"abort"|"eChannelOpen"|"eOK"|"eRedirect"|"eRequest"|"eTerminated"|"eTooLate"|"eUnreachable"|"timeout", GleanCounter>;
    sendFailureTypePerPing: GleanDualLabeledCounter;
    sendSuccess: GleanTimingDistribution;
    stringify: GleanTimingDistribution;
    success: Record<"false"|"true", GleanCounter>;
  }

  termsofuse: {
    date: GleanDatetime;
    version: GleanQuantity;
  }

  thirdPartyModules: {
    blockedModules: GleanStringList;
    modules: GleanObject;
    processes: GleanObject;
  }

  usage: {
    appBuild: GleanString;
    appChannel: GleanString;
    appDisplayVersion: GleanString;
    distributionId: GleanString;
    firstRunDate: GleanDatetime;
    isDefaultBrowser: GleanBoolean;
    os: GleanString;
    osVersion: GleanString;
    profileGroupId: GleanUuid;
    profileId: GleanUuid;
    reason: GleanString;
    windowsBackupEnabled: GleanBoolean;
    windowsBackupError: GleanString;
    windowsBuildNumber: GleanQuantity;
    windowsUserProfileAgeInDays: GleanQuantity;
  }

  telemetryTest: {
    test1Object1: GleanEventWithExtras<{ key1?: string, key2?: string, value?: string }>;
    test2Object1: GleanEventWithExtras<{ key1?: string, key2?: string, value?: string }>;
    test2Object2: GleanEventWithExtras<{ key1?: string, key2?: string, value?: string }>;
  }

  thumbnails: {
    captureCanvasDrawTime: GleanTimingDistribution;
    captureDoneReason2: GleanCustomDistribution;
    capturePageLoadTime: GleanTimingDistribution;
    captureQueueTime: GleanTimingDistribution;
    captureTime: GleanTimingDistribution;
    queueSizeOnCapture: GleanCustomDistribution;
    storeTime: GleanTimingDistribution;
  }

  translations: {
    enginePerformance: GleanEventWithExtras<{ average_words_per_request?: string|number, average_words_per_second?: string|number, from_language?: string, to_language?: string, total_completed_requests?: string|number, total_inference_seconds?: string|number, total_translated_words?: string|number }>;
    error: GleanEventWithExtras<{ flow_id?: string, reason?: string }>;
    identifyPageLanguage: GleanEventWithExtras<{ confident?: string|boolean, extracted_code_units?: string|number, html_lang_attribute?: string, identification_time?: string|number, identified_language?: string, is_lang_attribute_valid?: string|boolean, lang_tags_match?: string|boolean }>;
    pruneOutdatedAttachments: GleanEventWithExtras<{ duration_ms?: string|number, identifier?: string, pruned_bytes?: string|number, pruned_count?: string|number }>;
    requestCount: Record<"about_translations"|"full_page"|"select", GleanCounter>;
    restorePage: GleanEventWithExtras<{ flow_id?: string }>;
    translationRequest: GleanEventWithExtras<{ auto_translate?: string|boolean, document_language?: string, flow_id?: string, from_language?: string, request_target?: string, source_text_code_units?: string|number, source_text_word_count?: string|number, to_language?: string }>;
  }

  translationsAboutTranslationsPage: {
    clearSourceTextButton: GleanEventWithExtras<{ flow_id?: string }>;
    closeCompanionButton: GleanEventWithExtras<{ flow_id?: string }>;
    copyButton: GleanEventWithExtras<{ flow_id?: string }>;
    featureBlockedInfoMessage: GleanEventWithExtras<{ flow_id?: string }>;
    languageLoadErrorMessage: GleanEventWithExtras<{ flow_id?: string }>;
    open: GleanEventWithExtras<{ flow_id?: string, open_location?: string }>;
    policyDisabledInfoMessage: GleanEventWithExtras<{ flow_id?: string }>;
    swapButton: GleanEventWithExtras<{ flow_id?: string }>;
    tryAgainButton: GleanEventWithExtras<{ flow_id?: string }>;
    unblockFeature: GleanEventWithExtras<{ flow_id?: string }>;
    unsupportedInfoMessage: GleanEventWithExtras<{ flow_id?: string }>;
    unsupportedLanguageMessage: GleanEventWithExtras<{ detected_language?: string, flow_id?: string, source_text_code_units?: string|number, source_text_word_count?: string|number }>;
  }

  translationsFeature: {
    disable: GleanEventNoExtras;
    enable: GleanEventNoExtras;
    reset: GleanEventNoExtras;
  }

  translationsPanel: {
    aboutTranslations: GleanEventWithExtras<{ flow_id?: string }>;
    alwaysOfferTranslations: GleanEventWithExtras<{ flow_id?: string, toggled_on?: string|boolean }>;
    alwaysTranslateLanguage: GleanEventWithExtras<{ flow_id?: string, language?: string, toggled_on?: string|boolean }>;
    cancelButton: GleanEventWithExtras<{ flow_id?: string }>;
    changeFromLanguage: GleanEventWithExtras<{ flow_id?: string, language?: string }>;
    changeSourceLanguageButton: GleanEventWithExtras<{ flow_id?: string }>;
    changeToLanguage: GleanEventWithExtras<{ flow_id?: string, language?: string }>;
    close: GleanEventWithExtras<{ flow_id?: string }>;
    closeFromLanguageMenu: GleanEventWithExtras<{ flow_id?: string }>;
    closeSettingsMenu: GleanEventWithExtras<{ flow_id?: string }>;
    closeToLanguageMenu: GleanEventWithExtras<{ flow_id?: string }>;
    companionButton: GleanEventWithExtras<{ flow_id?: string }>;
    dismissErrorButton: GleanEventWithExtras<{ flow_id?: string }>;
    learnMore: GleanEventWithExtras<{ flow_id?: string }>;
    manageLanguages: GleanEventWithExtras<{ flow_id?: string }>;
    neverTranslateLanguage: GleanEventWithExtras<{ flow_id?: string, language?: string, toggled_on?: string|boolean }>;
    neverTranslateSite: GleanEventWithExtras<{ flow_id?: string, toggled_on?: string|boolean }>;
    open: GleanEventWithExtras<{ auto_show?: string|boolean, document_language?: string, flow_id?: string, opened_from?: string, view_name?: string }>;
    openFromLanguageMenu: GleanEventWithExtras<{ flow_id?: string }>;
    openSettingsMenu: GleanEventWithExtras<{ flow_id?: string }>;
    openToLanguageMenu: GleanEventWithExtras<{ flow_id?: string }>;
    restorePageButton: GleanEventWithExtras<{ flow_id?: string }>;
    translateButton: GleanEventWithExtras<{ flow_id?: string }>;
  }

  translationsSelectTranslationsPanel: {
    aboutTranslations: GleanEventWithExtras<{ flow_id?: string }>;
    cancelButton: GleanEventWithExtras<{ flow_id?: string }>;
    changeFromLanguage: GleanEventWithExtras<{ document_language?: string, flow_id?: string, language?: string, previous_language?: string }>;
    changeToLanguage: GleanEventWithExtras<{ flow_id?: string, language?: string }>;
    close: GleanEventWithExtras<{ flow_id?: string }>;
    copyButton: GleanEventWithExtras<{ flow_id?: string }>;
    doneButton: GleanEventWithExtras<{ flow_id?: string }>;
    initializationFailureMessage: GleanEventWithExtras<{ flow_id?: string }>;
    open: GleanEventWithExtras<{ document_language?: string, flow_id?: string, from_language?: string, text_source?: string, to_language?: string }>;
    openSettingsMenu: GleanEventWithExtras<{ flow_id?: string }>;
    translateButton: GleanEventWithExtras<{ detected_language?: string, flow_id?: string, from_language?: string, to_language?: string }>;
    translateFullPageButton: GleanEventWithExtras<{ flow_id?: string }>;
    translationFailureMessage: GleanEventWithExtras<{ flow_id?: string, from_language?: string, to_language?: string }>;
    translationSettings: GleanEventWithExtras<{ flow_id?: string }>;
    tryAgainButton: GleanEventWithExtras<{ flow_id?: string }>;
    unsupportedLanguageMessage: GleanEventWithExtras<{ detected_language?: string, document_language?: string, flow_id?: string }>;
  }

  urlclassifier: {
    asyncClassifylocalTime: GleanTimingDistribution;
    checkChannelHelperTime: GleanTimingDistribution;
    checkChannelHelperWorkerTime: GleanTimingDistribution;
    clCheckTime: GleanTimingDistribution;
    clKeyedUpdateTime: Record<string, GleanTimingDistribution>;
    completeRemoteStatus2: Record<string, GleanCustomDistribution>;
    completeServerResponseTime: Record<string, GleanTimingDistribution>;
    completeTimeout: GleanDualLabeledCounter;
    completion: GleanEventWithExtras<{ hit?: string|boolean, table_name?: string }>;
    completionError: GleanCustomDistribution;
    globalCacheHit: Record<"custom_normal"|"custom_private"|"other_normal"|"other_private"|"standard_normal"|"standard_private"|"strict_normal"|"strict_private", GleanCounter>;
    globalCacheMiss: Record<"custom_normal"|"custom_private"|"other_normal"|"other_private"|"standard_normal"|"standard_private"|"strict_normal"|"strict_private", GleanCounter>;
    lookupHit: Record<"ads-track-digest256"|"analytics-track-digest256"|"anti-fraud-track-digest256"|"base-cryptomining-track-digest256"|"base-email-track-digest256"|"base-fingerprinting-track-digest256"|"base-track-digest256"|"consent-manager-track-digest256"|"content-cryptomining-track-digest256"|"content-email-track-digest256"|"content-fingerprinting-track-digest256"|"content-track-digest256"|"goog-badbinurl-proto"|"goog-downloadwhite-proto"|"goog-harmful-proto"|"goog-malware-proto"|"goog-phish-proto"|"goog-unwanted-proto"|"google-trackwhite-digest256"|"googpub-phish-proto"|"mozstd-trackwhite-digest256"|"social-track-digest256"|"social-tracking-protection-digest256"|"social-tracking-protection-facebook-digest256"|"social-tracking-protection-linkedin-digest256"|"social-tracking-protection-twitter-digest256"|"test-malware-simple"|"test-unwanted-simple", GleanCounter>;
    lookupMiss: Record<"ads-track-digest256"|"analytics-track-digest256"|"anti-fraud-track-digest256"|"base-cryptomining-track-digest256"|"base-email-track-digest256"|"base-fingerprinting-track-digest256"|"base-track-digest256"|"consent-manager-track-digest256"|"content-cryptomining-track-digest256"|"content-email-track-digest256"|"content-fingerprinting-track-digest256"|"content-track-digest256"|"goog-badbinurl-proto"|"goog-downloadwhite-proto"|"goog-harmful-proto"|"goog-malware-proto"|"goog-phish-proto"|"goog-unwanted-proto"|"google-trackwhite-digest256"|"googpub-phish-proto"|"mozstd-trackwhite-digest256"|"social-track-digest256"|"social-tracking-protection-digest256"|"social-tracking-protection-facebook-digest256"|"social-tracking-protection-linkedin-digest256"|"social-tracking-protection-twitter-digest256"|"test-malware-simple"|"test-unwanted-simple", GleanCounter>;
    lookupTime2: GleanTimingDistribution;
    realtimeSimulationRequestCount: Record<"custom_normal"|"custom_private"|"other_normal"|"other_private"|"standard_normal"|"standard_private"|"strict_normal"|"strict_private", GleanCounter>;
    realtimeSimulationRequestSize: Record<"custom_normal"|"custom_private"|"other_normal"|"other_private"|"standard_normal"|"standard_private"|"strict_normal"|"strict_private", GleanCounter>;
    realtimeSimulationResponseSize: Record<"custom_normal"|"custom_private"|"other_normal"|"other_private"|"standard_normal"|"standard_private"|"strict_normal"|"strict_private", GleanCounter>;
    shutdownTime: GleanTimingDistribution;
    threathitNetworkError: GleanCustomDistribution;
    threathitRemoteStatus: GleanCustomDistribution;
    uiEvents: GleanCustomDistribution;
    updateError: Record<string, GleanCustomDistribution>;
    updateRemoteNetworkError: Record<string, GleanCustomDistribution>;
    updateRemoteStatus2: Record<string, GleanCustomDistribution>;
    updateServerResponseTime: Record<string, GleanTimingDistribution>;
    updateTimeout: Record<string, GleanCustomDistribution>;
    vlpsConstructTime: GleanTimingDistribution;
    vlpsFallocateTime: GleanTimingDistribution;
    vlpsFileloadTime: GleanTimingDistribution;
    vlpsMetadataCorrupt: Record<"false"|"true", GleanCounter>;
  }

  findbar: {
    findNext: GleanCounter;
    findPrev: GleanCounter;
    highlightAll: GleanCounter;
    matchCase: GleanCounter;
    matchDiacritics: GleanCounter;
    shown: GleanCounter;
    wholeWords: GleanCounter;
  }

  securityDohNeterror: {
    clickAddExceptionButton: GleanEventWithExtras<{ mode?: string, provider_key?: string, skip_reason?: string, value?: string }>;
    clickContinueButton: GleanEventWithExtras<{ mode?: string, provider_key?: string, skip_reason?: string, value?: string }>;
    clickDisableWarning: GleanEventWithExtras<{ mode?: string, provider_key?: string, skip_reason?: string, value?: string }>;
    clickLearnMoreLink: GleanEventWithExtras<{ mode?: string, provider_key?: string, skip_reason?: string, value?: string }>;
    clickSettingsButton: GleanEventWithExtras<{ mode?: string, provider_key?: string, skip_reason?: string, value?: string }>;
    clickTryAgainButton: GleanEventWithExtras<{ mode?: string, provider_key?: string, skip_reason?: string, value?: string }>;
    loadDohwarning: GleanEventWithExtras<{ mode?: string|number, provider_key?: string, skip_reason?: string, value?: string }>;
  }

  securityUiCerterror: {
    clickAdvancedButton: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickAutoReportCb: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickClipboardButtonBot: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickClipboardButtonTop: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickErrorCodeLink: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickExceptionButton: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickLearnMoreLink: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickReturnButtonAdv: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    clickReturnButtonTop: GleanEventWithExtras<{ has_sts?: string|boolean, is_frame?: string|boolean, value?: string }>;
    loadAboutcerterror: GleanEventWithExtras<{ channel_status?: string|number, has_sts?: string|boolean, hyphen_compat?: string|boolean, is_frame?: string|boolean, issued_by_cca?: string|boolean, value?: string }>;
  }

  securityUiNeterror: {
    alternateHostSuggested: GleanCounter;
    clickAdvancedButton: GleanEventWithExtras<{ is_frame?: string|boolean, value?: string }>;
    clickDnsSuggestionLink: GleanEventWithExtras<{ is_frame?: string|boolean, value?: string }>;
    clickLearnMoreLink: GleanEventWithExtras<{ is_frame?: string|boolean, value?: string }>;
    clickReturnButtonAdv: GleanEventWithExtras<{ is_frame?: string|boolean, value?: string }>;
    clickTryAgainButton: GleanEventWithExtras<{ is_frame?: string|boolean, value?: string }>;
    loadAboutneterror: GleanEventWithExtras<{ captive_portal_state?: string, channel_status?: string|number, is_frame?: string|boolean, no_connectivity?: string|boolean, trr_only?: string|boolean, value?: string }>;
    searchCtaAction: Record<"host"|"keywords"|"none", GleanCounter>;
    searchCtaClickAborted: Record<"connectivity_lost", GleanCounter>;
    searchCtaClicked: GleanCounter;
    searchCtaExit: GleanEventWithExtras<{ cta_shown?: string|boolean, reason?: string, suggestion_shown?: string|boolean }>;
    searchCtaReason: Record<"connectivity_unconfirmed"|"decision_timed_out"|"engine_not_general"|"host_unusable"|"keywords_found"|"no_meaningful_keywords"|"no_path"|"not_top_level"|"search_unavailable", GleanCounter>;
    searchCtaShown: GleanCounter;
  }

  securityUiTlserror: {
    loadAbouttlserror: GleanEventWithExtras<{ channel_status?: string|number, is_frame?: string|boolean, value?: string }>;
  }

  browserUtils: {
    categoryConsumerResult: GleanDualLabeledCounter;
    categoryDispatchError: GleanEventWithExtras<{ category?: string, consumer?: string, errorName?: string, fileName?: string, lineNumber?: string|number, module?: string }>;
  }

  mozstorage: {
    sqlitejsmTransactionTimeout: Record<string, GleanCounter>;
  }

  region: {
    fetchResult: GleanCustomDistribution;
    fetchTime: GleanTimingDistribution;
    homeRegion: GleanString;
    storeRegionResult: Record<"ignoredUnitedStatesIncorrectTimezone"|"setForRestOfWorld"|"setForUnitedStates", GleanCounter>;
  }

  firstStartup: {
    categoryTasksTime: GleanQuantity;
    deleteTasksTime: GleanQuantity;
    elapsed: GleanQuantity;
    newProfile: GleanBoolean;
    nimbusInitTime: GleanQuantity;
    nimbusLoaderInitTime: GleanQuantity;
    nimbusManagerInitTime: GleanQuantity;
    nimbusStoreInitTime: GleanQuantity;
    statusCode: GleanQuantity;
  }

  jsonfile: {
    loadAutofillprofiles: GleanEventWithExtras<{ value?: string }>;
    loadLogins: GleanEventWithExtras<{ value?: string }>;
  }

  newtabPage: {
    blockedSitesCount: GleanCustomDistribution;
    pinnedSitesCount: GleanCustomDistribution;
  }

  popupNotification: {
    dismissal: Record<string, GleanTimingDistribution>;
    mainAction: Record<string, GleanTimingDistribution>;
    stats: Record<string, GleanCustomDistribution>;
  }

  serviceRequest: {
    bypassProxyInfo: GleanEventWithExtras<{ source?: string, type?: string, value?: string }>;
  }

  defaultagent: {
    daysSinceLastAppLaunch: GleanQuantity;
  }

  install: {
    fromMsi: GleanBoolean;
    hasWinPackageId: GleanBoolean;
    installerType: GleanString;
    silent: GleanBoolean;
    winPackageFamilyName: GleanString;
  }

  notification: {
    action: GleanString;
    showSuccess: GleanBoolean;
  }

  system: {
    osVersion: GleanString;
    previousOsVersion: GleanString;
    appleModelId: GleanString;
    hasWinPackageId: GleanBoolean;
    isWow64: GleanBoolean;
    isWowArm64: GleanBoolean;
    memory: GleanQuantity;
    virtualMemory: GleanQuantity;
    winPackageFamilyName: GleanString;
  }

  systemDefault: {
    browser: GleanString;
    pdfHandler: GleanString;
    previousBrowser: GleanString;
  }

  systemPin: {
    isTaskbarPinned: GleanString;
    previousIsTaskbarPinned: GleanString;
  }

  addons: {
    activeAddons: GleanObject;
    activeGMPlugins: GleanObject;
    theme: GleanObject;
  }

  addonsManager: {
    compatibilityCheckEnabled: GleanBoolean;
    exception: GleanObject;
    install: GleanEventWithExtras<{ addon_id?: string, addon_type?: string, download_time?: string|number, error?: string, install_id?: string, install_origins?: string, num_strings?: string|number, site_permission?: string, source?: string, source_method?: string, step?: string, updated_from?: string }>;
    installStats: GleanEventWithExtras<{ addon_id?: string, addon_type?: string, hashed_addon_id?: string, taar_based?: string, utm_campaign?: string, utm_content?: string, utm_medium?: string, utm_source?: string }>;
    manage: GleanEventWithExtras<{ addon_id?: string, addon_type?: string, blocklist_state?: string, method?: string, num_strings?: string|number, source?: string, source_method?: string }>;
    reportSuspiciousSite: GleanEventWithExtras<{ permission_type?: string, suspicious_site?: string }>;
    startupTimeline: Record<"AMI_startup_begin"|"AMI_startup_end"|"XPI_bootstrap_addons_begin"|"XPI_bootstrap_addons_end"|"XPI_finalUIStartup"|"XPI_startup_begin"|"XPI_startup_end", GleanQuantity>;
    update: GleanEventWithExtras<{ addon_id?: string, addon_type?: string, download_time?: string|number, error?: string, install_id?: string, install_origins?: string, num_strings?: string|number, site_permission?: string, source?: string, source_method?: string, step?: string, updated_from?: string }>;
    xpistatesWriteErrors: GleanEventWithExtras<{ error_type?: string, profile_state?: string }>;
  }

  blocklist: {
    addonBlockChange: GleanEventWithExtras<{ addon_version?: string, blocklist_state?: string, hours_since?: string, mlbf_generation?: string, mlbf_last_time?: string, mlbf_softblocks_generation?: string, mlbf_softblocks_source?: string, mlbf_source?: string, object?: string, signed_date?: string, value?: string }>;
    enabled: GleanBoolean;
    lastModifiedRsAddonsMblf: GleanDatetime;
    mlbfGenerationTime: GleanDatetime;
    mlbfSoftblocksGenerationTime: GleanDatetime;
    mlbfSoftblocksSource: GleanString;
    mlbfSource: GleanString;
    mlbfStashTimeNewest: GleanDatetime;
    mlbfStashTimeOldest: GleanDatetime;
  }

  xpiDatabase: {
    lateLoad: GleanText;
    lateStack: GleanText;
    parses: GleanTimingDistribution;
    rebuilds: Record<"XPIDB_rebuildBadJSON_MS"|"XPIDB_rebuildReadFailed_MS"|"XPIDB_rebuildUnreadableDB_MS", GleanTimingDistribution>;
    startupError: GleanString;
    startupLoadReasons: GleanStringList;
    syncStack: GleanText;
  }

  backgroundNotificationHelper: {
    toggled: Record<"disabled"|"enabled", GleanCounter>;
    wake: GleanCounter;
    wakeMessages: GleanCustomDistribution;
    wakeNotifications: GleanCustomDistribution;
  }

  update: {
    autoDownload: GleanBoolean;
    backgroundUpdate: GleanBoolean;
    canUsuallyApplyUpdates: GleanBoolean;
    canUsuallyCheckForUpdates: GleanBoolean;
    canUsuallyStageUpdates: GleanBoolean;
    canUsuallyUseBits: GleanBoolean;
    channel: GleanString;
    enabled: GleanBoolean;
    serviceEnabled: GleanBoolean;
    autoDisableStagedUpdates: GleanEventNoExtras;
    autoReenableStagedUpdates: GleanEventNoExtras;
    bitsResultComplete: GleanCustomDistribution;
    bitsResultPartial: GleanCustomDistribution;
    blocked: GleanCounter;
    canUseBitsExternal: Record<"CanUseBits"|"NoBits_FeatureOff"|"NoBits_NotWindows"|"NoBits_OtherUser"|"NoBits_Pref"|"NoBits_Proxy", GleanCounter>;
    canUseBitsNotify: Record<"CanUseBits"|"NoBits_FeatureOff"|"NoBits_NotWindows"|"NoBits_OtherUser"|"NoBits_Pref"|"NoBits_Proxy", GleanCounter>;
    canUseBitsSubsequent: Record<"CanUseBits"|"NoBits_FeatureOff"|"NoBits_NotWindows"|"NoBits_OtherUser"|"NoBits_Pref"|"NoBits_Proxy", GleanCounter>;
    cannotStageExternal: GleanCounter;
    cannotStageNotify: GleanCounter;
    cannotStageSubsequent: GleanCounter;
    checkCodeExternal: GleanCustomDistribution;
    checkCodeNotify: GleanCustomDistribution;
    checkCodeSubsequent: GleanCustomDistribution;
    checkExtendedErrorExternal: Record<string, GleanCounter>;
    checkExtendedErrorNotify: Record<string, GleanCounter>;
    checkExtendedErrorSubsequent: Record<string, GleanCounter>;
    checkNoUpdateExternal: GleanCounter;
    checkNoUpdateNotify: GleanCounter;
    checkNoUpdateSubsequent: GleanCounter;
    downloadCodeComplete: GleanCustomDistribution;
    downloadCodePartial: GleanCustomDistribution;
    downloadCodeUnknown: GleanCustomDistribution;
    invalidLastupdatetimeExternal: GleanCounter;
    invalidLastupdatetimeNotify: GleanCounter;
    invalidLastupdatetimeSubsequent: GleanCounter;
    langpackOvertime: GleanTimingDistribution;
    lastNotifyIntervalDaysExternal: GleanTimingDistribution;
    lastNotifyIntervalDaysNotify: GleanTimingDistribution;
    lastNotifyIntervalDaysSubsequent: GleanTimingDistribution;
    notPrefUpdateAutoExternal: GleanCounter;
    notPrefUpdateAutoNotify: GleanCounter;
    notPrefUpdateAutoSubsequent: GleanCounter;
    notPrefUpdateServiceEnabledExternal: GleanCounter;
    notPrefUpdateServiceEnabledNotify: GleanCounter;
    notPrefUpdateServiceEnabledSubsequent: GleanCounter;
    notPrefUpdateStagingEnabledExternal: GleanCounter;
    notPrefUpdateStagingEnabledNotify: GleanCounter;
    notPrefUpdateStagingEnabledSubsequent: GleanCounter;
    notificationBadgeShown: Record<"available"|"manual"|"otherinstance"|"restart"|"unsupported", GleanCounter>;
    notificationDismissed: Record<"available"|"manual"|"otherinstance"|"restart"|"unsupported", GleanCounter>;
    notificationMainActionDoorhanger: Record<"available"|"manual"|"otherinstance"|"restart"|"unsupported", GleanCounter>;
    notificationMainActionMenu: Record<"available"|"manual"|"otherinstance"|"restart"|"unsupported", GleanCounter>;
    notificationShown: Record<"available"|"manual"|"otherinstance"|"restart"|"unsupported", GleanCounter>;
    pingCountExternal: GleanCounter;
    pingCountNotify: GleanCounter;
    pingCountSubsequent: GleanCounter;
    prefServiceErrorsExternal: GleanCustomDistribution;
    prefServiceErrorsNotify: GleanCustomDistribution;
    prefServiceErrorsSubsequent: GleanCustomDistribution;
    prefUpdateCancelationsExternal: GleanCustomDistribution;
    prefUpdateCancelationsNotify: GleanCustomDistribution;
    prefUpdateCancelationsSubsequent: GleanCustomDistribution;
    previousBuildId: GleanString;
    previousChannel: GleanString;
    previousVersion: GleanString;
    serviceInstalledExternal: Record<"false"|"true", GleanCounter>;
    serviceInstalledNotify: Record<"false"|"true", GleanCounter>;
    serviceInstalledSubsequent: Record<"false"|"true", GleanCounter>;
    serviceManuallyUninstalledExternal: GleanCounter;
    serviceManuallyUninstalledNotify: GleanCounter;
    serviceManuallyUninstalledSubsequent: GleanCounter;
    stateCodeCompleteStage: GleanCustomDistribution;
    stateCodeCompleteStartup: GleanCustomDistribution;
    stateCodePartialStage: GleanCustomDistribution;
    stateCodePartialStartup: GleanCustomDistribution;
    stateCodeUnknownStage: GleanCustomDistribution;
    stateCodeUnknownStartup: GleanCustomDistribution;
    stateWriteFailure: GleanCounter;
    statusErrorCode: GleanDualLabeledCounter;
    statusErrorCodeCompleteStage: GleanCustomDistribution;
    statusErrorCodeCompleteStartup: GleanCustomDistribution;
    statusErrorCodePartialStage: GleanCustomDistribution;
    statusErrorCodePartialStartup: GleanCustomDistribution;
    statusErrorCodeUnknownStage: GleanCustomDistribution;
    statusErrorCodeUnknownStartup: GleanCustomDistribution;
    targetBuildId: GleanString;
    targetChannel: GleanString;
    targetDisplayVersion: GleanString;
    targetVersion: GleanString;
    unableToApplyExternal: GleanCounter;
    unableToApplyNotify: GleanCounter;
    unableToApplySubsequent: GleanCounter;
    updateOutcome: GleanEventWithExtras<{ can_stage?: string|boolean, is_background?: string|boolean, is_patch?: string|boolean, is_success?: string|boolean, previous_version?: string, target_version?: string, total_retries?: string|number }>;
    bitsError: GleanEventWithExtras<{ code?: string, code_type?: string, error_action?: string|number, error_stage?: string|number, error_type?: string|number, patch_type?: string }>;
    moveResult: Record<string, GleanCounter>;
    noWindowAutoRestarts: GleanCounter;
    suppressPrompts: GleanBoolean;
    versionPin: GleanString;
  }

  updateSettings: {
    autoDownload: GleanBoolean;
    background: GleanBoolean;
    channel: GleanString;
    enabled: GleanBoolean;
  }

  updater: {
    available: GleanBoolean;
  }

  e10s: {
    enabled: GleanBoolean;
    multiProcesses: GleanQuantity;
  }

  fission: {
    enabled: GleanBoolean;
  }

  gecko: {
    buildId: GleanString;
    safeModeUsage: GleanCustomDistribution;
    version: GleanString;
  }

  launcherProcess: {
    state: GleanQuantity;
  }

  widget: {
    imeNameOnMac: Record<string, GleanBoolean>;
    macApplicationMenuOpened: GleanCounter;
    rosettaStatus: GleanBoolean;
    desktopEnvironment: GleanString;
    gtkVersion: GleanString;
    imeNameOnLinux: Record<string, GleanBoolean>;
    darkMode: GleanBoolean;
    notifyIdle: GleanTimingDistribution;
    pointingDevices: Record<"mouse"|"pen"|"touch", GleanBoolean>;
    imeNameOnWindows: Record<string, GleanBoolean>;
    imeNameOnWindowsInsertedCrlf: Record<string, GleanBoolean>;
  }

  gfxFeatures: {
    compositor: GleanString;
    d3d11: GleanObject;
    gpuProcess: GleanObject;
    hwCompositing: GleanObject;
    omtp: GleanObject;
    openglCompositing: GleanObject;
    webrender: GleanObject;
    wrCompositor: GleanObject;
  }

  windowsSecurity: {
    antispyware: GleanStringList;
    antivirus: GleanStringList;
    firewall: GleanStringList;
  }

  cycleCollector: {
    asyncSnowWhiteFreeing: Record<string, GleanTimingDistribution>;
    collected: GleanCustomDistribution;
    deferredFinalizeAsync: Record<string, GleanTimingDistribution>;
    finishIgc: Record<"false"|"true", GleanCounter>;
    forgetSkippableMax: Record<string, GleanTimingDistribution>;
    full: Record<string, GleanTimingDistribution>;
    maxPause: Record<string, GleanTimingDistribution>;
    needGc: Record<"false"|"true", GleanCounter>;
    sliceDuringIdle: GleanCustomDistribution;
    syncSkippable: Record<"false"|"true", GleanCounter>;
    time: Record<string, GleanTimingDistribution>;
    timeBetween: Record<string, GleanTimingDistribution>;
    visitedGced: GleanCustomDistribution;
    visitedRefCounted: GleanCustomDistribution;
    workerCollected: GleanCustomDistribution;
    workerNeedGc: Record<"false"|"true", GleanCounter>;
    workerTime: Record<string, GleanTimingDistribution>;
    workerVisitedGced: GleanCustomDistribution;
    workerVisitedRefCounted: GleanCustomDistribution;
  }

  event: {
    longtask: Record<string, GleanTimingDistribution>;
  }

  hdd: {
    binary: GleanObject;
    profile: GleanObject;
    system: GleanObject;
  }

  memory: {
    collectionTime: GleanTimingDistribution;
    distributionAmongContent: Record<string, GleanCustomDistribution>;
    freePurgedPages: GleanTimingDistribution;
    ghostWindows: GleanCustomDistribution;
    heapAllocated: GleanMemoryDistribution;
    heapOverheadFraction: GleanCustomDistribution;
    imagesContentUsedUncompressed: GleanMemoryDistribution;
    jsCompartmentsSystem: GleanCustomDistribution;
    jsCompartmentsUser: GleanCustomDistribution;
    jsGcHeap: Record<string, GleanMemoryDistribution>;
    jsRealmsSystem: GleanCustomDistribution;
    jsRealmsUser: GleanCustomDistribution;
    lowMemoryEventsPhysical: GleanCustomDistribution;
    pageFaultsHard: GleanCustomDistribution;
    residentFast: Record<string, GleanMemoryDistribution>;
    residentPeak: Record<string, GleanMemoryDistribution>;
    storageSqlite: GleanMemoryDistribution;
    total: GleanMemoryDistribution;
    unique: Record<string, GleanMemoryDistribution>;
    uniqueContentStartup: GleanMemoryDistribution;
    vsize: GleanMemoryDistribution;
    vsizeMaxContiguous: GleanMemoryDistribution;
  }

  memoryPhc: {
    slop: GleanMemoryDistribution;
    slotsAllocated: GleanCustomDistribution;
    slotsFreed: GleanCustomDistribution;
  }

  memoryWatcher: {
    nonOomSample: GleanEventWithExtras<{ psi_full_avg10?: string, psi_full_avg60?: string, psi_some_avg10?: string, psi_some_avg60?: string }>;
    onHighMemoryStats: GleanEventWithExtras<{ value?: string }>;
    processOomKilled: GleanEventWithExtras<{ psi_available?: string|boolean, psi_full_avg10?: string, psi_full_avg60?: string, psi_some_avg10?: string, psi_some_avg60?: string }>;
  }

  systemCpu: {
    bigCores: GleanQuantity;
    extensions: GleanStringList;
    family: GleanQuantity;
    l2Cache: GleanQuantity;
    l3Cache: GleanQuantity;
    littleCores: GleanQuantity;
    logicalCores: GleanQuantity;
    mediumCores: GleanQuantity;
    model: GleanQuantity;
    name: GleanString;
    physicalCores: GleanQuantity;
    speed: GleanQuantity;
    stepping: GleanQuantity;
    vendor: GleanString;
  }

  systemOs: {
    distro: GleanString;
    distroVersion: GleanString;
    libstdcxxVersion: GleanString;
    locale: GleanString;
    name: GleanString;
    version: GleanString;
    windowsBuildNumber: GleanQuantity;
    windowsUbr: GleanQuantity;
  }

  timerThread: {
    timersFiredPerWakeup: GleanCustomDistribution;
  }

  xpcom: {
    abi: GleanString;
  }
}

interface GleanPingsImpl {
  messagingSystem: GleanPingNoReason;
  microsurvey: GleanPingNoReason;
  postProfileRestore: GleanPingNoReason;
  profileRestore: GleanPingNoReason;
  newtab: GleanPingWithReason<"component_init"|"newtab_session_end">;
  newtabContent: GleanPingWithReason<"component_init"|"newtab_session_end">;
  profiles: GleanPingNoReason;
  referrals: GleanPingNoReason;
  serpCategorization: GleanPingWithReason<"inactivity"|"startup"|"threshold_reached">;
  quickSuggest: GleanPingNoReason;
  quickSuggestDeletionRequest: GleanPingNoReason;
  urlbarKeywordExposure: GleanPingNoReason;
  contextIdDeletionRequest: GleanPingNoReason;
  prototypeNoCodeEvents: GleanPingNoReason;
  pageload: GleanPingWithReason<"startup"|"threshold">;
  pageloadBaseDomain: GleanPingWithReason<"pageload">;
  useCounters: GleanPingWithReason<"app_shutdown_confirmed"|"idle_startup">;
  contentDecodingError: GleanPingWithReason<"error">;
  localNetworkAccess: GleanPingNoReason;
  networkHealth: GleanPingWithReason<"active"|"dirty_startup"|"inactive">;
  urlClassifierHarmfulAddon: GleanPingNoReason;
  fxAccounts: GleanPingWithReason<"active"|"dirty_startup"|"inactive">;
  fxAccountsClientInfo: GleanPingNoReason;
  sync: GleanPingWithReason<"idchange"|"schedule"|"shutdown">;
  slowSql: GleanPingWithReason<"startup">;
  bounceTrackingProtection: GleanPingNoReason;
  hangReport: GleanPingNoReason;
  backgroundTasks: GleanPingNoReason;
  captchaDetection: GleanPingNoReason;
  geckoTrace: GleanPingWithReason<"buffer_full"|"idle"|"shutdown">;
  dauReporting: GleanPingWithReason<"active"|"dirty_startup"|"inactive">;
  collectionDisabledPing: GleanPingNoReason;
  disabledPing: GleanPingNoReason;
  onePingOnly: GleanPingNoReason;
  pingForPingStorageTest: GleanPingNoReason;
  rideAlongPing: GleanPingNoReason;
  testOhttpPing: GleanPingNoReason;
  testPing: GleanPingNoReason;
  heartbeat: GleanPingNoReason;
  nimbusTargetingContext: GleanPingNoReason;
  pageExtractor: GleanPingNoReason;
  brokenSiteReport: GleanPingNoReason;
  userCharacteristics: GleanPingNoReason;
  onboardingOptOut: GleanPingWithReason<"set_upload_enabled">;
  thirdPartyModules: GleanPingNoReason;
  usageDeletionRequest: GleanPingWithReason<"set_upload_enabled">;
  usageReporting: GleanPingWithReason<"active"|"dirty_startup"|"inactive">;
  firstStartup: GleanPingNoReason;
  defaultAgent: GleanPingWithReason<"daily_ping">;
  addons: GleanPingWithReason<"daily"|"startup"|"updated">;
  backgroundUpdate: GleanPingWithReason<"backgroundupdate_task">;
  update: GleanPingWithReason<"ready"|"success">;
  newProfile: GleanPingNoReason;
}

type GleanEventNoExtras = Omit<GleanEvent, "record"> & { record(_?: never) };
type GleanEventWithExtras<T> = Omit<GleanEvent, "record"> & { record(extras: T) };

type GleanPingNoReason = Omit<nsIGleanPing, "submit"> & { submit(_?: never) };
type GleanPingWithReason<T> = Omit<nsIGleanPing, "submit"> & { submit(reason: T) };
