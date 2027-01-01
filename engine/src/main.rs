use std::io;

fn main() -> io::Result<()> {
    veyra_match::search(io::stdin().lock(), io::stdout().lock())
}
