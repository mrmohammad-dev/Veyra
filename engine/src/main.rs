//! Batch search over normalized parts. Only a full alias match scores 100.
//! Each input record is a query (?) or SKU (+), followed by tab-separated fields.
use std::io::{self, BufRead, Write};

fn distance_one(left: &str, right: &str) -> bool {
    if left
        .chars()
        .chain(right.chars())
        .any(|ch| ch.is_ascii_digit())
    {
        return false;
    }
    let a: Vec<_> = left.chars().collect();
    let b: Vec<_> = right.chars().collect();
    let (a, b) = if a.len() <= b.len() {
        (&a, &b)
    } else {
        (&b, &a)
    };
    if a.len() < 4 || b.len() - a.len() > 1 {
        return false;
    }
    let first = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    first == a.len() || a[first + usize::from(a.len() == b.len())..] == b[first + 1..]
}

fn score(words: &[&str], alias: &str) -> u32 {
    let parts: Vec<_> = alias.split_whitespace().collect();
    if words.is_empty() || parts.is_empty() {
        return 0;
    }
    if words == parts {
        return 100;
    }
    if words
        .iter()
        .any(|w| w.contains(|ch: char| ch.is_ascii_digit()) && !parts.contains(w))
    {
        return 0;
    }
    let mut matched = 0;
    for word in words {
        if parts.contains(word) {
            matched += 4;
        } else if parts.iter().any(|p| distance_one(word, p)) {
            matched += 3;
        }
    }
    if matched < 2 * words.len() {
        return 0;
    }
    (matched * 45 / (words.len() + parts.len())).min(92) as u32
}

fn search(input: impl BufRead, mut out: impl Write) -> io::Result<()> {
    let mut queries = Vec::new();
    let mut hits = Vec::new();
    for line in input.lines() {
        let line = line?;
        let mut fields = line.split('\t');
        match fields.next() {
            Some("?") => {
                if let Some(q) = fields.next() {
                    queries.push(q.to_owned());
                    hits.push(Vec::new());
                }
            }
            Some("+") => {
                if let Some(sku) = fields.next() {
                    let aliases: Vec<_> = fields.collect();
                    for (q, results) in queries.iter().zip(hits.iter_mut()) {
                        let words: Vec<_> = q.split_whitespace().collect();
                        let rank = aliases
                            .iter()
                            .map(|name| score(&words, name))
                            .max()
                            .unwrap_or_default();
                        if rank > 0 {
                            results.push((std::cmp::Reverse(rank), sku.to_owned()));
                        }
                    }
                }
            }
            _ => {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "invalid record",
                ))
            }
        }
    }
    for mut group in hits {
        group.sort_unstable();
        for (std::cmp::Reverse(rank), sku) in group.into_iter().take(6) {
            write!(out, "{sku}:{rank} ")?;
        }
        writeln!(out)?;
    }
    Ok(())
}
fn main() -> io::Result<()> {
    search(io::stdin().lock(), io::stdout().lock())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn variants_stay_distinct() {
        assert_eq!(score(&["206"], "207"), 0);
        assert_eq!(score(&["موتور", "tu5"], "موتور tu3"), 0);
        assert_eq!(score(&["لنت", "206"], "لنت 206"), 100);
        assert!(score(&["لنت"], "لنت 206") < 100);
    }
    #[test]
    fn one_typo_only_suggests() {
        assert!(distance_one("فیلتر", "فلتر"));
        assert!(!distance_one("فیلتر", "فرمان"));
        assert!((1..100).contains(&score(&["فیلطر"], "فیلتر")));
    }
    #[test]
    fn ambiguity_and_empty_queries() -> io::Result<()> {
        let mut out = Vec::new();
        search(&b"?\tpad\n?\tdisc\n+\tB\tpad\n+\tA\tpad\n"[..], &mut out)?;
        assert_eq!(out, b"A:100 B:100 \n\n");
        Ok(())
    }
}
