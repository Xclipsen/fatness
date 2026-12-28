import asyncio
import hmac
import logging
import os
import re
import signal
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, Header, HTTPException
from playwright.async_api import Browser, BrowserContext, Page, async_playwright
from pydantic import BaseModel, Field

ALLOWED_MYSPORTS_HOST = "www.mysports.com"
# For everything one attempt does: page.content() alone would wait forever for a page that hangs.
PAGE_TIMEOUT_SECONDS = 35
logger = logging.getLogger("uvicorn.error")


class Settings(BaseModel):
    mysports_url: str
    internal_token: str = Field(min_length=16)
    gym_name: str = Field(min_length=1)
    cache_seconds: int = Field(ge=1)


class OccupancyResponse(BaseModel):
    gymName: str
    visitorCount: int = Field(ge=0)
    observedAt: datetime
    stale: bool


@dataclass(frozen=True)
class CachedOccupancy:
    visitor_count: int
    observed_at: datetime
    cached_at: float


def load_settings() -> Settings:
    settings = Settings(
        mysports_url=os.environ.get("MYSPORTS_URL", ""),
        internal_token=os.environ.get("SCRAPER_INTERNAL_TOKEN", ""),
        gym_name=os.environ.get("GYM_NAME", "EASYFITNESS Bad Salzuflen"),
        cache_seconds=int(os.environ.get("CACHE_SECONDS", "60")),
    )
    parsed = urlparse(settings.mysports_url)
    if (
        parsed.scheme != "https"
        or parsed.hostname != ALLOWED_MYSPORTS_HOST
        or parsed.username is not None
        or parsed.password is not None
    ):
        raise ValueError(f"MYSPORTS_URL must be an HTTPS URL on {ALLOWED_MYSPORTS_HOST}")
    return settings


def extract_occupancy(text: str, html: str) -> int:
    patterns = (
        r"(\d+)\s*(?:Besucher|Visitors)",
        r'"(?:visitors|visitorCount)"\s*:\s*(\d+)',
    )
    for source in (text, html):
        for pattern in patterns:
            match = re.search(pattern, source, flags=re.IGNORECASE)
            if match:
                value = int(match.group(1))
                if value >= 0:
                    return value
    raise ValueError("No valid visitor count found on MySports page")


class Scraper:
    def __init__(self, settings: Settings, browser: Browser, context: BrowserContext, page: Page):
        self.settings = settings
        self.browser = browser
        self.context = context
        self.page = page
        self.lock = asyncio.Lock()
        self.cache: CachedOccupancy | None = None

    async def get_occupancy(self) -> OccupancyResponse:
        now = time.monotonic()
        if self.cache and now - self.cache.cached_at < self.settings.cache_seconds:
            return self._response(self.cache, stale=False)

        # The second cache check makes concurrent cache misses a single flight.
        async with self.lock:
            now = time.monotonic()
            if self.cache and now - self.cache.cached_at < self.settings.cache_seconds:
                return self._response(self.cache, stale=False)
            try:
                async with asyncio.timeout(PAGE_TIMEOUT_SECONDS):
                    await self.page.goto(self.settings.mysports_url, wait_until="domcontentloaded", timeout=30_000)
                    if urlparse(self.page.url).hostname != ALLOWED_MYSPORTS_HOST:
                        raise ValueError("MySports redirected to an unexpected host")
                    await self.page.wait_for_timeout(1_500)
                    value = extract_occupancy(await self.page.locator("body").inner_text(), await self.page.content())
                self.cache = CachedOccupancy(value, datetime.now(timezone.utc), time.monotonic())
                return self._response(self.cache, stale=False)
            except Exception as error:
                logger.warning("MySports page failed: %s", type(error).__name__)
                await self._renew_page()
                if self.cache:
                    return self._response(self.cache, stale=True)
                raise

    async def _renew_page(self) -> None:
        """A page that crashed or hangs never loads anything again, so the next request gets a new one."""
        old = self.page
        try:
            async with asyncio.timeout(10):
                self.page = await self.context.new_page()
        except Exception as error:
            # Without a working browser only a new process helps; the container restarts it.
            logger.error("Browser does not open a new page, restarting: %s", type(error).__name__)
            os.kill(os.getpid(), signal.SIGTERM)
            return
        try:
            async with asyncio.timeout(5):
                await old.close()
        except Exception as error:
            logger.warning("Old page did not close: %s", type(error).__name__)

    def _response(self, cached: CachedOccupancy, stale: bool) -> OccupancyResponse:
        return OccupancyResponse(
            gymName=self.settings.gym_name,
            visitorCount=cached.visitor_count,
            observedAt=cached.observed_at,
            stale=stale,
        )


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = load_settings()
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
        context = await browser.new_context(locale="de-DE", timezone_id="Europe/Berlin")
        page = await context.new_page()
        app.state.scraper = Scraper(settings, browser, context, page)
        try:
            yield
        finally:
            await context.close()
            await browser.close()


app = FastAPI(title="Fatness MySports Scraper", docs_url=None, redoc_url=None, lifespan=lifespan)


def authorize(authorization: str | None = Header(default=None)) -> None:
    expected = f"Bearer {app.state.scraper.settings.internal_token}"
    if authorization is None or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")


@app.get("/health")
async def health():
    scraper: Scraper = app.state.scraper
    return {"ok": scraper.browser.is_connected()}


@app.get("/occupancy", response_model=OccupancyResponse, dependencies=[Depends(authorize)])
async def occupancy():
    scraper: Scraper = app.state.scraper
    try:
        return await scraper.get_occupancy()
    except Exception as error:
        raise HTTPException(status_code=503, detail="Occupancy temporarily unavailable") from error
