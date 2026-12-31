import argparse
import os
from pathlib import Path

import uvicorn

from .accounts import Portal
from .api import create_app
from .matching import BINARY


def main() -> None:
    parser = argparse.ArgumentParser(description="Veyra local sales desk")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--local", action="store_true", help="Open the original single-user store on loopback"
    )
    mode.add_argument(
        "--sandbox",
        action="store_true",
        help="Isolated local business accounts with simulated payments",
    )
    mode.add_argument(
        "--demo", action="store_true", help="Use a separate database of example records"
    )
    parser.add_argument("--data", type=Path, default=Path.home() / ".veyra")
    parser.add_argument("--port", type=int, default=8899)
    parser.add_argument("--voice-model", type=Path)
    args = parser.parse_args()
    if not BINARY.is_file():
        parser.error(
            "Build the search engine with cargo build --release --locked --manifest-path engine/Cargo.toml"
        )
    if os.name == "posix":
        os.umask(0o077)
    portal = None
    if not (args.demo or args.local):
        try:
            portal = Portal(
                args.data,
                origin=os.getenv("VEYRA_ORIGIN", ""),
                merchant=os.getenv("VEYRA_MERCHANT_ID", ""),
                sandbox=args.sandbox,
                prices=(
                    int(os.getenv("VEYRA_MONTH", "490000")),
                    int(os.getenv("VEYRA_QUARTER", "1290000")),
                    int(os.getenv("VEYRA_YEAR", "4490000")),
                ),
            )
        except ValueError as exc:
            parser.error(f"Check portal and payment configuration ({type(exc).__name__})")
    elif os.getenv("VEYRA_ORIGIN") or os.getenv("VEYRA_MERCHANT_ID"):
        parser.error("Local stores cannot use a public origin or merchant")
    app = create_app(
        args.data / ("demo.sqlite" if args.demo else "store.sqlite"),
        args.demo,
        args.voice_model,
        portal,
    )
    uvicorn.run(app, host="127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
