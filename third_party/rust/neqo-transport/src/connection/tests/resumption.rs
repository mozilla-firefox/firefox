// Licensed under the Apache License, Version 2.0 <LICENSE-APACHE or
// http://www.apache.org/licenses/LICENSE-2.0> or the MIT license
// <LICENSE-MIT or http://opensource.org/licenses/MIT>, at your
// option. This file may not be copied, modified, or distributed
// except according to those terms.

use std::{cell::RefCell, rc::Rc, time::Duration};

use neqo_common::{Datagram, Decoder, Role, event::Provider as _};
use nss::{AuthenticationStatus, Client};
use test_fixture::{
    DEFAULT_SERVER_NAME, assertions,
    header_protection::{decode_initial_header, rewrite_initial},
    now, split_datagram,
};

use super::{
    AT_LEAST_PTO, connect, connect_with_rtt, default_client, default_server, exchange_ticket,
    get_tokens, maybe_authenticate, new_client, resumed_server, send_something, v1_only,
};
use crate::{
    Connection, ConnectionParameters, DEFAULT_INITIAL_RTT, Error, MIN_INITIAL_PACKET_SIZE,
    ResumptionTokenFields, State, StreamType, Version,
    addr_valid::{AddressValidation, ValidateAddress},
    events::ConnectionEvent,
    frame::FrameType,
};

fn resume_with(params: ConnectionParameters) {
    let plaintext = params.plaintext_resumption_export_enabled();
    let mut client = new_client(params);
    let mut server = default_server();
    connect(&mut client, &mut server);

    let token = exchange_ticket(&mut client, &mut server, now());
    assert_eq!(token.is_plaintext(), plaintext);
    let mut client = default_client();
    client
        .enable_resumption(now(), token)
        .expect("should set token");
    let mut server = resumed_server(&client);
    connect(&mut client, &mut server);
    assert!(client.tls_info().unwrap().resumed());
    assert!(server.tls_info().unwrap().resumed());
}

#[test]
fn resume() {
    resume_with(ConnectionParameters::default());
}

#[test]
fn resume_plaintext() {
    resume_with(ConnectionParameters::default().plaintext_resumption_export(true));
}

#[test]
fn remember_smoothed_rtt() {
    const RTT1: Duration = Duration::from_millis(130);
    const RTT2: Duration = Duration::from_millis(70);

    let mut client = default_client();
    let mut server = default_server();

    let mut now = connect_with_rtt(&mut client, &mut server, now(), RTT1);
    assert_eq!(client.paths.rtt(), RTT1);

    // We can't use exchange_ticket here because it doesn't respect RTT.
    // Also, connect_with_rtt() ends with the server receiving a packet it
    // wants to acknowledge; so the ticket will include an ACK frame too.
    let validation = AddressValidation::new(now, ValidateAddress::NoToken).unwrap();
    let validation = Rc::new(RefCell::new(validation));
    server.set_validation(&validation);
    server.send_ticket(now, &[]).expect("can send ticket");
    let ticket = server.process_output(now).dgram();
    assert!(ticket.is_some());
    now += RTT1 / 2;
    client.process_input(ticket.unwrap(), now);
    let token = get_tokens(&mut client).pop().unwrap();

    let mut client = default_client();
    client.enable_resumption(now, token).unwrap();
    assert_eq!(
        client.paths.rtt(),
        RTT1,
        "client should remember previous RTT"
    );
    let mut server = resumed_server(&client);

    connect_with_rtt(&mut client, &mut server, now, RTT2);
    assert_eq!(
        client.paths.rtt(),
        RTT2,
        "previous RTT should be completely erased"
    );
}

fn ticket_rtt(rtt: Duration) -> Duration {
    // A simple ACK frame for a single packet with packet number 0.
    const ACK_FRAME_1: &[u8] = &[0x02, 0x00, 0x00, 0x00, 0x00];

    // This test needs to predicts the exact shape of an ACK frame, so disable randomization.
    let mut client = new_client(v1_only().mlkem(false).randomize_first_pn(false));
    let mut server = default_server();
    let mut now = now();

    let client_initial = client.process_output(now);
    let (_, client_dcid, _, _) =
        decode_initial_header(client_initial.as_dgram_ref().unwrap(), Role::Client).unwrap();
    let client_dcid = client_dcid.to_owned();

    now += rtt / 2;
    let server_packet = server.process(client_initial.dgram(), now).dgram();
    let (server_initial, server_hs) = split_datagram(server_packet.as_ref().unwrap());
    let mut packet = rewrite_initial(&server_initial, &client_dcid, Role::Server, |plaintext| {
        // Now we need to find the frames.  Make some really strong assumptions.
        let mut dec = Decoder::new(plaintext);
        assert_eq!(dec.decode(ACK_FRAME_1.len()), Some(ACK_FRAME_1));
        assert_eq!(dec.decode_varint(), Some(0x06)); // CRYPTO
        assert_eq!(dec.decode_varint(), Some(0x00)); // offset
        dec.skip_vvec(); // Skip over the payload.

        // Replace the ACK frame with PADDING.
        plaintext[..ACK_FRAME_1.len()].fill(u8::from(FrameType::Padding));
    })
    .to_vec();
    packet.resize(MIN_INITIAL_PACKET_SIZE, 0);
    let si = Datagram::new(
        server_initial.source(),
        server_initial.destination(),
        server_initial.tos(),
        packet,
    );

    // Now a connection can be made successfully.
    now += rtt / 2;
    client.process_input(si, now);
    client.process_input(server_hs.unwrap(), now);
    client.authenticated(AuthenticationStatus::Ok, now);
    let finished = client.process_output(now);

    assert_eq!(*client.state(), State::Connected);

    now += rtt / 2;
    _ = server.process(finished.dgram(), now);
    assert_eq!(*server.state(), State::Confirmed);

    // Don't deliver the server's handshake finished, it has ACKs.
    // Now get a ticket.
    let validation = AddressValidation::new(now, ValidateAddress::NoToken).unwrap();
    let validation = Rc::new(RefCell::new(validation));
    server.set_validation(&validation);
    send_something(&mut server, now);
    server.send_ticket(now, &[]).expect("can send ticket");
    let ticket = server.process_output(now).dgram();
    assert!(ticket.is_some());
    now += rtt / 2;
    client.process_input(ticket.unwrap(), now);
    let token = get_tokens(&mut client).pop().unwrap();

    // And connect again.
    let mut client = default_client();
    client.enable_resumption(now, token).unwrap();
    let ticket_rtt = client.paths.rtt();
    let mut server = resumed_server(&client);

    connect_with_rtt(&mut client, &mut server, now, Duration::from_millis(50));
    assert_eq!(
        client.paths.rtt(),
        Duration::from_millis(50),
        "previous RTT should be completely erased"
    );
    ticket_rtt
}

#[test]
fn ticket_rtt_less_than_default() {
    assert_eq!(
        ticket_rtt(Duration::from_millis(10)),
        Duration::from_millis(10)
    );
}

#[test]
fn ticket_rtt_larger_than_default() {
    assert_eq!(ticket_rtt(Duration::from_millis(500)), DEFAULT_INITIAL_RTT);
}

/// Check that a resumed connection uses a token on Initial packets.
#[test]
fn address_validation_token_resume() {
    const RTT: Duration = Duration::from_millis(10);

    let mut client = default_client();
    let mut server = default_server();
    let validation = AddressValidation::new(now(), ValidateAddress::Always).unwrap();
    let validation = Rc::new(RefCell::new(validation));
    server.set_validation(&validation);
    let mut now = connect_with_rtt(&mut client, &mut server, now(), RTT);

    let token = exchange_ticket(&mut client, &mut server, now);
    let mut client = default_client();
    client.enable_resumption(now, token).unwrap();
    let mut server = resumed_server(&client);

    // Grab an Initial packet from the client.
    let dgram = client.process_output(now).dgram();
    assertions::assert_initial(dgram.as_ref().unwrap(), true);

    // Now try to complete the handshake after giving time for a client PTO.
    now += AT_LEAST_PTO;
    connect_with_rtt(&mut client, &mut server, now, RTT);
    assert!(client.crypto.tls().info().unwrap().resumed());
    assert!(server.crypto.tls().info().unwrap().resumed());
}

fn can_resume(token: impl AsRef<[u8]>, initial_has_token: bool) {
    let mut client = default_client();
    client.enable_resumption(now(), token).unwrap();
    let initial = client.process_output(now()).dgram();
    assertions::assert_initial(initial.as_ref().unwrap(), initial_has_token);
}

#[test]
fn two_tickets_on_timer() {
    let mut client = default_client();
    let mut server = default_server();
    connect(&mut client, &mut server);

    // Send two tickets and then bundle those into a packet.
    server.send_ticket(now(), &[]).expect("send ticket1");
    server.send_ticket(now(), &[]).expect("send ticket2");
    let pkt = send_something(&mut server, now());

    // process() will return an ack first
    assert!(client.process(Some(pkt), now()).dgram().is_some());
    // We do not have a ResumptionToken event yet, because NEW_TOKEN was not sent.
    assert_eq!(get_tokens(&mut client).len(), 0);

    // We need to wait for release_resumption_token_timer to expire. The timer will be
    // set to 3 * PTO
    let mut now = now() + 3 * client.pto();
    drop(client.process_output(now));
    let mut recv_tokens = get_tokens(&mut client);
    assert_eq!(recv_tokens.len(), 1);
    let token1 = recv_tokens.pop().unwrap();
    // Wai for anottheer 3 * PTO to get the nex okeen.
    now += 3 * client.pto();
    drop(client.process_output(now));
    let mut recv_tokens = get_tokens(&mut client);
    assert_eq!(recv_tokens.len(), 1);
    let token2 = recv_tokens.pop().unwrap();
    // Wait for 3 * PTO, but now there are no more tokens.
    now += 3 * client.pto();
    drop(client.process_output(now));
    assert_eq!(get_tokens(&mut client).len(), 0);
    assert_ne!(token1.as_ref(), token2.as_ref());

    can_resume(token1, false);
    can_resume(token2, false);
}

#[test]
fn two_tickets_with_new_token() {
    let mut client = default_client();
    let mut server = default_server();
    let validation = AddressValidation::new(now(), ValidateAddress::Always).unwrap();
    let validation = Rc::new(RefCell::new(validation));
    server.set_validation(&validation);
    connect(&mut client, &mut server);

    // Send two tickets with tokens and then bundle those into a packet.
    server.send_ticket(now(), &[]).expect("send ticket1");
    server.send_ticket(now(), &[]).expect("send ticket2");
    let pkt = send_something(&mut server, now());

    client.process_input(pkt, now());
    let mut all_tokens = get_tokens(&mut client);
    assert_eq!(all_tokens.len(), 2);
    let token1 = all_tokens.pop().unwrap();
    let token2 = all_tokens.pop().unwrap();
    assert_ne!(token1.as_ref(), token2.as_ref());

    can_resume(token1, true);
    can_resume(token2, true);
}

/// By disabling address validation, the server won't send `NEW_TOKEN`, but
/// we can take the session ticket still.
#[test]
fn take_token() {
    let mut client = default_client();
    let mut server = default_server();
    connect(&mut client, &mut server);

    server.send_ticket(now(), &[]).unwrap();
    let dgram = server.process_output(now()).dgram();
    client.process_input(dgram.unwrap(), now());

    // There should be no ResumptionToken event here.
    let tokens = get_tokens(&mut client);
    assert_eq!(tokens.len(), 0);

    // But we should be able to get the token directly, and use it.
    let token = client.take_resumption_token(now()).unwrap();
    can_resume(token, false);
}

/// The server opens a bidirectional stream, then sends a session ticket.
fn server_bidi_stream_then_ticket(client: &mut Connection, server: &mut Connection) {
    let stream_id = server.stream_create(StreamType::BiDi).unwrap();
    server.stream_send(stream_id, &[0]).unwrap();
    let dgram = server.process_output(now()).dgram();
    client.process_input(dgram.unwrap(), now());
    _ = client.events().count();

    server.send_ticket(now(), &[]).unwrap();
    let dgram = server.process_output(now()).dgram();
    client.process_input(dgram.unwrap(), now());
}

/// A session ticket can arrive after the server has opened a bidirectional stream.
#[test]
fn ticket_after_server_bidi_stream() {
    let mut client = default_client();
    let mut server = default_server();
    connect(&mut client, &mut server);

    server_bidi_stream_then_ticket(&mut client, &mut server);
    let creatable = |e| matches!(e, ConnectionEvent::SendStreamCreatable { .. });
    assert!(!client.events().any(creatable));
}

/// A session ticket can arrive before `HANDSHAKE_DONE`.
#[test]
fn ticket_before_handshake_done() {
    let mut client = default_client();
    let mut server = default_server();
    let ch1 = client.process_output(now()).dgram();
    let ch2 = client.process_output(now()).dgram();
    server.process_input(ch1.unwrap(), now());
    let dgram = server.process(ch2, now()).dgram();
    let dgram = client.process(dgram, now()).dgram();
    let dgram = server.process(dgram, now()).dgram();
    let dgram = client.process(dgram, now()).dgram();
    let dgram = server.process(dgram, now()).dgram();
    assert!(maybe_authenticate(&mut client));
    let fin = client.process(dgram, now()).dgram();
    drop(server.process(fin, now())); // Contains HANDSHAKE_DONE.

    server_bidi_stream_then_ticket(&mut client, &mut server);
    assert_eq!(*client.state(), State::Connected);
}

/// If a version is selected and subsequently disabled, resumption fails.
#[test]
fn resume_disabled_version() {
    let mut client = new_client(v1_only());
    let mut server = default_server();
    connect(&mut client, &mut server);
    let token = exchange_ticket(&mut client, &mut server, now());

    let mut client = new_client(
        ConnectionParameters::default().versions(Version::Version2, vec![Version::Version2]),
    );
    assert_eq!(
        client.enable_resumption(now(), token).unwrap_err(),
        Error::DisabledVersion
    );
}

#[test]
fn tls_resumption_token() {
    let mut client = default_client();
    let mut server = default_server();
    connect(&mut client, &mut server);
    let token = exchange_ticket(&mut client, &mut server, now());
    let token = token.as_ref();

    let tls_token = ResumptionTokenFields::decode(token).unwrap().tls_token();
    assert!(token.ends_with(tls_token));
    let mut agent = Client::new(DEFAULT_SERVER_NAME, false).unwrap();
    agent.enable_resumption(tls_token).unwrap();

    let prefix = &token[..token.len() - tls_token.len()];
    assert!(ResumptionTokenFields::decode(prefix).is_some_and(|f| f.tls_token().is_empty()));
    for len in 0..prefix.len() {
        assert!(ResumptionTokenFields::decode(&token[..len]).is_none());
    }
}

/// It's not possible to resume once a packet has been sent.
#[test]
fn resume_after_packet() {
    let mut client = default_client();
    let mut server = default_server();
    connect(&mut client, &mut server);
    let token = exchange_ticket(&mut client, &mut server, now());

    let mut client = default_client();
    drop(client.process_output(now()).dgram().unwrap());
    assert_eq!(
        client.enable_resumption(now(), token).unwrap_err(),
        Error::ConnectionState
    );
}

/// It's not possible to resume at the server.
#[test]
fn resume_server() {
    let mut client = default_client();
    let mut server = default_server();
    connect(&mut client, &mut server);
    let token = exchange_ticket(&mut client, &mut server, now());

    let mut server = default_server();
    assert_eq!(
        server.enable_resumption(now(), token).unwrap_err(),
        Error::ConnectionState
    );
}
