// Built from canon/packs/through-a-relay.md and canon/harbour-os/starting.md, "The relay". What came out of this is
// tlspipe.js and tlspipe_bg.wasm beside it. NOTES.md in the folder above says how to make them again.
use rustls::{client::ClientConnection, pki_types::{CertificateDer, ServerName, UnixTime}, time_provider::TimeProvider, ClientConfig, RootCertStore};
use js_sys::Uint8Array;
use std::{io::{Read, Write}, sync::Arc, time::Duration};
use wasm_bindgen::prelude::*;

/// rustls asks for the time, and the browser's is the only one there is here.
#[derive(Debug)]
struct Clock;
impl TimeProvider for Clock {
    fn current_time(&self) -> Option<UnixTime> { Some(UnixTime::since_unix_epoch(Duration::from_millis(js_sys::Date::now() as u64))) }
}
fn no(e: impl std::fmt::Display) -> JsError { JsError::new(&e.to_string()) }

/// One encrypted connection. It touches no network: bytes go in and come out. All the encryption is rustls and ring, and
/// rustls checks the certificate of the host. Whatever is wrong ends in an error, and nothing more is said or heard then.
#[wasm_bindgen]
pub struct Tls { c: ClientConnection, heard: Vec<u8> }

#[wasm_bindgen]
impl Tls {
    /// `more` are certificates of one's own, as DER, that count beside the usual ones. One that can't be read is left out.
    #[wasm_bindgen(constructor)]
    pub fn new(host: String, more: Vec<Uint8Array>) -> Result<Tls, JsError> {
        let mut roots = RootCertStore { roots: webpki_roots::TLS_SERVER_ROOTS.to_vec() };
        for one in more { let _ = roots.add(CertificateDer::from(one.to_vec())); }
        let mut cfg = ClientConfig::builder_with_details(Arc::new(rustls::crypto::ring::default_provider()), Arc::new(Clock)).with_safe_default_protocol_versions().map_err(no)?.with_root_certificates(roots).with_no_client_auth();
        cfg.alpn_protocols = vec![b"http/1.1".to_vec()];
        Ok(Tls { c: ClientConnection::new(Arc::new(cfg), ServerName::try_from(host).map_err(no)?).map_err(no)?, heard: vec![] })
    }
    /// What came from the network. It is taken out at once, because rustls holds only a little of it.
    pub fn came(&mut self, mut b: &[u8]) -> Result<(), JsError> {
        while !b.is_empty() { if self.c.read_tls(&mut b).map_err(no)? == 0 { break; } self.c.process_new_packets().map_err(no)?; let _ = self.c.reader().read_to_end(&mut self.heard); }
        Ok(())
    }
    /// What has to go to the network.
    pub fn goes(&mut self) -> Result<Vec<u8>, JsError> { let mut v = vec![]; while self.c.wants_write() { self.c.write_tls(&mut v).map_err(no)?; } Ok(v) }
    pub fn say(&mut self, b: &[u8]) -> Result<(), JsError> { self.c.set_buffer_limit(None); self.c.writer().write_all(b).map_err(no) }
    pub fn hear(&mut self) -> Vec<u8> { std::mem::take(&mut self.heard) }
    pub fn ready(&self) -> bool { !self.c.is_handshaking() }
    pub fn end(&mut self) { self.c.send_close_notify() }
}
