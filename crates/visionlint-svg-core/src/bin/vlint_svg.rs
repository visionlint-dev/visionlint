//! Read an SVG and print the LayoutTree IR as JSON.
//!
//! The TypeScript side calls this so both channels speak the same contract.

use std::io::Read;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();

    let data = match args.first() {
        Some(path) if path != "-" => match std::fs::read(path) {
            Ok(d) => d,
            Err(e) => {
                eprintln!("读不了 {path}:{e}");
                std::process::exit(2);
            }
        },
        _ => {
            let mut buf = Vec::new();
            if let Err(e) = std::io::stdin().read_to_end(&mut buf) {
                eprintln!("读 stdin 出错:{e}");
                std::process::exit(2);
            }
            buf
        }
    };

    match visionlint_svg_core::parse_svg(&data) {
        Ok(tree) => match serde_json::to_string(&tree) {
            Ok(json) => println!("{json}"),
            Err(e) => {
                eprintln!("序列化出错:{e}");
                std::process::exit(2);
            }
        },
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    }
}
