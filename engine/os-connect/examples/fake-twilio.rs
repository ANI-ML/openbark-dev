//! A fake Twilio account on loopback, for the end-to-end demo
//! (apps/desktop/e2e/phone-calls.mjs). Never a real account or call.
//!
//!   cargo run -p os-connect --features mock --example fake-twilio -- <port> <account> <key> <secret> <caller-id> [<twilio-number>]
//!
//! The caller ID is a verified number; the optional last one is a number
//! bought from Twilio. A number asked to be verified counts as verified once
//! the list has been read a few times, except +15555550177, which is refused
//! as Twilio might refuse a key that may not ask.

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (port, account, key, secret, caller, number) = match args.as_slice() {
        [port, account, key, secret, caller] => (port, account, key, secret, caller, None),
        [port, account, key, secret, caller, number] => (port, account, key, secret, caller, Some(number)),
        _ => {
            eprintln!(
                "usage: fake-twilio <port> <account sid> <key sid> <secret> <caller id> [<twilio number>]"
            );
            std::process::exit(2);
        }
    };
    let fake = os_connect::mock::fake::FakeTwilio::start_on(
        &format!("127.0.0.1:{port}"),
        account,
        key,
        secret,
        &[caller.as_str()],
    );
    {
        let mut state = fake.state.lock().unwrap();
        state.numbers.extend(number.cloned());
        state.refuse_verification.push("+15555550177".into());
    }
    println!("fake Twilio on {}", fake.server.base);
    loop {
        std::thread::sleep(std::time::Duration::from_secs(3600));
    }
}
