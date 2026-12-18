/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Reads and rewrites the `packaged_attachments!` invocation in
//! `components/remote_settings/src/client.rs`, which lists the attachments
//! that are packaged into the library.

use crate::error::*;
use std::ops::Range;
use std::path::{Path, PathBuf};

const MACRO_START: &str = "packaged_attachments! {";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PackagedEntry {
    pub bucket: String,
    pub collection: String,
    /// `true` if every attachment in the collection is packaged (`=> all [...]`),
    /// `false` if only the listed attachments are (`=> [...]`).
    pub all: bool,
    pub filenames: Vec<String>,
}

impl PackagedEntry {
    pub fn key(&self) -> String {
        format!("{}/{}", self.bucket, self.collection)
    }
}

#[derive(Debug)]
pub struct PackagedAttachments {
    path: PathBuf,
    source: String,
    /// Byte range of the entries: from the line after `packaged_attachments! {`
    /// to the start of the line with the closing `}`.
    body: Range<usize>,
    indent: String,
    entries: Vec<PackagedEntry>,
}

impl PackagedAttachments {
    pub fn load(path: &Path) -> Result<Self> {
        let source = std::fs::read_to_string(path)?;
        Self::parse(path.to_path_buf(), source)
    }

    fn parse(path: PathBuf, source: String) -> Result<Self> {
        let error = |msg: &str| -> anyhow::Error {
            RemoteSettingsError::Path(format!("{}: {}", path.display(), msg)).into()
        };
        let start_line = source
            .find(MACRO_START)
            .ok_or_else(|| error("cannot find `packaged_attachments! {`"))?;
        let line_start = source[..start_line].rfind('\n').map_or(0, |i| i + 1);
        let indent = source[line_start..start_line].to_string();
        let body_start = source[start_line..]
            .find('\n')
            .map(|i| start_line + i + 1)
            .ok_or_else(|| error("unexpected end of file"))?;
        let closing_line = format!("\n{indent}}}");
        let body_end = source[body_start - 1..]
            .find(&closing_line)
            .map(|i| body_start + i)
            .ok_or_else(|| error("cannot find the end of `packaged_attachments!`"))?;
        let entries = parse_entries(&source[body_start..body_end]).map_err(|e| error(&e))?;
        Ok(Self {
            path,
            source,
            body: body_start..body_end,
            indent,
            entries,
        })
    }

    pub fn get(&self, key: &str) -> Option<&PackagedEntry> {
        self.entries.iter().find(|e| e.key() == key)
    }

    /// Replaces the filenames for an entry, returning `true` if they changed.
    pub fn set_filenames(&mut self, key: &str, filenames: Vec<String>) -> bool {
        match self.entries.iter_mut().find(|e| e.key() == key) {
            Some(entry) if entry.filenames != filenames => {
                entry.filenames = filenames;
                true
            }
            _ => false,
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn save(&self) -> Result<()> {
        std::fs::write(&self.path, self.render())?;
        Ok(())
    }

    fn render(&self) -> String {
        let inner = format!("{}    ", self.indent);
        let entries: Vec<String> = self
            .entries
            .iter()
            .map(|entry| {
                let mode = if entry.all { "all " } else { "" };
                let head = format!(
                    "{inner}(\"{}\", \"{}\") => {mode}[",
                    entry.bucket, entry.collection
                );
                if entry.filenames.is_empty() {
                    format!("{head}]")
                } else {
                    let files: String = entry
                        .filenames
                        .iter()
                        .map(|f| format!("{inner}    \"{f}\",\n"))
                        .collect();
                    format!("{head}\n{files}{inner}]")
                }
            })
            .collect();
        let mut body = entries.join(",\n");
        if !body.is_empty() {
            body.push('\n');
        }
        format!(
            "{}{}{}",
            &self.source[..self.body.start],
            body,
            &self.source[self.body.end..]
        )
    }
}

#[derive(Debug, PartialEq)]
enum Token {
    Str(String),
    Ident(String),
    Punct(char),
    Arrow,
}

fn tokenize(text: &str) -> std::result::Result<Vec<Token>, String> {
    let mut tokens = Vec::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            c if c.is_whitespace() => {}
            '/' => {
                return Err(
                    "comments are not supported, as dump-sync would remove them when it \
                     updates the list"
                        .into(),
                )
            }
            '"' => {
                let mut s = String::new();
                loop {
                    match chars.next() {
                        Some('"') => break,
                        Some('\\') => return Err("escapes are not supported in strings".into()),
                        Some(c) => s.push(c),
                        None => return Err("unterminated string".into()),
                    }
                }
                tokens.push(Token::Str(s));
            }
            '=' if chars.peek() == Some(&'>') => {
                chars.next();
                tokens.push(Token::Arrow);
            }
            '(' | ')' | '[' | ']' | ',' => tokens.push(Token::Punct(c)),
            c if c.is_alphabetic() || c == '_' => {
                let mut s = c.to_string();
                while let Some(&c) = chars.peek() {
                    if !(c.is_alphanumeric() || c == '_') {
                        break;
                    }
                    s.push(c);
                    chars.next();
                }
                tokens.push(Token::Ident(s));
            }
            c => return Err(format!("unexpected character `{c}`")),
        }
    }
    Ok(tokens)
}

fn parse_entries(body: &str) -> std::result::Result<Vec<PackagedEntry>, String> {
    let tokens = tokenize(body)?;
    let mut tokens = tokens.into_iter().peekable();
    let mut entries = Vec::new();

    fn expect(token: Option<Token>, expected: Token) -> std::result::Result<(), String> {
        match token {
            Some(t) if t == expected => Ok(()),
            other => Err(format!("expected {expected:?}, found {other:?}")),
        }
    }
    fn string(token: Option<Token>) -> std::result::Result<String, String> {
        match token {
            Some(Token::Str(s)) => Ok(s),
            other => Err(format!("expected a string, found {other:?}")),
        }
    }

    while tokens.peek().is_some() {
        expect(tokens.next(), Token::Punct('('))?;
        let bucket = string(tokens.next())?;
        expect(tokens.next(), Token::Punct(','))?;
        let collection = string(tokens.next())?;
        expect(tokens.next(), Token::Punct(')'))?;
        expect(tokens.next(), Token::Arrow)?;
        let all = match tokens.next() {
            Some(Token::Ident(mode)) if mode == "all" => {
                expect(tokens.next(), Token::Punct('['))?;
                true
            }
            Some(Token::Ident(mode)) => {
                return Err(format!(
                    "unknown keyword `{mode}` for {bucket}/{collection}"
                ))
            }
            Some(Token::Punct('[')) => false,
            other => return Err(format!("expected `[` or `all`, found {other:?}")),
        };
        let mut filenames = Vec::new();
        loop {
            match tokens.next() {
                Some(Token::Punct(']')) => break,
                Some(Token::Str(f)) => {
                    filenames.push(f);
                    match tokens.next() {
                        Some(Token::Punct(',')) => {}
                        Some(Token::Punct(']')) => break,
                        other => return Err(format!("expected `,` or `]`, found {other:?}")),
                    }
                }
                other => return Err(format!("expected a filename or `]`, found {other:?}")),
            }
        }
        if tokens.peek() == Some(&Token::Punct(',')) {
            tokens.next();
        }
        entries.push(PackagedEntry {
            bucket,
            collection,
            all,
            filenames,
        });
    }
    Ok(entries)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"impl Foo {
    packaged_collections! {
        ("main", "a"),
    }

    // A comment.
    packaged_attachments! {
        ("main", "a") => all [
            "x",
            "y",
        ],
        ("main", "b") => all [],
        ("main", "c") => [
            "z",
        ]
    }
}
"#;

    fn parse(source: &str) -> Result<PackagedAttachments> {
        PackagedAttachments::parse(PathBuf::from("client.rs"), source.to_string())
    }

    #[test]
    fn test_parse() {
        let packaged = parse(SAMPLE).unwrap();
        assert_eq!(
            packaged.entries,
            vec![
                PackagedEntry {
                    bucket: "main".into(),
                    collection: "a".into(),
                    all: true,
                    filenames: vec!["x".into(), "y".into()],
                },
                PackagedEntry {
                    bucket: "main".into(),
                    collection: "b".into(),
                    all: true,
                    filenames: vec![],
                },
                PackagedEntry {
                    bucket: "main".into(),
                    collection: "c".into(),
                    all: false,
                    filenames: vec!["z".into()],
                },
            ]
        );
        assert!(packaged.get("main/b").is_some());
        assert!(packaged.get("main/d").is_none());
    }

    #[test]
    fn test_set_filenames() {
        let mut packaged = parse(SAMPLE).unwrap();
        assert!(!packaged.set_filenames("main/a", vec!["x".into(), "y".into()]));
        assert!(packaged.set_filenames("main/b", vec!["w".into()]));
        assert!(packaged.set_filenames("main/a", vec![]));
        let expected = SAMPLE
            .replace(
                "=> all [\n            \"x\",\n            \"y\",\n        ],",
                "=> all [],",
            )
            .replace(
                "        (\"main\", \"b\") => all [],",
                "        (\"main\", \"b\") => all [\n            \"w\",\n        ],",
            );
        assert_eq!(packaged.render(), expected);
    }

    #[test]
    fn test_errors() {
        let err = parse(&SAMPLE.replace("all [", "some [")).unwrap_err();
        assert!(err.to_string().contains("unknown keyword `some`"), "{err}");
        assert!(parse("fn main() {}").is_err());
        let err = parse(&SAMPLE.replace("        ],\n", "        ],\n        // A comment\n"))
            .unwrap_err();
        assert!(
            err.to_string().contains("comments are not supported"),
            "{err}"
        );
        assert!(parse(&SAMPLE.replace("\"z\",", "\"z\" \"q\"")).is_err());
    }

    /// Guards against the format of client.rs drifting from what we can parse
    /// and rewrite.
    #[test]
    fn test_client_rs_round_trip() {
        let source = include_str!("../../../../components/remote_settings/src/client.rs");
        let packaged = parse(source).unwrap();
        assert!(packaged
            .get("main/search-config-icons")
            .is_some_and(|e| e.all));
        assert!(packaged
            .get("main/translations-wasm")
            .is_some_and(|e| !e.all));
        assert_eq!(packaged.render(), source);
    }
}
