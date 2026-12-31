import importlib.util
import shutil
import sqlite3
import subprocess
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import accounts, billing, matching, models, store, voice
from .printout import pdf
from .store import Document, Problem, transaction

ASSETS = Path(__file__).parent / "static"
MAX_AUDIO = 12 * 1024 * 1024


def create_app(
    path: Path,
    sample: bool = False,
    voice_model: Path | None = None,
    portal: accounts.Portal | None = None,
) -> FastAPI:
    if portal is None:
        store.initialize(path, sample)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    if portal:
        accounts.register_routes(app, portal)
        billing.register_routes(app, portal)
    else:

        @app.get("/api/session")
        def local() -> Document:
            return {"mode": "local"}

    def desk(req: Request, owner: bool = False, write: bool = False) -> Path:
        if not portal:
            return path
        return portal.path(portal.member(req, owner=owner, write=write)["shop"])

    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=[portal.host]
        if portal and portal.origin
        else ["127.0.0.1", "localhost", "[::1]", "testserver"],
    )

    @app.middleware("http")
    async def protect(
        req: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        if req.url.path.startswith("/api/"):
            if req.headers.get("x-veyra") != "desk":
                return JSONResponse({"detail": "درخواست معتبر نیست."}, status_code=403)
            if req.method == "POST":
                if (
                    portal
                    and portal.origin
                    and req.headers.get("origin", portal.origin) != portal.origin
                ):
                    return JSONResponse({"detail": "مبدأ نامعتبر است."}, status_code=403)
                size = req.headers.get("content-length", "")
                limit = MAX_AUDIO if req.url.path == "/api/voice" else 65536
                if (
                    not size.isdecimal()
                    or len(size) > 9
                    or int(size) > limit
                    or "transfer-encoding" in req.headers
                ):
                    return JSONResponse({"detail": "حجم درخواست مجاز نیست."}, status_code=413)
        response = await call_next(req)
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"
        )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(),geolocation=(),microphone=(self)"
        if portal and portal.origin:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(Problem)
    async def problem(req: Request, exc: Problem) -> JSONResponse:
        return JSONResponse({"detail": exc.message}, status_code=exc.code)

    @app.exception_handler(RequestValidationError)
    async def invalid(req: Request, exc: RequestValidationError) -> JSONResponse:
        if req.url.path.startswith(("/api/auth/", "/api/account/")):
            return JSONResponse(
                {"detail": "نام کاربری انگلیسی، رمز حداقل ۱۰ نویسه و سایر فیلدها را بررسی کنید."},
                status_code=422,
            )
        return JSONResponse(
            {"detail": "مقادیر فرم معتبر نیست. تعداد، کد و قیمت را بررسی کنید."}, status_code=422
        )

    @app.exception_handler(sqlite3.OperationalError)
    async def unavailable(req: Request, exc: sqlite3.OperationalError) -> JSONResponse:
        return JSONResponse(
            {"detail": "ذخیره‌سازی در دسترس نیست. فضای دیسک را بررسی و دوباره تلاش کنید."},
            status_code=503,
        )

    @app.get("/api/workspace")
    def workspace(req: Request) -> Document:
        with transaction(desk(req)) as db:
            data = store.workspace(db)
        data["voice"] = bool(
            voice_model
            and voice_model.is_dir()
            and shutil.which("ffmpeg")
            and importlib.util.find_spec("vosk")
        )
        return data

    @app.post("/api/seller")
    def seller(req: Request, body: models.Seller) -> models.Seller:
        with transaction(desk(req, owner=True, write=True), True) as db:
            db.execute("UPDATE shop SET body=?", (body.model_dump_json(),))
        return body

    @app.post("/api/buyers")
    def buyer(req: Request, body: models.Buyer) -> dict[str, int]:
        with transaction(desk(req, write=True), True) as db:
            return {"id": store.add_buyer(db, body)}

    @app.post("/api/parts")
    def part(req: Request, body: models.Part) -> models.Part:
        with transaction(desk(req, owner=True, write=True), True) as db:
            store.save_part(db, body)
            return store.part(db, body.sku)

    @app.post("/api/match")
    def analyze(req: Request, body: models.Message) -> list[Document]:
        with transaction(desk(req, write=True)) as db:
            prev = store.previous(db, body.buyer_id)
            parts = store.catalog(db)
        try:
            return matching.match(body.text, parts, prev)
        except (OSError, subprocess.SubprocessError) as exc:
            raise Problem("موتور جست‌وجو در دسترس نیست. کالا را دستی انتخاب کنید.", 503) from exc
        except ValueError as exc:
            raise Problem("متن باید بین ۱ تا ۶۰ ردیف کالا داشته باشد.", 422) from exc

    def speech(path: Path, audio: bytes) -> dict[str, str]:
        with transaction(path) as db:
            parts = store.catalog(db)
        return voice.transcribe(voice_model, audio, parts)

    @app.post("/api/voice")
    async def recognize(req: Request) -> dict[str, str]:
        return await run_in_threadpool(speech, desk(req, write=True), await req.body())

    @app.post("/api/quotes")
    def issue(req: Request, body: models.Request) -> Document:
        with transaction(desk(req, write=True), True) as db:
            return store.create_quote(db, body, store.now())

    @app.post("/api/quotes/{idx}/{action}")
    def update(req: Request, idx: int, action: Literal["sold", "void"]) -> Document:
        with transaction(desk(req, write=True), True) as db:
            return store.change(db, idx, action, store.now())

    @app.get("/api/quotes/{idx}/pdf")
    def receipt(req: Request, idx: int) -> Response:
        with transaction(desk(req)) as db:
            q = store.document(db, idx)
        return Response(
            pdf(q),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="V-{idx:05}.pdf"'},
        )

    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(ASSETS / "index.html")

    app.mount("/static", StaticFiles(directory=ASSETS))
    return app
